import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { buildLineDiff, saveChapterSnapshot } from '../../scripts/writing/studio_project.mjs';
import { startWorkbench } from '../../.agents/skills/chinese-novelist/scripts/visual/server.mjs';

test('buildLineDiff: LCS insertion does not shift subsequent unchanged paragraphs', () => {
  const before = [
    '# 第1章 标题',
    '第一段。',
    '第二段。',
    '第三段。',
    '第四段。',
    '第五段。',
  ].join('\n');
  const after = [
    '# 第1章 标题',
    '新插入的过渡段。',
    '第一段。',
    '第二段。',
    '第三段。',
    '第四段。',
    '第五段。',
  ].join('\n');
  const d = buildLineDiff(before, after);
  assert.equal(d.changeBlocks, 1);
  assert.equal(d.changedLines, 1);
  assert.equal(d.removedWords, 0);
  assert.equal(d.addedWords, '新插入的过渡段。'.length);
  const sameRows = d.rows.filter((r) => r.kind === 'same');
  assert.equal(sameRows.length, 6);
  const addRow = d.rows.find((r) => r.kind === 'add');
  assert.equal(addRow.text, '新插入的过渡段。');
  assert.equal(d.pairs.some((p) => p.kind === 'add' && p.left === null && p.right?.text === '新插入的过渡段。'), true);
});

test('buildLineDiff: inline segments highlight only changed characters inside modified line', () => {
  const before = '陈砚抬头看了一眼破烂的飞剑。';
  const after = '陈砚低头看了一眼崭新的飞剑。';
  const d = buildLineDiff(before, after);
  assert.equal(d.changeBlocks, 1);
  const delRow = d.rows.find((r) => r.kind === 'del');
  const addRow = d.rows.find((r) => r.kind === 'add');
  assert.deepEqual(
    delRow.segments.filter((s) => s.kind === 'del').map((s) => s.text),
    ['抬', '破烂'],
  );
  assert.deepEqual(
    addRow.segments.filter((s) => s.kind === 'add').map((s) => s.text),
    ['低', '崭新'],
  );
  assert.equal(d.pairs.length, 1);
  assert.equal(d.pairs[0].kind, 'mod');
});

test('pipeline API and upgraded diff API return accurate stage readiness and snapshot metadata', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ans-pipe-'));
  const bookDir = path.join(tmp, '阶段测试书');
  await fs.mkdir(bookDir, { recursive: true });
  await fs.writeFile(path.join(bookDir, 'book.json'), JSON.stringify({ title: '阶段测试书', genre: '仙侠', targetChapters: 2 }));
  await fs.writeFile(path.join(bookDir, '00-人物档案.md'), '# 人物档案\n\n主角：陈砚，性格贱萌但底线极硬。\n');
  await fs.writeFile(path.join(bookDir, '03-文风基准.md'), '# 文风基准\n\n严格一句一段，对话独立成行，拒绝AI味套话。\n');
  await fs.writeFile(path.join(bookDir, '01-大纲.md'), '# 大纲\n\n## 核心契约\n\n修真界第一售后，差评就渡劫。\n');
  await fs.writeFile(
    path.join(bookDir, '02-写作计划.json'),
    JSON.stringify({
      title: '阶段测试书',
      targetChapters: 2,
      chapters: [
        { chapterNumber: 1, title: '第一章', filePath: '第0001章-第一章.md', status: 'finalized', locked: true, wordCount: 2100 },
        { chapterNumber: 2, title: '第二章', filePath: '第0002章-第二章.md', status: 'pending', wordCount: 0 },
      ],
    }),
  );
  await fs.writeFile(
    path.join(bookDir, '04-伏笔账本.json'),
    JSON.stringify({ schemaVersion: 1, items: [{ id: 'fs_1', title: '铜钱来历', plantedChapter: 1, status: 'resolved' }] }),
  );
  await fs.writeFile(path.join(bookDir, '第0001章-第一章.md'), '# 第1章 第一章\n\n老版本正文句子。\n\n不变的结尾。\n');
  await saveChapterSnapshot(bookDir, 1, '# 第1章 第一章\n\n旧版本正文句子。\n\n不变的结尾。\n');

  const wb = await startWorkbench({ workspace: tmp, port: 0 });
  try {
    const base = wb.url.replace(/\/$/, '');
    const init = await (await fetch(`${base}/api/projects`)).json();
    const id = init.projects[0].id;

    const pipe = await (await fetch(`${base}/api/studio/projects/${id}/pipeline`)).json();
    assert.equal(pipe.stages.length, 4);
    assert.deepEqual(pipe.stages.map((s) => s.id), ['settings', 'architecture', 'blueprint', 'writing']);
    assert.equal(pipe.stages[0].status, 'done'); // book.json + people + style
    assert.equal(pipe.stages[1].status, 'partial'); // missing 05-角色状态时间线
    assert.equal(pipe.stages[2].status, 'done'); // 2/2 planned
    const bpItem = pipe.stages[2].items.find((i) => i.key === 'blueprints');
    assert.equal(bpItem.status, 'optional');
    assert.equal(pipe.stages[3].status, 'partial'); // 1/2 finalized

    const diff = await (await fetch(`${base}/api/studio/projects/${id}/chapters/1/diff`)).json();
    assert.equal(diff.hasSnapshot, true);
    assert.ok(diff.snapshotUpdatedAt);
    assert.equal(diff.changeBlocks, 1);
    assert.equal(diff.addedWords, 1);
    assert.equal(diff.removedWords, 1);
  } finally {
    await wb.close();
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
