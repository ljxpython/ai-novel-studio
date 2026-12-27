# 详细方案：结构化关系/事件账本与前端 Story Graph 可视化

> 目标目录：`docs/projects/story-graph-and-structured-relations/`
> 适用范围：零构建、纯文本 File-First 的 AI Novel Studio（Node ≥16 + 原生 HTML/CSS/JS + `web/vendor/`）
> 关联文档：[docs/PLAN.md](../../PLAN.md) · [docs/LONG_FORM_120W_PROTOCOL.md](../../LONG_FORM_120W_PROTOCOL.md)

---

## 一、现状与职责边界（单一事实源，绝不重复双写）

在新增结构前，先划清现有文件与新账本的正交边界，避免同一事实散落多处打架：

| 文件 | 职责（只管自己这一维） | 不负责什么 |
| :--- | :--- | :--- |
| `00-人物档案.md` | 角色**静态底座**（年龄、外貌、武装、盲区、死底线、开书基线） | 不追踪后续章的动态关系演变 |
| `01-大纲.md` / `book.json` | 全书北极星 `coreContract` 与卷级宏观方向 | 不记细粒度事件连线 |
| `02-写作计划.json` | **单章执行合同**（`sceneTime` / `openingBridge` / `characters` / `mustInclude` / `mustAvoid` / `hook` / `locked` / `content_hash`） | 不跨章聚合案件与多章因果链 |
| `04-伏笔账本.json` | **伏笔生命期**与 `revealPlan` 暴露台阶（暗埋 → 起疑 → 半露 → 引爆） | 不记完整事件参演网 |
| `05-角色状态时间线.json` | **单角色自身动态**（位置 / 存活 / 钱弹道具 / `known_facts` / `unknown_or_misbelief`） | 不记角色↔角色的有向边与演变史 |
| `06-硬数字与规则表.json` | **硬规则与禁用别名**（货币、阶位、道具限制、退场角色） | 不记剧情事件 |
| `wiki/` | **定性世界观与背景档案**（Markdown + `[[双链]]`，兼容 Obsidian） | 不承担机器精确查询的关系枚举和时序过滤 |
| **`07-人物关系账本.json`（新增）** | **二元有向/双向关系边及演变历史**（角色↔角色、角色↔势力、势力↔势力） | 不复制人物简介或单章摘要 |
| **`08-事件与案件账本.json`（新增）** | **剧情事件/案件节点及因果拓扑**（案件、关键转折、揭秘节点、参演者、关联伏笔、前后继因果） | 不复制 `99-章节摘要.md` 的大段剧情复述 |

> **为什么拆成 `07` + `08` 两个文件，而不是合并成一个大 JSON？**
> 1. **与现有 `04/05/06` 命名哲学一致**：一类事实源一个文件，职责单一，写后结账与 `git diff` 更清爽；
> 2. **防长篇膨胀**：写到 1000 章时，关系演变约数百条、事件节点数百条，拆分后按需读取、互不拖累。

---

## 二、`07-人物关系账本.json` Schema 设计

### 2.1 核心建模思路
- 每一条关系有一个稳定 `id`（如 `rel_roland_evelyn`），表示两个实体之间的持续关系线；
- **关系不是静态标签，而是按章演进的时间序列**：用 `history[]`（或 `snapshots[]`）记录每个转折章的真实状态变化；
- 区分**公开关系（`public`）与隐藏/真实关系（`secret`）**——写悬疑/权谋/暗线小说时极有用（例如“明面：温厚上司；暗里：灰面棋手”），并且必须带 `revealChapter` 才能防止前端滑块与 `context:pack` 提前剧透！

### 2.2 字段示例（以《黑潮审计局》为例）

```json
{
  "schemaVersion": 1,
  "relationTypes": [
    "family",
    "ally",
    "partner",
    "mentor",
    "superior",
    "subordinate",
    "rival",
    "enemy",
    "creditor",
    "secret_link",
    "member_of"
  ],
  "relations": [
    {
      "id": "rel_roland_evelyn",
      "from": "罗兰·维克",
      "fromType": "character",
      "to": "伊芙琳·哈洛",
      "toType": "character",
      "directed": false,
      "summary": "互相防备的账目合作者，逐步走向交付后背",
      "history": [
        {
          "chapter": 4,
          "relationType": "rival",
          "label": "戒备合作",
          "attitude": "cautious",
          "strength": 2,
          "visibility": "public",
          "triggerEventId": "evt_case01_dock_seal",
          "evidence": "罗兰查出湿衣副印系旧印被盗，两人因哈洛航运旧账互探底细",
          "status": "active"
        },
        {
          "chapter": 12,
          "relationType": "ally",
          "label": "初步互信",
          "attitude": "warming",
          "strength": 3,
          "visibility": "public",
          "triggerEventId": "evt_case01_close",
          "evidence": "湿衣代签案结案后，伊芙琳克制递出热茶",
          "status": "active"
        },
        {
          "chapter": 25,
          "relationType": "ally",
          "label": "默契搭档兼微有隔阂",
          "attitude": "tense_trust",
          "strength": 3,
          "visibility": "public",
          "evidence": "撞见薇拉掸灰产生克制醋意，同时罗兰隐瞒红笔永久代价",
          "status": "active"
        }
      ]
    },
    {
      "id": "rel_roland_arthur",
      "from": "罗兰·维克",
      "fromType": "character",
      "to": "亚瑟·格兰特",
      "toType": "character",
      "directed": true,
      "summary": "上下级；背后藏有上一代残缺抵押人暗线",
      "history": [
        {
          "chapter": 2,
          "relationType": "superior",
          "label": "赏识与提醒",
          "attitude": "polite",
          "strength": 2,
          "visibility": "public",
          "evidence": "批准罗兰查案，温和提醒勿落人口实",
          "status": "active"
        },
        {
          "chapter": 400,
          "relationType": "mentor",
          "label": "逼进死局的引路人",
          "attitude": "complex",
          "strength": 5,
          "visibility": "secret",
          "revealChapter": 400,
          "evidence": "仅作作者内部锚点，第 400 章前严禁对前端滑块与 context:pack 暴露",
          "status": "planned"
        }
      ]
    }
  ]
}
```

### 2.3 关键字段约束
- `fromType` / `toType`：`character | faction | item | location`（先覆盖人物与势力，保留扩展位）。
- `directed`：`true` 表示有向（画箭头，如 `superior` / `creditor` / `mentor`）；`false` 表示双向对等（如 `family` / `ally`）。
- `strength`：`1`（弱交集）～ `5`（生死绑死），前端直接映射线宽。
- `attitude`：自由短词或枚举（如 `hostile / cautious / neutral / polite / warming / tense_trust / loyal / broken`），前端映射颜色语义（敌对红、戒备橙、中性灰、盟友青/绿、情感暖金、隐藏紫虚线）。
- `visibility`：`public`（当前已暴露）| `secret`（暗线关系）。当 `maxChapter < (revealChapter ?? chapter)` 或 `status === 'planned'` 时，**时序围栏强制过滤，严禁剧透**。
- `status`：`planned | active | strained | dormant | severed | resolved`（如角色决裂记 `severed`，亡故后关系保留并标 `dormant` 或 `resolved`）。
- `triggerEventId`：可选，指向 `08-事件与案件账本.json` 中触发这次关系变化的事件 ID。

### 2.4 时序切片算法（给 `context:pack` 和前端滑块共用）
```js
// 只保留 chapter <= targetMaxChapter 且未触发剧透围栏的最新一条快照
function sliceRelationsAt(ledger, maxChapter, { includeExclusive = false, includeSecrets = false } = {}) {
  // context:pack 传 includeExclusive=true (< N)；前端滑块传 false (<= N)
}
```
- **彻底解决“上一章刚决裂，下一章又勾肩搭背”**：`context:pack` 会把当章出场角色两两之间在 `< N` 章的最新关系快照直接打包进去。

---

## 三、`08-事件与案件账本.json` Schema 设计

### 3.1 核心建模思路
- 解决“事件没有独立节点”的痛点：用稳定的 `id` 给每个**案件 / 弧级大事件 / 关键转折 / 揭秘节点**建档案；
- **两层粒度，禁止把每章日常流水全塞进来**：
  - `case` / `arc`（父级容器节点，如「案一：湿衣代签案」「案二：停摆的银表」——在 `Cytoscape.js` 中直接渲染为 **Compound 复合分组框**！）；
  - `incident` / `turning_point` / `revelation` / `ritual`（核心事件节点，挂在 `parentEventId` 底下，形成清晰的双层结构）。
- 用 `links[]`（或 `causes / follows / resolves`）明确描述**事件之间的因果与演进边**，让前端能一键画出“案一湿印泥线 → 案二红灯当铺旧账 → 案四假保单空壳网”的真相拓扑。

### 3.2 字段示例（以《黑潮审计局》为例）

```json
{
  "schemaVersion": 1,
  "events": [
    {
      "id": "evt_case01",
      "title": "案一：湿衣代签案",
      "kind": "case",
      "parentEventId": null,
      "volume": 1,
      "startChapter": 1,
      "endChapter": 12,
      "status": "resolved",
      "visibility": "public",
      "summary": "溺死三天的搬运工签下抵屋契，底栏盖着哈洛航运湿红副印。",
      "participants": [
        { "name": "罗兰·维克", "role": "investigator" },
        { "name": "巴顿·莫尔", "role": "partner" },
        { "name": "伊芙琳·哈洛", "role": "suspect_to_ally" },
        { "name": "费利克斯·温恩", "role": "forensic" }
      ],
      "factions": ["黑潮审计局", "港务公证行", "哈洛航运"],
      "locations": ["老锚码头", "灰榆区东侧停尸房", "四号潮坞"],
      "items": ["盲眼海藻灰", "红笔与原始坏账"],
      "foreshadowIds": ["fs_01", "fs_02", "fs_07", "fs_09"],
      "causalLinks": []
    },
    {
      "id": "evt_case01_first_red_pen",
      "title": "停尸房首战动红笔",
      "kind": "turning_point",
      "parentEventId": "evt_case01",
      "volume": 1,
      "startChapter": 10,
      "endChapter": 10,
      "status": "resolved",
      "visibility": "public",
      "summary": "溺尸起身销毁底页，罗兰首次划掉副款并付出耳鸣失聪代价。",
      "participants": [
        { "name": "罗兰·维克", "role": "actor" },
        { "name": "费利克斯·温恩", "role": "witness" }
      ],
      "factions": [],
      "locations": ["灰榆区东侧停尸房"],
      "items": ["红笔与原始坏账"],
      "foreshadowIds": ["fs_02"],
      "causalLinks": [
        { "targetId": "evt_case02", "type": "leads_to", "note": "引出湿印泥与红纸角追查" }
      ]
    },
    {
      "id": "evt_case02",
      "title": "案二：停摆的银表",
      "kind": "case",
      "parentEventId": null,
      "volume": 1,
      "startChapter": 13,
      "endChapter": 25,
      "status": "resolved",
      "visibility": "public",
      "summary": "红灯当铺二楼借铺寄当摊押未来三天，罗兰钓鱼反咬触发折息当钟反噬。",
      "participants": [
        { "name": "罗兰·维克", "role": "investigator" },
        { "name": "薇拉·克罗斯", "role": "broker" },
        { "name": "伊芙琳·哈洛", "role": "ally" },
        { "name": "费利克斯·温恩", "role": "forensic" }
      ],
      "factions": ["红灯当铺"],
      "locations": ["红灯当铺巷"],
      "items": ["折息当钟", "红笔与原始坏账"],
      "foreshadowIds": ["fs_03", "fs_04", "fs_07"],
      "causalLinks": [
        { "targetId": "evt_case01", "type": "follows", "note": "顺着父亲典当票与湿印泥残痕切入" }
      ]
    }
  ]
}
```

### 3.3 关键字段约束
- `kind`：`case`（案件/主线单元）| `arc`（剧情弧）| `incident`（冲突事件）| `turning_point`（重大转折/代价支付）| `revelation`（关键揭秘/反转）| `ritual`（晋阶/终局仪式）。
- `status`：`planned | active | resolved | dropped`。
- `visibility`：`public | secret`（与 `revealChapter` 配合防剧透）。
- `causalLinks[].type`：`leads_to`（引出）| `causes`（导致）| `follows`（承接）| `contradicts`（推翻/反转）| `resolves`（解决）| `parallel`（并行交织）。
- **引文与不重复原则**：`summary` 控制在 1～2 句核心定位，绝不复制 `99-章节摘要.md` 或 `vol-01-prep.md` 大段内容；细节仍通过 `startChapter` / `endChapter` 跳转原文或摘要查看。

---

## 四、与现有防偏移流水线打通

| 现有脚本/流程 | 增强内容 | 兼容策略 |
| :--- | :--- | :--- |
| **`scripts/writing/studio_project.mjs`** | 新书初始化自动生成空的 `07-人物关系账本.json` 与 `08-事件与案件账本.json`（含 `schemaVersion: 1` 注释说明与空数组） | 仅影响新建作品，不碰老书 |
| **`scripts/writing/context_pack.mjs`** | 新增只读输出两个轻量字段：<br>• `characterRelations`：`< N` 章、仅涉及当章 `characters` 且 `visibility !== 'secret'`（或已过 `revealChapter`）的最新关系快照；<br>• `activeEvents`：`startChapter < N` 且 `status === 'active'`（或近 10 章刚 `resolved`）的事件节点及直接因果链。 | 文件不存在时返回 `[]`，零报错 |
| **`scripts/writing/lint_wiki.mjs`** | 新增可选结构校验（或独立 `check_graph_ledgers.mjs` 复用到 `lint`）：<br>• 检查 `07`、`08` 引用的角色/势力/物品/地点是否出现在 `wiki/` 或 `00-人物档案.md`；<br>• 检查 `07.history[].triggerEventId`、`08.parentEventId`、`08.causalLinks[].targetId` 无断链、无自环；<br>• 检查 `08.foreshadowIds` 均存在于 `04-伏笔账本.json`；<br>• 扫描禁用别名（复用 `06-硬数字与规则表.json`）。 | 缺失 `07`/`08` 时直接跳过不报错 |
| **`scripts/writing/check_settlement.mjs`** | 定稿结账时，若存在 `07`/`08`，校验 schema 合法性与引用完整性（`warning` 起步，可选 `--strict-graph` 转 `error`） | 向后兼容所有既有书稿 |
| **创作 SOP（`AGENTS.md` / `novel-ci-runner`）** | 仅在**关系发生实质变化**或**案件/关键事件开启、转折、收尾**时顺手更新 `07`/`08`（严禁机械地每章硬填一条无意义记录！） | 草稿未定稿前严禁写入 |

---

## 五、后端只读聚合接口契约（`studio-addon.mjs`）

### 5.1 请求
```http
GET /api/studio/projects/:projectId/graph?maxChapter=68&layers=character,faction,event,foreshadow,item&includeCooccur=0&includeWikiLinks=1&includeSecrets=0
```

- `maxChapter`：正整数（默认取全书最新已定稿章号），**强制执行时序围栏**；
- `layers`：逗号分隔图层过滤（`character | faction | event | foreshadow | item | location | chapter`）；
- `includeCooccur`：当 `07` 稀疏或旧书没有 `07` 时，自动由 `02-写作计划.json` 的 `characters[]` 推导同场共现虚线边；
- `includeWikiLinks`：是否叠加 `wiki/**/*.md` 的 `[[双链]]` 关联边（`lint_wiki.mjs` 同源解析逻辑）；
- `includeSecrets`：默认 `0`（防剧透）；仅当作者在前端显式勾选「上帝视角（含暗线剧透）」时设为 `1`。

### 5.2 统一返回格式（与渲染库解耦！）

```json
{
  "projectId": "...",
  "maxChapter": 68,
  "latestChapter": 68,
  "sources": {
    "hasRelationsLedger": true,
    "hasEventsLedger": true,
    "hasWiki": true,
    "hasForeshadow": true,
    "fallbackMode": false
  },
  "stats": {
    "nodeCount": 36,
    "edgeCount": 64,
    "characterCount": 14,
    "eventCount": 8,
    "foreshadowCount": 10
  },
  "nodes": [
    {
      "id": "char:罗兰·维克",
      "label": "罗兰·维克",
      "type": "character",
      "parent": "faction:黑潮审计局",
      "avatarUrl": "/api/studio/projects/.../avatars/罗兰·维克",
      "status": "active",
      "tier": "core",
      "firstChapter": 1,
      "meta": { "role": "...", "appearances": 68, "source": "wiki/characters/罗兰·维克.md" }
    }
  ],
  "edges": [
    {
      "id": "rel:rel_roland_evelyn",
      "source": "char:罗兰·维克",
      "target": "char:伊芙琳·哈洛",
      "kind": "relation",
      "relationType": "ally",
      "label": "默契搭档兼微有隔阂",
      "attitude": "tense_trust",
      "strength": 3,
      "directed": false,
      "visibility": "public",
      "sinceChapter": 4,
      "history": []
    }
  ]
}
```

> **设计亮点**：后端输出库无关的 `{ nodes, edges, stats, sources }`，将来无论把渲染库从 `Cytoscape.js` 换成 `force-graph` 或其他引擎，后端 **一行代码都不用动**。

---

## 六、前端交互与 UI 详细设计（`Cytoscape.js` + LightRAG 浮层美学）

> **最终拍板**：底层引擎采用 **`Cytoscape.js`（MIT，单文件 UMD 放入 `web/vendor/`）**；视觉布局与交互手感**净室借鉴 LightRAG（`lightrag_webui`）的优秀设计**，但**不引入** React / Vite / Tailwind / Sigma.js 重型构建链。

### 6.1 为什么借鉴 LightRAG 的交互，却不照搬它的 Sigma.js 栈？
经源码核查本机 `/Users/lijiaxin/PyCharmMiscProject/LightRAG/lightrag_webui`：
- LightRAG 采用 `Sigma.js v3 + Graphology + @react-sigma/* + @sigma/node-border + @sigma/edge-curve`（React 19 + Vite + Tailwind），核心目标是扛 **73k 节点**超大规模知识库（代码里大量做了 `Barnes-Hut`、Web Worker 预算停机、`hideEdgesOnMove`、`EDGE_PERF_LIMIT` 阈值降级）。
- 为了扛 7 万节点，LightRAG 做出了多项**不适合小说人物关系图谱**的取舍：默认关闭边点击拾取（`enableEdgeEvents`）、默认关闭边标签文字（`renderEdgeLabels`）、无原生节点头像、无势力/案件复合分组框。
- 小说单本书核心图谱通常为 **50～500 节点**，正好是 `Cytoscape.js` 的甜点区：天生开启边点击、曲线箭头与边标签、原生支持圆形头像 `background-image` + 彩色描边外环、原生支持复合分组框（Compound Nodes）框选势力/案件，且零构建离线跑。

### 6.2 净室借鉴自 LightRAG 的 6 项核心体验规范
1. **全屏沉浸画布 + 四角浮层毛玻璃工具栏（Floating Glass HUD）**：
   - 画布铺满 `ledger → 关系图谱` 主视图区域，不堆厚重顶部表单；
   - **左上浮层**：节点类型筛选标签胶囊（人物 / 势力 / 事件 / 伏笔 / 遗物）+ 搜人/搜事件模糊定位下拉框；
   - **左下浮层**：竖排圆角毛玻璃控制胶囊（布局切换 / 放大 / 缩小 / 适应画布 / 全屏 / 图例开关 / 显示设置）；
   - **右上浮层**：**平时隐藏，点中节点或连线才滑出/浮现的紧凑详情抽屉**，绝不长期挤占画布；
   - **右下浮层**：可收起图例（节点类型形状 + 连线语义色）；
   - **底部居中窄条**：防剧透时间滑块 `截至第 [N] 章`（默认最新已定稿章）+ `上帝视角（含暗线）` 勾选开关（默认关）。
2. **描边外环 + 圆形头像 + 曲线箭头**：
   - **人物节点**：直接复用现有 `/api/studio/projects/:id/avatars/:name` 作为圆形 `background-image`，外圈配随阵营/阶位/重要度变化的干净描边外环（核心主角更粗、无头像时自动退化为首字 monogram + 主题色底）；
   - **其他节点语义造型**：势力/案件为半透明圆角复合分组框（Compound Node），事件/转折为圆角矩形，伏笔为菱形，遗物/规则为六边形或小圆环；
   - **连线样式**：统一使用 `curve-style: bezier`（优雅弯线，多条平行关系不重叠）+ 清晰箭头（`directed: true` 时显示 `triangle` 箭头）+ 精简短标签（仅在聚焦/放大或开启“边标签”时清晰展示，避免满屏文字糊成一团）。
3. **1 / 2 / 3 度邻域 BFS 聚焦 + 无关元素淡化**：
   - 悬停或选中任意节点时，预计算一次 `exploreDepth`（可选 `1` / `2` / `3` 度）邻域 `Set`（借鉴 LightRAG `GraphControl.tsx` 的性能优化思路：不在遍历回调里反复查邻居数组）；
   - 邻域内节点与连线保持全亮度并轻微放大/加粗描边；其余无关节点与连线瞬间降透明退后（`opacity: 0.16`），像探照灯一样聚焦目标人际圈与事件链。
4. **连线粗细按权重开根号平滑缩放**：
   - 关系强度 `strength`（1～5）或共现权重按 `minWidth + (maxWidth - minWidth) * Math.sqrt((w - min) / range)` 平滑映射，防止强关系粗得刺眼、弱关系细得看不见。
5. **零打架拖拽 + 初始布局算完即停**：
   - 拖拽单个节点时独立更新节点位置，绝不触发画布平移；
   - 初始打开时执行力导布局（优先内置 `cose` 或后续按需补 `fcose`），设定合理迭代预算并**算稳即停机**，避免每次切回 Tab 都看节点抖个不停；
   - **切换深浅色主题时仅更新样式表颜色，绝不重跑布局打乱坐标**（直接吸取 LightRAG `laidOutGraphRef` 的经验）。
6. **深浅色主题自适应配色**：
   - 复用书房现有的主题状态（`appearance-toggle`），为亮/暗两套主题分别定义画布背景、节点文字色、外环描边色、浮层毛玻璃底色与连线默认色；
   - **关系语义色板**（亮/暗双模式保持可读对比度）：
     - `family`（亲情/血缘）：暖金色实线
     - `ally` / `partner`（盟友/搭档）：青绿色实线
     - `mentor` / `superior` / `subordinate`（师徒/上下级）：靛蓝色有向实线
     - `rival`（竞争/戒备合作）：琥珀橙实线
     - `enemy`（敌对/死敌）：绯红色实线
     - `creditor`（债权/抵押）：暗铜色有向虚线
     - `secret_link` / `visibility: secret`（暗线关系）：紫罗兰虚线（仅在 `revealChapter <= maxChapter` 或开启上帝视角时显示）
     - `cooccur`（无 `07` 标注的章节共现降级边）：中性浅灰细虚线
     - 事件因果 `causalLinks`：`leads_to`/`causes` 用主色有向箭头，`contradicts`（反转/推翻）用红橙双点划线，`resolves` 用绿色箭头。

### 6.3 入口与布局切换
1. **入口位置**：现有 `ledger` 视图增加第 5 个子 Tab：**`关系图谱`（`graph`）**（与 `characters / plot / rules / wiki` 并列）。
2. **布局模式（左下胶囊切换）**：
   - `关系力导向`（默认，`cose`）：按连接紧密度自然成簇，适合看人物关系网与派系亲疏；
   - `事件因果分层`（`breadthfirst` / `concentric`）：突出案件与转折事件的前后因果链路；
   - `核心群像环形`（`circle` / `concentric`）：按出场频次/度数把核心主角放中心、配角环绕外圈。
3. **辅助交互**：
   - 搜索定位并平滑 `fit / animate` 镜头飞到目标节点；
   - 选中节点时可一键切换 `1 / 2 / 3 度` 探索深度，或点击「两点路径」查两人最短关系链（复用 Cytoscape.js 内置 `dijkstra` / `aStar`）；
   - 一键导出高清 PNG（复用 Cytoscape.js 原生 `cy.png()`，方便作者存档或发设定集）。

### 6.4 右侧只读详情抽屉（点击触发）
- **点击人物节点**：头像 + 身份/阶位/状态徽标 + 当前 `maxChapter` 切片下的硬事实（来自 `05`，含地点/已知/误解/现金弹药）+ 直连关系列表（点击任意对方可跳转聚焦）+ 参与事件列表 + 「打开 Wiki / 人物卡」按钮；
- **点击关系连线**：双方头像与名称 + 当前状态 + **关系演变时间轴**（纵向渲染 `history[]` 中 `<= maxChapter` 的每一次转折，如 `第 4 章 戒备合作 → 第 12 章 初步互信 → 第 25 章 默契搭档`），点击 `triggerEventId` 直接跳到触发事件；
- **点击事件节点**：事件类型/状态/起止章 + 1～2 句核心摘要 + 参演角色与职责列表 + 关联伏笔（联动 `revealPlan` 台阶）+ 上下游因果链 + 点击章号直跳正文阅读器；
- **点击伏笔节点**：埋设章 / 最后提及章 / 沉寂预警 / `revealPlan` 暴露阶梯。

### 6.5 降级提示与离线合规
- **老书自动降级**：若当前作品尚无 `07`/`08` 账本，画布顶部显示轻量胶囊提示：“当前作品未建立 `07/08` 结构化账本，已自动使用 `wiki 双链 + 章节共现 + 伏笔` 生成基础图谱。”
- **离线单文件合规**：从官方 npm 包取出 `cytoscape.min.js`（UMD 浏览器发行版）及 `LICENSE` 放入 `.agents/skills/chinese-novelist/scripts/visual/web/vendor/`，在 `web/index.html` 加 `<script defer src="/vendor/cytoscape.min.js"></script>`，并把版本号、来源与 SHA-256 完整登记到 `THIRD_PARTY.md`（与现有 `markdown-it`、`DOMPurify` 做法完全一致）。

---

## 七、Graph 可视化开源库调研与链接（供对比选型）

全部已核实官方站点、GitHub 仓库、示例与协议；均支持浏览器直接引入，可配合本项目 `web/vendor/` 零构建架构：

### 7.1 候选库总览

| 库名 | 协议 / 渲染 | 体积（gzip 参考） | 官网 | GitHub | 在线示例 / Showcase | 适合本项目吗？ |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Cytoscape.js** *(首推)* | **MIT** / Canvas 2D | ~140–150 KB | https://js.cytoscape.org/ | https://github.com/cytoscape/cytoscape.js | https://github.com/cytoscape/cytoscape.js-demos （官网文档内嵌可交互 Demo） | **最契合**：原生 Compound 复合分组框（直接框势力/案件）+ 内置最短路径/几度邻居算法 + 圆形头像背景 + UMD 离线友好 |
| **force-graph** (`vasturiano`) | **MIT** / Canvas 2D + `d3-force` | **~56 KB** | —（GitHub 为主） | https://github.com/vasturiano/force-graph （3D 版：https://github.com/vasturiano/3d-force-graph ） | https://vasturiano.github.io/force-graph/example/basic/ | **轻量备选**：手感极丝滑、包极小、粒子流动边好看；但无原生复合分组框和图论算法，头像/边字需写一点 Canvas 回调 |
| **vis-network** | **MIT / Apache-2.0 双协议** / Canvas 2D | ~135–140 KB | https://visjs.org/ | https://github.com/visjs/vis-network | https://visjs.github.io/vis-network/examples/ | 上手最快，层级树开箱即用；但 API 偏老、样式现代感弱、节点上千后易卡 |
| **Sigma.js + Graphology** | MIT / WebGL 2 | 双包中等 | https://www.sigmajs.org/ | https://github.com/jacomyal/sigma.js | https://www.sigmajs.org/storybook （文档示例：https://www.sigmajs.org/docs/examples ） | 强在数万～十万节点大数据；小说几百节点用它是杀鸡用牛刀，且无原生复合分组框 |
| **AntV G6 v5** | **MIT** / Canvas / WebGL / SVG | 较重（精简核心目标 ~120 KB brotli，全量更大） | https://g6.antv.antgroup.com/ | https://github.com/antvis/G6 | https://g6.antv.antgroup.com/en/examples | 功能最豪华（Combo/树/鱼眼/小地图/动画），但对零构建原生项目来说包偏重、API 配置面大 |
| **Apache ECharts (Graph)** | **Apache-2.0** / Canvas / SVG | 重（图表全家桶） | https://echarts.apache.org/ | https://github.com/apache/echarts | https://echarts.apache.org/examples/en/index.html （示例源码：https://github.com/apache/echarts-examples ） | 只画一个关系图太臃肿；仅适合以后同时要做多维度统计报表时顺带复用 |

### 7.2 各库典型作品 / 应用场景参考
- **Cytoscape.js**：生物分子互作网络、社交网络社区分析、云服务依赖图、交通路网（官方经典示例 Tokyo Railway Network）、欺诈/威胁情报关系追踪；入门教程见 https://blog.js.cytoscape.org/tutorials/ 。
- **force-graph**：知识图谱/笔记双链星图、引用关系网、带流动方向粒子的依赖拓扑；另有 React 包装 https://github.com/vasturiano/react-force-graph 。
- **vis-network**：后台管理系统的组织架构图、简单聚类关系图、拓扑草图。
- **Sigma.js + Graphology**：超大规模学术引文网、文本嵌入点云、大型社交图谱（搭配 https://graphology.github.io/ 做图算法）。
- **AntV G6 v5**：金融风控关联图、企业股权穿透图、血缘分析与大型关系探索工作台。
- **Apache ECharts**：综合 BI 仪表盘里的轻量关系子图；社区生态精选见 https://github.com/ecomfe/awesome-echarts 。

> **最终选型结论（已拍板）**：
> - 底层渲染引擎：**`Cytoscape.js`（MIT，单文件 UMD 放入 `web/vendor/`）** —— 完美契合 50～500 节点规模下的圆形头像、势力/案件复合分组框、默认可点曲线箭头与边标签、内置最短路径与图算法、离线零构建。
> - 交互与视觉模板：**净室借鉴 LightRAG** 的四角浮层毛玻璃 HUD、`1~3` 度邻域 BFS 高亮聚焦、开根号边宽缩放、主题切换不重算布局等细节（详见第六节）。
> - 合规溯源：接入时将 `cytoscape.min.js` 及 `LICENSE` 登记进 `.agents/skills/chinese-novelist/scripts/visual/THIRD_PARTY.md`。

---

## 八、分批实施计划与验收标准

### Batch 1：数据模型与防漂移底座
- 新增轻量校验工具（可独立 `scripts/writing/check_graph_ledgers.mjs` 或并入 `lint_wiki.mjs`）：校验 `07`、`08` 的 schema、引用存在性（角色/势力/事件/伏笔）、无自环、禁用别名冲突、`revealChapter` 合法性；
- 更新 `scripts/writing/studio_project.mjs`：新书默认生成空的 `07-人物关系账本.json` 和 `08-事件与案件账本.json`；
- 更新 `scripts/writing/context_pack.mjs`：按 `< N` 与 `revealChapter` 围栏输出 `characterRelations` 与 `activeEvents`；
- 更新 `scripts/writing/check_settlement.mjs`：若存在 `07`/`08` 则顺带校验（默认 warning，支持 `--strict-graph`）；
- 更新 `scripts/tests/` 单测覆盖：时序围栏防剧透、关系演变取最新快照、事件因果断链检测、无 `07`/`08` 旧书零报错。
- **验收**：`npm run test:studio`、`npm run test:writing`、`npm run test:visual` 全绿。

### Batch 2：聚合接口与 `Cytoscape.js` 浮层图谱 MVP
- 在 `studio-addon.mjs` 新增只读路由 `GET /api/studio/projects/:id/graph`，输出库无关 `{ nodes, edges, stats, sources }`，支持无 `07/08` 旧书自动降级；
- 将 `cytoscape.min.js`（UMD）及 `LICENSE` 放入 `web/vendor/` 并登记 `THIRD_PARTY.md`（含版本、来源 URL、SHA-256）；
- 在 `studio.js` / `studio.css` 挂载 `ledger → 关系图谱` 子页，落地 6.2～6.4 节全部核心交互（四角浮层毛玻璃 HUD、圆形头像+外环、复合分组框、时间滑块防剧透、`1/2/3` 度邻域聚焦、节点/关系演变/事件因果抽屉、深浅色主题不重算布局、导出 PNG、联动跳转 Wiki/正文/伏笔）；
- 补充 `studio-addon` 路由单测与安全/防剧透测试（确认 `includeSecrets=0` 时绝不泄露未来暗线）。
- **验收**：无外部网络离线可渲染；拖动时间滑块时未来关系/未来事件/暗线关系均正确隐藏；深浅色切换坐标保持稳定；头像、边点击与演变时间轴均可用。

### Batch 3：实盘迁移与文档收口
- 以 `books/黑潮审计局/` 第 1 卷前 68 章为试点，回填 `07-人物关系账本.json` 与 `08-事件与案件账本.json`（不修改任何正文与已锁章）；
- 跑 `check:settlement --all-finalized` 与 `lint:wiki` 验证零冲突；
- 同步 `AGENTS.md`、`.agents/skills/novel-ci-runner/SKILL.md` 的结账时机说明（仅关系变化或事件开合时更新）。
