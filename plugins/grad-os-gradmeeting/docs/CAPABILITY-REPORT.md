# 开发前能力检查与实现说明

本文件记录在**当前运行环境**中实际确认的能力，以及插件的实现选择。所有结论来自 `cordis_inspect_list` / `cordis_inspect_query`、`plugin_manager` 安装结果、实际 HTTP 调用和磁盘文件检查；没有使用未经验证的接口。

## 一、当前 Harness 支持什么

### 1. 插件的创建方式、配置结构和运行方式

**支持，且已实际使用。**

- 插件以 **bundle** 形式交付：一个普通 npm 包，`package.json` 中声明 `dsh.bundle.patch` 指向 `cordis.patch.yml`。
- `cordis.patch.yml` 通过 `- insert:` 插入一行 Host 插件（本插件为 `id: gradmeeting`，`name: '@grad-os/gradmeeting'`）。
- Host 入口 `index.js` 导出 `export function apply(ctx, config)`；本插件还导出 `export const inject = [...]` 声明依赖的 Host 服务。
- 安装方式：`plugin_manager` 的 `install_bundle`，target 为本地包目录。安装返回 `application: applied`、`warnings: []`。
- 运行方式：安装后立即在当前 profile 生效；Host 端注册 HTTP 路由与 Skill，Client 端注册两个 UI 槽位。修改 Host 代码后，重新安装 bundle 才会加载新的模块代际（本次通过 `remove_bundle` + `install_bundle` 验证）。
- 配置：`cordis.patch.yml` 中 `config` 会传给 `apply(ctx, config)`。本插件识别的字段：
  - `provider` / `model`：留空时使用 `ctx.agentDefaultModel.currentSelection()`。
  - `workspacePath`：数据落盘的工作区根；留空时取 `ctx.workspaceRegistry.list()[0].path`。
  - `dataDir`：相对工作区的数据目录，默认 `.grad-os/gradmeeting`。
  - `requestTimeoutMs`：模型请求超时，默认 120000。
  - `maxQuestions`：单轮问题上限，默认 9。
- **限制**：本插件没有导出 `Config` schema（避免引入第三方 schema 依赖），因此 Plugin Manager 的 Config 检查器不会显示字段表单；配置仍会被 `apply` 读取。若需要表单化配置，应引入 `@deepseek-ai/schemastery` 并声明 `Config`。

### 2. 自定义界面、表单和交互组件

**支持，且已实际使用。**

- Web 端通过 **Client 模块**扩展：`package.json` 的 `dsh.client` 声明 `platform: web`，导出 `./client`；`client.js` 通过 `window.__ModuleLoader__.load({ id, factory })` 注册 Cordis 插件。
- 插件通过 `ctx.slots.inject(slot, () => ctx.slots.register(options, Component))` 注册 React 组件；本插件使用：
  - `sidebar.footer.action`：侧边栏底部入口按钮（已验证 `gradmeeting.launcher` active）。
  - `shell.overlay`：全屏浮层工作台（已验证 `gradmeeting.overlay` active）。
- 可以自由实现表单、卡片、分页、按钮、textarea、下载、复制等交互；本插件实现了 8 项材料表单、4 张角色卡、3 档强度、逐题回答、递归追问、报告渲染与历史记录。
- 样式必须使用 `--dsw-alias-*` 主题 token；本插件只使用这些 token 与 `color-mix()`，没有写死品牌色。角色强调色映射到 `state-error-primary` / `brand-primary` / `state-warn-primary` / `state-success-primary`。
- **不支持/不建议**：不要把整页 HTML 放进 iframe（会丢失主题与 locale）；不要替换应用根节点或向 `document.body` 追加第二个应用。本插件遵循槽位渲染。
- **限制**：当前没有浏览器控制工具，无法截图或读取控制台；只能通过槽位注册、模块加载和代码审查间接验证，视觉验收需人工打开页面。

### 3. Skills

**支持，且已实际使用。**

- Host 端可通过 `ctx.skills.register({ name, description, whenToUse, source: 'runtime', invocation, content })` 注册运行时 Skill；本插件在 `apply` 中注册 `grad-meeting-simulator`。
- 实际验证：安装后技能目录出现 `grad-meeting-simulator`；通过 `skill` 工具加载正文成功；移除 bundle 后该技能从目录消失，证明注册与插件生命周期绑定。
- 同时提供 `skills/grad-meeting-simulator/SKILL.md`，可由文件系统 Skill 提供方发现。当前 profile 的 `@deepseek-ai/dsh-skill-filesystem` 状态为 `inactive`，因此本插件没有依赖它；运行时注册已足够。
- 若要启用文件系统发现，可插入以下真实配置（`customSkillDirs`、`includeDefaultRoots` 均来自该包 README）：

```yaml
- insert:
    - id: skill-filesystem-gradmeeting
      name: '@deepseek-ai/dsh-skill-filesystem'
      config:
        includeDefaultRoots: false
        customSkillDirs:
          - <workspace>\grad-os-gradmeeting\skills
```

### 4. MCP

**Harness 支持，但本插件不需要，因此没有启用。**

- 已确认安装中存在 MCP 相关包：`@deepseek-ai/dsh-mcp-client`、`@deepseek-ai/dsh-mcp-manager`、`@deepseek-ai/dsh-mcp-resources`。
- `@deepseek-ai/dsh-mcp-manager` 的配置 schema 已通过 `Config.listConfigs` 读取；支持：
  - `transport: stdio` + `command` / `args` / `env` / `cwd`；
  - `transport: streamable-http` + `url` / `headers`；
  - `enabled`、`toolCallTimeoutMs`、`startupTimeoutMs`、`reconnect` 等。
- 本插件的组会逻辑完全在本地 Host 端完成，不需要 MCP；引入 MCP 只会增加外部工具面，不会改善提问质量。若后续要接文献检索或 Zotero，可用如下**未启用**的可选方案：

```yaml
- insert:
    - id: mcp-manager-gradmeeting
      name: '@deepseek-ai/dsh-mcp-manager'
      config:
        servers:
          literature:
            transport: streamable-http
            url: https://your-mcp-server.example/mcp
            headers:
              Authorization: !!js `process.env.LITERATURE_MCP_TOKEN ?? ''`
            enabled: true
```

- **限制**：本插件没有验证任何具体 MCP 服务器的连接；上面的配置只是基于当前 schema 的接入位，不应视为已测试。

### 5. 文件读取、报告导出和数据持久化

**支持，且已实际使用。**

- Host 插件运行在 Node 环境，可使用 `node:fs/promises` 读写工作区文件。本插件：
  - 读：启动时读取自身的 `skills/grad-meeting-simulator/SKILL.md`；
  - 写：会议 JSON `sessions/<id>.json`，报告 Markdown `reports/<id>-<时间戳>.md`；
  - 客户端：通过 Browser Blob 下载 `.md` / `.json`。
- 实际验证：`save` / `list` / `load` / `delete` 全部通过；报告文件已写入磁盘（9063 字符）；临时记录删除后列表从 2 条回到 1 条。
- 浏览器草稿：`localStorage` 键 `grados.gradmeeting.draft.v1`，关闭页面后恢复未保存材料。
- **限制**：当前插件 UI 没有文件上传/PDF 解析入口；如果要读论文 PDF，建议用聊天中的 `@` 文件引用或后续增加上传槽位。报告只导出 Markdown/JSON，没有 docx/PDF 导出。

## 二、实现架构

```
┌──────────────────────────────────────────────┐
│ Client (client.js, React, DSH slots)         │
│  sidebar.footer.action → 入口按钮            │
│  shell.overlay → 全屏工作台                  │
│  材料表单 / 角色卡 / 强度 / 问答 / 报告      │
└───────────────┬──────────────────────────────┘
                │ same-origin POST /api/gradmeeting
┌───────────────▼──────────────────────────────┐
│ Host (index.js)                              │
│  action: status/list/save/load/delete        │
│  action: questions/followup/report           │
│  ctx.llm.stream → 默认模型                   │
│  ctx.skills.register → 运行时 Skill          │
│  node:fs → 工作区 .grad-os/gradmeeting       │
└──────────────────────────────────────────────┘
```

## 三、设计取舍

- **为什么用 HTTP 路由而不是自定义 Remote**：Handler 路由是 `ctx.webServer` 明确支持的扩展点，注册简单、同源可用；本插件无需生成 Typert Remote 类型。代价是路由没有鉴权（见限制）。
- **为什么报告由模板装配而不是让模型直接输出 Markdown**：模型只输出结构化分析字段；第 2 节问题、第 4 节用户回答由 Host 端从真实问答记录装配，避免模型改写或伪造用户回答。这直接满足「必须区分原始材料、AI问题、用户回答、AI建议」。
- **为什么有服务端材料校验**：即使客户端被绕过，`questions` 也会在材料不足时返回 `need_more_info`，不会让模型在没有主题/实质材料时自由发挥。
- **为什么追问有层级上限**：避免无限递归与 token 失控；当前最多三层（主问题 → 追问 → 再追问）。

## 四、已知限制

1. **本地路由未鉴权**：`POST /api/gradmeeting` 可被本机进程直接调用；Web 服务默认只监听回环地址，但仍不应暴露到局域网。后续可加入 Host 生成的随机 token，通过 index 注入到页面并校验请求头。
2. **无浏览器自动化验证**：无法截图、读取控制台、实际点击；视觉与交互需人工验收。
3. **窄屏层叠限制**：`shell.overlay` 的宿主承载层有固定层叠上下文（`z-index:20`）；在 <768px 侧栏抽屉打开时，工作台可能被抽屉遮罩（`z-index:70/71`）盖住。桌面宽度可用；移动端需要改为宿主 modal 层或 portal 才能彻底解决。
4. **无流式输出**：每次操作一个请求/响应，界面显示忙碌状态；不是逐 token 流式。
5. **无多用户/多工作区隔离**：数据默认落在第一个注册工作区；多工作区用户可通过 `workspacePath` 配置指定。
6. **无文件上传/引用解析**：材料需手动填写；后续可接 `@` 文件引用或 PDF 解析。
7. **无 Config schema 表单**：配置可写但不显示可视化表单。
8. **报告为 Markdown**：没有 docx/PDF 导出；可在后续用 `office-docx` 或 Pandoc 转换。

## 五、后续改进建议

1. **给本地 API 加 token**：在 `apply` 生成随机 token，通过 `webServer.tapIndex` 注入页面，Client 请求带 `x-gradmeeting-token`；同时校验 `Origin`，避免本机其他页面或进程滥用模型额度与写文件权限。
2. **解决窄屏层叠**：把工作台迁到宿主 modal 层，或在确认 `react-dom` 可用后用 portal 到 `document.body` 的自有容器；同时补焦点陷阱与移动端软键盘处理。
3. **流式输出**：把 `ctx.llm.stream` 的文本增量通过 SSE/Remote stream 推到 Client，先显示问题草稿再落定，降低长请求的等待感。
4. **真实材料接入**：支持上传 PDF/DOCX 或 `@` 文件引用，抽取后让用户确认「哪些是原始材料」，再进入组会；避免把解析错误当成研究事实。
5. **报告导出增强**：在 Markdown 之外生成 docx/PDF，支持 Graduate OS 统一模板、页眉、角色徽标与附录（原始问答全文）。
6. **可配置的组会协议**：把角色提示词、问题数量、追问规则、报告章节做成 `Config` schema，支持不同学科/导师风格；同时暴露 Config 表单。
7. **质量评估**：为问题质量建立 rubric（材料依据、具体性、角色一致性、不重复），用固定测试集回归；对「是否编造材料外事实」做自动检查。
8. **多工作区隔离**：按当前会话工作区读写数据，而不是默认第一个工作区；在 UI 显示当前数据目录并允许切换。

