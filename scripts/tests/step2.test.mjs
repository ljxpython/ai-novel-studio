import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readJson, sha256 } from '../writing/lib/common.mjs';
import {
  checkChapterGuard,
  evaluateWriteGuard,
  guardedWriteChapter,
  setChapterLock,
} from '../writing/write_guard.mjs';
import { analyzeProseQuality, verifyEvidenceQuotes } from '../writing/check_prose_quality.mjs';
import { checkForeshadowLedger } from '../writing/check_foreshadow.mjs';
import {
  buildContextPack,
  parseChapterSummariesBefore,
  retrieveKnowledge,
  sliceCharacterTimelineBefore,
  validateCharacterTimeline,
} from '../writing/context_pack.mjs';
import { createBookProject } from '../writing/studio_project.mjs';
import { checkAllFinalizedSettlements, checkChapterSettlement } from '../writing/check_settlement.mjs';
import { buildAllWrittenSeamCards, buildSeamCard } from '../writing/check_seam.mjs';
import { lintBookWiki } from '../writing/lint_wiki.mjs';
import { exportBookToFanqieTxt, formatForFanqie, splitSmartParagraphs } from '../export/export_fanqie.mjs';

const ANTI_AI_RULES_PATH = new URL('../../assets/anti-ai/rules.json', import.meta.url);
const STYLE_TEMPLATES_PATH = new URL('../../assets/styles/templates.json', import.meta.url);

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-novel-studio-'));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('assets: anti-ai rules and style templates are valid and non-empty', async () => {
  const antiAi = await readJson(ANTI_AI_RULES_PATH);
  const styles = await readJson(STYLE_TEMPLATES_PATH);
  assert.ok(Array.isArray(antiAi.rules) && antiAi.rules.length >= 6);
  for (const rule of antiAi.rules) {
    assert.ok(rule.id && rule.name && rule.severity && Array.isArray(rule.patterns));
    for (const pattern of rule.patterns) {
      assert.doesNotThrow(() => new RegExp(pattern, 'g'));
    }
  }
  assert.ok(Array.isArray(styles.styles) && styles.styles.length >= 5);
});

test('write_guard: blocks locked chapters, hash mismatch, and finalized overwrites', async () => {
  await withTempDir(async (dir) => {
    const chFile = '第0001章-开端.md';
    const initialBody = '# 第1章 开端\n\n雨砸在玻璃上。\n';
    await fs.writeFile(path.join(dir, chFile), initialBody, 'utf8');
    await fs.writeFile(
      path.join(dir, '02-写作计划.json'),
      JSON.stringify({
        chapters: [
          { number: 1, title: '开端', status: 'draft', locked: false, content_hash: sha256(initialBody), filePath: chFile },
        ],
      }, null, 2),
      'utf8',
    );

    // 正常写入成功并更新 hash
    const okWrite = await guardedWriteChapter(dir, 1, '# 第1章 开端\n\n他推开门。\n');
    assert.equal(okWrite.allowed, true);
    assert.equal(okWrite.decision, 'written');

    // expectedHash 不一致时拒绝写入
    const conflict = await guardedWriteChapter(dir, 1, '错误覆盖', { expectedHash: 'deadbeef' });
    assert.equal(conflict.allowed, false);
    assert.equal(conflict.reason, 'hash_mismatch');
    assert.match(await fs.readFile(path.join(dir, chFile), 'utf8'), /他推开门/);

    // 人工锁定后拒绝一切写入
    await setChapterLock(dir, 1, true);
    const lockedRes = await guardedWriteChapter(dir, 1, '企图覆盖锁定稿');
    assert.equal(lockedRes.allowed, false);
    assert.equal(lockedRes.reason, 'manual_locked');
    assert.match(await fs.readFile(path.join(dir, chFile), 'utf8'), /他推开门/);

    // 磁盘出现未记录的手改时触发 plan_hash_drift
    await setChapterLock(dir, 1, false);
    await fs.writeFile(path.join(dir, chFile), '人类手改内容', 'utf8');
    const drift = await checkChapterGuard(dir, 1);
    assert.equal(drift.result.allowed, false);
    assert.equal(drift.result.reason, 'plan_hash_drift');

    // 已定稿默认禁止直接覆盖
    const finalizedOutcome = evaluateWriteGuard({
      chapterNumber: 1,
      entry: { number: 1, status: 'finalized', locked: false },
      currentContent: '已定稿正文',
    });
    assert.equal(finalizedOutcome.allowed, false);
    assert.equal(finalizedOutcome.reason, 'finalized_protected');
  });
});

test('check_prose_quality: catches anti-ai phrases, leakage, long paragraphs, forbidden aliases, and exited characters', async () => {
  const { rules } = await readJson(ANTI_AI_RULES_PATH);
  const sample = [
    '# 第5章 试探',
    '',
    '他嘴角勾起一抹弧度，眼神中闪过一丝寒意。',
    '他把领带夹摘下来，又摸了摸那枚袖扣。',
    '他不是生气，而是失望透顶。',
    '或许这就是生活，真正重要的是向前看。',
    '周强推门走进来。',
    '[此处填写打斗过程]',
    '字数共八个字。',
    '长'.repeat(130) + '。',
  ].join('\n');

  const hardRules = {
    canonicalTerms: [{ canonical: '领带夹', forbiddenAliases: ['袖扣'] }],
    exitedCharacters: [{ name: '周强', exitedAtChapter: 3, reason: '已入狱' }],
  };

  const report = analyzeProseQuality({
    content: sample,
    rules,
    hardRules,
    chapterNumber: 5,
    maxParagraphChars: 120,
  });

  assert.equal(report.passed, false);
  assert.ok(report.summary.critical >= 1);
  assert.ok(report.summary.high >= 3);
  const ruleIds = new Set(report.issues.map((i) => i.ruleId));
  assert.ok(ruleIds.has('cliche-phrases'));
  assert.ok(ruleIds.has('engineering-leak'));
  assert.ok(ruleIds.has('ending-elevation'));
  assert.ok(ruleIds.has('negation-flip'));
  assert.ok(ruleIds.has('forbidden-alias'));
  assert.ok(ruleIds.has('exited-character-mention'));
  assert.ok(ruleIds.has('long-paragraph'));
  assert.equal(report.selfCountHints.length, 1);

  const evidence = await verifyEvidenceQuotes(sample, ['他把领带夹摘下来', '不存在的幻觉引文']);
  assert.equal(evidence[0].verified, true);
  assert.equal(evidence[1].verified, false);

  const strictReport = analyzeProseQuality({
    content: [
      '# 第1章 排版测试',
      '',
      '雨停了。他推开门。',
      '沈照抬手说道：“这剑得修。”',
      '他转身看向窗外。',
      '“多少钱？”',
    ].join('\n'),
    rules: [],
    maxParagraphChars: 80,
    maxSentencesPerParagraph: 1,
    strictDialogueLine: true,
  });
  const strictIds = strictReport.issues.map((i) => `${i.ruleId}@L${i.line}`);
  assert.ok(strictIds.includes('multi-sentence-paragraph@L3'));
  assert.ok(strictIds.includes('dialogue-mixed-with-narration@L4'));
  assert.ok(!strictIds.some((id) => id.endsWith('@L5')));
  assert.ok(!strictIds.some((id) => id.endsWith('@L6')));
});

test('check_foreshadow: detects overdue, due_now, and dormant clues while ignoring resolved items', () => {
  const ledger = {
    dormantThresholdChapters: 4,
    items: [
      { id: 'f1', title: '旧手机来历', plantedChapter: 1, lastMentionedChapter: 1, expectedResolveChapter: 20, status: 'open' },
      { id: 'f2', title: '伪造签名', plantedChapter: 1, lastMentionedChapter: 4, expectedResolveChapter: 5, status: 'open' },
      { id: 'f3', title: '暗门钥匙', plantedChapter: 2, lastMentionedChapter: 3, expectedResolveChapter: 6, status: 'open' },
      { id: 'f4', title: '已回收线索', plantedChapter: 1, lastMentionedChapter: 1, expectedResolveChapter: 2, status: 'resolved' },
    ],
  };

  const report = checkForeshadowLedger(ledger, 6);
  assert.equal(report.passed, false);
  assert.equal(report.stats.open, 3);
  assert.equal(report.stats.resolved, 1);
  assert.equal(report.stats.overdue, 1);
  assert.equal(report.stats.dueNow, 1);
  assert.equal(report.stats.dormant, 1);

  const revealLedger = {
    dormantThresholdChapters: 8,
    items: [
      {
        id: 'r1',
        title: '背刺旧伤',
        plantedChapter: 5,
        lastMentionedChapter: 15,
        expectedResolveChapter: 130,
        status: 'open',
        revealPlan: [
          { chapter: 5, stage: '暗埋', hint: '已完成', done: true },
          { chapter: 16, stage: 'missed', hint: '漏掉的一步', done: false },
          { chapter: 17, stage: '疑云', hint: '瞥见剑痕', done: false },
          { chapter: 19, stage: '未来预告', hint: '即将推进', done: false },
          { chapter: 30, stage: '太远', hint: '暂不提示', done: false },
        ],
      },
    ],
  };
  const revealReport = checkForeshadowLedger(revealLedger, 17);
  assert.equal(revealReport.stats.revealDue, 2);
  assert.deepEqual(
    revealReport.upcomingReveals.map((r) => `${r.targetChapter}:${r.urgency}`),
    ['16:missed', '17:now', '19:upcoming'],
  );

  // 含远期 revealPlan 台阶且无错漏台阶的跨卷长伏笔：不应误报 dormant 噪音
  const longRangeLedger = {
    dormantThresholdChapters: 8,
    items: [
      {
        id: 'lr1',
        title: '锚桩渗漏毒苔',
        plantedChapter: 1,
        lastMentionedChapter: 1,
        expectedResolveChapter: 460,
        status: 'open',
        revealPlan: [
          { chapter: 1, stage: '暗埋', hint: '已完成', done: true },
          { chapter: 185, stage: '再现', hint: '地下私渠再见', done: false },
          { chapter: 460, stage: '引爆', hint: '卷五收网', done: false },
        ],
      },
    ],
  };
  const longRangeReport = checkForeshadowLedger(longRangeLedger, 25);
  assert.equal(longRangeReport.stats.dormant, 0);
  assert.equal(longRangeReport.stats.scheduledLongRange, 1);
  assert.equal(longRangeReport.findings.length, 0);
});

test('context_pack: enforces temporal fence (maxChapter < N) and puts voice anchors at the end', async () => {
  await withTempDir(async (dir) => {
    await fs.mkdir(path.join(dir, 'wiki'), { recursive: true });
    await fs.mkdir(path.join(dir, 'raw'), { recursive: true });
    await fs.mkdir(path.join(dir, 'summaries'), { recursive: true });

    await fs.writeFile(path.join(dir, 'wiki', 'index.md'), '# 索引\n- [[林澈]]\n', 'utf8');
    await fs.writeFile(path.join(dir, 'wiki', 'past.md'), '---\nchapter: 2\n---\n林澈拿到启动资金。', 'utf8');
    await fs.writeFile(path.join(dir, 'wiki', 'future.md'), '---\nchapter: 10\n---\n林澈收购盛海集团。', 'utf8');
    await fs.writeFile(path.join(dir, 'summaries', 'arc-001.md'), '前弧摘要：破局完成。', 'utf8');
    await fs.writeFile(path.join(dir, '03-文风与红线.md'), '# 文风\n## 校准段落\n短句快节奏。他推开门，雨停了。', 'utf8');
    await fs.writeFile(path.join(dir, '第0002章-落子.md'), '# 第2章 落子\n\n他合上账本，看向窗外。', 'utf8');
    await fs.writeFile(
      path.join(dir, '02-写作计划.json'),
      JSON.stringify({
        chapters: [
          { number: 2, title: '落子', status: 'finalized', filePath: '第0002章-落子.md' },
          { number: 3, title: '反杀', status: 'pending', characters: ['林澈'], filePath: '第0003章-反杀.md' },
        ],
      }, null, 2),
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, '05-角色状态时间线.json'),
      JSON.stringify({
        events: [
          { chapter: 1, character: '林澈', location: '出租屋', inventory_or_money: '23400' },
          { chapter: 2, character: '林澈', location: '古玩街', inventory_or_money: '700000' },
          { chapter: 5, character: '林澈', location: '总部', inventory_or_money: '9999999' },
        ],
      }, null, 2),
      'utf8',
    );

    const facts = sliceCharacterTimelineBefore(
      await readJson(path.join(dir, '05-角色状态时间线.json')),
      3,
      ['林澈'],
    );
    assert.equal(facts['林澈'].location, '古玩街');
    assert.equal(facts['林澈'].inventory_or_money, '700000');

    const hits = await retrieveKnowledge('林澈', { bookDir: dir, maxChapter: 3 });
    assert.ok(hits.some((h) => h.file.includes('past.md')));
    assert.ok(!hits.some((h) => h.file.includes('future.md')));

    const pack = await buildContextPack(dir, 3, { query: '林澈' });
    assert.equal(pack.characterHardFacts['林澈'].asOfChapter, 2);
    assert.equal(pack.knowledgeHits.length, 1);
    assert.match(pack.voiceAnchors.previousChapterTail, /合上账本/);
    assert.match(pack.voiceAnchors.styleCalibration, /短句快节奏/);
    const keys = Object.keys(pack);
    assert.equal(keys[keys.length - 1], 'voiceAnchors');

    // 自动挂载本章 characters[] 对应的 wiki/characters/<角色>.md（遵守时序围栏）
    await fs.mkdir(path.join(dir, 'wiki', 'characters'), { recursive: true });
    await fs.writeFile(path.join(dir, 'wiki', 'characters', '林澈.md'), '---\nchapter: 1\n---\n# 林澈\n- 年龄：24 岁。', 'utf8');
    await fs.writeFile(path.join(dir, 'wiki', 'characters', '未来反派.md'), '---\nchapter: 10\n---\n# 未来反派\n- 剧透。', 'utf8');
    const charPack = await buildContextPack(dir, 3, { characters: ['林澈', '未来反派', '未建页配角'] });
    assert.equal(charPack.characterWikiPages.length, 1);
    assert.equal(charPack.characterWikiPages[0].character, '林澈');
    assert.match(charPack.characterWikiPages[0].content, /24 岁/);
    assert.equal(Object.keys(charPack).at(-1), 'voiceAnchors');
  });
});

test('context_pack: injects coreContract, layered vol/arc summaries, and temporal-fenced recent 5 summaries', async () => {
  await withTempDir(async (dir) => {
    await fs.mkdir(path.join(dir, 'summaries'), { recursive: true });
    await fs.writeFile(
      path.join(dir, '01-大纲.md'),
      '# 大纲\n\n## 核心契约\n主角复仇不隔夜，金手指每次使用消耗记忆。\n\n## 章节规划\n',
      'utf8',
    );
    await fs.writeFile(path.join(dir, 'summaries', 'vol-01.md'), '第一卷：完成破局。', 'utf8');
    await fs.writeFile(path.join(dir, 'summaries', 'arc-001.md'), '弧1：拿下启动资金。', 'utf8');
    const summaryText = [
      '# 章节摘要',
      '## 第1章 开端\n第一章内容摘要足够长。',
      '## 第2章 转折\n第二章内容摘要足够长。',
      '## 第3章 破局\n第三章内容摘要足够长。',
      '## 第4章 反击\n第四章内容摘要足够长。',
      '## 第5章 余波\n第五章内容摘要足够长。',
      '## 第6章 未来\n第六章未来内容不能剧透。',
      '## 第7章 目标\n第七章本身也不能读。',
    ].join('\n\n');
    await fs.writeFile(path.join(dir, '99-章节摘要.md'), summaryText, 'utf8');

    const recent = parseChapterSummariesBefore(summaryText, 7, 5);
    assert.deepEqual(recent.map((r) => r.chapter), [2, 3, 4, 5, 6]);

    const pack = await buildContextPack(dir, 7);
    assert.match(pack.coreContract, /金手指每次使用消耗记忆/);
    assert.equal(pack.volumeSummaries.length, 1);
    assert.equal(pack.arcSummaries.length, 1);
    assert.deepEqual(pack.recentChapterSummaries.map((r) => r.chapter), [2, 3, 4, 5, 6]);
    const keys = Object.keys(pack);
    assert.equal(keys[keys.length - 1], 'voiceAnchors');

    // coreContract 默认不再静默截断 300 字，防止末尾底线/禁区丢失
    const longTail = '【底线】绝不拿活人替自己填账。';
    await fs.writeFile(
      path.join(dir, 'book.json'),
      JSON.stringify({ coreContract: `${'规则'.repeat(200)}${longTail}` }),
      'utf8',
    );
    const longPack = await buildContextPack(dir, 7);
    assert.ok(longPack.coreContract.endsWith(longTail));
    assert.ok(longPack.coreContract.length > 300);

    // activeVolumePrep 独立保留最新 vol-XX-prep.md 全文，不被大量 arc-*.md 挤出，且 arc/vol/folded 不静默截断或重复
    const prepTail = '【卷末硬指标】本卷红笔严格限用5次。';
    const arcTail = '【弧末锚点】未收伏笔余额与冷却清单。';
    await fs.writeFile(path.join(dir, 'summaries', 'vol-01-prep.md'), `${'筹备详情。'.repeat(300)}${prepTail}`, 'utf8');
    for (const a of ['arc-002.md', 'arc-003.md', 'arc-004.md', 'arc-005.md']) {
      await fs.writeFile(path.join(dir, 'summaries', a), `${'弧摘要正文。'.repeat(300)}${arcTail}`, 'utf8');
    }
    const prepPack = await buildContextPack(dir, 7);
    assert.ok(prepPack.activeVolumePrep);
    assert.match(prepPack.activeVolumePrep.file, /vol-01-prep\.md$/);
    assert.ok(prepPack.activeVolumePrep.content.endsWith(prepTail));
    assert.ok(prepPack.activeVolumePrep.content.length > 1200);
    assert.equal(prepPack.arcSummaries.length, 3);
    assert.ok(prepPack.arcSummaries.every((a) => a.excerpt.endsWith(arcTail)));
    assert.equal(prepPack.foldedSummaries.length, 0);
    // 显式传上限时才截断并附 [TRUNCATED] 标记，严禁静默砍尾
    const cappedPack = await buildContextPack(dir, 7, { summaryMaxChars: 50 });
    assert.match(cappedPack.activeVolumePrep.content, /\[TRUNCATED:/);
    assert.equal(Object.keys(prepPack)[Object.keys(prepPack).length - 1], 'voiceAnchors');
  });
});

test('check_seam: extracts tail/head paragraphs, sceneTime, openingBridge, and missing-field warnings', async () => {
  await withTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, '第0001章-雪夜.md'), '# 第1章 雪夜\n\n雪下大了。\n\n门开了。\n\n古剑在哭。\n', 'utf8');
    await fs.writeFile(path.join(dir, '第0002章-清晨.md'), '# 第2章 清晨\n\n一夜没合眼。\n\n天亮了。\n\n她擦桌子削掉桌角。\n', 'utf8');
    await fs.writeFile(
      path.join(dir, '02-写作计划.json'),
      JSON.stringify({
        chapters: [
          { chapterNumber: 1, title: '雪夜', sceneTime: '第1天·雪夜', status: 'finalized', filePath: '第0001章-雪夜.md' },
          { chapterNumber: 2, title: '清晨', sceneTime: '第2天·清晨', openingBridge: '先交代消化昨夜古剑哭声', status: 'finalized', filePath: '第0002章-清晨.md' },
          { chapterNumber: 3, title: '缺失', status: 'in_progress', filePath: '第0003章-不存在.md' },
        ],
      }),
      'utf8',
    );

    const card = await buildSeamCard(dir, 2, { paragraphs: 2 });
    assert.equal(card.ok, true);
    assert.equal(card.previousSceneTime, '第1天·雪夜');
    assert.equal(card.targetSceneTime, '第2天·清晨');
    assert.equal(card.openingBridge, '先交代消化昨夜古剑哭声');
    assert.equal(card.previousTail.length, 2);
    assert.equal(card.targetHead.length, 2);
    assert.equal(card.warnings.length, 0);
    assert.equal(card.reviewQuestions.length, 4);

    const pack = await buildContextPack(dir, 2);
    assert.equal(pack.seamContract.previousSceneTime, '第1天·雪夜');
    assert.equal(pack.seamContract.targetSceneTime, '第2天·清晨');
    assert.equal(pack.seamContract.openingBridge, '先交代消化昨夜古剑哭声');

    const all = await buildAllWrittenSeamCards(dir);
    assert.equal(all.pairCount, 2);
    assert.equal(all.ok, false); // 第 3 章文件不存在
    assert.ok(all.warningCount >= 2);
  });
});

test('check_settlement: enforces wordcount, hash integrity, summary, and wiki log entry', async () => {
  await withTempDir(async (dir) => {
    await fs.mkdir(path.join(dir, 'wiki'), { recursive: true });
    const chFile = '第0001章-试水.md';
    const goodBody = `# 第1章 试水\n\n${'林澈推开门走进雨夜。'.repeat(12)}\n`;
    await fs.writeFile(path.join(dir, chFile), goodBody, 'utf8');
    await fs.writeFile(
      path.join(dir, '02-写作计划.json'),
      JSON.stringify({
        minWordsPerChapter: 50,
        chapters: [
          {
            chapterNumber: 1,
            title: '试水',
            status: 'finalized',
            content_hash: sha256(goodBody),
            filePath: chFile,
          },
          {
            chapterNumber: 2,
            title: '未结账',
            status: 'finalized',
            content_hash: 'bad-hash',
            filePath: '第0002章-不存在.md',
          },
        ],
      }, null, 2),
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, '99-章节摘要.md'),
      '# 章节摘要\n\n## 第1章 试水\n林澈雨夜出发，正式开启反击并留下关键线索。\n\n## 第10章 无关\n不应该误匹配第1章。\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'wiki', 'log.md'),
      '# Wiki 变更日志\n\n- 2026-12-25 第1章 定稿 Ingest：新增林澈。\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, '05-角色状态时间线.json'),
      JSON.stringify({ events: [{ chapter: 1, character: '林澈', location: '街口' }] }),
      'utf8',
    );

    const ok = await checkChapterSettlement(dir, 1);
    assert.equal(ok.passed, true);
    assert.equal(ok.checks.summaryRecorded, true);
    assert.equal(ok.checks.wikiLogUpdated, true);
    assert.equal(ok.checks.timelineEventRecorded, true);

    const bad = await checkChapterSettlement(dir, 2);
    assert.equal(bad.passed, false);
    const badCodes = new Set(bad.issues.map((i) => i.code));
    assert.ok(badCodes.has('missing_chapter_file'));
    assert.ok(badCodes.has('missing_chapter_summary'));
    assert.ok(badCodes.has('missing_wiki_log'));

    const all = await checkAllFinalizedSettlements(dir);
    assert.equal(all.passed, false);
    assert.equal(all.checkedCount, 2);

    // 正文被静默手改但 hash 未更新 -> 必须拦截
    await fs.writeFile(path.join(dir, chFile), `${goodBody}\n手改追加。\n`, 'utf8');
    const drifted = await checkChapterSettlement(dir, 1);
    assert.equal(drifted.passed, false);
    assert.ok(drifted.issues.some((i) => i.code === 'content_hash_mismatch'));
  });
});

test('lint_wiki: detects broken links, unindexed/orphan pages, forbidden aliases, and exited active chars', async () => {
  await withTempDir(async (dir) => {
    await fs.mkdir(path.join(dir, 'wiki', 'characters'), { recursive: true });
    await fs.writeFile(
      path.join(dir, 'wiki', 'index.md'),
      '# 索引\n- [[林澈]]\n- [[周强]]\n',
      'utf8',
    );
    await fs.writeFile(path.join(dir, 'wiki', 'log.md'), '# 日志\n- [[不存在的日志占位]]\n', 'utf8');
    await fs.writeFile(
      path.join(dir, 'wiki', 'characters', '林澈.md'),
      '---\nchapter: 1\nstatus: active\n---\n# 林澈\n\n他带着袖扣去见`[[示例代码不算断链]]`。\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'wiki', 'characters', '周强.md'),
      '---\nchapter: 1\nstatus: active\n---\n# 周强\n\n前期反派。\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, 'wiki', 'characters', '路人甲.md'),
      '---\nchapter: 2\n---\n# 路人甲\n\n无人引用的孤立页。\n',
      'utf8',
    );
    await fs.writeFile(
      path.join(dir, '06-硬数字与规则表.json'),
      JSON.stringify({
        canonicalTerms: [{ canonical: '领带夹', forbiddenAliases: ['袖扣'] }],
        exitedCharacters: [{ name: '周强', exitedAtChapter: 3, reason: '已入狱' }],
      }),
      'utf8',
    );

    const report = await lintBookWiki(dir);
    assert.equal(report.passed, false);
    assert.equal(report.stats.brokenLinks, 1); // 只计 log.md 那条真实断链，忽略行内代码
    assert.equal(report.stats.unindexedPages, 1);
    assert.equal(report.stats.orphanPages, 1);
    assert.equal(report.stats.aliasConflicts, 1);
    assert.equal(report.stats.exitedStatusConflicts, 1);
    assert.ok(report.issues.some((i) => i.code === 'broken_wikilink' && i.target === '不存在的日志占位'));
    assert.ok(report.issues.some((i) => i.code === 'forbidden_alias_conflict'));
    assert.ok(report.issues.some((i) => i.code === 'exited_character_active'));
  });
});

test('export_fanqie: splits long narration into short paragraphs without breaking dialogue quotes', async () => {
  const mixed = '雨下得很大，街上几乎没有行人。林澈推开玻璃门，冷声问道：“你确定要现在动手？出了事没人替你兜底！”店里瞬间安静下来。';
  const parts = splitSmartParagraphs(mixed, 20);
  assert.ok(parts.length >= 3);
  assert.ok(parts.some((p) => p.includes('“你确定要现在动手？出了事没人替你兜底！”')));

  const formatted = formatForFanqie(`---\ntitle: 测试\n---\n# 第1章 测试\n\n${mixed}\n`, { minSplitLength: 20 });
  assert.doesNotMatch(formatted, /^---/);
  assert.match(formatted, /“你确定要现在动手？出了事没人替你兜底！”/);

  await withTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, '第0001章-一.md'), '# 第1章 一\n\n正文一。', 'utf8');
    await fs.writeFile(path.join(dir, '第0002章-二.md'), '# 第2章 二\n\n草稿二。', 'utf8');
    await fs.writeFile(
      path.join(dir, '02-写作计划.json'),
      JSON.stringify({
        chapters: [
          { number: 1, title: '一', status: 'finalized', filePath: '第0001章-一.md' },
          { number: 2, title: '二', status: 'draft', filePath: '第0002章-二.md' },
        ],
      }),
      'utf8',
    );
    const out = path.join(dir, 'out', 'fanqie.txt');
    const res = await exportBookToFanqieTxt(dir, out, { onlyFinalized: true });
    assert.equal(res.chapterCount, 1);
    const exported = await fs.readFile(out, 'utf8');
    assert.match(exported, /第1章 一/);
    assert.doesNotMatch(exported, /草稿二/);
  });
});

test('studio_project & validateCharacterTimeline: preserves full coreContract, scaffolds fields, and warns on nested timeline', async () => {
  await withTempDir(async (dir) => {
    const longContract = `${'总主旨与底线'.repeat(60)}【终局】永久买断堤坝。`;
    const created = await createBookProject(dir, {
      title: '测试长契约',
      includeSample: true,
      coreContract: longContract,
    });
    const book = await readJson(path.join(created.path, 'book.json'));
    assert.equal(book.coreContract, longContract);
    assert.ok(book.coreContract.length > 300);

    const plan = await readJson(path.join(created.path, '02-写作计划.json'));
    assert.equal(plan.chapters[0].sceneTime, '第1天·雨夜');
    assert.ok(Array.isArray(plan.chapters[0].mustInclude) && plan.chapters[0].mustInclude.length > 0);
    assert.ok(typeof plan.chapters[1].openingBridge === 'string' && plan.chapters[1].openingBridge.length > 0);

    const ledger = await readJson(path.join(created.path, '04-伏笔账本.json'));
    assert.ok(Array.isArray(ledger.items[0].revealPlan) && ledger.items[0].revealPlan.length >= 2);

    const hardRules = await readJson(path.join(created.path, '06-硬数字与规则表.json'));
    assert.ok(hardRules.hardFacts && typeof hardRules.hardFacts === 'object' && Object.keys(hardRules.hardFacts).length > 0);

    // 嵌套 characters 对象应被显式告警，防止静默返回空对象
    const badCheck = validateCharacterTimeline({
      events: [{ chapter: 1, characters: { 林澈: { location: '出租屋' } } }],
    });
    assert.equal(badCheck.valid, false);
    assert.ok(badCheck.warnings.some((w) => w.includes('嵌套 characters 对象')));
  });
});
