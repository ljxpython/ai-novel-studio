# 异步对话信箱（`dialogues.json`）与远端部署规划

> 适用项目：`/Users/lijiaxin/PyCharmMiscProject/ai-novel-studio`  
> 目标：在不接入外部 LLM API Key、不伪造实时假聊天的前提下，实现 **「前端随时留言 → 本地/远端 JSON 持久化 → Antigravity / Claude Code / Codex 读取讨论并写回」** 的完整闭环。

---

## 一、核心设计原则

1. **真实异步协作，不假装实时注入**：编程 Agent（Antigravity、Claude Code、Codex）不提供外部网页直推消息到当前会话的接口，因此以 `books/<书名>/dialogues.json` 作为双方共享的单一事实源。
2. **一协议通吃本地与远端**：本地开发直接读写磁盘 JSON；未来部署到远端服务器后，只要终端 AI 在服务器侧运行或通过 Git / rsync / API 同步同一份 `dialogues.json`，工作流零改动。
3. **写操作原子化**：所有落盘均通过 `writeJsonAtomic`（临时文件 + rename 原子替换），避免手机/网页留言与终端 AI 回写并发时损坏 JSON。
4. **对话与执行解耦**：讨论留在 `dialogues.json`，确认要动手的事项一键转为 `inbox.json` 任务清单，避免未拍板的想法被批量脚本误执行。

---

## 二、`dialogues.json` 数据契约

```json
{
  "schemaVersion": 1,
  "threads": [
    {
      "id": "th_1735123456_abcd",
      "title": "第 2 章节奏是不是有点慢？",
      "chapterNumber": 2,
      "excerpt": "清晨六点，林澈先到了旧货街拐角。",
      "status": "open",
      "createdAt": "2026-12-25T11:10:00.000Z",
      "updatedAt": "2026-12-25T11:12:00.000Z",
      "messages": [
        {
          "id": "msg_1",
          "role": "user",
          "author": "作者",
          "content": "我觉得前面铺垫略长，要不要直接撞见前任嘲讽？",
          "status": "unread",
          "createdAt": "2026-12-25T11:10:00.000Z"
        },
        {
          "id": "msg_2",
          "role": "agent",
          "author": "Antigravity",
          "content": "同意。建议砍掉心理过渡，第二段直接切入冲突。",
          "status": "replied",
          "createdAt": "2026-12-25T11:12:00.000Z"
        }
      ]
    }
  ]
}
```

### 字段与状态机

- **话题状态 `thread.status`**：`open`（进行中） | `resolved`（已完结归档）
- **消息状态 `message.status`**：
  - 用户发出：`unread`（待 Agent 阅读分析）
  - Agent 读取并回复后：原用户消息更新为 `replied`，新写入的 Agent 消息标记 `replied`
  - 完结归档：话题下未读消息统一收束为 `resolved`
- **关联上下文**：`chapterNumber`（可选）与 `excerpt`（原句引用，可选），便于 Agent 读取时直接定位正文。

---

## 三、HTTP 接口契约（`studio-addon.mjs`）

所有写接口均强制校验 `X-Workbench-Token`。

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/studio/projects/:id/dialogues` | 返回 `{ schemaVersion, threads, unreadCount, openThreads }` |
| `POST /api/studio/projects/:id/dialogues` | 按 `action` 分发：`new-thread`、`reply`、`resolve-thread`、`delete-thread`、`to-inbox`（一键转入 `inbox.json`） |

`GET /api/studio/projects/:id/status` 同步返回 `unreadDialogues`，供顶部 `协作` 导航页签展示总计未处理数（`pendingTasks + unreadDialogues`）。

---

## 四、前端信息架构（「墨格案头」风格）

- 顶部主导航将 **`待办`** 升级为 **`协作`**（保持 6 个主标签不拥挤）。
- **`协作`** 页内提供两个二级细线页签：
  - **`留言对话`**（默认）：左侧话题列表（新建话题、状态筛选、未读朱砂微点）+ 右侧对称对话流（引用原句、继续留言、一键转为任务清单、标完结/删除、一键复制「读取留言」指令）。
  - **`任务清单`**：原有 `inbox.json` 批量任务队列完整保留。

---

## 五、Agent 协作约定

当用户在 Antigravity / Claude Code / Codex 中说出「看下前端留言」「同步对话」或粘贴复制的指令时：

1. 读取 `books/<书名>/dialogues.json`，筛出所有包含 `status: "unread"` 消息的 `open` 话题。
2. 若话题绑定了 `chapterNumber`，同步读取对应章节与相关账本上下文，在对话中与用户一起分析、给方案。
3. 达成结论或完成分析后，将 Agent 回复追加到对应 `thread.messages`（`role: "agent"`，`author` 填当前工具名），并将已读的用户消息状态改为 `"replied"`。
4. 若用户明确要求改动正文，先走 `write_guard.mjs` 检查锁定与 `content_hash`，再按确认方案修改。

---

## 六、远端服务器部署规划（后续阶段）

当前服务端默认监听 `127.0.0.1:5112` 并校检本机 `Host` 头，适合单机安全运行。后续上远端服务器时按优先级选型：

1. **首选（零公网暴露，零鉴权改造）**：远端服务器保持 `127.0.0.1:5112`，通过 **Tailscale / WireGuard** 或 **SSH 端口转发**（`ssh -L 5112:127.0.0.1:5112 user@server`）访问。
2. **备选（公网 HTTPS 域名）**：前置 **Caddy / Nginx** 提供 HTTPS，配合持久环境变量 Bearer Token 与 `ALLOWED_HOSTS` 白名单，严禁裸奔监听 `0.0.0.0`。
3. **多端同步与备份**：
   - 将 `books/` 纳入私有 Git 仓库，定期 commit，天然兼顾版本历史与远端/本地双向同步。
   - 若手机写留言与终端 AI 同时写文件，以 `writeJsonAtomic` 防止半截文件损坏，并在写入前重新读取最新 JSON。
