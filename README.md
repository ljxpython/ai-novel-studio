# AI Novel Studio

面向 Antigravity、Claude Code、Codex 等 AI 编程工具的本地 **File-First AI 小说工作流与审阅台**（零全局安装，全 MIT 底座）。

## 当前进度

- [x] **Step 1：底座落地** — 已迁入 `chinese-novelist-skill`（MIT）与 `karpathy-llm-wiki`（MIT），配备 `AGENTS.md` / `CLAUDE.md` 与统一 `package.json`。
- [x] **Step 2：规则与守卫层** — 已完成文风流派包、Anti-AI 规则库、WriteGuard、正文质量校验、伏笔检查、上下文切片器与番茄导出及单元测试。
- [x] **Step 3：审阅台升级** — 已上线番茄手机竖屏实时预览（长段落标黄）、单章质检联动跳转、一键锁定/解锁、批注落盘、伏笔面板、`wiki/` 导航与番茄 `.txt` 一键导出。
- [ ] **Step 4：新书闭环实测** — 新建纯净试验书，端到端跑通全流程。

## 快速开始

需要 Node.js ≥ 16（本机推荐 v22+）与 Python 3（仅用于 `check:evidence`）。**无需 `npm install` 或全局安装任何 Skill。**

```bash
# 后台启动本地小说书房（默认 http://127.0.0.1:5112）
npm run workbench:detach

# 运行全部测试
npm run test:studio
npm run test:writing
npm run test:visual
npm run test:wiki

# 常用确定性工具
npm run check:prose -- <章节.md> --json
npm run check:foreshadow -- <04-伏笔账本.json> --chapter 5
npm run guard -- check <作品目录> 1
npm run context:pack -- <作品目录> 5
npm run export:fanqie -- <作品目录> ./dist/fanqie.txt --only-finalized
```

直接用 Antigravity、Claude Code、Codex CLI 等打开本目录即可开始协作。详细设计见 [docs/PLAN.md](./docs/PLAN.md) 与 [AGENTS.md](./AGENTS.md)。

## 开源致谢与设计参考

- **直接迁入的 MIT 底座**：
  - [PenglongHuang/chinese-novelist-skill](https://github.com/PenglongHuang/chinese-novelist-skill)（MIT）— 创作流水线、写作指南、校验脚本与「小说书房」工作台底座
  - [Astro-Han/karpathy-llm-wiki](https://github.com/Astro-Han/karpathy-llm-wiki)（MIT）— `Ingest / Query / Lint` 编译式记忆流程与证据校验脚本
- **仅借鉴设计思想与产品经验（净室实现，未拷贝源码）**：
  - [EthanYoQ/Pagekin](https://github.com/EthanYoQ/Pagekin)（GPL-3.0，书童）— 借鉴「设定 → 架构 → 蓝图 → 正文」清晰心智、独立伏笔追踪与沉寂提醒、按章回溯人物状态及逐字引文验收思路
  - [ExplosiveCoderflome/AI-Novel-Writing-Assistant](https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant)（AGPL-3.0，Biz Novel Studio）— 借鉴 WriteGuard 写保护守卫、全书/分卷红线作用域、文风模板与正反例 Anti-AI 规则维度、稳定/动态上下文分层思路
