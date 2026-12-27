import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createBookProject } from '../../scripts/writing/studio_project.mjs';
import { startWorkbench } from '../../.agents/skills/chinese-novelist/scripts/visual/server.mjs';

test('graph API serves 07/08 structured graph with temporal spoiler fence and fallback mode', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ans-graph-api-'));
  let wb = null;
  try {
    const rich = await createBookProject(tmp, { title: '图谱样例', includeSample: true });
    // 追加一条第 1 章已发生但 revealChapter=50 的暗线关系，以及第 10 章才出现的事件
    const relPath = path.join(rich.path, '07-人物关系账本.json');
    const relData = JSON.parse(await fs.readFile(relPath, 'utf8'));
    relData.relations[0].history.push({
      chapter: 2,
      relationType: 'secret_link',
      label: '背后同一金主',
      attitude: 'complex',
      strength: 5,
      visibility: 'secret',
      revealChapter: 50,
      status: 'active',
    });
    await fs.writeFile(relPath, JSON.stringify(relData, null, 2), 'utf8');

    const evtPath = path.join(rich.path, '08-事件与案件账本.json');
    const evtData = JSON.parse(await fs.readFile(evtPath, 'utf8'));
    evtData.events.push({
      id: 'evt_secret_case',
      title: '隐藏幕后总案',
      kind: 'case',
      startChapter: 1,
      endChapter: 2,
      status: 'active',
      visibility: 'secret',
      revealChapter: 50,
      participants: [{ name: '林澈', role: 'victim' }],
      factions: [],
      locations: [],
      items: [],
      foreshadowIds: [],
      causalLinks: [],
    });
    await fs.writeFile(evtPath, JSON.stringify(evtData, null, 2), 'utf8');

    // 创建一本无 07/08 的旧书，验证降级模式
    const legacy = await createBookProject(tmp, { title: '旧书无账本', includeSample: true });
    await fs.rm(path.join(legacy.path, '07-人物关系账本.json'));
    await fs.rm(path.join(legacy.path, '08-事件与案件账本.json'));

    wb = await startWorkbench({ workspace: tmp, port: 0 });
    const base = wb.url.replace(/\/$/, '');
    const listRes = await fetch(`${base}/api/projects`);
    const listJson = await listRes.json();
    const richId = listJson.projects.find((p) => p.title === '图谱样例').id;
    const legacyId = listJson.projects.find((p) => p.title === '旧书无账本').id;

    // 1. 默认 maxChapter=2, includeSecrets=0：不泄露 secret 暗线关系与 secret 事件
    const g2 = await (await fetch(`${base}/api/studio/projects/${richId}/graph?maxChapter=2`)).json();
    assert.equal(g2.sources.hasRelationsLedger, true);
    assert.equal(g2.sources.hasEventsLedger, true);
    assert.equal(g2.sources.fallbackMode, false);
    const relEdge = g2.edges.find((e) => e.id === 'rel:rel_linche_zhaoyu');
    assert.ok(relEdge);
    assert.equal(relEdge.relationType, 'enemy');
    assert.equal(relEdge.history.length, 1);
    assert.equal(g2.nodes.some((n) => n.id === 'evt:evt_secret_case'), false);

    // 2. 开启上帝视角 includeSecrets=1：可见暗线关系快照与隐藏案件
    const god = await (await fetch(`${base}/api/studio/projects/${richId}/graph?maxChapter=2&includeSecrets=1`)).json();
    const godRel = god.edges.find((e) => e.id === 'rel:rel_linche_zhaoyu');
    assert.equal(godRel.relationType, 'secret_link');
    assert.equal(godRel.history.length, 2);
    assert.equal(god.nodes.some((n) => n.id === 'evt:evt_secret_case'), true);

    // 3. maxChapter=1 时：evt_first_pot (startChapter=2) 应隐藏，指向它的因果边应过滤
    const g1 = await (await fetch(`${base}/api/studio/projects/${richId}/graph?maxChapter=1`)).json();
    assert.equal(g1.nodes.some((n) => n.id === 'evt:evt_first_pot'), false);
    assert.equal(g1.edges.some((e) => e.kind === 'causal'), false);

    // 4. 无 07/08 旧书：自动降级为 fallbackMode=true，仍能用 wiki 双链 / 伏笔 / 角色出图
    const fb = await (await fetch(`${base}/api/studio/projects/${legacyId}/graph?maxChapter=2`)).json();
    assert.equal(fb.sources.fallbackMode, true);
    assert.ok(fb.stats.characterCount >= 2);
    assert.ok(fb.edges.length >= 1);
  } finally {
    if (wb?.close) await wb.close();
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
