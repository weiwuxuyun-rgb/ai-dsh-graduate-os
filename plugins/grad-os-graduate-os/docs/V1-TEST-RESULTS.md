# Graduate OS V1.0 验收测试记录（真实运行）

测试环境：

- DeepSeek Harness Desktop profile `desktop`
- Web GUI `http://127.0.0.1:52094`
- 工作区 `<workspace>`
- 模型 `deepseek-account / deepseek-flash`
- 测试时间 2026-11-30

所有测试均通过真实 HTTP API 与真实文件读写完成；没有使用模拟响应。

> **V1.1 更新（2026-12-03）**：科研卡点急诊室已实现并从“规划中”升级为“已完成”，新增 `triage` / `create-tasks` API 与卡点诊断页面。本文件中 V1.0 时期的 `triage=planned` 是当时的历史记录；最新状态与测试见 `docs/V1.1-TRIAGE.md`。
>
> **V1.2 更新（2026-12-04）**：AI选题论证委员会已实现并从“开发中”升级为“已完成”，新增 `topic-committee` API 与五角色论证页面。本文件中 V1.0 时期的 `topic-committee=in-development` 是当时的历史记录；最新状态与测试见 `docs/V1.2-COMMITTEE.md`。
>
> **V1.3 更新（2026-12-04）**：学术思想碰撞室已实现并从“开发中”升级为“已完成”，新增 `thought-collision` API 与三角色碰撞页面。四个模块现已全部具备真实能力；最新状态与测试见 `docs/V1.3-COLLISION.md`。
>
> **V1.4 更新（2026-12-08）**：新增文档上传与按模块角色分析（`upload-document` / `list-documents` / `analyze-document`），支持 `.docx/.txt/.md`；四个模块状态不变。文档测试见 `docs/V1.4-DOCUMENTS.md`。

## 1. 修改前检查与备份

- 既有插件 `@grad-os/gradmeeting`：`include:gradmeeting`，`fiberPhase: active`。
- 组会 API：`status` 返回 `provider=deepseek-account`、`model=deepseek-flash`、工作区正确；`list` 返回 1 条历史组会。
- 组会数据：`.grad-os/gradmeeting` 下 1 个会话、3 个报告，未删除/覆盖。
- 备份目录：`.grad-os/_backups/gradmeeting-pre-v1-20261130-211408/`
  - `plugin/`：完整插件文件
  - `data/`：组会数据快照
  - `client.js` 备份 SHA256 与原文件一致（`C3A8B3FD...607B`）。

## 2. 安装结果

`plugin_manager install_bundle`：

```text
stage=enable
target=@grad-os/graduate-os
enabled=true
changed=true
application=applied
warnings=[]
```

bundle 列表确认：`@grad-os/graduate-os`，`installed: true`，`enabled: true`，source 为工作区链接。

## 3. 槽位注册

| 槽位 | 注册 ID | order | active |
|---|---|---|---|
| `sidebar.footer.action` | `graduate-os.launcher` | 10 | true |
| `sidebar.footer.action` | `gradmeeting.launcher` | 20 | true |
| `shell.overlay` | `gradmeeting.overlay` | 10 | true |
| `shell.overlay` | `graduate-os.overlay` | 20 | true |

主工作台入口位于组会入口上方；两个模块共存，未覆盖宿主槽位。

## 4. V1 验收脚本结果

命令：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\grad-os-graduate-os\tests\run-v1-tests.ps1 -BaseUrl http://127.0.0.1:52094
```

结果：

```text
=== 1. Host 与模块状态 ===
[PASS] Graduate OS Host API 可访问
[PASS] 工作区正确：<workspace>
[PASS] AI组会模拟室状态为已完成
[PASS] 科研卡点急诊室状态为规划中
[PASS] AI选题论证委员会状态为开发中
[PASS] 学术思想碰撞室状态为开发中
[PASS] 四个模块名称均为中文
=== 2. 项目创建与统一 ID ===
[INFO] 复用示例项目：proj-mx3avuma-531d69
[PASS] 项目 ID 格式正确且稳定
[PASS] 项目标题正确
[PASS] 示例项目成为当前项目
[PASS] 任务 projectId 与项目一致
[PASS] 研究问题记录与项目关联
[PASS] 研究决策记录与项目关联
=== 3. AI组会模拟室集成 ===
[PASS] 组会服务返回模型提供方
[PASS] 组会 Skill 仍注册
[PASS] 组会历史记录可读取
[PASS] 组会报告归档到当前项目
[PASS] 重复归档同一组会报告会被去重
[PASS] 组会插件包含兼容桥接
[PASS] 组会插件监听打开事件
[PASS] 主工作台调用组会桥接
=== 4. 中文界面关键文案 ===
[PASS] 客户端包含中文文案：研究生第二大脑
[PASS] 客户端包含中文文案：总览
[PASS] 客户端包含中文文案：研究项目
[PASS] 客户端包含中文文案：研究任务
[PASS] 客户端包含中文文案：成长档案
[PASS] 客户端包含中文文案：模块中心
[PASS] 客户端包含中文文案：AI组会模拟室
[PASS] 客户端包含中文文案：科研卡点急诊室
[PASS] 客户端包含中文文案：AI选题论证委员会
[PASS] 客户端包含中文文案：学术思想碰撞室
=== 5. 持久化与关闭重开 ===
[PASS] 新请求读取到相同项目数量
[PASS] 状态文件已写入磁盘
[PASS] 磁盘状态保留当前项目 ID
[PASS] 磁盘状态保留任务与记录
=== 6. 级联删除 ===
[PASS] 临时项目被删除
[PASS] 临时项目的任务与记录被级联删除
[PASS] 删除当前项目后当前项目不再指向已删除项目
=== 7. 最终状态 ===
counts={"projects":1,"tasks":1,"openTasks":1,"doneTasks":0,"entries":3,"questions":1,"reports":1,"decisions":1,"outcomes":0,"reviews":0}
dataFile=.grad-os\graduate-os\state.json
modules=AI组会模拟室:已完成 | 科研卡点急诊室:规划中 | AI选题论证委员会:开发中 | 学术思想碰撞室:开发中
RESULT: PASS (all assertions passed)
```

本次 V1 脚本共 38 条断言，全部通过（含重复归档去重）。

## 5. 原有五项组会测试回归

命令：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\grad-os-gradmeeting\tests\run-tests.ps1 -BaseUrl http://127.0.0.1:52094
```

结果：

```text
[PASS] 测试1 完整材料生成问题 | 15624 ms | ok; count=6
[PASS] 测试2 仅主题询问必要信息 | 1 ms | need_more_info; missing=研究背景、研究目标、当前研究进展、已完成的工作、遇到的困难、组会汇报内容、希望重点讨论的问题
[PASS] 测试3 方法逻辑缺陷 | 14880 ms | ok; count=8
[PASS] 测试4 根据回答继续追问 | 8841 ms | ok; count=2
[PASS] 测试5 八段式复盘报告 | 25966 ms | ok; count=0
```

说明：测试 5 的 `count=0` 是因为报告接口只返回 `report` 字段，不返回 `questions`；脚本的计数逻辑在报告场景下显示 0，不代表失败。报告内容与八段式结构已在之前的测试记录中逐项检查，本次回归仍返回 `status=ok`。

## 6. 八项验收测试对照

| # | 验收项 | 结果 | 证据与限制 |
|---|---|---|---|
| 1 | 主工作台能否正常打开 | **注册通过，视觉待人工确认** | `graduate-os.launcher` / `graduate-os.overlay` 均 active；无浏览器控制，无法实际点击/截图。 |
| 2 | 中文界面是否完整 | **通过（代码级）** | 10 个关键中文文案检查通过；四个模块名称/状态均为中文；实际渲染需人工确认。 |
| 3 | AI组会模拟室能否正常调用 | **服务与桥接通过，点击待人工确认** | 组会 `status/list/load` 均正常；报告成功归档到当前项目；桥接代码双向存在。点击需刷新页面后人工验证。 |
| 4 | 原有五项测试是否继续通过 | **通过** | 5 项均 PASS；核心逻辑未改。 |
| 5 | 新建研究项目是否正常 | **通过** | 创建 `proj-mx3avuma-531d69`，自动成为当前项目；ID 格式 `proj-...`。 |
| 6 | 项目 ID 能否正确关联 | **通过** | 任务、研究问题、研究决策、组会报告归档记录均带同一 `projectId`；级联删除临时项目验证通过。 |
| 7 | 关闭并重新打开后数据是否保留 | **文件级通过，进程重启未测** | 新 HTTP 请求与磁盘 `state.json` 均保留项目、任务、3 条记录；未重启 DSH 进程。 |
| 8 | 未开发模块是否正确显示状态 | **通过（API + 代码级）** | `triage=planned`、`topic-committee=in-development`、`thought-collision=in-development`；界面使用状态芯片渲染，实际视觉待确认。 |

## 7. 实际数据样例

当前状态文件：

```
.grad-os/graduate-os/state.json
```

内容摘要：

- 项目：`V1 验收示例项目`（`proj-mx3avuma-531d69`，教育技术，中期，进行中）
- 任务：1 条（`task-mx3aw476-c6de63`，todo）
- 记录：3 条
  - 研究问题：两次测量能否支持中介效应的因果解释？
  - 研究决策：先补测量时点矩阵
  - 分析报告：组会复盘报告（来自 `gm-report-test`，归档为 `module=meeting`）

该示例项目用于验收展示，可在界面中删除。

## 8. 修改文件清单

### 新增

```
grad-os-graduate-os/package.json
grad-os-graduate-os/cordis.patch.yml
grad-os-graduate-os/index.js
grad-os-graduate-os/client.js
grad-os-graduate-os/locale/zh.json
grad-os-graduate-os/locale/en.json
grad-os-graduate-os/icon.svg
grad-os-graduate-os/README.md
grad-os-graduate-os/docs/V1-PLAN.md
grad-os-graduate-os/docs/V1-TEST-RESULTS.md
grad-os-graduate-os/tests/run-v1-tests.ps1
```

### 修改

```
grad-os-gradmeeting/client.js
```

只增加兼容桥接：

- `window.__GRAD_OS_BRIDGE__.openGradMeeting`
- `grados:open-gradmeeting` 事件监听

未修改组会 `index.js`、`package.json`、`cordis.patch.yml`、Skill 与数据。

### 未修改

- `.grad-os/gradmeeting/**`
- `@grad-os/gradmeeting` 安装记录
- `grad-os-gradmeeting/skills/**`
- 组会问题生成、追问、报告与持久化逻辑

## 9. 评审修复记录

独立代码评审后，修复了以下可确认问题：

- **草稿丢失**：项目/任务/记录表单输入会标记 dirty；关闭、Esc、遮罩、切换导航、打开组会前统一确认。
- **“未选择项目”死选项**：移除该项目选择选项；有项目时始终由顶部选择器选中当前项目，避免“点了没反应”。
- **写入一致性**：Host `mutate` 改为“克隆当前状态 → 执行操作 → 落盘成功 → 提交内存缓存”；写盘失败不会留下内存脏状态。
- **损坏文件恢复**：`state.json` 解析失败时重命名为 `state.json.corrupt-<时间戳>.json`，以空数据启动并返回 `warning`，界面显示「数据提示」。
- **重复归档**：同一项目对同一组会报告重复归档会被 Host 去重；界面按钮显示「已归档」。
- **sourceRef**：`create-entry` 接受并校验 `sourceRef`；组会归档标题做 200 字上限保护。
- **Toast 位置**：`.gos-shell` 增加 `position:relative`，toast 不再飘到遮罩上。
- **错误恢复**：新增 ErrorBoundary，单个视图渲染失败时显示错误面板而不是让 slot 空白；首项聚焦 + `focusin` 焦点回收。
- **可读性**：主体链接/图标色改用 `--dsw-alias-brand-primary`；关键小字提升到 10.5–11px；来源显示模块中文名。
- **状态清理**：任务/记录更新或删除成功后清除错误横幅；组会服务错误在面板中显示。
- **dirty 绕过修复（复核后）**：点击当前已激活标签不再清 dirty；删除非当前项目保留 dirty，只有 active 项目实际变化时才清；项目/任务/成长三个视图以 `activeProjectId` 作为 key，切换项目后重挂载表单，避免旧草稿落到新项目。
- **复核结论**：两处 P1 修复通过（React 渲染桩级），无新 P0/P1；同标签、删除非当前项目、删除当前项目、切换项目取消/成功五条序列均符合预期。

说明：损坏文件恢复与写盘失败分支为代码级审查，未通过实际制造磁盘错误/损坏文件做破坏性验证；实际视觉与点击仍需页面验收。

## 10. 未完成事项

1. **实际浏览器点击/视觉验收**：当前环境无浏览器控制，无法截图或点击；槽位注册与 API 已验证。
2. **窄屏 overlay 层叠**：`shell.overlay` 固定层叠上下文，窄屏侧栏抽屉打开时可能遮挡主工作台。
3. **本地 API 鉴权**：两个 API 均未加会话 token；仅依赖回环监听。
4. **模块真实能力**：四个模块均已实现；AI组会模拟室、科研卡点急诊室、AI选题论证委员会、学术思想碰撞室分别见对应实现文档。浏览器实际点击/视觉仍需人工确认。
5. **进程级重启测试**：关闭重开通过文件与新请求验证，未重启 DSH 进程。
6. **多工作区隔离**：默认使用第一个注册工作区；可通过 `workspacePath` 配置。
7. **少量真实页面交互**：切换项目取消后 `<select>` 的 DOM 回弹、真实 React 下 key 重挂载与表单重置、删除当前项目且 dirty 时草稿随删除确认丢失的边界，均需页面验证。
