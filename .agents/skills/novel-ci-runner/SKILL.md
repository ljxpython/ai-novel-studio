---
name: novel-ci-runner
description: |
  按“像写代码一样写长篇”的 TDD/CI 迭代闭环推进中文长篇小说（100～1000 章）。
  触发时机：用户说“用 novel-ci-runner 推进”“继续写下一章/下一弧/第 N 卷”“按 CI 闭环写小说”“做弧折叠体检”“做卷末验收”“维护伏笔暴露阶梯或三态语态锚”时使用。
---

# Novel CI Runner — 迭代式长篇小说推进技能

本技能沉淀自真实长篇实战验证，目标是：**小步编写、自动化校验、接缝专审、伏笔阶梯自然暴露、三态语态锚定、每 10 章弧折叠反套路、每 50 章卷末人类验收**。

> 与内置 Skill 协作关系：
> - 开书/文风/逐章清单细节参考 `.agents/skills/chinese-novelist/`；
> - 记忆库 `Query / Ingest / Lint` 参考 `.agents/skills/karpathy-llm-wiki/`；
> - 跨题材吸引力与深层反转/终局架构必读 `docs/knowledge/ENGAGING_STORY_METHODS.md` 与 `docs/knowledge/TWIST_AND_ENDGAME_ARCHITECTURE.md`；
> - **长篇（≥ 30 章）推进顺序与门禁一律以本技能 + 项目根目录 `AGENTS.md` 为准**，覆盖 `chinese-novelist` 原版“一口气不确认写完全书”指令。

---

## 零、阶段 0 立项架构闸门（开新书 / 重构大纲必过）

在写第 1 章正文前，对照 `docs/knowledge/` 两篇方法论完成 5 项硬核核查：

1. **北极星总主旨与 `coreContract`**：精炼完整写清公开动机、底牌表象与代价、核心规则铁律、舞台上限、感情与群像定位、绝对禁区（**严禁把 L3/L4 后期大反转剧透塞进 `coreContract`**，以免每章复读造成提前漏底；隐藏底牌一律放 `01-大纲.md` 后台总纲与 `revealPlan`）。
2. **L1–L4 四层反转与「四枚深水炸弹」**：除线索反转（L1）与立场反转（L2）外，检查是否预留外挂暗面代价（L3）、主角自身炸弹或舞台原地掀地板（L4），并在 `04-伏笔账本.json` 埋下至少 3 个早期物理细节台阶。
3. **能力互补与刻意留盲区**：剥离主角部分专业能力分配给常驻搭档，确保谁也单刷不了、群像各自有独立执念与旧亏欠。
4. **核心规则自洽 & 终局「堤坝悖论」**：检查核心体系是否存在前后打架（如神圣契约绝不可被偷改）；若旧秩序用来“挡灾”，终局必须走买断/重构/代价封存，严禁嘴炮宣布无效。
5. **弹性大卷 + 工程半卷闸门**：推荐 **弹性大卷（如 85～120 章，一卷一个鲜明主旨）+ 每约 50 章工程半卷停机验收**；已结小案必须留异常残片并在大纲维护「跨卷支线回钩矩阵」。

---

## 一、单章 6 步原子闭环（缺一步不准开下一章）

写第 `N` 章时严格执行：

1. **Load Spec（回读契约）**
   ```bash
   npm run context:pack -- "books/<书名>" <N> --query "<本章核心人物与地点>"
   ```
   必看 5 样：
   - `activeVolumePrep`（当前活跃卷的 `summaries/vol-XX-prep.md` 全文，绝不被 `arc-*.md` 挤出，确保本卷主旨、案件骨架、代价限次与情感节拍不被遗忘）；
   - `coreContract`（公开北极星契约，严禁含后期剧透）；
   - `seamContract`（`previousSceneTime`、`targetSceneTime`、`openingBridge`）；
   - `upcomingRevealBeats` 与 `foreshadowAlerts`（本章该轻点/推进/回收哪条伏笔台阶）；
   - `characterHardFacts`（仅 `< N` 章已确立事实，严禁剧透）；
   - `voiceAnchors`（强制置尾：三态语态锚点 + 上章末尾原文）。
   - **跨卷老角色 / 老物件返场强制 `Query` 铁律**：凡间隔 ≥ 15 章重新出场的角色、器物或势力，动笔前**必须**亲自读完对应 `wiki/` 页面（核对性别、身份、兵器、伤疤左右、能力境界与口癖），严禁凭上下文模糊印象续写。
   需要深查旧设定时，顺 `wiki/index.md` 链接执行 `Query`。

2. **Implement（编写正文）**
   - **推荐篇幅**：**2000–3000 净字/章**（以本书 `book.json` 为准），**首稿直接瞄准舒适区 `2,150–2,450` 净字**（约 105–120 个 ≤ 72 字短句单段），避免贴着 `2,000` 底线反复卡线补字或靠形容词注水。
   - **默认排版铁律**（当 `singleSentenceParagraph: true`）：**严格一句一段 + 对话独立成行**（引号内对白不与旁白混排）。
   - **吸引力自检**：动笔前/落笔后快速核对 `docs/knowledge/ENGAGING_STORY_METHODS.md` 的 6 大引擎（承诺推进、场景/续景、Try/Fail、信息差、日常泄压、章末断钩）与 10 项自检清单。
   - **开头必须兑现 `openingBridge`**，先把上章末的悬念、情绪或时间推进自然接住，再进入本章爽点或冲突。

3. **CI Verify（语法与硬规则门禁）**
   ```bash
   npm run check:wordcount -- "books/<书名>/<章节文件>.md" <minWords> --json
   npm run check:prose -- "books/<书名>/<章节文件>.md" --hard-rules "books/<书名>/06-硬数字与规则表.json" --chapter <N> --max-para-chars 80 --max-para-sentences 1 --strict-dialogue-line
   npm run check:foreshadow -- "books/<书名>/04-伏笔账本.json" --chapter <N>
   ```
   **修复直至全绿**：`wordcount` 达标，且 `check:prose` 目标 **`critical=0 high=0 medium=0 low=0`**。

4. **Seam Review（跨章接缝审查 — 等价于 PR Diff Review）**
   ```bash
   npm run check:seam -- "books/<书名>" <N> --paragraphs 4
   ```
   对照卡片逐条自答 **必答 4 问**：
   1. 时辰 / 天气 / 天数是否连续（严防“雪夜变白天”“前天/昨天算错”）？
   2. 地点 / 站位 / 伤势 / 道具与金额是否延续上章末尾（算清每笔钱与消耗品）？
   3. 上章末尾抛出的悬念、秘密或情绪张力，本章前 3–5 段是否已自然接住或交代消化？
   4. 开头是否被 `mustInclude` / 搞笑桥段带偏硬切？
   发现任意一条不对，**当场改稿并重跑步骤 3**。

5. **Atomic Commit & Ingest（原子结账入正史）**
   - **铁律：未定稿草稿禁止执行 Wiki `Ingest`！**
   - 更新 `02-写作计划.json`（`status: "finalized"`、`wordCount`、`wordCountPass`、`content_hash`、`sceneTime`、`openingBridge`）；
   - 回填 `99-章节摘要.md`（写清事件、后果、已知/未知边界、金钱道具变化）；
   - 更新 `04-伏笔账本.json`（推进过的条目刷新 `lastMentionedChapter`，含非 `revealPlan` 节点但正文有实质推进的长线伏笔；已完成的 `revealPlan` 台阶标 `done: true`）；
   - 更新 `05-角色状态时间线.json`（含 `sceneTime` 与最新灵石/道具余额）与 `06-硬数字与规则表.json`（有新规则/新统一词时）；
   - 执行 `karpathy-llm-wiki` **`Ingest`**：更新相关实体页、`wiki/index.md`、`wiki/log.md`（**严格一章一行写明 `第N章`，严禁合并写成 `第27–28章`**，否则 `check:settlement` 会漏检）。
   - **人工盲区快扫（正则脚本抓不到的 5 项）**：① 相对时间算术（“前天/昨天/后天”对照 `sceneTime` 做减法）；② 角色外貌与物品物理位置（如伤耳左右、法宝暂放处）；③ 金额与消耗品逐笔流水；④ 英文错字/错别字/meta 括号（如 `（第20天）` 或草稿残句）；⑤ `check:prose` 报告的禁用别名与自报数字。
   - 跑物理门禁确认结账完整：
     ```bash
     npm run check:settlement -- "books/<书名>" <N>
     ```

6. **Protect Human Edits（并发与锁定保护）**
   - 修改任何已有章节前，必须通过 `write_guard.mjs` 检查 `locked` 与 `content_hash`；已锁定章节禁止覆盖。

---

## 二、伏笔暴露阶梯规范（`revealPlan`）

在 `04-伏笔账本.json` 中，核心主线伏笔除 `plantedChapter` / `lastMentionedChapter` / `expectedResolveChapter` 外，应维护 **`revealPlan`**（3～5 个渐进台阶）：

```json
{
  "id": "fs_02",
  "title": "示例主线伏笔",
  "plantedChapter": 5,
  "lastMentionedChapter": 5,
  "expectedResolveChapter": 130,
  "status": "open",
  "revealPlan": [
    { "chapter": 20, "stage": "疑云", "hint": "不经意露出反常细节", "done": false },
    { "chapter": 68, "stage": "半揭", "hint": "旧人试探引出半截真相", "done": false },
    { "chapter": 130, "stage": "引爆", "hint": "当众对质完成回收并付出代价", "done": false }
  ]
}
```

- `check:foreshadow` 与 `context:pack` 会自动在目标章 **前 2 章 ～ 后 1 章** 弹出 `[reveal:upcoming/now/missed]` 提醒，避免伏笔临到结尾才硬塞。
- 台阶完成后在结账时将 `done` 置为 `true` 并刷新 `lastMentionedChapter`。

---

## 三、三态语态锚点（防 300 章文风退化）

`03-文风基准.md` 的 `## 校准段落` 不能只贴开头一段，建议保留 **3 个短锚段（合计 ≤ 1800 字）**：
1. **日常/搞怪语态**：展示本书核心幽默感、人物嘴炮节奏与对话密度；
2. **温情/落刀语态**：展示不煽情、靠动作与细节戳心窝的克制写法；
3. **高燃/极静语态**：展示高潮前收起玩闹、短句冷狠、意象炸裂的爆发写法。

---

## 四、每 10–14 章：弧折叠 + 反套路巡检

完成一个剧情弧（约 10–14 章）后必做：
1. 生成 `summaries/arc-XXX.md`（约 600–1000 字，含主线进展、硬状态余额/伤势/道具、未收核心伏笔）；
2. 跑全量体检：
   ```bash
   npm run check:settlement -- "books/<书名>" --all-finalized
   npm run lint:wiki -- "books/<书名>"
   npm run check:foreshadow -- "books/<书名>/04-伏笔账本.json" --chapter <当前章>
   npm run check:seam -- "books/<书名>" --all --paragraphs 2
   ```
3. **反套路与梗冷却自查（4 问）**：
   - 近 10 章是否连续重复同一个冲突模板（例如“砸门 → 打脸 → 咳血”）？
   - 主角与配角是否各干各的事、各有成长，而非围着单一道具打转？
   - 是否有 `dormant` 沉寂伏笔或 `missed` 错过的 `revealPlan` 台阶需要在下一弧补位？
   - **梗冷却清单**：近 10 章主力用过哪些笑点/修器套路？明确列入下一弧冷却名单，换什么新花样？

---

## 五、每 50 章（每卷）：卷末封存 + 人类 Check 闸门

每卷收官时 **暂停自动推进，交由作者拍板**：
1. 生成 `summaries/vol-XX.md`（1000–1500 字）；
2. 对照 `coreContract` 做 **北极星三问**：
   - 本卷结束时，主角离终局大问题更近了还是跑偏了？
   - 本卷新增的支线有没有喧宾夺主、拖垮主线？
   - 本卷有没有违背金手指铁律/代价或初始世界观？
3. 导出本卷发布版预览：
   ```bash
   npm run export:fanqie -- "books/<书名>" "./dist/vol-XX.txt" --only-finalized
   ```
4. **跨卷正典人设底座与禁词正则回扫（防长篇漂移必做）**：
   - 除了单章 `check:prose` / `check:seam` 复核，每卷收官必跑一次「通用 AI/排版禁词（`**`、反引号、`——`、`……`、`在这一刻`、`与此同时，`、`然而，`、`闪过一丝`、`嘴角…弧度`、`「」`、全角括号、`第N章/卷`、连续英文 `>=2` 字母）+ 本书专属漂移词（错兵器、错伤疤左右、配角性别/职务变形、提前越级战力词）」全卷回扫。
   - 凡排查出主题淡化、代价变轻或人设漂移，**先定点修复并重跑全量门禁全绿，再把纠偏写成下一卷筹备包与 `/goal` 的可验证硬指标**（宁可停机修干净，绝不带病进下一卷）。
5. 汇报本卷字数、质检/Lint/伏笔结果与下卷开局规划；**等作者确认后再启动下一卷**。

---

## 六、开新卷前必跑：卷前筹备闸门（Volume Prep — 含第 1 卷在内的每一卷必做）

遵循 **「先聊透 → 落盘 → 常查 → 核销」** 四步铁律与 **「四层混合法」（大骨架做建筑师，小细节做园丁）**——**严禁把仅停留在聊天框里的讨论直接拿去写正文**。每一卷（**含第 1 卷**）动笔前，必须先与作者聊透并产出 `summaries/vol-XX-prep.md` 交作者拍板（同步关键人物/台阶/限次进 `00`/`04`/`06` 账本）：
1. **弧切分与情绪波浪**：明确本卷单元弧（按「压抑/悬疑 → 日常泄压 → 小爽释放 → 裂痕/反转 → 爆燃 → 烟火缓冲」排波浪），标注本卷必兑现的 `revealPlan` 台阶与**未完全细化的待补点**；
2. **反派逻辑与新角色表**：提前定清本卷主要反派的独立动机、三层防线/退路（禁降智送人头），及配角/群像的执念与泪点；
3. **本卷专属包袱/温情单元池 + 冷却清单 + 代价记账表**：明确上卷用过需冷却的套路，提前锁定金手指/外挂本卷使用上限与每次真实代价；
4. **遗留活线索清点（Loose Threads）**：逐条确认上卷未了事项与本卷结案后需跨卷沉睡的异常残片，同步补进 `04-伏笔账本.json`；
5. **只预排第 1 弧滚动蓝图（8～14 章）**：后续弧留出园丁生长空间，每开新弧动笔前完整重读 `vol-XX-prep.md` 并对照核销。

---

## 七、`/goal` 分段推进规范（当作者提出“用 goal 推进”时必守）

- **启动前先查清晰度**：核对当前 `summaries/vol-XX-prep.md`，只对已标记 `[已细化]` 的章节启动 `/goal`；**严禁跨着 `[需弧前补细]` 的案子一口气盲跑 80～100 章**。
- **单次推荐跨度**：
  1. **首弧立桩**：1 弧（约 8～14 章），收官时折叠 `summaries/arc-001.md` 并抽取 **三态语态锚** 回填 `03-文风基准.md`；
  2. **常规冲刺**：半卷（约 35～50 章，已细化各案诡计与配角泪点后），在约 **第 50 章半卷闸门** 或 **卷末** 强制自动停机验收，严禁擅自越界开下一卷。
- **自动交付模板**：作者说“我想用 `/goal` 推进”时，AI 应先汇报目标范围内的清晰度与待补项，再按 `docs/PROMPTS_AND_PLAYBOOK.md`「模板 5」直接给出可复制粘贴的 `/goal` 指令（含状态延续、限次代价、停机范围与全量门禁清单）。
