import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileExists, parseArgs, readJson, sha256, writeJsonAtomic } from './lib/common.mjs';
import { saveChapterSnapshot } from './studio_project.mjs';

function findChapterEntry(plan, chapterNumber) {
  const chapters = Array.isArray(plan?.chapters) ? plan.chapters : [];
  return chapters.find((item) => Number(item.number ?? item.chapterNumber) === Number(chapterNumber)) ?? null;
}

export function evaluateWriteGuard({
  chapterNumber,
  entry,
  currentContent = null,
  expectedHash = undefined,
  allowOverwriteFinalized = false,
}) {
  if (!entry) {
    return {
      allowed: false,
      decision: 'block',
      reason: 'chapter_not_in_plan',
      message: `章节 ${chapterNumber} 不在 02-写作计划.json 中，已拒绝写入。`,
    };
  }

  const currentHash = currentContent === null ? null : sha256(currentContent);

  if (entry.locked === true) {
    return {
      allowed: false,
      decision: 'block',
      reason: 'manual_locked',
      currentHash,
      message: `第 ${chapterNumber} 章已人工锁定（locked: true），禁止任何 Agent 或批量脚本覆盖正文。`,
    };
  }

  if (expectedHash !== undefined && expectedHash !== null && expectedHash !== '') {
    if (currentHash !== expectedHash) {
      return {
        allowed: false,
        decision: 'conflict',
        reason: 'hash_mismatch',
        expectedHash,
        currentHash,
        message: `第 ${chapterNumber} 章在读取后已被修改（expectedHash 与当前内容不一致），请重新读取后再操作。`,
      };
    }
  } else if (entry.content_hash && currentHash && entry.content_hash !== currentHash) {
    return {
      allowed: false,
      decision: 'conflict',
      reason: 'plan_hash_drift',
      expectedHash: entry.content_hash,
      currentHash,
      message: `第 ${chapterNumber} 章磁盘内容与 02-写作计划.json 记录的 content_hash 不一致，怀疑存在人工改动，已阻止覆盖。`,
    };
  }

  if (entry.status === 'finalized' && !allowOverwriteFinalized) {
    return {
      allowed: false,
      decision: 'block',
      reason: 'finalized_protected',
      currentHash,
      message: `第 ${chapterNumber} 章已定稿，如需改稿请先显式传入 --force-finalized 或走批注修稿流程。`,
    };
  }

  return {
    allowed: true,
    decision: 'allow',
    reason: 'ok',
    currentHash,
    message: `第 ${chapterNumber} 章通过写保护校验。`,
  };
}

export async function resolveChapterPath(bookDir, entry) {
  if (!entry?.filePath) {
    throw new Error('写作计划中该章节缺少 filePath 字段。');
  }
  return path.isAbsolute(entry.filePath) ? entry.filePath : path.join(bookDir, entry.filePath);
}

export async function checkChapterGuard(bookDir, chapterNumber, options = {}) {
  const planPath = path.join(bookDir, '02-写作计划.json');
  const plan = await readJson(planPath);
  const entry = findChapterEntry(plan, chapterNumber);
  const chapterPath = entry?.filePath ? await resolveChapterPath(bookDir, entry) : null;
  const currentContent = chapterPath && await fileExists(chapterPath)
    ? await fs.readFile(chapterPath, 'utf8')
    : null;
  return {
    planPath,
    plan,
    entry,
    chapterPath,
    result: evaluateWriteGuard({
      chapterNumber,
      entry,
      currentContent,
      expectedHash: options.expectedHash,
      allowOverwriteFinalized: options.allowOverwriteFinalized,
    }),
  };
}

export async function setChapterLock(bookDir, chapterNumber, locked) {
  const planPath = path.join(bookDir, '02-写作计划.json');
  const plan = await readJson(planPath);
  const entry = findChapterEntry(plan, chapterNumber);
  if (!entry) {
    throw new Error(`未在 02-写作计划.json 中找到第 ${chapterNumber} 章。`);
  }
  const chapterPath = await resolveChapterPath(bookDir, entry);
  const currentContent = await fileExists(chapterPath)
    ? await fs.readFile(chapterPath, 'utf8')
    : null;
  entry.locked = Boolean(locked);
  if (currentContent !== null) {
    entry.content_hash = sha256(currentContent);
  }
  entry.updatedAt = new Date().toISOString();
  await writeJsonAtomic(planPath, plan);
  return {
    chapterNumber: Number(chapterNumber),
    locked: entry.locked,
    content_hash: entry.content_hash ?? null,
    filePath: entry.filePath,
  };
}

export async function guardedWriteChapter(bookDir, chapterNumber, nextContent, options = {}) {
  const ctx = await checkChapterGuard(bookDir, chapterNumber, options);
  if (!ctx.result.allowed) {
    return ctx.result;
  }
  if (await fileExists(ctx.chapterPath)) {
    const previousContent = await fs.readFile(ctx.chapterPath, 'utf8');
    if (previousContent !== nextContent) {
      await saveChapterSnapshot(bookDir, chapterNumber, previousContent);
    }
  }
  await fs.mkdir(path.dirname(ctx.chapterPath), { recursive: true });
  const tmpPath = path.join(
    path.dirname(ctx.chapterPath),
    `.${path.basename(ctx.chapterPath)}.${process.pid}.${Date.now()}.tmp`,
  );
  await fs.writeFile(tmpPath, nextContent, 'utf8');
  await fs.rename(tmpPath, ctx.chapterPath);

  ctx.entry.content_hash = sha256(nextContent);
  ctx.entry.updatedAt = new Date().toISOString();
  if (options.status) {
    ctx.entry.status = options.status;
  }
  await writeJsonAtomic(ctx.planPath, ctx.plan);
  return {
    allowed: true,
    decision: 'written',
    reason: 'ok',
    content_hash: ctx.entry.content_hash,
    filePath: ctx.entry.filePath,
  };
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [command, bookDirArg, chapterArg] = positional;
  if (!command || !bookDirArg || !chapterArg) {
    console.error('用法：node write_guard.mjs <check|lock|unlock|hash> <bookDir> <chapterNumber> [--expected-hash <sha256>] [--force-finalized]');
    process.exit(2);
  }
  const bookDir = path.resolve(bookDirArg);
  const chapterNumber = Number(chapterArg);
  if (!Number.isInteger(chapterNumber) || chapterNumber < 1) {
    console.error(`无效的章节编号：${chapterArg}`);
    process.exit(2);
  }

  try {
    if (command === 'check') {
      const ctx = await checkChapterGuard(bookDir, chapterNumber, {
        expectedHash: typeof flags['expected-hash'] === 'string' ? flags['expected-hash'] : undefined,
        allowOverwriteFinalized: Boolean(flags['force-finalized']),
      });
      console.log(JSON.stringify(ctx.result, null, 2));
      process.exit(ctx.result.allowed ? 0 : 1);
    }
    if (command === 'lock') {
      const res = await setChapterLock(bookDir, chapterNumber, true);
      console.log(JSON.stringify(res, null, 2));
      process.exit(0);
    }
    if (command === 'unlock') {
      const res = await setChapterLock(bookDir, chapterNumber, false);
      console.log(JSON.stringify(res, null, 2));
      process.exit(0);
    }
    if (command === 'hash') {
      const ctx = await checkChapterGuard(bookDir, chapterNumber);
      console.log(JSON.stringify({ chapterNumber, content_hash: ctx.result.currentHash }, null, 2));
      process.exit(0);
    }
    console.error(`未知命令：${command}`);
    process.exit(2);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main();
}
