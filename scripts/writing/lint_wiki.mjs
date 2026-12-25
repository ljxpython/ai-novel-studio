import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileExists, normalizeNewlines, parseArgs, readJson } from './lib/common.mjs';

async function listMarkdownFiles(dir) {
  if (!(await fileExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listMarkdownFiles(full)));
    } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results.sort();
}

function stripCodeKeepLines(text) {
  return normalizeNewlines(text)
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/`[^`\n]+`/g, (span) => ' '.repeat(span.length));
}

function parseFrontmatterStatus(text) {
  const normalized = normalizeNewlines(text);
  if (!normalized.startsWith('---\n')) return null;
  const end = normalized.indexOf('\n---\n', 4);
  if (end === -1) return null;
  const fm = normalized.slice(4, end);
  const match = fm.match(/(?:^|\n)(?:status|state)\s*:\s*["']?([^"'\n#]+)["']?/i);
  return match ? match[1].trim().toLowerCase() : null;
}

function extractWikilinks(text) {
  const cleaned = stripCodeKeepLines(text);
  const lines = cleaned.split('\n');
  const links = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const re = /\[\[([^\]]+)\]\]/g;
    let match = re.exec(line);
    while (match !== null) {
      const rawTarget = match[1].split('|')[0].split('#')[0].trim();
      if (rawTarget) {
        links.push({ target: rawTarget.replace(/\\/g, '/').replace(/\.md$/i, ''), line: i + 1 });
      }
      match = re.exec(line);
    }
  }
  return links;
}

function extractMarkdownLinks(text) {
  const cleaned = stripCodeKeepLines(text);
  const links = [];
  const re = /\[[^\]]*\]\(([^)#\s]+)\)/g;
  let match = re.exec(cleaned);
  while (match !== null) {
    const href = match[1].trim();
    if (!/^https?:\/\//i.test(href) && /\.md$/i.test(href)) {
      links.push(decodeURIComponent(href).replace(/^\.\//, '').replace(/\.md$/i, ''));
    }
    match = re.exec(cleaned);
  }
  return links;
}

export async function lintBookWiki(bookDir) {
  const wikiDir = path.join(bookDir, 'wiki');
  const files = await listMarkdownFiles(wikiDir);
  const issues = [];

  if (files.length === 0) {
    return {
      passed: true,
      bookDir,
      stats: {
        totalPages: 0,
        totalLinks: 0,
        brokenLinks: 0,
        unindexedPages: 0,
        orphanPages: 0,
        aliasConflicts: 0,
        exitedStatusConflicts: 0,
      },
      issues: [{ severity: 'warning', code: 'empty_wiki', file: 'wiki', message: 'wiki 目录尚无 Markdown 页面。' }],
    };
  }

  const byRelNoExt = new Map();
  const byBase = new Map();
  const contentPages = [];
  const fileContents = new Map();

  for (const file of files) {
    const rel = path.relative(wikiDir, file).replace(/\\/g, '/');
    const relNoExt = rel.replace(/\.md$/i, '').toLowerCase();
    const base = path.basename(relNoExt);
    byRelNoExt.set(relNoExt, rel);
    const list = byBase.get(base) ?? [];
    list.push(rel);
    byBase.set(base, list);

    const text = await fs.readFile(file, 'utf8');
    fileContents.set(rel, text);
    if (rel !== 'index.md' && rel !== 'log.md') {
      contentPages.push(rel);
    }
  }

  function resolveTarget(target) {
    const key = target.replace(/^\.\//, '').toLowerCase();
    if (byRelNoExt.has(key)) return byRelNoExt.get(key);
    const matches = byBase.get(path.basename(key));
    return matches && matches.length > 0 ? matches[0] : null;
  }

  const incomingLinks = new Map();
  const indexedSet = new Set();
  let totalLinks = 0;
  let brokenLinks = 0;

  for (const [rel, text] of fileContents.entries()) {
    const wikiLinks = extractWikilinks(text);
    for (const link of wikiLinks) {
      totalLinks += 1;
      const resolved = resolveTarget(link.target);
      if (!resolved) {
        brokenLinks += 1;
        issues.push({
          severity: 'error',
          code: 'broken_wikilink',
          file: `wiki/${rel}`,
          line: link.line,
          target: link.target,
          message: `断链 [[${link.target}]]：wiki 中不存在对应页面。`,
        });
      } else {
        if (resolved !== rel) {
          const set = incomingLinks.get(resolved) ?? new Set();
          set.add(rel);
          incomingLinks.set(resolved, set);
        }
        if (rel === 'index.md') {
          indexedSet.add(resolved);
        }
      }
    }
    if (rel === 'index.md') {
      for (const href of extractMarkdownLinks(text)) {
        const resolved = resolveTarget(href);
        if (resolved) {
          indexedSet.add(resolved);
          const set = incomingLinks.get(resolved) ?? new Set();
          set.add(rel);
          incomingLinks.set(resolved, set);
        }
      }
    }
  }

  let unindexedPages = 0;
  let orphanPages = 0;
  const hasIndex = fileContents.has('index.md');
  for (const rel of contentPages) {
    if (hasIndex && !indexedSet.has(rel)) {
      unindexedPages += 1;
      issues.push({
        severity: 'warning',
        code: 'unindexed_page',
        file: `wiki/${rel}`,
        message: `页面 wiki/${rel} 未登记在 wiki/index.md 中。`,
      });
    }
    const inbound = incomingLinks.get(rel);
    if (!inbound || inbound.size === 0) {
      orphanPages += 1;
      issues.push({
        severity: 'warning',
        code: 'orphan_page',
        file: `wiki/${rel}`,
        message: `孤立页面 wiki/${rel}：没有任何其他 Wiki 页面链接到它。`,
      });
    }
  }

  let aliasConflicts = 0;
  let exitedStatusConflicts = 0;
  const hardRulesPath = path.join(bookDir, '06-硬数字与规则表.json');
  const hardRules = (await fileExists(hardRulesPath)) ? await readJson(hardRulesPath) : null;
  if (hardRules) {
    const terms = Array.isArray(hardRules.canonicalTerms) ? hardRules.canonicalTerms : [];
    const exited = Array.isArray(hardRules.exitedCharacters) ? hardRules.exitedCharacters : [];
    for (const rel of contentPages) {
      const rawText = fileContents.get(rel);
      const lines = stripCodeKeepLines(rawText).split('\n');
      for (const term of terms) {
        const aliases = Array.isArray(term.forbiddenAliases) ? term.forbiddenAliases : [];
        for (const alias of aliases) {
          if (!alias) continue;
          for (let i = 0; i < lines.length; i += 1) {
            if (lines[i].includes(alias)) {
              aliasConflicts += 1;
              issues.push({
                severity: 'error',
                code: 'forbidden_alias_conflict',
                file: `wiki/${rel}`,
                line: i + 1,
                message: `Wiki 中出现禁用别名「${alias}」，应统一为「${term.canonical}」。`,
              });
            }
          }
        }
      }

      const baseName = path.basename(rel, '.md');
      const fmStatus = parseFrontmatterStatus(rawText);
      if (fmStatus === 'active') {
        const matchedExit = exited.find((ex) => ex.name && ex.name === baseName);
        if (matchedExit) {
          exitedStatusConflicts += 1;
          issues.push({
            severity: 'error',
            code: 'exited_character_active',
            file: `wiki/${rel}`,
            message: `角色「${matchedExit.name}」已在第 ${matchedExit.exitedAtChapter} 章退场，但 Wiki frontmatter 仍标为 status: active。`,
          });
        }
      }
    }
  }

  return {
    passed: brokenLinks === 0 && aliasConflicts === 0 && exitedStatusConflicts === 0,
    bookDir,
    stats: {
      totalPages: contentPages.length,
      totalLinks,
      brokenLinks,
      unindexedPages,
      orphanPages,
      aliasConflicts,
      exitedStatusConflicts,
    },
    issues,
  };
}

async function main() {
  const { positional } = parseArgs(process.argv.slice(2));
  const [bookDirArg] = positional;
  if (!bookDirArg) {
    console.error('用法：node lint_wiki.mjs <bookDir>');
    process.exit(2);
  }
  try {
    const report = await lintBookWiki(path.resolve(bookDirArg));
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.passed ? 0 : 1);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
