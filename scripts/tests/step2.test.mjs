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
  retrieveKnowledge,
  sliceCharacterTimelineBefore,
} from '../writing/context_pack.mjs';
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
