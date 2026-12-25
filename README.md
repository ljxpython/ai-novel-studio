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
请按 AGENTS.md 为 books/<书名>/ 完成开书规划：
1. 补全 00-人物档案.md、01-大纲.md（含前 10 章规划）与 03-文风基准.md；
2. 登记首批伏笔到 04-伏笔账本.json、核心统一叫法/禁用别名到 06-硬数字与规则表.json；
3. 初始化 wiki/index.md 与主要角色页。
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

## 三、在终端里怎么使用 Skill？

Skill 本质上是「写给 AI 的标准操作手册」，**不需要背复杂命令**。打开本目录后，Antigravity / Claude Code / Codex 会自动读取 `AGENTS.md` / `CLAUDE.md` 和 `.agents/skills/`：

| 使用层级 | 怎么用 | 说明 |
| :--- | :--- | :--- |
| **1. 自然语言（最常用）** | • `使用 chinese-novelist 帮我开一本新书`<br>• `按 AGENTS.md 写第 3 章`<br>• `用 karpathy-llm-wiki 对 books/<书名> 做 Lint 体检`<br>• `看下前端留言` / `处理待办` | 直接打字就行，AI 会自己按对应 Skill 的流程文档推进 |
| **2. 显式引用（按工具）** | 在提示词里直接点名 `.agents/skills/chinese-novelist/SKILL.md` 或使用工具自带的 `/skill-name` | 希望强制走某套规范时使用 |
| **3. 确定性 CLI 脚本** | 见下方命令速查表 | 主要由 AI 在背后自动调用（防幻觉、防吃书、锁章节），你也可以手动跑 |

---

## 四、实战示例：如何写完一部 300 章 × 4000 字（120 万字）的长篇

> 可以实现，120 万字纯文本约 3.6 MB，本地书房轻松扛住。关键是**分卷滚动推进 + 强制结账 + 分层折叠记忆**，不要指望一次对话吐完全书。

> **存放提示**：书房扫描器目前识别作品根目录**扁平存放**的 `第(\d+)章.*\.md$`，因此 300 章请统一使用 **4 位补零扁平命名**（`第0001章-标题.md` ～ `第0300章-标题.md`），先不要手动挪进子目录。

```text
立项建书 → 6~10 卷总纲 → 滚动规划(10~15章) → 分批写作(1~3章) → 写后结账(账本+Wiki) → 每10章折叠体检 → 每卷封存
```

1. **立项建书（5 分钟）**
   ```bash
   npm run new:book -- "你的书名" --genre "玄幻仙侠" --style "ensemble-epic" --chapters 300 --words 4000
   ```
   *(也可在浏览器「新建作品」中填写 `300 章`、`4000 字`。)*
2. **顶层分卷（别一次写 300 章细纲）**
   先把全书拆成 **6 卷 × 50 章**（或 **10 卷 × 30 章**），每卷只定：卷目标、核心矛盾/反派、卷末大高潮、本卷埋/收的主线伏笔。
   ```text
   请按 AGENTS.md 将 books/你的书名/ 拆成 6 卷总纲（每卷 50 章），写入 01-大纲.md，并列出主线伏笔计划。
   ```
3. **滚动蓝图（每次只规划眼前 10～15 章）**
   避免后期改走向造成大面积返工。每章明确：必现事件、禁写项（防剧透）、出场人物、2～3 个场景拆分、章末钩子。
4. **分批写作与强制结账（每次 1～3 章）**
   - 4000 字/章推荐结构：**开场钩子（~600）→ 场景 A 冲突推进（~1300）→ 场景 B 反转/兑现（~1400）→ 余波与章末钩子（~700）**。
   - **前 3 章务必亲自盯紧**，定稿后把 600～1000 字最佳语态段落存入 `03-文风基准.md` 的「校准段落」。
   - 每章跑完 `check:wordcount`（`>= 4000` 字）+ `check:prose` + `check:foreshadow`，并强制回填摘要、`02-写作计划.json`、伏笔/角色/硬数字账本及 `wiki/`。
5. **每 10 章一次「弧折叠 + 人工锚定」**
   - 你在浏览器花 3～5 分钟扫一眼 **`审读报告`**、**`账本`** 和 **`检查`**，有问题留 **`批注`** 或 **`协作 · 留言对话`**，满意的章点 **`锁定`**。
   - 让 AI 把近 10 章摘要合并压进 `summaries/arc-001.md`（约 600–1000 字），并执行一次 `wiki/` Lint 体检。
6. **每卷收官（每 30～50 章）与导出**
   - 合并生成 `summaries/vol-01.md`（卷总摘要，1000–1500 字），回收本卷支线伏笔；
   - 给**私有稿件仓库**做一次 `git commit` 备份；
   - 需要连载发布时随时导出：
     ```bash
     npm run export:fanqie -- "books/你的书名" "./dist/book-fanqie.txt" --only-finalized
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

# 伏笔到期与沉寂检查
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

- [架构与实施方案（PLAN.md）](./docs/PLAN.md)
- [120 万字长篇分阶段防偏移运行协议（LONG_FORM_120W_PROTOCOL.md）](./docs/LONG_FORM_120W_PROTOCOL.md)
- [异步对话信箱与远端部署规划（ASYNC_DIALOGUE_AND_REMOTE.md）](./docs/ASYNC_DIALOGUE_AND_REMOTE.md)
- [Agent 协作规则（AGENTS.md）](./AGENTS.md)

---

## 八、开源致谢与设计参考

- **直接迁入的 MIT 底座**：
  - [PenglongHuang/chinese-novelist-skill](https://github.com/PenglongHuang/chinese-novelist-skill)（MIT）— 创作流水线、写作指南、校验脚本与「小说书房」工作台底座
  - [Astro-Han/karpathy-llm-wiki](https://github.com/Astro-Han/karpathy-llm-wiki)（MIT）— `Ingest / Query / Lint` 编译式记忆流程与证据校验脚本
- **仅借鉴设计思想与产品经验（净室实现，未拷贝源码）**：
  - [EthanYoQ/Pagekin](https://github.com/EthanYoQ/Pagekin)（GPL-3.0，书童）— 借鉴「设定 → 架构 → 蓝图 → 正文」清晰心智、独立伏笔追踪与沉寂提醒、按章回溯人物状态及逐字引文验收思路
  - [ExplosiveCoderflome/AI-Novel-Writing-Assistant](https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant)（AGPL-3.0，Biz Novel Studio）— 借鉴 WriteGuard 写保护守卫、全书/分卷红线作用域、文风模板与正反例 Anti-AI 规则维度、稳定/动态上下文分层思路
