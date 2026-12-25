# Graduate OS V1.0 开发计划与文件变更清单

> **V1.1 更新（2026-12-03）**：科研卡点急诊室已实现，模块状态从 `planned` 升级为 `completed`；新增 `triage` / `create-tasks` API 与卡点诊断页面。本文件保留 V1.0 计划的历史内容，最新实现记录见 `docs/V1.1-TRIAGE.md`。
>
> **V1.2 更新（2026-12-04）**：AI选题论证委员会已实现，模块状态从 `in-development` 升级为 `completed`；新增 `topic-committee` API 与五角色论证页面。最新实现记录见 `docs/V1.2-COMMITTEE.md`。
>
> **V1.3 更新（2026-12-04）**：学术思想碰撞室已实现，模块状态从 `in-development` 升级为 `completed`；新增 `thought-collision` API 与三角色碰撞页面。四个模块现已全部具备真实能力。最新实现记录见 `docs/V1.3-COLLISION.md`。
>
> **V1.4 更新（2026-12-08）**：新增文档上传与按模块角色分析，支持 DOCX 正文提取；新增 `upload-document` / `list-documents` / `analyze-document` API。最新实现记录见 `docs/V1.4-DOCUMENTS.md`。

## 1. 现状检查结论

- 既有插件 `@grad-os/gradmeeting` 已安装并启用（`include:gradmeeting`，`fiberPhase: active`）。
- 组会 API `POST /api/gradmeeting` 在 `http://127.0.0.1:52094` 正常返回 `provider=deepseek-account`、`model=deepseek-flash`、工作区为 `default-workspace`。
- 组会数据目录 `.grad-os/gradmeeting` 含 1 个会话、3 个报告文件；不删除、不覆盖。
- 已有 Skill `grad-meeting-simulator` 保留；本次不重建同名插件。
- 修改前已备份：
  - 插件文件：`.grad-os/_backups/gradmeeting-pre-v1-20261130-211408/plugin`
  - 组会数据：`.grad-os/_backups/gradmeeting-pre-v1-20261130-211408/data`
  - `client.js` SHA256 已校验一致。

## 2. 总体方案

新增独立 bundle `@grad-os/graduate-os`，不合并、不改写组会插件。主工作台与组会插件通过以下方式协作：

1. **只读调用组会 API**：主工作台读取 `/api/gradmeeting` 的 `status` 与 `list`，展示最近组会。
2. **打开已有界面**：组会插件增加一个向后兼容的全局桥接 `window.__GRAD_OS_BRIDGE__.openGradMeeting()`，并同时监听 `grados:open-gradmeeting` 事件。主工作台优先调用桥接，不存在时提示刷新页面。
3. **报告归档**：用户在主工作台点击「归入当前项目」时，主工作台用 `load` 读取组会报告，再写入自己的项目档案（新增记录，不修改组会数据）。

主工作台数据独立存放于 `<工作区>/.grad-os/graduate-os/state.json`，与 `.grad-os/gradmeeting` 完全分离。

## 3. 数据模型（统一项目 ID）

```json
{
  "version": 1,
  "updatedAt": 1790000000000,
  "activeProjectId": "proj-...",
  "projects": [
    {
      "id": "proj-...",
      "title": "研究项目名称",
      "field": "研究领域",
      "stage": "选题|开题|中期|论文|其他",
      "description": "项目说明",
      "status": "active|paused|completed",
      "createdAt": 1790000000000,
      "updatedAt": 1790000000000
    }
  ],
  "tasks": [
    {
      "id": "task-...",
      "projectId": "proj-...",
      "title": "任务标题",
      "detail": "任务说明",
      "status": "todo|doing|done",
      "dueDate": "可选日期文本",
      "sourceModule": "meeting|triage|topic-committee|thought-collision|growth|manual",
      "createdAt": 1790000000000,
      "updatedAt": 1790000000000
    }
  ],
  "entries": [
    {
      "id": "entry-...",
      "projectId": "proj-...",
      "type": "question|report|decision|outcome|review",
      "title": "记录标题",
      "content": "记录正文",
      "module": "meeting|triage|topic-committee|thought-collision|growth|manual",
      "sourceRef": { "module": "meeting", "id": "gm-..." },
      "createdAt": 1790000000000,
      "updatedAt": 1790000000000
    }
  ]
}
```

- 所有任务与记录必须带 `projectId`；Host 端校验项目存在。
- 删除项目时级联删除其任务与记录；当前项目被删除时自动切换到下一个项目或 `null`。
- 写入采用串行队列 + 临时文件重命名，降低并发丢失与半写风险。

## 4. Host API

统一入口：`POST /api/graduateos`，动作：

| action | 参数 | 说明 |
|---|---|---|
| `status` | — | 工作区、数据文件、模块状态、计数 |
| `state` | — | 完整状态 + 模块定义 |
| `create-project` | `title, field, stage, description` | 新建项目；首个项目自动设为当前项目 |
| `update-project` | `id, patch` | 修改项目字段/状态 |
| `select-project` | `id` | 设置当前项目 |
| `delete-project` | `id` | 删除项目并级联清理 |
| `create-task` | `projectId, title, detail, dueDate` | 新建任务 |
| `update-task` | `id, patch` | 修改任务标题/说明/状态/日期 |
| `delete-task` | `id` | 删除任务 |
| `create-entry` | `projectId, type, title, content, module, sourceRef` | 新建研究记录 |
| `delete-entry` | `id` | 删除记录 |
| `import-meeting` | `projectId, meeting` | 把组会报告归档为 `report` 记录 |

## 5. 模块状态（不伪装未开发功能）

| 模块 | 状态 | 本阶段提供 |
|---|---|---|
| AI组会模拟室 | 已完成 | 打开已有插件、查看最近组会、归档报告 |
| 科研卡点急诊室 | 规划中 | 入口、四步结构说明；无生成/诊断功能 |
| AI选题论证委员会 | 开发中 | 五种专家角色框架；无生成/评审功能 |
| 学术思想碰撞室 | 开发中 | 支持者/质疑者/综合者角色框架；无讨论功能 |

## 6. 界面结构

- 侧边栏底部入口：`Graduate OS`（order 10，位于组会入口上方）。
- `shell.overlay` 全屏工作台：总览、研究项目、研究任务、成长档案、模块中心。
- 首页：欢迎区、项目概览、四个模块卡片、最近研究活动、我的研究任务、成长档案入口。
- 视觉：深蓝/青绿/暖白品牌 hero；主体表面使用 `--dsw-alias-*` 主题 token，保证明暗主题可读。
- 响应式：≥1080 三列/两列，窄屏单列；桌面端优先。

## 7. 文件变更清单

### 新增（独立包）

```
grad-os-graduate-os/
  package.json
  cordis.patch.yml
  index.js
  client.js
  locale/zh.json
  locale/en.json
  icon.svg
  README.md
  docs/V1-PLAN.md
  docs/V1-TEST-RESULTS.md        （测试后生成）
  tests/run-v1-tests.ps1
```

### 修改（仅兼容性桥接）

```
grad-os-gradmeeting/client.js
```

只增加：
- `window.__GRAD_OS_BRIDGE__.openGradMeeting` 注册与清理；
- `grados:open-gradmeeting` 事件监听与清理。

不修改组会问题生成、追问、报告、持久化、Skill 逻辑。

### 不修改

- `grad-os-gradmeeting/index.js`
- `grad-os-gradmeeting/package.json`
- `grad-os-gradmeeting/cordis.patch.yml`
- `.grad-os/gradmeeting/**`
- `@grad-os/gradmeeting` 的安装记录

## 8. 验收测试计划

1. 主工作台槽位注册：`sidebar.footer.action` 出现 `graduate-os.launcher`；`shell.overlay` 出现 `graduate-os.overlay`。
2. 中文界面：代码级检查所有导航、表单、状态、按钮文案为中文。
3. 组会调用：组会 API `status/list` 正常；桥接代码存在；主工作台「打开」按钮优先调用桥接。
4. 原有五项测试：用 `grad-os-gradmeeting/tests/run-tests.ps1 -BaseUrl http://127.0.0.1:52094` 重跑。
5. 新建项目：调用 `create-project`，校验 `proj-` ID。
6. 项目 ID 关联：任务/记录 `projectId` 与项目一致；删除项目级联清理。
7. 关闭重开数据保留：新 HTTP 请求读取 `state`，并直接读取 `state.json` 校验。
8. 未开发模块状态：`status/state` 返回 `planned`、`in-development`；UI 显示「规划中」「开发中」。

## 9. 已知限制（本阶段）

- 无浏览器控制，无法实际点击/截图；视觉与桥接点击需刷新后人工验收。
- `shell.overlay` 的窄屏层叠限制与既有组会插件相同。
- 主工作台 API 与组会 API 均为回环地址上的本地路由，未加会话鉴权。
- 模块 2–4 仅建立结构与状态，不提供生成能力；不会显示为已完成。
- 关闭重开测试通过文件与新请求验证，未重启 DSH 进程。
