# AI Novel Studio 提示词模板与长篇实战避坑手册

> 本文档提炼自真实长篇连载实测（《修真界第一售后，差评就渡劫》早期第 1 卷 **50 章 / 111,676 净字**基线；现已全本收官 **6 卷 / 300 章 / 641,369 净字**，300/300 定稿、300/300 `check:prose` `0/0/0/0`、299/299 接缝 0 警告、10/10 伏笔闭环、`wiki` 40 页 637 链接 0 错）。
>
> 未来写**其他题材**的长篇小说，可直接配合新沉淀的 [通用长篇小说共创方法论（UNIVERSAL_NOVEL_PLAYBOOK.md）](./UNIVERSAL_NOVEL_PLAYBOOK.md) 使用；具体命令与单章操作模板照本文档即可跑通。

---

## 一、界面速览（5 张核心工作流截图）

> 注：以下截图取自工作台早期实测版本，章节字数仅作界面示意；当前实战推荐标准为 **2000–3000 净字/章**。

### 1. 全部作品首页与新建入口
![全部作品首页](./guide/images/01-home.png)
- 左侧点击 **`+ 新建作品`** 可直接创建骨架；主区显示所有作品的进度、字数与「继续阅读」。

### 2. 章节进度看板
![章节进度](./guide/images/02-progress.png)
- 顶部支持按 `全部 / 规划中 / 写作中 / 校样中 / 需修复 / 已完成` 筛选；每章展示状态（如 `已定稿`）与字数。

### 3. 正文阅读器（严格一句一段 + 对话独立成行）
![正文阅读器](./guide/images/03-reader-ch1.png)
- 阅读器顶栏提供 **`竖屏 | 锁定 | 检查 | 导出 | 排版`** 五个常用工具；右侧可快速切换章节目录。

### 4. 校样检查侧栏（质检 / 改动 / 批注）
![校样检查面板](./guide/images/04-inspector.png)
- 点 **`检查`** 打开侧栏：`质检` 显示字数、强改与建议/提示并可定位原文；`改动` 查看行级 Diff；`批注` 落盘到 `reviews/chXXXX.json`。

### 5. 账本与伏笔追踪（伏笔 / 规则 / 设定集）
![账本视图](./guide/images/05-ledger.png)
- 顶部统计 **`进行中 / 逾期 / 沉寂 / 已收`**，下方可随时核查每条伏笔的埋设章、最近提及章与目标回收章；切到 `规则` 和 `设定集` 可看硬规则与 `wiki/`。

---

## 二、即拷即用提示词模板库

把尖括号 `<...>` 换成你的书名、章号与设定，直接粘给 Antigravity / Claude Code / Codex。

### 模板 1：开书立项与锁死「核心契约」

```text
请先和我讨论新书定位，暂不直接写正文：
- 书名：《<书名>》
- 题材与目标读者：<玄幻仙侠 / 都市脑洞 / 悬疑……>，<男频 / 女频>，第三人称有限，发布平台 <番茄 / 起点>
- 篇幅标准：总目标 <300> 章（<6> 卷 × <50> 章），每章 2000–3000 净字（下限 2000）
- 排版铁律：严格一句一段 + 对话独立成行（singleSentenceParagraph: true, maxSentencesPerParagraph: 1, dialogueOnOwnLine: true）
- 调性配比：<例如：6分轻快搞怪 + 2分扎实温情 + 1分极静爆燃 + 1分慢热甜虐>
- 主角与女主偏好：<主角性格底线 + 女主定位（单女主/无女主）>

请帮我梳理：
1. ≤300 字的「核心契约」（动机、金手指铁律与代价、终局大问题、绝对禁区）；
2. 前 6 卷粗纲与第 1 卷 4 个剧情弧切分；
3. 我确认后再创建 books/<书名>/ 骨架。
```

### 模板 2：初始化规划、`revealPlan` 伏笔阶梯与三态语态锚

```text
按 AGENTS.md 和 novel-ci-runner 规范，为 books/<书名>/ 完成开书初始化：
1. 补全 00-人物档案.md、01-大纲.md（顶部写入核心契约 + 6卷总纲）、03-文风基准.md（写明严格一句一段与调性红线）；
2. 在 04-伏笔账本.json 登记 5–8 条核心主线伏笔，每条配 3–5 个 revealPlan 台阶（stage / chapter / hint / done:false）；
3. 在 06-硬数字与规则表.json 登记统一叫法、禁用别名（forbiddenAliases）与硬事实；
4. 在 02-写作计划.json 规划第 1–14 章，每章必须带 sceneTime 与 openingBridge；
5. 初始化 wiki/index.md、世界观页与主要角色页（仅写初始已确立事实，不剧透）。
```

*(写完第 1–14 章定稿后，再补一句把 3 段真实锚点写入 `03-文风基准.md`：)*

```text
请从已定稿章节中各选 1 段最具代表性的原文（日常搞怪 / 温情落刀 / 极静爆燃，合计 ≤ 1800 字），
更新到 books/<书名>/03-文风基准.md 的「## 校准段落」，作为全书三态语态锚点。
```

### 模板 3：开篇第 1～3 章精写立桩

```text
使用 novel-ci-runner 为 books/<书名>/ 逐章推进第 1 章到第 3 章。
每章严格执行单章 6 步闭环：
1. context:pack 回读契约与角色状态；
2. 撰写 2000–3000 净字正文（严格一句一段、对话独立成行、无 AI 套话）；
3. 跑 check:wordcount、check:prose（--max-para-chars 80 --max-para-sentences 1 --strict-dialogue-line，目标 0/0/0/0）、check:foreshadow；
4. 从第 2 章起跑 check:seam 并逐条自答必答 4 问；
5. 定稿后原子更新 02/99/04/05/06 与 wiki/（wiki/log.md 一章一行），跑 check:settlement；
6. 每章写完停下来汇报真实校验结果，等我确认立桩再往下走。
```

### 模板 4：滚动规划下一弧（每次 10～14 章）

```text
请先运行 context:pack 和 check:foreshadow 查看当前进度与待推进伏笔台阶，
再在 books/<书名>/02-写作计划.json 里规划第 <M>～<N> 章（补齐 title / sceneTime / openingBridge / characters / filePath）。
要求：
- 与上一弧的 conflict 模板错开，不重复同一套路；
- 对接上章末尾悬念与时间坐标，不硬跳天数；
- 先给我看章节表，我确认后再动笔。
```

### 模板 5：`/goal` 分段推进模板（核心实战模板）

> **分段铁律（严禁盲跑整百章！）**：
> 发起 `/goal` 前先核查 `summaries/vol-XX-prep.md` 中各弧的清晰度标注：
> - **只允许对 `[已细化]` 的章节范围启动 `/goal`**——推荐粒度为 **1 弧（8～14 章，立桩闭环并抽三态语态锚）** 或 **半卷（35～50 章，已细化全部小案诡计与配角泪点后冲刺）**；
> - **遇 `[需弧前补细]` 的案子先停下来和作者花 5 分钟聊透落盘**，禁止让 AI 为了凑字数硬编干瘪剧情；
> - **每约 50 章半卷闸门 / 卷末必须自动停机交人类验收**，把停机条款写死在 `/goal` 指令里。

*(以下模板经实测稳稳跑完第 15～50 章；100 章大卷建议按「首弧 1–12 → 上篇 13–50 → 下篇 51–100」三段推进：)*

```text
/goal 使用 novel-ci-runner 按 summaries/vol-0<V>-prep.md 推进 books/<书名> 从第 <起始章> 章到第 <结束章> 章。
要求：
1. 严格按单章 6 步闭环推进（先跑 context:pack 确认读入 activeVolumePrep 与零剧透 coreContract；每章 2000-3000 净字、舒适区 2150-2450、严格一句一段、对话独立成行、check:prose 目标 0/0/0/0、check:seam 4 问审查、定稿后再 Ingest 并通过 check:settlement）；
2. 严守本卷硬指标与状态延续（伤势、现金/道具/弹药余额、外挂本卷限次与代价）；推进关键章号 <列表> 时按 revealPlan 自然兑现伏笔台阶，并刷新实质推进过的其他伏笔的 lastMentionedChapter；
3. wiki/log.md 严格一章一行（严禁写成「第27–28章」）；
4. 每弧（~10–14 章）结束折叠生成 summaries/arc-XXX.md 并做反套路与梗冷却 4 问巡检（若为全书首弧，须从定稿原文抽取 3 段三态语态锚写入 03-文风基准.md「## 校准段落」）；
5. 若本段触及第 50 章半卷闸门或卷末：生成 summaries/vol-0<V>.md（含北极星三问核查），导出 dist/vol-0<V>.txt，跑全量审计门禁（check:settlement --all-finalized、lint:wiki、check:foreshadow、check:seam --all --json）和全卷 check:prose 复核；
6. 全部汇报真实实跑结果（绝不隐瞒失败或估算），然后立即停机交给我验收，严禁擅自越界往下写。
```

### 模板 6：按前端批注或留言异步协作

```text
# 同步前端留言讨论（dialogues.json）
看下 books/<书名>/ 的前端留言，结合对应章节正文和账本跟我分析一下，把回复写回 dialogues.json。

# 批量处理前端待办（inbox.json）与批注（reviews/）
请按 AGENTS.md 处理 books/<书名>/ 的待办收件箱和未解决批注；改稿前务必先走 write_guard 检查锁与 hash，已锁定章节禁止覆盖。
```

### 模板 7：卷末验收后「开新卷筹备闸门（Volume Prep）」

```text
第 <V> 卷已验收通过。请按 novel-ci-runner「四层混合法」的卷前筹备闸门，基于 summaries/vol-0<V>.md、04-伏笔账本.json、05-角色状态时间线.json 与 wiki/index.md，
生成 books/<书名>/summaries/vol-0<V+1>-prep.md（暂不动笔写正文，也不锁死全卷 50 章细纲）：
1. 切分第 <V+1> 卷（第 <A>～<B> 章）的 3–4 个剧情弧与情绪波浪，标注本卷要兑现的 revealPlan 台阶；
2. 列出本卷新地图、核心反派与群像配角表；
3. 设计 6–8 个全新的笑点包袱与温情落刀单元池，并明确写出「冷却清单」（上卷用过、本卷禁炒冷饭的梗）；
4. 清点上卷遗留活线索（Loose Threads），需跨卷追踪的补进 04-伏笔账本.json；
5. 仅拟定第 1 弧（10–14 章）滚动蓝图草案，等我确认后再写入 02-写作计划.json 开写。
```

---

## 三、50 章实战避坑清单（自动脚本抓不到的 6 个盲区）

`check:prose` 和 `check:seam` 能拦截绝大多数硬伤，但以下 **6 类真坑** 在本次 50 章实测中都真实发生过，**每章结账前务必人工过一眼**：

| 盲区 | 实战踩过的真坑 | 正确检查动作 |
| :--- | :--- | :--- |
| **1. `wiki/log.md` 合并章号** | 写成 `第27–28章 定稿 Ingest` 会导致 `check:settlement` 找不到 literal `第27章` / `第28章` 而误报失败 | **一章一行**，固定写成 `- YYYY-MM-DD 第N章 定稿 Ingest：……` |
| **2. 相对时间算术** | 正文写“前天给魏三爷修盾”（实际 Day 14 − Day 8 = **六天前**）、“昨天拆的台子”（实为**前天**）、“后天正使”（实际还有四天） | 每次出现 `昨天 / 前天 / 明天 / 后天 / 前夜`，对照 `02-写作计划.json` 的 `sceneTime` 做减法 |
| **3. 物理位置与外貌设定** | 第 44 章把阿橘写成了“缺右耳”（Wiki 档案写的是**左耳**）；第 47 章写铜铃在“林穗床头”摇晃（第 43–44 章已交代铜铃放在古井空地） | 涉及角色伤疤/特征/随身物位移时，顺手查对应 `wiki/characters/*.md` 与上一章末尾 |
| **4. 金额与消耗品流水账** | 容易漏算灵石花销、符箓余量或重复收钱 | 每章凡有收支/消耗，立刻把**最新余额**写进 `05-角色状态时间线.json` 的 `inventory_or_money` |
| **5. 错别字、英文混入与 meta 泄露** | `cloud 阙剑宗`、`copper` / `garant`、`早己`、对话里写 `第10章`、正文带 `（第20天）` 或草稿修订残句 | 交稿前快速扫一遍全文连续英文字母、括号注释和“第X章”字样；发现禁用别名（如用 `寒霜剑风` 误撞 `寒霜剑` 别名）当场改词 |
| **6. 长线伏笔沉寂误报** | 某章正文实质推进了伏笔（如第 47–48 章敲响「镇岳之音」、第 50 章确证云阙首座），但因不是 `revealPlan` 标定的当章台阶，忘记刷新 `lastMentionedChapter` | 每次结算都顺手问一句：“本章有没有实质推进其他活跃伏笔？”有就刷新 `lastMentionedChapter` |

> **附带经验**：当某章字数只差几十到一百字时，**绝不要靠形容词硬凑**。补一段推进人设、呼应配角性格或伏笔细节的实戏（例如补魏三爷和沈百钱的配合、补旧器心声、补副坊主的旧恩动机），既过字数门禁又抬高可读性。

---

## 四、卷末全量审计命令包（可直接复制执行）

每卷收官（如第 50 章）交付验收前，依次跑完下面 5 条检查：

```bash
# 1. 全卷结算完整性（须全部 passed: true）
npm run check:settlement -- "books/<书名>" --all-finalized

# 2. Wiki 断链、孤页、未索引、别名与退场冲突扫描（须 0 错）
npm run lint:wiki -- "books/<书名>"

# 3. 伏笔账本体检（重点看 逾期=0、当章到期=0、沉寂=0）
npm run check:foreshadow -- "books/<书名>/04-伏笔账本.json" --chapter 50

# 4. 全卷跨章接缝检查（保存 JSON 查看 ok / pairCount / warningCount）
node scripts/writing/check_seam.mjs "books/<书名>" --all --json > /tmp/seam.json \
  && node -e 'const s=JSON.parse(require("fs").readFileSync("/tmp/seam.json","utf8")); console.log({ok:s.ok,pairCount:s.pairCount,warningCount:s.warningCount});' \
  && rm -f /tmp/seam.json

# 5. 全卷逐章 check:prose 复核（确认无任何章在后续修改中引入告警）
node -e '
const { execFileSync } = require("child_process");
const fs = require("fs");
const book = "books/<书名>";
const plan = JSON.parse(fs.readFileSync(`${book}/02-写作计划.json`, "utf8"));
const bad = [];
for (const c of plan.chapters.filter(x => x.status === "finalized")) {
  const out = execFileSync("node", [
    "scripts/writing/check_prose_quality.mjs",
    `${book}/${c.filePath}`,
    "--hard-rules", `${book}/06-硬数字与规则表.json`,
    "--chapter", String(c.chapterNumber),
    "--max-para-chars", "80", "--max-para-sentences", "1", "--strict-dialogue-line"
  ], { encoding: "utf8" });
  const m = out.match(/critical=(\d+) high=(\d+) medium=(\d+) low=(\d+)/);
  if (!m || m.slice(1).some(x => x !== "0")) bad.push({ ch: c.chapterNumber, stats: m?.[0] });
}
console.log({ checked: plan.chapters.filter(x => x.status === "finalized").length, nonZero: bad });
'

# 6. 导出本卷发布版 TXT（仅导出已定稿章节）
npm run export:fanqie -- "books/<书名>" "./dist/vol-01.txt" --only-finalized
```
