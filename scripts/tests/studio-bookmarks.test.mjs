import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { startWorkbench } from '../../.agents/skills/chinese-novelist/scripts/visual/server.mjs';

test('bookmarks API persists add, toggle, and remove into bookmarks.json', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ans-bm-'));
  const bookDir = path.join(tmp, '测试书');
  await fs.mkdir(bookDir, { recursive: true });
  await fs.writeFile(
    path.join(bookDir, '02-写作计划.json'),
    JSON.stringify({ title: '测试书', chapters: [{ chapterNumber: 1, title: '开篇', filePath: '第0001章-开篇.md', status: 'finalized' }] }),
  );
  await fs.writeFile(path.join(bookDir, '第0001章-开篇.md'), '# 第1章 开篇\n\n测试正文。\n');

  const wb = await startWorkbench({ workspace: tmp, port: 0 });
  try {
    const base = wb.url.replace(/\/$/, '');
    const init = await (await fetch(`${base}/api/projects`)).json();
    const id = init.projects[0].id;
    const token = init.sessionToken;

    // Unauthenticated POST rejected
    const deny = await fetch(`${base}/api/studio/projects/${id}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', chapterId: 'ch0001', chapterNumber: 1, title: '开篇' }),
    });
    assert.equal(deny.status, 403);

    // Empty GET returns schema
    const empty = await (await fetch(`${base}/api/studio/projects/${id}/bookmarks`)).json();
    assert.deepEqual(empty.bookmarks, []);

    // Add bookmark
    const added = await (await fetch(`${base}/api/studio/projects/${id}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
      body: JSON.stringify({ action: 'add', chapterId: 'ch0001', chapterNumber: 1, title: '开篇', scrollRatio: 0.4567, excerpt: '测试正文。', note: '好句' }),
    })).json();
    assert.equal(added.bookmarks.length, 1);
    assert.equal(added.bookmarks[0].scrollRatio, 0.457);
    assert.equal(added.bookmarks[0].note, '好句');

    // Add second bookmark in the same chapter at a different position
    const added2 = await (await fetch(`${base}/api/studio/projects/${id}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
      body: JSON.stringify({ action: 'add', chapterId: 'ch0001', chapterNumber: 1, title: '开篇', scrollRatio: 0.85, excerpt: '第二处。' }),
    })).json();
    assert.equal(added2.bookmarks.length, 2);
    assert.equal(added2.added, true);

    // Update note only without overwriting scrollRatio or excerpt
    const bm2Id = added2.item.id;
    const noted = await (await fetch(`${base}/api/studio/projects/${id}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
      body: JSON.stringify({ action: 'note', id: bm2Id, note: '伏笔回收点' }),
    })).json();
    const updatedBm2 = noted.bookmarks.find((b) => b.id === bm2Id);
    assert.equal(updatedBm2.note, '伏笔回收点');
    assert.equal(updatedBm2.scrollRatio, 0.85);
    assert.equal(updatedBm2.excerpt, '第二处。');

    // Remove second bookmark by id, keep first
    const afterRm = await (await fetch(`${base}/api/studio/projects/${id}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
      body: JSON.stringify({ action: 'remove', id: bm2Id }),
    })).json();
    assert.equal(afterRm.bookmarks.length, 1);

    // Persisted file exists on disk
    const onDisk = JSON.parse(await fs.readFile(path.join(bookDir, 'bookmarks.json'), 'utf8'));
    assert.equal(onDisk.bookmarks.length, 1);

    // Toggle removes it
    const toggled = await (await fetch(`${base}/api/studio/projects/${id}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
      body: JSON.stringify({ action: 'toggle', chapterId: 'ch0001', chapterNumber: 1 }),
    })).json();
    assert.equal(toggled.removed, true);
    assert.equal(toggled.bookmarks.length, 0);

    // Overview returns metadata & coverUrl null when missing, then serves cover when present
    const ovNoCover = await (await fetch(`${base}/api/studio/projects/${id}/overview`)).json();
    assert.equal(ovNoCover.title, '测试书');
    assert.equal(ovNoCover.coverUrl, null);
    assert.equal(ovNoCover.writtenChapters, 1);

    await fs.writeFile(path.join(bookDir, 'cover.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const ovWithCover = await (await fetch(`${base}/api/studio/projects/${id}/overview`)).json();
    assert.match(ovWithCover.coverUrl, /^\/api\/studio\/projects\/.+\/cover/);
    const coverResp = await fetch(`${base}${ovWithCover.coverUrl}`);
    assert.equal(coverResp.status, 200);
    assert.equal(coverResp.headers.get('content-type'), 'image/png');
  } finally {
    await wb.close();
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
