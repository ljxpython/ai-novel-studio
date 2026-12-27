import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  countReadableChars,
  fileExists,
  normalizeNewlines,
  parseArgs,
  readJson,
  sha256,
} from './lib/common.mjs';
import { validateCharacterTimeline } from './context_pack.mjs';
import { validateGraphLedgers } from './check_graph_ledgers.mjs';

function extractSummaryBody(summaryMarkdown, chapterNumber) {
  const normalized = normalizeNewlines(summaryMarkdown);
  const headingRe = new RegExp(`^##\\s+第\\s*0*${Number(chapterNumber)}\\s*章(?:[\\s:：·—\\-（(].*)?$`, 'm');
  const match = headingRe.exec(normalized);
  if (!match) return null;
  const rest = normalized.slice(match.index + match[0].length);
  const nextHeading = rest.search(/^##\s+/m);
  return (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).trim();
}

export async function checkChapterSettlement(bookDir, chapterNumber, options = {}) {
  const num = Number(chapterNumber);
  const requireWikiLog = options.requireWikiLog !== false;
  const issues = [];
  const checks = {};

  const planPath = path.join(bookDir, '02-写作计划.json');
  const bookPath = path.join(bookDir, 'book.json');
  const plan = (await fileExists(planPath)) ? await readJson(planPath) : null;
  const book = (await fileExists(bookPath)) ? await readJson(bookPath) : null;

  if (!plan) {
    issues.push({ severity: 'error', code: 'missing_plan', message: '缺少 02-写作计划.json。' });
    return { passed: false, chapterNumber: num, checks, issues };
  }

  const chapters = Array.isArray(plan.chapters) ? plan.chapters : [];
  const entry = chapters.find((c) => Number(c.number ?? c.chapterNumber) === num) ?? null;
  checks.planEntry = Boolean(entry);
  if (!entry) {
    issues.push({ severity: 'error', code: 'missing_chapter_entry', message: `02-写作计划.json 中找不到第 ${num} 章记录。` });
    return { passed: false, chapterNumber: num, checks, issues };
  }

  const rawFilePath = entry.filePath ?? '';
  const absFilePath = rawFilePath
    ? (path.isAbsolute(rawFilePath) ? rawFilePath : path.join(bookDir, rawFilePath))
    : '';
  const hasFile = Boolean(absFilePath) && (await fileExists(absFilePath));
  checks.chapterFile = hasFile;

  let content = '';
  let wordCount = 0;
  let actualHash = '';
  if (!hasFile) {
    issues.push({
      severity: 'error',
      code: 'missing_chapter_file',
      message: rawFilePath ? `正文文件不存在：${rawFilePath}` : `第 ${num} 章未填写 filePath。`,
    });
  } else {
    content = await fs.readFile(absFilePath, 'utf8');
    wordCount = countReadableChars(content);
    actualHash = sha256(content);
    const minWords = Number(options.minWords ?? entry.minWords ?? plan.minWordsPerChapter ?? book?.minWordsPerChapter ?? 0);
    checks.wordCount = wordCount;
    checks.minWords = minWords;
    if (minWords > 0 && wordCount < minWords) {
      issues.push({
        severity: 'error',
        code: 'wordcount_below_min',
        message: `第 ${num} 章有效字数 ${wordCount}，低于目标下限 ${minWords}。`,
      });
    }

    checks.contentHashRecorded = Boolean(entry.content_hash);
    if (!entry.content_hash) {
      issues.push({
        severity: 'error',
        code: 'missing_content_hash',
        message: `第 ${num} 章未写入 content_hash，无法防静默篡改。`,
      });
    } else if (entry.content_hash !== actualHash) {
      issues.push({
        severity: 'error',
        code: 'content_hash_mismatch',
        message: `第 ${num} 章 content_hash 与磁盘正文不一致（可能定稿后被手改但未重新结账）。`,
      });
    }
  }

  const summaryPath = path.join(bookDir, '99-章节摘要.md');
  const summaryBody = (await fileExists(summaryPath))
    ? extractSummaryBody(await fs.readFile(summaryPath, 'utf8'), num)
    : null;
  checks.summaryRecorded = Boolean(summaryBody && summaryBody.length >= 10);
  if (!checks.summaryRecorded) {
    issues.push({
      severity: 'error',
      code: 'missing_chapter_summary',
      message: `99-章节摘要.md 缺少第 ${num} 章的有效摘要（至少 10 字）。`,
    });
  }

  if (requireWikiLog) {
    const wikiLogPath = path.join(bookDir, 'wiki', 'log.md');
    const logText = (await fileExists(wikiLogPath)) ? await fs.readFile(wikiLogPath, 'utf8') : '';
    const logRe = new RegExp(`(?:第\\s*0*${num}\\s*章|\\bch0*${num}\\b)`, 'i');
    checks.wikiLogUpdated = logRe.test(logText);
    if (!checks.wikiLogUpdated) {
      issues.push({
        severity: 'error',
        code: 'missing_wiki_log',
        message: `wiki/log.md 中未见第 ${num} 章的 Ingest 变更记录。`,
      });
    }
  }

  const timelinePath = path.join(bookDir, '05-角色状态时间线.json');
  if (await fileExists(timelinePath)) {
    const timeline = await readJson(timelinePath);
    const schemaCheck = validateCharacterTimeline(timeline);
    checks.timelineValid = schemaCheck.valid;
    if (!schemaCheck.valid) {
      for (const msg of schemaCheck.warnings) {
        issues.push({
          severity: options.strictTimeline ? 'error' : 'warning',
          code: 'invalid_timeline_schema',
          message: msg,
        });
      }
    }
    const hasEvent = Array.isArray(timeline?.events)
      && timeline.events.some((ev) => Number(ev.chapter) === num);
    checks.timelineEventRecorded = hasEvent;
    if (!hasEvent) {
      issues.push({
        severity: 'warning',
        code: 'no_timeline_event',
        message: `05-角色状态时间线.json 中暂无第 ${num} 章状态记录（若本章无状态变化可忽略）。`,
      });
    }
  }

  const graphReport = await validateGraphLedgers(bookDir);
  if (graphReport.stats.hasRelations || graphReport.stats.hasEvents) {
    checks.graphLedgersValid = graphReport.passed;
    for (const gi of graphReport.issues) {
      issues.push({
        severity: options.strictGraph && gi.severity === 'error' ? 'error' : 'warning',
        code: `graph_${gi.code}`,
        message: `[${gi.file}] ${gi.message}`,
      });
    }
  }

  const hasError = issues.some((item) => item.severity === 'error');
  return {
    passed: !hasError,
    chapterNumber: num,
    filePath: rawFilePath || null,
    checks,
    issues,
  };
}

export async function checkAllFinalizedSettlements(bookDir, options = {}) {
  const planPath = path.join(bookDir, '02-写作计划.json');
  if (!(await fileExists(planPath))) {
    return {
      passed: false,
      checkedCount: 0,
      results: [],
      issues: [{ severity: 'error', code: 'missing_plan', message: '缺少 02-写作计划.json。' }],
    };
  }
  const plan = await readJson(planPath);
  const chapters = (Array.isArray(plan.chapters) ? plan.chapters : [])
    .filter((c) => c.status === 'finalized' || c.status === 'completed')
    .sort((a, b) => Number(a.number ?? a.chapterNumber) - Number(b.number ?? b.chapterNumber));

  const results = [];
  for (const ch of chapters) {
    results.push(await checkChapterSettlement(bookDir, Number(ch.number ?? ch.chapterNumber), options));
  }
  return {
    passed: results.every((r) => r.passed),
    checkedCount: results.length,
    results,
  };
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [bookDirArg, chapterArg] = positional;
  if (!bookDirArg || (!chapterArg && !flags['all-finalized'])) {
    console.error('用法：node check_settlement.mjs <bookDir> <chapterNumber> [--min-words 2000] [--skip-wiki-log]\n      node check_settlement.mjs <bookDir> --all-finalized [--skip-wiki-log]');
    process.exit(2);
  }
  try {
    const bookDir = path.resolve(bookDirArg);
    const options = {
      minWords: flags['min-words'] !== undefined ? Number(flags['min-words']) : undefined,
      requireWikiLog: !flags['skip-wiki-log'],
      strictTimeline: Boolean(flags['strict-timeline']),
      strictGraph: Boolean(flags['strict-graph']),
    };
    const report = flags['all-finalized']
      ? await checkAllFinalizedSettlements(bookDir, options)
      : await checkChapterSettlement(bookDir, Number(chapterArg), options);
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
