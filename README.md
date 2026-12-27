# AI Novel Studio

**用 Antigravity、Claude Code、Codex 等 AI 编程工具写长篇小说的本地工作台。**

不需要申请外部大模型 API Key，不需要全局安装任何 Skill，也不需要折腾数据库。打开项目目录，浏览器看稿检查、终端 AI 负责写作与校对，所有作品都是纯文本（Markdown / JSON），随时可读可备份。

---

## 一、快速启动（1 分钟）

环境要求：**Node.js ≥ 16**（推荐 v22+）、**Python 3**（仅运行 Wiki 证据校验时用到）。**无需 `npm install`。**

```bash
# 1. 启动本地小说书房（后台运行，默认 http://127.0.0.1:5112/）
npm run workbench:detach

# 2. 用任意 AI 编程工具打开本目录
#    - Antigravity / Codex / Gemini CLI / Cursor：会自动读取 AGENTS.md
#    - Claude Code：会自动读取 CLAUDE.md
```

---

## 二、从零写完一本书：完整 6 步工作流

### 第 1 步：新建作品（3 种方式任选）

- **方式 A：终端 / 对话直接新建（最省事）**
  在 Antigravity / Claude Code / Codex 中直接说：
  ```text
  使用 chinese-novelist 帮我开一本新书
  ```
  或一次性给全方向：
  ```text
  帮我开一本新书《旧城拾遗记》，都市脑洞，男频，第三人称有限，番茄快节奏爽文，目标 100 章每章 2000 字。
  ```
- **方式 B：终端一行命令建标准骨架**
  ```bash
  npm run new:book -- "旧城拾遗记" --genre "都市脑洞" --style "fanqie-fast-payoff" --chapters 100 --words 2000
  ```
- **方式 C：在浏览器点「新建作品」**
  打开 `http://127.0.0.1:5112/`，点击左侧边栏 **`新建作品`**，直观勾选题材（16 项预选 + 自由输入过滤）、目标读者、叙事视角、8 套内置 + 自定义文风流派、篇幅与可选的「更多设定」（发布平台、伏笔沉寂提醒章数、细分标签、主角与金手指）。

无论哪种方式，最终都会在 `books/<书名>/` 生成同一套纯文本骨架（人物档案、大纲、写作计划、文风基准、伏笔账本、角色状态时间线、硬数字与规则表、章节摘要、`wiki/` 设定集、`inbox.json`、`dialogues.json`）。

> **小技巧**：初次体验可加 `--sample`（或在浏览器勾选「同时生成 2 章演示内容」），直接摸一遍所有检查功能。

---

### 第 2 步：让 AI 帮你完成规划（人物、大纲、蓝图）

打开 Antigravity / Claude Code / Codex，直接发送：

```text
请按 AGENTS.md 与 docs/knowledge/ 为 books/<书名>/ 完成开书规划：
1. 补全 00-人物档案.md（含能力互补与盲区）、01-大纲.md（含完整 coreContract、前 10 章规划与跨卷支线回钩矩阵）与 03-文风基准.md；
2. 登记首批伏笔（配 revealPlan 台阶）到 04-伏笔账本.json、核心统一叫法/禁用别名/硬事实到 06-硬数字与规则表.json；
3. 初始化 wiki/index.md 与主要角色页（仅写已确立事实，不剧透）。
```

规划完成后，刷新浏览器即可在 **`创作资料`** 和 **`账本`** 中直接查看与调整。

---

### 第 3 步：逐章或批量写正文

直接告诉 AI：

```text
请按 AGENTS.md 为 books/<书名>/ 写第 1 章（或第 1 到第 3 章）：
- 动笔前先读取 context:pack 组装的当章上下文、wiki/index.md 和上一章结尾原文；
- 写完立刻跑字数检查与去 AI 味质检；
- 达标后回填 99-章节摘要.md、更新 02-写作计划.json、04-伏笔账本.json、05-角色状态时间线.json 与 wiki/。
```

*(你也可以在浏览器 **`协作 → 任务清单`** 里登记一批任务，点 **`复制执行指令`** 粘贴给 AI 一次跑完。)*

---

### 第 4 步：在浏览器直接检查、审阅与锁定

打开任意章节正文，阅读器顶栏紧挨 **`排版`** 提供 4 个工具：

| 按钮 | 作用 |
| :--- | :--- |
| **`竖屏`** | 桌面端切换 390px 番茄手机竖屏校样预览，超长段落自动高亮预警（手机端本身已是竖屏会自动隐藏） |
| **`锁定`** | 标记 `locked: true` 保护手改稿件，**任何 AI 与批量脚本都不得覆盖** |
| **`检查`** | 打开右侧校样栏（手机端为底部弹出面板）：<br>• **`质检`**：查看 AI 套话、破折号/省略号、否定翻转句、禁用别名冲突、超长段落，**点击条目直接滚动定位原文**<br>• **`改动`**：经 `write_guard.mjs` 改写后自动显示行级增删对照（Diff）<br>• **`批注`**：选类型（修稿/逻辑/伏笔/备注）并保存意见，落盘到 `reviews/chXXXX.json` |
| **`导出`** | 一键下载智能短段落断行后的番茄发布版 `.txt`（不会拆碎引号内对话） |

---

### 第 5 步：用「协作」异步和 AI 讨论与修稿

在顶部导航进入 **`协作`**（手机端位于底部导航栏）：

- **`留言对话`**（存入 `dialogues.json`）：像发备忘留言一样，按话题记录你对某章、某段原句的疑问和脑洞。回到 AI 工具说一句：
  ```text
  看下 books/<书名>/ 的前端留言，跟我分析一下，再把回复写回 dialogues.json。
  ```
  讨论出结论后，点话题里的 **`转为任务`**，直接进入任务清单。
- **`任务清单`**（存入 `inbox.json`）：集中登记写章、修稿、规划、体检等任务，点 **`复制执行指令`** 发给 AI 批量执行。

---

### 第 6 步：防漂移定期体检（每 10～20 章做一次）

长篇连载（100～1000 章）最怕吃书，定期让 AI 跑一次：

```text
请对 books/<书名>/ 做一次连载体检：
1. 检查 04-伏笔账本.json 是否有逾期或沉寂伏笔；
2. 对 wiki/ 执行 Lint，排查断链、孤立页与前后设定矛盾；
3. 将近 10 章摘要折叠汇总到 summaries/arc-XXX.md；
4. 检查 06-硬数字与规则表.json 的禁用别名与数值一致性。
```

---

## 三、在对话里最常用哪些 Skill 与维护机制？（怎么触发 & 什么时候用）

本项目默认面向 **Claude Code / Antigravity / Codex 等对话框式聊天**。Skill 本质上是「写给 AI 的标准操作手册」，你不用背命令，打开项目目录后 AI 会自动读取 `AGENTS.md` / `CLAUDE.md` 和 `.agents/skills/`。

### 1. 本项目内置的三个核心 Skill

| Skill（位于 `.agents/skills/`） | 核心职责 | 对话里怎么触发（直接这么说） | 什么时候用 |
| :--- | :--- | :--- | :--- |
| **`chinese-novelist`** | 开书立项、三层设定问答、人物/大纲/蓝图规划、逐章创作清单（阶段 A–D）、文风校准、写后扩充与字数复核 | • `使用 chinese-novelist 帮我开一本新书`<br>• `按大纲和文风基准写第 3 章`<br>• `帮我把第 2 章按批注修稿` | 立项、做规划、写正文、修稿、检查章节完整度时 |
| **`karpathy-llm-wiki`** | 编译式设定记忆库（`raw/` → `wiki/`），负责 `Query`（索引导航）、`Ingest`（定稿增量入库）、`Lint`（设定体检） | • `查一下 wiki 里关于林澈和赵宇的已知关系`<br>• `把第 3 章定稿 Ingest 进 wiki`<br>• `用 karpathy-llm-wiki 对 books/<书名> 做 Lint 体检` | 查旧设定防剧透、**单章定稿后**沉淀正史、每 10 章/每卷体检时 |
| **`novel-ci-runner`** | 像写代码一样推进长篇：单章 6 步 TDD/CI 闭环、`revealPlan` 伏笔暴露阶梯、三态语态锚、接缝 4 问审查、10 章弧折叠反套路巡检、50 章卷末验收 | • `用 novel-ci-runner 推进 books/<书名> 下一章/下一弧`<br>• `做第 1 弧折叠与反套路体检`<br>• `生成第 1 卷验收报告` | 推进 30～1000 章长篇连载、确保不偏移/不崩盘/伏笔自然落地时 |

> **多智能体说明**：`chinese-novelist` 原版设计里包含了串行（`serial`）、子 Agent 并行（`subagent-parallel`）和团队协作（`agent-teams`）三种模式，第四阶段校验也采用“主 Agent 派发、worker 修复”的分工。但**长篇（≥ 30 章）写正文时**，本项目 `AGENTS.md` 会覆盖原版的“一口气狂写”，优先走串行滚动推进以防跨章断层；多智能体更适合用于并行质检审查、资料调研和独立章定点修复。

### 2. 保证可读性、不偏文意、内容完整的维护机制与触发时机

除了两个 Skill，项目还内置了一组确定性脚本门禁（主要由 AI 在对话中自动调用，也可手动运行），确保每一步有据可查、不靠“提示词祈祷”：

| 维护目标 | 对应 Skill / 脚本门禁 | 精确触发时机 | 一句话触发话术 |
| :--- | :--- | :--- | :--- |
| **开篇不跑偏、一直对齐核心主题** | `context:pack`（自动带上 `coreContract` 核心契约 ≤ 300 字 + 卷/弧/近 5 章摘要 + 语态锚点） | **每章动笔前**（必跑） | `先跑 context:pack 再写第 N 章` |
| **不剧透、不写错人物已知与状态** | `karpathy-llm-wiki` **`Query`** + `05-角色状态时间线.json`（严格 `< N` 时序围栏） | **每章动笔前** & **规划下一批蓝图前** | `先查 wiki 和角色时间线，确认第 N 章前他们各知道什么` |
| **内容完整、字数达标、不注水** | `chinese-novelist` `chapter-checklist.md` + `check:wordcount` + `check:project` | **每章初稿写完后** | `按逐章清单核对事件完整度并检查字数` |
| **可读性好、去 AI 味、手机竖屏好读** | `check:prose`（`assets/anti-ai/rules.json` 7 类规则 + 禁用别名 + 已退场角色 + 超长段落 + 自报数字提示） | **每章初稿写完后** & **改稿后** | `跑去 AI 味质检，检查套话、禁用别名、长段落和自报数字` |
| **伏笔不丢、准时自然暴露** | `check:foreshadow`（扫描逾期 / 当章到期 / 沉寂伏笔 + **`revealPlan` 暴露台阶 `[upcoming/now/missed]`**） | **每章动笔前/写后** & **每 10 章体检时** | `检查 04-伏笔账本 是否有到期、沉寂或待推进台阶` |
| **不偏文意、跨章时辰与情绪无缝** | `check:seam`（抽取 `N-1` 末尾与 `N` 开头 + `sceneTime` + `openingBridge`）+ 必答 4 问审查 | **每章写完、定稿结账前** | `跑 check:seam 核对上章结尾和本章开头的衔接` |
| **防废案污染正史、防手改未同步** | `karpathy-llm-wiki` **`Ingest`** + `check:settlement`（核验正文、字数、`content_hash`、摘要、`wiki/log.md`） | **仅在章节确认定稿后**（未定稿草稿禁止 Ingest！） | `第 N 章已定稿，执行 Ingest 并跑 check:settlement 结账` |
| **防人类手改被 AI 误覆盖** | `guard`（`write_guard.mjs` 锁状态 + hash 冲突拦截 + 自动快照 Diff） | **每次改写正文前**（已 `locked: true` 严禁覆盖） | `锁定第 N 章` / `改稿前先走 write_guard 快照` |
| **跨卷不吃书、设定自洽** | `karpathy-llm-wiki` **`Lint`** + `lint:wiki`（断链、孤立页、未入索引、禁用别名、已退场仍标 active）+ `check:evidence` | **每 10 章弧折叠时**、**每卷收官时**、**作者主动发起时** | `做一次第 1–10 章的弧折叠和 wiki Lint 体检` |
| **手机端阅读排版** | `export:fanqie`（智能短段落切分，保护引号内对话） | **发布连载或预览导出时** | `导出已定稿章节为番茄短段 txt` |

> **排版约定提醒**：主流网文阅读习惯为 **短段 / 一句话一段（对话独立成行）**。在动笔写正文前请确认本书 `03-文风基准.md` 的段落上限与断段习惯，详见 [120 万字长篇分阶段防偏移运行协议](./docs/LONG_FORM_120W_PROTOCOL.md)。

### 3. 三种调用层级

| 使用层级 | 怎么用 | 说明 |
| :--- | :--- | :--- |
| **1. 自然语言（最常用）** | • `使用 chinese-novelist 帮我开一本新书`<br>• `按 AGENTS.md 写第 3 章`<br>• `用 karpathy-llm-wiki 对 books/<书名> 做 Lint 体检`<br>• `看下前端留言` / `处理待办` | 直接在聊天框里说就行，AI 会自己按规则调用对应手册和脚本 |
| **2. 显式引用（按工具）** | 在提示词里点名 `.agents/skills/chinese-novelist/SKILL.md` 或使用工具自带的 `/skill-name` | 希望强制严格按某套规范执行时使用 |
| **3. 确定性 CLI 脚本** | 见下方命令速查表 | 主要由 AI 在背后自动执行，你也可以随时手动复核 |

---

## 四、实战示例：如何写完一部 300 章长篇（推荐 2000–3000 净字/章）

> 已完成真实长篇全本验证（《修真界第一售后，差评就渡劫》**6 卷 300 章 / 641,369 净字**，300/300 定稿、300/300 `check:prose` `0/0/0/0`、299/299 接缝 0 警告、10/10 伏笔闭环、`wiki` 40 页 637 链接 0 错误）。按主流网文节奏，**推荐每章 2000–3000 净字**（舒适区 **`2150–2450`**，下限 `2000` 字，当然也支持 `4000` 字长章模式）。关键是**分卷滚动推进 + 强制结账 + 分层折叠记忆**，不要指望一次对话吐完全书。

> **存放提示**：书房扫描器目前识别作品根目录**扁平存放**的 `第(\d+)章.*\.md$`，因此 300 章请统一使用 **4 位补零扁平命名**（`第0001章-标题.md` ～ `第0300章-标题.md`），先不要手动挪进子目录。

```text
立项建书 → 6~10 卷总纲 → 滚动规划(10~15章) → 分批写作(1~3章) → 写后结账(账本+Wiki) → 每10~14章折叠体检 → 每卷封存验收
```

1. **立项建书（5 分钟）**
   ```bash
   npm run new:book -- "你的书名" --genre "玄幻仙侠" --style "ensemble-epic" --chapters 300 --words 2000
   ```
   *(若偏爱大章可改为 `--words 4000`；也可在浏览器「新建作品」中直观填写。)*
2. **顶层分卷（别一次写 300 章细纲）**
   先把全书拆成 **6 卷 × 50 章**（或 **10 卷 × 30 章**），每卷只定：卷目标、核心矛盾/反派、卷末大高潮、本卷埋/收的主线伏笔（配 `revealPlan` 台阶）。
   ```text
   请按 AGENTS.md 将 books/你的书名/ 拆成 6 卷总纲（每卷 50 章），写入 01-大纲.md，并列出带 revealPlan 台阶的主线伏笔计划。
   ```
3. **滚动蓝图（每次只规划眼前 10～15 章）**
   避免后期改走向造成大面积返工。每章明确：`sceneTime`、`openingBridge`、必现事件、禁写项（防剧透）、出场人物与章末钩子。
4. **单章 6 步闭环推进（每次 1～3 章，或单卷 `/goal`）**
   - 2000–3000 净字/章推荐结构：**接住上章钩子（~300）→ 冲突/反转推进（~1200–1800）→ 余波与新钩子（~500）**；若采用 4000 字/章则按 2～3 个场景展开。
   - **前 3 章务必亲自盯紧**，定稿后从正文抽出 **三态语态锚点**（日常搞怪 / 温情落刀 / 极静爆燃，合计 ≤ 1800 字）存入 `03-文风基准.md` 的「校准段落」。
   - 每章跑完 `check:wordcount` + `check:prose`（`--max-para-chars 80 --max-para-sentences 1 --strict-dialogue-line`）+ `check:foreshadow` + `check:seam` 4 问审查，再原子回填摘要、`02-写作计划.json`、伏笔/角色/硬数字账本及 `wiki/`（**`wiki/log.md` 严禁合并章号，必须一章一行 `第N章`**）。
5. **每 10～14 章一次「弧折叠 + 反套路巡检」**
   - 你在浏览器花 3～5 分钟扫一眼 **`审读报告`**、**`账本`** 和 **`检查`**，有问题留 **`批注`** 或 **`协作 · 留言对话`**，满意的章点 **`锁定`**。
   - 让 AI 把本弧摘要压进 `summaries/arc-XXX.md`（约 600–1000 字），并执行 `lint:wiki`、`check:settlement --all-finalized` 与 `check:seam --all`。
6. **每卷收官（每 30～50 章）与导出**
   - 合并生成 `summaries/vol-01.md`（卷总摘要，1000–1500 字 + **北极星三问核查**），回收本卷支线伏笔；
   - 导出本卷发布版并跑全量审计命令包（见 [提示词模板与实战避坑手册](./docs/PROMPTS_AND_PLAYBOOK.md)），**人工验收拍板后**再开启下一卷：
     ```bash
     npm run export:fanqie -- "books/你的书名" "./dist/vol-01.txt" --only-finalized
     ```

---

## 五、常用本地命令速查

```bash
# 启动书房（默认 http://127.0.0.1:5112）
npm run workbench:detach

# 命令行直接新建作品骨架（加 --sample 生成 2 章演示内容）
npm run new:book -- "书名" --genre "都市脑洞" --style "fanqie-fast-payoff" --chapters 100 --words 2000

# 单章字数检查
npm run check:wordcount -- "books/<书名>/第0001章-标题.md" 2000

# 单章去 AI 味 / 长段落 / 禁用别名质检
npm run check:prose -- "books/<书名>/第0001章-标题.md" --hard-rules "books/<书名>/06-硬数字与规则表.json" --chapter 1

# 单章跨章接缝审查卡片（防时辰/道具/情绪跳变）与全书接缝检查
npm run check:seam -- "books/<书名>" 2 --paragraphs 3
npm run check:seam -- "books/<书名>" --all --json

# 伏笔到期、沉寂与 revealPlan 台阶检查
npm run check:foreshadow -- "books/<书名>/04-伏笔账本.json" --chapter 10

# 单章/全书定稿结账完整性门禁
npm run check:settlement -- "books/<书名>" 1
npm run check:settlement -- "books/<书名>" --all-finalized

# Wiki 断链、孤立页、禁用别名与已退场状态冲突扫描
npm run lint:wiki -- "books/<书名>"

# 写保护检查 / 锁定 / 解锁
npm run guard -- check "books/<书名>" 1
npm run guard -- lock "books/<书名>" 1
npm run guard -- unlock "books/<书名>" 1

# 生成当章最小上下文包（只读，含时序围栏与语态锚点）
npm run context:pack -- "books/<书名>" 5

# 导出整本书为番茄发布版 .txt（仅导出已完成章节）
npm run export:fanqie -- "books/<书名>" "./dist/fanqie.txt" --only-finalized

# 运行全部测试
npm run test:studio
npm run test:writing
npm run test:visual
npm run test:wiki
```

---

## 六、手机端观看与远端部署建议

- **手机端已完整适配**：底部导航支持 `进度 | 正文 | 资料 | 报告 | 账本 | 协作`；阅读栏自动精简；`检查` 使用底部弹出面板；`留言对话` 支持微信式「列表 ⇄ 详情」切换。
- **添加到主屏幕（PWA）**：在手机浏览器打开后选择「添加到主屏幕」，即可全屏像原生 App 一样阅读与留言。
- **远端服务器安全访问**（详见 [docs/ASYNC_DIALOGUE_AND_REMOTE.md](./docs/ASYNC_DIALOGUE_AND_REMOTE.md)）：
  - **推荐**：保持服务端只监听 `127.0.0.1:5112`，通过 **Tailscale / WireGuard** 或 **SSH 端口转发**（`ssh -L 5112:127.0.0.1:5112 user@server`）访问，无需暴露公网端口。
  - **隐私保护**：本仓库 `.gitignore` 默认忽略 `books/*` 与 `assets/styles/custom.json`，个人稿件建议单独用**私有仓库**备份。

---

## 七、更多文档

- **[跨题材通用创作知识库（docs/knowledge/）](./docs/knowledge/README.md)** — 开书立项必读：
  - [小说吸引力与追读工程方法论（ENGAGING_STORY_METHODS.md）](./docs/knowledge/ENGAGING_STORY_METHODS.md) — 6 大叙事引擎、三层节奏、Try/Fail、信息差与单章 10 项自检清单
  - [认知反转与终局架构方法论（TWIST_AND_ENDGAME_ARCHITECTURE.md）](./docs/knowledge/TWIST_AND_ENDGAME_ARCHITECTURE.md) — L1–L4 四层反转、四枚深水炸弹、破解终局「堤坝悖论」与立项/卷末 8 项自检清单
- **[通用长篇小说共创方法论（UNIVERSAL_NOVEL_PLAYBOOK.md）](./docs/UNIVERSAL_NOVEL_PLAYBOOK.md)** — **跨题材复用首选**：提炼自 300 章完本实战，覆盖人机协作复盘、通用 7 阶段流程、不同题材槽位映射表、首稿禁词/防漂移正则母版与卷末纠偏提示词
- **[提示词模板与长篇实战避坑手册（PROMPTS_AND_PLAYBOOK.md）](./docs/PROMPTS_AND_PLAYBOOK.md)** — 5 张界面截图、7 套即拷即用 Prompt 模板、6 类人工盲区避坑清单与卷末审计命令包
- [像写代码一样写长篇：迭代式小说工程方法论（ITERATIVE_NOVEL_ENGINEERING.md）](./docs/ITERATIVE_NOVEL_ENGINEERING.md)
- [120 万字长篇分阶段防偏移运行协议（LONG_FORM_120W_PROTOCOL.md）](./docs/LONG_FORM_120W_PROTOCOL.md)
- [架构与实施方案（PLAN.md）](./docs/PLAN.md)
- [异步对话信箱与远端部署规划（ASYNC_DIALOGUE_AND_REMOTE.md）](./docs/ASYNC_DIALOGUE_AND_REMOTE.md)
- [移动端沉浸阅读器与作品页优化方案（MOBILE_READER_OPTIMIZATION_PLAN.md）](./docs/MOBILE_READER_OPTIMIZATION_PLAN.md)
- [Agent 协作规则（AGENTS.md）](./AGENTS.md)

---

## 八、开源致谢与设计参考

- **直接迁入的 MIT 底座**：
  - [PenglongHuang/chinese-novelist-skill](https://github.com/PenglongHuang/chinese-novelist-skill)（MIT）— 创作流水线、写作指南、校验脚本与「小说书房」工作台底座
  - [Astro-Han/karpathy-llm-wiki](https://github.com/Astro-Han/karpathy-llm-wiki)（MIT）— `Ingest / Query / Lint` 编译式记忆流程与证据校验脚本
- **仅借鉴设计思想与产品经验（净室实现，未拷贝源码）**：
  - [EthanYoQ/Pagekin](https://github.com/EthanYoQ/Pagekin)（GPL-3.0，书童）— 借鉴「设定 → 架构 → 蓝图 → 正文」清晰心智、独立伏笔追踪与沉寂提醒、按章回溯人物状态及逐字引文验收思路
  - [ExplosiveCoderflome/AI-Novel-Writing-Assistant](https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant)（AGPL-3.0，Biz Novel Studio）— 借鉴 WriteGuard 写保护守卫、全书/分卷红线作用域、文风模板与正反例 Anti-AI 规则维度、稳定/动态上下文分层思路
