import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startWorkbench } from '../../.agents/skills/chinese-novelist/scripts/visual/server.mjs';
import { sha256 } from '../writing/lib/common.mjs';
import { guardedWriteChapter } from '../writing/write_guard.mjs';

async function withTempWorkspace(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-novel-studio-wb-'));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('studio workbench APIs: status, lock, prose-check, reviews, foreshadow, wiki security, export', async () => {
  await withTempWorkspace(async (workspace) => {
    const bookDir = path.join(workspace, '测试新书');
    await fs.mkdir(path.join(bookDir, 'wiki'), { recursive: true });
    const ch1 = '# 第1章 起步\n\n他嘴角勾起一抹弧度，掏出那枚袖扣。\n\n“你确定吗？别后悔！”他说。\n';
    const ch2 = '# 第2章 推进\n\n草稿内容。\n';
    await fs.writeFile(path.join(bookDir, '第0001章-起步.md'), ch1, 'utf8');
    await fs.writeFile(path.join(bookDir, '第0002章-推进.md'), ch2, 'utf8');
    await fs.writeFile(
      path.join(bookDir, '02-写作计划.json'),
      JSON.stringify({
        chapters: [
          { number: 1, title: '起步', status: 'finalized', locked: false, content_hash: sha256(ch1), filePath: '第0001章-起步.md' },
          { number: 2, title: '推进', status: 'draft', locked: false, content_hash: sha256(ch2), filePath: '第0002章-推进.md' },
        ],
      }, null, 2),
      'utf8',
    );
    await fs.writeFile(
      path.join(bookDir, '04-伏笔账本.json'),
      JSON.stringify({
        dormantThresholdChapters: 3,
        items: [
          { id: 'f1', title: '神秘钥匙', plantedChapter: 1, lastMentionedChapter: 1, expectedResolveChapter: 1, status: 'open' },
        ],
      }, null, 2),
      'utf8',
    );
    await fs.writeFile(
      path.join(bookDir, '06-硬数字与规则表.json'),
      JSON.stringify({
        canonicalTerms: [{ canonical: '领带夹', forbiddenAliases: ['袖扣'] }],
      }, null, 2),
      'utf8',
    );
    await fs.writeFile(path.join(bookDir, 'wiki', 'index.md'), '# Wiki 索引\n- [[林澈]]\n', 'utf8');

    const wb = await startWorkbench({ workspace, intervalMs: 0 });
    try {
      const metaRes = await fetch(`${wb.url}api/projects`);
      assert.equal(metaRes.status, 200);
      const meta = await metaRes.json();
      const id = meta.projects[0].id;
      const token = meta.sessionToken;

      // 静态扩展文件可加载
      assert.equal((await fetch(`${wb.url}studio.js`)).status, 200);
      assert.equal((await fetch(`${wb.url}studio.css`)).status, 200);

      // 状态接口
      const status = await (await fetch(`${wb.url}api/studio/projects/${id}/status`)).json();
      assert.equal(status.chapterMeta[1].locked, false);
      assert.equal(status.wikiCount, 1);
      assert.equal(status.hasHardRules, true);
      assert.equal(status.foreshadowSummary.overdue, 1);

      // 无 token 写操作拒绝
      const unauthLock = await fetch(`${wb.url}api/studio/projects/${id}/chapters/1/lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locked: true }),
      });
      assert.equal(unauthLock.status, 403);

      // 正常锁定 & 解锁
      const lockRes = await fetch(`${wb.url}api/studio/projects/${id}/chapters/1/lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ locked: true }),
      });
      assert.equal(lockRes.status, 200);
      assert.equal((await lockRes.json()).locked, true);

      // 单章质检命中 Anti-AI 与禁用别名
      const prose = await (await fetch(`${wb.url}api/studio/projects/${id}/chapters/1/prose-check`)).json();
      assert.equal(prose.passed, false);
      const ids = new Set(prose.issues.map((i) => i.ruleId));
      assert.ok(ids.has('cliche-phrases'));
      assert.ok(ids.has('forbidden-alias'));

      // 批注增 / 查 / 标已处理 / 删
      const created = await (await fetch(`${wb.url}api/studio/projects/${id}/chapters/1/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ type: 'revise', excerpt: '掏出那枚袖扣', note: '改成领带夹' }),
      })).json();
      assert.equal(created.items.length, 1);
      const revId = created.items[0].id;

      const resolved = await (await fetch(`${wb.url}api/studio/projects/${id}/chapters/1/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'resolve', id: revId, resolved: true }),
      })).json();
      assert.equal(resolved.items[0].status, 'resolved');

      const deleted = await (await fetch(`${wb.url}api/studio/projects/${id}/chapters/1/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'delete', id: revId }),
      })).json();
      assert.equal(deleted.items.length, 0);

      // 伏笔接口
      const fsReport = await (await fetch(`${wb.url}api/studio/projects/${id}/foreshadow`)).json();
      assert.equal(fsReport.exists, true);
      assert.equal(fsReport.stats.overdue, 1);

      // Wiki 读取与路径穿越阻断
      const wikiList = await (await fetch(`${wb.url}api/studio/projects/${id}/wiki`)).json();
      assert.equal(wikiList.files.length, 1);
      const wikiPage = await (await fetch(`${wb.url}api/studio/projects/${id}/wiki?path=wiki/index.md`)).json();
      assert.match(wikiPage.text, /林澈/);
      const traversal = await fetch(`${wb.url}api/studio/projects/${id}/wiki?path=wiki/../02-写作计划.json`);
      assert.equal(traversal.status, 403);

      // 番茄导出（仅定稿）
      const expRes = await fetch(`${wb.url}api/studio/projects/${id}/export/fanqie?onlyFinalized=1`);
      assert.equal(expRes.status, 200);
      const txt = await expRes.text();
      assert.match(txt, /第1章 起步/);
      assert.match(txt, /“你确定吗？别后悔！”/);
      assert.doesNotMatch(txt, /草稿内容/);

      // 元数据与新建作品（含 2 章演示书 + 扩展设定字段）
      const studioMeta = await (await fetch(`${wb.url}api/studio/meta`)).json();
      assert.ok(Array.isArray(studioMeta.styles) && studioMeta.styles.length >= 8);

      const newBookRes = await fetch(`${wb.url}api/studio/books`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({
          title: '新书样板',
          genre: '规则怪谈',
          subGenre: '职场反转',
          audience: '女频',
          pov: '第一人称',
          platform: '知乎',
          dormantThresholdChapters: 7,
          protagonist: '实习生苏宁',
          goldenFinger: '能看见隐藏工牌规则',
          styleId: 'custom',
          customStyle: { name: '冷冽短句流', pacing: '极短句，快反转', saveAsPreset: false },
          includeSample: true,
        }),
      });
      assert.equal(newBookRes.status, 201);
      const bookJson = JSON.parse(await fs.readFile(path.join(workspace, '新书样板', 'book.json'), 'utf8'));
      assert.equal(bookJson.audience, '女频');
      assert.equal(bookJson.pov, '第一人称');
      assert.equal(bookJson.platform, '知乎');
      assert.equal(bookJson.dormantThresholdChapters, 7);
      assert.equal(bookJson.styleName, '冷冽短句流');
      const fsJson = JSON.parse(await fs.readFile(path.join(workspace, '新书样板', '04-伏笔账本.json'), 'utf8'));
      assert.equal(fsJson.dormantThresholdChapters, 7);

      // 自定义文风预设增删（测完清理）
      const createdStyle = await (await fetch(`${wb.url}api/studio/styles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ name: '临时测试文风', pacing: '测试节奏' }),
      })).json();
      assert.ok(createdStyle.created?.id);
      const afterDelStyle = await (await fetch(`${wb.url}api/studio/styles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'delete', id: createdStyle.created.id }),
      })).json();
      assert.ok(!afterDelStyle.styles.some((s) => s.id === createdStyle.created.id));
      const newBookMeta = await (await fetch(`${wb.url}api/projects`)).json();
      const newBook = newBookMeta.projects.find((p) => p.id !== id);
      assert.ok(newBook);
      assert.equal(newBook.title, '新书样板');
      assert.equal(newBook.chapters[0].number, 1);
      assert.equal(newBook.chapters[1].number, 2);
      assert.ok(newBook.documents.some((d) => d.kind === 'style' && d.exists));

      // 待办收件箱：增 / 查 / 切换 / 删
      const inboxCreated = await (await fetch(`${wb.url}api/studio/projects/${id}/inbox`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ type: 'write_chapter', chapterNumber: 3, prompt: '写第 3 章闪崩打脸' }),
      })).json();
      assert.equal(inboxCreated.tasks.length, 1);
      const taskId = inboxCreated.tasks[0].id;
      const inboxToggled = await (await fetch(`${wb.url}api/studio/projects/${id}/inbox`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'toggle', id: taskId }),
      })).json();
      assert.equal(inboxToggled.tasks[0].status, 'done');
      const inboxDeleted = await (await fetch(`${wb.url}api/studio/projects/${id}/inbox`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'delete', id: taskId }),
      })).json();
      assert.equal(inboxDeleted.tasks.length, 0);

      // 伏笔新增 / 标回收 / 删除
      const fsAdded = await (await fetch(`${wb.url}api/studio/projects/${id}/foreshadow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ title: '暗门暗号', plantedChapter: 2, expectedResolveChapter: 8 }),
      })).json();
      const newFsId = fsAdded.items[0].id;
      assert.equal(fsAdded.items[0].title, '暗门暗号');
      await fetch(`${wb.url}api/studio/projects/${id}/foreshadow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'resolve', id: newFsId }),
      });
      const fsAfterDel = await (await fetch(`${wb.url}api/studio/projects/${id}/foreshadow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'delete', id: newFsId }),
      })).json();
      assert.ok(!fsAfterDel.items.some((i) => i.id === newFsId));

      // 硬数字与规则表：增 / 查 / 删
      const hrAdded = await (await fetch(`${wb.url}api/studio/projects/${id}/hard-rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ canonical: '旧手机', forbiddenAliases: '老手机,破手机' }),
      })).json();
      assert.ok(hrAdded.canonicalTerms.some((t) => t.canonical === '旧手机' && t.forbiddenAliases.includes('破手机')));
      const hrDeleted = await (await fetch(`${wb.url}api/studio/projects/${id}/hard-rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'delete-term', canonical: '旧手机' }),
      })).json();
      assert.ok(!hrDeleted.canonicalTerms.some((t) => t.canonical === '旧手机'));

      // 异步对话信箱（dialogues.json）：建话题 -> Agent 回复 -> 转待办 -> 完结 -> 删除
      const dlgCreated = await (await fetch(`${wb.url}api/studio/projects/${id}/dialogues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({
          action: 'new-thread',
          title: '第 1 章结尾讨论',
          chapterNumber: 1,
          excerpt: '他嘴角勾起一抹弧度',
          content: '这里要不要改狠一点？',
        }),
      })).json();
      assert.equal(dlgCreated.unreadCount, 1);
      const thId = dlgCreated.activeThreadId;
      assert.ok(thId);

      const dlgReplied = await (await fetch(`${wb.url}api/studio/projects/${id}/dialogues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({
          action: 'reply',
          threadId: thId,
          role: 'agent',
          author: 'Antigravity',
          content: '建议直接删掉模板表情，改成摔合同。',
        }),
      })).json();
      assert.equal(dlgReplied.unreadCount, 0);
      assert.equal(dlgReplied.threads[0].messages.length, 2);
      assert.equal(dlgReplied.threads[0].messages[0].status, 'replied');

      const dlgToInbox = await (await fetch(`${wb.url}api/studio/projects/${id}/dialogues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'to-inbox', threadId: thId }),
      })).json();
      assert.equal(dlgToInbox.ok, true);
      assert.equal(dlgToInbox.inbox.tasks.length, 1);
      assert.equal(dlgToInbox.inbox.tasks[0].sourceThreadId, thId);

      const dlgResolved = await (await fetch(`${wb.url}api/studio/projects/${id}/dialogues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'resolve-thread', threadId: thId }),
      })).json();
      assert.equal(dlgResolved.threads[0].status, 'resolved');

      const dlgDeleted = await (await fetch(`${wb.url}api/studio/projects/${id}/dialogues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workbench-Token': token },
        body: JSON.stringify({ action: 'delete-thread', threadId: thId }),
      })).json();
      assert.equal(dlgDeleted.threads.length, 0);

      // 版本 Diff：通过 write_guard 修改草稿第 2 章后应生成快照并可对比
      const writeRes = await guardedWriteChapter(bookDir, 2, '# 第2章 推进\n\n修稿后的新内容。\n');
      assert.equal(writeRes.allowed, true);
      const diffRes = await (await fetch(`${wb.url}api/studio/projects/${id}/chapters/2/diff`)).json();
      assert.equal(diffRes.hasSnapshot, true);
      assert.ok(diffRes.changedLines >= 1);
      assert.ok(diffRes.rows.some((r) => r.kind === 'del' && r.text.includes('草稿内容')));
      assert.ok(diffRes.rows.some((r) => r.kind === 'add' && r.text.includes('修稿后的新内容')));
    } finally {
      await wb.close();
    }
  });
});

test('batch2 workbench APIs: timeline, summaries, health, chapter-contract, knowledge and traversal guards', async () => {
  await withTempWorkspace(async (workspace) => {
    const bookDir = path.join(workspace, '透视样书');
    await fs.mkdir(path.join(bookDir, 'wiki', 'characters'), { recursive: true });
    await fs.mkdir(path.join(bookDir, 'summaries'), { recursive: true });
    const ch1 = `# 第1章 起雾\n\n${'他推开旧门走进海雾里。'.repeat(12)}\n`;
    const ch2 = `# 第2章 回响\n\n${'窗台铜表停在三点十四。'.repeat(12)}\n`;
    await fs.writeFile(path.join(bookDir, '第0001章-起雾.md'), ch1, 'utf8');
    await fs.writeFile(path.join(bookDir, '第0002章-回响.md'), ch2, 'utf8');
    await fs.writeFile(
      path.join(bookDir, '02-写作计划.json'),
      JSON.stringify({
        minWordsPerChapter: 50,
        chapters: [
          {
            chapterNumber: 1,
            title: '起雾',
            sceneTime: '第1天·雾晨',
            status: 'finalized',
            locked: false,
            content_hash: sha256(ch1),
            filePath: '第0001章-起雾.md',
            characters: ['罗兰'],
            mustInclude: ['初见旧账'],
            mustAvoid: ['禁剧透终局'],
            hook: '底部出现陌生副印',
          },
          {
            chapterNumber: 2,
            title: '回响',
            sceneTime: '第1天·上午',
            openingBridge: '紧接副印线索追查',
            status: 'draft',
            locked: false,
            content_hash: sha256(ch2),
            filePath: '第0002章-回响.md',
          },
        ],
      }, null, 2),
      'utf8',
    );
    await fs.writeFile(
      path.join(bookDir, '99-章节摘要.md'),
      '# 章节摘要\n\n## 第1章 起雾\n罗兰入局查验旧账并发现异常副印。\n',
      'utf8',
    );
    await fs.writeFile(path.join(bookDir, 'summaries', 'vol-01.md'), '# 第1卷摘要\n卷一铺网。', 'utf8');
    await fs.writeFile(path.join(bookDir, 'summaries', 'arc-001.md'), '# 第1弧摘要\n弧一结案。', 'utf8');
    await fs.writeFile(path.join(bookDir, 'summaries', 'vol-02-prep.md'), '# 第2卷筹备\n筹备清单。', 'utf8');
    await fs.writeFile(
      path.join(bookDir, '05-角色状态时间线.json'),
      JSON.stringify({
        events: [
          { chapter: 1, character: '罗兰', location: '审计局', inventory_or_money: '5镑' },
          { chapter: 5, character: '罗兰', location: '灯塔', inventory_or_money: '50镑' },
        ],
      }, null, 2),
      'utf8',
    );
    await fs.writeFile(path.join(bookDir, 'wiki', 'index.md'), '# 索引\n- [[罗兰]]\n', 'utf8');
    await fs.writeFile(path.join(bookDir, 'wiki', 'log.md'), '# 日志\n- 第1章 定稿 Ingest：罗兰。\n', 'utf8');
    await fs.writeFile(path.join(bookDir, 'wiki', 'characters', '罗兰.md'), '# 罗兰\n主角。\n', 'utf8');

    const wb = await startWorkbench({ workspace, intervalMs: 0 });
    try {
      const meta = await (await fetch(`${wb.url}api/projects`)).json();
      const id = meta.projects[0].id;

      // 1. timeline 防剧透切片（chapter=3 时看不到第 5 章）
      const tl = await (await fetch(`${wb.url}api/studio/projects/${id}/timeline?chapter=3&character=${encodeURIComponent('罗兰')}`)).json();
      assert.equal(tl.exists, true);
      assert.equal(tl.snapshots['罗兰'].location, '审计局');
      assert.equal(tl.snapshots['罗兰'].asOfChapter, 1);
      assert.equal(tl.warnings.length, 0);

      // 2. summaries 分层分类与路径穿越拦截
      const sumList = await (await fetch(`${wb.url}api/studio/projects/${id}/summaries`)).json();
      assert.equal(sumList.volumes.length, 1);
      assert.equal(sumList.arcs.length, 1);
      assert.equal(sumList.preps.length, 1);
      const sumDoc = await (await fetch(`${wb.url}api/studio/projects/${id}/summaries?path=${encodeURIComponent('summaries/vol-01.md')}`)).json();
      assert.match(sumDoc.text, /卷一铺网/);
      const sumBad = await fetch(`${wb.url}api/studio/projects/${id}/summaries?path=${encodeURIComponent('summaries/../02-写作计划.json')}`);
      assert.equal(sumBad.status, 403);

      // 3. health 体检聚合
      const health = await (await fetch(`${wb.url}api/studio/projects/${id}/health`)).json();
      assert.equal(health.settlement.passed, true);
      assert.equal(health.settlement.passedCount, 1);
      assert.equal(health.wikiLint.passed, true);
      assert.equal(health.seamSummary.pairCount, 1);

      // 4. chapter-contract 单章蓝图合同
      const cc = await (await fetch(`${wb.url}api/studio/projects/${id}/chapter-contract?chapter=1`)).json();
      assert.equal(cc.exists, true);
      assert.equal(cc.sceneTime, '第1天·雾晨');
      assert.deepEqual(cc.mustInclude, ['初见旧账']);
      assert.equal(cc.hook, '底部出现陌生副印');

      // 5. knowledge 方法论白名单与穿越拦截
      const kbList = await (await fetch(`${wb.url}api/studio/knowledge`)).json();
      assert.ok(kbList.files.some((f) => f.file === 'ENGAGING_STORY_METHODS.md'));
      assert.ok(kbList.files.some((f) => f.file === 'TWIST_AND_ENDGAME_ARCHITECTURE.md'));
      const kbDoc = await (await fetch(`${wb.url}api/studio/knowledge?file=ENGAGING_STORY_METHODS.md`)).json();
      assert.match(kbDoc.text, /承诺/);
      const kbBad = await fetch(`${wb.url}api/studio/knowledge?file=${encodeURIComponent('../PLAN.md')}`);
      assert.equal(kbBad.status, 403);
    } finally {
      await wb.close();
    }
  });
});
