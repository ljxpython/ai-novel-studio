# AI Novel Studio 架构与实施方案（v0.1 草案）

> 状态：**Step 3 已完成（Diff 对比面板与阶段看板可视强化可按需在 Step 4 实测后补强），待开始 Step 4（新书闭环实测）**  
> 目标目录：`/Users/lijiaxin/PyCharmMiscProject/ai-novel-studio`  
> 适用范围：支持 Antigravity、Claude Code、Codex CLI、Gemini CLI、Cursor 等任意 AI 编程工具打开即用，**零全局安装**。

---

- [异步对话信箱与远端部署规划（ASYNC_DIALOGUE_AND_REMOTE.md）](./ASYNC_DIALOGUE_AND_REMOTE.md)
- [120 万字长篇分阶段防偏移运行协议（LONG_FORM_120W_PROTOCOL.md）](./LONG_FORM_120W_PROTOCOL.md)
- [版本对比（Diff）与四阶段看板升级方案（DIFF_AND_PIPELINE_PLAN.md）](./DIFF_AND_PIPELINE_PLAN.md)

## 一、产品定位与核心原则

### 1.1 我们要造什么
一个 **File-First 的 AI 小说本地工作流系统（Agent Novel Harness）**：
- **驱动大脑交给编程 Agent**：不在项目内部重复造 LLM 客户端、重试队列、Token 预算、LangGraph 编排器或向量数据库。
- **数据层全纯文本（Markdown / JSON）**：单一事实源，天然支持人类直读、`git diff` 版本对比与回滚。
- **确定性脚本守住底线**：字数、Anti-AI 规则、长段落预警、伏笔沉寂提醒、写保护（锁定/hash 冲突）、番茄短段导出均由本地脚本确定性执行，不靠 AI 临场记忆。
- **轻量 Web 审阅台负责“直接检查”**：在 `chinese-novelist-skill` 原有只读「小说书房」基础上，补齐可检查、可预览、可批注、可锁定、可导出的最小交互闭环。

### 1.2 不造什么（YAGNI 边界）
- 不搬运 Prisma / SQLite 双写与迁移体系，也不维护对 Pagekin 旧数据库的兼容或导入。
- **MVP 默认不强绑** Qdrant / LanceDB 向量检索（但为 1000 章超长篇与海量拆书资料预留可插拔 `retrieveKnowledge(query, scope)` 检索接口，详见 4.4 节）。
- 不搬运多模型路由、API Key 管理、局域网鉴权、Desktop Electron 打包。
- 不涉足漫画分镜、短剧、占星、市场雷达等非小说主链路模块。
- **不全局安装任何 Skill**：全部能力收敛在仓库内，克隆即用。

---

## 二、上游项目评估与复用边界（含开源协议）

本地已有的三个参考仓库均位于 `/Users/lijiaxin/PyCharmMiscProject/novel/`：

| 参考项目 | 协议 | 定位 | 复用策略 | 关键参考模块 |
| :--- | :--- | :--- | :--- | :--- |
| **`chinese-novelist-skill`**（v2.4.0） | **MIT** | **创作底座** | 完整迁入 `.agents/skills/chinese-novelist/` 并保留版权声明，在其上增量增强 | `SKILL.md`、`references/flows/`、`references/guides/`、`scripts/writing/`、`scripts/visual/`（零依赖 Node.js ESM + SSE + `analysis.mjs`） |
| **`karpathy-llm-wiki`**（`Astro-Han/karpathy-llm-wiki`） | **MIT** | **知识库底座** | 完整迁入 `.agents/skills/karpathy-llm-wiki/` 并保留版权声明，配合小说规则使用 | `Ingest / Query / Lint` 三大操作：`raw/`（不可变正史与资料）→ `wiki/`（互联 Markdown 实体页 + `index.md` + `log.md`） |
| **`Pagekin（书童）`**（v1.5.6） | GPL-3.0 | **心智与数据参考** | **净室实现**（仅借鉴产品思路，不复制源码，不做旧库兼容） | `设定 → 架构 → 蓝图 → 正文` 阶段模型、独立伏笔追踪与沉寂提醒、人物状态按章回溯、`chapter-goal-review.ts`（「准备/承诺 ≠ 当章完成」验收逻辑） |
| **`AI-Novel-Writing-Assistant`**（v0.9.9） | AGPL-3.0 | **工程机制参考** | **净室实现**（严禁直接拷贝源码，避免 AGPL 传染） | `styleEngine/defaults.ts`（多流派文风模板 + 正反例 Anti-AI 规则结构）、`chapterProseContract.ts` & `bookContractRedLines.ts`（正文硬约束与全书/分卷作用域红线）、`writeGuard/evaluateWriteGuard.ts`（防偷改守卫模型）、`production/README.md`（稳定/动态上下文分层、质量债与重规划分离、正文落盘后再回填事实）、`payoff/README.md`（读写分离）、`prompting/README.md`（提示词资产化） |

> **合规红线**：若未来有开源（如 MIT）或商业化计划，涉及 Pagekin 与 AI-Novel-Writing-Assistant 的所有机制必须保持净室重写，只参考设计与规则维度。

---

## 三、推荐目录结构

```text
ai-novel-studio/
├── README.md
├── AGENTS.md                        # 多 Agent 统一入口规范（Antigravity / Codex / Gemini CLI）
├── CLAUDE.md                        # 薄壳入口，指向并遵循 AGENTS.md（Claude Code）
├── docs/
│   └── PLAN.md                      # 本方案文档
├── .agents/
│   └── skills/
│       ├── chinese-novelist/        # 创作流水线 Skill（MIT 底座，零全局安装）
│       │   ├── LICENSE
│       │   ├── SKILL.md
│       │   ├── references/
│       │   └── scripts/             # 单一事实源：writing/ 与 visual/
│       └── karpathy-llm-wiki/       # LLM Wiki 编译式记忆 Skill（MIT 底座，零全局安装）
│           ├── LICENSE
│           └── SKILL.md
├── package.json                     # 统一 npm scripts 入口（指向 .agents/skills/ 与 scripts/）
├── assets/                          # 净室沉淀的共享规则资产
│   ├── styles/                      # 文风流派模板（爽文递进/悬疑压迫/底层现实等 JSON）
│   └── anti-ai/                     # Anti-AI 规则库（检测正则、严重度、改写建议、正反例）
├── scripts/
│   ├── writing/                     # 确定性 CLI 工具（Node.js 零依赖，兼容 Node ≥16，本机 v22）
│   │   ├── check_prose_quality.mjs  # Anti-AI、破折号/省略号、否定翻转句、超长段落、禁用别名检查
│   │   ├── check_foreshadow.mjs     # 伏笔账本到期与沉寂检查
│   │   ├── write_guard.mjs          # 锁定章节与 content_hash 并发冲突守卫
│   │   └── context_pack.mjs         # 只读组装当章上下文包（分层：稳定资料 + 动态剧情 + 语态锚点）
│   └── export/
│       └── export_fanqie.mjs        # 导出番茄发布版 .txt（智能短段落断行，保护对话完整性）
│   └── visual/                      # 基于原「小说书房」升级的可交互审阅台（零构建 + SSE）
│       ├── workbench.mjs
│       ├── server.mjs
│       ├── catalog.mjs
│       ├── analysis.mjs             # 机械审读引擎（原有分析 + 质量规则扩展）
│       └── web/                     # 原生 HTML/CSS/JS 前端
└── books/                           # 作品集合目录（纯文本，Git 友好）
    └── <书名>/
        ├── book.json                # 书级元数据（题材、平台、目标章数/字数、绑定文风、沉寂阈值）
        ├── 00-人物档案.md           # 角色档案、别名、口吻/口头禅、关系
        ├── 01-大纲.md               # 故事前提、世界观、卷/章大纲、设定词典
        ├── 02-写作计划.json         # 每章状态、字数、locked、content_hash、质量债记录
        ├── 03-文风与红线.md         # 绑定文风模板 + 全书/分卷作用域红线
        ├── 04-伏笔账本.json         # 伏笔条目（埋设章、预期回收章、实际回收章、状态）
        ├── 05-角色状态时间线.json   # 按章记录关键角色处境/位置/已知与误解/资产/存活
        ├── 06-硬数字与规则表.json   # 金额、时间节点、道具统一叫法、禁用别名、金手指限制
        ├── 99-章节摘要.md           # 预建/分卷索引，每章定稿后原位回填摘要
        ├── summaries/               # 面向 1000 章的分级折叠记忆（vol-01.md / arc-01.md）
        ├── raw/                     # 不可变外部资料/脑洞/拆书原稿（LLM Wiki 只读输入）
        ├── wiki/                    # 活体互联知识库（LLM 维护：index.md / log.md / characters / factions / locations / items / rules）
        ├── reviews/                 # 前端写入的审阅批注与待修清单（ch0001.json）
        ├── blueprints/              # 可选：每章结构化蓝图（含必现目标与禁写项）
        └── chapters/                # 推荐兼容扁平或按卷分目录（1000章建议 4 位补零：第0001章-标题.md）
```

---

## 四、核心机制与数据契约

### 4.1 写保护守卫（WriteGuard，净室借鉴）
每章在 `02-写作计划.json` 中维护：
- `status`: `planned` | `draft` | `review` | `finalized` | `needs_attention`
- `locked`: `boolean`（作者在前端一键锁定，保护手改正文）
- `content_hash`: `string`（正文 SHA-256 摘要，检测并发修改或过期写回）
- `quality_debt`: `Array<{ ruleId, severity, line, excerpt, note }>`（局部瑕疵记债务，不阻塞整本书推进）

规则：
1. **锁定章节保护**：`locked: true` 时，任何 Agent 与批量脚本禁止覆盖正文，只能生成建议或批注。
2. **并发冲突检测**：写回前校验 `expectedHash === currentHash`，不一致则拒绝写入并提示重新读取。
3. **读写分离**：`context_pack.mjs` 与 `analysis.mjs` 严格只读，绝不隐式修改任何文件。
4. **正文与事实回填解耦**：先保存正文并更新 hash，再更新 `99-章节摘要.md`、`04-伏笔账本.json`、`05-角色状态时间线.json`，避免中断导致半成品污染。

### 4.2 规则分层（文风 + 红线 + Anti-AI）
- **全局层（`assets/anti-ai/`）**：禁用套话、解释型心理描写、段尾升华、直接说教、破折号/省略号滥用、「不是…而是…」否定翻转句、工程术语泄漏，每条带检测模式、严重度、修改建议与正反例。
- **作品层（`03-文风与红线.md`）**：选定文风流派模板 + 本书专属铁律（如番茄短段落、金手指规则、数值/道具一致性）。
- **卷/阶段层（`scope: stage:<id>`）**：仅在当前卷生效的阶段红线与禁忌，防止把中后期信息提前剧透。

### 4.3 五道硬防漂移工程防线（不靠 Prompt 祈祷）

长篇越写越漂移的根因不是提示词不够长，而是**上下文缺失、软约束被忽略、写后不结账**。本系统通过五道不可绕过的工程防线压低漂移概率：

1. **结构化硬事实账本（单一事实源）**：
   - `04-伏笔账本.json`：埋设章、预期回收章、实际回收章、状态、沉寂章数。
   - `05-角色状态时间线.json`：按章记录 `location`、`known_facts`（已知信息）、`unknown_or_misbelief`（未知/误解）、`inventory_or_money`（资产道具）、`status`（存活/关系）。
   - `06-硬数字与规则表.json`：关键数值、时间节点、道具统一叫法与**禁用别名**（如统一“领带夹”，禁用“袖扣”）、金手指冷却与限制。
2. **动笔前最小精准上下文包（`context_pack.mjs`）**：
   - 写第 N 章时仅拼装 N 章所需切片：全书/本卷红线 + 本章「必现」与「禁写」清单 + **仅出场角色在 `< N` 章的最新硬事实** + 到期/沉寂伏笔 + 分级折叠摘要（见 4.4 节）。
   - **语态锚点置尾**：最后读取的必须是「第 1 章校准段 + 上一章末尾 600–800 字原文」，防止文风漂移。
   - 严格只读，绝不隐式修改文件。
3. **确定性脚本硬拦截（零幻觉、零 Token 成本）**：
   - `check_prose_quality.mjs` + `check_foreshadow.mjs` 自动扫描：Anti-AI 规则、破折号/省略号、否定翻转句、工程术语泄漏、超长段落、**禁用别名冲突**、**自报数字核对提示**、已退场角色违规复活、到期伏笔提醒。
4. **逐字引文证据验收**：
   - 审稿时判定「本章必现已完成 / 禁写项未违规 / 伏笔已推进」，**必须附带当前正文中的逐字引文**，脚本核验引文真实存在于正文中，区分「实际已完成」与「仅做准备/口头承诺」。
5. **写后强制结账 + 定期人工锚点**：
   - 局部微瑕记入 `quality_debt` 继续推进；仅严重吃书、主线崩坏或人设冲突触发重规划停机。
   - 正文通过校验并定稿后，强制完成摘要与三张账本回填并锁定 `content_hash`，**未结账不得进入下一章**。
   - 每 5～10 章安排一次轻量人工锚点：作者在审阅台扫一眼状态面板、伏笔灯、手机竖屏预览，点锁定或写批注。

### 4.4 面向 1000 章超长篇的记忆折叠与知识库策略

200 万～300 万字（1000 章）规模下，单文件摘要和纯关键词扫描会出现瓶颈，因此架构原生支持**分层折叠记忆 + 两级可插拔检索**：

- **章节与目录扩展**：超过 100 章时统一采用 **4 位补零编号**（`第0001章-标题.md`），并支持按卷子目录（`chapters/vol-01/`）分片，避免单目录千级文件导致遍历与排序变慢。
- **四级金字塔折叠记忆（`summaries/`）**：
  - 第 4 级（最细）：上一章最后 600–800 字原文（衔接语态与即时动作）。
  - 第 3 级：近 5～10 章的单章摘要（约 300–500 字/章）。
  - 第 2 级：每 10 章或每小剧情弧合并一份「弧摘要」（`summaries/arc-001.md`）。
  - 第 1 级（最粗）：每卷合并一份「卷摘要」（`summaries/vol-01.md`）。
  - 写第 800 章时，上下文只包含：`卷摘要 + 当前弧摘要 + 近 5 章细摘要 + 上一章结尾 + 相关角色硬事实`，**永不爆窗口**。
- **知识库与 LLM Wiki 分工原则**：
  - **LLM Wiki（`raw/` → `wiki/`）**：基于 `karpathy-llm-wiki` 走「写时编译」——每定稿一章或丢进参考资料到 `raw/`，Agent 执行 `Ingest` 更新互联 Markdown 实体页（角色/势力/地点/道具/规则，支持 `[[双链]]`、兼容 Obsidian 图谱）及 `index.md` / `log.md`；写前执行 `Query` 先读 `wiki/index.md` 再按链精准下钻；每 10～20 章执行 `Lint` 检查断链、孤立页与矛盾。
  - **结构化 JSON 硬账本**：精确状态、资产余额、信息边界、伏笔到期与禁用别名**永远走 JSON 账本 + 确定性脚本**（防吃书不靠向量库，也不靠纯散文 Wiki）。
  - **向量检索的正确用途**：仅在 `raw/` 堆积大量外部参考书导致写时编译也难以覆盖的模糊召回时才启用。
- **两级可插拔检索（统一接口 `retrieveKnowledge(query, scope)`）**：
  - **Tier 1（MVP 默认，0～150 章）**：`wiki/index.md` 导航 + `raw/` / `wiki/` 本地全文检索（BM25 / `rg`），零依赖、离线秒跑。
  - **Tier 2（150～1000 章可选插件）**：资料总量超过阈值（如 >30 万字）或需跨书按“氛围/桥段感”检索时，挂接外部向量/混合检索服务（如本地 `mini-hybrid-rag`、`LightRAG` 或 Ollama Embedding）。
  - **强制时序围栏**：检索正史章节或动态事实时必须带 `maxChapter < N` 过滤条件，严禁召回未来剧透或已覆写旧状态。

---

## 五、前端审阅台升级方案（`scripts/visual/`）

延续 `chinese-novelist-skill` 的 **零构建 + 原生 HTML/CSS/JS + SSE 实时刷新** 特性，精准新增 5 项「直接检查」能力：

1. **阶段看板与书架**
   - 参考书童直观流程，在书房内清晰展示 `设定 → 架构 → 蓝图 → 正文` 进度。
   - 章节列表显示状态徽标：`草稿`、`待审`、`已定稿`、**`已锁定 🔒`**、质量债角标。
2. **桌面 / 番茄手机竖屏实时预览**
   - 一键切换 PC 宽屏阅读 与 390px 手机竖屏预览（模拟番茄阅读字体与间距）。
   - 超过 3 行的“长段落砖头”实时标黄预警。
3. **质检与审读报告联动**
   - 保留原有 `analysis.mjs` 的人物在场度、口头禅落实、节奏突变、重复短语检查。
   - 新增 Anti-AI 规则命中、破折号/省略号/否定翻转句、超长段落、数字/称谓一致性线索，支持**点击跳转到对应章节段落**。
4. **安全可控的轻交互闭环（前端唯二的写入能力）**
   - **一键锁定 / 解锁章节**：写入 `02-写作计划.json`（更新 `locked` 与 `content_hash`）。
   - **添加批注 / 标记“需修稿”**：落盘到 `reviews/chXX.json`，作者回到 Antigravity / Claude Code / Codex 说一句“处理待修批注”，Agent 读取并修稿。
   - **版本对比（Diff）**：展示当前版本与上一次快照（或 `git diff`）的逐段差异。
5. **伏笔账本 & 番茄 `.txt` 导出**
   - 伏笔视图按状态筛选（已埋设 / 沉寂预警 / 已回收），超过设定章数未推进自动高亮。
   - 一键导出经过智能短段落断行处理的番茄发布版 `.txt`（保证引号内对话不被拆碎）。

---

## 六、技术栈与运行方式

- **运行时**：Node.js（本机 `v22.22.2`），保持 **零 npm 外部依赖**，免构建、免全局安装。
- **多 Agent 入口**：
  - `AGENTS.md`：主规范文件（Antigravity / Codex / Gemini CLI 等直接读取）。
  - `CLAUDE.md`：精简入口，明确指示读取并遵循 `AGENTS.md` 与 `.agents/skills/chinese-novelist/SKILL.md`。
  - `.agents/skills/chinese-novelist/`：项目级 Skill，不写入用户全局目录。

---

## 七、分阶段实施计划与验收标准

| 阶段 | 任务内容 | 验收标准 |
| :--- | :--- | :--- |
| **Step 1：底座落地（已完成）** | 将 MIT 底座 `chinese-novelist-skill` 与 `karpathy-llm-wiki` 迁入 `.agents/skills/`，保留原 `LICENSE`；编写项目级 `AGENTS.md`、`CLAUDE.md` 与 `package.json` | 零全局安装；书房正常启动；三个底座测试套件全绿 |
| **Step 2：规则与守卫层（已完成）** | 净室编写 `assets/styles/`、`assets/anti-ai/`、账本规范（伏笔/状态/硬数字）；实现 `check_prose_quality.mjs`、`check_foreshadow.mjs`、`write_guard.mjs`、`context_pack.mjs`、`export_fanqie.mjs` 及单元测试 | 全部脚本零依赖且测试全绿；`locked: true` 章节被 `write_guard.mjs` 拒绝覆写；导出的番茄 `.txt` 不拆碎对话 |
| **Step 3：审阅台升级（已完成）** | 在 `.agents/skills/chinese-novelist/scripts/visual/` 增加番茄手机竖屏预览、质检联动跳转、锁定开关、批注落盘、伏笔面板、`wiki/` 导航与番茄 `.txt` 导出（版本 Diff 视实测需要后续补强） | API 与安全测试全绿，原书房 7 个套件零回归，后台服务正常加载扩展 |
| **Step 4：新书闭环实测** | 直接在 `ai-novel-studio` 中新建一本全新短篇/开篇样例，跑通「设定 → 规划 → 写作 → 校验 → 审阅 → 锁定/批注 → 修稿 → 导出」全流程 | 端到端闭环可用，无未解决报错 |

---

## 八、已定边界

1. **章节文件路径与编号**：新书默认采用 4 位补零编号（`第0001章-标题.md`），支持扁平存放与超百章后按卷目录（`chapters/vol-01/`）分片。
2. **技术栈**：审阅台和脚本延续零依赖 Node.js ESM（本机 Node `v22.22.2`），无需 `npm install`。
3. **不维护旧库兼容**：不编写 Pagekin 导入器，不搬运旧小说，直接围绕全新纯净工作流构建。
4. **Tier 2 向量检索插件时机**：MVP 阶段先跑通 LLM Wiki + 结构化账本 + 四级折叠记忆 + 本地 BM25/`rg` 检索，仅保留 `retrieveKnowledge(query, scope)` 抽象口子，不提前引入外部向量库依赖。
5. **相关专题文档**：`docs/LONG_FORM_120W_PROTOCOL.md`（120 万字长篇分阶段防偏移协议）、`docs/ITERATIVE_NOVEL_ENGINEERING.md`（像写代码一样 TDD/CI 推进长篇的方法论）、`docs/ASYNC_DIALOGUE_AND_REMOTE.md`（异步留言与远端部署）。
