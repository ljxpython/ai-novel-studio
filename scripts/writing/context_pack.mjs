import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileExists, normalizeNewlines, parseArgs, readJson, stripFrontmatter } from './lib/common.mjs';
import { checkForeshadowLedger } from './check_foreshadow.mjs';
import { sliceEventsAt, sliceRelationsAt } from './check_graph_ledgers.mjs';

async function readTextIfExists(filePath) {
  return (await fileExists(filePath)) ? fs.readFile(filePath, 'utf8') : null;
}

async function loadCharacterWikiPages(bookDir, characters, maxChapter) {
  if (!Array.isArray(characters) || characters.length === 0) return [];
  const charDir = path.join(bookDir, 'wiki', 'characters');
  if (!(await fileExists(charDir))) return [];
  const entries = await fs.readdir(charDir, { withFileTypes: true });
  const fileByName = new Map();
  for (const entry of entries) {
    if (!entry.isFile() || !/\.md$/i.test(entry.name)) continue;
    fileByName.set(entry.name.replace(/\.md$/i, ''), path.join(charDir, entry.name));
  }
  const pages = [];
  const seen = new Set();
  for (const rawName of characters) {
    const name = String(rawName ?? '').trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const full = fileByName.get(name);
    if (!full) continue;
    const raw = await fs.readFile(full, 'utf8');
    const sourceChapter = parseSourceChapterFromFrontmatter(raw);
    if (maxChapter !== null && sourceChapter !== null && sourceChapter >= maxChapter) {
      continue;
    }
    pages.push({
      character: name,
      file: path.relative(bookDir, full).replace(/\\/g, '/'),
      content: stripFrontmatter(raw).trim(),
    });
  }
  return pages;
}

async function listMarkdownFilesRecursive(dir) {
  if (!(await fileExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listMarkdownFilesRecursive(full)));
    } else if (entry.isFile() && /\.(?:md|txt)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function parseSourceChapterFromFrontmatter(text) {
  const normalized = normalizeNewlines(text);
  if (!normalized.startsWith('---\n')) return null;
  const end = normalized.indexOf('\n---\n', 4);
  if (end === -1) return null;
  const fm = normalized.slice(4, end);
  const match = fm.match(/(?:^|\n)(?:chapter|source_chapter|introduced_at)\s*:\s*(\d+)/i);
  return match ? Number(match[1]) : null;
}

function extractQueryTerms(query) {
  return String(query ?? '')
    .split(/[\s,，、;；/]+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2);
}

/**
 * Tier 1 默认只读本地检索（零依赖，带 maxChapter < N 时序围栏）。
 * 未来 Tier 2 向量/混合检索插件只需传入 options.retriever 实现同一签名。
 */
export async function retrieveKnowledge(query, scope) {
  const { bookDir, maxChapter, limit = 5, dirs = ['wiki', 'raw'] } = scope;
  const terms = extractQueryTerms(query);
  if (terms.length === 0) return [];

  const candidates = [];
  for (const rel of dirs) {
    const files = await listMarkdownFilesRecursive(path.join(bookDir, rel));
    for (const file of files) {
      const relFile = path.relative(bookDir, file).replace(/\\/g, '/');
      if (relFile === 'wiki/index.md' || relFile === 'wiki/log.md') {
        continue;
      }
      const raw = await fs.readFile(file, 'utf8');
      const sourceChapter = parseSourceChapterFromFrontmatter(raw);
      // 强制时序围栏：禁止召回未来章节或当章尚未发生的资料
      if (maxChapter !== null && sourceChapter !== null && sourceChapter >= maxChapter) {
        continue;
      }
      const body = stripFrontmatter(raw);
      let score = 0;
      let firstSnippet = '';
      for (const term of terms) {
        const lowerBody = body.toLowerCase();
        const lowerTerm = term.toLowerCase();
        let idx = lowerBody.indexOf(lowerTerm);
        if (idx === -1) continue;
        while (idx !== -1) {
          score += 1;
          if (!firstSnippet) {
            firstSnippet = body.slice(Math.max(0, idx - 30), Math.min(body.length, idx + 120)).replace(/\s+/g, ' ').trim();
          }
          idx = lowerBody.indexOf(lowerTerm, idx + lowerTerm.length);
        }
      }
      if (score > 0) {
        candidates.push({
          file: path.relative(bookDir, file),
          sourceChapter,
          score,
          snippet: firstSnippet,
        });
      }
    }
  }

  return candidates
    .sort((a, b) => b.score - a.score || a.file.localeCompare(b.file))
    .slice(0, limit);
}

export function validateCharacterTimeline(timeline) {
  const warnings = [];
  if (!timeline || typeof timeline !== 'object') {
    return { valid: true, warnings };
  }
  if (!Array.isArray(timeline.events)) {
    warnings.push('05-角色状态时间线.json 缺少 events 数组，无法抽取角色硬事实。');
    return { valid: false, warnings };
  }
  timeline.events.forEach((ev, idx) => {
    if (!ev || typeof ev !== 'object') {
      warnings.push(`events[${idx}] 不是对象，已跳过。`);
      return;
    }
    const ch = Number(ev.chapter);
    if (!Number.isFinite(ch)) {
      warnings.push(`events[${idx}] 缺少有效 numeric chapter 字段。`);
    }
    if (ev.characters && typeof ev.characters === 'object' && !Array.isArray(ev.characters)) {
      warnings.push(`events[${idx}]（第 ${Number.isFinite(ch) ? ch : '?'} 章）使用了嵌套 characters 对象；context:pack 仅读取扁平结构 { chapter, character, location, status, known_facts, unknown_or_misbelief, inventory_or_money }。`);
      return;
    }
    if (typeof ev.character !== 'string' || !ev.character.trim()) {
      warnings.push(`events[${idx}]（第 ${Number.isFinite(ch) ? ch : '?'} 章）缺少非空 character 字符串字段，已跳过。`);
    }
  });
  return { valid: warnings.length === 0, warnings };
}

export function sliceCharacterTimelineBefore(timeline, targetChapter, characterFilter = []) {
  const events = Array.isArray(timeline?.events) ? timeline.events : [];
  const allow = characterFilter.length > 0 ? new Set(characterFilter) : null;
  const latest = {};

  const sorted = [...events]
    .filter((ev) => Number(ev.chapter) < Number(targetChapter))
    .filter((ev) => !allow || allow.has(ev.character))
    .sort((a, b) => Number(a.chapter) - Number(b.chapter));

  for (const ev of sorted) {
    const name = ev.character;
    if (!name) continue;
    latest[name] = {
      ...(latest[name] ?? {}),
      asOfChapter: Number(ev.chapter),
      ...(ev.location !== undefined ? { location: ev.location } : {}),
      ...(ev.status !== undefined ? { status: ev.status } : {}),
      ...(ev.known_facts !== undefined ? { known_facts: ev.known_facts } : {}),
      ...(ev.unknown_or_misbelief !== undefined ? { unknown_or_misbelief: ev.unknown_or_misbelief } : {}),
      ...(ev.inventory_or_money !== undefined ? { inventory_or_money: ev.inventory_or_money } : {}),
      ...(ev.notes !== undefined ? { notes: ev.notes } : {}),
    };
  }
  return latest;
}

function extractCalibrationExcerpt(styleMarkdown, maxChars = 1800) {
  if (!styleMarkdown) return '';
  const normalized = normalizeNewlines(styleMarkdown);
  const marker = normalized.indexOf('校准段落');
  if (marker === -1) return normalized.slice(0, maxChars).trim();
  return normalized.slice(marker, marker + maxChars).trim();
}

function extractCoreContract(bookMeta, outlineMarkdown, maxChars = null) {
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : null;
  const fromBook = typeof bookMeta?.coreContract === 'string' ? bookMeta.coreContract.trim() : '';
  if (fromBook) return limit ? fromBook.slice(0, limit).trim() : fromBook;
  if (!outlineMarkdown) return '';
  const normalized = normalizeNewlines(outlineMarkdown);
  const headingMatch = normalized.match(/^##\s+核心契约[^\n]*\n/m);
  if (!headingMatch) return '';
  const start = headingMatch.index + headingMatch[0].length;
  const rest = normalized.slice(start);
  const nextHeading = rest.search(/^##\s+/m);
  const section = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).trim();
  return limit ? section.slice(0, limit).trim() : section;
}

function maybeTruncate(text, maxChars = null) {
  const trimmed = String(text ?? '').trim();
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : null;
  if (!limit || trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit).trim()}\n[TRUNCATED: 原长 ${trimmed.length} 字]`;
}

export function parseChapterSummariesBefore(summaryMarkdown, targetChapter, limit = 5, maxCharsPerSummary = null) {
  if (!summaryMarkdown) return [];
  const normalized = normalizeNewlines(summaryMarkdown);
  const headingRe = /^##\s+第\s*0*(\d+)\s*章([^\n]*)$/gm;
  const matches = [...normalized.matchAll(headingRe)];
  const entries = [];
  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const chapter = Number(match[1]);
    if (chapter >= Number(targetChapter)) continue;
    const bodyStart = match.index + match[0].length;
    const bodyEnd = i + 1 < matches.length ? matches[i + 1].index : normalized.length;
    const body = normalized.slice(bodyStart, bodyEnd).trim();
    entries.push({
      chapter,
      heading: match[0].replace(/^##\s+/, '').trim(),
      body: maybeTruncate(body, maxCharsPerSummary),
    });
  }
  return entries.sort((a, b) => a.chapter - b.chapter).slice(-limit);
}

export async function buildContextPack(bookDir, targetChapter, options = {}) {
  const bookPath = path.join(bookDir, 'book.json');
  const bookMeta = (await fileExists(bookPath)) ? await readJson(bookPath) : null;
  const outlineDoc = await readTextIfExists(path.join(bookDir, '01-大纲.md'));
  const coreContract = extractCoreContract(
    bookMeta,
    outlineDoc,
    options.coreContractMaxChars !== undefined ? Number(options.coreContractMaxChars) : null,
  );

  const planPath = path.join(bookDir, '02-写作计划.json');
  const plan = (await fileExists(planPath)) ? await readJson(planPath) : { chapters: [] };
  const chapters = Array.isArray(plan.chapters) ? plan.chapters : [];
  const chapterEntry = chapters.find((c) => Number(c.number ?? c.chapterNumber) === Number(targetChapter)) ?? null;
  const prevEntry = chapters.find((c) => Number(c.number ?? c.chapterNumber) === Number(targetChapter) - 1) ?? null;

  const characters = Array.isArray(options.characters)
    ? options.characters
    : Array.isArray(chapterEntry?.characters) ? chapterEntry.characters : [];

  const timelinePath = path.join(bookDir, '05-角色状态时间线.json');
  const timeline = (await fileExists(timelinePath)) ? await readJson(timelinePath) : null;
  const timelineCheck = timeline ? validateCharacterTimeline(timeline) : { valid: true, warnings: [] };
  const characterHardFacts = timeline ? sliceCharacterTimelineBefore(timeline, targetChapter, characters) : {};

  const foreshadowPath = path.join(bookDir, '04-伏笔账本.json');
  const foreshadowLedger = (await fileExists(foreshadowPath)) ? await readJson(foreshadowPath) : null;
  const foreshadowReport = foreshadowLedger ? checkForeshadowLedger(foreshadowLedger, targetChapter) : null;
  const foreshadowAlerts = foreshadowReport ? foreshadowReport.findings : [];
  const upcomingRevealBeats = foreshadowReport ? foreshadowReport.upcomingReveals : [];

  const hardRulesPath = path.join(bookDir, '06-硬数字与规则表.json');
  const hardRules = (await fileExists(hardRulesPath)) ? await readJson(hardRulesPath) : null;

  const relationsPath = path.join(bookDir, '07-人物关系账本.json');
  const relationsLedger = (await fileExists(relationsPath)) ? await readJson(relationsPath) : null;
  const characterRelations = relationsLedger
    ? sliceRelationsAt(relationsLedger, targetChapter, {
        exclusive: true,
        includeSecrets: false,
        characterFilter: characters,
      }).map((r) => ({
        id: r.id,
        from: r.from,
        to: r.to,
        directed: r.directed,
        asOfChapter: r.asOfChapter,
        relationType: r.current?.relationType ?? null,
        label: r.current?.label ?? '',
        attitude: r.current?.attitude ?? '',
        strength: r.current?.strength ?? null,
        status: r.current?.status ?? 'active',
        evidence: r.current?.evidence ?? '',
      }))
    : [];

  const eventsPath = path.join(bookDir, '08-事件与案件账本.json');
  const eventsLedger = (await fileExists(eventsPath)) ? await readJson(eventsPath) : null;
  const activeEvents = eventsLedger
    ? sliceEventsAt(eventsLedger, targetChapter, {
        exclusive: true,
        includeSecrets: false,
        onlyActiveOrRecent: true,
        recentWindow: 10,
      })
    : [];

  const wikiIndex = await readTextIfExists(path.join(bookDir, 'wiki', 'index.md'));
  const characterWikiPages = await loadCharacterWikiPages(bookDir, characters, Number(targetChapter));
  const styleDoc = (await readTextIfExists(path.join(bookDir, '03-文风与红线.md')))
    ?? (await readTextIfExists(path.join(bookDir, '03-文风基准.md')));

  let previousTail = '';
  if (prevEntry?.filePath) {
    const prevPath = path.isAbsolute(prevEntry.filePath) ? prevEntry.filePath : path.join(bookDir, prevEntry.filePath);
    const prevText = await readTextIfExists(prevPath);
    if (prevText) {
      const body = stripFrontmatter(prevText).trim();
      previousTail = body.slice(-Number(options.tailChars ?? 800));
    }
  }

  const retriever = typeof options.retriever === 'function' ? options.retriever : retrieveKnowledge;
  const queryText = options.query ?? chapterEntry?.title ?? '';
  const knowledgeHits = queryText
    ? await retriever(queryText, { bookDir, maxChapter: Number(targetChapter), limit: 5 })
    : [];

  const summaryMaxChars = options.summaryMaxChars !== undefined ? Number(options.summaryMaxChars) : null;
  const wikiIndexMaxChars = options.wikiIndexMaxChars !== undefined ? Number(options.wikiIndexMaxChars) : null;

  const summaryDoc = await readTextIfExists(path.join(bookDir, '99-章节摘要.md'));
  const recentChapterSummaries = parseChapterSummariesBefore(
    summaryDoc,
    targetChapter,
    Number(options.recentSummaries ?? 5),
    summaryMaxChars,
  );

  const summaryDir = path.join(bookDir, 'summaries');
  const summaryFiles = (await listMarkdownFilesRecursive(summaryDir)).sort();
  const volumeSummaries = [];
  const arcSummaries = [];
  const prepFiles = [];
  const otherSummaryFiles = [];
  for (const file of summaryFiles) {
    const base = path.basename(file).toLowerCase();
    if (base.includes('-prep')) {
      prepFiles.push(file);
    } else if (base.startsWith('vol-')) {
      volumeSummaries.push({
        file: path.relative(bookDir, file),
        excerpt: maybeTruncate(await fs.readFile(file, 'utf8'), summaryMaxChars),
      });
    } else if (base.startsWith('arc-')) {
      arcSummaries.push({
        file: path.relative(bookDir, file),
        excerpt: maybeTruncate(await fs.readFile(file, 'utf8'), summaryMaxChars),
      });
    } else {
      otherSummaryFiles.push(file);
    }
  }
  // 独立保留当前最新一份卷前筹备包（vol-XX-prep.md），避免被 arc-*.md 挤出 slice(-3)
  let activeVolumePrep = null;
  if (prepFiles.length > 0) {
    const latestPrep = prepFiles[prepFiles.length - 1];
    activeVolumePrep = {
      file: path.relative(bookDir, latestPrep),
      content: maybeTruncate(await fs.readFile(latestPrep, 'utf8'), summaryMaxChars),
    };
  }
  // 去重：foldedSummaries 仅保留未归入 vol/arc/prep 的其他摘要文件，避免同一筹备包被塞两遍
  const foldedSummaries = [];
  for (const file of otherSummaryFiles.slice(-3)) {
    foldedSummaries.push({
      file: path.relative(bookDir, file),
      excerpt: maybeTruncate(await fs.readFile(file, 'utf8'), summaryMaxChars),
    });
  }

  const timelineEvents = Array.isArray(timeline?.events) ? timeline.events : [];
  const prevSceneTime = prevEntry?.sceneTime
    ?? [...timelineEvents].reverse().find((ev) => Number(ev.chapter) === Number(targetChapter) - 1 && ev.sceneTime)?.sceneTime
    ?? null;
  const targetSceneTime = chapterEntry?.sceneTime
    ?? [...timelineEvents].reverse().find((ev) => Number(ev.chapter) === Number(targetChapter) && ev.sceneTime)?.sceneTime
    ?? null;
  const openingBridge = chapterEntry?.openingBridge ?? null;

  return {
    targetChapter: Number(targetChapter),
    coreContract,
    activeVolumePrep,
    seamContract: {
      previousSceneTime: prevSceneTime,
      targetSceneTime,
      openingBridge,
    },
    chapterPlan: chapterEntry,
    characterHardFacts,
    characterRelations,
    activeEvents,
    timelineWarnings: timelineCheck.warnings,
    foreshadowAlerts,
    upcomingRevealBeats,
    hardRules,
    wikiIndexExcerpt: wikiIndex ? maybeTruncate(wikiIndex, wikiIndexMaxChars) : '',
    characterWikiPages,
    volumeSummaries,
    arcSummaries: arcSummaries.slice(-3),
    recentChapterSummaries,
    foldedSummaries,
    knowledgeHits,
    // 语态锚点强制放在结构最后：防跨章文风漂移
    voiceAnchors: {
      styleCalibration: extractCalibrationExcerpt(styleDoc),
      previousChapterTail: previousTail,
    },
  };
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [bookDirArg, chapterArg] = positional;
  if (!bookDirArg || !chapterArg) {
    console.error('用法：node context_pack.mjs <bookDir> <chapterNumber> [--query "关键词1 关键词2"] [--tail-chars 800]');
    process.exit(2);
  }
  try {
    const pack = await buildContextPack(path.resolve(bookDirArg), Number(chapterArg), {
      query: typeof flags.query === 'string' ? flags.query : undefined,
      tailChars: flags['tail-chars'] ? Number(flags['tail-chars']) : undefined,
    });
    console.log(JSON.stringify(pack, null, 2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
