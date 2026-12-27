import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileExists, parseArgs, readJson } from './lib/common.mjs';

export function checkForeshadowLedger(ledger, currentChapter, defaultDormantLimit = 5) {
  const dormantLimit = Number(ledger?.dormantThresholdChapters ?? defaultDormantLimit);
  const items = Array.isArray(ledger?.items) ? ledger.items : [];
  const findings = [];
  const upcomingReveals = [];
  const stats = {
    total: items.length,
    open: 0,
    resolved: 0,
    overdue: 0,
    dormant: 0,
    dueNow: 0,
    revealDue: 0,
    scheduledLongRange: 0,
  };

  for (const item of items) {
    const status = item.status ?? 'open';
    if (status === 'resolved' || status === 'dropped') {
      stats.resolved += 1;
      continue;
    }
    stats.open += 1;
    const planted = Number(item.plantedChapter ?? 0);
    const lastTouched = Number(item.lastMentionedChapter ?? planted);
    const expected = item.expectedResolveChapter !== undefined && item.expectedResolveChapter !== null
      ? Number(item.expectedResolveChapter)
      : null;

    const revealPlan = Array.isArray(item.revealPlan) ? item.revealPlan : [];
    const pendingSteps = revealPlan
      .filter((step) => !step?.done && Number.isFinite(Number(step?.chapter)))
      .map((step) => ({ ...step, chapter: Number(step.chapter) }));
    const hasFutureScheduledBeat = pendingSteps.some((step) => step.chapter > currentChapter + 2);
    const hasMissedBeat = pendingSteps.some((step) => step.chapter < currentChapter);

    if (expected !== null && currentChapter > expected) {
      stats.overdue += 1;
      findings.push({
        id: item.id,
        title: item.title,
        kind: 'overdue',
        severity: 'high',
        plantedChapter: planted,
        expectedResolveChapter: expected,
        lastMentionedChapter: lastTouched,
        message: `伏笔「${item.title}」原定第 ${expected} 章回收，当前已到第 ${currentChapter} 章（逾期 ${currentChapter - expected} 章）。`,
      });
    } else if (expected !== null && currentChapter === expected) {
      stats.dueNow += 1;
      findings.push({
        id: item.id,
        title: item.title,
        kind: 'due_now',
        severity: 'medium',
        plantedChapter: planted,
        expectedResolveChapter: expected,
        lastMentionedChapter: lastTouched,
        message: `伏笔「${item.title}」计划于本章（第 ${currentChapter} 章）回收或推进。`,
      });
    } else if (hasFutureScheduledBeat && !hasMissedBeat) {
      // 配有明确远期 revealPlan 台阶的跨卷长伏笔按计划潜伏，避免每几章刷沉寂噪音
      stats.scheduledLongRange += 1;
    } else if (currentChapter - lastTouched >= dormantLimit) {
      stats.dormant += 1;
      findings.push({
        id: item.id,
        title: item.title,
        kind: 'dormant',
        severity: 'medium',
        plantedChapter: planted,
        expectedResolveChapter: expected,
        lastMentionedChapter: lastTouched,
        message: `伏笔「${item.title}」已连续 ${currentChapter - lastTouched} 章未推进（阈值 ${dormantLimit} 章）。`,
      });
    }

    for (const step of pendingSteps) {
      const stepCh = step.chapter;
      // 提前 2 章至逾期 1 章内提示暴露台阶，避免到回收章才生硬硬塞
      if (stepCh >= currentChapter - 1 && stepCh <= currentChapter + 2) {
        const isNow = stepCh <= currentChapter;
        if (isNow) stats.revealDue += 1;
        upcomingReveals.push({
          id: item.id,
          title: item.title,
          targetChapter: stepCh,
          stage: step.stage ?? '推进',
          hint: step.hint ?? '',
          urgency: stepCh < currentChapter ? 'missed' : (stepCh === currentChapter ? 'now' : 'upcoming'),
        });
      }
    }
  }

  upcomingReveals.sort((a, b) => a.targetChapter - b.targetChapter || a.id.localeCompare(b.id));

  return {
    currentChapter,
    dormantLimit,
    stats,
    passed: stats.overdue === 0,
    findings,
    upcomingReveals,
  };
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [ledgerFile] = positional;
  if (!ledgerFile || !flags.chapter) {
    console.error('用法：node check_foreshadow.mjs <04-伏笔账本.json> --chapter <N> [--dormant-limit <5>] [--json]');
    process.exit(2);
  }
  try {
    const resolved = path.resolve(ledgerFile);
    if (!(await fileExists(resolved))) {
      console.error(`未找到伏笔账本文件：${resolved}`);
      process.exit(2);
    }
    const ledger = await readJson(resolved);
    const report = checkForeshadowLedger(
      ledger,
      Number(flags.chapter),
      flags['dormant-limit'] ? Number(flags['dormant-limit']) : undefined,
    );
    if (flags.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`第 ${report.currentChapter} 章伏笔体检 | 活跃=${report.stats.open} 逾期=${report.stats.overdue} 当章到期=${report.stats.dueNow} 沉寂=${report.stats.dormant} 潜伏=${report.stats.scheduledLongRange} 台阶提示=${report.upcomingReveals.length}`);
      for (const f of report.findings) {
        console.log(`- [${f.severity}] ${f.message}`);
      }
      for (const r of report.upcomingReveals) {
        console.log(`- [reveal:${r.urgency}] 第 ${r.targetChapter} 章「${r.title}」(${r.stage})：${r.hint}`);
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
