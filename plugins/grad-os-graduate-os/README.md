# 研究生第二大脑 Graduate OS · V1.4

> 面向研究生的中文科研、学习、创新与成长工作台。  
> 统一研究项目、研究任务、成长档案，接入「AI组会模拟室」「科研卡点急诊室」「AI选题论证委员会」「学术思想碰撞室」四个真实模块，并支持上传文档按模块角色分析。

## 入口

安装并启用后，在 DeepSeek Harness Web 界面**左侧栏底部**点击 **「Graduate OS」**（位于「AI组会模拟室」上方），打开全屏主工作台。

> 如果刚刚更新过客户端代码，请刷新页面（Ctrl+R）后再打开；否则浏览器仍可能运行旧模块。

## V1.4 已实现

### 主工作台

- 欢迎区：产品名、当前日期、当前研究项目选择。
- 研究项目概览：研究领域、阶段、状态、任务/记录/报告计数。
- 四个核心模块入口，统一卡片与状态标识。
- 最近研究活动：研究记录与组会活动按时间汇总。
- 我的研究任务：当前项目的待办任务，可勾选完成。
- 研究生成长档案入口与各类型记录计数。
- **文档分析**：上传 `.docx/.txt/.md`，提取正文，按所选模块角色分析并归档。
- **科研卡点急诊室**：AI 四步诊断，报告自动归档，行动可转任务。
- **AI选题论证委员会**：五角色论证，输出共识、分歧、可行性、结论与下一步行动。
- **学术思想碰撞室**：支持者/质疑者/综合者三角色碰撞，输出证据权衡、暂定结论与下一步行动。

### 统一项目数据

所有数据通过统一项目 ID 关联，存放在：

```
<工作区>/.grad-os/graduate-os/state.json
```

数据结构：

- `projects`：研究项目。
- `tasks`：研究任务，必须带 `projectId`。
- `entries`：研究问题、分析报告、研究决策、阶段性成果、研究复盘，均带 `projectId` 与 `module`。
- `activeProjectId`：当前项目。

支持：新建项目、切换项目、删除项目（级联删除任务与记录）；新建/删除任务；新建/删除记录；刷新与导出 JSON。

写入采用串行队列与临时文件重命名；失败时不会把未落盘的内容提交到内存缓存。若 `state.json` 损坏，Host 会把它重命名为 `state.json.corrupt-<时间戳>.json`，以空数据启动并在界面显示「数据提示」，不覆盖原文件。同一项目重复归档同一份组会报告会被去重。

### 四个模块的真实状态

| 模块 | 状态 | V1.4 提供的能力 |
|---|---|---|
| AI组会模拟室 | **已完成** | 打开已有 `@grad-os/gradmeeting` 插件；查看最近组会；把报告归档到当前项目。不重复开发。 |
| 科研卡点急诊室 | **已完成** | 填写卡点材料，调用默认模型做四步诊断；报告自动写入成长档案；行动计划可一键加入研究任务。 |
| AI选题论证委员会 | **已完成** | 五种专家角色对选题进行论证；输出共识/分歧、可行性、结论、修改建议与下一步行动；报告自动归档，行动可加入任务。 |
| 学术思想碰撞室 | **已完成** | 支持者/质疑者/综合者围绕观点碰撞；输出支持论证、质疑与反例、证据权衡、暂定结论与置信度、下一步行动；报告自动归档，行动可加入任务。 |

四个模块均已具备真实 AI 能力，界面状态与 `/api/graduateos` 的 `status` 一致。

### 文档分析

1. 在顶部导航打开「文档分析」。
2. 上传 `.docx`、`.txt`、`.md`、`.markdown`、`.csv` 或 `.json`（最大 8 MB）。
   - `.docx` 由 Host 直接解压 `word/document.xml` 提取正文，不依赖 Office。
   - 暂不支持 PDF、旧版 `.doc`、扫描件 OCR。
3. 选择分析模块与角色：
   - **AI组会模拟室**：严格型导师、研究方法专家、学术论文审稿人、同门研究伙伴。
   - **科研卡点急诊室**：问题识别、原因诊断、解决方案、行动计划。
   - **AI选题论证委员会**：学术价值、理论基础、研究方法、创新性、反方评委。
   - **学术思想碰撞室**：支持者、质疑者、综合者。
4. 点击「开始文档分析」，每个角色输出：观察、追问、风险/证据缺口、建议；委员会另给跨角色问题与下一步行动。
5. 报告自动写入成长档案：
   - `type=report`
   - `module` 为所选模块
   - `sourceRef.id` 关联上传文档 ID，`sourceRef.path` 为原文件名
6. “把下一步行动加入任务”以所选模块作为 `sourceModule` 写入研究任务。
7. 上传的原文与提取文本缓存在 `.grad-os/graduate-os/uploads/`；“最近上传的文档”可重复分析。

### 科研卡点急诊室

1. 在「模块中心」打开科研卡点急诊室。
2. 填写卡点标题、卡点描述；可选填写研究阶段/背景、已经尝试过、希望达到的结果、资源/时间约束。
3. 点击「开始诊断」，Host 调用当前默认模型，只依据填写材料生成：
   - 问题识别：卡点类型、表现与影响；
   - 原因诊断：可能原因、材料依据、置信度、验证方法；
   - 解决方案：多个方案的做法、代价/风险、所需资源；
   - 行动计划：可执行动作、产出与建议时间。
4. 诊断报告自动写入当前项目的成长档案（`entries` 中 `module=triage`、`type=report`）。
5. 点击「把行动计划加入任务」可把行动项批量写入当前项目的研究任务（`sourceModule=triage`）。
6. 诊断结果绑定生成时的项目：切换项目会重置表单/结果；行动任务只能加入报告所属项目。

### AI选题论证委员会

1. 在「模块中心」打开 AI选题论证委员会。
2. 填写选题名称、选题陈述/研究问题；可选填写研究背景、初步思路/方法、预期贡献、资源/时间约束。
3. 点击「开始论证」，五位专家分别给出：
   - 立场（支持/有条件支持/反对/未表态）；
   - 关键判断、追问、风险与建议。
4. 委员会汇总输出：
   - 共识与分歧；
   - 可行性等级、依据与成立条件；
   - 论证结论（建议推进/修改后推进/暂缓/不建议）；
   - 选题修改建议与下一步行动。
5. 报告自动写入成长档案（`module=topic-committee`、`type=report`）；“把下一步行动加入任务”会以 `sourceModule=topic-committee` 写入研究任务。

### 学术思想碰撞室

1. 在「模块中心」打开学术思想碰撞室。
2. 填写讨论主题与观点陈述；可选填写背景材料、支持证据、反对证据/质疑、希望形成的结论。
3. 点击「开始碰撞」，三个角色分别输出：
   - **支持者**：最强论证、支持论点、成立条件与需承认的风险；
   - **质疑者**：逻辑漏洞、证据缺口、反例与替代解释；
   - **综合者**：共同基础、关键分歧、证据权衡、暂定结论与置信度、成立条件。
4. 报告自动写入成长档案（`module=thought-collision`、`type=report`）；“把下一步行动加入任务”会以 `sourceModule=thought-collision` 写入研究任务。

### 与 AI组会模拟室的整合

1. 主工作台读取 `/api/gradmeeting` 的 `status` 与 `list`，展示组会服务连接状态和最近组会。
2. 点击「打开 AI组会模拟室」时，主工作台先关闭自身，再调用组会插件暴露的兼容桥接：
   - `window.__GRAD_OS_BRIDGE__.openGradMeeting()`
   - 兼容事件：`grados:open-gradmeeting`
3. 点击组会记录旁的「归入当前项目」会读取该组会报告，并复制为当前项目 `entries` 中的 `report` 记录；**不修改** `.grad-os/gradmeeting` 原始数据。

### 成长档案

支持手动新增五类记录：研究问题、分析报告、研究决策、阶段性成果、研究复盘；可筛选「仅当前项目」、按类型筛选、查看全文、删除。

## 安装与配置

插件包：`@grad-os/graduate-os`  
补丁：`cordis.patch.yml`

```yaml
- insert:
    - id: graduate-os
      name: '@grad-os/graduate-os'
      config:
        dataDir: .grad-os/graduate-os
```

可选配置：

- `dataDir`：相对工作区的数据目录，默认 `.grad-os/graduate-os`。
- `workspacePath`：指定数据落盘的工作区根目录；留空时取 `ctx.workspaceRegistry.list()[0].path`。

安装命令（由 DSH Plugin Manager 执行）：

```text
plugin_manager install_bundle target=<absolute path of grad-os-graduate-os>
```

## Host API

`POST /api/graduateos`：

| action | 作用 |
|---|---|
| `status` | 工作区、数据文件、模块状态、计数 |
| `state` | 完整状态 + 模块定义 |
| `create-project` | 新建项目；首个项目自动设为当前 |
| `update-project` | 修改项目字段/状态 |
| `select-project` | 切换当前项目 |
| `delete-project` | 删除项目并级联清理任务/记录 |
| `create-task` / `update-task` / `delete-task` | 研究任务 |
| `create-entry` / `delete-entry` | 成长档案记录 |
| `triage` | 科研卡点诊断：生成四步分析 + 报告，并写入当前项目成长档案 |
| `topic-committee` | 五角色选题论证：生成委员会报告，并写入当前项目成长档案 |
| `thought-collision` | 三角色思想碰撞：生成支持/质疑/综合报告，并写入当前项目成长档案 |
| `upload-document` | 上传 `.docx/.txt/.md` 等文档，提取正文并保存到 `uploads/` |
| `list-documents` | 列出最近上传的文档 |
| `analyze-document` | 按所选模块与角色分析文档，生成报告并归档 |
| `create-tasks` | 把行动计划批量加入当前项目研究任务（支持 `sourceModule`） |
| `import-meeting` | 把组会报告归档为当前项目的 `report` 记录 |

写入采用串行队列 + 临时文件重命名；文件损坏时返回明确错误，不会静默覆盖。

## 文件结构

```
grad-os-graduate-os/
  package.json
  cordis.patch.yml
  index.js            Host：数据模型、校验、API、原子持久化
  client.js           Client：主工作台 UI
  locale/zh.json      插件市场中文元数据
  locale/en.json      英文元数据（仅描述，界面仍为中文）
  icon.svg            深蓝/青绿/暖白品牌图标
  docs/V1-PLAN.md     开发计划与文件变更清单
  docs/V1-TEST-RESULTS.md  验收测试记录
  docs/V1.1-TRIAGE.md 科研卡点急诊室实现与测试记录
  docs/V1.2-COMMITTEE.md AI选题论证委员会实现与测试记录
  docs/V1.3-COLLISION.md 学术思想碰撞室实现与测试记录
  docs/V1.4-DOCUMENTS.md 文档上传与按角色分析实现记录
  tests/run-v1-tests.ps1   V1 验收脚本
  tests/run-triage-tests.ps1 卡点诊断验收脚本
  tests/run-committee-tests.ps1 选题论证验收脚本
  tests/run-collision-tests.ps1 思想碰撞验收脚本
  tests/run-document-tests.ps1 文档上传与角色分析验收脚本
```

## 保护既有组会插件

- 未修改 `@grad-os/gradmeeting` 的问题生成、追问、报告、持久化与 Skill 逻辑。
- 只在 `grad-os-gradmeeting/client.js` 增加了向后兼容的打开桥接。
- 修改前已备份：
  `.grad-os/_backups/gradmeeting-pre-v1-20261130-211408/`
- Graduate OS 卡点急诊室开发前备份：
  `.grad-os/_backups/graduate-os-pre-triage-20261203-165908/`
- Graduate OS 选题论证开发前备份：
  `.grad-os/_backups/graduate-os-pre-committee-20261203-174717/`
- Graduate OS 思想碰撞开发前备份：
  `.grad-os/_backups/graduate-os-pre-collision-20261204-180233/`
- Graduate OS 文档分析开发前备份：
  `.grad-os/_backups/graduate-os-pre-docs-20261207-214317/`
- 既有组会数据 `.grad-os/gradmeeting` 未删除、未覆盖；五项测试已重新运行通过。

## 已知边界

- 当前环境没有浏览器控制，无法自动点击/截图；槽位注册与 Host API 已确认，实际视觉与点击需人工验收。
- `shell.overlay` 的窄屏层叠限制与组会插件相同：窄屏侧栏抽屉打开时可能遮挡工作台；建议桌面宽度使用。
- 主工作台与组会 API 都是回环地址上的本地路由，未加会话鉴权；不要把 Web 端口暴露到局域网。
- 四个模块均已接入真实 AI 能力；报告均为 Markdown，暂不支持 docx/PDF 导出。
- 文档分析支持 `.docx/.txt/.md/.markdown/.csv/.json`，单文件最大 8 MB；暂不支持 PDF、旧版 `.doc` 与扫描件 OCR。
- 文档正文缓存在 `.grad-os/graduate-os/uploads/`；上传文件与提取文本只保存在本地工作区。
- 关闭重开与跨实例数据保留已通过当前新实例读取历史项目验证；界面关闭/重开的点击验收仍建议人工确认。
