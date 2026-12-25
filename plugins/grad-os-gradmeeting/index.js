/**
 * AI组会模拟室（Graduate OS）Host half.
 *
 * Owns: the LLM orchestration (question generation, follow-up probing, debrief
 * assembly), a same-origin JSON API used by the Client half, workspace file
 * persistence, and a runtime Skill registration.
 *
 * No third-party imports: this bundle is installed by link, so only Node
 * builtins and Cordis-provided services are used.
 */
import { promises as fsp, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'

const SKILL_NAME = 'grad-meeting-simulator'
const ROUTE_PATH = '/api/gradmeeting'

const ROLE_KEYS = ['mentor', 'method', 'reviewer', 'peer']
const ROLE_LABELS = {
  mentor: '严格型导师',
  method: '研究方法专家',
  reviewer: '学术论文审稿人',
  peer: '同门研究伙伴',
}
const INTENSITY_LABELS = { basic: '基础', advanced: '进阶', strict: '严格' }
const MATERIAL_FIELDS = [
  ['topic', '研究主题'],
  ['background', '研究背景'],
  ['goals', '研究目标'],
  ['progress', '当前研究进展'],
  ['completed', '已完成的工作'],
  ['difficulties', '遇到的困难'],
  ['reportContent', '组会汇报内容'],
  ['focusQuestions', '希望重点讨论的问题'],
]

const FALLBACK_SKILL = `# 组会模拟工作台使用指南

1. 在侧边栏底部打开「AI组会模拟室」。
2. 先填写研究材料，至少包含研究主题与另外两项实质内容。
3. 选择一个或多个角色，并选择提问强度：基础 / 进阶 / 严格。
4. 逐题回答；提交回答后会得到针对回答的追问。
5. 讨论结束后生成八段式复盘报告。

边界：只依据用户填写的材料提问，绝不编造数据、文献、实验结果或导师意见。`

function clampText(value, max = 4000) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  return text.length > max ? text.slice(0, max) : text
}

function normalizeMaterial(raw) {
  const material = {}
  for (const [key] of MATERIAL_FIELDS) material[key] = clampText(raw && raw[key])
  return material
}

function normalizeRoles(raw) {
  const list = Array.isArray(raw) ? raw : []
  const out = []
  for (const item of list) {
    if (typeof item === 'string' && ROLE_KEYS.includes(item) && !out.includes(item)) out.push(item)
  }
  return out
}

function normalizeIntensity(raw) {
  return raw === 'basic' || raw === 'strict' ? raw : 'advanced'
}

function assessMaterial(material) {
  const missing = []
  if (!material.topic || material.topic.length < 2) missing.push('研究主题')
  const substantial = []
  for (const [key, label] of MATERIAL_FIELDS) {
    if (key === 'topic') continue
    if (material[key] && material[key].length >= 6) substantial.push(label)
  }
  const total = MATERIAL_FIELDS.reduce((sum, [key]) => sum + (material[key] || '').length, 0)
  if (missing.length > 0) {
    return {
      ok: false,
      missing,
      message: '请先填写研究主题，再开始组会。系统不会在没有主题的情况下编造研究内容。',
    }
  }
  if (substantial.length < 2 || total < 30) {
    const blank = MATERIAL_FIELDS
      .filter(([key]) => key !== 'topic' && (!material[key] || material[key].length < 6))
      .map(([, label]) => label)
    return {
      ok: false,
      missing: blank.length > 0 ? blank : ['研究背景与研究目标'],
      message: '当前材料信息不足，组会无法提出有依据的问题。请至少补充研究背景、研究目标、当前进展等两项实质内容（每项不少于 6 个字）。',
    }
  }
  return { ok: true }
}

const BASE_SYSTEM = `你是「AI组会模拟室」的组会教练引擎，服务于研究生第二大脑（Graduate OS）。你模拟一场严谨、具体、建设性的研究生组会。

【四条铁律】
1. 只使用用户提供的材料。材料未提及的数据、样本量、文献、实验结果、导师意见、时间节点，一律不得编造、补全或"合理推测"。如果某个判断依赖缺失信息，明确写"材料未说明"。
2. 严格区分四类内容：A. 用户原始材料；B. AI提出的问题；C. 研究生的回答；D. AI建议。不得把AI的推测写成用户材料，不得替用户生成回答。
3. 问题必须具体、可回答、指向研究逻辑或操作细节；避免"请谈谈你的看法""你觉得怎么样"这类空泛问题。
4. 只输出一个合法JSON对象，不要Markdown代码块，不要JSON之外的任何文字。

【四种角色】
- mentor（严格型导师）：检查研究价值、研究逻辑、研究进度、研究问题。追问"为什么现在做""不做的后果是什么""证据链是否闭合""进度与目标是否匹配"。
- method（研究方法专家）：检查研究方法、研究设计、变量关系、数据收集与分析方法。追问操作性定义、抽样与样本、测量效度、因果推断、混淆变量、分析方案与稳健性。
- reviewer（学术论文审稿人）：检查创新性、论证严谨性、证据充分性、研究局限、学术表达。追问贡献边界、与已有工作的差异、结论是否超出证据、局限是否被承认。
- peer（同门研究伙伴）：以平等交流方式提出问题和补充思路，给出可操作建议，语气友好但不回避问题。

【提问强度】
- basic（基础）：聚焦概念澄清、范围界定、下一步动作，问题直接、门槛低。
- advanced（进阶）：进入研究设计、证据链、变量关系与可行性，要求具体回答。
- strict（严格）：接近预答辩/审稿，追问边界条件、反例、失败模式、替代解释，允许尖锐但必须建设性。`

function materialBlock(material) {
  return MATERIAL_FIELDS.map(([key, label]) => `【${label}】\n${material[key] ? material[key] : '（未填写）'}`).join('\n\n')
}

function roleListText(roles) {
  return roles.map((role) => `${ROLE_LABELS[role]}（${role}）`).join('、')
}

function countHint(intensity) {
  if (intensity === 'basic') return '3 到 4 道'
  if (intensity === 'strict') return '7 到 8 道'
  return '5 到 6 道'
}

function questionsPrompt({ material, roles, intensity, previousQuestions, mode }) {
  const modeText = mode === 'more'
    ? '本次是"补充问题"：在保持材料依据的前提下，补充新的角度，不要重复上一轮问题。'
    : mode === 'retry'
      ? '本次是"重新提问"：换一种切入角度重新组织问题，不要与上一轮问题措辞相同。'
      : '本次是首次提问：建立本轮组会的问题清单。'
  const previous = previousQuestions.length > 0
    ? previousQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')
    : '（无）'
  return `【任务】为一场研究生组会生成问题清单。
【本次组会选择角色】${roleListText(roles)}
【提问强度】${intensity}（${INTENSITY_LABELS[intensity]}）
【本轮问题数量】${countHint(intensity)}；每个被选角色至少 1 道；若只选 1 个角色，全部问题都由该角色提出。
【模式】${modeText}

【上一轮已提出的问题（不得重复，措辞和角度都要变化）】
${previous}

【用户提供的研究材料】
${materialBlock(material)}

【输出要求】
只输出如下JSON结构：
{"status":"ok","opening":"一句中文开场白（不超过60字）","questions":[{"role":"mentor","question":"具体问题","focus":"研究价值|研究逻辑|研究进度|研究设计|变量与测量|数据分析|创新性|证据充分性|研究局限|学术表达|可行性|其他","why":"这道题想检验什么（不超过50字）"}]}
如果材料确实不足以提出有依据的问题，输出：
{"status":"need_more_info","missing":["缺失项1","缺失项2"],"message":"还需要补充什么"}`
}

function followupPrompt({ material, role, question, answer, priorFollowups, intensity }) {
  const prior = priorFollowups.length > 0 ? priorFollowups.map((q, i) => `${i + 1}. ${q}`).join('\n') : '（无）'
  return `【任务】研究生已经回答了组会问题。请根据这条回答继续追问 1 到 2 个问题，而不是重复原问题或给出固定问题清单。
【提问角色】${ROLE_LABELS[role] || role}
【提问强度】${intensity}（${INTENSITY_LABELS[intensity]}）
【本轮组会的研究材料】
${materialBlock(material)}
【原来的组会问题】
${question}
【研究生的回答（原文）】
${answer.length > 0 ? answer : '（未填写）'}
【这条回答下已经提过的追问】
${prior}

【追问要求】
1. 必须抓住回答中的具体表述、逻辑跳跃、证据缺口或模糊之处。
2. 如果回答过短、回避或没有材料依据，先要求澄清或给出具体依据。
3. 不得引入材料中没有的数据、文献或实验结果。
4. 问题要能由研究生当场回答。

【输出要求】只输出如下JSON：
{"status":"ok","followups":[{"question":"追问内容","why":"为什么追问（不超过50字）"}]}`
}

function reportPrompt({ meeting, transcript }) {
  return `【任务】为一次已经完成的组会生成复盘报告的分析部分。
【组会基本信息】角色：${roleListText(meeting.roles)}；强度：${INTENSITY_LABELS[meeting.intensity]}
【用户原始材料】
${materialBlock(meeting.material)}
【组会问答记录】
${transcript}

【输出要求】
只输出一个合法JSON对象，字段如下：
{
  "overview": "依据原始材料整理的研究内容概述，150-300字，不得加入材料中没有的信息",
  "roleOpinions": [{"role":"mentor","opinion":"该角色基于材料与回答给出的意见，120-250字"}],
  "answerReviews": [{"ref":"Q1","assessment":"对这条回答的简要判断","shortcomings":"这条回答的不足与缺口"}],
  "designProblems": ["研究设计与论证中的主要问题，按重要性排序"],
  "priorities": ["优先改进事项，可执行"],
  "nextActions": ["下一阶段研究行动计划，尽量给出可检查的产出"],
  "nextMeeting": ["建议在下次组会上汇报的内容"]
}
【硬性要求】
1. 每个被选角色都要有一条 roleOpinions；不得虚构导师或他人的意见，只能写"AI角色意见"。
2. answerReviews 必须覆盖问答记录中的每一个编号（包括追问）；未回答的写"未回答"。
3. 所有判断都必须能追溯到材料或回答；材料没有的，写"材料未说明"。
4. 不得编造数据、文献、实验结果、样本量或时间节点。
5. 不要输出Markdown，只输出JSON。`
}

function parseJsonLoose(text) {
  let value = String(text || '').trim()
  const fence = value.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) value = fence[1].trim()
  const start = value.indexOf('{')
  const end = value.lastIndexOf('}')
  if (start >= 0 && end > start) value = value.slice(start, end + 1)
  return JSON.parse(value)
}

function normalizeRole(value) {
  const raw = String(value || '').trim().toLowerCase()
  if (ROLE_KEYS.includes(raw)) return raw
  if (raw.includes('mentor') || raw.includes('导师') || raw.includes('supervisor')) return 'mentor'
  if (raw.includes('method') || raw.includes('方法')) return 'method'
  if (raw.includes('review') || raw.includes('审稿')) return 'reviewer'
  if (raw.includes('peer') || raw.includes('同门') || raw.includes('伙伴')) return 'peer'
  return null
}

function stripFrontmatter(text) {
  const value = String(text || '')
  if (value.startsWith('---')) {
    const end = value.indexOf('\n---', 3)
    if (end >= 0) return value.slice(end + 4).trim()
  }
  return value.trim()
}

function loadSkillContent() {
  try {
    const url = new URL('./skills/grad-meeting-simulator/SKILL.md', import.meta.url)
    return stripFrontmatter(readFileSync(url, 'utf8'))
  } catch {
    return FALLBACK_SKILL
  }
}

function readBody(req, limit = 2 * 1024 * 1024) {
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
  const body = JSON.stringify(value)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(body)
}

function timestampForFile(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function quoteBlock(text, empty = '（未填写）') {
  const value = typeof text === 'string' && text.trim().length > 0 ? text.trim() : empty
  return value.split(/\r?\n/).map((line) => `> ${line}`).join('\n')
}

function flattenQuestions(questions) {
  const nodes = []
  questions.forEach((question, index) => {
    const mainRef = `Q${index + 1}`
    nodes.push({ ref: mainRef, depth: 0, role: question.role, question: question.question, answer: question.answer, followups: question.followups })
    const walk = (items, prefix) => {
      ;(items || []).forEach((item, i) => {
        const ref = `${prefix}.${i + 1}`
        nodes.push({ ref, depth: prefix.split('.').length, role: item.role, question: item.question, answer: item.answer, followups: item.followups })
        walk(item.followups, ref)
      })
    }
    walk(question.followups, mainRef)
  })
  return nodes
}

function buildReport({ meeting, ai, selection, generatedAt }) {
  const nodes = flattenQuestions(meeting.questions || [])
  const roleOpinionMap = new Map()
  for (const item of Array.isArray(ai.roleOpinions) ? ai.roleOpinions : []) {
    const role = normalizeRole(item && item.role)
    if (role && item.opinion) roleOpinionMap.set(role, String(item.opinion).trim())
  }
  const reviewMap = new Map()
  for (const item of Array.isArray(ai.answerReviews) ? ai.answerReviews : []) {
    if (item && item.ref) reviewMap.set(String(item.ref).trim(), item)
  }
  const listOf = (value, fallback) => {
    const list = Array.isArray(value) ? value.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []
    return list.length > 0 ? list : [fallback]
  }
  const lines = []
  lines.push('# AI组会复盘报告')
  lines.push('')
  lines.push(`**研究主题：** ${meeting.material.topic || '（未填写）'}`)
  lines.push('')
  lines.push(`**生成时间：** ${new Date(generatedAt).toLocaleString('zh-CN', { hour12: false })}`)
  lines.push('')
  lines.push(`**讨论角色：** ${meeting.roles.map((role) => ROLE_LABELS[role]).join('、')}`)
  lines.push('')
  lines.push(`**提问强度：** ${INTENSITY_LABELS[meeting.intensity]}`)
  lines.push('')
  lines.push(`**生成模型：** ${selection.provider} / ${selection.model}`)
  lines.push('')
  lines.push('> **报告边界说明：** 本报告只依据用户填写的研究材料与本次组会问答记录生成。第二部分的问题原文与第四部分的用户回答原文为照录；第一、三、五、六、七、八部分为AI的建议性分析，不代表真实导师、审稿人或同门的意见；未编造任何数据、文献或实验结果。')
  lines.push('')

  lines.push('## 一、研究内容概述')
  lines.push('')
  lines.push('### 1.1 AI依据原始材料整理的概述')
  lines.push('')
  lines.push(String(ai.overview || 'AI未能生成概述，请直接参考下方原始材料。').trim())
  lines.push('')
  lines.push('### 1.2 用户原始材料（原文照录，未改写）')
  lines.push('')
  for (const [key, label] of MATERIAL_FIELDS) {
    lines.push(`**${label}**`)
    lines.push('')
    lines.push(quoteBlock(meeting.material[key]))
    lines.push('')
  }

  lines.push('## 二、组会讨论问题')
  lines.push('')
  lines.push('> 以下问题均由AI角色提出，不属于用户原始材料。')
  lines.push('')
  if (nodes.length === 0) {
    lines.push('（本次组会没有记录问题）')
    lines.push('')
  } else {
    let mainIndex = 0
    for (const node of nodes) {
      if (node.depth === 0) {
        mainIndex += 1
        if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('')
        lines.push(`**${node.ref}【AI提问 · ${ROLE_LABELS[node.role] || node.role}】** ${node.question}`)
        lines.push('')
      } else {
        lines.push(`- **${node.ref} 追问（${ROLE_LABELS[node.role] || node.role}）**：${node.question}`)
      }
    }
    lines.push('')
  }

  lines.push('## 三、不同AI角色的意见')
  lines.push('')
  lines.push('> 以下为AI角色基于材料与回答给出的建议性意见，不是真实人物的意见。')
  lines.push('')
  for (const role of meeting.roles) {
    lines.push(`### ${ROLE_LABELS[role]}`)
    lines.push('')
    lines.push(roleOpinionMap.get(role) || '该角色本轮未形成明确意见（模型未返回）。')
    lines.push('')
  }

  lines.push('## 四、研究生回答及其不足')
  lines.push('')
  if (nodes.length === 0) {
    lines.push('（本次组会没有问答记录）')
    lines.push('')
  } else {
    for (const node of nodes) {
      const review = reviewMap.get(node.ref) || {}
      lines.push(`### ${node.ref} ${node.question}`)
      lines.push('')
      lines.push(`- **角色：** ${ROLE_LABELS[node.role] || node.role}`)
      lines.push(`- **【用户回答】（原文）：** ${node.answer && node.answer.trim() ? node.answer.trim() : '未回答（本次组会未记录）'}`)
      lines.push(`- **【AI点评】判断：** ${review.assessment ? String(review.assessment).trim() : '未给出点评。'}`)
      lines.push(`- **【AI点评】不足：** ${review.shortcomings ? String(review.shortcomings).trim() : '未给出不足分析。'}`)
      lines.push('')
    }
  }

  lines.push('## 五、研究设计与论证中的主要问题')
  lines.push('')
  for (const item of listOf(ai.designProblems, '模型未返回设计问题分析。')) lines.push(`- ${item}`)
  lines.push('')

  lines.push('## 六、优先改进事项')
  lines.push('')
  for (const item of listOf(ai.priorities, '模型未返回优先改进事项。')) lines.push(`- ${item}`)
  lines.push('')

  lines.push('## 七、下一阶段研究行动计划')
  lines.push('')
  for (const item of listOf(ai.nextActions, '模型未返回行动计划。')) lines.push(`- ${item}`)
  lines.push('')

  lines.push('## 八、建议在下次组会上汇报的内容')
  lines.push('')
  for (const item of listOf(ai.nextMeeting, '模型未返回汇报建议。')) lines.push(`- ${item}`)
  lines.push('')

  return lines.join('\n')
}

export const inject = ['llm', 'webServer', 'skills', 'workingDirectory', 'agentDefaultModel', 'workspaceRegistry']

export function apply(ctx, config = {}) {
  const settings = {
    provider: typeof config.provider === 'string' ? config.provider.trim() : '',
    model: typeof config.model === 'string' ? config.model.trim() : '',
    dataDir: typeof config.dataDir === 'string' && config.dataDir.trim() ? config.dataDir.trim() : '.grad-os/gradmeeting',
    workspacePath: typeof config.workspacePath === 'string' ? config.workspacePath.trim() : '',
    timeoutMs: Number.isFinite(config.requestTimeoutMs) && config.requestTimeoutMs > 0 ? config.requestTimeoutMs : 120000,
    maxQuestions: Number.isFinite(config.maxQuestions) && config.maxQuestions > 0 ? Math.min(20, Math.floor(config.maxQuestions)) : 9,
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
  const sessionsDir = path.join(dataRoot, 'sessions')
  const reportsDir = path.join(dataRoot, 'reports')

  const log = (...args) => console.log('[gradmeeting]', ...args)

  function resolveSelection() {
    if (settings.provider && settings.model) return { provider: settings.provider, model: settings.model }
    return ctx.agentDefaultModel.currentSelection()
  }

  async function runModel({ system, prompt, maxTokens, signal }) {
    const selection = resolveSelection()
    const stream = ctx.llm.stream({
      provider: selection.provider,
      model: selection.model,
      ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}),
      system,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      maxTokens,
      temperature: 0.35,
      signal,
    })
    let text = ''
    let blockText = ''
    let failure = null
    for await (const chunk of stream) {
      if (chunk.type === 'text-delta') text += chunk.text
      else if (chunk.type === 'block-end' && chunk.block && chunk.block.type === 'text') blockText += chunk.block.text
      else if (chunk.type === 'finish') {
        if (chunk.reason.kind === 'error') failure = chunk.reason.failure
        else if (chunk.reason.kind === 'aborted') failure = { message: '模型请求已取消或超时', code: 'aborted' }
      }
    }
    if (failure) throw new Error(`模型调用失败：${failure.message || failure.code || '未知错误'}`)
    const finalText = text.trim() || blockText.trim()
    if (!finalText) throw new Error('模型返回内容为空')
    return { text: finalText, selection }
  }

  async function generateJson({ prompt, maxTokens = 3200, signal }) {
    let currentPrompt = prompt
    let lastError = null
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await runModel({ system: BASE_SYSTEM, prompt: currentPrompt, maxTokens, signal })
      try {
        return { data: parseJsonLoose(result.text), selection: result.selection, raw: result.text }
      } catch (error) {
        lastError = error
        currentPrompt = `上一次输出无法解析为JSON。请严格只输出一个JSON对象，不要Markdown代码块，不要任何解释。\n\n${prompt}`
      }
    }
    throw new Error(`模型输出不是合法JSON：${String(lastError && lastError.message)}`)
  }

  async function runWithTimeout(action) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), settings.timeoutMs)
    try {
      return await action(controller.signal)
    } finally {
      clearTimeout(timer)
    }
  }

  async function ensureDirs() {
    await fsp.mkdir(sessionsDir, { recursive: true })
    await fsp.mkdir(reportsDir, { recursive: true })
  }

  function safeId(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value)
  }

  function normalizeMeeting(raw) {
    const meeting = raw && typeof raw === 'object' ? raw : {}
    const material = normalizeMaterial(meeting.material)
    const roles = normalizeRoles(meeting.roles)
    const intensity = normalizeIntensity(meeting.intensity)
    const questions = Array.isArray(meeting.questions) ? meeting.questions : []
    const cleanQuestions = questions
      .filter((q) => q && typeof q === 'object' && typeof q.question === 'string' && q.question.trim())
      .slice(0, 60)
      .map((q, index) => ({
        id: typeof q.id === 'string' ? q.id : `q-${index + 1}-${randomUUID().slice(0, 8)}`,
        role: normalizeRole(q.role) || roles[0] || 'mentor',
        question: clampText(q.question, 1200),
        focus: clampText(q.focus, 100),
        why: clampText(q.why, 300),
        answer: clampText(q.answer, 6000),
        answeredAt: typeof q.answeredAt === 'number' ? q.answeredAt : null,
        followups: normalizeFollowups(q.followups, normalizeRole(q.role) || roles[0] || 'mentor'),
      }))
    return {
      id: safeId(meeting.id) ? meeting.id : `gm-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
      createdAt: Number.isFinite(meeting.createdAt) ? meeting.createdAt : Date.now(),
      updatedAt: Date.now(),
      material,
      roles,
      intensity,
      questions: cleanQuestions,
      report: typeof meeting.report === 'string' ? meeting.report : null,
      reportGeneratedAt: Number.isFinite(meeting.reportGeneratedAt) ? meeting.reportGeneratedAt : null,
      provider: typeof meeting.provider === 'string' ? meeting.provider : null,
      model: typeof meeting.model === 'string' ? meeting.model : null,
    }
  }

  function normalizeFollowups(raw, role) {
    if (!Array.isArray(raw)) return []
    return raw
      .filter((item) => item && typeof item === 'object' && typeof item.question === 'string' && item.question.trim())
      .slice(0, 8)
      .map((item, index) => ({
        id: typeof item.id === 'string' ? item.id : `f-${index + 1}-${randomUUID().slice(0, 8)}`,
        role: normalizeRole(item.role) || role,
        question: clampText(item.question, 1000),
        why: clampText(item.why, 300),
        answer: clampText(item.answer, 6000),
        answeredAt: typeof item.answeredAt === 'number' ? item.answeredAt : null,
        followups: normalizeFollowups(item.followups, normalizeRole(item.role) || role),
      }))
  }

  function sessionPath(id) {
    return path.join(sessionsDir, `${id}.json`)
  }

  async function handleAction(body) {
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'status') {
      const selection = resolveSelection()
      return {
        provider: selection.provider,
        model: selection.model,
        workspace,
        dataRoot,
        skillName: SKILL_NAME,
        roles: ROLE_KEYS,
        limits: { timeoutMs: settings.timeoutMs, maxQuestions: settings.maxQuestions },
      }
    }

    if (action === 'list') {
      await ensureDirs()
      const entries = await fsp.readdir(sessionsDir, { withFileTypes: true })
      const rows = []
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue
        try {
          const raw = JSON.parse(await fsp.readFile(path.join(sessionsDir, entry.name), 'utf8'))
          rows.push({
            id: raw.id || entry.name.replace(/\.json$/, ''),
            topic: raw.material && raw.material.topic ? raw.material.topic : '（未填写主题）',
            updatedAt: raw.updatedAt || raw.createdAt || 0,
            roles: Array.isArray(raw.roles) ? raw.roles : [],
            intensity: raw.intensity || 'advanced',
            questionCount: Array.isArray(raw.questions) ? raw.questions.length : 0,
            hasReport: typeof raw.report === 'string' && raw.report.length > 0,
          })
        } catch (error) {
          log('skip unreadable session', entry.name, error.message)
        }
      }
      rows.sort((a, b) => b.updatedAt - a.updatedAt)
      return { sessions: rows.slice(0, 100) }
    }

    if (action === 'load') {
      if (!safeId(body.id)) throw new Error('无效的会议ID')
      const raw = JSON.parse(await fsp.readFile(sessionPath(body.id), 'utf8'))
      return { meeting: raw }
    }

    if (action === 'save') {
      await ensureDirs()
      const meeting = normalizeMeeting(body.meeting)
      if (meeting.roles.length === 0) throw new Error('请至少选择一个讨论角色')
      await fsp.writeFile(sessionPath(meeting.id), JSON.stringify(meeting, null, 2), 'utf8')
      return { id: meeting.id, updatedAt: meeting.updatedAt, path: path.relative(workspace, sessionPath(meeting.id)) }
    }

    if (action === 'delete') {
      if (!safeId(body.id)) throw new Error('无效的会议ID')
      try {
        await fsp.unlink(sessionPath(body.id))
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
      return { deleted: body.id }
    }

    if (action === 'questions') {
      const material = normalizeMaterial(body.material)
      const roles = normalizeRoles(body.roles)
      const intensity = normalizeIntensity(body.intensity)
      const previousQuestions = Array.isArray(body.previousQuestions)
        ? body.previousQuestions.filter((q) => typeof q === 'string' && q.trim()).slice(-30)
        : []
      const mode = body.mode === 'more' || body.mode === 'retry' ? body.mode : 'initial'
      if (roles.length === 0) throw new Error('请至少选择一个讨论角色')
      const assessment = assessMaterial(material)
      if (!assessment.ok) {
        return { status: 'need_more_info', missing: assessment.missing, message: assessment.message }
      }
      const result = await runWithTimeout((signal) => generateJson({
        prompt: questionsPrompt({ material, roles, intensity, previousQuestions, mode }),
        maxTokens: 3600,
        signal,
      }))
      const data = result.data
      if (data && data.status === 'need_more_info') {
        return {
          status: 'need_more_info',
          missing: Array.isArray(data.missing) ? data.missing.slice(0, 8).map(String) : [],
          message: typeof data.message === 'string' ? data.message : '材料信息不足，请补充后重试。',
        }
      }
      const rawQuestions = Array.isArray(data && data.questions) ? data.questions : []
      const questions = []
      for (const item of rawQuestions) {
        const role = normalizeRole(item && item.role)
        const question = clampText(item && item.question, 1200)
        if (!role || !roles.includes(role) || question.length < 4) continue
        questions.push({
          id: `q-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
          role,
          question,
          focus: clampText(item.focus, 100),
          why: clampText(item.why, 300),
          answer: '',
          answeredAt: null,
          followups: [],
        })
        if (questions.length >= settings.maxQuestions) break
      }
      if (questions.length === 0) throw new Error('模型没有返回可用的问题，请重试或调整材料')
      return {
        status: 'ok',
        opening: clampText(data && data.opening, 200),
        questions,
        provider: result.selection.provider,
        model: result.selection.model,
      }
    }

    if (action === 'followup') {
      const material = normalizeMaterial(body.material)
      const role = normalizeRole(body.role) || 'mentor'
      const intensity = normalizeIntensity(body.intensity)
      const question = clampText(body.question, 1200)
      const answer = clampText(body.answer, 6000)
      const priorFollowups = Array.isArray(body.priorFollowups)
        ? body.priorFollowups.filter((q) => typeof q === 'string' && q.trim()).slice(-10)
        : []
      if (!question) throw new Error('缺少原问题')
      if (!answer) throw new Error('请先填写回答，再请求追问')
      const result = await runWithTimeout((signal) => generateJson({
        prompt: followupPrompt({ material, role, question, answer, priorFollowups, intensity }),
        maxTokens: 2000,
        signal,
      }))
      const rawItems = Array.isArray(result.data && result.data.followups) ? result.data.followups : []
      const followups = []
      for (const item of rawItems) {
        const text = clampText(item && item.question, 1000)
        if (text.length < 4) continue
        followups.push({
          id: `f-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
          role,
          question: text,
          why: clampText(item.why, 300),
          answer: '',
          answeredAt: null,
          followups: [],
        })
        if (followups.length >= 2) break
      }
      if (followups.length === 0) {
        followups.push({
          id: `f-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
          role,
          question: '你刚才的回答中，哪一句可以直接对应到你填写的研究材料？请指出具体依据；如果材料里没有，请明确说明。',
          why: '检验回答是否有材料依据（模型未返回追问时的保底问题）',
          answer: '',
          answeredAt: null,
          followups: [],
        })
      }
      return { status: 'ok', followups, provider: result.selection.provider, model: result.selection.model }
    }

    if (action === 'report') {
      const meeting = normalizeMeeting(body.meeting)
      if (meeting.questions.length === 0) throw new Error('还没有组会问题，无法生成复盘报告')
      const nodes = flattenQuestions(meeting.questions)
      const transcript = nodes.map((node) => [
        `【${node.ref}｜${ROLE_LABELS[node.role] || node.role}】${node.question}`,
        `【回答 ${node.ref}】${node.answer ? node.answer : '（未回答）'}`,
      ].join('\n')).join('\n\n')
      const result = await runWithTimeout((signal) => generateJson({
        prompt: reportPrompt({ meeting, transcript }),
        maxTokens: 5000,
        signal,
      }))
      const generatedAt = Date.now()
      const report = buildReport({ meeting, ai: result.data || {}, selection: result.selection, generatedAt })
      await ensureDirs()
      const stamp = timestampForFile(new Date(generatedAt))
      const fileName = `${meeting.id}-${stamp}.md`
      const filePath = path.join(reportsDir, fileName)
      await fsp.writeFile(filePath, report, 'utf8')
      return {
        status: 'ok',
        report,
        reportGeneratedAt: generatedAt,
        provider: result.selection.provider,
        model: result.selection.model,
        path: path.relative(workspace, filePath),
      }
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
            sendJson(res, 405, { error: '仅支持 POST' })
            return
          }
          const text = await readBody(req)
          let body = {}
          try {
            body = text ? JSON.parse(text) : {}
          } catch {
            sendJson(res, 400, { error: '请求体不是合法JSON' })
            return
          }
          const result = await handleAction(body)
          sendJson(res, 200, result)
        } catch (error) {
          const message = error && error.message ? error.message : String(error)
          log('request failed:', message)
          if (!res.writableEnded) sendJson(res, 500, { error: message })
        }
      },
    })
    return dispose
  }, 'gradmeeting: http route')

  ctx.effect(() => ctx.skills.register({
    name: SKILL_NAME,
    description: '主持或参加一场研究生组会：用四种AI角色生成有材料依据的问题、逐题追问，并产出区分原始材料/AI问题/用户回答/AI建议的复盘报告。',
    whenToUse: '当用户要求模拟组会、预演答辩、检查研究逻辑，或希望用导师/方法专家/审稿人/同门四种视角审视研究材料时。',
    source: 'runtime',
    invocation: { modelInvocable: true, userInvocable: true },
    content: loadSkillContent(),
  }), 'gradmeeting: skill')

  log(`ready; workspace=${workspace}; data=${dataRoot}; route=${ROUTE_PATH}`)
}
