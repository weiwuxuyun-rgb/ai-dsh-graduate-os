window.__ModuleLoader__.load({
  id: '@grad-os/gradmeeting',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    // ---------------------------------------------------------------------
    // Copy (Chinese-first; metadata locales live in locale/*.json)
    // ---------------------------------------------------------------------
    const DICT_ZH = {
      title: 'AI组会模拟室',
      subtitle: 'Graduate OS · 研究生第二大脑',
      tabDiscussion: '组会讨论',
      tabReport: '复盘报告',
      tabHistory: '历史记录',
      generate: '生成组会问题',
      more: '补充问题',
      retry: '重新提问',
      report: '生成复盘报告',
      save: '保存',
      reset: '新建',
    }
    const DICT_EN = {
      title: 'AI group meeting simulator',
      subtitle: 'Graduate OS · research training workbench',
      tabDiscussion: 'Discussion',
      tabReport: 'Debrief',
      tabHistory: 'History',
      generate: 'Generate questions',
      more: 'Add questions',
      retry: 'Regenerate',
      report: 'Generate debrief',
      save: 'Save',
      reset: 'New',
    }
    let tr = (key) => DICT_ZH[key] || key

    // ---------------------------------------------------------------------
    // Domain constants
    // ---------------------------------------------------------------------
    const ROLE_KEYS = ['mentor', 'method', 'reviewer', 'peer']
    const ROLES = {
      mentor: {
        label: '严格型导师',
        short: '导师',
        token: '--dsw-alias-state-error-primary',
        desc: '检查研究价值、研究逻辑、研究进度和研究问题，提出有针对性的追问。',
        focus: ['研究价值', '研究逻辑', '研究进度', '问题追问'],
      },
      method: {
        label: '研究方法专家',
        short: '方法',
        token: '--dsw-alias-brand-primary',
        desc: '检查研究方法、研究设计、变量关系、数据收集和分析方法。',
        focus: ['研究设计', '变量关系', '数据收集', '分析方法'],
      },
      reviewer: {
        label: '学术论文审稿人',
        short: '审稿',
        token: '--dsw-alias-state-warn-primary',
        desc: '检查创新性、论证严谨性、证据充分性、研究局限和学术表达。',
        focus: ['创新性', '论证严谨', '证据充分', '研究局限'],
      },
      peer: {
        label: '同门研究伙伴',
        short: '同门',
        token: '--dsw-alias-state-success-primary',
        desc: '以平等交流的方式提出问题，提供思路补充和可操作的建议。',
        focus: ['平等交流', '思路补充', '可操作建议'],
      },
    }
    const ROLE_LABELS = Object.fromEntries(ROLE_KEYS.map((key) => [key, ROLES[key].label]))
    const INTENSITIES = [
      { id: 'basic', label: '基础', hint: '概念澄清 · 范围界定 · 下一步动作' },
      { id: 'advanced', label: '进阶', hint: '研究设计 · 证据链 · 可行性' },
      { id: 'strict', label: '严格', hint: '边界条件 · 反例 · 失败模式' },
    ]
    const FIELDS = [
      { key: 'topic', label: '研究主题', hint: '一句话说明研究对象与核心问题', rows: 2, placeholder: '例：短视频使用时长对大学生注意力的影响研究' },
      { key: 'background', label: '研究背景', hint: '为什么做、已有讨论、现实或理论背景', rows: 3, placeholder: '只写你已经掌握的背景，不必编造文献' },
      { key: 'goals', label: '研究目标', hint: '希望回答的研究问题与预期产出', rows: 2, placeholder: '例：检验使用时长与注意力指标之间的关系，并识别中介机制' },
      { key: 'progress', label: '当前研究进展', hint: '目前做到哪一步、处于什么阶段', rows: 2, placeholder: '例：已完成文献梳理与问卷初稿，尚未正式施测' },
      { key: 'completed', label: '已完成的工作', hint: '已经完成的具体工作与产出', rows: 2, placeholder: '例：完成 30 人预调研、修订量表、搭建分析脚本' },
      { key: 'difficulties', label: '遇到的困难', hint: '卡点、争议、资源限制或方法上的不确定', rows: 3, placeholder: '例：抽样渠道有限；因果推断部分不确定如何处理' },
      { key: 'reportContent', label: '组会汇报内容', hint: '本次组会准备讲什么', rows: 3, placeholder: '例：汇报研究设计、预调研结果与下一步抽样方案' },
      { key: 'focusQuestions', label: '希望重点讨论的问题', hint: '最想请组会帮忙判断的问题', rows: 2, placeholder: '例：当前设计能否支持因果结论？样本量是否足够？' },
    ]

    // ---------------------------------------------------------------------
    // Client store
    // ---------------------------------------------------------------------
    const DRAFT_KEY = 'grados.gradmeeting.draft.v1'

    function emptyMaterial() {
      const material = {}
      for (const field of FIELDS) material[field.key] = ''
      return material
    }
    function newMeetingId() {
      return `gm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    }
    function emptyMeeting() {
      return {
        id: newMeetingId(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        material: emptyMaterial(),
        roles: ['mentor', 'method', 'reviewer', 'peer'],
        intensity: 'advanced',
        questions: [],
        report: null,
        reportStale: false,
        reportGeneratedAt: null,
        provider: null,
        model: null,
      }
    }

    function normalizeClientNode(raw, depth) {
      if (!raw || typeof raw !== 'object' || typeof raw.question !== 'string' || !raw.question.trim()) return null
      const role = ROLE_KEYS.includes(raw.role) ? raw.role : 'mentor'
      const children = depth < 4 && Array.isArray(raw.followups)
        ? raw.followups.map((item) => normalizeClientNode(item, depth + 1)).filter(Boolean)
        : []
      return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        role,
        question: String(raw.question),
        focus: typeof raw.focus === 'string' ? raw.focus : '',
        why: typeof raw.why === 'string' ? raw.why : '',
        answer: typeof raw.answer === 'string' ? raw.answer : '',
        answeredAt: Number.isFinite(raw.answeredAt) ? raw.answeredAt : null,
        followups: children,
      }
    }

    /**
     * Defensive projection for values loaded from disk or localStorage. A corrupt
     * session file must never crash the slot entry.
     */
    function normalizeClientMeeting(raw) {
      const base = emptyMeeting()
      if (!raw || typeof raw !== 'object') return base
      const material = { ...base.material }
      if (raw.material && typeof raw.material === 'object') {
        for (const field of FIELDS) {
          material[field.key] = typeof raw.material[field.key] === 'string' ? raw.material[field.key] : ''
        }
      }
      const roles = Array.isArray(raw.roles) ? raw.roles.filter((role) => ROLE_KEYS.includes(role)) : base.roles
      const intensity = INTENSITIES.some((item) => item.id === raw.intensity) ? raw.intensity : 'advanced'
      const questions = Array.isArray(raw.questions)
        ? raw.questions.map((item) => normalizeClientNode(item, 0)).filter(Boolean).slice(0, 60)
        : []
      return {
        ...base,
        id: typeof raw.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(raw.id) ? raw.id : base.id,
        createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : base.createdAt,
        updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : base.updatedAt,
        material,
        roles,
        intensity,
        questions,
        report: typeof raw.report === 'string' && raw.report.length > 0 ? raw.report : null,
        reportStale: raw.reportStale === true,
        reportGeneratedAt: Number.isFinite(raw.reportGeneratedAt) ? raw.reportGeneratedAt : null,
        provider: typeof raw.provider === 'string' ? raw.provider : null,
        model: typeof raw.model === 'string' ? raw.model : null,
      }
    }

    let state = {
      open: false,
      tab: 'discussion',
      busy: '',
      error: '',
      toast: '',
      notice: null,
      status: null,
      meeting: emptyMeeting(),
      history: [],
      reportPath: '',
      hydrated: false,
      dataLoaded: false,
    }
    const listeners = new Set()
    function emit() {
      for (const listener of listeners) listener()
    }
    function setState(patch) {
      state = { ...state, ...patch }
      emit()
    }
    function updateMeeting(mutator) {
      const next = mutator(state.meeting)
      next.updatedAt = Date.now()
      setState({ meeting: next })
      persistDraft(next)
      return next
    }
    function persistDraft(meeting) {
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(meeting))
      } catch {
        // Draft persistence is best effort.
      }
    }
    let toastTimer = null
    function toast(message) {
      setState({ toast: message })
      if (toastTimer) window.clearTimeout(toastTimer)
      toastTimer = window.setTimeout(() => setState({ toast: '' }), 2800)
    }

    function subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
    function getSnapshot() {
      return state
    }
    const useSync = React.useSyncExternalStore || null
    function useStore() {
      if (useSync) return useSync(subscribe, getSnapshot)
      const [, force] = React.useState(0)
      React.useEffect(() => subscribe(() => force((value) => value + 1)), [])
      return state
    }

    async function api(action, payload) {
      const response = await window.fetch('/api/gradmeeting', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...(payload || {}) }),
      })
      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }
      if (!response.ok) {
        throw new Error((data && data.error) || `本地服务返回 HTTP ${response.status}`)
      }
      if (!data) throw new Error('本地服务返回为空')
      if (data.error) throw new Error(data.error)
      return data
    }

    function clientAssess(material) {
      if (!material.topic || material.topic.trim().length < 2) {
        return { ok: false, missing: ['研究主题'], message: '请先填写研究主题。系统不会在没有主题的情况下编造研究内容。' }
      }
      const substantial = FIELDS.filter((field) => field.key !== 'topic' && (material[field.key] || '').trim().length >= 6)
      const total = FIELDS.reduce((sum, field) => sum + (material[field.key] || '').trim().length, 0)
      if (substantial.length < 2 || total < 30) {
        const missing = FIELDS.filter((field) => field.key !== 'topic' && (material[field.key] || '').trim().length < 6).map((field) => field.label)
        return {
          ok: false,
          missing,
          message: '当前材料信息不足，组会无法提出有依据的问题。请至少补充研究背景、研究目标、当前进展等两项实质内容（每项不少于 6 个字）。',
        }
      }
      return { ok: true }
    }

    function allQuestionTexts(questions) {
      const texts = []
      const walk = (items) => {
        for (const item of items || []) {
          if (item.question) texts.push(item.question)
          walk(item.followups)
        }
      }
      walk(questions)
      return texts
    }
    function hasAnswers(questions) {
      const walk = (items) => (items || []).some((item) => (item.answer && item.answer.trim()) || walk(item.followups))
      return walk(questions)
    }
    function updateNode(questions, id, updater) {
      return questions.map((question) => {
        if (question.id === id) return updater(question)
        if (question.followups && question.followups.length > 0) {
          const followups = updateNode(question.followups, id, updater)
          if (followups !== question.followups) return { ...question, followups }
        }
        return question
      })
    }
    function findNode(questions, id, depth = 0) {
      for (const question of questions) {
        if (question.id === id) return { node: question, depth }
        const found = findNode(question.followups || [], id, depth + 1)
        if (found) return found
      }
      return null
    }
    function countQuestions(questions) {
      let total = 0
      const walk = (items) => {
        for (const item of items || []) {
          total += 1
          walk(item.followups)
        }
      }
      walk(questions)
      return total
    }
    function formatTime(value) {
      if (!value) return ''
      try {
        return new Date(value).toLocaleString('zh-CN', { hour12: false })
      } catch {
        return ''
      }
    }
    function hasWork(meeting) {
      if (!meeting) return false
      if (Array.isArray(meeting.questions) && meeting.questions.length > 0) return true
      return FIELDS.some((field) => (meeting.material && meeting.material[field.key] ? meeting.material[field.key].trim() : '').length > 0)
    }
    function safeFileName(value, fallback) {
      const base = String(value || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim()
      return (base || fallback).slice(0, 60)
    }

    // ---------------------------------------------------------------------
    // Store actions
    // ---------------------------------------------------------------------
    const store = {
      subscribe,
      getSnapshot,
      open() {
        setState({ open: true })
        store.ensureData()
      },
      close() {
        const meeting = state.meeting
        const hasDiscussion = Array.isArray(meeting.questions) && meeting.questions.length > 0 && !meeting.report
        if (hasDiscussion && !window.confirm('讨论尚未生成复盘报告。关闭工作台？已提交的回答会保留在草稿中，但未提交的文本框内容可能丢失。')) return
        setState({ open: false })
      },
      setTab(tab) {
        setState({ tab })
      },
      setMaterial(key, value) {
        updateMeeting((meeting) => ({ ...meeting, material: { ...meeting.material, [key]: value } }))
      },
      toggleRole(role) {
        updateMeeting((meeting) => {
          const roles = meeting.roles.includes(role) ? meeting.roles.filter((item) => item !== role) : [...meeting.roles, role]
          return { ...meeting, roles }
        })
      },
      setIntensity(intensity) {
        updateMeeting((meeting) => ({ ...meeting, intensity }))
      },
      reset() {
        if (hasWork(state.meeting) && !window.confirm('新建会清空当前材料、问答与报告（已保存的历史记录不受影响），确定继续吗？')) return
        const next = emptyMeeting()
        setState({ meeting: next, notice: null, reportPath: '', tab: 'discussion', error: '' })
        persistDraft(next)
        toast('已新建一次组会')
      },
      async ensureData() {
        if (state.dataLoaded && state.status) return
        setState({ dataLoaded: true })
        try {
          const status = await api('status')
          setState({ status })
        } catch (error) {
          setState({ error: `无法连接本地服务：${error.message}` })
        }
        try {
          const result = await api('list')
          setState({ history: result.sessions || [] })
        } catch {
          // History is non-critical.
        }
      },
      async refreshHistory() {
        try {
          const result = await api('list')
          setState({ history: result.sessions || [] })
        } catch (error) {
          setState({ error: error.message })
        }
      },
      autoSave(meeting) {
        api('save', { meeting })
          .then((result) => {
            if (result.id && state.meeting.id !== result.id) {
              updateMeeting((current) => ({ ...current, id: result.id }))
            }
          })
          .catch((error) => {
            setState({ error: `自动保存失败，当前内容尚未写入磁盘：${error.message}` })
          })
      },
      async generateQuestions(mode) {
        const meeting = state.meeting
        if (meeting.roles.length === 0) {
          toast('请至少选择一个讨论角色')
          return
        }
        if (mode === 'retry' && meeting.questions.length > 0 && !window.confirm('重新提问会替换当前全部问答，确定继续吗？')) return
        if (mode === 'initial' && meeting.questions.length > 0 && !window.confirm('当前已有组会问题。重新生成会替换现有问答，确定继续吗？')) return
        const assessment = clientAssess(meeting.material)
        if (!assessment.ok) {
          setState({ notice: assessment, tab: 'discussion', error: '' })
          return
        }
        setState({
          busy: mode === 'more' ? 'AI正在补充新的组会问题…' : mode === 'retry' ? 'AI正在重新组织组会问题…' : 'AI正在组织组会问题…',
          error: '',
          notice: null,
        })
        try {
          const previousQuestions = mode === 'initial' ? [] : allQuestionTexts(meeting.questions)
          const result = await api('questions', {
            material: meeting.material,
            roles: meeting.roles,
            intensity: meeting.intensity,
            previousQuestions,
            mode,
          })
          if (result.status === 'need_more_info') {
            setState({ busy: '', notice: { missing: result.missing || [], message: result.message || '材料不足。' } })
            return
          }
          const incoming = (result.questions || []).map((question) => ({
            ...question,
            answer: '',
            answeredAt: null,
            followups: [],
          }))
          const updated = updateMeeting((current) => ({
            ...current,
            questions: mode === 'more' ? [...current.questions, ...incoming] : incoming,
            provider: result.provider || current.provider,
            model: result.model || current.model,
            report: mode === 'retry' ? null : current.report,
            reportStale: mode === 'retry' ? false : current.report ? true : current.reportStale,
          }))
          store.autoSave(updated)
          setState({
            busy: '',
            tab: 'discussion',
            reportPath: '',
            toast: mode === 'more' ? '已补充新的组会问题' : mode === 'retry' ? '已重新生成组会问题' : '已生成组会问题',
          })
        } catch (error) {
          setState({ busy: '', error: error.message })
        }
      },
      async answerNode(id, answer, askFollowup) {
        const found = findNode(state.meeting.questions, id)
        if (!found) return
        const { node, depth } = found
        if (!answer || !answer.trim()) {
          toast('请先填写回答')
          return
        }
        const nextMeeting = updateMeeting((meeting) => ({
          ...meeting,
          questions: updateNode(meeting.questions, id, (item) => ({
            ...item,
            answer: answer.trim(),
            answeredAt: Date.now(),
          })),
          reportStale: meeting.report ? true : meeting.reportStale,
        }))
        if (!askFollowup) {
          toast('回答已保存')
          store.autoSave(nextMeeting)
          return
        }
        setState({ busy: 'AI正在根据你的回答继续追问…', error: '' })
        try {
          const result = await api('followup', {
            material: nextMeeting.material,
            role: node.role,
            question: node.question,
            answer: answer.trim(),
            priorFollowups: (node.followups || []).map((item) => item.question),
            intensity: nextMeeting.intensity,
          })
          const followups = (result.followups || []).map((item) => ({
            ...item,
            answer: '',
            answeredAt: null,
            followups: [],
          }))
          const updated = updateMeeting((meeting) => ({
            ...meeting,
            questions: updateNode(meeting.questions, id, (item) => ({
              ...item,
              followups: [...(item.followups || []), ...followups],
            })),
            reportStale: meeting.report ? true : meeting.reportStale,
          }))
          setState({ busy: '', toast: depth === 0 ? '已生成追问，请继续作答' : '已继续追问一层' })
          store.autoSave(updated)
        } catch (error) {
          setState({ busy: '', error: error.message })
        }
      },
      async generateReport() {
        const meeting = state.meeting
        if (meeting.roles.length === 0) {
          toast('请至少选择一个讨论角色后再生成报告')
          return
        }
        if (meeting.questions.length === 0) {
          toast('请先生成组会问题')
          return
        }
        if (!hasAnswers(meeting.questions) && !window.confirm('当前没有任何回答，报告会大量标注「未回答」，仍要生成吗？')) return
        setState({ busy: 'AI正在整理复盘报告…', error: '', tab: 'report' })
        try {
          const result = await api('report', { meeting })
          const updated = updateMeeting((current) => ({
            ...current,
            report: result.report,
            reportStale: false,
            reportGeneratedAt: result.reportGeneratedAt,
            provider: result.provider || current.provider,
            model: result.model || current.model,
          }))
          setState({ busy: '', reportPath: result.path || '', tab: 'report', toast: '复盘报告已生成' })
          store.autoSave(updated)
        } catch (error) {
          setState({ busy: '', error: error.message })
        }
      },
      async saveNow() {
        if (state.meeting.roles.length === 0) {
          toast('请至少选择一个讨论角色')
          return
        }
        setState({ busy: '正在保存…', error: '' })
        try {
          const result = await api('save', { meeting: state.meeting })
          if (result.id && state.meeting.id !== result.id) {
            updateMeeting((current) => ({ ...current, id: result.id }))
          }
          setState({ busy: '' })
          toast(`已保存：${result.path}`)
          store.refreshHistory()
        } catch (error) {
          setState({ busy: '', error: error.message })
        }
      },
      async loadSession(id) {
        if (hasWork(state.meeting) && !window.confirm('载入历史记录会替换当前工作台内容，确定继续吗？')) return
        setState({ busy: '正在载入组会记录…', error: '' })
        try {
          const result = await api('load', { id })
          const meeting = normalizeClientMeeting(result.meeting)
          setState({ meeting, busy: '', notice: null, tab: 'discussion', reportPath: '' })
          persistDraft(meeting)
          toast('已载入历史组会')
        } catch (error) {
          setState({ busy: '', error: error.message })
        }
      },
      async deleteSession(id) {
        if (!window.confirm('确定删除这条组会记录吗？该操作不可恢复。')) return
        try {
          await api('delete', { id })
          toast('已删除组会记录')
          store.refreshHistory()
        } catch (error) {
          setState({ error: error.message })
        }
      },
      async copyReport() {
        const text = state.meeting.report
        if (!text) return
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text)
          } else {
            throw new Error('clipboard unavailable')
          }
          toast('复盘报告已复制')
        } catch {
          try {
            const area = document.createElement('textarea')
            area.value = text
            area.style.position = 'fixed'
            area.style.opacity = '0'
            document.body.appendChild(area)
            area.select()
            document.execCommand('copy')
            document.body.removeChild(area)
            toast('复盘报告已复制')
          } catch {
            setState({ error: '复制失败，请手动选择报告文本。' })
          }
        }
      },
      downloadReport() {
        const text = state.meeting.report
        if (!text) return
        const title = safeFileName(state.meeting.material.topic, 'AI组会复盘报告')
        const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = `${title}-复盘报告.md`
        document.body.appendChild(anchor)
        anchor.click()
        document.body.removeChild(anchor)
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        toast('已开始下载 Markdown 报告')
      },
      downloadJson() {
        const title = safeFileName(state.meeting.material.topic, '组会记录')
        const blob = new Blob([JSON.stringify(state.meeting, null, 2)], { type: 'application/json;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = `${title}-组会记录.json`
        document.body.appendChild(anchor)
        anchor.click()
        document.body.removeChild(anchor)
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        toast('已开始下载 JSON 记录')
      },
      hydrateFromDraft() {
        try {
          const raw = window.localStorage.getItem(DRAFT_KEY)
          if (!raw) return
          const parsed = JSON.parse(raw)
          if (!parsed || typeof parsed !== 'object') return
          setState({ meeting: normalizeClientMeeting(parsed) })
        } catch {
          // Ignore a malformed draft.
        }
      },
    }

    // ---------------------------------------------------------------------
    // Small UI primitives
    // ---------------------------------------------------------------------
    function icon(path, size = 16, viewBox = '0 0 24 24') {
      return h('svg', {
        width: size,
        height: size,
        viewBox,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block', flex: '0 0 auto' },
      }, path.map((d, index) => (typeof d === 'string' ? h('path', { key: index, d }) : h(d.tag, { key: index, ...d.attrs }))))
    }
    const BookIcon = (props) => icon([
      'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5Z',
      'M4 20.5A2.5 2.5 0 0 1 6.5 18H20',
      'M8 7h8M8 11h5',
    ], (props && props.size) || 16)
    const CloseIcon = (props) => icon(['M6 6l12 12M18 6 6 18'], (props && props.size) || 16)
    const SparkIcon = (props) => icon([
      'M12 3l1.7 4.6L18 9.3l-4.3 1.7L12 15.6l-1.7-4.6L6 9.3l4.3-1.7L12 3Z',
      'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z',
    ], (props && props.size) || 16)
    const CopyIcon = (props) => icon([
      'M9 9h10v12H9z',
      'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
    ], (props && props.size) || 16)
    const DownloadIcon = (props) => icon(['M12 3v12', 'M7 10l5 5 5-5', 'M4 20h16'], (props && props.size) || 16)
    const SaveIcon = (props) => icon(['M5 3h11l3 3v15H5z', 'M8 3v6h8V3', 'M8 15h8'], (props && props.size) || 16)
    const RefreshIcon = (props) => icon(['M20 11a8 8 0 1 0-2.3 6.7', 'M20 4v7h-7'], (props && props.size) || 16)
    const PlusIcon = (props) => icon(['M12 5v14M5 12h14'], (props && props.size) || 16)
    const TrashIcon = (props) => icon(['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 14h10l1-14', 'M10 11v6M14 11v6'], (props && props.size) || 16)
    const SendIcon = (props) => icon(['M4 12l16-8-6 16-3-6-7-2Z'], (props && props.size) || 16)
    const AlertIcon = (props) => icon(['M12 3l9 17H3L12 3Z', 'M12 9v5', { tag: 'circle', attrs: { cx: 12, cy: 17.2, r: 0.9, fill: 'currentColor', stroke: 'none' } }], (props && props.size) || 16)

    function Badge(props) {
      return h('span', { className: `dgm-badge ${props.className || ''}`, style: props.style }, props.children)
    }

    function RoleBadge({ role, small }) {
      const meta = ROLES[role] || ROLES.mentor
      return h('span', {
        className: `dgm-role-badge${small ? ' dgm-role-badge-sm' : ''}`,
        style: { '--dgm-role': `var(${meta.token})` },
      }, h('span', { className: 'dgm-role-dot' }), meta.label)
    }

    // ---------------------------------------------------------------------
    // Markdown (bounded, no raw HTML)
    // ---------------------------------------------------------------------
    function renderInline(text, keyPrefix) {
      const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
      return parts.map((part, index) => {
        if (!part) return null
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return h('strong', { key: `${keyPrefix}-b${index}` }, part.slice(2, -2))
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return h('code', { key: `${keyPrefix}-c${index}`, className: 'dgm-inline-code' }, part.slice(1, -1))
        }
        return part
      })
    }
    function Markdown({ text }) {
      if (!text) return null
      const lines = String(text).split(/\r?\n/)
      const blocks = []
      let list = null
      let quote = null
      const flushList = () => {
        if (!list) return
        const tag = list.ordered ? 'ol' : 'ul'
        blocks.push(h(tag, { key: `list-${blocks.length}`, className: 'dgm-md-list' }, list.items.map((item, index) => h('li', { key: index }, renderInline(item, `li-${blocks.length}-${index}`)))))
        list = null
      }
      const flushQuote = () => {
        if (!quote) return
        blocks.push(h('blockquote', { key: `quote-${blocks.length}`, className: 'dgm-md-quote' }, quote.map((item, index) => h('p', { key: index }, renderInline(item, `q-${blocks.length}-${index}`)))))
        quote = null
      }
      for (const rawLine of lines) {
        const line = rawLine.replace(/\s+$/, '')
        const orderMatch = line.match(/^\s*(\d+)\.\s+(.*)$/)
        const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/)
        if (orderMatch) {
          flushQuote()
          if (!list || !list.ordered) { flushList(); list = { ordered: true, items: [] } }
          list.items.push(orderMatch[2])
          continue
        }
        if (bulletMatch) {
          flushQuote()
          if (!list || list.ordered) { flushList(); list = { ordered: false, items: [] } }
          list.items.push(bulletMatch[1])
          continue
        }
        flushList()
        if (/^\s*>\s?/.test(line)) {
          if (!quote) quote = []
          quote.push(line.replace(/^\s*>\s?/, ''))
          continue
        }
        flushQuote()
        if (!line.trim()) {
          blocks.push(h('div', { key: `gap-${blocks.length}`, className: 'dgm-md-gap' }))
          continue
        }
        if (line.startsWith('### ')) {
          blocks.push(h('h4', { key: `h4-${blocks.length}`, className: 'dgm-md-h4' }, renderInline(line.slice(4), `h4-${blocks.length}`)))
          continue
        }
        if (line.startsWith('## ')) {
          blocks.push(h('h3', { key: `h3-${blocks.length}`, className: 'dgm-md-h3' }, renderInline(line.slice(3), `h3-${blocks.length}`)))
          continue
        }
        if (line.startsWith('# ')) {
          blocks.push(h('h2', { key: `h2-${blocks.length}`, className: 'dgm-md-h2' }, renderInline(line.slice(2), `h2-${blocks.length}`)))
          continue
        }
        if (/^\s*---+\s*$/.test(line)) {
          blocks.push(h('hr', { key: `hr-${blocks.length}`, className: 'dgm-md-hr' }))
          continue
        }
        blocks.push(h('p', { key: `p-${blocks.length}`, className: 'dgm-md-p' }, renderInline(line, `p-${blocks.length}`)))
      }
      flushList()
      flushQuote()
      return h('div', { className: 'dgm-md' }, blocks)
    }

    // ---------------------------------------------------------------------
    // Components
    // ---------------------------------------------------------------------
    function Launcher(props) {
      const wide = !!(props && props.wide)
      return h('button', {
        type: 'button',
        className: 'dgm-launcher',
        title: 'AI组会模拟室',
        'aria-label': '打开AI组会模拟室',
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          width: '100%',
          border: 0,
          background: 'transparent',
          color: 'var(--dsw-alias-label-secondary)',
          font: 'inherit',
          fontSize: 12,
          fontWeight: 600,
          borderRadius: 8,
          padding: '6px 8px',
          cursor: 'pointer',
          textAlign: 'left',
        },
        onMouseEnter: (event) => {
          event.currentTarget.style.background = 'var(--dsw-alias-bg-layer-2)'
          event.currentTarget.style.color = 'var(--dsw-alias-label-primary)'
        },
        onMouseLeave: (event) => {
          event.currentTarget.style.background = 'transparent'
          event.currentTarget.style.color = 'var(--dsw-alias-label-secondary)'
        },
        onClick: () => store.open(),
      },
      h('span', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--dsw-alias-brand-primary)', flex: '0 0 auto' } }, h(BookIcon, { size: 18 })),
      wide ? h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, tr('title')) : null)
    }

    function MaterialField({ field, value, onChange }) {
      return h('label', { className: 'dgm-field' },
        h('span', { className: 'dgm-field-head' },
          h('span', { className: 'dgm-field-label' }, field.label),
          h('span', { className: 'dgm-field-hint' }, field.hint)),
        h('textarea', {
          className: 'dgm-textarea',
          rows: field.rows,
          value: value || '',
          placeholder: field.placeholder,
          onChange: (event) => onChange(event.target.value),
        }))
    }

    function RoleCard({ role, selected, onToggle }) {
      const meta = ROLES[role]
      return h('button', {
        type: 'button',
        className: `dgm-role-card${selected ? ' is-selected' : ''}`,
        style: { '--dgm-role': `var(${meta.token})` },
        'aria-pressed': selected,
        onClick: onToggle,
      },
      h('span', { className: 'dgm-role-card-head' },
        h('span', { className: 'dgm-role-check' }, selected ? '✓' : ''),
        h('span', { className: 'dgm-role-title' }, meta.label)),
      h('span', { className: 'dgm-role-desc' }, meta.desc),
      h('span', { className: 'dgm-role-focus' }, meta.focus.map((item) => h('span', { key: item, className: 'dgm-chip' }, item))))
    }

    function IntensityPicker({ value, onChange }) {
      return h('div', { className: 'dgm-segmented', role: 'radiogroup', 'aria-label': '提问强度' },
        INTENSITIES.map((item) => h('button', {
          key: item.id,
          type: 'button',
          role: 'radio',
          'aria-checked': value === item.id,
          className: `dgm-segment${value === item.id ? ' is-active' : ''}`,
          onClick: () => onChange(item.id),
          title: item.hint,
        }, h('span', { className: 'dgm-segment-label' }, item.label), h('span', { className: 'dgm-segment-hint' }, item.hint))))
    }

    function NoticePanel({ notice, onDismiss }) {
      if (!notice) return null
      return h('div', { className: 'dgm-notice', role: 'status' },
        h('div', { className: 'dgm-notice-head' }, h(AlertIcon, { size: 16 }), h('strong', null, '需要先补充研究信息')),
        h('p', { className: 'dgm-notice-text' }, notice.message || '当前材料不足，请补充后再生成问题。'),
        notice.missing && notice.missing.length > 0
          ? h('p', { className: 'dgm-notice-missing' }, '建议补充：', notice.missing.slice(0, 8).join('、'))
          : null,
        h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost dgm-notice-close', onClick: onDismiss }, '知道了'))
    }

    function ErrorPanel({ message, onDismiss }) {
      if (!message) return null
      return h('div', { className: 'dgm-error', role: 'alert' },
        h('div', { className: 'dgm-notice-head' }, h(AlertIcon, { size: 16 }), h('strong', null, '操作失败')),
        h('p', { className: 'dgm-notice-text' }, message),
        h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost dgm-notice-close', onClick: onDismiss }, '关闭'))
    }

    function BusyBar({ busy }) {
      if (!busy) return null
      return h('div', { className: 'dgm-busy', role: 'status', 'aria-live': 'polite' },
        h('span', { className: 'dgm-spinner' }), h('span', null, busy))
    }

    function QuestionNode({ node, depth, indexLabel }) {
      const [draft, setDraft] = React.useState(node.answer || '')
      const [open, setOpen] = React.useState(true)
      const storeState = useStore()
      React.useEffect(() => {
        setDraft(node.answer || '')
      }, [node.id, node.answer])
      const busy = !!storeState.busy
      const hasFollowups = (node.followups || []).length > 0
      const answered = !!(node.answer && node.answer.trim())
      const meta = ROLES[node.role] || ROLES.mentor
      const canDeepen = depth < 2
      const submit = (ask) => store.answerNode(node.id, draft, ask)
      return h('article', {
        className: `dgm-question${depth > 0 ? ' dgm-question-followup' : ''}`,
        style: { '--dgm-role': `var(${meta.token})` },
      },
      h('header', { className: 'dgm-question-head' },
        h('div', { className: 'dgm-question-meta' },
          h(RoleBadge, { role: node.role, small: depth > 0 }),
          h(Badge, { className: 'dgm-badge-soft' }, depth > 0 ? '追问' : 'AI提问'),
          indexLabel ? h('span', { className: 'dgm-question-index' }, indexLabel) : null),
        depth > 0 ? h('button', { type: 'button', className: 'dgm-icon-btn', title: open ? '收起' : '展开', onClick: () => setOpen((value) => !value) }, open ? '收起' : '展开') : null),
      open ? h('div', { className: 'dgm-question-body' },
        h('p', { className: 'dgm-question-text' }, node.question),
        node.focus ? h('div', { className: 'dgm-question-tags' }, h('span', { className: 'dgm-chip dgm-chip-brand' }, node.focus)) : null,
        node.why ? h('p', { className: 'dgm-question-why' }, `考察点：${node.why}`) : null,
        h('div', { className: 'dgm-answer' },
          h('label', { className: 'dgm-answer-label', htmlFor: `dgm-answer-${node.id}` }, '你的回答'),
          h('textarea', {
            id: `dgm-answer-${node.id}`,
            className: 'dgm-textarea dgm-answer-input',
            rows: depth > 0 ? 2 : 3,
            value: draft,
            placeholder: '只写你真实掌握的内容；不清楚的地方可以直接写“材料里没有”。',
            onChange: (event) => setDraft(event.target.value),
          }),
          h('div', { className: 'dgm-answer-actions' },
            h('span', { className: 'dgm-answer-state' }, answered ? `已回答 · ${formatTime(node.answeredAt)}` : '未回答'),
            h('div', { className: 'dgm-answer-buttons' },
              h('button', {
                type: 'button',
                className: 'dgm-btn dgm-btn-primary',
                disabled: busy || !draft.trim(),
                onClick: () => submit(!hasFollowups && canDeepen),
              }, h(SendIcon, { size: 15 }), !hasFollowups && canDeepen ? '提交回答并继续追问' : '保存回答'),
              hasFollowups && canDeepen ? h('button', {
                type: 'button',
                className: 'dgm-btn dgm-btn-ghost',
                disabled: busy || !draft.trim(),
                onClick: () => submit(true),
              }, '继续追问') : null))),
        hasFollowups ? h('div', { className: 'dgm-followups' },
          node.followups.map((child, childIndex) => h(QuestionNode, {
            key: child.id,
            node: child,
            depth: depth + 1,
            indexLabel: `${indexLabel || ''}.${childIndex + 1}`,
          }))) : null) : null)
    }

    function DiscussionView({ meeting }) {
      const total = countQuestions(meeting.questions)
      return h('div', { className: 'dgm-discussion' },
        meeting.questions.length === 0
          ? h('div', { className: 'dgm-empty' },
            h('div', { className: 'dgm-empty-icon' }, h(SparkIcon, { size: 28 })),
            h('h3', { className: 'dgm-empty-title' }, '准备开始这场组会'),
            h('p', { className: 'dgm-empty-text' }, '先在左侧填写研究材料，选择一个或多个讨论角色，再点击「生成组会问题」。系统只会基于你填写的材料提问。'),
            h('div', { className: 'dgm-empty-steps' },
              ['① 填写研究材料', '② 选择讨论角色', '③ 选择提问强度', '④ 生成问题并逐题回答'].map((item) => h('span', { key: item, className: 'dgm-step' }, item))))
          : h('div', null,
            h('div', { className: 'dgm-discussion-head' },
              h('div', null,
                h('h3', { className: 'dgm-section-title' }, '本轮组会问题'),
                h('p', { className: 'dgm-section-sub' }, `共 ${total} 个问题（含追问） · ${meeting.roles.map((role) => ROLE_LABELS[role]).join('、')} · ${INTENSITIES.find((item) => item.id === meeting.intensity)?.label || '进阶'}强度`)),
              h('div', { className: 'dgm-discussion-actions' },
                h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', disabled: !!state.busy, onClick: () => store.generateQuestions('more') }, h(PlusIcon, { size: 15 }), '补充问题'),
                h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', disabled: !!state.busy, onClick: () => store.generateQuestions('retry') }, h(RefreshIcon, { size: 15 }), '重新提问'))),
            h('div', { className: 'dgm-question-list' },
              meeting.questions.map((question, index) => h(QuestionNode, {
                key: question.id,
                node: question,
                depth: 0,
                indexLabel: `第 ${index + 1} 题`,
              }))),
            h('div', { className: 'dgm-report-cta' },
              h('div', null,
                h('strong', null, '讨论完成后生成复盘报告'),
                h('p', { className: 'dgm-section-sub' }, '报告会区分用户原始材料、AI问题、用户回答与AI建议，并给出优先改进事项和下一阶段计划。')),
              h('button', { type: 'button', className: 'dgm-btn dgm-btn-primary', disabled: !!state.busy, onClick: () => store.generateReport() }, h(SparkIcon, { size: 15 }), '生成复盘报告'))))
    }

    function ReportView({ meeting, reportPath }) {
      if (!meeting.report) {
        return h('div', { className: 'dgm-empty' },
          h('div', { className: 'dgm-empty-icon' }, h(SparkIcon, { size: 28 })),
          h('h3', { className: 'dgm-empty-title' }, '还没有复盘报告'),
          h('p', { className: 'dgm-empty-text' }, '至少生成一个组会问题后，就可以让AI整理八段式复盘报告。报告会明确标注哪些是原始材料、哪些是AI提问、哪些是你的回答、哪些是AI建议。'),
          h('button', { type: 'button', className: 'dgm-btn dgm-btn-primary', disabled: !!state.busy || meeting.questions.length === 0, onClick: () => store.generateReport() }, h(SparkIcon, { size: 15 }), '生成复盘报告'))
      }
      return h('div', { className: 'dgm-report' },
        meeting.reportStale
          ? h('div', { className: 'dgm-notice dgm-stale' },
            h('div', { className: 'dgm-notice-head' }, h(AlertIcon, { size: 16 }), h('strong', null, '报告可能已过期')),
            h('p', { className: 'dgm-notice-text' }, '报告生成后又有新的回答或追问。建议重新生成，避免复制到缺少新问答的旧报告。'),
            h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost dgm-notice-close', onClick: () => store.generateReport(), disabled: !!state.busy }, '重新生成报告'))
          : null,
        h('div', { className: 'dgm-report-bar' },
          h('div', null,
            h('h3', { className: 'dgm-section-title' }, 'AI组会复盘报告'),
            h('p', { className: 'dgm-section-sub' }, `生成于 ${formatTime(meeting.reportGeneratedAt)}${reportPath ? ` · 已写入 ${reportPath}` : ''}`)),
          h('div', { className: 'dgm-report-actions' },
            h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', onClick: () => store.copyReport() }, h(CopyIcon, { size: 15 }), '复制'),
            h('button', { type: 'button', className: 'dgm-btn dgm-btn-primary', onClick: () => store.downloadReport() }, h(DownloadIcon, { size: 15 }), '下载 .md'),
            h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', onClick: () => store.saveNow() }, h(SaveIcon, { size: 15 }), '保存记录'))),
        h('div', { className: 'dgm-report-body' }, h(Markdown, { text: meeting.report })))
    }

    function HistoryView({ history }) {
      return h('div', { className: 'dgm-history' },
        h('div', { className: 'dgm-history-head' },
          h('div', null,
            h('h3', { className: 'dgm-section-title' }, '历史组会记录'),
            h('p', { className: 'dgm-section-sub' }, '记录保存在工作区 .grad-os/gradmeeting/sessions，可随时载入继续讨论。')),
          h('div', { className: 'dgm-history-actions' },
            h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', onClick: () => store.refreshHistory() }, h(RefreshIcon, { size: 15 }), '刷新'),
            h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', onClick: () => store.downloadJson() }, h(DownloadIcon, { size: 15 }), '导出当前 JSON'))),
        history.length === 0
          ? h('div', { className: 'dgm-empty dgm-empty-inline' }, h('p', { className: 'dgm-empty-text' }, '还没有保存的组会记录。生成问题或保存后，记录会出现在这里。'))
          : h('div', { className: 'dgm-history-list' },
            history.map((row) => h('article', { key: row.id, className: 'dgm-history-row' },
              h('div', { className: 'dgm-history-main' },
                h('div', { className: 'dgm-history-title' }, row.topic),
                h('div', { className: 'dgm-history-meta' },
                  h('span', null, formatTime(row.updatedAt)),
                  h('span', null, `${row.questionCount} 个问题`),
                  h('span', null, (row.roles || []).map((role) => ROLES[role]?.short || role).join(' / ')),
                  row.hasReport ? h(Badge, { className: 'dgm-badge-soft' }, '含报告') : null)),
              h('div', { className: 'dgm-history-buttons' },
                h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', onClick: () => store.loadSession(row.id) }, '载入'),
                h('button', { type: 'button', className: 'dgm-btn dgm-btn-danger', onClick: () => store.deleteSession(row.id) }, h(TrashIcon, { size: 14 }), '删除'))))))
    }

    function MaterialPanel({ meeting }) {
      return h('section', { className: 'dgm-panel' },
        h('div', { className: 'dgm-panel-head' },
          h('h3', { className: 'dgm-panel-title' }, '① 研究材料'),
          h('span', { className: 'dgm-panel-hint' }, '只提问，不编造')),
        h('p', { className: 'dgm-panel-desc' }, '填写你真实掌握的内容。空着的部分，系统会明确视为“材料未说明”，不会替你补全数据、文献或实验结果。'),
        FIELDS.map((field) => h(MaterialField, {
          key: field.key,
          field,
          value: meeting.material[field.key],
          onChange: (value) => store.setMaterial(field.key, value),
        })))
    }

    function RolePanel({ meeting }) {
      return h('section', { className: 'dgm-panel' },
        h('div', { className: 'dgm-panel-head' },
          h('h3', { className: 'dgm-panel-title' }, '② 讨论角色'),
          h('span', { className: 'dgm-panel-hint' }, `已选 ${meeting.roles.length}/4`)),
        h('div', { className: 'dgm-role-list' },
          ROLE_KEYS.map((role) => h(RoleCard, {
            key: role,
            role,
            selected: meeting.roles.includes(role),
            onToggle: () => store.toggleRole(role),
          }))))
    }

    function IntensityPanel({ meeting }) {
      return h('section', { className: 'dgm-panel' },
        h('div', { className: 'dgm-panel-head' },
          h('h3', { className: 'dgm-panel-title' }, '③ 提问强度'),
          h('span', { className: 'dgm-panel-hint' }, '基础 / 进阶 / 严格')),
        h(IntensityPicker, { value: meeting.intensity, onChange: (value) => store.setIntensity(value) }))
    }

    function ActionPanel({ meeting }) {
      const busy = !!state.busy
      return h('section', { className: 'dgm-panel dgm-panel-actions' },
        h('button', {
          type: 'button',
          className: 'dgm-btn dgm-btn-primary dgm-btn-block',
          disabled: busy,
          onClick: () => store.generateQuestions('initial'),
        }, h(SparkIcon, { size: 16 }), busy ? 'AI正在工作…' : '生成组会问题'),
        h('div', { className: 'dgm-btn-row' },
          h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', disabled: busy || meeting.questions.length === 0, onClick: () => store.generateQuestions('more') }, h(PlusIcon, { size: 14 }), '补充问题'),
          h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', disabled: busy || meeting.questions.length === 0, onClick: () => store.generateQuestions('retry') }, h(RefreshIcon, { size: 14 }), '重新提问')),
        h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost dgm-btn-block', disabled: busy || meeting.questions.length === 0, onClick: () => store.generateReport() }, h(SparkIcon, { size: 15 }), '生成复盘报告'),
        h('div', { className: 'dgm-btn-row' },
          h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', disabled: busy, onClick: () => store.saveNow() }, h(SaveIcon, { size: 14 }), '保存'),
          h('button', { type: 'button', className: 'dgm-btn dgm-btn-ghost', disabled: busy, onClick: () => store.reset() }, h(PlusIcon, { size: 14 }), '新建')),
        h('p', { className: 'dgm-footnote' }, 'AI建议仅基于你填写的材料与回答；如有缺失，会标注“材料未说明”。'))
    }

    function Overlay() {
      const s = useStore()
      const effectiveTr = tr
      const dialogRef = React.useRef(null)
      React.useEffect(() => {
        if (!s.open) return undefined
        const previous = document.activeElement
        const timer = window.setTimeout(() => {
          const root = dialogRef.current
          if (root) root.focus()
        }, 0)
        return () => {
          window.clearTimeout(timer)
          if (previous && typeof previous.focus === 'function') previous.focus()
        }
      }, [s.open])
      React.useEffect(() => {
        if (!s.open) return undefined
        const onKey = (event) => {
          if (event.defaultPrevented) return
          if (event.key === 'Escape') {
            event.stopPropagation()
            store.close()
            return
          }
          if (event.key !== 'Tab') return
          const root = dialogRef.current
          if (!root) return
          const focusables = Array.from(root.querySelectorAll('button:not([disabled]), [href], textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'))
          if (focusables.length === 0) return
          const first = focusables[0]
          const last = focusables[focusables.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [s.open])
      if (!s.open) return null
      const meeting = s.meeting
      const busy = !!s.busy
      const tabs = [
        { id: 'discussion', label: effectiveTr('tabDiscussion'), badge: countQuestions(meeting.questions) },
        { id: 'report', label: effectiveTr('tabReport'), badge: meeting.reportStale ? '!' : meeting.report ? '✓' : '' },
        { id: 'history', label: effectiveTr('tabHistory'), badge: s.history.length || '' },
      ]
      return h('div', {
        className: 'dgm-backdrop',
        onClick: (event) => {
          if (event.target === event.currentTarget) store.close()
        },
      },
        h('style', null, CSS()),
        h('div', {
          className: 'dgm-shell',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': 'AI组会模拟室',
          tabIndex: -1,
          ref: dialogRef,
        },
        h('header', { className: 'dgm-header' },
          h('div', { className: 'dgm-brand' },
            h('div', { className: 'dgm-brand-mark' }, h(BookIcon, { size: 22 })),
            h('div', { className: 'dgm-brand-text' },
              h('h2', { className: 'dgm-title' }, effectiveTr('title')),
              h('p', { className: 'dgm-subtitle' }, effectiveTr('subtitle')))),
          h('div', { className: 'dgm-header-right' },
            s.status
              ? h('span', { className: 'dgm-model-chip', title: `工作区：${s.status.workspace}` }, `模型 ${s.status.provider} / ${s.status.model}`)
              : h('button', { type: 'button', className: 'dgm-model-chip dgm-model-chip-button', title: '点击重新连接本地服务', onClick: () => store.ensureData() }, '本地服务未连接 · 点击重试'),
            h('button', { type: 'button', className: 'dgm-close', title: '关闭（Esc）', 'aria-label': '关闭', onClick: () => store.close() }, h(CloseIcon, { size: 18 })))),
        busy ? h('div', { className: 'dgm-progress' }, h('div', { className: 'dgm-progress-bar' })) : null,
        h('div', { className: 'dgm-body' },
          h('aside', { className: 'dgm-aside' },
            h(MaterialPanel, { meeting }),
            h(RolePanel, { meeting }),
            h(IntensityPanel, { meeting }),
            h(ActionPanel, { meeting })),
          h('main', { className: 'dgm-main' },
            h('nav', { className: 'dgm-tabs', role: 'tablist' },
              tabs.map((tab) => h('button', {
                key: tab.id,
                type: 'button',
                role: 'tab',
                'aria-selected': s.tab === tab.id,
                className: `dgm-tab${s.tab === tab.id ? ' is-active' : ''}`,
                onClick: () => store.setTab(tab.id),
              }, tab.label, tab.badge ? h('span', { className: 'dgm-tab-badge' }, tab.badge) : null))),
            h('div', { className: 'dgm-content' },
              h(BusyBar, { busy: s.busy }),
              h(ErrorPanel, { message: s.error, onDismiss: () => setState({ error: '' }) }),
              h(NoticePanel, { notice: s.notice, onDismiss: () => setState({ notice: null }) }),
              s.tab === 'discussion' ? h(DiscussionView, { meeting }) : null,
              s.tab === 'report' ? h(ReportView, { meeting, reportPath: s.reportPath }) : null,
              s.tab === 'history' ? h(HistoryView, { history: s.history }) : null)))),
        s.toast ? h('div', { className: 'dgm-toast', role: 'status', 'aria-live': 'polite' }, s.toast) : null)
    }

    // ---------------------------------------------------------------------
    // Styles (theme tokens only; scoped under .dgm-)
    // ---------------------------------------------------------------------
    function CSS() {
      return `
.dgm-backdrop{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:24px;background:color-mix(in srgb,var(--dsw-alias-state-idle-primary) 45%,transparent);pointer-events:auto}
.dgm-shell{width:min(1240px,96vw);height:min(900px,92vh);display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:18px;overflow:hidden;box-shadow:0 30px 90px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent);color:var(--dsw-alias-label-primary);font-size:14px}
.dgm-shell:focus{outline:none}
.dgm-header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 22px;border-bottom:1px solid var(--dsw-alias-border-l1);background:linear-gradient(180deg,var(--dsw-alias-bg-layer-2),var(--dsw-alias-bg-layer-1));flex:0 0 auto}
.dgm-brand{display:flex;align-items:center;gap:12px;min-width:0}
.dgm-brand-mark{width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,var(--dsw-alias-bg-layer-2));border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 35%,var(--dsw-alias-border-l1));color:var(--dsw-alias-brand-primary);flex:0 0 auto}
.dgm-brand-text{min-width:0}
.dgm-title{margin:0;font-size:18px;font-weight:650;letter-spacing:.02em;line-height:1.25}
.dgm-subtitle{margin:2px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary);letter-spacing:.02em}
.dgm-header-right{display:flex;align-items:center;gap:10px;flex:0 0 auto}
.dgm-model-chip{font-size:11px;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);border-radius:999px;padding:5px 10px;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dgm-model-chip-button{cursor:pointer;font:inherit;font-size:11px}
.dgm-model-chip-button:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.dgm-close{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);width:34px;height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center;cursor:pointer}
.dgm-close:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.dgm-progress{height:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;flex:0 0 auto}
.dgm-progress-bar{height:100%;width:35%;background:var(--dsw-alias-brand-primary);animation:dgm-slide 1.3s ease-in-out infinite}
@keyframes dgm-slide{0%{transform:translateX(-120%)}100%{transform:translateX(340%)}}
.dgm-body{flex:1;display:grid;grid-template-columns:370px minmax(0,1fr);min-height:0}
.dgm-aside{border-right:1px solid var(--dsw-alias-border-l1);overflow-y:auto;padding:18px;background:var(--dsw-alias-bg-layer-1)}
.dgm-main{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--dsw-alias-bg-base)}
.dgm-tabs{display:flex;gap:4px;padding:10px 20px 0;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);flex:0 0 auto}
.dgm-tab{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;padding:9px 12px 11px;border-bottom:2px solid transparent;cursor:pointer;display:flex;align-items:center;gap:6px}
.dgm-tab:hover{color:var(--dsw-alias-label-primary)}
.dgm-tab.is-active{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:600}
.dgm-tab-badge{font-size:10px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center}
.dgm-content{flex:1;overflow-y:auto;padding:20px 24px 28px;position:relative}
.dgm-panel{padding:14px 0 18px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dgm-panel:last-child{border-bottom:0}
.dgm-panel-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.dgm-panel-title{margin:0;font-size:13px;font-weight:650;letter-spacing:.02em}
.dgm-panel-hint{font-size:11px;color:var(--dsw-alias-label-secondary)}
.dgm-panel-desc{margin:6px 0 12px;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dgm-field{display:block;margin-bottom:12px}
.dgm-field-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:5px}
.dgm-field-label{font-size:12px;font-weight:600}
.dgm-field-hint{font-size:10.5px;color:var(--dsw-alias-label-secondary);text-align:right;line-height:1.4}
.dgm-textarea{width:100%;box-sizing:border-box;resize:vertical;min-height:40px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;font:inherit;font-size:12.5px;line-height:1.55}
.dgm-textarea::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8}
.dgm-textarea:focus{outline:none;border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.dgm-role-list{display:flex;flex-direction:column;gap:8px;margin-top:10px}
.dgm-role-card{text-align:left;display:flex;flex-direction:column;gap:5px;border:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-label-primary) 2.5%,var(--dsw-alias-bg-base));border-radius:10px;padding:10px 12px;cursor:pointer;color:var(--dsw-alias-label-primary);font:inherit;transition:border-color .15s ease,background .15s ease}
.dgm-role-card:hover{border-color:color-mix(in srgb,var(--dgm-role) 55%,var(--dsw-alias-border-l1))}
.dgm-role-card.is-selected{border-color:color-mix(in srgb,var(--dgm-role) 70%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dgm-role) 8%,var(--dsw-alias-bg-base))}
.dgm-role-card-head{display:flex;align-items:center;gap:8px}
.dgm-role-check{width:16px;height:16px;border-radius:5px;border:1px solid var(--dsw-alias-border-l2);display:flex;align-items:center;justify-content:center;font-size:11px;line-height:1;color:var(--dsw-alias-label-primary);flex:0 0 auto}
.dgm-role-card.is-selected .dgm-role-check{background:color-mix(in srgb,var(--dgm-role) 22%,var(--dsw-alias-bg-base));border-color:var(--dgm-role)}
.dgm-role-title{font-size:12.5px;font-weight:650}
.dgm-role-desc{font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.dgm-role-focus{display:flex;flex-wrap:wrap;gap:4px;margin-top:2px}
.dgm-chip{font-size:10.5px;line-height:1.5;padding:1px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);white-space:nowrap}
.dgm-chip-brand{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l1));color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-base))}
.dgm-segmented{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:10px}
.dgm-segment{display:flex;flex-direction:column;gap:3px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);border-radius:9px;padding:8px;cursor:pointer;color:var(--dsw-alias-label-primary);font:inherit;text-align:left}
.dgm-segment:hover{border-color:var(--dsw-alias-border-l2)}
.dgm-segment.is-active{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,var(--dsw-alias-bg-base))}
.dgm-segment-label{font-size:12px;font-weight:650}
.dgm-segment-hint{font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-secondary)}
.dgm-panel-actions{display:flex;flex-direction:column;gap:8px;padding-bottom:4px}
.dgm-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;font-weight:600;border-radius:8px;padding:7px 11px;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,opacity .15s ease}
.dgm-btn:disabled{opacity:.45;cursor:not-allowed}
.dgm-btn-primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-layer-1)}
.dgm-btn-primary:hover:not(:disabled){filter:brightness(1.06)}
.dgm-btn-ghost{border-color:var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.dgm-btn-ghost:hover:not(:disabled){border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.dgm-btn-danger{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1));color:var(--dsw-alias-state-error-primary);background:transparent}
.dgm-btn-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent)}
.dgm-btn-block{width:100%}
.dgm-btn-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dgm-footnote{margin:6px 0 0;font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.dgm-busy{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:8px 12px;margin-bottom:12px}
.dgm-spinner{width:13px;height:13px;border-radius:50%;border:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 25%,transparent);border-top-color:var(--dsw-alias-brand-primary);animation:dgm-spin .8s linear infinite;flex:0 0 auto}
@keyframes dgm-spin{to{transform:rotate(360deg)}}
.dgm-error,.dgm-notice{border-radius:11px;padding:12px 14px;margin-bottom:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font-size:12.5px}
.dgm-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,var(--dsw-alias-bg-layer-1))}
.dgm-notice{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,var(--dsw-alias-bg-layer-1))}
.dgm-notice-head{display:flex;align-items:center;gap:7px;color:var(--dsw-alias-label-primary)}
.dgm-notice-head svg{color:var(--dsw-alias-state-warn-primary)}
.dgm-error .dgm-notice-head svg{color:var(--dsw-alias-state-error-primary)}
.dgm-notice-text{margin:6px 0 0;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dgm-notice-missing{margin:4px 0 0;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dgm-notice-close{margin-top:8px;padding:3px 8px;font-size:11px}
.dgm-empty{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:36px 8px;max-width:560px}
.dgm-empty-inline{padding:18px 4px}
.dgm-empty-icon{width:52px;height:52px;border-radius:14px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,var(--dsw-alias-bg-layer-1));border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,var(--dsw-alias-border-l1));color:var(--dsw-alias-brand-primary);display:flex;align-items:center;justify-content:center;margin-bottom:4px}
.dgm-empty-title{margin:0;font-size:16px;font-weight:650}
.dgm-empty-text{margin:0;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-secondary)}
.dgm-empty-steps{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.dgm-step{font-size:11px;padding:3px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.dgm-section-title{margin:0;font-size:15px;font-weight:650}
.dgm-section-sub{margin:5px 0 0;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dgm-discussion-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px}
.dgm-discussion-actions{display:flex;gap:6px}
.dgm-question-list{display:flex;flex-direction:column;gap:12px}
.dgm-question{background:color-mix(in srgb,var(--dsw-alias-label-primary) 2.5%,var(--dsw-alias-bg-layer-1));border:1px solid var(--dsw-alias-border-l1);border-left:3px solid var(--dgm-role);border-radius:12px;padding:13px 15px}
.dgm-question-followup{background:var(--dsw-alias-bg-base);border-radius:10px;padding:11px 13px;margin-top:10px}
.dgm-question-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px}
.dgm-question-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dgm-role-badge{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:650;color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dgm-role) 10%,transparent);border:1px solid color-mix(in srgb,var(--dgm-role) 45%,var(--dsw-alias-border-l1));padding:2px 8px;border-radius:999px;white-space:nowrap}
.dgm-role-badge-sm{font-size:10px;padding:1px 7px}
.dgm-role-dot{width:6px;height:6px;border-radius:50%;background:var(--dgm-role);flex:0 0 auto}
.dgm-badge{font-size:10px;line-height:1.5;padding:1px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);white-space:nowrap}
.dgm-badge-soft{border-color:var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.dgm-question-index{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.dgm-icon-btn{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;padding:2px 4px}
.dgm-question-text{margin:0;font-size:14px;line-height:1.7;font-weight:550}
.dgm-question-tags{display:flex;gap:4px;flex-wrap:wrap;margin-top:7px}
.dgm-question-why{margin:6px 0 0;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.dgm-answer{margin-top:11px;padding-top:11px;border-top:1px dashed var(--dsw-alias-border-l1)}
.dgm-answer-label{display:block;font-size:11px;font-weight:600;margin-bottom:5px;color:var(--dsw-alias-label-secondary)}
.dgm-answer-input{background:var(--dsw-alias-bg-base)}
.dgm-answer-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;flex-wrap:wrap}
.dgm-answer-state{font-size:11px;color:var(--dsw-alias-label-secondary)}
.dgm-answer-buttons{display:flex;gap:6px}
.dgm-followups{margin-top:11px;padding-left:11px;border-left:1px dashed color-mix(in srgb,var(--dsw-alias-border-l2) 70%,transparent)}
.dgm-report-cta{margin-top:16px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px 16px}
.dgm-report-bar{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px}
.dgm-report-actions{display:flex;gap:6px;flex-wrap:wrap}
.dgm-report-body{background:color-mix(in srgb,var(--dsw-alias-label-primary) 2%,var(--dsw-alias-bg-layer-1));border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:22px 26px;max-width:900px}
.dgm-md{font-size:13px;line-height:1.75}
.dgm-md-h2{font-size:19px;margin:0 0 10px;letter-spacing:.01em}
.dgm-md-h3{font-size:15.5px;margin:22px 0 8px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1)}
.dgm-md-h4{font-size:13.5px;margin:16px 0 6px}
.dgm-md-p{margin:6px 0}
.dgm-md-gap{height:6px}
.dgm-md-list{margin:6px 0;padding-left:22px}
.dgm-md-list li{margin:3px 0}
.dgm-md-quote{margin:10px 0;padding:9px 12px;border-left:3px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:0 8px 8px 0;color:var(--dsw-alias-label-secondary)}
.dgm-md-quote p{margin:2px 0}
.dgm-md-hr{border:0;border-top:1px solid var(--dsw-alias-border-l1);margin:14px 0}
.dgm-inline-code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;background:var(--dsw-alias-bg-layer-2);padding:1px 5px;border-radius:5px}
.dgm-history-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px}
.dgm-history-actions{display:flex;gap:6px;flex-wrap:wrap}
.dgm-history-list{display:flex;flex-direction:column;gap:8px}
.dgm-history-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-label-primary) 2.5%,var(--dsw-alias-bg-layer-1));border-radius:10px;padding:11px 14px}
.dgm-history-main{min-width:0}
.dgm-history-title{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:520px}
.dgm-history-meta{display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.dgm-history-buttons{display:flex;gap:6px}
.dgm-toast{position:absolute;right:22px;bottom:18px;max-width:70%;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:8px 13px;font-size:12px;box-shadow:0 10px 28px color-mix(in srgb,var(--dsw-alias-label-primary) 16%,transparent)}
.dgm-launcher{display:inline-flex;align-items:center;gap:8px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:600;border-radius:8px;padding:6px 8px;cursor:pointer;width:100%;text-align:left}
.dgm-launcher:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dgm-launcher-icon{display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-brand-primary)}
.dgm-launcher-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:980px){.dgm-backdrop{padding:0}.dgm-shell{width:100vw;height:100vh;max-height:none;border-radius:0}.dgm-body{grid-template-columns:1fr;overflow-y:auto}.dgm-aside{border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1);overflow:visible}.dgm-main{min-height:60vh}.dgm-content{padding:16px}.dgm-header{padding:13px 16px}.dgm-title{font-size:16px}}
@media (max-width:560px){.dgm-model-chip{display:none}.dgm-report-body{padding:16px}.dgm-discussion-actions{width:100%}}
`
    }

    // ---------------------------------------------------------------------
    // Plugin
    // ---------------------------------------------------------------------
    return {
      inject: ['slots'],
      apply(ctx) {
        try {
          const locale = ctx.get('locale')
          if (locale && typeof locale.register === 'function' && typeof locale.bind === 'function') {
            ctx.effect(() => locale.register('gradmeeting', 'zh', DICT_ZH), 'gradmeeting: zh dictionary')
            ctx.effect(() => locale.register('gradmeeting', 'en', DICT_EN), 'gradmeeting: en dictionary')
            const bound = locale.bind('gradmeeting')
            tr = (key) => {
              try {
                const value = bound(key)
                if (value && value !== key) return value
              } catch {
                // fall through
              }
              return DICT_ZH[key] || key
            }
          }
        } catch (error) {
          console.warn('[gradmeeting] locale registration skipped:', error && error.message)
        }

        ctx.effect(() => {
          store.hydrateFromDraft()
          return undefined
        }, 'gradmeeting: draft')

        // Backward-compatible bridge for Graduate OS V1.0. It only exposes the
        // existing open action; question generation, follow-ups, reports and
        // persistence remain untouched.
        ctx.effect(() => {
          const bridge = window.__GRAD_OS_BRIDGE__ || (window.__GRAD_OS_BRIDGE__ = {})
          const previous = bridge.openGradMeeting
          bridge.openGradMeeting = () => store.open()
          const onOpen = () => store.open()
          window.addEventListener('grados:open-gradmeeting', onOpen)
          return () => {
            window.removeEventListener('grados:open-gradmeeting', onOpen)
            if (previous) bridge.openGradMeeting = previous
            else delete bridge.openGradMeeting
          }
        }, 'gradmeeting: external open bridge')

        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'gradmeeting.launcher',
          order: 20,
          label: () => tr('title'),
        }, Launcher))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'gradmeeting.overlay',
          order: 10,
          label: () => tr('title'),
        }, Overlay))
      },
    }
  },
})
