# 项目：AI Novel Studio 方法论接入与书房全透视升级

> 目录：`docs/projects/studio-methodology-and-workbench-upgrade/`
> 状态：**Batch 1 & Batch 2 均已完成并通过全量回归**

## 一、项目背景与目标

在真实 1000 章长篇（《黑潮审计局》）立项与黄金三章试写中，我们验证了文件优先架构与门禁脚本的价值，同时也暴露出三类影响**其他作者顺畅使用本仓库写出优质长篇**的真实痛点：

1. **方法论与 Skills 断链**：`docs/knowledge/` 已沉淀跨题材吸引力与认知反转/终局方法论，但 `AGENTS.md`、`novel-ci-runner/SKILL.md`、`README.md` 均未引用，新用户与 AI 不会主动加载。
2. **后端脚本隐形坑**：新书生成器残留 `coreContract` 300 字静默截断；`05-角色状态时间线.json` 写错结构时 `context:pack` 静默返回空对象 `{}`；带远期 `revealPlan` 的跨卷伏笔会误刷 `dormant` 沉寂噪音。
3. **前端书房信息盲区**：后台维护的 `revealPlan` 暴露台阶、`05-角色状态时间线.json`、`hardFacts`、`exitedCharacters`、`summaries/` 分层摘要、章节蓝图合同（`sceneTime` / `openingBridge` / `mustInclude` / `mustAvoid` / `hook`）以及 `settlement / lint:wiki / seam` 体检结果，在浏览器书房中**全部不可见**。

**项目总目标**：在不引入任何数据库、外部 API 或重依赖的前提下（保持零 `npm install` 与纯文本单一事实源），让新用户与 AI 一打开本项目即可：
- 按统一方法论立出不崩盘、不降智、有深层反转的优质长篇骨架；
- 被脚本提前拦住截断、格式漂移与长线伏笔噪音；
- 在浏览器书房里一站式看到全书所有核心结构化信息与健康状态。

## 二、文档导航

- [PLAN.md](./PLAN.md) — 完整需求规格、涉及文件与行号、分批实施方案、API 契约、UI 布局、测试与验收标准

## 三、分批里程碑总览

| 批次 | 主题 | 风险与改动面 | 核心产出 |
| :---: | :--- | :---: | :--- |
| **Batch 1** | 方法论接入 + 后端脚本修坑 | 低（文档 + 3 个脚本 + 单测） | `AGENTS.md`/Skill/README 打通 `docs/knowledge/`；去截断；时间线校验；跨卷伏笔降噪；新书模板补全 |
| **Batch 2** | 小说书房前端信息全透视 | 中（`studio-addon.mjs` + `studio.js` + `studio.css` + 测试） | 伏笔 `revealPlan` 时间轴、时间线子页、`hardFacts`/已退场角色、分层摘要、`本章合同`卡片、健康体检看板、方法论入口 |

## 四、明确非目标（YAGNI 原则）

- 不引入 SQLite / 向量库 / 任何 npm 运行时依赖；
- 不在本轮把前端做成全量在线 JSON 编辑器（新增视图优先**只读透视**，复杂修改继续由 AI 或编辑器维护源文本，避免破坏单一事实源）；
- 不修改 `.agents/skills/chinese-novelist/` 和 `.agents/skills/karpathy-llm-wiki/` 上游 MIT 底座源码；
- 不改写既有作品 `books/*` 的锁定正文。
