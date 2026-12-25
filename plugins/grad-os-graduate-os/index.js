/**
 * Graduate OS V1.0 — Host half.
 *
 * Owns the unified project/record store for the Chinese research workbench.
 * Data lives in <workspace>/.grad-os/graduate-os/state.json and never touches
 * the existing graduate-meeting data directory.
 */
import { promises as fsp } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'
import path from 'node:path'

const ROUTE_PATH = '/api/graduateos'
const STATE_VERSION = 1

const MODULES = [
  {
    id: 'meeting',
    name: 'AI组会模拟室',
    status: 'completed',
    statusLabel: '已完成',
    ready: true,
    summary: '四类AI角色提问、逐题追问、八段式复盘报告。已有独立插件提供完整能力。',
    roles: ['严格型导师', '研究方法专家', '学术论文审稿人', '同门研究伙伴'],
    entryHint: '打开已有的 AI组会模拟室',
  },
  {
    id: 'triage',
    name: '科研卡点急诊室',
    status: 'completed',
    statusLabel: '已完成',
    ready: true,
    summary: '识别科研卡点、诊断原因、给出可选解决方案与可执行行动计划；诊断报告会写入成长档案，行动计划可一键加入研究任务。',
    steps: ['问题识别', '原因诊断', '解决方案', '行动计划'],
    entryHint: '开始诊断科研卡点',
  },
  {
    id: 'topic-committee',
    name: 'AI选题论证委员会',
    status: 'completed',
    statusLabel: '已完成',
    ready: true,
    summary: '由五种专家角色对选题进行多视角论证与质询，输出共识、分歧、可行性、结论与下一步行动；报告自动归档，行动可加入任务。',
    roles: ['学术价值专家', '理论基础专家', '研究方法专家', '创新性专家', '反方评委'],
    entryHint: '开始选题论证',
  },
  {
    id: 'thought-collision',
    name: '学术思想碰撞室',
    status: 'completed',
    statusLabel: '已完成',
    ready: true,
    summary: '支持者、质疑者与综合者围绕观点进行证据比较与综合分析，输出共同基础、关键分歧、证据权衡、暂定结论与下一步行动；报告自动归档，行动可加入任务。',
    roles: ['支持者', '质疑者', '综合者'],
    entryHint: '开始学术思想碰撞',
  },
]

const PROJECT_STAGES = ['选题', '开题', '中期', '论文', '其他']
const PROJECT_STATUSES = ['active', 'paused', 'completed']
const TASK_STATUSES = ['todo', 'doing', 'done']
const ENTRY_TYPES = ['question', 'report', 'decision', 'outcome', 'review']
const MODULE_IDS = ['meeting', 'triage', 'topic-committee', 'thought-collision', 'growth', 'manual']

const ANALYSIS_MODULES = {
  meeting: {
    label: 'AI组会模拟室',
    roles: ['严格型导师', '研究方法专家', '学术论文审稿人', '同门研究伙伴'],
    focus: {
      严格型导师: '研究价值、研究逻辑、研究进度与研究问题',
      研究方法专家: '研究设计、变量关系、数据收集与分析方法',
      学术论文审稿人: '创新性、论证严谨性、证据充分性、研究局限与学术表达',
      同门研究伙伴: '平等交流、思路补充与可操作建议',
    },
  },
  triage: {
    label: '科研卡点急诊室',
    roles: ['问题识别', '原因诊断', '解决方案', '行动计划'],
    focus: {
      问题识别: '把文档中的困难转写为可判断的科研问题',
      原因诊断: '识别导致卡点的可能原因、证据与验证方式',
      解决方案: '给出可选方案、代价/风险与适用条件',
      行动计划: '拆出可执行、可检查的下一步动作',
    },
  },
  'topic-committee': {
    label: 'AI选题论证委员会',
    roles: ['学术价值专家', '理论基础专家', '研究方法专家', '创新性专家', '反方评委'],
    focus: {
      学术价值专家: '重要性、现实/理论价值、受益对象',
      理论基础专家: '概念界定、理论框架、文献脉络与构念效度',
      研究方法专家: '设计、变量、抽样、测量、分析与因果推断',
      创新性专家: '增量贡献、与已有工作的边界、可发表性',
      反方评委: '替代解释、失败模式、伦理与可行性',
    },
  },
  'thought-collision': {
    label: '学术思想碰撞室',
    roles: ['支持者', '质疑者', '综合者'],
    focus: {
      支持者: '为文档中的核心观点构建最强论证',
      质疑者: '寻找逻辑漏洞、证据缺口、反例与替代解释',
      综合者: '权衡证据、形成有条件的暂定结论与下一步行动',
    },
  },
}

const DOCUMENT_ANALYSIS_TEXT_LIMIT = 18000

const COLLISION_SYSTEM = `你是「学术思想碰撞室」的讨论引擎，服务研究生第二大脑 Graduate OS。你组织支持者、质疑者与综合者围绕一个学术观点进行证据比较与综合分析。

【三个角色】
- 支持者：为观点构建最强论证，说明支持证据、适用条件与可能收益；不得夸大证据。
- 质疑者：寻找逻辑漏洞、证据缺口、反例、替代解释与失败模式；必须提出尖锐但建设性的质疑。
- 综合者：对照双方观点，权衡证据强度，说明共同基础、关键分歧与成立条件，形成有条件的暂定结论与下一步行动。

【四条铁律】
1. 只依据用户提供的讨论主题、观点陈述、背景材料、支持证据、反对证据和希望形成的结论。不得编造文献、数据、样本量、实验结果或他人意见；材料没有的写"材料未说明"。
2. 严格区分用户材料与AI判断；支持与质疑都必须给出来自材料的依据。
3. 不得制造虚假共识。综合者必须说明结论的置信度、成立条件与仍待验证之处。
4. 只输出一个合法JSON对象，不要Markdown代码块，不要JSON之外的任何文字。

【输出JSON】
{"claimSummary":"对讨论主题与观点的简要概括（只依据材料）","support":{"thesis":"支持者的核心主张","arguments":[{"point":"支持论点","evidence":"材料依据","strength":"强|中|弱"}],"conditions":["成立条件"],"risks":["支持方也需承认的风险"]},"challenge":{"thesis":"质疑者的核心主张","objections":[{"point":"质疑点","evidence":"材料依据","severity":"高|中|低"}],"counterexamples":["反例或失败情形"],"alternativeExplanations":["替代解释"]},"synthesis":{"commonGround":["共同基础"],"keyDifferences":["关键分歧"],"evidenceBalance":"证据权衡","tentativeConclusion":"暂定结论","confidence":"高|中|低","conditions":["结论成立条件"],"nextSteps":[{"title":"行动","detail":"可检查的产出","dueHint":"建议时间"}]},"warnings":["材料未说明或需要补充的信息"]}`



const DOCUMENT_ANALYSIS_SYSTEM = `你是 Graduate OS 的文档角色分析引擎。用户上传一份研究文档，并指定一个模块及其角色；你需要按每个角色的关注点分析文档内容，而不是泛泛总结。

【四条铁律】
1. 只依据上传文档的正文与项目信息。不得编造文献、数据、样本量、实验结果或他人意见；文档没有的写"文档未说明"。
2. 严格区分文档内容（事实/作者观点）与AI判断；每个角色的观察、追问、风险和建议都要能追溯到文档。
3. 角色之间必须有视角差异，不得五个角色说同一套话；没有把握的地方明确写"文档未说明"。
4. 只输出一个合法JSON对象，不要Markdown代码块，不要JSON之外的任何文字。

【输出JSON】
{"documentSummary":"文档内容概述（只依据正文）","roleAnalyses":[{"role":"指定角色名","focus":"该角色关注点","observations":["基于文档的观察"],"questions":["应向作者追问的问题"],"risks":["风险或证据缺口"],"recommendations":["修改/下一步建议"]}],"crossCutting":["跨角色的共性问题"],"nextActions":[{"title":"行动","detail":"可检查的产出","dueHint":"建议时间"}],"warnings":["文档未说明或需要补充的信息"]}

roleAnalyses 必须包含且只包含用户指定的角色，每个角色一条。`



const TRIAGE_SYSTEM = `你是「科研卡点急诊室」的诊断引擎，服务研究生第二大脑 Graduate OS。你的任务不是替用户写论文，而是把"卡住了"转写为可判断、可行动的科研问题。

【四条铁律】
1. 只依据用户提供的卡点标题、描述、研究阶段/背景、已尝试、目标、约束和项目信息。不得编造文献、数据、样本量、实验结果、导师意见或时间节点；材料没有的写"材料未说明"。
2. 严格区分事实（用户描述）与推断（AI判断）。原因必须给出来自用户材料的依据与置信度，不得把猜测写成事实。
3. 不替用户做决定。解决方案要给出多个选项、代价/风险、所需资源与适用条件；行动计划必须可执行、可检查。
4. 只输出一个合法JSON对象，不要Markdown代码块，不要JSON之外的任何文字。

【诊断框架】
- 问题识别：把"卡住了"转写为可判断的科研问题，判断卡点类型（选题/研究设计/数据/分析/写作/时间/资源/协作/其他），说明表现与影响。
- 原因诊断：2-4个可能原因，每个给出来自材料的依据、置信度（高/中/低）和验证方法。
- 解决方案：2-4个可选方案，说明做法、代价/风险、所需资源、适用条件。
- 行动计划：2-5个动作，说明产出与建议时间。

【输出JSON】
{"problemStatement":"问题识别","problemType":"选题|研究设计|数据|分析|写作|时间|资源|协作|其他","causes":[{"cause":"可能原因","evidence":"材料中的依据","confidence":"高|中|低","verification":"如何验证"}],"solutions":[{"title":"方案名","description":"怎么做","tradeoffs":"代价与风险","resources":"所需资源/条件"}],"actions":[{"title":"行动","detail":"可检查的产出","dueHint":"建议时间"}],"warnings":["材料未说明或需要补充的信息"]}`

const COMMITTEE_ROLES = ['学术价值专家', '理论基础专家', '研究方法专家', '创新性专家', '反方评委']

const COMMITTEE_SYSTEM = `你是「AI选题论证委员会」的秘书与论证引擎，服务研究生第二大脑 Graduate OS。你组织五位专家对研究选题进行论证与质询，并形成可追溯的委员会结论。

【五位专家】
- 学术价值专家：研究问题的重要性、现实/理论价值、受益对象、是否值得做。
- 理论基础专家：概念界定、理论框架、文献脉络、构念效度、理论贡献。
- 研究方法专家：研究设计、变量关系、抽样与测量、数据分析、因果推断与可行性。
- 创新性专家：增量贡献、与已有工作的边界、可发表性、是否只是重复验证。
- 反方评委：替代解释、失败模式、伦理与可行性、最可能被质疑之处，必须提出尖锐但建设性的反对意见。

【四条铁律】
1. 只依据用户提供的选题名称、选题陈述、研究背景、初步思路/方法、预期贡献、约束和项目信息。不得编造文献、数据、样本量、实验结果或导师意见；材料没有的写"材料未说明"。
2. 严格区分用户材料与AI判断；每位专家的意见必须标明立场（支持/有条件支持/反对/未表态），并给出依据。
3. 不得制造虚假共识。若专家意见不一致，写入 disagreements；可行性必须说明条件。
4. 只输出一个合法JSON对象，不要Markdown代码块，不要JSON之外的任何文字。

【输出JSON】
{"topicSummary":"对选题的简要概括（只依据材料）","committee":[{"role":"学术价值专家","stance":"支持|有条件支持|反对|未表态","keyPoints":["关键判断"],"questions":["要向申请人追问的问题"],"risks":["风险"],"recommendation":"该角色的建议"}],"consensus":["委员会共识"],"disagreements":[{"issue":"分歧点","positions":"各方立场"}],"feasibility":{"level":"高|中|低","reasons":["判断依据"],"conditions":["成立条件"]},"verdict":{"decision":"建议推进|修改后推进|暂缓|不建议","rationale":"结论理由"},"revisions":["选题修改建议"],"nextActions":[{"title":"行动","detail":"可检查的产出","dueHint":"建议时间"}],"warnings":["材料未说明或需要补充的信息"]}

committee 必须包含且只包含上述五位专家，每人一条。`

function stringList(value, maxItems, maxLength) {
  return (Array.isArray(value) ? value : [])
    .map((item) => text(item, maxLength))
    .filter(Boolean)
    .slice(0, maxItems)
}


function normalizeJsonText(input) {
  let output = ''
  let inString = false
  let escaped = false
  for (const character of String(input || '')) {
    if (inString) {
      if (escaped) {
        output += character
        escaped = false
        continue
      }
      if (character === '\\') {
        output += character
        escaped = true
        continue
      }
      if (character === '"') {
        output += character
        inString = false
        continue
      }
      if (character === '\n') {
        output += '\\n'
        continue
      }
      if (character === '\r') {
        output += '\\r'
        continue
      }
      if (character === '\t') {
        output += '\\t'
        continue
      }
      if (character.codePointAt(0) < 0x20) {
        output += ' '
        continue
      }
      output += character
      continue
    }
    if (character === '"') {
      output += character
      inString = true
      continue
    }
    if (character === '：') {
      output += ':'
      continue
    }
    if (character === '，') {
      output += ','
      continue
    }
    output += character
  }
  return output.replace(/,\s*([}\]])/g, '$1')
}

function parseJsonLoose(value) {
  let textValue = String(value || '').trim()
  const fence = textValue.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) textValue = fence[1].trim()
  const start = textValue.indexOf('{')
  const end = textValue.lastIndexOf('}')
  if (start >= 0 && end > start) textValue = textValue.slice(start, end + 1)
  try {
    return JSON.parse(textValue)
  } catch (firstError) {
    return JSON.parse(normalizeJsonText(textValue))
  }
}

function normalizeTriage(raw) {
  const data = raw && typeof raw === 'object' ? raw : {}
  const causes = (Array.isArray(data.causes) ? data.causes : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const cause = text(item.cause, 500)
      if (!cause) return null
      return {
        cause,
        evidence: text(item.evidence, 800) || '材料未说明',
        confidence: oneOf(item.confidence, ['高', '中', '低'], '中'),
        verification: text(item.verification, 500) || '材料未说明',
      }
    })
    .filter(Boolean)
    .slice(0, 6)
  const solutions = (Array.isArray(data.solutions) ? data.solutions : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const title = text(item.title, 200)
      if (!title) return null
      return {
        title,
        description: text(item.description, 1200) || '材料未说明',
        tradeoffs: text(item.tradeoffs, 800) || '材料未说明',
        resources: text(item.resources, 600) || '材料未说明',
      }
    })
    .filter(Boolean)
    .slice(0, 5)
  const actions = (Array.isArray(data.actions) ? data.actions : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const title = text(item.title, 200)
      if (!title) return null
      return {
        title,
        detail: text(item.detail, 1000) || '材料未说明',
        dueHint: text(item.dueHint, 100) || '待定',
      }
    })
    .filter(Boolean)
    .slice(0, 8)
  const problemStatement = text(data.problemStatement, 1500)
  const problemType = oneOf(data.problemType, ['选题', '研究设计', '数据', '分析', '写作', '时间', '资源', '协作', '其他'], '其他')
  const warnings = (Array.isArray(data.warnings) ? data.warnings : [])
    .map((item) => text(item, 500))
    .filter(Boolean)
    .slice(0, 6)
  if (!problemStatement && causes.length === 0 && solutions.length === 0) {
    throw new Error('模型没有返回可用的诊断内容')
  }
  return {
    problemStatement: problemStatement || '模型未返回问题识别，请补充材料后重试。',
    problemType,
    causes,
    solutions,
    actions,
    warnings,
  }
}

function quoteBlock(value, empty = '（未填写）') {
  const content = typeof value === 'string' && value.trim() ? value.trim() : empty
  return content.split(/\r?\n/).map((line) => `> ${line}`).join('\n')
}

function buildTriageReport({ analysis, project, form, selection, generatedAt }) {
  const lines = []
  lines.push('# 科研卡点诊断报告')
  lines.push('')
  lines.push(`**研究项目：** ${project.title}`)
  lines.push('')
  lines.push(`**卡点标题：** ${form.title}`)
  lines.push('')
  lines.push(`**诊断时间：** ${new Date(generatedAt).toLocaleString('zh-CN', { hour12: false })}`)
  lines.push('')
  lines.push(`**生成模型：** ${selection.provider} / ${selection.model}`)
  lines.push('')
  lines.push('> **边界说明：** 本报告只依据用户填写的卡点材料与项目信息生成。第五部分为用户原始描述照录；第一至第四部分为AI的诊断与建议，不代表真实导师或他人的意见；未编造文献、数据或实验结果。')
  lines.push('')

  lines.push('## 一、问题识别')
  lines.push('')
  lines.push(`**卡点类型：** ${analysis.problemType}`)
  lines.push('')
  lines.push(analysis.problemStatement)
  lines.push('')

  lines.push('## 二、原因诊断')
  lines.push('')
  if (analysis.causes.length === 0) {
    lines.push('模型未返回原因诊断。')
  } else {
    analysis.causes.forEach((cause, index) => {
      lines.push(`${index + 1}. **${cause.cause}**（置信度：${cause.confidence}）`)
      lines.push(`   - 材料依据：${cause.evidence}`)
      lines.push(`   - 验证方法：${cause.verification}`)
    })
  }
  lines.push('')

  lines.push('## 三、解决方案')
  lines.push('')
  if (analysis.solutions.length === 0) {
    lines.push('模型未返回解决方案。')
  } else {
    analysis.solutions.forEach((solution, index) => {
      lines.push(`### 方案 ${index + 1}：${solution.title}`)
      lines.push('')
      lines.push(`- **做法：** ${solution.description}`)
      lines.push(`- **代价/风险：** ${solution.tradeoffs}`)
      lines.push(`- **所需资源/条件：** ${solution.resources}`)
      lines.push('')
    })
  }

  lines.push('## 四、行动计划')
  lines.push('')
  if (analysis.actions.length === 0) {
    lines.push('模型未返回行动计划。')
  } else {
    for (const action of analysis.actions) {
      lines.push(`- [ ] **${action.title}**：${action.detail}（建议时间：${action.dueHint}）`)
    }
  }
  lines.push('')

  lines.push('## 五、用户原始材料与边界')
  lines.push('')
  lines.push('**卡点描述（原文）**')
  lines.push('')
  lines.push(quoteBlock(form.description))
  lines.push('')
  if (form.context) {
    lines.push('**研究阶段/背景（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.context))
    lines.push('')
  }
  if (form.attempted) {
    lines.push('**已经尝试过（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.attempted))
    lines.push('')
  }
  if (form.goal) {
    lines.push('**希望达到的结果（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.goal))
    lines.push('')
  }
  if (form.constraints) {
    lines.push('**资源/时间约束（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.constraints))
    lines.push('')
  }
  lines.push('**AI提示**')
  lines.push('')
  if (analysis.warnings.length === 0) {
    lines.push('无额外提示。')
  } else {
    for (const warning of analysis.warnings) lines.push(`- ${warning}`)
  }
  lines.push('')
  return lines.join('\n')
}

function now() {
  return Date.now()
}

function timestampForFile(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function text(value, max = 2000) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed
}

function requireText(value, label, max = 2000) {
  const result = text(value, max)
  if (!result) throw new Error(`请填写${label}`)
  return result
}

function safeId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) ? value : null
}

function makeId(prefix) {
  return `${prefix}-${now().toString(36)}-${randomUUID().slice(0, 6)}`
}

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback
}

function normalizeCommittee(raw) {
  const data = raw && typeof raw === 'object' ? raw : {}
  const sourceCommittee = Array.isArray(data.committee) ? data.committee : []
  const byRole = new Map()
  for (const item of sourceCommittee) {
    if (!item || typeof item !== 'object') continue
    const role = COMMITTEE_ROLES.includes(item.role) ? item.role : null
    if (!role || byRole.has(role)) continue
    byRole.set(role, {
      role,
      stance: oneOf(item.stance, ['支持', '有条件支持', '反对', '未表态'], '未表态'),
      keyPoints: stringList(item.keyPoints, 5, 600),
      questions: stringList(item.questions, 5, 600),
      risks: stringList(item.risks, 5, 600),
      recommendation: text(item.recommendation, 1000) || '模型未返回该角色建议。',
    })
  }
  const committee = COMMITTEE_ROLES.map((role) => byRole.get(role) || {
    role,
    stance: '未表态',
    keyPoints: [],
    questions: [],
    risks: [],
    recommendation: '模型未返回该角色意见。',
  })
  const disagreements = (Array.isArray(data.disagreements) ? data.disagreements : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const issue = text(item.issue, 500)
      const positions = text(item.positions, 1200)
      if (!issue && !positions) return null
      return { issue: issue || '未命名分歧', positions: positions || '材料未说明' }
    })
    .filter(Boolean)
    .slice(0, 6)
  const feasibilityRaw = data.feasibility && typeof data.feasibility === 'object' ? data.feasibility : {}
  const verdictRaw = data.verdict && typeof data.verdict === 'object' ? data.verdict : {}
  const nextActions = (Array.isArray(data.nextActions) ? data.nextActions : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const title = text(item.title, 200)
      if (!title) return null
      return {
        title,
        detail: text(item.detail, 1000) || '材料未说明',
        dueHint: text(item.dueHint, 100) || '待定',
      }
    })
    .filter(Boolean)
    .slice(0, 8)
  const topicSummary = text(data.topicSummary, 1500)
  const consensus = stringList(data.consensus, 8, 800)
  const revisions = stringList(data.revisions, 8, 800)
  const warnings = stringList(data.warnings, 6, 600)
  const hasContent = topicSummary
    || consensus.length > 0
    || disagreements.length > 0
    || revisions.length > 0
    || nextActions.length > 0
    || committee.some((item) => item.keyPoints.length > 0 || item.questions.length > 0 || item.risks.length > 0)
  if (!hasContent) throw new Error('模型没有返回可用的委员会论证内容')
  return {
    topicSummary: topicSummary || '模型未返回选题概述。',
    committee,
    consensus,
    disagreements,
    feasibility: {
      level: oneOf(feasibilityRaw.level, ['高', '中', '低'], '未评估'),
      reasons: stringList(feasibilityRaw.reasons, 6, 600),
      conditions: stringList(feasibilityRaw.conditions, 6, 600),
    },
    verdict: {
      decision: oneOf(verdictRaw.decision, ['建议推进', '修改后推进', '暂缓', '不建议'], '未结论'),
      rationale: text(verdictRaw.rationale, 1500) || '模型未返回结论理由。',
    },
    revisions,
    nextActions,
    warnings,
  }
}

function buildCommitteeReport({ analysis, project, form, selection, generatedAt }) {
  const lines = []
  lines.push('# AI选题论证报告')
  lines.push('')
  lines.push(`**研究项目：** ${project.title}`)
  lines.push('')
  lines.push(`**选题名称：** ${form.title}`)
  lines.push('')
  lines.push(`**论证时间：** ${new Date(generatedAt).toLocaleString('zh-CN', { hour12: false })}`)
  lines.push('')
  lines.push(`**生成模型：** ${selection.provider} / ${selection.model}`)
  lines.push('')
  lines.push('> **边界说明：** 本报告只依据用户填写的选题材料与项目信息生成。第二部分为五种AI角色的模拟论证意见，不代表真实专家或导师的意见；第八部分为用户原始材料照录；未编造文献、数据或实验结果。')
  lines.push('')

  lines.push('## 一、选题概述')
  lines.push('')
  lines.push(analysis.topicSummary)
  lines.push('')

  lines.push('## 二、委员会意见')
  lines.push('')
  analysis.committee.forEach((item) => {
    lines.push(`### ${item.role}`)
    lines.push('')
    lines.push(`- **立场：** ${item.stance}`)
    if (item.keyPoints.length > 0) {
      lines.push('- **关键判断：**')
      for (const point of item.keyPoints) lines.push(`  - ${point}`)
    } else {
      lines.push('- **关键判断：** 材料未形成判断。')
    }
    if (item.questions.length > 0) {
      lines.push('- **追问：**')
      for (const question of item.questions) lines.push(`  - ${question}`)
    }
    if (item.risks.length > 0) {
      lines.push('- **风险：**')
      for (const risk of item.risks) lines.push(`  - ${risk}`)
    }
    lines.push(`- **建议：** ${item.recommendation}`)
    lines.push('')
  })

  lines.push('## 三、共识与分歧')
  lines.push('')
  if (analysis.consensus.length === 0) {
    lines.push('模型未返回明确共识。')
  } else {
    lines.push('**共识**')
    lines.push('')
    for (const item of analysis.consensus) lines.push(`- ${item}`)
  }
  lines.push('')
  if (analysis.disagreements.length === 0) {
    lines.push('模型未返回明确分歧。')
  } else {
    lines.push('**分歧**')
    lines.push('')
    for (const item of analysis.disagreements) {
      lines.push(`- **${item.issue}**：${item.positions}`)
    }
  }
  lines.push('')

  lines.push('## 四、可行性评估')
  lines.push('')
  lines.push(`**可行性等级：** ${analysis.feasibility.level}`)
  lines.push('')
  if (analysis.feasibility.reasons.length > 0) {
    lines.push('**判断依据**')
    lines.push('')
    for (const reason of analysis.feasibility.reasons) lines.push(`- ${reason}`)
    lines.push('')
  }
  if (analysis.feasibility.conditions.length > 0) {
    lines.push('**成立条件**')
    lines.push('')
    for (const condition of analysis.feasibility.conditions) lines.push(`- ${condition}`)
    lines.push('')
  }

  lines.push('## 五、论证结论')
  lines.push('')
  lines.push(`**结论：** ${analysis.verdict.decision}`)
  lines.push('')
  lines.push(analysis.verdict.rationale)
  lines.push('')

  lines.push('## 六、选题修改建议')
  lines.push('')
  if (analysis.revisions.length === 0) {
    lines.push('模型未返回修改建议。')
  } else {
    for (const item of analysis.revisions) lines.push(`- ${item}`)
  }
  lines.push('')

  lines.push('## 七、下一步行动')
  lines.push('')
  if (analysis.nextActions.length === 0) {
    lines.push('模型未返回下一步行动。')
  } else {
    for (const action of analysis.nextActions) {
      lines.push(`- [ ] **${action.title}**：${action.detail}（建议时间：${action.dueHint}）`)
    }
  }
  lines.push('')

  lines.push('## 八、用户原始材料与边界')
  lines.push('')
  lines.push('**选题陈述（原文）**')
  lines.push('')
  lines.push(quoteBlock(form.statement))
  lines.push('')
  if (form.background) {
    lines.push('**研究背景（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.background))
    lines.push('')
  }
  if (form.approach) {
    lines.push('**初步思路/方法（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.approach))
    lines.push('')
  }
  if (form.contribution) {
    lines.push('**预期贡献（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.contribution))
    lines.push('')
  }
  if (form.constraints) {
    lines.push('**资源/时间约束（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.constraints))
    lines.push('')
  }
  lines.push('**AI提示**')
  lines.push('')
  if (analysis.warnings.length === 0) {
    lines.push('无额外提示。')
  } else {
    for (const warning of analysis.warnings) lines.push(`- ${warning}`)
  }
  lines.push('')
  return lines.join('\n')
}

function normalizeCollision(raw) {
  const data = raw && typeof raw === 'object' ? raw : {}
  const supportRaw = data.support && typeof data.support === 'object' ? data.support : {}
  const challengeRaw = data.challenge && typeof data.challenge === 'object' ? data.challenge : {}
  const synthesisRaw = data.synthesis && typeof data.synthesis === 'object' ? data.synthesis : {}
  const supportArguments = (Array.isArray(supportRaw.arguments) ? supportRaw.arguments : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const point = text(item.point, 700)
      if (!point) return null
      return {
        point,
        evidence: text(item.evidence, 900) || '材料未说明',
        strength: oneOf(item.strength, ['强', '中', '弱'], '中'),
      }
    })
    .filter(Boolean)
    .slice(0, 6)
  const objections = (Array.isArray(challengeRaw.objections) ? challengeRaw.objections : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const point = text(item.point, 700)
      if (!point) return null
      return {
        point,
        evidence: text(item.evidence, 900) || '材料未说明',
        severity: oneOf(item.severity, ['高', '中', '低'], '中'),
      }
    })
    .filter(Boolean)
    .slice(0, 6)
  const nextSteps = (Array.isArray(synthesisRaw.nextSteps) ? synthesisRaw.nextSteps : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const title = text(item.title, 200)
      if (!title) return null
      return {
        title,
        detail: text(item.detail, 1000) || '材料未说明',
        dueHint: text(item.dueHint, 100) || '待定',
      }
    })
    .filter(Boolean)
    .slice(0, 8)
  const claimSummary = text(data.claimSummary, 1500)
  const support = {
    thesis: text(supportRaw.thesis, 1500) || '模型未返回支持者主张。',
    arguments: supportArguments,
    conditions: stringList(supportRaw.conditions, 6, 600),
    risks: stringList(supportRaw.risks, 6, 600),
  }
  const challenge = {
    thesis: text(challengeRaw.thesis, 1500) || '模型未返回质疑者主张。',
    objections,
    counterexamples: stringList(challengeRaw.counterexamples, 6, 600),
    alternativeExplanations: stringList(challengeRaw.alternativeExplanations, 6, 600),
  }
  const synthesis = {
    commonGround: stringList(synthesisRaw.commonGround, 6, 600),
    keyDifferences: stringList(synthesisRaw.keyDifferences, 6, 600),
    evidenceBalance: text(synthesisRaw.evidenceBalance, 1500) || '模型未返回证据权衡。',
    tentativeConclusion: text(synthesisRaw.tentativeConclusion, 1500) || '模型未返回暂定结论。',
    confidence: oneOf(synthesisRaw.confidence, ['高', '中', '低'], '未评估'),
    conditions: stringList(synthesisRaw.conditions, 6, 600),
    nextSteps,
  }
  const warnings = stringList(data.warnings, 6, 600)
  const hasContent = claimSummary
    || support.arguments.length > 0
    || challenge.objections.length > 0
    || synthesis.commonGround.length > 0
    || synthesis.keyDifferences.length > 0
    || synthesis.nextSteps.length > 0
  if (!hasContent) throw new Error('模型没有返回可用的思想碰撞内容')
  return { claimSummary: claimSummary || '模型未返回讨论主题概括。', support, challenge, synthesis, warnings }
}

function buildCollisionReport({ analysis, project, form, selection, generatedAt }) {
  const lines = []
  lines.push('# 学术思想碰撞报告')
  lines.push('')
  lines.push(`**研究项目：** ${project.title}`)
  lines.push('')
  lines.push(`**讨论主题：** ${form.title}`)
  lines.push('')
  lines.push(`**生成时间：** ${new Date(generatedAt).toLocaleString('zh-CN', { hour12: false })}`)
  lines.push('')
  lines.push(`**生成模型：** ${selection.provider} / ${selection.model}`)
  lines.push('')
  lines.push('> **边界说明：** 本报告只依据用户填写的讨论材料与项目信息生成。第二至第四部分为支持者、质疑者与综合者的AI模拟意见，不代表真实人物意见；第七部分为用户原始材料照录；未编造文献、数据或实验结果。')
  lines.push('')

  lines.push('## 一、讨论主题与观点')
  lines.push('')
  lines.push(analysis.claimSummary)
  lines.push('')

  lines.push('## 二、支持者观点')
  lines.push('')
  lines.push(analysis.support.thesis)
  lines.push('')
  if (analysis.support.arguments.length > 0) {
    lines.push('**支持论点**')
    lines.push('')
    for (const argument of analysis.support.arguments) {
      lines.push(`- **${argument.point}**（强度：${argument.strength}）`)
      lines.push(`  - 材料依据：${argument.evidence}`)
    }
    lines.push('')
  }
  if (analysis.support.conditions.length > 0) {
    lines.push('**成立条件**')
    lines.push('')
    for (const condition of analysis.support.conditions) lines.push(`- ${condition}`)
    lines.push('')
  }
  if (analysis.support.risks.length > 0) {
    lines.push('**支持方也需承认的风险**')
    lines.push('')
    for (const risk of analysis.support.risks) lines.push(`- ${risk}`)
    lines.push('')
  }

  lines.push('## 三、质疑者观点')
  lines.push('')
  lines.push(analysis.challenge.thesis)
  lines.push('')
  if (analysis.challenge.objections.length > 0) {
    lines.push('**质疑点**')
    lines.push('')
    for (const objection of analysis.challenge.objections) {
      lines.push(`- **${objection.point}**（严重度：${objection.severity}）`)
      lines.push(`  - 材料依据：${objection.evidence}`)
    }
    lines.push('')
  }
  if (analysis.challenge.counterexamples.length > 0) {
    lines.push('**反例与失败情形**')
    lines.push('')
    for (const item of analysis.challenge.counterexamples) lines.push(`- ${item}`)
    lines.push('')
  }
  if (analysis.challenge.alternativeExplanations.length > 0) {
    lines.push('**替代解释**')
    lines.push('')
    for (const item of analysis.challenge.alternativeExplanations) lines.push(`- ${item}`)
    lines.push('')
  }

  lines.push('## 四、综合者分析')
  lines.push('')
  if (analysis.synthesis.commonGround.length > 0) {
    lines.push('**共同基础**')
    lines.push('')
    for (const item of analysis.synthesis.commonGround) lines.push(`- ${item}`)
    lines.push('')
  }
  if (analysis.synthesis.keyDifferences.length > 0) {
    lines.push('**关键分歧**')
    lines.push('')
    for (const item of analysis.synthesis.keyDifferences) lines.push(`- ${item}`)
    lines.push('')
  }
  lines.push('**证据权衡**')
  lines.push('')
  lines.push(analysis.synthesis.evidenceBalance)
  lines.push('')

  lines.push('## 五、暂定结论与置信度')
  lines.push('')
  lines.push(`**置信度：** ${analysis.synthesis.confidence}`)
  lines.push('')
  lines.push(analysis.synthesis.tentativeConclusion)
  lines.push('')
  if (analysis.synthesis.conditions.length > 0) {
    lines.push('**结论成立条件**')
    lines.push('')
    for (const condition of analysis.synthesis.conditions) lines.push(`- ${condition}`)
    lines.push('')
  }

  lines.push('## 六、下一步行动')
  lines.push('')
  if (analysis.synthesis.nextSteps.length === 0) {
    lines.push('模型未返回下一步行动。')
  } else {
    for (const action of analysis.synthesis.nextSteps) {
      lines.push(`- [ ] **${action.title}**：${action.detail}（建议时间：${action.dueHint}）`)
    }
  }
  lines.push('')

  lines.push('## 七、用户原始材料与边界')
  lines.push('')
  lines.push('**观点陈述（原文）**')
  lines.push('')
  lines.push(quoteBlock(form.claim))
  lines.push('')
  if (form.context) {
    lines.push('**背景材料（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.context))
    lines.push('')
  }
  if (form.evidenceFor) {
    lines.push('**支持证据/理由（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.evidenceFor))
    lines.push('')
  }
  if (form.evidenceAgainst) {
    lines.push('**反对证据/质疑（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.evidenceAgainst))
    lines.push('')
  }
  if (form.goal) {
    lines.push('**希望形成的结论（原文）**')
    lines.push('')
    lines.push(quoteBlock(form.goal))
    lines.push('')
  }
  lines.push('**AI提示**')
  lines.push('')
  if (analysis.warnings.length === 0) {
    lines.push('无额外提示。')
  } else {
    for (const warning of analysis.warnings) lines.push(`- ${warning}`)
  }
  lines.push('')
  return lines.join('\n')
}

function safeFileName(value) {
  const base = path.basename(String(value || 'document'))
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
  return (base || 'document').slice(0, 120)
}

function findZipEnd(buffer) {
  if (buffer.length < 22) return -1
  const minimum = Math.max(0, buffer.length - 65557)
  for (let index = buffer.length - 22; index >= minimum; index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) return index
  }
  return -1
}

function extractZipEntry(buffer, targetName) {
  const eocd = findZipEnd(buffer)
  if (eocd < 0) throw new Error('DOCX 不是有效的 ZIP 文件')
  const total = buffer.readUInt16LE(eocd + 10)
  const centralOffset = buffer.readUInt32LE(eocd + 16)
  let pointer = centralOffset
  for (let index = 0; index < total; index += 1) {
    if (pointer + 46 > buffer.length || buffer.readUInt32LE(pointer) !== 0x02014b50) {
      throw new Error('DOCX ZIP 目录损坏')
    }
    const method = buffer.readUInt16LE(pointer + 10)
    const compressedSize = buffer.readUInt32LE(pointer + 20)
    const nameLength = buffer.readUInt16LE(pointer + 28)
    const extraLength = buffer.readUInt16LE(pointer + 30)
    const commentLength = buffer.readUInt16LE(pointer + 32)
    const localOffset = buffer.readUInt32LE(pointer + 42)
    const entryName = buffer.toString('utf8', pointer + 46, pointer + 46 + nameLength)
    if (entryName === targetName) {
      if (compressedSize === 0xFFFFFFFF || localOffset === 0xFFFFFFFF) {
        throw new Error('暂不支持 ZIP64 格式的 DOCX')
      }
      if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
        throw new Error('DOCX 本地文件头损坏')
      }
      const localNameLength = buffer.readUInt16LE(localOffset + 26)
      const localExtraLength = buffer.readUInt16LE(localOffset + 28)
      const dataStart = localOffset + 30 + localNameLength + localExtraLength
      if (dataStart + compressedSize > buffer.length) throw new Error('DOCX 文件数据不完整')
      const compressed = buffer.subarray(dataStart, dataStart + compressedSize)
      if (method === 0) return compressed
      if (method === 8) return inflateRawSync(compressed)
      throw new Error(`不支持的 DOCX 压缩方式：${method}`)
    }
    pointer += 46 + nameLength + extraLength + commentLength
  }
  return null
}

function stripDocxXml(xml) {
  return String(xml)
    .replace(/<w:tab[^>]*\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractDocumentText(filename, buffer) {
  const extension = path.extname(String(filename || '')).toLowerCase()
  if (extension === '.docx') {
    const entry = extractZipEntry(buffer, 'word/document.xml')
    if (!entry) throw new Error('DOCX 中未找到正文（word/document.xml）')
    return stripDocxXml(entry.toString('utf8'))
  }
  if (['.txt', '.md', '.markdown', '.csv', '.json'].includes(extension)) {
    return buffer.toString('utf8').replace(/\r/g, '').trim()
  }
  throw new Error('暂支持 .docx / .txt / .md / .markdown / .csv / .json；不支持 PDF 或旧版 .doc')
}

function normalizeDocumentAnalysis(raw, roles, focusMap) {
  const data = raw && typeof raw === 'object' ? raw : {}
  const source = Array.isArray(data.roleAnalyses) ? data.roleAnalyses : []
  const byRole = new Map()
  for (const item of source) {
    if (!item || typeof item !== 'object') continue
    const role = roles.includes(item.role) ? item.role : null
    if (!role || byRole.has(role)) continue
    byRole.set(role, {
      role,
      focus: text(item.focus, 300) || focusMap[role] || '',
      observations: stringList(item.observations, 6, 800),
      questions: stringList(item.questions, 6, 800),
      risks: stringList(item.risks, 6, 800),
      recommendations: stringList(item.recommendations, 6, 800),
    })
  }
  const roleAnalyses = roles.map((role) => byRole.get(role) || {
    role,
    focus: focusMap[role] || '',
    observations: ['该角色未返回分析。'],
    questions: [],
    risks: [],
    recommendations: [],
  })
  const nextActions = (Array.isArray(data.nextActions) ? data.nextActions : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const title = text(item.title, 200)
      if (!title) return null
      return {
        title,
        detail: text(item.detail, 1000) || '文档未说明',
        dueHint: text(item.dueHint, 100) || '待定',
      }
    })
    .filter(Boolean)
    .slice(0, 8)
  const documentSummary = text(data.documentSummary, 2500)
  const crossCutting = stringList(data.crossCutting, 8, 800)
  const warnings = stringList(data.warnings, 6, 600)
  const hasContent = documentSummary
    || crossCutting.length > 0
    || nextActions.length > 0
    || roleAnalyses.some((item) => item.observations.length > 1 || item.questions.length > 0 || item.risks.length > 0 || item.recommendations.length > 0)
  if (!hasContent) throw new Error('模型没有返回可用的文档分析内容')
  return {
    documentSummary: documentSummary || '模型未返回文档概述。',
    roleAnalyses,
    crossCutting,
    nextActions,
    warnings,
  }
}

function buildDocumentReport({ analysis, project, filename, moduleLabel, roles, textLength, truncated, selection, generatedAt }) {
  const lines = []
  lines.push('# 文档角色分析报告')
  lines.push('')
  lines.push(`**研究项目：** ${project.title}`)
  lines.push('')
  lines.push(`**文档：** ${filename}`)
  lines.push('')
  lines.push(`**分析模块：** ${moduleLabel}`)
  lines.push('')
  lines.push(`**参与角色：** ${roles.join('、')}`)
  lines.push('')
  lines.push(`**文档长度：** ${textLength} 字符${truncated ? '（送入模型时截断）' : ''}`)
  lines.push('')
  lines.push(`**分析时间：** ${new Date(generatedAt).toLocaleString('zh-CN', { hour12: false })}`)
  lines.push('')
  lines.push(`**生成模型：** ${selection.provider} / ${selection.model}`)
  lines.push('')
  lines.push('> **边界说明：** 本报告只依据上传文档正文与项目信息生成。各角色意见为AI模拟分析，不代表真实导师或专家；文档未说明的内容不得补全；未编造文献、数据或实验结果。')
  lines.push('')

  lines.push('## 一、文档概述')
  lines.push('')
  lines.push(analysis.documentSummary)
  lines.push('')

  lines.push('## 二、按角色分析')
  lines.push('')
  analysis.roleAnalyses.forEach((item) => {
    lines.push(`### ${item.role}`)
    lines.push('')
    if (item.focus) lines.push(`> 关注点：${item.focus}`)
    lines.push('')
    if (item.observations.length > 0) {
      lines.push('**观察**')
      lines.push('')
      for (const point of item.observations) lines.push(`- ${point}`)
      lines.push('')
    }
    if (item.questions.length > 0) {
      lines.push('**追问**')
      lines.push('')
      for (const question of item.questions) lines.push(`- ${question}`)
      lines.push('')
    }
    if (item.risks.length > 0) {
      lines.push('**风险/证据缺口**')
      lines.push('')
      for (const risk of item.risks) lines.push(`- ${risk}`)
      lines.push('')
    }
    if (item.recommendations.length > 0) {
      lines.push('**建议**')
      lines.push('')
      for (const recommendation of item.recommendations) lines.push(`- ${recommendation}`)
      lines.push('')
    }
  })

  lines.push('## 三、跨角色问题')
  lines.push('')
  if (analysis.crossCutting.length === 0) {
    lines.push('模型未返回跨角色共性问题。')
  } else {
    for (const item of analysis.crossCutting) lines.push(`- ${item}`)
  }
  lines.push('')

  lines.push('## 四、下一步行动')
  lines.push('')
  if (analysis.nextActions.length === 0) {
    lines.push('模型未返回下一步行动。')
  } else {
    for (const action of analysis.nextActions) {
      lines.push(`- [ ] **${action.title}**：${action.detail}（建议时间：${action.dueHint}）`)
    }
  }
  lines.push('')

  lines.push('## 五、文档信息与边界')
  lines.push('')
  lines.push(`- 文件名：${filename}`)
  lines.push(`- 文档长度：${textLength} 字符`)
  lines.push(`- 送入模型：${truncated ? `截断至 ${DOCUMENT_ANALYSIS_TEXT_LIMIT} 字符` : '全文'}`)
  lines.push('')
  lines.push('**AI提示**')
  lines.push('')
  if (analysis.warnings.length === 0) {
    lines.push('无额外提示。')
  } else {
    for (const warning of analysis.warnings) lines.push(`- ${warning}`)
  }
  lines.push('')
  return lines.join('\n')
}

function emptyState() {
  return {
    version: STATE_VERSION,
    updatedAt: now(),
    activeProjectId: null,
    projects: [],
    tasks: [],
    entries: [],
  }
}

function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = safeId(raw.id)
  const title = text(raw.title, 120)
  if (!id || !title) return null
  return {
    id,
    title,
    field: text(raw.field, 80),
    stage: oneOf(raw.stage, PROJECT_STAGES, '选题'),
    description: text(raw.description, 2000),
    status: oneOf(raw.status, PROJECT_STATUSES, 'active'),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now(),
  }
}

function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = safeId(raw.id)
  if (!id) return null
  return {
    id,
    projectId: safeId(raw.projectId),
    title: text(raw.title, 200),
    detail: text(raw.detail, 2000),
    status: oneOf(raw.status, TASK_STATUSES, 'todo'),
    dueDate: text(raw.dueDate, 40),
    sourceModule: oneOf(raw.sourceModule, MODULE_IDS, 'manual'),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now(),
  }
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = safeId(raw.id)
  if (!id) return null
  const sourceRef = raw.sourceRef && typeof raw.sourceRef === 'object'
    ? {
      module: oneOf(raw.sourceRef.module, MODULE_IDS, 'manual'),
      id: safeId(raw.sourceRef.id) || undefined,
      path: text(raw.sourceRef.path, 300) || undefined,
    }
    : undefined
  return {
    id,
    projectId: safeId(raw.projectId),
    type: oneOf(raw.type, ENTRY_TYPES, 'question'),
    title: text(raw.title, 200),
    content: text(raw.content, 50000),
    module: oneOf(raw.module, MODULE_IDS, 'manual'),
    ...(sourceRef ? { sourceRef } : {}),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now(),
  }
}

function normalizeState(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const projects = Array.isArray(source.projects)
    ? source.projects.map(normalizeProject).filter(Boolean)
    : []
  const projectIds = new Set(projects.map((project) => project.id))
  const tasks = Array.isArray(source.tasks)
    ? source.tasks.map(normalizeTask).filter((task) => task && projectIds.has(task.projectId))
    : []
  const entries = Array.isArray(source.entries)
    ? source.entries.map(normalizeEntry).filter((entry) => entry && projectIds.has(entry.projectId))
    : []
  const requestedActive = safeId(source.activeProjectId)
  const activeProjectId = requestedActive && projectIds.has(requestedActive)
    ? requestedActive
    : (projects[0] ? projects[0].id : null)
  return {
    version: STATE_VERSION,
    updatedAt: Number.isFinite(source.updatedAt) ? source.updatedAt : now(),
    activeProjectId,
    projects,
    tasks,
    entries,
  }
}

function countsOf(state) {
  return {
    projects: state.projects.length,
    tasks: state.tasks.length,
    openTasks: state.tasks.filter((task) => task.status !== 'done').length,
    doneTasks: state.tasks.filter((task) => task.status === 'done').length,
    entries: state.entries.length,
    questions: state.entries.filter((entry) => entry.type === 'question').length,
    reports: state.entries.filter((entry) => entry.type === 'report').length,
    triageReports: state.entries.filter((entry) => entry.type === 'report' && entry.module === 'triage').length,
    committeeReports: state.entries.filter((entry) => entry.type === 'report' && entry.module === 'topic-committee').length,
    collisionReports: state.entries.filter((entry) => entry.type === 'report' && entry.module === 'thought-collision').length,
    documentAnalyses: state.entries.filter((entry) => entry.type === 'report' && entry.sourceRef && typeof entry.sourceRef.id === 'string' && entry.sourceRef.id.startsWith('doc-')).length,
    decisions: state.entries.filter((entry) => entry.type === 'decision').length,
    outcomes: state.entries.filter((entry) => entry.type === 'outcome').length,
    reviews: state.entries.filter((entry) => entry.type === 'review').length,
  }
}

function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(res, status, value) {
  if (res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(value))
}

export const inject = ['webServer', 'workingDirectory', 'workspaceRegistry']

export function apply(ctx, config = {}) {
  const settings = {
    dataDir: typeof config.dataDir === 'string' && config.dataDir.trim() ? config.dataDir.trim() : '.grad-os/graduate-os',
    workspacePath: typeof config.workspacePath === 'string' ? config.workspacePath.trim() : '',
    requestTimeoutMs: Number.isFinite(config.requestTimeoutMs) && config.requestTimeoutMs > 0 ? config.requestTimeoutMs : 120000,
  }

  const workspace = (() => {
    if (settings.workspacePath) {
      try {
        return path.resolve(settings.workspacePath)
      } catch {
        // fall through
      }
    }
    try {
      const registered = ctx.workspaceRegistry.list()
      if (Array.isArray(registered) && registered.length > 0 && typeof registered[0].path === 'string') {
        return registered[0].path
      }
    } catch {
      // fall through
    }
    try {
      const directory = ctx.workingDirectory.defaultDirectory
      if (typeof directory === 'string' && directory.length > 0) return directory
    } catch {
      // fall through
    }
    return process.cwd()
  })()

  const dataRoot = path.isAbsolute(settings.dataDir) ? settings.dataDir : path.join(workspace, settings.dataDir)
  const stateFile = path.join(dataRoot, 'state.json')
  const displayFile = path.relative(workspace, stateFile)
  const uploadsDir = path.join(dataRoot, 'uploads')

  let cachedState = null
  let stateWarning = ''
  let writeChain = Promise.resolve()
  let mutationChain = Promise.resolve()

  const log = (...args) => console.log('[graduate-os]', ...args)

  function resolveSelection() {
    const service = ctx.get('agentDefaultModel')
    if (!service || typeof service.currentSelection !== 'function') {
      throw new Error('当前环境没有可用的默认模型服务，无法进行 AI 诊断')
    }
    return service.currentSelection()
  }

  async function runModel({ system, prompt, maxTokens, signal }) {
    const service = ctx.get('llm')
    if (!service || typeof service.stream !== 'function') {
      throw new Error('当前环境没有可用的 LLM 服务，无法进行 AI 分析')
    }
    const selection = resolveSelection()
    const stream = service.stream({
      provider: selection.provider,
      model: selection.model,
      ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}),
      system: system || TRIAGE_SYSTEM,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      maxTokens,
      temperature: 0.3,
      signal,
    })
    let textValue = ''
    let blockValue = ''
    let failure = null
    for await (const chunk of stream) {
      if (chunk.type === 'text-delta') textValue += chunk.text
      else if (chunk.type === 'block-end' && chunk.block && chunk.block.type === 'text') blockValue += chunk.block.text
      else if (chunk.type === 'finish') {
        if (chunk.reason.kind === 'error') failure = chunk.reason.failure
        else if (chunk.reason.kind === 'aborted') failure = { message: '模型请求已取消或超时', code: 'aborted' }
      }
    }
    if (failure) throw new Error(`模型调用失败：${failure.message || failure.code || '未知错误'}`)
    const finalText = textValue.trim() || blockValue.trim()
    if (!finalText) throw new Error('模型返回内容为空')
    return { text: finalText, selection }
  }

  async function generateTriage(form, project) {
    const prompt = `【研究项目】
标题：${project.title || '（未填写）'}
领域：${project.field || '（未填写）'}
阶段：${project.stage || '（未填写）'}
说明：${project.description || '（未填写）'}

【卡点标题】
${form.title}

【卡点描述】
${form.description || '（未填写）'}

【研究阶段/背景】
${form.context || '（未填写）'}

【已经尝试过】
${form.attempted || '（未填写）'}

【希望达到的结果】
${form.goal || '（未填写）'}

【资源/时间约束】
${form.constraints || '（未填写）'}

请根据以上材料进行四步诊断。材料没有写到的信息，明确写"材料未说明"，不要编造。只输出JSON对象。`
    let currentPrompt = prompt
    let lastError = null
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), settings.requestTimeoutMs)
      try {
        const result = await runModel({ system: TRIAGE_SYSTEM, prompt: currentPrompt, maxTokens: 3600, signal: controller.signal })
        try {
          return { analysis: normalizeTriage(parseJsonLoose(result.text)), selection: result.selection }
        } catch (error) {
          lastError = error
          currentPrompt = `上一次输出无法解析为JSON。请严格只输出一个JSON对象，不要Markdown代码块，不要解释。\n\n${prompt}`
        }
      } catch (error) {
        lastError = error
        if (attempt === 1 || error.name === 'AbortError') break
      } finally {
        clearTimeout(timer)
      }
    }
    throw new Error(`卡点诊断失败：${lastError && lastError.message ? lastError.message : '模型未返回可用结果'}`)
  }

  async function generateCommittee(form, project) {
    const prompt = `【研究项目】
标题：${project.title || '（未填写）'}
领域：${project.field || '（未填写）'}
阶段：${project.stage || '（未填写）'}
说明：${project.description || '（未填写）'}

【选题名称】
${form.title}

【选题陈述 / 研究问题】
${form.statement || '（未填写）'}

【研究背景】
${form.background || '（未填写）'}

【初步思路 / 研究方法】
${form.approach || '（未填写）'}

【预期贡献 / 创新点】
${form.contribution || '（未填写）'}

【资源 / 时间约束】
${form.constraints || '（未填写）'}

请组织五位专家进行论证。材料没有写到的信息，明确写"材料未说明"，不要编造。只输出JSON对象。`
    let currentPrompt = prompt
    let lastError = null
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), settings.requestTimeoutMs)
      try {
        const result = await runModel({ system: COMMITTEE_SYSTEM, prompt: currentPrompt, maxTokens: 5200, signal: controller.signal })
        try {
          return { analysis: normalizeCommittee(parseJsonLoose(result.text)), selection: result.selection }
        } catch (error) {
          lastError = error
          currentPrompt = `上一次输出无法解析为JSON。请严格只输出一个JSON对象，不要Markdown代码块，不要解释。\n\n${prompt}`
        }
      } catch (error) {
        lastError = error
        if (attempt === 1 || error.name === 'AbortError') break
      } finally {
        clearTimeout(timer)
      }
    }
    throw new Error(`选题论证失败：${lastError && lastError.message ? lastError.message : '模型未返回可用结果'}`)
  }

  async function generateCollision(form, project) {
    const prompt = `【研究项目】
标题：${project.title || '（未填写）'}
领域：${project.field || '（未填写）'}
阶段：${project.stage || '（未填写）'}
说明：${project.description || '（未填写）'}

【讨论主题】
${form.title}

【观点陈述 / 待讨论主张】
${form.claim || '（未填写）'}

【背景材料】
${form.context || '（未填写）'}

【支持该观点的证据/理由】
${form.evidenceFor || '（未填写）'}

【反对该观点的证据/质疑】
${form.evidenceAgainst || '（未填写）'}

【希望形成的结论/决策】
${form.goal || '（未填写）'}

请组织支持者、质疑者与综合者进行讨论。材料没有写到的信息，明确写"材料未说明"，不要编造。只输出JSON对象。`
    let currentPrompt = prompt
    let lastError = null
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), settings.requestTimeoutMs)
      try {
        const result = await runModel({ system: COLLISION_SYSTEM, prompt: currentPrompt, maxTokens: 5000, signal: controller.signal })
        try {
          return { analysis: normalizeCollision(parseJsonLoose(result.text)), selection: result.selection }
        } catch (error) {
          lastError = error
          currentPrompt = `上一次输出无法解析为JSON。请严格只输出一个JSON对象，不要Markdown代码块，不要解释。\n\n${prompt}`
        }
      } catch (error) {
        lastError = error
        if (attempt === 1 || error.name === 'AbortError') break
      } finally {
        clearTimeout(timer)
      }
    }
    throw new Error(`思想碰撞失败：${lastError && lastError.message ? lastError.message : '模型未返回可用结果'}`)
  }

  async function generateDocumentAnalysis({ filename, text, module, roles, project }) {
    const config = ANALYSIS_MODULES[module]
    const roleLines = roles.map((role) => `- ${role}：${config.focus[role] || '按该角色的一般关注点分析'}`).join('\n')
    const prompt = `【研究项目】
标题：${project.title || '（未填写）'}
领域：${project.field || '（未填写）'}
阶段：${project.stage || '（未填写）'}

【分析模块】
${config.label}（${module}）

【指定角色与关注点】
${roleLines}

【文档文件名】
${filename}

【文档正文】
${text}

请按指定角色分析文档。文档没有写到的信息，明确写"文档未说明"，不要编造。JSON字符串内不要使用未转义换行，不要使用全角冒号作为键值分隔符。只输出JSON对象。`
    let currentPrompt = prompt
    let lastError = null
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), settings.requestTimeoutMs)
      try {
        const result = await runModel({ system: DOCUMENT_ANALYSIS_SYSTEM, prompt: currentPrompt, maxTokens: 7000, signal: controller.signal })
        try {
          return { analysis: normalizeDocumentAnalysis(parseJsonLoose(result.text), roles, config.focus), selection: result.selection }
        } catch (error) {
          lastError = error
          currentPrompt = `上一次输出无法解析为JSON。请严格只输出一个JSON对象，不要Markdown代码块，不要解释。\n\n${prompt}`
        }
      } catch (error) {
        lastError = error
        if (attempt === 2 || error.name === 'AbortError') break
      } finally {
        clearTimeout(timer)
      }
    }
    throw new Error(`文档分析失败：${lastError && lastError.message ? lastError.message : '模型未返回可用结果'}`)
  }

  async function readState() {
    if (cachedState) return cachedState
    await fsp.mkdir(dataRoot, { recursive: true })
    try {
      const raw = await fsp.readFile(stateFile, 'utf8')
      cachedState = normalizeState(JSON.parse(raw))
    } catch (error) {
      if (error.code === 'ENOENT') {
        cachedState = emptyState()
      } else if (error instanceof SyntaxError) {
        const backupPath = `${stateFile}.corrupt-${timestampForFile()}.json`
        try {
          await fsp.rename(stateFile, backupPath)
        } catch (renameError) {
          throw new Error(`无法读取 Graduate OS 数据文件，也无法备份损坏文件：${renameError.message}`)
        }
        stateWarning = `数据文件损坏，已备份到 ${path.relative(workspace, backupPath)}，本次以空数据启动。请检查备份文件。`
        log(stateWarning)
        cachedState = emptyState()
      } else {
        throw new Error(`无法读取 Graduate OS 数据文件：${error.message}`)
      }
    }
    return cachedState
  }

  function persist(state) {
    const write = writeChain.then(async () => {
      await fsp.mkdir(dataRoot, { recursive: true })
      const temp = `${stateFile}.${process.pid}.tmp`
      await fsp.writeFile(temp, JSON.stringify(state, null, 2), 'utf8')
      try {
        await fsp.rename(temp, stateFile)
      } catch (error) {
        if (error.code !== 'EEXIST' && error.code !== 'EPERM') throw error
        await fsp.copyFile(temp, stateFile)
        await fsp.unlink(temp)
      }
    })
    writeChain = write.catch(() => {})
    return write
  }

  function mutate(operation) {
    const run = mutationChain.then(async () => {
      const current = await readState()
      // Work on a detached draft. The in-memory cache is committed only after
      // the durable write succeeds, so a failed write cannot leave memory and
      // disk disagreeing.
      const draft = JSON.parse(JSON.stringify(current))
      const result = operation(draft)
      draft.updatedAt = now()
      await persist(draft)
      cachedState = draft
      return result
    })
    mutationChain = run.catch(() => {})
    return run
  }

  function findProject(state, id) {
    const projectId = safeId(id)
    if (!projectId) throw new Error('缺少有效的项目 ID')
    const project = state.projects.find((item) => item.id === projectId)
    if (!project) throw new Error('研究项目不存在')
    return project
  }

  function requireProjectId(state, value) {
    const projectId = safeId(value)
    if (!projectId) throw new Error('请先选择研究项目')
    findProject(state, projectId)
    return projectId
  }

  async function handleAction(body) {
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'status') {
      const state = await readState()
      return {
        ok: true,
        workspace,
        dataFile: displayFile,
        version: STATE_VERSION,
        modules: MODULES,
        counts: countsOf(state),
        ...(stateWarning ? { warning: stateWarning } : {}),
      }
    }

    if (action === 'state') {
      const state = await readState()
      return {
        ok: true,
        workspace,
        dataFile: displayFile,
        modules: MODULES,
        state,
        counts: countsOf(state),
        ...(stateWarning ? { warning: stateWarning } : {}),
      }
    }

    if (action === 'create-project') {
      const project = {
        id: makeId('proj'),
        title: requireText(body.title, '研究项目名称', 120),
        field: text(body.field, 80),
        stage: oneOf(body.stage, PROJECT_STAGES, '选题'),
        description: text(body.description, 2000),
        status: 'active',
        createdAt: now(),
        updatedAt: now(),
      }
      const state = await mutate((current) => {
        current.projects.unshift(project)
        if (!current.activeProjectId) current.activeProjectId = project.id
        return current
      })
      return { ok: true, project, state, counts: countsOf(state) }
    }

    if (action === 'update-project') {
      const projectId = safeId(body.id)
      if (!projectId) throw new Error('缺少有效的项目 ID')
      const patch = body.patch && typeof body.patch === 'object' ? body.patch : {}
      const state = await mutate((current) => {
        const project = findProject(current, projectId)
        if (patch.title !== undefined) project.title = requireText(patch.title, '研究项目名称', 120)
        if (patch.field !== undefined) project.field = text(patch.field, 80)
        if (patch.stage !== undefined) project.stage = oneOf(patch.stage, PROJECT_STAGES, project.stage)
        if (patch.description !== undefined) project.description = text(patch.description, 2000)
        if (patch.status !== undefined) project.status = oneOf(patch.status, PROJECT_STATUSES, project.status)
        project.updatedAt = now()
        return current
      })
      return { ok: true, state, counts: countsOf(state) }
    }

    if (action === 'select-project') {
      const projectId = body.id === null || body.id === undefined ? null : safeId(body.id)
      const state = await mutate((current) => {
        if (projectId !== null) findProject(current, projectId)
        current.activeProjectId = projectId
        return current
      })
      return { ok: true, state, counts: countsOf(state) }
    }

    if (action === 'delete-project') {
      const projectId = safeId(body.id)
      if (!projectId) throw new Error('缺少有效的项目 ID')
      const state = await mutate((current) => {
        findProject(current, projectId)
        current.projects = current.projects.filter((project) => project.id !== projectId)
        current.tasks = current.tasks.filter((task) => task.projectId !== projectId)
        current.entries = current.entries.filter((entry) => entry.projectId !== projectId)
        if (current.activeProjectId === projectId) {
          current.activeProjectId = current.projects[0] ? current.projects[0].id : null
        }
        return current
      })
      return { ok: true, deleted: projectId, state, counts: countsOf(state) }
    }

    if (action === 'create-task') {
      const projectId = safeId(body.projectId)
      if (!projectId) throw new Error('请先选择研究项目')
      const task = {
        id: makeId('task'),
        projectId,
        title: requireText(body.title, '任务标题', 200),
        detail: text(body.detail, 2000),
        status: oneOf(body.status, TASK_STATUSES, 'todo'),
        dueDate: text(body.dueDate, 40),
        sourceModule: oneOf(body.sourceModule, MODULE_IDS, 'manual'),
        createdAt: now(),
        updatedAt: now(),
      }
      const state = await mutate((current) => {
        requireProjectId(current, projectId)
        current.tasks.unshift(task)
        return current
      })
      return { ok: true, task, state, counts: countsOf(state) }
    }

    if (action === 'update-task') {
      const taskId = safeId(body.id)
      if (!taskId) throw new Error('缺少有效的任务 ID')
      const patch = body.patch && typeof body.patch === 'object' ? body.patch : {}
      const state = await mutate((current) => {
        const task = current.tasks.find((item) => item.id === taskId)
        if (!task) throw new Error('研究任务不存在')
        if (patch.title !== undefined) task.title = requireText(patch.title, '任务标题', 200)
        if (patch.detail !== undefined) task.detail = text(patch.detail, 2000)
        if (patch.status !== undefined) task.status = oneOf(patch.status, TASK_STATUSES, task.status)
        if (patch.dueDate !== undefined) task.dueDate = text(patch.dueDate, 40)
        task.updatedAt = now()
        return current
      })
      return { ok: true, state, counts: countsOf(state) }
    }

    if (action === 'delete-task') {
      const taskId = safeId(body.id)
      if (!taskId) throw new Error('缺少有效的任务 ID')
      const state = await mutate((current) => {
        const had = current.tasks.some((task) => task.id === taskId)
        if (!had) throw new Error('研究任务不存在')
        current.tasks = current.tasks.filter((task) => task.id !== taskId)
        return current
      })
      return { ok: true, deleted: taskId, state, counts: countsOf(state) }
    }

    if (action === 'create-entry') {
      const projectId = safeId(body.projectId)
      if (!projectId) throw new Error('请先选择研究项目')
      const sourceRef = body.sourceRef && typeof body.sourceRef === 'object'
        ? {
          module: oneOf(body.sourceRef.module, MODULE_IDS, 'manual'),
          id: safeId(body.sourceRef.id) || undefined,
          path: text(body.sourceRef.path, 300) || undefined,
        }
        : null
      const entry = {
        id: makeId('entry'),
        projectId,
        type: oneOf(body.type, ENTRY_TYPES, 'question'),
        title: requireText(body.title, '记录标题', 200),
        content: text(body.content, 50000),
        module: oneOf(body.module, MODULE_IDS, 'manual'),
        ...(sourceRef ? { sourceRef } : {}),
        createdAt: now(),
        updatedAt: now(),
      }
      const state = await mutate((current) => {
        requireProjectId(current, projectId)
        current.entries.unshift(entry)
        return current
      })
      return { ok: true, entry, state, counts: countsOf(state) }
    }

    if (action === 'delete-entry') {
      const entryId = safeId(body.id)
      if (!entryId) throw new Error('缺少有效的记录 ID')
      const state = await mutate((current) => {
        const had = current.entries.some((entry) => entry.id === entryId)
        if (!had) throw new Error('研究记录不存在')
        current.entries = current.entries.filter((entry) => entry.id !== entryId)
        return current
      })
      return { ok: true, deleted: entryId, state, counts: countsOf(state) }
    }

    if (action === 'triage') {
      const projectId = safeId(body.projectId)
      if (!projectId) throw new Error('请先选择研究项目')
      const form = {
        title: requireText(body.title, '卡点标题', 120),
        description: requireText(body.description, '卡点描述', 3000),
        context: text(body.context, 2000),
        attempted: text(body.attempted, 2000),
        goal: text(body.goal, 2000),
        constraints: text(body.constraints, 1000),
      }
      const current = await readState()
      const project = findProject(current, projectId)
      const generated = await generateTriage(form, project)
      const generatedAt = now()
      const report = buildTriageReport({
        analysis: generated.analysis,
        project,
        form,
        selection: generated.selection,
        generatedAt,
      })
      const entry = {
        id: makeId('entry'),
        projectId,
        type: 'report',
        title: `卡点诊断：${form.title}`.slice(0, 200),
        content: report,
        module: 'triage',
        sourceRef: { module: 'triage' },
        createdAt: generatedAt,
        updatedAt: generatedAt,
      }
      const state = await mutate((draft) => {
        requireProjectId(draft, projectId)
        draft.entries.unshift(entry)
        return draft
      })
      return {
        ok: true,
        analysis: generated.analysis,
        report,
        entry,
        state,
        counts: countsOf(state),
        provider: generated.selection.provider,
        model: generated.selection.model,
      }
    }

    if (action === 'topic-committee') {
      const projectId = safeId(body.projectId)
      if (!projectId) throw new Error('请先选择研究项目')
      const form = {
        title: requireText(body.title, '选题名称', 120),
        statement: requireText(body.statement, '选题陈述', 3000),
        background: text(body.background, 2000),
        approach: text(body.approach, 2000),
        contribution: text(body.contribution, 2000),
        constraints: text(body.constraints, 1000),
      }
      const current = await readState()
      const project = findProject(current, projectId)
      const generated = await generateCommittee(form, project)
      const generatedAt = now()
      const report = buildCommitteeReport({
        analysis: generated.analysis,
        project,
        form,
        selection: generated.selection,
        generatedAt,
      })
      const entry = {
        id: makeId('entry'),
        projectId,
        type: 'report',
        title: `选题论证：${form.title}`.slice(0, 200),
        content: report,
        module: 'topic-committee',
        sourceRef: { module: 'topic-committee' },
        createdAt: generatedAt,
        updatedAt: generatedAt,
      }
      const state = await mutate((draft) => {
        requireProjectId(draft, projectId)
        draft.entries.unshift(entry)
        return draft
      })
      return {
        ok: true,
        analysis: generated.analysis,
        report,
        entry,
        state,
        counts: countsOf(state),
        provider: generated.selection.provider,
        model: generated.selection.model,
      }
    }

    if (action === 'thought-collision') {
      const projectId = safeId(body.projectId)
      if (!projectId) throw new Error('请先选择研究项目')
      const form = {
        title: requireText(body.title, '讨论主题', 120),
        claim: requireText(body.claim, '观点陈述', 3000),
        context: text(body.context, 2000),
        evidenceFor: text(body.evidenceFor, 2000),
        evidenceAgainst: text(body.evidenceAgainst, 2000),
        goal: text(body.goal, 1000),
      }
      const current = await readState()
      const project = findProject(current, projectId)
      const generated = await generateCollision(form, project)
      const generatedAt = now()
      const report = buildCollisionReport({
        analysis: generated.analysis,
        project,
        form,
        selection: generated.selection,
        generatedAt,
      })
      const entry = {
        id: makeId('entry'),
        projectId,
        type: 'report',
        title: `思想碰撞：${form.title}`.slice(0, 200),
        content: report,
        module: 'thought-collision',
        sourceRef: { module: 'thought-collision' },
        createdAt: generatedAt,
        updatedAt: generatedAt,
      }
      const state = await mutate((draft) => {
        requireProjectId(draft, projectId)
        draft.entries.unshift(entry)
        return draft
      })
      return {
        ok: true,
        analysis: generated.analysis,
        report,
        entry,
        state,
        counts: countsOf(state),
        provider: generated.selection.provider,
        model: generated.selection.model,
      }
    }

    if (action === 'create-tasks') {
      const projectId = safeId(body.projectId)
      if (!projectId) throw new Error('请先选择研究项目')
      const sourceModule = body.sourceModule === undefined ? 'triage' : oneOf(body.sourceModule, MODULE_IDS, 'manual')
      const items = Array.isArray(body.tasks) ? body.tasks.slice(0, 10) : []
      if (items.length === 0) throw new Error('没有可加入的行动任务')
      const createdAt = now()
      const tasks = items.map((item) => ({
        id: makeId('task'),
        projectId,
        title: requireText(item && item.title, '任务标题', 200),
        detail: text(item && item.detail, 2000),
        status: 'todo',
        dueDate: text(item && item.dueDate, 40),
        sourceModule,
        createdAt,
        updatedAt: createdAt,
      }))
      const state = await mutate((draft) => {
        requireProjectId(draft, projectId)
        draft.tasks.unshift(...tasks)
        return draft
      })
      return { ok: true, tasks, state, counts: countsOf(state) }
    }

    if (action === 'upload-document') {
      const filename = safeFileName(body.filename)
      const base64 = String(body.fileBase64 || '').replace(/^data:[^;]+;base64,/, '')
      if (!base64) throw new Error('缺少文件内容')
      let buffer
      try {
        buffer = Buffer.from(base64, 'base64')
      } catch (error) {
        throw new Error(`文件解码失败：${error.message}`)
      }
      if (!buffer || buffer.length === 0) throw new Error('文件为空')
      if (buffer.length > 8 * 1024 * 1024) throw new Error('文件不能超过 8 MB')
      const extracted = extractDocumentText(filename, buffer)
      if (!extracted.trim()) throw new Error('没有从文档中提取到正文文本')
      const documentId = `doc-${now().toString(36)}-${randomUUID().slice(0, 6)}`
      await fsp.mkdir(uploadsDir, { recursive: true })
      const storedFile = path.join(uploadsDir, `${documentId}-${filename}`)
      await fsp.writeFile(storedFile, buffer)
      const truncated = extracted.length > 200000
      const metadata = {
        id: documentId,
        filename,
        storedFile: path.relative(workspace, storedFile),
        text: extracted.slice(0, 200000),
        textLength: extracted.length,
        truncated,
        size: buffer.length,
        createdAt: now(),
      }
      await fsp.writeFile(path.join(uploadsDir, `${documentId}.json`), JSON.stringify(metadata), 'utf8')
      return {
        ok: true,
        document: {
          id: documentId,
          filename,
          textLength: extracted.length,
          truncated,
          preview: extracted.slice(0, 600),
          path: metadata.storedFile,
          createdAt: metadata.createdAt,
        },
      }
    }

    if (action === 'list-documents') {
      await fsp.mkdir(uploadsDir, { recursive: true })
      const entries = await fsp.readdir(uploadsDir, { withFileTypes: true })
      const documents = []
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue
        try {
          const metadata = JSON.parse(await fsp.readFile(path.join(uploadsDir, entry.name), 'utf8'))
          if (!metadata || !safeId(metadata.id)) continue
          documents.push({
            id: metadata.id,
            filename: metadata.filename,
            textLength: metadata.textLength,
            truncated: metadata.truncated === true,
            preview: String(metadata.text || '').slice(0, 300),
            path: metadata.storedFile,
            createdAt: metadata.createdAt,
          })
        } catch (error) {
          log('skip unreadable document metadata', entry.name, error.message)
        }
      }
      documents.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      return { ok: true, documents: documents.slice(0, 50) }
    }

    if (action === 'analyze-document') {
      const documentId = safeId(body.documentId)
      if (!documentId) throw new Error('缺少有效的文档 ID')
      const module = typeof body.module === 'string' ? body.module : ''
      const config = ANALYSIS_MODULES[module]
      if (!config) throw new Error('请选择有效的分析模块')
      const projectId = safeId(body.projectId)
      if (!projectId) throw new Error('请先选择研究项目')
      const current = await readState()
      const project = findProject(current, projectId)
      const requested = Array.isArray(body.roles) ? body.roles.filter((role) => config.roles.includes(role)) : []
      const roles = requested.length > 0 ? [...new Set(requested)] : config.roles.slice()
      let metadata
      try {
        metadata = JSON.parse(await fsp.readFile(path.join(uploadsDir, `${documentId}.json`), 'utf8'))
      } catch (error) {
        throw new Error('文档不存在或读取失败，请重新上传')
      }
      const text = String(metadata.text || '')
      if (!text.trim()) throw new Error('文档正文为空')
      const truncated = metadata.truncated === true || text.length > DOCUMENT_ANALYSIS_TEXT_LIMIT
      const analysisText = text.slice(0, DOCUMENT_ANALYSIS_TEXT_LIMIT)
      const generated = await generateDocumentAnalysis({
        filename: metadata.filename,
        text: analysisText,
        module,
        roles,
        project,
      })
      const generatedAt = now()
      const report = buildDocumentReport({
        analysis: generated.analysis,
        project,
        filename: metadata.filename,
        moduleLabel: config.label,
        roles,
        textLength: metadata.textLength,
        truncated,
        selection: generated.selection,
        generatedAt,
      })
      const entry = {
        id: makeId('entry'),
        projectId,
        type: 'report',
        title: `文档分析：${metadata.filename}（${config.label}）`.slice(0, 200),
        content: report,
        module,
        sourceRef: { module, id: documentId, path: metadata.filename },
        createdAt: generatedAt,
        updatedAt: generatedAt,
      }
      const state = await mutate((draft) => {
        requireProjectId(draft, projectId)
        draft.entries.unshift(entry)
        return draft
      })
      return {
        ok: true,
        analysis: generated.analysis,
        report,
        entry,
        state,
        counts: countsOf(state),
        document: {
          id: documentId,
          filename: metadata.filename,
          textLength: metadata.textLength,
          truncated,
          path: metadata.storedFile,
        },
        module,
        moduleLabel: config.label,
        roles,
        provider: generated.selection.provider,
        model: generated.selection.model,
      }
    }

    if (action === 'import-meeting') {
      const projectId = safeId(body.projectId)
      if (!projectId) throw new Error('请先选择研究项目')
      const meeting = body.meeting && typeof body.meeting === 'object' ? body.meeting : null
      if (!meeting) throw new Error('缺少组会记录')
      const report = text(meeting.report, 50000)
      if (!report) throw new Error('该组会还没有复盘报告，无法归档')
      const topic = text(meeting.material && meeting.material.topic, 200) || '未命名组会'
      const meetingId = safeId(meeting.id)
      const sourceRef = {
        module: 'meeting',
        ...(meetingId ? { id: meetingId } : {}),
        ...(text(meeting.reportPath, 300) ? { path: text(meeting.reportPath, 300) } : {}),
      }
      const entry = {
        id: makeId('entry'),
        projectId,
        type: 'report',
        title: `组会复盘：${topic.slice(0, 180)}`.slice(0, 200),
        content: report,
        module: 'meeting',
        sourceRef,
        createdAt: now(),
        updatedAt: now(),
      }
      let duplicate = null
      const state = await mutate((current) => {
        requireProjectId(current, projectId)
        const existing = meetingId
          ? current.entries.find((item) => item.projectId === projectId && item.type === 'report' && item.module === 'meeting' && item.sourceRef && item.sourceRef.id === meetingId)
          : null
        if (existing) {
          duplicate = existing
          return current
        }
        current.entries.unshift(entry)
        return current
      })
      return { ok: true, entry: duplicate || entry, duplicate: !!duplicate, state, counts: countsOf(state) }
    }

    throw new Error(`未知操作：${action || '（空）'}`)
  }

  ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      handler: async (req, res) => {
        try {
          if (req.method !== 'POST') {
            sendJson(res, 405, { ok: false, error: '仅支持 POST' })
            return
          }
          const bodyText = await readBody(req, 20 * 1024 * 1024)
          let body = {}
          try {
            body = bodyText ? JSON.parse(bodyText) : {}
          } catch {
            sendJson(res, 400, { ok: false, error: '请求体不是合法 JSON' })
            return
          }
          const result = await handleAction(body)
          sendJson(res, 200, result)
        } catch (error) {
          const message = error && error.message ? error.message : String(error)
          log('request failed:', message)
          if (!res.writableEnded) sendJson(res, 500, { ok: false, error: message })
        }
      },
    })
    return dispose
  }, 'graduate-os: http route')

  log(`ready; workspace=${workspace}; data=${dataRoot}; route=${ROUTE_PATH}`)
}
