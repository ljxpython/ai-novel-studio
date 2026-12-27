# 项目：结构化关系/事件账本与前端 Story Graph 可视化

> 目录：`docs/projects/story-graph-and-structured-relations/`
> 状态：**Batch 1～3 已全部完成并通过全量门禁与单测验收**

## 一、项目背景与目标

当前 AI Novel Studio 已通过 `wiki/`（定性双链知识网）+ `04/05/06` JSON 账本（定量伏笔、角色状态、硬数字规则）跑通长篇防漂移闭环，但从「图谱可视化」与「防关系/因果漂移」两个视角看，存在两处真实结构缺口：

1. **关系边缺少结构化「关系类型 & 演变」字段**：目前角色间关系散落在 `00-人物档案.md`、`wiki/characters/*.md` 的 `[[双链]]` 散文以及 `05-角色状态时间线.json` 的 `known_facts` 中，机器无法直接区分“兄妹 / 债主 / 死敌 / 暗中防备”，更无法追踪某段关系在第几章从“互相戒备”演变为“交付后背”或“决裂”。
2. **「事件/案件」缺少独立节点表**：目前案件与关键剧情事件分散在 `summaries/vol-XX-prep.md`（卷级骨架）、`02-写作计划.json`（单章粒度）和 `summaries/arc-XXX.md`（十章折叠）三处，缺乏一个可被图谱、上下文包和伏笔同时引用的稳定事件节点及因果前后继关系。

**项目总目标**：在不引入数据库、Neo4j、向量库或 npm 运行时重依赖的前提下（延续零构建 + 纯文本单一事实源）：
- 补齐正交的两张轻量结构化账本：`07-人物关系账本.json` 与 `08-事件与案件账本.json`；
- 打通 `context:pack` / `check_settlement` / `lint_wiki` 的防漂移校验与时序围栏；
- 在小说书房前端零构建接入 **`Cytoscape.js`**（单文件 UMD 放入 `web/vendor/`），借鉴 LightRAG 的四角浮层毛玻璃 HUD 与 `1~3` 度邻域聚焦美学，提供**带圆形头像、可拖动、点开看关系演变与事件因果、按章回溯（防剧透）**的关系图谱视图。

## 二、文档导航

- [PLAN.md](./PLAN.md) — 完整 Schema 设计、与现有账本职责边界、防漂移脚本联动、API 契约、前端交互、Graph 库调研对比（含官网/GitHub/示例/案例链接）与分批实施计划。

## 三、分批里程碑总览

| 批次 | 主题 | 风险与改动面 | 核心产出 |
| :---: | :--- | :---: | :--- |
| **Batch 1** | 数据模型与防漂移底座 | 低（新 schema + 脚本增强 + 单测） | `07-人物关系账本.json`、`08-事件与案件账本.json` 规范；`studio_project.mjs` 新书模板；`context_pack.mjs` 时序切片；`check_settlement.mjs` / `lint_wiki.mjs` 引用校验 |
| **Batch 2** | 图谱聚合 API 与零构建前端 MVP | 中（`studio-addon.mjs` + `web/vendor/` + `studio.js` + `studio.css`） | `GET /api/studio/projects/:id/graph` 只读接口（兼容无 `07/08` 旧书降级）；书房 `ledger → 关系图谱` 子页；时间滑块防剧透；图层筛选；节点/边详情抽屉 |
| **Batch 3** | 试点迁移与交互增强 | 低（样书数据 + 交互打磨） | 为 `books/黑潮审计局/` 试迁第 1 卷前 68 章核心关系与案件节点；关系演变时间轴、最短关系路径、事件因果链高亮 |

## 四、明确非目标（YAGNI 边界）

- 不引入 Neo4j / SQLite / 向量库或重型前端构建链（保持 `web/vendor/` 单文件 UMD + 零 `npm install`）；
- 不自己手写 SVG/Canvas 力导布局或图论算法，全部交给成熟开源库；
- 不在前端做复杂在线图谱拖拽编排器（Batch 2 坚持**只读透视 + 联动跳转**，源账本仍由 Agent / 编辑器维护，防破坏单一事实源）；
- 不改动 `.agents/skills/chinese-novelist/` 和 `.agents/skills/karpathy-llm-wiki/` 上游 MIT 底座，也不改写 `books/*` 已锁定正文。
