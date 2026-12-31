# AI Novel Studio

**用 Antigravity、Claude Code、Codex 等 AI 编程工具写长篇小说的本地工作台。**

不需要申请外部大模型 API Key，不需要全局安装任何 Skill，也不需要折腾数据库。打开项目目录，浏览器看稿、查图谱、做质检、留批注；终端 AI 负责规划、写作、结账与防漂移体检。所有作品都是纯文本（Markdown / JSON），随时可读可备份。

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

启动后打开浏览器访问 `http://127.0.0.1:5112/`，即可进入「小说书房」工作台。

---

## 二、功能模块全览（实机截图）

以下截图均来自本地书房工作台真实运行画面（示例作品：《黑潮审计局》《演示样书-雨夜热搜》）。

### 1. 书房首页与全局入口

![书房首页](./docs/guide/images/modules/01-home.png)

- **左侧书房导航**：展示工作区路径、**`+ 新建作品`**、**`创作方法论`**、全部作品进度卡片，以及底部的连接状态、全局设置（`工作区偏好` / `全局排版`）与深浅色主题切换。
- **主区「全部作品」**：顶部汇总作品总数、总章数与总字数；`最近更新` 卡片可一键 `打开小说正文` 或 `查看进度`。

#### 内置「创作方法论」知识库弹窗

![创作方法论弹窗](./docs/guide/images/modules/16-methodology.png)

点击侧边栏 **`创作方法论`**，随时查阅跨题材通用方法论（`通用创作知识库`、`小说吸引力与追读工程`、`非无脑爽文与不对等博弈`、`时代质感、小人物群像与情绪解压`），不用来回翻文件夹。

---

### 2. 新建作品向导

![新建作品向导](./docs/guide/images/modules/02-new-book.png)

点击 **`+ 新建作品`** 即可通过可视化表单创建标准纯文本骨架：
- **题材与定位**：16 项预选题材（支持自由输入过滤）、目标读者（男频 / 女频 / 全龄）、叙事视角（第三人称有限 / 第一人称 / 多视角 / 上帝视角）。
- **文风流派**：内置 8 套流派卡片（番茄快节奏爽文、悬疑压迫流、都市冷峻现实流、轻快吐槽流、长线群像史诗流、情绪拉扯甜虐流、治愈种田经营流、黑色幽默反套路流），并支持 `+ 自定义文风`。
- **篇幅与更多设定**：目标章数、每章字数、发布平台、伏笔沉寂提醒章数、细分标签、主角与金手指、全局禁区，以及可选的「同时生成 2 章演示内容」。

---

### 3. 作品「扉页」

进入任意作品后，顶部主导航统一为 6 个核心模块：**`扉页` | `章节进度` | `小说正文` | `审读报告` | `资料库` | `协作`**。

![作品扉页](./docs/guide/images/modules/03-titlepage.png)

- 集中展示作品封面、连载状态、题材/视角/流派标签，以及快捷入口（`继续阅读`、`查看目录`、`资料库`、`运行体检`）。
- 4 张核心指标卡实时汇总：**篇幅与定稿率**、**总字数**、**伏笔闭环率**、**当前状态**。
- 下方附阅读进度条（已读章数、剩余阅读时长估算）、作品简介与北极星核心契约摘要。

---

### 4. 「章节进度」与四阶段看板

![章节进度看板](./docs/guide/images/modules/04-progress.png)

- **创作阶段看板**：直观追踪 `01 设定`、`02 架构`、`03 蓝图`、`04 正文` 四个阶段的完成度。
- **筛选与分页**：支持按 `全部 / 规划中 / 写作中 / 校验中 / 需修复 / 已完成` 筛选及正/倒序排序，每章清晰标注状态（如 `已定稿`）与字数。

---

### 5. 「小说正文」阅读器与「校样检查」侧栏

![小说正文阅读器](./docs/guide/images/modules/05-reader.png)

- **沉浸阅读**：默认适配短段 / 严格一句一段与对话独立成行；顶栏按每 10 章分段展示定稿色块，右侧可随时展开 `章节目录` 跳转。
- **顶栏 5 大工具**：
  - **`竖屏`**：桌面端切换 390px 手机竖屏校样预览（超长段落自动高亮预警）；
  - **`锁定`**：标记 `locked: true` 保护手改稿件，拦截任何 AI 或批量脚本覆盖；
  - **`检查`**：展开右侧「校样检查」侧栏（含 **`质检` / `合同` / `改动` / `批注`** 4 个页签）；
  - **`导出`**：一键下载智能短段落断行后的番茄发布版 `.txt`（不拆碎引号内对话）；
  - **`排版`**：随时切换字体（楷体 / 宋体 / 黑体）、字号与行距。

#### 校样检查 ·「质检」与「合同」

![校样检查质检面板](./docs/guide/images/modules/06-inspector-qa.png)

- **`质检`**：汇总当章字数、须改 / 建议 / 提示数量，自动排查 AI 套话、破折号/省略号、否定翻转句、禁用别名冲突与超长段落，点击条目可滚动定位原文。

![校样检查合同面板](./docs/guide/images/modules/07-inspector-contract.png)

- **`合同`**：对照 `02-写作计划.json` 直接核验当章细纲契约——`时间与承接`（`sceneTime` / `openingBridge` / 计划出场）、`必现要点（mustInclude）`、`严禁写入（mustAvoid）` 与 `章末钩子目标`。
- **`改动`**：经 `write_guard.mjs` 改写后自动展示上一版快照的行级/字级 Diff 对照。
- **`批注`**：按类型（`修稿` / `逻辑` / `伏笔` / `备注`）记录审阅意见并落盘到 `reviews/chXXXX.json`。

---

### 6. 「审读报告」机械体检与节奏图

![审读报告](./docs/guide/images/modules/08-report.png)

- 顶部汇总全书正文完成度、总字数（平均 / 中位数）、对话占比与待关注发现数。
- **12 项点阵检查一览**：`编号`、`同步`、`字数`、`引号`、`指纹`、`摘要`、`节奏`、`人物`、`声部`、`对话`、`钩子`、`母题`。
- **节奏与对话可视化**：按章绘制字数柱点与门槛红线，叠加对话占比色条，一眼识别注水或掉速章节。
- **高频重复短语**：自动抽取全书高频片段，辅助识别刻意母题或机械复读。

---

### 7. 「资料库」（人物 / 剧情 / 关系图谱 / 规范 / 百科）

新版将原有的设定、账本与设定集统一收束进 **`资料库`**，按内容维度划分为 5 个一级子模块：

#### 7.1 人物（角色档案 / 状态时间线 / 档案原文）

![资料库人物角色档案](./docs/guide/images/modules/09-characters.png)

- **`角色档案`**：立绘卡片墙展示全部角色（含出场章数、核心标识与简介）。
- **`状态时间线`**：读取 `05-角色状态时间线.json`，支持 `视角截止（只看 < 第 N 章）` 防剧透回溯，查看角色在任意节点的位置、状态、资产道具与已知/未知事实。
- **`档案原文`**：完整渲染 `00-人物档案.md`。

#### 7.2 剧情（伏笔阶梯 / 分层摘要 / 大纲正文）

![资料库剧情伏笔阶梯](./docs/guide/images/modules/10-foreshadow.png)

- **`伏笔阶梯`**：实时统计 `进行中 / 逾期 / 沉寂 / 潜伏中 / 已收`，支持新增伏笔、多台阶 `revealPlan`（暗埋 / 起疑 / 半露 / 引爆等）进度打勾、标已回收/重开/删除。
- **`分层摘要`**：集中浏览 `summaries/`（卷总摘要 `vol-XX`、弧折叠摘要 `arc-XXX`、卷前筹备包 `vol-XX-prep`）与 `99-章节摘要.md`。
- **`大纲正文`**：渲染 `01-大纲.md` 完整大纲与核心契约。

#### 7.3 关系图谱（支持时序防剧透与 PNG 导出）

![资料库关系图谱](./docs/guide/images/modules/11-graph.png)

- 联动 `07-人物关系账本.json` 与 `08-事件与案件账本.json`，支持按 **`人物` / `势力` / `事件/案件` / `伏笔` / `遗物` / `地点` / `双链`** 过滤节点与连线，并可搜索节点。
- 提供 4 种图谱布局：**`力导向`**、**`因果分层`**、**`群像环`**、**`环形`**，以及缩放、适应、全屏、边字、图例与 **`导出 PNG`**。
- 底部 **`截至第 N 章` 时间轴滑块** 与 **`暗线剧透` 开关**，严格防剧透回看关系演变。

#### 7.4 规范（称谓与硬事实 / 文风基准）

![资料库规范称谓与硬事实](./docs/guide/images/modules/12-rules.png)

- **`称谓与硬事实`**：读取 `06-硬数字与规则表.json`，汇总规范词条、禁用别名、硬事实与已退场角色，支持页面内新增/删除称谓一致性规则。
- **`文风基准`**：渲染 `03-文风基准.md`，包括排版字数规格、调性配比、禁词红线与三态语态校准段落。

#### 7.5 百科（编译式 Wiki 设定集）

![资料库百科设定集](./docs/guide/images/modules/13-wiki.png)

- 汇总 `wiki/` 下所有设定页（按 `角色` / `势力` / `总览与日志` / `道具` / `规则` 分组展示）。
- 顶部提供 **`运行体检`**（检查断链、孤页与规则冲突）和 **`查看变更日志（wiki/log.md）`** 入口。

---

### 8. 「协作」（异步留言对话与任务清单）

#### 8.1 留言对话（`dialogues.json`）

![协作留言对话](./docs/guide/images/modules/14-collab-dialogues.png)

- 像发备忘一样按话题记录你对某章、某句原文的疑问与想法；顶部角标实时提示未读数。
- 支持引用正文原句、来回记录作者与 Agent 的回复、一键 **`转为任务`**（转入任务清单）、**`标为已完结`** 与 **`复制读留言指令`**。

#### 8.2 任务清单（`inbox.json`）

![协作任务清单](./docs/guide/images/modules/15-collab-tasks.png)

- 集中登记写新章节、按批注修稿、规划、体检等任务；点右上角 **`复制执行指令`** 粘贴到 AI 工具即可批量处理。
- 底部支持快速勾选完成或删除任务，全过程通过 `write_guard.mjs` 保护已锁定章节。

---

## 三、从零写完一本书：完整 6 步工作流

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
  打开 `http://127.0.0.1:5112/`，点击左侧边栏 **`+ 新建作品`**，填完选项自动在 `books/<书名>/` 生成同一套纯文本骨架（含人物、大纲、写作计划、文风基准、伏笔/角色/硬规则账本、摘要、`wiki/`、`inbox.json`、`dialogues.json`）。

> **小技巧**：初次体验可加 `--sample`（或在浏览器勾选「同时生成 2 章演示内容」），直接体验所有检查与协作功能。

### 第 2 步：让 AI 完成开书规划

```text
请按 AGENTS.md 与 docs/knowledge/ 为 books/<书名>/ 完成开书规划：
1. 补全 00-人物档案.md（含能力互补与盲区）、01-大纲.md（含完整 coreContract、前 10 章规划与跨卷支线回钩矩阵）与 03-文风基准.md；
2. 登记首批伏笔（配 revealPlan 台阶）到 04-伏笔账本.json、核心统一叫法/禁用别名/硬事实到 06-硬数字与规则表.json；
3. 初始化 wiki/index.md 与主要角色页（仅写已确立事实，不剧透）。
```

规划完成后，刷新浏览器即可在 **`扉页`**、**`章节进度`** 和 **`资料库`** 中直观查看与维护。

### 第 3 步：逐章或批量写正文

```text
请按 AGENTS.md 为 books/<书名>/ 写第 1 章（或第 1 到第 3 章）：
- 动笔前先运行 context:pack 组装当章上下文（含 coreContract、activeVolumePrep 与语态锚点）；
- 写完立刻跑字数检查、去 AI 味质检与跨章接缝审查；
- 定稿达标后再回填 99-章节摘要.md、更新 02-写作计划.json、04/05/06（以及有实质变化的 07/08 图谱账本）与 wiki/。
```

### 第 4 步：在浏览器看稿、审阅与锁定

进入作品的 **`小说正文`** 阅读器，使用顶栏 **`竖屏` / `锁定` / `检查`（`质检`、`合同`、`改动`、`批注`）/ `导出` / `排版`** 完成人工把关；全书节奏和重复短语切到 **`审读报告`** 一眼总览。

### 第 5 步：用「协作」异步和 AI 讨论与修稿

在顶部导航进入 **`协作`**：
- **`留言对话`**：按话题记录某章某句的疑问，回到 AI 工具说一句：
  ```text
  看下 books/<书名>/ 的前端留言，跟我分析一下，再把回复写回 dialogues.json。
  ```
- **`任务清单`**：把确认要改的事项一键 **`转为任务`** 或直接新建，点 **`复制执行指令`** 粘贴给 AI 批量执行。

### 第 6 步：防漂移定期体检（每 10～20 章做一次）

```text
请对 books/<书名>/ 做一次连载体检：
1. 检查 04-伏笔账本.json 是否有逾期或沉寂伏笔；
2. 运行 lint:wiki 与 check:graph，排查断链、孤立页、设定矛盾以及 07/08 图谱引用问题；
3. 将近 10 章摘要折叠汇总到 summaries/arc-XXX.md；
4. 检查 06-硬数字与规则表.json 的禁用别名与数值一致性。
```

---

## 四、核心 Skill 与防漂移门禁

项目内置 3 个项目级 Skill（位于 `.agents/skills/`，打开目录后 AI 自动读取，无需全局安装）：

| Skill | 核心职责 | 对话里怎么触发 | 什么时候用 |
| :--- | :--- | :--- | :--- |
| **`chinese-novelist`** | 开书立项、三层设定问答、人物/大纲/蓝图规划、逐章创作清单、文风校准与写后扩充 | `使用 chinese-novelist 帮我开一本新书` / `按大纲和文风基准写第 3 章` | 立项、规划、写正文、修稿时 |
| **`karpathy-llm-wiki`** | 编译式设定记忆库（`raw/` → `wiki/`），负责 `Query`、`Ingest`、`Lint` | `查一下 wiki 里某角色的已知事实` / `把第 3 章定稿 Ingest 进 wiki` | 查旧设定防剧透、**定稿后**沉淀正史、定期体检时 |
| **`novel-ci-runner`** | 长篇 TDD/CI 闭环、`revealPlan` 伏笔暴露阶梯、三态语态锚、接缝 4 问审查、10 章弧折叠与卷末验收 | `用 novel-ci-runner 推进下一章/下一弧` / `做第 1 弧折叠体检` | 推进 30～1000 章长篇连载时 |

配合一套确定性脚本门禁，不靠“提示词祈祷”：

| 维护目标 | 对应门禁脚本 | 触发时机 |
| :--- | :--- | :--- |
| 开篇不跑偏、对齐卷前筹备与核心契约 | `context:pack`（挂载 `coreContract`、`activeVolumePrep`、分层摘要与语态锚） | 每章动笔前（必跑） |
| 字数达标、内容完整 | `check:wordcount` + `check:project` | 每章初稿写完后 |
| 可读性、去 AI 味、手机短段排版 | `check:prose`（禁用词、破折号、否定翻转、禁用别名、已退场角色、超长段落） | 每章初稿写完后 / 改稿后 |
| 伏笔不丢、准时暴露 | `check:foreshadow`（逾期 / 当章到期 / 沉寂 + `revealPlan` 台阶） | 动笔前 / 写后 / 每 10 章 |
| 跨章时辰、道具与情绪无缝 | `check:seam`（必答 4 问接缝卡片） | 第 2 章起每章结账前 |
| 定稿账本与 `wiki/log.md` 原子一致 | `check:settlement`（核验正文、字数、`content_hash`、摘要与图谱引用） | 每章定稿结账后 |
| 防止废案污染与跨卷吃书 | `lint:wiki` + `check:graph` + `check:evidence` | 每 10 章弧折叠 / 每卷收官 |
| 防止人类手改被 AI 覆盖 | `guard`（锁状态 + hash 冲突拦截 + 自动快照 Diff） | 每次改写正文前 |
| 手机阅读发布排版 | `export:fanqie`（保护引号内对话的智能断段） | 发布连载 / 卷末导出时 |

---

## 五、实战示例：如何写完一部 300 章长篇

> 已完成真实长篇全本验证（《修真界第一售后，差评就渡劫》**6 卷 300 章 / 641,369 净字**，300/300 定稿、300/300 `check:prose` `0/0/0/0`、299/299 接缝 0 警告、10/10 伏笔闭环、`wiki` 40 页 637 链接 0 错）。推荐每章 **2000–3000 净字**（舒适区 **`2150–2450`**，也支持 `4000` 字长章）。

> **存放提示**：书房扫描器识别作品根目录**扁平存放**的 `第(\d+)章.*\.md$`，长篇请统一使用 **4 位补零扁平命名**（`第0001章-标题.md` ～ `第0300章-标题.md`）。

```text
立项建书 → 6~10 卷总纲 → 卷前筹备包(vol-XX-prep.md) → 滚动规划(10~15章) → 分批写作(1~3章) → 定稿结账(账本+Wiki) → 每10~14章弧折叠 → 每卷验收封存
```

1. **立项建书**：`npm run new:book -- "你的书名" --genre "玄幻仙侠" --style "ensemble-epic" --chapters 300 --words 2000`
2. **顶层分卷与卷前筹备**：先拆成 6 卷 × 50 章，动笔前把共识落盘成 `summaries/vol-XX-prep.md`（同步 `00`/`04`/`06` 账本）。
3. **滚动蓝图**：每次只细化眼前 10～15 章，标明 `sceneTime`、`openingBridge`、必现事件、禁写项与章末钩子。
4. **单章 6 步闭环推进**：前 3 章亲自盯紧并抽出 **三态语态锚点** 存入 `03-文风基准.md`；每章跑通 `check:wordcount`、`check:prose`、`check:foreshadow`、`check:seam`，定稿后再更新账本与 `wiki/log.md`（**严格一章一行 `第N章`**）。
5. **弧折叠体检（每 10～14 章）**：在浏览器看一眼 `审读报告` 和 `资料库 → 关系图谱`，让 AI 生成 `summaries/arc-XXX.md` 并执行 `lint:wiki`、`check:graph`、`check:settlement --all-finalized`。
6. **卷末验收与导出**：生成 `summaries/vol-01.md`（含北极星三问核查），人工拍板后导出并开启下一卷：
   ```bash
   npm run export:fanqie -- "books/你的书名" "./dist/vol-01.txt" --only-finalized
   ```

---

## 六、常用本地命令速查

```bash
# 启动书房（默认 http://127.0.0.1:5112）
npm run workbench:detach

# 命令行直接新建作品骨架（加 --sample 生成 2 章演示内容）
npm run new:book -- "书名" --genre "都市脑洞" --style "fanqie-fast-payoff" --chapters 100 --words 2000

# 单章字数 / 项目结构 / 去 AI 味质检
npm run check:wordcount -- "books/<书名>/第0001章-标题.md" 2000
npm run check:project -- "books/<书名>"
npm run check:prose -- "books/<书名>/第0001章-标题.md" --hard-rules "books/<书名>/06-硬数字与规则表.json" --chapter 1

# 跨章接缝审查卡片与全书接缝检查
npm run check:seam -- "books/<书名>" 2 --paragraphs 3
npm run check:seam -- "books/<书名>" --all --json

# 伏笔阶梯 / 定稿结账门禁
npm run check:foreshadow -- "books/<书名>/04-伏笔账本.json" --chapter 10
npm run check:settlement -- "books/<书名>" 1
npm run check:settlement -- "books/<书名>" --all-finalized

# Wiki Lint / 图谱关系与事件账本校验 / 证据校验
npm run lint:wiki -- "books/<书名>"
npm run check:graph -- "books/<书名>"
npm run check:evidence

# 写保护检查 / 锁定 / 解锁
npm run guard -- check "books/<书名>" 1
npm run guard -- lock "books/<书名>" 1
npm run guard -- unlock "books/<书名>" 1

# 生成当章防剧透上下文包（只读）
npm run context:pack -- "books/<书名>" 5

# 导出已定稿章节为番茄发布版 .txt
npm run export:fanqie -- "books/<书名>" "./dist/fanqie.txt" --only-finalized

# 运行全部测试
npm run test:studio
npm run test:writing
npm run test:visual
npm run test:wiki
```

---

## 七、手机端观看与远端部署建议

- **手机端已完整适配**：底部导航支持 `扉页 | 进度 | 正文 | 报告 | 资料库 | 协作`；阅读栏自动精简；`检查` 使用底部弹出面板；`留言对话` 支持微信式「列表 ⇄ 详情」切换。
- **添加到主屏幕（PWA）**：手机浏览器打开后选择「添加到主屏幕」，即可全屏像原生 App 一样阅读与留言。
- **远端服务器安全访问**（详见 [docs/ASYNC_DIALOGUE_AND_REMOTE.md](./docs/ASYNC_DIALOGUE_AND_REMOTE.md)）：
  - 推荐保持服务端只监听 `127.0.0.1:5112`，通过 **Tailscale / WireGuard** 或 **SSH 端口转发**（`ssh -L 5112:127.0.0.1:5112 user@server`）访问，无需暴露公网端口。
  - 本仓库 `.gitignore` 默认忽略 `books/*` 与 `assets/styles/custom.json`，个人稿件建议单独用**私有仓库**备份。

---

## 八、更多文档

- **[跨题材通用创作知识库（docs/knowledge/）](./docs/knowledge/README.md)** — 立项与筹备必读：
  - [小说吸引力与追读工程方法论（ENGAGING_STORY_METHODS.md）](./docs/knowledge/ENGAGING_STORY_METHODS.md)
  - [非无脑爽文与不对等博弈设计方法论（SMART_SATISFACTION_AND_ANTAGONIST_DESIGN.md）](./docs/knowledge/SMART_SATISFACTION_AND_ANTAGONIST_DESIGN.md)
  - [认知反转与终局架构方法论（TWIST_AND_ENDGAME_ARCHITECTURE.md）](./docs/knowledge/TWIST_AND_ENDGAME_ARCHITECTURE.md)
  - [时代质感、小人物群像与情绪解压方法论（CHARACTER_WARMTH_AND_PACING.md）](./docs/knowledge/CHARACTER_WARMTH_AND_PACING.md)
- **[通用长篇小说共创方法论（UNIVERSAL_NOVEL_PLAYBOOK.md）](./docs/UNIVERSAL_NOVEL_PLAYBOOK.md)** — 提炼自 300 章完本实战，跨题材通用 7 阶段流程与防漂移母版
- **[提示词模板与长篇实战避坑手册（PROMPTS_AND_PLAYBOOK.md）](./docs/PROMPTS_AND_PLAYBOOK.md)** — 7 套即拷即用 Prompt 模板、6 类人工盲区避坑清单与卷末审计命令包
- [像写代码一样写长篇：迭代式小说工程方法论（ITERATIVE_NOVEL_ENGINEERING.md）](./docs/ITERATIVE_NOVEL_ENGINEERING.md)
- [120 万字长篇分阶段防偏移运行协议（LONG_FORM_120W_PROTOCOL.md）](./docs/LONG_FORM_120W_PROTOCOL.md)
- [架构与实施方案（PLAN.md）](./docs/PLAN.md)
- [异步对话信箱与远端部署规划（ASYNC_DIALOGUE_AND_REMOTE.md）](./docs/ASYNC_DIALOGUE_AND_REMOTE.md)
- [移动端沉浸阅读器与作品页优化方案（MOBILE_READER_OPTIMIZATION_PLAN.md）](./docs/MOBILE_READER_OPTIMIZATION_PLAN.md)
- [Agent 协作规则（AGENTS.md）](./AGENTS.md)

---

## 九、开源致谢与设计参考

- **直接迁入的 MIT 底座**：
  - [PenglongHuang/chinese-novelist-skill](https://github.com/PenglongHuang/chinese-novelist-skill)（MIT）— 创作流水线、写作指南、校验脚本与「小说书房」工作台底座
  - [Astro-Han/karpathy-llm-wiki](https://github.com/Astro-Han/karpathy-llm-wiki)（MIT）— `Ingest / Query / Lint` 编译式记忆流程与证据校验脚本
- **仅借鉴设计思想与产品经验（净室实现，未拷贝源码）**：
  - [EthanYoQ/Pagekin](https://github.com/EthanYoQ/Pagekin)（GPL-3.0，书童）— 借鉴「设定 → 架构 → 蓝图 → 正文」清晰心智、独立伏笔追踪与沉寂提醒、按章回溯人物状态及逐字引文验收思路
  - [ExplosiveCoderflome/AI-Novel-Writing-Assistant](https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant)（AGPL-3.0，Biz Novel Studio）— 借鉴 WriteGuard 写保护守卫、全书/分卷红线作用域、文风模板与正反例 Anti-AI 规则维度、稳定/动态上下文分层思路
