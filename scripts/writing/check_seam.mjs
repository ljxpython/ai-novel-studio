import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileExists, parseArgs, readJson, splitParagraphs, stripFrontmatter } from './lib/common.mjs';

const REVIEW_QUESTIONS = [
  '时辰 / 天气 / 天数是否与上一章末尾连续（无“雪夜变白天”“今天变昨天”等语境穿帮）？',
  '地点 / 站位 / 伤势 / 随身道具与金额是否延续上章末尾状态？',
  '上章末尾抛出的悬念、秘密或情绪张力，本章前 3–5 段是否已自然接住或交代消化过程？',
  '开头是否被本章节的 mustInclude / 搞笑场景带偏，出现生硬跳场？',
];

function extractSceneTimeFromTimeline(timeline, chapterNumber) {
  const events = Array.isArray(timeline?.events) ? timeline.events : [];
  const matches = events.filter((ev) => Number(ev.chapter) === Number(chapterNumber) && ev.sceneTime);
  return matches.length > 0 ? String(matches[matches.length - 1].sceneTime) : null;
}

async function readChapterParagraphs(bookDir, entry) {
  if (!entry?.filePath) return null;
  const fullPath = path.isAbsolute(entry.filePath) ? entry.filePath : path.join(bookDir, entry.filePath);
  if (!(await fileExists(fullPath))) return null;
  const raw = await fs.readFile(fullPath, 'utf8');
  const body = stripFrontmatter(raw).replace(/^#{1,6}\s+.*$/gm, '').trim();
  return splitParagraphs(body);
}

export async function buildSeamCard(bookDir, targetChapter, options = {}) {
  const num = Number(targetChapter);
  const edgeParas = Math.max(1, Number(options.paragraphs ?? 6));
  const planPath = path.join(bookDir, '02-写作计划.json');
  if (!(await fileExists(planPath))) {
    throw new Error('缺少 02-写作计划.json，无法抽取接缝卡片。');
  }
  const plan = await readJson(planPath);
  const chapters = Array.isArray(plan.chapters) ? plan.chapters : [];
  const currEntry = chapters.find((c) => Number(c.number ?? c.chapterNumber) === num) ?? null;
  const prevEntry = chapters.find((c) => Number(c.number ?? c.chapterNumber) === num - 1) ?? null;
  if (!currEntry) {
    throw new Error(`02-写作计划.json 中找不到第 ${num} 章。`);
  }
  if (!prevEntry) {
    return {
      ok: true,
      targetChapter: num,
      previousChapter: null,
      note: '首章无前置接缝。',
      warnings: [],
    };
  }

  const timelinePath = path.join(bookDir, '05-角色状态时间线.json');
  const timeline = (await fileExists(timelinePath)) ? await readJson(timelinePath) : null;

  const prevSceneTime = prevEntry.sceneTime ?? extractSceneTimeFromTimeline(timeline, num - 1) ?? null;
  const currSceneTime = currEntry.sceneTime ?? extractSceneTimeFromTimeline(timeline, num) ?? null;
  const openingBridge = currEntry.openingBridge ?? null;

  const prevParas = await readChapterParagraphs(bookDir, prevEntry);
  const currParas = await readChapterParagraphs(bookDir, currEntry);

  const warnings = [];
  if (!prevParas) warnings.push(`上一章正文缺失：${prevEntry.filePath ?? `第 ${num - 1} 章`}`);
  if (!currParas) warnings.push(`本章正文缺失：${currEntry.filePath ?? `第 ${num} 章`}`);
  if (!prevSceneTime) warnings.push(`第 ${num - 1} 章缺少 sceneTime（时间坐标）。`);
  if (!currSceneTime) warnings.push(`第 ${num} 章缺少 sceneTime（时间坐标）。`);
  if (!openingBridge) warnings.push(`第 ${num} 章缺少 openingBridge（开头承接锚）。`);

  return {
    ok: Boolean(prevParas && currParas),
    previousChapter: num - 1,
    previousTitle: prevEntry.title ?? '',
    previousSceneTime: prevSceneTime,
    previousTail: prevParas ? prevParas.slice(-edgeParas) : [],
    targetChapter: num,
    targetTitle: currEntry.title ?? '',
    targetSceneTime: currSceneTime,
    openingBridge,
    targetHead: currParas ? currParas.slice(0, edgeParas) : [],
    mustInclude: Array.isArray(currEntry.mustInclude) ? currEntry.mustInclude : [],
    warnings,
    reviewQuestions: REVIEW_QUESTIONS,
  };
}

export async function buildAllWrittenSeamCards(bookDir, options = {}) {
  const planPath = path.join(bookDir, '02-写作计划.json');
  if (!(await fileExists(planPath))) {
    throw new Error('缺少 02-写作计划.json。');
  }
  const plan = await readJson(planPath);
  const written = (Array.isArray(plan.chapters) ? plan.chapters : [])
    .filter((c) => c.status !== 'pending' || Boolean(c.content_hash) || Number(c.wordCount) > 0)
    .map((c) => Number(c.number ?? c.chapterNumber))
    .filter((n) => Number.isFinite(n) && n > 1)
    .sort((a, b) => a - b);

  const cards = [];
  for (const num of written) {
    cards.push(await buildSeamCard(bookDir, num, options));
  }
  return {
    ok: cards.every((c) => c.ok),
    pairCount: cards.length,
    warningCount: cards.reduce((acc, c) => acc + c.warnings.length, 0),
    cards,
  };
}

function formatCardText(card) {
  if (!card.previousChapter) {
    return `=== 第 ${card.targetChapter} 章：${card.note} ===`;
  }
  const lines = [
    `=== 接缝审查卡片：第 ${card.previousChapter} 章「${card.previousTitle}」 → 第 ${card.targetChapter} 章「${card.targetTitle}」 ===`,
    `时间坐标：${card.previousSceneTime ?? '(未填写)'}  →  ${card.targetSceneTime ?? '(未填写)'}`,
    `开头承接锚（openingBridge）：${card.openingBridge ?? '(未填写)'}`,
  ];
  if (card.warnings.length > 0) {
    lines.push('结构提醒：');
    for (const w of card.warnings) lines.push(`  - [!] ${w}`);
  }
  lines.push(`--- 第 ${card.previousChapter} 章末尾 ---`);
  for (const p of card.previousTail) lines.push(p);
  lines.push(`--- 第 ${card.targetChapter} 章开头 ---`);
  for (const p of card.targetHead) lines.push(p);
  lines.push('--- 必答 4 问（结账前逐条核对） ---');
  card.reviewQuestions.forEach((q, idx) => lines.push(`  ${idx + 1}. ${q}`));
  return lines.join('\n');
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [bookDirArg, chapterArg] = positional;
  if (!bookDirArg || (!chapterArg && !flags.all)) {
    console.error('用法：node check_seam.mjs <bookDir> <chapterNumber> [--paragraphs 6] [--json]\n      node check_seam.mjs <bookDir> --all [--paragraphs 6] [--json]');
    process.exit(2);
  }
  try {
    const bookDir = path.resolve(bookDirArg);
    const options = { paragraphs: flags.paragraphs ? Number(flags.paragraphs) : 6 };
    if (flags.all) {
      const report = await buildAllWrittenSeamCards(bookDir, options);
      if (flags.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(`共抽取 ${report.pairCount} 组接缝 | 结构提醒 ${report.warningCount} 条\n`);
        for (const card of report.cards) {
          console.log(`${formatCardText(card)}\n`);
        }
      }
      process.exit(report.ok ? 0 : 1);
    }
    const card = await buildSeamCard(bookDir, Number(chapterArg), options);
    if (flags.json) {
      console.log(JSON.stringify(card, null, 2));
    } else {
      console.log(formatCardText(card));
    }
    process.exit(card.ok ? 0 : 1);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
