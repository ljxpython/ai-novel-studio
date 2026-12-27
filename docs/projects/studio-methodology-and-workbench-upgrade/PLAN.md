# 详细规划与实施方案 · 方法论接入与书房全透视升级

> 对应总览：[README.md](./README.md)
> 核查基线：2026-12-27 实测代码行号与扫描结果。

---

## 一、现状审计证据（为什么要做这些改造）

### 1. 文档与 Skills 断链（实测引用率为 0）
| 文件 | 是否引用 `docs/knowledge/` | 是否引用 `ENGAGING_STORY_METHODS` | 是否引用 `TWIST_AND_ENDGAME_ARCHITECTURE` |
| :--- | :---: | :---: | :---: |
| `AGENTS.md` | `false` | `false` | `false` |
| `.agents/skills/novel-ci-runner/SKILL.md` | `false` | `false` | `false` |
| `.agents/skills/chinese-novelist/SKILL.md` | `false` | `false` | `false` |
| `README.md` | `false` | `false` | `false` |

### 2. 后端脚本实测缺陷
1. **`scripts/writing/studio_project.mjs:142`**：仍残留 `const coreContract = String(options.coreContract ?? '').trim().slice(0, 300);`（仅 `context_pack.mjs` 移除了截断），且生成模板仍写 `（≤ 300 字）`。
2. **`scripts/writing/studio_project.mjs:251-299`**：新建作品骨架缺少：
   - `04-伏笔账本.json` 的 `revealPlan` 台阶示范；
   - `06-硬数字与规则表.json` 的 `hardFacts` 对象示范；
   - `02-写作计划.json` 的 `sceneTime`、`openingBridge`、`mustInclude`、`mustAvoid`、`hook` 字段示范。
3. **`scripts/writing/context_pack.mjs:98-120`**：`sliceCharacterTimelineBefore` 仅消费扁平记录 `{ chapter, character, ... }`；当人或 AI 误写成按章嵌套 `{ chapter, characters: { ... } }` 时，函数**静默跳过并返回 `{}`**，无任何告警。
4. **`scripts/writing/check_foreshadow.mjs:64-78`**：凡 `currentChapter - lastTouched >= dormantLimit` 一律标记 `dormant`。对于带远期 `revealPlan`（如埋在第 1 章、下一台阶在第 190 章）的跨卷长伏笔，会从第 13 章起持续刷屏产生误报噪音。

### 3. 前端书房实测盲区（扫描 `web/studio.js` 关键能力）
| 后台已有资产 / 字段 | `studio.js` 是否已呈现 | 缺口影响 |
| :--- | :---: | :--- |
| `coreContract` | 是 | 概览扉页已读（需确认不截断） |
| `revealPlan`（伏笔暴露台阶） | **否** | 作者看不到每条伏笔哪章暗埋/半露/引爆 |
| `05-角色状态时间线.json` | **否** | 无 API、无页面，查余额/位置/已知边界只能翻 JSON |
| `hardFacts` / `exitedCharacters` | **否** | `账本 → 规则` 只显示 `canonicalTerms` |
| `summaries/`（`vol-*` / `arc-*` / `*-prep`） | **否** | `资料 → 摘要` 只展示 `99-章节摘要.md` |
| `sceneTime` / `openingBridge` / `mustInclude` / `mustAvoid` / `hook` | **否** | 阅读器与进度页看不到当章写作合同 |
| `check:settlement` / `lint:wiki` / `check:seam` | **否** | 无可视化健康度看板与 `wiki/log.md` 变更流 |
| `docs/knowledge/` 通用方法论 | **否** | 新用户打开书房看不到方法论速查入口 |

---

## 二、Batch 1 方案：方法论接入与后端脚本修坑

### 1.1 打通方法论与 Skills（不改上游 MIT 底座）
- **`AGENTS.md`**：
  - 在 `## 1. 架构与底座` 登记 `docs/knowledge/`（`ENGAGING_STORY_METHODS.md`、`TWIST_AND_ENDGAME_ARCHITECTURE.md`）；
  - 明确触发规则：立项开新书、升级大纲、卷末验收时，AI 必读这两篇方法论。
- **`.agents/skills/novel-ci-runner/SKILL.md`**：
  - 新增 **「零、阶段 0 立项架构闸门（写第 1 章前必过）」**：
    1. 锁定全书总主旨与 `coreContract`（不再硬卡 300 字，保持精炼完整）；
    2. 核查 **L1–L4 四层反转** 与 **「四枚深水炸弹」** 槽位；
    3. 核查主角与核心搭档的 **能力互补与刻意盲区**；
    4. 核查核心规则一致性与 **终局「堤坝悖论」**（禁止嘴炮作废挡灾旧秩序）；
    5. 核查卷长策略：推荐 **弹性大卷（如 85～120 章）+ 每约 50 章工程半卷停机验收**，跨卷已结小案留异常残片并登记回钩矩阵；
  - 单章自检引用 `docs/knowledge/ENGAGING_STORY_METHODS.md` 的 6 大引擎与 10 项自检清单。
- **`README.md`**：
  - 在「更多文档」与「第 2 步：让 AI 帮你完成规划」加入 `docs/knowledge/` 直达链接与一句话引导。

### 1.2 移除新书生成器 `coreContract` 截断并补全模板字段
- **修改文件**：`scripts/writing/studio_project.mjs`
- **具体变更**：
  1. Line 142：`const coreContract = String(options.coreContract ?? '').trim();`（去掉 `.slice(0, 300)`）；
  2. Line 195：`01-大纲.md` 占位文案从 `≤ 300 字` 改为 `永不压缩，保持精炼完整`；
  3. Line 251-299（`--sample` 模式及空书模板说明）：
     - `04-伏笔账本.json`：`fs_01` 附带标准 `revealPlan` 数组（`chapter` / `stage` / `hint` / `done`）；
     - `06-硬数字与规则表.json`：默认预置 `"hardFacts": {}`（`--sample` 填入示例键值）；
     - `02-写作计划.json`：`--sample` 章节补充 `sceneTime`、`openingBridge`、`mustInclude`、`mustAvoid`、`hook` 示例。

### 1.3 `05-角色状态时间线.json` Schema 校验与防静默吞数据
- **修改文件**：`scripts/writing/context_pack.mjs`（及必要时 `scripts/writing/check_settlement.mjs`）
- **具体变更**：
  1. 在 `context_pack.mjs` 导出 `validateCharacterTimeline(timeline)`：
     - 校验 `events` 中每条记录是否包含合法 `chapter`（数字）与 `character`（非空字符串）；
     - 明确识别嵌套错误格式（如存在 `ev.characters && typeof ev.characters === 'object'`），输出清晰 `schemaWarnings` 数组到 `buildContextPack` 返回值（`timelineWarnings` 字段）；
     - 同步兼容：暂不做破坏性自动重写，只**显式告警**（防止错误静默吞掉硬事实），CLI 可直接看到警告。
  2. 同步在 `check_settlement.mjs` 的 `checks` 里增加 `timelineValid` 提醒（仅 `warn` 不强阻断老书存量数据，除非启用 `--strict-timeline`）。

### 1.4 跨卷伏笔 `dormant` 沉寂降噪
- **修改文件**：`scripts/writing/check_foreshadow.mjs`
- **具体规则（保持向后兼容）**：
  - 现有无 `revealPlan` 的伏笔：维持原逻辑（`currentChapter - lastTouched >= dormantLimit` 报 `dormant`）。
  - 配有未完成 `revealPlan` 台阶的跨卷长伏笔：
    - 找到下一个 `done !== true` 且 `chapter >= currentChapter` 的未来台阶 `nextBeat`；
    - 如果存在 `nextBeat` 且 `nextBeat.chapter > currentChapter + 2`（尚未进入提示窗口），**不报 `dormant` 噪音**（它正在按计划潜伏，未偏离）；
    - 如果已有 `step.chapter < currentChapter` 且 `done !== true`（错过了台阶），保持输出 `[reveal:missed]` 提醒并计入 `stats.revealDue`。
  - 新增统计字段 `stats.scheduledLongRange`（按计划潜伏中的跨卷长伏笔数），方便前端展示。

### 1.5 Batch 1 测试验收
- `scripts/tests/step2.test.mjs` 新增断言：
  - `createBookProject` 支持超 300 字 `coreContract` 不被截断，且 `--sample` 生成 `revealPlan` / `hardFacts` / `sceneTime`；
  - `validateCharacterTimeline` 准确捕获嵌套 `characters: {}` 误写；
  - `checkForeshadowLedger` 对含远期 `revealPlan` 台阶的伏笔不再误报 `dormant`，同时正确触发 `upcoming / now / missed`。
- 全量命令通过：`npm run test:studio`、`npm run test:writing`、`npm run test:visual`、`npm run test:wiki`。

---

## 三、Batch 2 方案：前端小说书房信息全透视

> **原则**：只复用后端现有纯函数（`checkForeshadowLedger`、`lintBookWiki`、`checkAllFinalizedSettlements`、`buildAllWrittenSeamCards`、`sliceCharacterTimelineBefore`），**绝不重写第二套校验逻辑**。所有新增视图均为**只读透视**，严格经过 `assertInside` 路径安全校验。

### 2.1 新增 / 增强后端 API（`studio-addon.mjs`）

| 方法与路由 | 功能与返回结构 | 复用底层 |
| :--- | :--- | :--- |
| `GET /api/studio/projects/:id/timeline?chapter=<N>&character=<name>` | 返回指定章号之前的角色状态快照（`< N` 防剧透围栏）、可用章号列表、角色清单、`events` 原始事件倒序列表及 `warnings` | `sliceCharacterTimelineBefore` + `validateCharacterTimeline` |
| `GET /api/studio/projects/:id/summaries` | 返回 `summaries/` 目录下分类列表：`volumes`（`vol-*.md`）、`arcs`（`arc-*.md`）、`preps`（`*-prep.md`）、`others`；传 `?path=summaries/xxx.md` 读取全文 | `assertInside` + Markdown 文件读取 |
| `GET /api/studio/projects/:id/health` | 返回当前作品一站式健康体检快照：`settlement`（`checkAllFinalizedSettlements`）、`wikiLint`（`lintBookWiki`）、`seamSummary`（仅统计已写相邻章节 warning 数） | `check_settlement.mjs` + `lint_wiki.mjs` + `check_seam.mjs` |
| `GET /api/studio/projects/:id/chapter-contract?chapter=<N>` | 从 `02-写作计划.json` 提取该章写作合同：`title`、`sceneTime`、`openingBridge`、`mustInclude`、`mustAvoid`、`hook`、`characters`、`status`、`locked` | 直接读取 `02-写作计划.json` |
| `GET /api/studio/projects/:id/knowledge`（可选轻量） | 只读返回 `docs/knowledge/` 下的标题清单与单篇 Markdown 内容（白名单校验，禁止越界），方便新用户直接在书房里查阅方法论 | 仓库根目录白名单路径 |
| *(增强现有)* `GET /api/studio/projects/:id/foreshadow` | 返回值保持兼容，自动透传 `scheduledLongRange`、`upcomingReveals` 及每条 item 的 `revealPlan` 数组 | `checkForeshadowLedger` |
| *(增强现有)* `GET /api/studio/projects/:id/hard-rules` | 现有已直接返回整份 `06-硬数字与规则表.json`（含 `hardFacts` 与 `exitedCharacters`），无需改 API，仅升级前端渲染 | 现有接口 |

### 2.2 前端 UI 升级方案（`web/studio.js` + `web/studio.css`）

#### A. `账本 → 伏笔`：渲染 `revealPlan` 渐进暴露时间轴
- 顶部指标卡补充 `潜伏中`（`scheduledLongRange`）或 `待推台阶`（`revealDue`）；
- 每张伏笔卡片在进度条下方增加可折叠/默认轻量显示的 **「暴露台阶」列表**：
  - `done: true` 显示 `✓ 第 X 章 · 阶段`（灰绿完成态）；
  - 与 `upcomingReveals` 命中的未完成台阶高亮对应标签：`missed`（红）、`now`（琥珀）、`upcoming`（蓝）；
  - 远期未到期台阶以淡色呈现：`第 760 章 · 引爆：……`。

#### B. `账本 → 时间线`（新增第 4 个子 Tab）
- 子 Tab 升级为：`伏笔 | 时间线 | 规则 | 设定集`；
- 顶部工具栏：**章号查看器**（数字输入/快捷跳到“最新章”或“第 N 章之前”防剧透视角）+ **角色筛选下拉**；
- 主体双视图（桌面端卡片网格，手机端单列堆叠）：
  - **状态快照卡**：展示该角色在 `< N` 章时的 `asOfChapter`、`location`、`status`、`inventory_or_money`、`known_facts`、`unknown_or_misbelief`；
  - 若 `warnings.length > 0`，顶部显示醒目黄色提示条指出时间线格式问题；
- 底部可展开「历史变更流」（倒序查看每次写入的章号与变化）。

#### C. `账本 → 规则`：补全 `hardFacts` 与 `exitedCharacters`
- 在现有「称谓一致性规则（禁用别名）」下方新增两块只读卡片区：
  1. **硬数字与世界规则（`hardFacts`）**：键值表格清晰渲染（数组与字符串均格式化展示）；
  2. **已退场角色（`exitedCharacters`）**：展示姓名、退场章号与原因（防复活误写）。

#### D. `账本 → 设定集`：加入 `Wiki 健康体检` 与 `变更日志` 快捷区
- 顶部增加轻量状态条：显示 `总页数 / 断链 / 孤立页 / 别名冲突 / 已退场冲突`（点 **`重新体检`** 调 `/health`），若有问题直接逐条列出文件路径与原因；
- 快捷按钮打开 `wiki/log.md` 变更日志流。

#### E. `资料 → 摘要`：补齐 `summaries/` 分层摘要视图
- 保留原有 `99-章节摘要.md` 展示，在顶部或上方增加分层卡片入口：
  - `卷总摘要（vol-*）`
  - `单元弧摘要（arc-*）`
  - `卷前筹备包（*-prep）`
- 点击任一卡片在当前页展开 Markdown 渲染正文，支持一键返回。

#### F. 阅读器右侧 `检查` 抽屉：新增 `合同` Tab（或折叠卡）
- 阅读任一章节时，点开 `检查` 抽屉可直接切换到 **`合同`**（或放在 `质检` 顶部可折叠卡），展示该章：
  - 时间坐标（`sceneTime`）
  - 开头承接锚（`openingBridge`）
  - 必现要点（`mustInclude`）
  - 严禁写入（`mustAvoid`）
  - 章末钩子目标（`hook`）
- 方便人类审稿时一眼对照“AI 到底照没照蓝图写、有没有提前剧透”。

#### G. 作品 `概览` / `报告` 页：加入结账与接缝健康总览
- 在 `概览` 或 `报告` 顶部增加 3 格紧凑状态卡（数据来自 `/health`）：
  - **定稿结账（`settlement`）**：`X / Y 通过`（点开看缺少摘要/hash/log 的具体章号）
  - **Wiki 一致性（`wikiLint`）**：`0 错误 / N 问题`
  - **跨章接缝（`seam`）**：`已写 X 对 / N 条结构提醒`

#### H. `docs/knowledge/` 方法论书房内速查入口
- 在首页侧边栏底部或 `协作` 页右上角放一个低调的 **`创作方法论`** 按钮，弹窗/主区只读浏览 `docs/knowledge/` 下的通用文档（`ENGAGING_STORY_METHODS.md`、`TWIST_AND_ENDGAME_ARCHITECTURE.md`）。

---

## 四、安全与兼容性护栏

1. **路径穿越防护**：所有新增读取接口（`summaries`、`knowledge`、`wiki`）统一走 `assertInside` + `.md` 白名单校验，禁止 `../` 越界读取。
2. **存量老书兼容**：对于早期没有 `revealPlan`、`hardFacts`、`summaries/` 或 `sceneTime` 的旧作品，所有新面板必须优雅降级为空态提示，绝不抛 JS 报错。
3. **手机端适配**：新增子 Tab、时间线筛选器、合同卡片与健康卡均需在 `390px` 竖屏下不溢出、不挡正文（沿用 `studio.css` 现有变量与深浅色主题）。
4. **认证兼容**：所有新增 `/api/studio/*` 路由挂在现有 `studio-addon.mjs` 处理器内部，自动继承 `studio-auth.mjs` 鉴权保护。

---

## 五、测试与验收清单

- [ ] **Batch 1 单元测试**：`coreContract` 不截断、新书模板字段齐备、`validateCharacterTimeline` 嵌套报错识别、`checkForeshadowLedger` 长伏笔降噪。
- [ ] **Batch 2 API 测试**（扩展 `scripts/tests/step3-workbench.test.mjs`）：
  - `GET /timeline` 防剧透 `< N` 切片正确、警告透传正确；
  - `GET /summaries` 分类准确且拦截 `../` 路径穿越；
  - `GET /health` 准确汇总 `settlement`、`wikiLint`、`seamSummary`；
  - `GET /chapter-contract` 返回完整蓝图字段；
  - `GET /knowledge` 白名单读取正常且拒绝非 `.md`/越界路径。
- [ ] **回归测试全绿**：`npm run test:studio`、`npm run test:writing`、`npm run test:visual`、`npm run test:wiki`。
- [ ] **真实作品实机验收**：在 `books/黑潮审计局/` 上启动 `workbench`，桌面端 + `390px` 竖屏逐页点验 `伏笔 revealPlan`、`时间线`、`规则/hardFacts`、`设定集体检`、`分层摘要`、`本章合同`、`创作方法论`。

---

## 六、执行建议

建议先执行 **Batch 1**（改动极小、立刻修复截断与方法论断链、消除长伏笔噪音），全部单测通过后再推进 **Batch 2**（前端书房信息全透视）。每批改动独立验收，确保主流程随时可用。
