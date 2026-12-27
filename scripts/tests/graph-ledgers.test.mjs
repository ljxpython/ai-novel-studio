import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { sliceEventsAt, sliceRelationsAt, validateGraphLedgers } from '../writing/check_graph_ledgers.mjs';
import { buildContextPack } from '../writing/context_pack.mjs';
import { createBookProject } from '../writing/studio_project.mjs';

test('sliceRelationsAt enforces strict < N / <= N and hides secret/planned snapshots', () => {
  const ledger = {
    relations: [
      {
        id: 'rel_a_b',
        from: '甲',
        to: '乙',
        directed: false,
        history: [
          { chapter: 2, relationType: 'rival', label: '戒备', status: 'active', visibility: 'public' },
          { chapter: 10, relationType: 'ally', label: '盟友', status: 'active', visibility: 'public' },
          { chapter: 15, relationType: 'enemy', label: '决裂', status: 'active', visibility: 'secret', revealChapter: 20 },
          { chapter: 30, relationType: 'ally', label: '和解', status: 'planned', visibility: 'public' },
        ],
      },
    ],
  };

  // context:pack 模式（exclusive: true, includeSecrets: false）
  const at10 = sliceRelationsAt(ledger, 10, { exclusive: true, includeSecrets: false });
  assert.equal(at10[0].current.label, '戒备');
  assert.equal(at10[0].history.length, 1);

  const at11 = sliceRelationsAt(ledger, 11, { exclusive: true, includeSecrets: false });
  assert.equal(at11[0].current.label, '盟友');

  // 第 15 章暗线在 revealChapter=20 前不泄露
  const at18 = sliceRelationsAt(ledger, 18, { exclusive: false, includeSecrets: false });
  assert.equal(at18[0].current.label, '盟友');
  assert.equal(at18[0].history.length, 2);

  // 到达 revealChapter=20 后公开
  const at20 = sliceRelationsAt(ledger, 20, { exclusive: false, includeSecrets: false });
  assert.equal(at20[0].current.label, '决裂');
  assert.equal(at20[0].history.length, 3);

  // 上帝视角可见 planned 与 secret
  const god = sliceRelationsAt(ledger, 35, { exclusive: false, includeSecrets: true });
  assert.equal(god[0].current.label, '和解');
  assert.equal(god[0].history.length, 4);
});

test('sliceEventsAt handles temporal fence, active status rollback, and causal links filtering', () => {
  const ledger = {
    events: [
      {
        id: 'evt_1',
        title: '案一',
        kind: 'case',
        startChapter: 1,
        endChapter: 12,
        status: 'resolved',
        visibility: 'public',
        causalLinks: [{ targetId: 'evt_2', type: 'leads_to' }],
      },
      {
        id: 'evt_2',
        title: '案二',
        kind: 'case',
        startChapter: 13,
        endChapter: 25,
        status: 'resolved',
        visibility: 'public',
        causalLinks: [{ targetId: 'evt_secret', type: 'leads_to' }],
      },
      {
        id: 'evt_secret',
        title: '暗线真相',
        kind: 'revelation',
        startChapter: 15,
        endChapter: 15,
        status: 'resolved',
        visibility: 'secret',
        revealChapter: 90,
        causalLinks: [],
      },
    ],
  };

  // 第 10 章时：evt_1 尚未结案应显示为 active；evt_2 未开始不出现；指向 evt_2 的边被过滤
  const at10 = sliceEventsAt(ledger, 10, { exclusive: false, includeSecrets: false });
  assert.equal(at10.length, 1);
  assert.equal(at10[0].status, 'active');
  assert.equal(at10[0].causalLinks.length, 0);

  // 第 20 章时：evt_1 resolved，evt_2 active，evt_secret 仍隐藏
  const at20 = sliceEventsAt(ledger, 20, { exclusive: false, includeSecrets: false });
  assert.equal(at20.length, 2);
  assert.equal(at20[0].status, 'resolved');
  assert.equal(at20[0].causalLinks.length, 1);
  assert.equal(at20[1].status, 'active');
  assert.equal(at20[1].causalLinks.length, 0);
});

test('validateGraphLedgers catches broken refs, self loops, and forbidden aliases', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-graph-test-'));
  try {
    await fs.writeFile(
      path.join(tmp, '06-硬数字与规则表.json'),
      JSON.stringify({ canonicalTerms: [{ canonical: '蚀印', forbiddenAliases: ['序列'] }] }),
      'utf8',
    );
    await fs.writeFile(
      path.join(tmp, '04-伏笔账本.json'),
      JSON.stringify({ items: [{ id: 'fs_01', title: 'ok' }] }),
      'utf8',
    );
    await fs.writeFile(
      path.join(tmp, '08-事件与案件账本.json'),
      JSON.stringify({
        events: [
          {
            id: 'evt_a',
            title: '序列异常',
            startChapter: 1,
            parentEventId: 'evt_missing',
            foreshadowIds: ['fs_99'],
            causalLinks: [{ targetId: 'evt_a', type: 'leads_to' }],
          },
        ],
      }),
      'utf8',
    );
    await fs.writeFile(
      path.join(tmp, '07-人物关系账本.json'),
      JSON.stringify({
        relations: [
          {
            id: 'rel_1',
            from: '甲',
            to: '乙',
            history: [{ chapter: 1, relationType: 'ally', triggerEventId: 'evt_nope' }],
          },
        ],
      }),
      'utf8',
    );

    const report = await validateGraphLedgers(tmp);
    assert.equal(report.passed, false);
    const codes = new Set(report.issues.map((i) => i.code));
    assert.ok(codes.has('forbidden_alias_conflict'));
    assert.ok(codes.has('broken_event_parent'));
    assert.ok(codes.has('broken_foreshadow_ref'));
    assert.ok(codes.has('causal_self_loop'));
    assert.ok(codes.has('broken_trigger_event'));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('createBookProject creates 07/08 ledgers and context_pack mounts them with fence', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-graph-proj-'));
  try {
    const created = await createBookProject(tmp, { title: '图谱测试书', includeSample: true });
    const report = await validateGraphLedgers(created.path);
    assert.equal(report.passed, true);
    assert.equal(report.stats.relationsCount, 1);
    assert.equal(report.stats.eventsCount, 2);

    const pack2 = await buildContextPack(created.path, 2);
    assert.equal(pack2.characterRelations.length, 1);
    assert.equal(pack2.characterRelations[0].relationType, 'enemy');
    assert.equal(pack2.activeEvents.length, 1);
    assert.equal(pack2.activeEvents[0].id, 'evt_layoff');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
