# AGENTS.md — AI Novel Studio 协作规范

本文件为 Antigravity、Codex CLI、Gemini CLI、Cursor 等 AI 编程工具的统一入口。打开本项目即可直接协作，**无需任何全局安装**。

## 1. 架构与底座（单一事实源）

- **创作流水线底座（MIT）**：`.agents/skills/chinese-novelist/`
  - 使用前按需读取 `SKILL.md` 与 `references/flows/`、`references/guides/`。
  - **长篇覆盖声明（最高优先级）**：当作品 `targetChapters >= 30`（或作者声明长篇）时，**强制覆盖** `.agents/skills/chinese-novelist/references/flows/phase3-writing.md` 中“全程无需确认、一口气写完全书”的规则；一律改按 `docs/LONG_FORM_120W_PROTOCOL.md` 分卷滚动推进（阶段 0 立项 → 第 1～3 章精审立桩 → 每次 10～15 章蓝图 → 每次 1～3 章写作结账 → 每 10 章弧折叠体检 → 每 30～50 章卷末三问封存）。
  - 书房工作台：`npm run workbench:detach`（启动时指向 `./books`，默认端口 `5112`，已运行会自动复用）。
- **LLM Wiki 编译式记忆底座（MIT）**：`.agents/skills/karpathy-llm-wiki/`
  - 负责 `raw/`（不可变输入）→ `wiki/`（互联 Markdown 实体页 + `index.md` + `log.md`）的 `Ingest / Query / Lint` 三操作。
  - 证据校验脚本：`npm run check:evidence`。
- **迭代式长篇推进技能**：`.agents/skills/novel-ci-runner/`
  - 封装经实战验证的单章 6 步 TDD/CI 闭环、`revealPlan` 伏笔暴露阶梯、三态语态锚点、10 章弧折叠反套路巡检与 50 章卷末人类验收流程。
- **跨题材通用创作知识库**：`docs/knowledge/`
  - `ENGAGING_STORY_METHODS.md`（6 大吸引力引擎、三层节奏、Try/Fail、信息差、单章 10 项自检）；
  - `SMART_SATISFACTION_AND_ANTAGONIST_DESIGN.md`（非无脑爽文铁律、三层反派不对等底牌、主动钓鱼反咬、反噬零双标 6 项自检）；
  - `TWIST_AND_ENDGAME_ARCHITECTURE.md`（L1–L4 四层反转、四枚深水炸弹、一城即世界、终局「堤坝悖论」、反转公平性 4 铁律）；
  - `CHARACTER_WARMTH_AND_PACING.md`（时代三层锚点、小人物 4 抓手与二次回访、悲情 4 铁律与三档发刀、“黑而不丧” 5 个解压神技）。
  - **强制读取时机**：详见 `docs/knowledge/README.md`「什么时候读哪篇？」触发矩阵；**单章写作不重读大部头**，靠 `context:pack` + `vol-XX-prep.md` + `03-文风基准.md` 挂载硬约束。
- **方案与路线图**：`docs/PLAN.md`（当前已完成 **Step 1 底座落地**；Step 2~4 见计划文档）。
- **长篇工程化方法论**：`docs/ITERATIVE_NOVEL_ENGINEERING.md`（像写代码一样 TDD/CI 推进长篇小说）；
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

1. **卷前筹备铁律（含第 1 卷在内的每一卷动笔前必做）**：
   - 严禁拿着“仅停留在聊天框里的共识”直接开写正文！每一卷必须严格走完 **「讨论透 → 作者拍板 → 持久化落盘 `summaries/vol-XX-prep.md` 并同步 `00`/`04`/`06` 账本 → 每开新弧完整重读 `vol-XX-prep.md` → 半卷/卷末逐项核销」** 闭环；
   - `context:pack` 已独立挂载 `activeVolumePrep` 字段（保留最新 `vol-XX-prep.md` 全文，不会被 `arc-*.md` 挤出）。
2. **动笔前（Query — 明确 LLM Wiki 调用铁律）**：
   - 运行 `npm run context:pack -- "books/<书名>" <N>`（会自动带上 `coreContract` 核心契约、`activeVolumePrep` 筹备包、分层卷/弧摘要、近 5 章细摘要、`< N` 角色硬事实、伏笔告警、硬规则与语态锚点）；
   - 读 `02-写作计划.json` 与 `01-大纲.md` 对应章节；
   - **Wiki 强制 Query 触发点**（禁只扫 `index.md` 而不点开）：① 每开新弧扫一遍 `wiki/index.md` 及本弧出场页；② **角色/旧物件首次入正文，或跨弧 / 间隔 ≥ 10 章返场**，必读完对应 `wiki/` 页并交叉核对 `00-人物档案.md`（年龄、性别、兵器、伤疤左右、阶位与禁写项）；③ **新建 `wiki/` 实体页前**必先核对 `00-人物档案.md` 与 `06-硬数字与规则表.json`，严防跨文件漂移；
   - 最后读 **「上一章末尾 600–800 字原文 + `03-文风基准.md` 校准段」** 锚定语态。
3. **写后校验**：
   - 跑 `npm run check:wordcount` 验证字数；
   - 跑 `npm run check:prose` 排查 AI 禁用词、破折号/省略号、否定翻转句（「不是…而是…」）、禁用别名冲突、已退场角色误写、多句黏连段/对话混排、自报数字核对；
   - **默认排版铁律**：当本书 `book.json` 开启 `singleSentenceParagraph: true`（或作者声明严格一句一段）时，正文必须 **严格一句一段 + 对话独立成行**（引号对白不和旁白挤在同一段；动作与对白分行），写完用 `--max-para-sentences 1 --strict-dialogue-line` 校验；
   - 跑 `npm run check:foreshadow` 核对逾期/临期/沉寂伏笔；
   - **接缝审查（Seam Review，防跨章穿帮）**：对第 2 章起的每一章，必跑 `npm run check:seam -- "books/<书名>" <N>`，对着抽出的「上章末尾 + 本章开头 + `sceneTime` + `openingBridge`」卡片逐条核对 4 问：
     1. 时辰 / 天气 / 天数是否连续（防“雪夜变白天”等语境穿帮）；
     2. 地点 / 站位 / 伤势 / 道具金额是否延续上章末尾；
     3. 上章末尾抛出的悬念、秘密或情绪张力，本章前 3–5 段是否已自然接住；
     4. 开头是否被 `mustInclude` / 搞笑场景带偏硬切。
     发现任意一条不对，当场修完再进结账！
   - 区分「实际已完成」与「仅做准备/口头承诺」，必要时附逐字引文证据。
3. **定稿结账（Ingest — 禁止在未定稿草稿上执行）**：
   - 仅当章节确认定稿，或 `raw/` 放入新参考资料时执行 Wiki `Ingest`（**草稿未定稿禁止写入 `wiki/`，防止废案污染正史**）；
   - 回填 `99-章节摘要.md`（每 10 章折叠 `summaries/arc-XXX.md`，每卷折叠 `summaries/vol-XX.md`）；
   - 更新 `wiki/` 相关实体页、`index.md`、`log.md`（必须写明章号，如 `第N章`）；
   - 更新 `02-写作计划.json`（含 `content_hash`）与伏笔/角色/硬数字账本；**若本章发生关系实质变化**（初遇、结盟、醋意摩擦、决裂、揭示暗线）或**案件/关键事件开启、转折、收尾**，同步增量更新 `07-人物关系账本.json` 与 `08-事件与案件账本.json`（草稿未定稿前严禁写入；无变化不硬凑）；
   - 跑 `npm run check:settlement -- "books/<书名>" <N>` 做物理结账门禁校验（存在 `07/08` 时会自动联动校验引用与禁用别名）。
4. **定期体检（Lint）**：每 10 章弧折叠时、每卷收官时、以及作者在前端发起体检任务时，跑 `npm run lint:wiki -- "books/<书名>"` 与 `npm run check:graph -- "books/<书名>"` 检查断链 `[[xxx]]`、孤立页、禁用别名冲突、已退场角色冲突及 `07/08` 关系/事件断链与自环，并结合 `check:evidence` 复核关键事实。
5. **处理前端待办收件箱（路线 1）**：当作者说“处理待办”或粘贴前端复制的指令时，优先读取目标书的 `inbox.json`（`status: "pending"`）及 `reviews/ch*.json`（`status: "open"`）；逐项通过 `write_guard.mjs` 校验锁与 hash 后执行，完成后将对应条目标记为 `done` / `resolved` 并汇报结果。
6. **读取与回复前端异步留言（`dialogues.json`）**：当作者说“看下前端留言”或“同步对话”时，读取 `books/<书名>/dialogues.json` 中含 `status: "unread"` 消息的 `open` 话题（详见 `docs/ASYNC_DIALOGUE_AND_REMOTE.md`）；若关联 `chapterNumber` 则结合对应正文与账本一起分析讨论；达成结论后将回复追加为 `role: "agent"` 消息，并将对应用户消息更新为 `"replied"`。
7. **`/goal` 分段推进规则**：当作者提出“用 `/goal` 推进”时，先核对 `summaries/vol-XX-prep.md` 的 `[已细化] / [需弧前补细]` 标注——**仅对已细化章节启动（推荐 1 弧 8～14 章，或半卷 ≤50 章；严禁盲跑整百章）**，并按 `.agents/skills/novel-ci-runner/SKILL.md` 第七节与 `docs/PROMPTS_AND_PLAYBOOK.md` 模板 5 写死状态延续、限次代价、停机范围与全量门禁验收。

## 4. 常用命令

```bash
npm run workbench:detach   # 后台启动本地小说书房（默认 http://127.0.0.1:5112）
npm run context:pack -- "books/<书名>" <N>       # 打包第 N 章防剧透上下文与锚点
npm run check:seam -- "books/<书名>" <N>         # 抽取 N-1→N 接缝审查卡片（防时辰与情绪跳变）
npm run check:settlement -- "books/<书名>" <N>   # 校验第 N 章写后结账完整性
npm run lint:wiki -- "books/<书名>"              # 扫描 Wiki 断链、孤立页与规则冲突
npm run check:graph -- "books/<书名>"            # 校验 07/08 关系与事件账本引用、自环与禁用别名
npm run test:studio        # 运行 Studio 防漂移、结账、Wiki Lint 与工作台测试
npm run test:writing       # 运行写作校验脚本测试
npm run test:visual        # 运行书房与机械审读测试
npm run test:wiki          # 运行 LLM Wiki 证据校验测试
```

> 编写小说文档或面向用户的说明时，保留自然、清晰的中文；若执行 shell 命令失败，如实汇报具体错误，不得跳过验证。
