# AI-DSH Graduate OS

这是我在 DeepSeek Harness（DSH）课程实践中制作的个人插件与配套文献 MCP。

## 作品

- `plugins/grad-os-graduate-os/`：Graduate OS，中文“研究生第二大脑”工作台插件。
  - 四个模块：AI组会模拟室、科研卡点急诊室、AI选题论证委员会、学术思想碰撞室。
  - 文档分析：上传 DOCX/TXT/MD，按模块角色分析并归档。
  - 统一项目 ID、任务、成长档案、报告与行动转任务。
- `plugins/grad-os-literature-mcp/`：本地零依赖文献 MCP，连接 Zotero 本地 API、Crossref 和本地项目文献库。
- `plugins/grad-os-gradmeeting/`：早期自制组会插件；本次只保留并增加打开桥接，不重写核心逻辑。

## 使用

把 `grad-os-graduate-os` 作为本地 DSH bundle 安装；工作区数据保存在：

```text
.grad-os/graduate-os/
  state.json
  uploads/
```

文献 MCP 的数据保存在：

```text
.grad-os/literature/library.json
```

文献 MCP 需要 Zotero 桌面版运行，并在 Zotero 设置中允许其他应用与 Zotero 通信。没有 Zotero 时，Crossref 搜索和本地文献库仍可使用（需要网络）。

## 测试

各模块使用真实 HTTP/API 与临时项目测试，测试后清理临时项目。测试截图和记录在课程展示页中；本仓库不包含个人配置目录、API Key、密码、私人对话或个人身份信息。

## 说明

网页中的工作台和流程图是根据实现绘制的示意图，不是真实运行截图。AI 角色意见为模拟，不代表真实导师或专家。

## 参考

- DeepSeek Harness 插件 API
- server.cjs 使用说明见 `plugins/grad-os-literature-mcp/README.md`
