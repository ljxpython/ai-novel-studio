# 像写代码一样写长篇：迭代式小说工程方法论

> 本文沉淀了 **AI Novel Studio** 的核心创作理论：**把 120 万字长篇当成软件工程项目来迭代**——小步编写、自动化校验、状态原子提交、周期性重构体检、里程碑人工验收。

---

## 一、核心类比：软件工程 ↔ 长篇小说创作

| 软件工程概念 | 长篇小说对应机制 | 本项目落地载体 |
| :--- | :--- | :--- |
| **需求规格 / 架构不变量** | 故事灵魂、金手指铁律与代价、终局目标、绝对禁区（永不随迭代漂移） | `book.json` / `01-大纲.md` 的 `## 核心契约`（≤ 300 字） |
| **模块设计 / RFC** | 分卷总纲（每卷 50 章）与当前 10～15 章滚动细纲 | `01-大纲.md`、`02-写作计划.json` |
| **接口契约 / 前置条件（Spec-First）** | 动笔前只拉 `< N` 章的最小上下文，禁止剧透与瞎编 | `npm run context:pack` + Wiki `Query` |
| **最小增量实现（Small Batch）** | 每次只写 1 章（或极小批），严格执行一句一段与对话独立成行 | `第0001章-标题.md`（4 位补零扁平命名） |
| **单测与 Lint 门禁（CI Gate）** | 字数下限、去 AI 味、禁用别名、已退场角色、多句黏连、伏笔到期 | `check:wordcount` + `check:prose` + `check:foreshadow` |
| **集成测试 / PR Diff（Seam Review）** | 抽取 `N-1` 末尾与 `N` 开头 + `sceneTime` + `openingBridge`，专审时辰/伤势/情绪连续性 | `npm run check:seam` |
| **原子提交与数据库迁移（Commit）** | 正文通过门禁后才写入 `content_hash`、摘要、时间线与 Wiki 正史 | `02-写作计划.json` + `99-章节摘要.md` + `04/05/06` + Wiki `Ingest` + `check:settlement` |
| **防并发覆盖 / 版本保护（Lock）** | 人类手改或已满意章节锁定后，任何 Agent 禁止覆盖 | `write_guard.mjs`（`locked: true` + `expectedHash` + 快照 Diff） |
| **集成测试与技术债清理（Sprint Review）** | 每 10 章折叠弧摘要 + Wiki 断链/孤立页/规则冲突扫描 | `summaries/arc-XXX.md` + `lint:wiki` + `check:evidence` |
| **大版本发布验收（Release Gate）** | 每 50 章（每卷）生成卷摘要 + 北极星三问核查 + **人类作者拍板** | `summaries/vol-XX.md` + 私有仓库 `git commit` + `.txt` 导出 |

---

## 二、单章标准迭代闭环（RED → GREEN → REFACTOR → COMMIT）

写每一章严格执行以下 6 步，**不跳步、不凑数、不带病推进**：

1. **回读锚点（Load Spec）**
   - 跑 `npm run context:pack -- "books/<书名>" <N>`；
   - 回读 `coreContract`（最初的想法）、卷/弧/近 5 章摘要、本章出场人物 `< N` 状态与伏笔提醒、以及上一章末尾原文与 `03-文风基准.md` 校准段；
   - 按需调用 `karpathy-llm-wiki` 的 **`Query`** 补查旧设定页。
2. **编写正文（Implement）**
   - 按 `chinese-novelist` 的 `chapter-checklist.md`（阶段 A–D）写出本章正文；
   - 遵守本书文风配比、情感铁律与 **严格一句一段 + 对话独立成行**；
   - 写完立即确认：本章必现事件是否落地、有没有越界剧透、人物口吻有没有串台。
3. **自动门禁与接缝检查（CI Verify & Seam Review）**
   - `npm run check:wordcount -- "<chapter.md>" <minWords>`（推荐网文黄金标准 `2000`，大章可用 `4000`）
   - `npm run check:prose -- "<chapter.md>" --hard-rules "06-硬数字与规则表.json" --chapter <N> --max-para-chars 80 --max-para-sentences 1 --strict-dialogue-line`
   - `npm run check:foreshadow -- "04-伏笔账本.json" --chapter <N>`
   - `npm run check:seam -- "books/<书名>" <N> --paragraphs 3`（第 2 章起必跑，逐条自答 4 问）
4. **修复直至全绿（Fix Loop）**
   - 若字数不足、出现 critical/high 告警、AI 套话、多句黏连、禁用别名或数字自相矛盾，**原地修复后复检**；
   - 严禁把“没修干净的稿子”直接推进下一章。
5. **原子结账入正史（Commit & Ingest）**
   - **仅在章节确定定稿后**（草稿绝不 Ingest！）执行：
     - 更新 `02-写作计划.json`（`wordCount`、`wordCountPass`、`content_hash`、`status: "finalized"`）；
     - 回填 `99-章节摘要.md`（300–500 字，含事实、误解/已知边界、物品/伤势/未了事项）；
     - 更新 `04-伏笔账本.json`（有实质推进的长线伏笔也要同步刷新 `lastMentionedChapter`）、`05-角色状态时间线.json`、`06-硬数字与规则表.json`；
     - 调用 `karpathy-llm-wiki` **`Ingest`** 更新对应 `wiki/` 页面、`wiki/index.md` 与 `wiki/log.md`（**严格一章一行，严禁合并写成 `第27–28章`**）。
   - 跑 `npm run check:settlement -- "books/<书名>" <N>` 确认物理结账通过。
6. **定期重构与人工拍板（Arc & Volume Gates）**
   - **每 10 章**：生成 `summaries/arc-XXX.md` + 跑 `npm run lint:wiki` + 浏览器抽检；
   - **每 50 章（每卷）**：生成 `summaries/vol-XX.md` + 对照 `coreContract` 做“北极星三问”核查 → **由作者 Check 确认后**再开启下一卷。

---

## 三、已沉淀为独立 Skill：`novel-ci-runner`

本套经真实长篇验证的闭环已封装为项目级标准 Skill：[`.agents/skills/novel-ci-runner/SKILL.md`](../.agents/skills/novel-ci-runner/SKILL.md)，任意支持 Skills 的终端 AI（Antigravity、Claude Code、Codex）打开本项目即可复用：

- **单章 6 步闭环**：`context:pack` → 撰写（严格一句一段）→ `check:wordcount/prose/foreshadow` → `check:seam` 4 问接缝审查 → 原子结账与 Wiki `Ingest` → `check:settlement`；
- **伏笔暴露阶梯（`revealPlan`）**：`check:foreshadow` 与 `context:pack` 在目标章前 2 章 ～ 后 1 章自动提示 `upcoming/now/missed` 台阶，防主线伏笔临时硬塞；
- **三态语态锚点（3-Voice Anchors）**：`03-文风基准.md` 保留「日常搞怪 / 温情落刀 / 极静爆燃」3 段真实短锚（合计 ≤ 1800 字），防 300 章文风退化；
- **反套路、梗冷却与里程碑验收**：遵循「四层混合法」（全书契约 → 卷前筹备 → 弧内滚动 → 单章现长）；每 10–14 章折叠 `summaries/arc-XXX.md` 并做反套路与梗冷却 4 问巡检；每 50 章卷末验收后、开下一卷前必走 **卷前筹备闸门**（`summaries/vol-0X-prep.md`，含新包袱池、冷却清单与遗留活线索清点）。

直接对话触发示例与完整避坑手册见 [PROMPTS_AND_PLAYBOOK.md](./PROMPTS_AND_PLAYBOOK.md)：
```text
用 novel-ci-runner 推进 books/<书名> 的下一弧（第 15～25 章）
```

---

## 四、铁律提醒

1. **宁可慢，绝不注水**：单章没达标、没过检查，绝不靠空泛形容词凑字数过关。
2. **代码有 Bug 立刻修，设定有冲突立刻查**：不允许为了赶进度把矛盾拖到 100 章后。
3. **人类是总编剧，AI 是研发与测试团队**：每 50 章（每卷）的作者 check 是防止“零报错但平庸化”的最后一道防线。
