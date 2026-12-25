import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  countReadableChars,
  fileExists,
  parseArgs,
  readJson,
  stripFrontmatter,
} from './lib/common.mjs';

const DEFAULT_RULES_PATH = new URL('../../assets/anti-ai/rules.json', import.meta.url);
const SEVERITY_ORDER = { critical: 4, high: 3, medium: 2, low: 1 };

function buildLineIndex(text) {
  return text.split('\n');
}

function findMatchesInLines(lines, regex) {
  const hits = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^#{1,6}\s+/.test(line.trim())) continue;
    const matcher = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
    let m;
    while ((m = matcher.exec(line)) !== null) {
      hits.push({
        line: i + 1,
        match: m[0],
        excerpt: line.trim().slice(0, 80),
      });
      if (m[0].length === 0) break;
    }
  }
  return hits;
}

function inspectParagraphStructure(line) {
  const text = line.trim();
  let quoteDepth = 0;
  let asciiQuoteOpen = false;
  let sentenceCountOutside = 0;
  let hasDialogueQuote = false;
  let quoteBuffer = '';
  let textOutsideQuotes = '';
  let lastOutsideWasEnd = false;

  const flushQuote = () => {
    const inner = quoteBuffer.trim();
    // 只把含句末/逗号停顿或明显较长的引号段视为对白，放行「店名」/“叮”类短标引与拟声词
    if (inner.length >= 6 || /[，,。！？!?]/.test(inner)) {
      hasDialogueQuote = true;
    }
    quoteBuffer = '';
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '“' || ch === '「') {
      quoteDepth += 1;
      lastOutsideWasEnd = false;
      continue;
    }
    if (ch === '”' || ch === '」') {
      quoteDepth = Math.max(0, quoteDepth - 1);
      if (quoteDepth === 0 && !asciiQuoteOpen) flushQuote();
      lastOutsideWasEnd = false;
      continue;
    }
    if (ch === '"') {
      asciiQuoteOpen = !asciiQuoteOpen;
      if (!asciiQuoteOpen && quoteDepth === 0) flushQuote();
      lastOutsideWasEnd = false;
      continue;
    }
    if (quoteDepth === 0 && !asciiQuoteOpen) {
      textOutsideQuotes += ch;
      if (/[。！？!?]/.test(ch)) {
        if (!lastOutsideWasEnd) {
          sentenceCountOutside += 1;
          lastOutsideWasEnd = true;
        }
      } else {
        lastOutsideWasEnd = false;
      }
    } else {
      quoteBuffer += ch;
    }
  }
  const trimmedOutside = textOutsideQuotes.replace(/[\s：:，,。！？!?—…·（）()]/g, '');
  return {
    hasQuote: hasDialogueQuote,
    sentenceCountOutside,
    mixedNarrationAndDialogue: hasDialogueQuote && trimmedOutside.length > 0,
  };
}

export function analyzeProseQuality({
  content,
  rules = [],
  hardRules = null,
  chapterNumber = null,
  maxParagraphChars = 120,
  maxSentencesPerParagraph = null,
  strictDialogueLine = false,
}) {
  const body = stripFrontmatter(content);
  const lines = buildLineIndex(body);
  const issues = [];

  for (const rule of rules) {
    for (const pattern of rule.patterns ?? []) {
      const regex = new RegExp(pattern, 'g');
      const hits = findMatchesInLines(lines, regex);
      for (const hit of hits) {
        issues.push({
          ruleId: rule.id,
          ruleName: rule.name,
          category: rule.category,
          severity: rule.severity,
          line: hit.line,
          match: hit.match,
          excerpt: hit.excerpt,
          suggestion: rule.suggestion,
        });
      }
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || /^#{1,6}\s+/.test(trimmed)) continue;
    if (trimmed.length > maxParagraphChars) {
      issues.push({
        ruleId: 'long-paragraph',
        ruleName: '超长段落（不利于手机竖屏阅读）',
        category: 'layout',
        severity: 'medium',
        line: i + 1,
        match: `${trimmed.length} 字`,
        excerpt: trimmed.slice(0, 80),
        suggestion: `建议拆分为短段落（单段不超过 ${maxParagraphChars} 字，对话单独成段）。`,
      });
    }
    if (maxSentencesPerParagraph !== null || strictDialogueLine) {
      const struct = inspectParagraphStructure(trimmed);
      if (maxSentencesPerParagraph !== null && struct.sentenceCountOutside > maxSentencesPerParagraph) {
        issues.push({
          ruleId: 'multi-sentence-paragraph',
          ruleName: `多句黏连段（要求每段不超过 ${maxSentencesPerParagraph} 句）`,
          category: 'layout',
          severity: 'medium',
          line: i + 1,
          match: `${struct.sentenceCountOutside} 句`,
          excerpt: trimmed.slice(0, 80),
          suggestion: `按「严格一句一段」拆开，让每个动作或句号独立成段。`,
        });
      }
      if (strictDialogueLine && struct.mixedNarrationAndDialogue) {
        issues.push({
          ruleId: 'dialogue-mixed-with-narration',
          ruleName: '对话未独立成行',
          category: 'layout',
          severity: 'medium',
          line: i + 1,
          match: '对白与旁白混排',
          excerpt: trimmed.slice(0, 80),
          suggestion: '将引号对白单独拆成一行，说话人动作或神态另起一段。',
        });
      }
    }
  }

  if (hardRules) {
    const termRules = Array.isArray(hardRules.canonicalTerms) ? hardRules.canonicalTerms : [];
    for (const term of termRules) {
      const forbiddenAliases = Array.isArray(term.forbiddenAliases) ? term.forbiddenAliases : [];
      for (const alias of forbiddenAliases) {
        if (!alias) continue;
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const hits = findMatchesInLines(lines, new RegExp(escaped, 'g'));
        for (const hit of hits) {
          issues.push({
            ruleId: 'forbidden-alias',
            ruleName: `禁用别名冲突（应统一为「${term.canonical}」）`,
            category: 'consistency',
            severity: 'high',
            line: hit.line,
            match: hit.match,
            excerpt: hit.excerpt,
            suggestion: `正文出现禁用别名「${alias}」，请核对并统一为「${term.canonical}」。`,
          });
        }
      }
    }

    const exited = Array.isArray(hardRules.exitedCharacters) ? hardRules.exitedCharacters : [];
    for (const ch of exited) {
      if (chapterNumber !== null && typeof ch.exitedAtChapter === 'number' && chapterNumber <= ch.exitedAtChapter) {
        continue;
      }
      if (!ch.name) continue;
      const escaped = ch.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const hits = findMatchesInLines(lines, new RegExp(escaped, 'g'));
      for (const hit of hits) {
        issues.push({
          ruleId: 'exited-character-mention',
          ruleName: `已退场角色提及提醒（第 ${ch.exitedAtChapter} 章已退场）`,
          category: 'consistency',
          severity: 'medium',
          line: hit.line,
          match: hit.match,
          excerpt: hit.excerpt,
          suggestion: `角色「${ch.name}」已在第 ${ch.exitedAtChapter} 章退场（${ch.reason ?? '已离场'}），请确认是否为回忆/提及而非违规复活。`,
        });
      }
    }
  }

  const selfCountHints = [];
  const countRegex = /(?:共|只有|一共|整整)([一二两三四五六七八九十百\d]+)(?:个字|枚|条|人|把|份|件)/g;
  for (const hit of findMatchesInLines(lines, countRegex)) {
    selfCountHints.push(hit);
  }

  const summary = {
    total: issues.length,
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const issue of issues) {
    summary[issue.severity] = (summary[issue.severity] ?? 0) + 1;
  }
  issues.sort((a, b) => (SEVERITY_ORDER[b.severity] ?? 0) - (SEVERITY_ORDER[a.severity] ?? 0) || a.line - b.line);

  return {
    wordCount: countReadableChars(content),
    passed: summary.critical === 0 && summary.high === 0,
    summary,
    issues,
    selfCountHints,
  };
}

export async function verifyEvidenceQuotes(chapterContent, quotes = []) {
  const body = stripFrontmatter(chapterContent);
  return quotes.map((quote) => {
    const trimmed = String(quote ?? '').trim();
    const found = trimmed.length > 0 && body.includes(trimmed);
    return { quote: trimmed, verified: found };
  });
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [chapterFile] = positional;
  if (!chapterFile) {
    console.error('用法：node check_prose_quality.mjs <chapter.md> [--rules <rules.json>] [--hard-rules <06-硬数字与规则表.json>] [--chapter <N>] [--max-para-chars <120>] [--max-para-sentences <1>] [--strict-dialogue-line] [--json]');
    process.exit(2);
  }

  try {
    const content = await fs.readFile(path.resolve(chapterFile), 'utf8');
    const rulesFile = typeof flags.rules === 'string' ? path.resolve(flags.rules) : DEFAULT_RULES_PATH;
    const ruleSet = await readJson(rulesFile);
    let hardRules = null;
    if (typeof flags['hard-rules'] === 'string' && await fileExists(path.resolve(flags['hard-rules']))) {
      hardRules = await readJson(path.resolve(flags['hard-rules']));
    }
    const maxParagraphChars = flags['max-para-chars'] ? Number(flags['max-para-chars']) : 120;
    const maxSentencesPerParagraph = flags['max-para-sentences'] !== undefined
      ? Number(flags['max-para-sentences'])
      : null;
    const strictDialogueLine = Boolean(flags['strict-dialogue-line']);
    const chapterNumber = flags.chapter ? Number(flags.chapter) : null;

    const report = analyzeProseQuality({
      content,
      rules: ruleSet.rules ?? [],
      hardRules,
      chapterNumber,
      maxParagraphChars,
      maxSentencesPerParagraph,
      strictDialogueLine,
    });

    if (flags.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`字数：${report.wordCount} | 结论：${report.passed ? '通过' : '存在阻塞问题'}`);
      console.log(`统计：critical=${report.summary.critical} high=${report.summary.high} medium=${report.summary.medium} low=${report.summary.low}`);
      for (const issue of report.issues.slice(0, 30)) {
        console.log(`- [${issue.severity}] L${issue.line} ${issue.ruleName}：命中「${issue.match}」`);
      }
      if (report.selfCountHints.length > 0) {
        console.log(`自报数字待核对：${report.selfCountHints.length} 处`);
      }
    }
    process.exit(report.passed ? 0 : 1);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
