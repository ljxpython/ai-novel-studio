# AGENTS.md — AI Novel Studio 协作规范

本文件为 Antigravity、Codex CLI、Gemini CLI、Cursor 等 AI 编程工具的统一入口。打开本项目即可直接协作，**无需任何全局安装**。

## 1. 架构与底座（单一事实源）

- **创作流水线底座（MIT）**：`.agents/skills/chinese-novelist/`
  - 使用前按需读取 `SKILL.md` 与 `references/flows/`、`references/guides/`。
  - 书房工作台：`npm run workbench:detach`（启动时指向 `./books`，默认端口 `5112`，已运行会自动复用）。
- **LLM Wiki 编译式记忆底座（MIT）**：`.agents/skills/karpathy-llm-wiki/`
  - 负责 `raw/`（不可变输入）→ `wiki/`（互联 Markdown 实体页 + `index.md` + `log.md`）的 `Ingest / Query / Lint` 三操作。
  - 证据校验脚本：`npm run check:evidence`。
- **方案与路线图**：`docs/PLAN.md`（当前已完成 **Step 1 底座落地**；Step 2~4 见计划文档）。
- **作品集合目录**：`books/<书名>/`（纯文本 Markdown / JSON，Git 友好）。

## 2. 安全红线（不可违反）

1. **绝不修改 `raw/` 或已锁定的正文**：
   - 若章节在 `02-写作计划.json` 中标记 `locked: true`（或作者声明锁定），**禁止直接覆盖正文**；只能给出修改建议或写入 `reviews/`。
   - 修改共享文件（`02-写作计划.json`、`99-章节摘要.md`、`04-伏笔账本.json`、`wiki/index.md`）前**必须重读最新内容**，禁止盲目整体重写。
2. **许可证与源码边界**：
   - `/Users/lijiaxin/PyCharmMiscProject/novel/Pagekin`（GPL-3.0）与 `AI-Novel-Writing-Assistant`（AGPL-3.0）**禁止直接拷贝源码**，仅允许净室借鉴设计思想；本项目不维护对 Pagekin 旧数据库的兼容。
3. **无向量库默认原则**：MVP 阶段默认零向量库；精确状态、资产余额、伏笔到期永远走结构化 JSON 账本，不靠模糊检索。

## 3. 核心防漂移规则（面向 100～1000 章）

写每章前与定稿后必须执行：

1. **动笔前（Query）**：
   - 读 `02-写作计划.json` 与 `01-大纲.md` 对应章节；
   - 读 `wiki/index.md` 并顺链接精准下钻出场角色、势力、地点、规则页（**只读 `< N` 章已确立事实，禁止剧透**）；
   - 读 `04-伏笔账本.json` / `05-角色状态时间线.json` / `06-硬数字与规则表.json`（若存在）；
   - 最后读 **「上一章末尾 600–800 字原文 + `03-文风基准.md` 校准段」** 锚定语态。
2. **写后校验**：
   - 跑 `npm run check:wordcount` 验证字数；
   - 排查 AI 禁用词、破折号/省略号、否定翻转句（「不是…而是…」）、禁用别名冲突、自报数字核对；
   - 区分「实际已完成」与「仅做准备/口头承诺」，必要时附逐字引文证据。
3. **定稿结账（Ingest）**：
   - 回填 `99-章节摘要.md`（1000 章规模下每 10 章/每卷折叠到 `summaries/`）；
   - 更新 `wiki/` 相关实体页、`index.md`、`log.md`；
   - 更新 `02-写作计划.json` 与伏笔/角色/硬数字账本。
4. **定期体检（Lint）**：每 10～20 章检查一次 `wiki/` 断链、孤立页、设定冲突与沉寂伏笔。
5. **处理前端待办收件箱（路线 1）**：当作者说“处理待办”或粘贴前端复制的指令时，优先读取目标书的 `inbox.json`（`status: "pending"`）及 `reviews/ch*.json`（`status: "open"`）；逐项通过 `write_guard.mjs` 校验锁与 hash 后执行，完成后将对应条目标记为 `done` / `resolved` 并汇报结果。
6. **读取与回复前端异步留言（`dialogues.json`）**：当作者说“看下前端留言”或“同步对话”时，读取 `books/<书名>/dialogues.json` 中含 `status: "unread"` 消息的 `open` 话题（详见 `docs/ASYNC_DIALOGUE_AND_REMOTE.md`）；若关联 `chapterNumber` 则结合对应正文与账本一起分析讨论；达成结论后将回复追加为 `role: "agent"` 消息，并将对应用户消息更新为 `"replied"`。

## 4. 常用命令

```bash
npm run workbench:detach   # 后台启动本地小说书房（默认 http://127.0.0.1:5112）
npm run test:writing       # 运行写作校验脚本测试
npm run test:visual        # 运行书房与机械审读测试
npm run test:wiki          # 运行 LLM Wiki 证据校验测试
```

> 编写小说文档或面向用户的说明时，保留自然、清晰的中文；若执行 shell 命令失败，如实汇报具体错误，不得跳过验证。
