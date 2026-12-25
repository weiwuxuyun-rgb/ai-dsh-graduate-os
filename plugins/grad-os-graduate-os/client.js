window.__ModuleLoader__.load({
  id: '@grad-os/graduate-os',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    // ---------------------------------------------------------------------
    // Copy and domain constants
    // ---------------------------------------------------------------------
    const STAGES = ['选题', '开题', '中期', '论文', '其他']
    const TASK_STATUSES = ['todo', 'doing', 'done']
    const TASK_LABELS = { todo: '待办', doing: '进行中', done: '已完成' }
    const ENTRY_TYPES = ['question', 'report', 'decision', 'outcome', 'review']
    const ENTRY_LABELS = {
      question: '研究问题',
      report: '分析报告',
      decision: '研究决策',
      outcome: '阶段性成果',
      review: '研究复盘',
    }
    const MODULE_LABELS = {
      meeting: 'AI组会模拟室',
      triage: '科研卡点急诊室',
      'topic-committee': 'AI选题论证委员会',
      'thought-collision': '学术思想碰撞室',
      growth: '成长档案',
      manual: '手动记录',
    }
    const DOC_MODULES = [
      { id: 'meeting', label: 'AI组会模拟室', roles: ['严格型导师', '研究方法专家', '学术论文审稿人', '同门研究伙伴'] },
      { id: 'triage', label: '科研卡点急诊室', roles: ['问题识别', '原因诊断', '解决方案', '行动计划'] },
      { id: 'topic-committee', label: 'AI选题论证委员会', roles: ['学术价值专家', '理论基础专家', '研究方法专家', '创新性专家', '反方评委'] },
      { id: 'thought-collision', label: '学术思想碰撞室', roles: ['支持者', '质疑者', '综合者'] },
    ]
    const DOC_MODULE_MAP = Object.fromEntries(DOC_MODULES.map((item) => [item.id, item]))
    const ROLE_DETAILS = {
      学术价值专家: '审视研究问题的重要性、现实价值、理论价值与受益对象。',
      理论基础专家: '检查概念界定、理论框架、文献脉络与构念效度。',
      研究方法专家: '检查研究设计、变量关系、抽样、测量、分析与因果推断。',
      创新性专家: '判断增量贡献、与已有工作的边界以及可发表性。',
      反方评委: '寻找替代解释、失败模式、伦理与可行性问题，提出最尖锐的质疑。',
      支持者: '寻找论证潜力、可强化的证据与研究价值。',
      质疑者: '寻找逻辑漏洞、证据缺口、反例与竞争性解释。',
      综合者: '对照双方观点、权衡证据、形成综合结论与下一步行动。',
    }

    // ---------------------------------------------------------------------
    // Store
    // ---------------------------------------------------------------------
    let state = {
      open: false,
      nav: 'home',
      loading: true,
      busy: '',
      error: '',
      toast: '',
      warning: '',
      dirty: false,
      data: null,
      modules: [],
      dataFile: '',
      workspace: '',
      meeting: { status: 'loading', provider: '', model: '', list: [], error: '' },
      documents: [],
      documentsLoaded: false,
      document: null,
      taskFilter: 'all',
      entryFilter: 'all',
      entryProjectOnly: true,
    }
    let loadSeq = 0
    const listeners = new Set()
    function emit() {
      for (const listener of listeners) listener()
    }
    function setState(patch) {
      state = { ...state, ...patch }
      emit()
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

    function toast(message) {
      setState({ toast: message })
      if (store.toastTimer) window.clearTimeout(store.toastTimer)
      store.toastTimer = window.setTimeout(() => setState({ toast: '' }), 2600)
    }

    async function api(action, payload) {
      const response = await window.fetch('/api/graduateos', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...(payload || {}) }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error((data && data.error) || `本地服务返回 HTTP ${response.status}`)
      if (data && data.ok === false) throw new Error(data.error || '请求失败')
      if (!data) throw new Error('本地服务返回为空')
      return data
    }

    async function meetingApi(action, payload) {
      const response = await window.fetch('/api/gradmeeting', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...(payload || {}) }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error((data && data.error) || `组会服务返回 HTTP ${response.status}`)
      if (data && data.error) throw new Error(data.error)
      if (!data) throw new Error('组会服务返回为空')
      return data
    }

    async function runBusy(label, operation) {
      setState({ busy: label, error: '' })
      try {
        return await operation()
      } catch (error) {
        setState({ error: error.message })
        return null
      } finally {
        setState({ busy: '' })
      }
    }

    function readFileAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new window.FileReader()
        reader.onload = () => {
          const value = String(reader.result || '')
          const comma = value.indexOf(',')
          resolve(comma >= 0 ? value.slice(comma + 1) : value)
        }
        reader.onerror = () => reject(new Error('读取文件失败'))
        reader.readAsDataURL(file)
      })
    }

    function activeProject(data) {
      if (!data || !Array.isArray(data.projects)) return null
      return data.projects.find((project) => project.id === data.activeProjectId) || data.projects[0] || null
    }
    function projectById(data, id) {
      if (!data || !Array.isArray(data.projects)) return null
      return data.projects.find((project) => project.id === id) || null
    }
    function tasksOf(data, projectId) {
      if (!data || !Array.isArray(data.tasks)) return []
      return data.tasks.filter((task) => task.projectId === projectId)
    }
    function entriesOf(data, projectId) {
      if (!data || !Array.isArray(data.entries)) return []
      return data.entries.filter((entry) => entry.projectId === projectId)
    }
    function entryCounts(data, projectId) {
      const counts = { question: 0, report: 0, decision: 0, outcome: 0, review: 0 }
      for (const entry of entriesOf(data, projectId)) {
        if (counts[entry.type] !== undefined) counts[entry.type] += 1
      }
      return counts
    }
    function formatTime(value) {
      if (!value) return ''
      try {
        return new Date(value).toLocaleString('zh-CN', {
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', hour12: false,
        })
      } catch {
        return ''
      }
    }
    function todayText() {
      try {
        return new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })
      } catch {
        return ''
      }
    }
    function statusTone(status) {
      if (status === 'completed') return 'success'
      if (status === 'in-development') return 'warn'
      return 'idle'
    }
    function moduleStatusLabel(module) {
      if (!module) return '未知'
      if (module.statusLabel) return module.statusLabel
      if (module.status === 'completed') return '已完成'
      if (module.status === 'in-development') return '开发中'
      return '规划中'
    }
    function buildRecent(data, meetings) {
      const items = []
      const archivedMeetings = new Set(
        (data.entries || [])
          .filter((entry) => entry.type === 'report' && entry.sourceRef && entry.sourceRef.id)
          .map((entry) => entry.sourceRef.id),
      )
      for (const entry of data.entries || []) {
        items.push({
          key: `entry-${entry.id}`,
          time: entry.createdAt,
          title: entry.title,
          meta: `${ENTRY_LABELS[entry.type] || '研究记录'} · ${MODULE_LABELS[entry.module] || entry.module || '手动记录'}`,
          nav: 'growth',
        })
      }
      for (const meeting of meetings || []) {
        if (archivedMeetings.has(meeting.id)) continue
        items.push({
          key: `meeting-${meeting.id}`,
          time: meeting.updatedAt,
          title: `组会：${meeting.topic}`,
          meta: `${meeting.questionCount || 0} 个问题 · ${meeting.hasReport ? '已有复盘报告' : '尚未生成报告'}`,
          nav: 'module:meeting',
        })
      }
      return items.sort((a, b) => b.time - a.time).slice(0, 8)
    }

    const store = {
      subscribe,
      getSnapshot,
      toastTimer: null,
      open() {
        setState({ open: true })
        store.loadAll()
      },
      close(force = false) {
        if (!force && state.dirty && !window.confirm('当前表单内容尚未保存，确定离开工作台吗？')) return
        setState({ open: false, dirty: false })
      },
      setNav(nav) {
        if (nav === state.nav) return
        if (state.dirty && !window.confirm('当前表单内容尚未保存，确定离开当前页面吗？')) return
        setState({ nav, error: '', dirty: false })
      },
      markDirty() {
        if (!state.dirty) setState({ dirty: true })
      },
      clearDirty() {
        if (state.dirty) setState({ dirty: false })
      },
      setTaskFilter(taskFilter) {
        setState({ taskFilter })
      },
      setEntryFilter(entryFilter) {
        setState({ entryFilter })
      },
      setEntryProjectOnly(entryProjectOnly) {
        setState({ entryProjectOnly })
      },
      async loadAll() {
        const seq = ++loadSeq
        setState({ loading: true, error: '' })
        const [stateResult, statusResult, listResult, documentsResult] = await Promise.allSettled([
          api('state'),
          meetingApi('status'),
          meetingApi('list'),
          api('list-documents'),
        ])
        if (seq !== loadSeq) return
        const patch = { loading: false }
        if (stateResult.status === 'fulfilled') {
          patch.data = stateResult.value.state
          patch.modules = stateResult.value.modules || []
          patch.dataFile = stateResult.value.dataFile || ''
          patch.workspace = stateResult.value.workspace || ''
          patch.warning = stateResult.value.warning || ''
        } else {
          patch.error = stateResult.reason && stateResult.reason.message
            ? stateResult.reason.message
            : '无法读取 Graduate OS 数据'
        }
        const meeting = { status: 'unavailable', provider: '', model: '', list: [], error: '' }
        if (statusResult.status === 'fulfilled') {
          meeting.status = 'connected'
          meeting.provider = statusResult.value.provider || ''
          meeting.model = statusResult.value.model || ''
        } else if (statusResult.reason) {
          meeting.error = statusResult.reason.message || ''
        }
        if (listResult.status === 'fulfilled') {
          meeting.status = 'connected'
          meeting.list = listResult.value.sessions || []
        }
        patch.meeting = meeting
        if (documentsResult.status === 'fulfilled') {
          patch.documents = documentsResult.value.documents || []
          patch.documentsLoaded = true
        } else {
          patch.documentsLoaded = true
        }
        setState(patch)
      },
      async loadDocuments() {
        try {
          const result = await api('list-documents')
          setState({ documents: result.documents || [], documentsLoaded: true })
        } catch {
          setState({ documentsLoaded: true })
        }
      },
      async uploadDocument(file) {
        if (!file) return null
        if (file.size > 8 * 1024 * 1024) {
          toast('文件不能超过 8 MB')
          return null
        }
        return runBusy('正在上传并解析文档…', async () => {
          const base64 = await readFileAsBase64(file)
          const result = await api('upload-document', { filename: file.name, fileBase64: base64 })
          setState({
            document: result.document,
            documents: [result.document, ...state.documents.filter((item) => item.id !== result.document.id)],
            documentsLoaded: true,
            toast: `已解析文档：${result.document.filename}`,
          })
          return result.document
        })
      },
      selectDocument(document) {
        setState({ document })
      },
      async analyzeDocument({ documentId, module, roles }) {
        const active = activeProject(state.data)
        if (!active) {
          toast('请先创建或选择一个研究项目')
          return null
        }
        const projectId = active.id
        return runBusy('AI正在按角色分析文档…', async () => {
          const result = await api('analyze-document', { projectId, documentId, module, roles })
          const currentActive = activeProject(state.data)
          if (!currentActive || currentActive.id !== projectId) {
            await store.loadAll()
            toast('文档分析已完成并归档到原项目；当前项目已切换，请切回原项目查看。')
            return null
          }
          setState({ data: result.state, dirty: false, toast: '文档分析完成，已写入成长档案' })
          return result
        })
      },
      async addDocumentTasks(actions, projectId, module) {
        return store.addModuleTasks(actions, projectId, module, '正在把文档行动加入研究任务…')
      },
      async createProject(form) {
        return runBusy('正在创建研究项目…', async () => {
          const result = await api('create-project', form)
          setState({ data: result.state, nav: 'projects', dirty: false, toast: `研究项目已创建：${result.project.title}` })
          return result.project
        })
      },
      async selectProject(id) {
        if (state.dirty && !window.confirm('当前表单内容尚未保存，确定切换研究项目吗？')) {
          // Re-render so the controlled select snaps back to the active project.
          setState({})
          return
        }
        await runBusy('正在切换研究项目…', async () => {
          const result = await api('select-project', { id: id || null })
          setState({ data: result.state, dirty: false, toast: id ? '已切换当前项目' : '已取消当前项目' })
        })
      },
      async deleteProject(id) {
        if (!window.confirm('删除项目会同时删除该项目下的任务、记录和归档报告，确定继续吗？')) return
        await runBusy('正在删除研究项目…', async () => {
          const previousActive = state.data ? state.data.activeProjectId : null
          const result = await api('delete-project', { id })
          const activeChanged = result.state.activeProjectId !== previousActive
          setState({ data: result.state, dirty: activeChanged ? false : state.dirty, toast: '研究项目已删除' })
        })
      },
      async createTask(form) {
        const active = activeProject(state.data)
        if (!active) {
          toast('请先创建或选择一个研究项目')
          return null
        }
        return runBusy('正在保存研究任务…', async () => {
          const result = await api('create-task', { ...form, projectId: active.id })
          setState({ data: result.state, dirty: false, toast: '研究任务已添加' })
          return result.task
        })
      },
      async updateTask(id, patch) {
        try {
          const result = await api('update-task', { id, patch })
          setState({ data: result.state, error: '' })
        } catch (error) {
          setState({ error: error.message })
        }
      },
      async deleteTask(id) {
        if (!window.confirm('确定删除这条研究任务吗？')) return
        try {
          const result = await api('delete-task', { id })
          setState({ data: result.state, error: '', toast: '研究任务已删除' })
        } catch (error) {
          setState({ error: error.message })
        }
      },
      async createEntry(form) {
        const active = activeProject(state.data)
        if (!active) {
          toast('请先创建或选择一个研究项目')
          return null
        }
        return runBusy('正在写入成长档案…', async () => {
          const result = await api('create-entry', { ...form, projectId: active.id })
          setState({ data: result.state, dirty: false, toast: '研究记录已写入成长档案' })
          return result.entry
        })
      },
      async deleteEntry(id) {
        if (!window.confirm('确定删除这条研究记录吗？')) return
        try {
          const result = await api('delete-entry', { id })
          setState({ data: result.state, error: '', toast: '研究记录已删除' })
        } catch (error) {
          setState({ error: error.message })
        }
      },
      async importMeeting(id) {
        const active = activeProject(state.data)
        if (!active) {
          toast('请先创建或选择一个研究项目')
          return
        }
        const result = await runBusy('正在归档组会报告…', async () => {
          const loaded = await meetingApi('load', { id })
          if (!loaded.meeting || !loaded.meeting.report) {
            throw new Error('该组会还没有复盘报告，无法归档')
          }
          return api('import-meeting', {
            projectId: active.id,
            meeting: { ...loaded.meeting, reportPath: loaded.path || '' },
          })
        })
        if (result) {
          setState({ data: result.state, toast: result.duplicate ? '该组会报告已归档到当前项目' : '组会复盘报告已归入当前项目' })
        }
      },
      async triage(form) {
        const active = activeProject(state.data)
        if (!active) {
          toast('请先创建或选择一个研究项目')
          return null
        }
        const projectId = active.id
        return runBusy('AI正在诊断科研卡点…', async () => {
          const result = await api('triage', { ...form, projectId })
          const currentActive = activeProject(state.data)
          if (!currentActive || currentActive.id !== projectId) {
            // The user switched projects while the request was running. The
            // report belongs to the original project; do not apply its stale
            // state to the new project's workbench.
            await store.loadAll()
            toast('诊断已完成并归档到原项目；当前项目已切换，请切回原项目查看。')
            return null
          }
          setState({ data: result.state, dirty: false, toast: '卡点诊断完成，已写入成长档案' })
          return result
        })
      },
      async committee(form) {
        const active = activeProject(state.data)
        if (!active) {
          toast('请先创建或选择一个研究项目')
          return null
        }
        const projectId = active.id
        return runBusy('AI正在组织选题论证…', async () => {
          const result = await api('topic-committee', { ...form, projectId })
          const currentActive = activeProject(state.data)
          if (!currentActive || currentActive.id !== projectId) {
            await store.loadAll()
            toast('选题论证已完成并归档到原项目；当前项目已切换，请切回原项目查看。')
            return null
          }
          setState({ data: result.state, dirty: false, toast: '选题论证完成，已写入成长档案' })
          return result
        })
      },
      async addModuleTasks(actions, projectId, sourceModule, busyLabel) {
        const active = activeProject(state.data)
        if (!active) {
          toast('请先创建或选择一个研究项目')
          return null
        }
        if (projectId && active.id !== projectId) {
          toast('当前项目已切换，行动任务只能加入生成报告所属的项目')
          return null
        }
        const targetProjectId = projectId || active.id
        const items = (Array.isArray(actions) ? actions : [])
          .map((action) => ({
            title: action && action.title ? String(action.title) : '',
            detail: action
              ? `${action.detail || ''}${action.dueHint ? `（建议时间：${action.dueHint}）` : ''}`
              : '',
          }))
          .filter((action) => action.title)
        if (items.length === 0) {
          toast('没有可加入的行动任务')
          return null
        }
        return runBusy(busyLabel, async () => {
          const result = await api('create-tasks', {
            projectId: targetProjectId,
            sourceModule,
            tasks: items,
          })
          setState({ data: result.state, toast: `已加入 ${result.tasks.length} 条研究任务` })
          return result
        })
      },
      async addTriageTasks(actions, projectId) {
        return store.addModuleTasks(actions, projectId, 'triage', '正在把行动计划加入研究任务…')
      },
      async addCommitteeTasks(actions, projectId) {
        return store.addModuleTasks(actions, projectId, 'topic-committee', '正在把论证行动加入研究任务…')
      },
      async collision(form) {
        const active = activeProject(state.data)
        if (!active) {
          toast('请先创建或选择一个研究项目')
          return null
        }
        const projectId = active.id
        return runBusy('AI正在组织思想碰撞…', async () => {
          const result = await api('thought-collision', { ...form, projectId })
          const currentActive = activeProject(state.data)
          if (!currentActive || currentActive.id !== projectId) {
            await store.loadAll()
            toast('思想碰撞已完成并归档到原项目；当前项目已切换，请切回原项目查看。')
            return null
          }
          setState({ data: result.state, dirty: false, toast: '思想碰撞完成，已写入成长档案' })
          return result
        })
      },
      async addCollisionTasks(actions, projectId) {
        return store.addModuleTasks(actions, projectId, 'thought-collision', '正在把碰撞行动加入研究任务…')
      },
      openMeeting() {
        const bridge = window.__GRAD_OS_BRIDGE__
        if (!bridge || typeof bridge.openGradMeeting !== 'function') {
          setState({ error: 'AI组会模拟室桥接尚未加载。请刷新页面后再试。' })
          return
        }
        if (state.dirty && !window.confirm('当前表单内容尚未保存，确定打开组会模拟室吗？')) return
        setState({ open: false, dirty: false })
        window.setTimeout(() => {
          try {
            bridge.openGradMeeting()
          } catch {
            // The meeting plugin owns its own error surface.
          }
        }, 160)
      },
      downloadState() {
        if (!state.data) return
        const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = `GraduateOS-${new Date().toISOString().slice(0, 10)}.json`
        anchor.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        toast('已导出当前数据 JSON')
      },
    }

    // ---------------------------------------------------------------------
    // Small UI primitives
    // ---------------------------------------------------------------------
    function icon(paths, size = 16) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block', flex: '0 0 auto' },
      }, paths.map((item, index) => (
        typeof item === 'string'
          ? h('path', { key: index, d: item })
          : h(item.tag, { key: index, ...item.attrs })
      )))
    }
    const LogoIcon = (props) => icon([
      'M4 14a4 4 0 0 1 3-6.9A5 5 0 0 1 16.8 8 4.2 4.2 0 0 1 20 15',
      'M7 14h10M9 18h6',
    ], (props && props.size) || 22)
    const PlusIcon = (props) => icon(['M12 5v14M5 12h14'], (props && props.size) || 16)
    const CloseIcon = (props) => icon(['M6 6l12 12M18 6 6 18'], (props && props.size) || 16)
    const ArrowIcon = (props) => icon(['M5 12h14', 'M13 6l6 6-6 6'], (props && props.size) || 14)
    const CheckIcon = (props) => icon(['M5 12l4 4L19 6'], (props && props.size) || 14)
    const TrashIcon = (props) => icon(['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 14h10l1-14', 'M10 11v6M14 11v6'], (props && props.size) || 14)
    const RefreshIcon = (props) => icon(['M20 11a8 8 0 1 0-2.3 6.7', 'M20 4v7h-7'], (props && props.size) || 14)
    const DownloadIcon = (props) => icon(['M12 3v12', 'M7 10l5 5 5-5', 'M4 20h16'], (props && props.size) || 14)
    const FolderIcon = (props) => icon(['M3 6h6l2 2h10v10H3z'], (props && props.size) || 16)
    const TaskIcon = (props) => icon(['M5 4h14v16H5z', 'M8 9h8M8 13h8M8 17h5'], (props && props.size) || 16)
    const BookIcon = (props) => icon(['M5 4h13v16H7a2 2 0 0 1-2-2V4Z', 'M5 18a2 2 0 0 1 2-2h11'], (props && props.size) || 16)
    const SparkIcon = (props) => icon(['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z', 'M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z'], (props && props.size) || 16)
    const TargetIcon = (props) => icon(['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z', 'M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z'], (props && props.size) || 16)
    const PeopleIcon = (props) => icon(['M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', 'M2.5 20a5.5 5.5 0 0 1 11 0', 'M16 6a3 3 0 0 1 0 6', 'M16.5 14.5A5.5 5.5 0 0 1 21.5 20'], (props && props.size) || 16)
    const CompassIcon = (props) => icon(['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M15.5 8.5l-2 5-5 2 2-5 5-2Z'], (props && props.size) || 16)
    const AlertIcon = (props) => icon(['M12 3l9 17H3L12 3Z', 'M12 9v5', { tag: 'circle', attrs: { cx: 12, cy: 17.2, r: 0.9, fill: 'currentColor', stroke: 'none' } }], (props && props.size) || 16)

    function StatusChip({ status, label }) {
      return h('span', { className: `gos-status gos-status-${statusTone(status)}` },
        h('span', { className: 'gos-status-dot' }),
        label || (status === 'completed' ? '已完成' : status === 'in-development' ? '开发中' : '规划中'))
    }

    function ModuleCard({ module, onOpen }) {
      const items = module.roles || module.steps || []
      return h('article', { className: `gos-module-card gos-module-${statusTone(module.status)}` },
        h('div', { className: 'gos-module-head' },
          h('div', { className: 'gos-module-mark' }, module.id === 'meeting' ? h(BookIcon, { size: 20 }) : module.id === 'triage' ? h(AlertIcon, { size: 20 }) : module.id === 'topic-committee' ? h(PeopleIcon, { size: 20 }) : h(CompassIcon, { size: 20 })),
          h(StatusChip, { status: module.status, label: moduleStatusLabel(module) })),
        h('h3', { className: 'gos-module-title' }, module.name),
        h('p', { className: 'gos-module-summary' }, module.summary),
        h('div', { className: 'gos-chip-row' }, items.slice(0, 5).map((item) => h('span', { key: item, className: 'gos-chip' }, item))),
        h('button', { type: 'button', className: 'gos-module-action', onClick: onOpen },
          module.entryHint || '查看模块', h(ArrowIcon, { size: 13 })))
    }

    function ErrorBanner({ message, onRetry, onClose }) {
      if (!message) return null
      return h('div', { className: 'gos-error', role: 'alert' },
        h('div', { className: 'gos-error-head' }, h(AlertIcon, { size: 16 }), h('strong', null, '操作没有完成')),
        h('p', { className: 'gos-error-text' }, message),
        h('div', { className: 'gos-error-actions' },
          onRetry ? h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: onRetry }, '重新加载') : null,
          onClose ? h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: onClose }, '关闭') : null))
    }

    function WarningBanner({ message, onClose }) {
      if (!message) return null
      return h('div', { className: 'gos-warning', role: 'status' },
        h('div', { className: 'gos-warning-head' }, h(AlertIcon, { size: 16 }), h('strong', null, '数据提示')),
        h('p', { className: 'gos-warning-text' }, message),
        h('button', { type: 'button', className: 'gos-btn gos-btn-ghost gos-warning-close', onClick: onClose }, '我知道了'))
    }

    function BusyBar({ busy }) {
      if (!busy) return null
      return h('div', { className: 'gos-busy', role: 'status', 'aria-live': 'polite' },
        h('span', { className: 'gos-spinner' }), h('span', null, busy))
    }

    function DataFooter({ dataFile, workspace }) {
      return h('div', { className: 'gos-data-footer' },
        h('div', null,
          h('div', { className: 'gos-data-label' }, '数据文件'),
          h('div', { className: 'gos-data-path', title: workspace }, dataFile || '尚未写入')),
        h('div', { className: 'gos-data-actions' },
          h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.downloadState() }, h(DownloadIcon, { size: 14 }), '导出 JSON'),
          h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.loadAll() }, h(RefreshIcon, { size: 14 }), '刷新')))
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------
    function Hero({ data, modules }) {
      const active = activeProject(data)
      return h('section', { className: 'gos-hero' },
        h('div', { className: 'gos-hero-glow' }),
        h('div', { className: 'gos-hero-content' },
          h('div', { className: 'gos-brand' },
            h('div', { className: 'gos-brand-mark' }, h(LogoIcon, { size: 26 })),
            h('div', { className: 'gos-brand-text' },
              h('div', { className: 'gos-eyebrow' }, 'GRADUATE OS · V1.0'),
              h('h1', { className: 'gos-hero-title' }, '研究生第二大脑'),
              h('p', { className: 'gos-hero-subtitle' }, '科研 · 学习 · 创新 · 成长'))),
          h('div', { className: 'gos-hero-right' },
            h('div', { className: 'gos-welcome' }, '你好，研究生'),
            h('div', { className: 'gos-date' }, todayText()),
            h('button', { type: 'button', className: 'gos-close', title: '关闭（Esc）', 'aria-label': '关闭', onClick: () => store.close() }, h(CloseIcon, { size: 18 })))),
        h('div', { className: 'gos-hero-bottom' },
          h('label', { className: 'gos-project-picker' },
            h('span', { className: 'gos-project-picker-label' }, '当前研究项目'),
            h('select', {
              className: 'gos-select gos-hero-select',
              value: active ? active.id : '',
              onChange: (event) => store.selectProject(event.target.value || null),
            },
            data && data.projects.length === 0 ? h('option', { value: '' }, '尚未创建项目') : null,
            (data ? data.projects : []).map((project) => h('option', { key: project.id, value: project.id }, project.title)))),
          h('div', { className: 'gos-hero-actions' },
            h('button', { type: 'button', className: 'gos-btn gos-btn-warm', onClick: () => store.setNav('projects') }, h(PlusIcon, { size: 15 }), '新建 / 管理项目'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-ghost-light', onClick: () => store.setNav('modules') }, h(CompassIcon, { size: 15 }), '模块中心'))),
        h('div', { className: 'gos-hero-strip' },
          h('span', null, '统一项目数据'), h('span', { className: 'gos-hero-dot' }),
          h('span', null, '模块报告归档'), h('span', { className: 'gos-hero-dot' }),
          h('span', null, modules.length > 0 ? `${modules.filter((module) => module.ready).length} 个可用模块` : '加载模块中')))
    }

    function NavTabs({ nav, data }) {
      const active = nav.startsWith('module:') ? 'modules' : nav
      const tabs = [
        { id: 'home', label: '总览' },
        { id: 'projects', label: '研究项目', badge: data ? data.projects.length : 0 },
        { id: 'tasks', label: '研究任务', badge: data ? data.tasks.filter((task) => task.status !== 'done').length : 0 },
        { id: 'growth', label: '成长档案', badge: data ? data.entries.length : 0 },
        { id: 'documents', label: '文档分析', badge: state.documents.length || 0 },
        { id: 'modules', label: '模块中心' },
      ]
      return h('nav', { className: 'gos-nav', role: 'tablist', 'aria-label': 'Graduate OS 主导航' },
        tabs.map((tab) => h('button', {
          key: tab.id,
          type: 'button',
          role: 'tab',
          'aria-selected': active === tab.id,
          className: `gos-nav-tab${active === tab.id ? ' is-active' : ''}`,
          onClick: () => store.setNav(tab.id),
        }, tab.label, tab.badge ? h('span', { className: 'gos-nav-badge' }, tab.badge) : null)))
    }

    function StatsGrid({ data, meeting }) {
      const active = activeProject(data)
      const openTasks = data.tasks.filter((task) => task.status !== 'done').length
      const reports = (meeting.list || []).filter((item) => item.hasReport).length
      const items = [
        { label: '研究项目', value: data.projects.length, hint: active ? `当前：${active.title}` : '尚未选择项目', icon: FolderIcon },
        { label: '待办任务', value: openTasks, hint: `${data.tasks.length} 条任务总数`, icon: TaskIcon },
        { label: '研究记录', value: data.entries.length, hint: '问题 / 报告 / 决策 / 成果 / 复盘', icon: BookIcon },
        { label: '组会报告', value: reports, hint: meeting.status === 'connected' ? '来自 AI组会模拟室' : '组会服务未连接', icon: SparkIcon },
      ]
      return h('div', { className: 'gos-stats' }, items.map((item) => h('article', { key: item.label, className: 'gos-stat' },
        h('div', { className: 'gos-stat-icon' }, h(item.icon, { size: 18 })),
        h('div', { className: 'gos-stat-value' }, String(item.value)),
        h('div', { className: 'gos-stat-label' }, item.label),
        h('div', { className: 'gos-stat-hint' }, item.hint))))
    }

    function ActiveProjectCard({ data }) {
      const active = activeProject(data)
      if (!active) {
        return h('section', { className: 'gos-panel gos-onboarding' },
          h('div', { className: 'gos-onboarding-mark' }, h(TargetIcon, { size: 28 })),
          h('div', null,
            h('h2', { className: 'gos-panel-title' }, '从第一个研究项目开始'),
            h('p', { className: 'gos-panel-desc' }, '研究项目是 Graduate OS 的统一上下文。创建项目后，研究问题、任务、组会报告、决策和复盘都会通过同一个项目 ID 关联。'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('projects') }, h(PlusIcon, { size: 15 }), '创建研究项目')))
      }
      const projectTasks = tasksOf(data, active.id)
      const projectEntries = entriesOf(data, active.id)
      return h('section', { className: 'gos-panel gos-active-project' },
        h('div', { className: 'gos-panel-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '当前研究项目'),
            h('h2', { className: 'gos-panel-title' }, active.title),
            h('p', { className: 'gos-project-meta' }, [active.field, active.stage, active.status === 'completed' ? '已完成' : active.status === 'paused' ? '暂停' : '进行中'].filter(Boolean).join(' · '))),
          h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('projects') }, '查看项目', h(ArrowIcon, { size: 13 }))),
        h('p', { className: 'gos-panel-desc' }, active.description || '还没有项目说明。可以在“研究项目”中补充研究领域、阶段与目标。'),
        h('div', { className: 'gos-project-stats' },
          h('div', { className: 'gos-mini-stat' }, h('strong', null, String(projectTasks.filter((task) => task.status !== 'done').length)), h('span', null, '进行中任务')),
          h('div', { className: 'gos-mini-stat' }, h('strong', null, String(projectEntries.length)), h('span', null, '项目记录')),
          h('div', { className: 'gos-mini-stat' }, h('strong', null, String(entryCounts(data, active.id).report)), h('span', null, '报告归档'))),
        h('div', { className: 'gos-quick-actions' },
          h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('growth') }, h(BookIcon, { size: 15 }), '记录研究问题'),
          h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('tasks') }, h(TaskIcon, { size: 15 }), '添加研究任务'),
          h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('module:meeting') }, h(SparkIcon, { size: 15 }), '打开组会模拟室')))
    }

    function RecentActivity({ data, meeting }) {
      const items = buildRecent(data, meeting.list)
      return h('section', { className: 'gos-panel' },
        h('div', { className: 'gos-panel-head' },
          h('div', null,
            h('h2', { className: 'gos-panel-title' }, '最近研究活动'),
            h('p', { className: 'gos-panel-sub' }, '研究记录与组会活动按时间汇总')),
          h('button', { type: 'button', className: 'gos-link-btn', onClick: () => store.setNav('growth') }, '查看全部', h(ArrowIcon, { size: 13 }))),
        items.length === 0
          ? h('div', { className: 'gos-empty-inline' }, '还没有研究活动。创建项目后，记录一个研究问题或打开组会模拟室。')
          : h('div', { className: 'gos-activity-list' }, items.map((item) => h('button', {
            key: item.key,
            type: 'button',
            className: 'gos-activity-row',
            onClick: () => store.setNav(item.nav),
          },
          h('span', { className: 'gos-activity-dot' }),
          h('span', { className: 'gos-activity-main' },
            h('span', { className: 'gos-activity-title' }, item.title),
            h('span', { className: 'gos-activity-meta' }, item.meta)),
          h('span', { className: 'gos-activity-time' }, formatTime(item.time))))))
    }

    function MyTasks({ data }) {
      const active = activeProject(data)
      const tasks = active ? tasksOf(data, active.id) : []
      const open = tasks.filter((task) => task.status !== 'done').slice(0, 6)
      return h('section', { className: 'gos-panel' },
        h('div', { className: 'gos-panel-head' },
          h('div', null,
            h('h2', { className: 'gos-panel-title' }, '我的研究任务'),
            h('p', { className: 'gos-panel-sub' }, active ? active.title : '尚未选择项目')),
          h('button', { type: 'button', className: 'gos-link-btn', onClick: () => store.setNav('tasks') }, '任务页', h(ArrowIcon, { size: 13 }))),
        open.length === 0
          ? h('div', { className: 'gos-empty-inline' }, active ? '当前项目还没有待办任务。' : '创建项目后即可添加研究任务。')
          : h('div', { className: 'gos-task-list' }, open.map((task) => h('div', { key: task.id, className: 'gos-task-row' },
            h('button', {
              type: 'button',
              className: `gos-check${task.status === 'done' ? ' is-done' : ''}`,
              title: '标记完成',
              'aria-pressed': task.status === 'done',
              onClick: () => store.updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' }),
            }, task.status === 'done' ? h(CheckIcon, { size: 12 }) : null),
            h('div', { className: 'gos-task-main' },
              h('div', { className: `gos-task-title${task.status === 'done' ? ' is-done' : ''}` }, task.title),
              h('div', { className: 'gos-task-meta' }, [TASK_LABELS[task.status], task.dueDate ? `截止 ${task.dueDate}` : ''].filter(Boolean).join(' · '))),
            h('span', { className: `gos-task-status gos-task-${task.status}` }, TASK_LABELS[task.status])))))
    }

    function GrowthEntryCard({ data }) {
      const active = activeProject(data)
      const counts = active ? entryCounts(data, active.id) : { question: 0, report: 0, decision: 0, outcome: 0, review: 0 }
      return h('section', { className: 'gos-panel gos-growth-entry' },
        h('div', { className: 'gos-panel-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '研究生成长档案'),
            h('h2', { className: 'gos-panel-title' }, '把研究过程沉淀为可复用的资产'),
            h('p', { className: 'gos-panel-sub' }, '研究问题、分析报告、研究决策、阶段性成果与研究复盘统一归档。')),
          h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('growth') }, '打开成长档案', h(ArrowIcon, { size: 13 }))),
        h('div', { className: 'gos-growth-counts' }, ENTRY_TYPES.map((type) => h('div', { key: type, className: 'gos-growth-count' },
          h('strong', null, String(counts[type] || 0)),
          h('span', null, ENTRY_LABELS[type])))))
    }

    function HomeView({ data, modules, meeting }) {
      return h('div', { className: 'gos-view gos-home' },
        h(StatsGrid, { data, meeting }),
        h(ActiveProjectCard, { data }),
        h('section', { className: 'gos-section' },
          h('div', { className: 'gos-section-head' },
            h('div', null,
              h('div', { className: 'gos-kicker' }, '四大功能模块'),
              h('h2', { className: 'gos-section-title' }, '从问题到论证，再到思想碰撞'),
              h('p', { className: 'gos-section-sub' }, '已完成模块可直接使用；开发中与规划中模块明确标注，不伪装为可用功能。')),
            h('button', { type: 'button', className: 'gos-link-btn', onClick: () => store.setNav('modules') }, '模块中心', h(ArrowIcon, { size: 13 }))),
          h('div', { className: 'gos-module-grid' }, modules.map((module) => h(ModuleCard, {
            key: module.id,
            module,
            onOpen: () => store.setNav(module.id === 'meeting' ? 'module:meeting' : `module:${module.id}`),
          })))),
        h('div', { className: 'gos-two-col' },
          h(RecentActivity, { data, meeting }),
          h('div', { className: 'gos-stack' },
            h(MyTasks, { data }),
            h(GrowthEntryCard, { data }))),
        h(DataFooter, { dataFile: state.dataFile, workspace: state.workspace }))
    }

    function ProjectsView({ data }) {
      const [title, setTitle] = React.useState('')
      const [field, setField] = React.useState('')
      const [stage, setStage] = React.useState('选题')
      const [description, setDescription] = React.useState('')
      const active = activeProject(data)
      const submit = async (event) => {
        event.preventDefault()
        const project = await store.createProject({ title, field, stage, description })
        if (project) {
          setTitle('')
          setField('')
          setStage('选题')
          setDescription('')
        }
      }
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '研究项目'),
            h('h2', { className: 'gos-page-title' }, '所有研究项目'),
            h('p', { className: 'gos-page-sub' }, '项目是统一 ID 的载体；任务、记录和模块报告都挂在项目下。')),
          h('span', { className: 'gos-count-pill' }, `${data.projects.length} 个项目`)),
        h('form', { className: 'gos-form gos-project-form', onSubmit: submit },
          h('div', { className: 'gos-form-title' }, '新建研究项目'),
          h('div', { className: 'gos-form-grid' },
            h('label', { className: 'gos-field gos-field-wide' },
              h('span', { className: 'gos-field-label' }, '项目名称'),
              h('input', { className: 'gos-input', value: title, onChange: (event) => { setTitle(event.target.value); store.markDirty() }, placeholder: '例：生成式AI辅助写作对研究生学术写作能力的影响', maxLength: 120 })),
            h('label', { className: 'gos-field' },
              h('span', { className: 'gos-field-label' }, '研究领域'),
              h('input', { className: 'gos-input', value: field, onChange: (event) => { setField(event.target.value); store.markDirty() }, placeholder: '例：教育技术 / 传播学', maxLength: 80 })),
            h('label', { className: 'gos-field' },
              h('span', { className: 'gos-field-label' }, '研究阶段'),
              h('select', { className: 'gos-select', value: stage, onChange: (event) => { setStage(event.target.value); store.markDirty() } },
                STAGES.map((item) => h('option', { key: item, value: item }, item)))),
            h('label', { className: 'gos-field gos-field-wide' },
              h('span', { className: 'gos-field-label' }, '项目说明'),
              h('textarea', { className: 'gos-textarea', rows: 3, value: description, onChange: (event) => { setDescription(event.target.value); store.markDirty() }, placeholder: '研究问题、目标、边界或当前阶段；可以稍后补充', maxLength: 2000 }))),
          h('div', { className: 'gos-form-actions' },
            h('button', { type: 'submit', className: 'gos-btn gos-btn-primary', disabled: !!state.busy || !title.trim() }, h(PlusIcon, { size: 15 }), '创建研究项目'),
            h('span', { className: 'gos-form-hint' }, '创建后会自动成为当前项目（若尚无当前项目）。'))),
        h('div', { className: 'gos-project-list' }, data.projects.length === 0
          ? h('div', { className: 'gos-empty' }, h(FolderIcon, { size: 28 }), h('p', null, '还没有研究项目。用上方表单创建第一个项目。'))
          : data.projects.map((project) => {
            const isActive = active && active.id === project.id
            const projectTasks = tasksOf(data, project.id)
            const projectEntries = entriesOf(data, project.id)
            return h('article', { key: project.id, className: `gos-project-card${isActive ? ' is-active' : ''}` },
              h('div', { className: 'gos-project-card-head' },
                h('div', null,
                  h('div', { className: 'gos-project-card-title' }, project.title),
                  h('div', { className: 'gos-project-meta' }, [project.field, project.stage, project.status === 'completed' ? '已完成' : project.status === 'paused' ? '暂停' : '进行中'].filter(Boolean).join(' · '))),
                isActive ? h('span', { className: 'gos-current-badge' }, '当前项目') : null),
              h('p', { className: 'gos-project-desc' }, project.description || '暂无项目说明'),
              h('div', { className: 'gos-project-card-foot' },
                h('div', { className: 'gos-project-card-stats' },
                  h('span', null, `${projectTasks.filter((task) => task.status !== 'done').length} 待办`),
                  h('span', null, `${projectEntries.length} 记录`),
                  h('span', null, `更新于 ${formatTime(project.updatedAt)}`)),
                h('div', { className: 'gos-project-card-actions' },
                  !isActive ? h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.selectProject(project.id) }, '设为当前') : null,
                  h('button', { type: 'button', className: 'gos-btn gos-btn-danger', onClick: () => store.deleteProject(project.id) }, h(TrashIcon, { size: 14 }), '删除'))))
          })),
        h(DataFooter, { dataFile: state.dataFile, workspace: state.workspace }))
    }

    function TasksView({ data }) {
      const active = activeProject(data)
      const [title, setTitle] = React.useState('')
      const [detail, setDetail] = React.useState('')
      const [dueDate, setDueDate] = React.useState('')
      const tasks = active ? tasksOf(data, active.id) : []
      const filtered = tasks.filter((task) => state.taskFilter === 'all' || task.status === state.taskFilter)
      const submit = async (event) => {
        event.preventDefault()
        const task = await store.createTask({ title, detail, dueDate })
        if (task) {
          setTitle('')
          setDetail('')
          setDueDate('')
        }
      }
      const cycle = (task) => {
        const next = task.status === 'todo' ? 'doing' : task.status === 'doing' ? 'done' : 'todo'
        store.updateTask(task.id, { status: next })
      }
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '研究任务'),
            h('h2', { className: 'gos-page-title' }, '我的研究任务'),
            h('p', { className: 'gos-page-sub' }, active ? `当前项目：${active.title}` : '请先选择一个研究项目。')),
          h('span', { className: 'gos-count-pill' }, `${tasks.filter((task) => task.status !== 'done').length} 条待办`)),
        !active
          ? h('div', { className: 'gos-empty' }, h(FolderIcon, { size: 28 }), h('p', null, '还没有当前项目。'), h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('projects') }, '去创建研究项目'))
          : h(React.Fragment, null,
            h('form', { className: 'gos-form', onSubmit: submit },
              h('div', { className: 'gos-form-title' }, '添加研究任务'),
              h('div', { className: 'gos-form-grid' },
                h('label', { className: 'gos-field gos-field-wide' },
                  h('span', { className: 'gos-field-label' }, '任务标题'),
                  h('input', { className: 'gos-input', value: title, onChange: (event) => { setTitle(event.target.value); store.markDirty() }, placeholder: '例：完成第二次测量的流失控制方案', maxLength: 200 })),
                h('label', { className: 'gos-field gos-field-wide' },
                  h('span', { className: 'gos-field-label' }, '任务说明'),
                  h('textarea', { className: 'gos-textarea', rows: 2, value: detail, onChange: (event) => { setDetail(event.target.value); store.markDirty() }, placeholder: '可执行的动作、产出或检查标准', maxLength: 2000 })),
                h('label', { className: 'gos-field' },
                  h('span', { className: 'gos-field-label' }, '截止日期（可选）'),
                  h('input', { className: 'gos-input', value: dueDate, onChange: (event) => { setDueDate(event.target.value); store.markDirty() }, placeholder: '例：2026-12-15', maxLength: 40 }))),
              h('div', { className: 'gos-form-actions' },
                h('button', { type: 'submit', className: 'gos-btn gos-btn-primary', disabled: !!state.busy || !title.trim() }, h(PlusIcon, { size: 15 }), '添加任务'))),
            h('div', { className: 'gos-filter-row' },
              h('div', { className: 'gos-segmented' }, [{ id: 'all', label: '全部' }, ...TASK_STATUSES.map((status) => ({ id: status, label: TASK_LABELS[status] }))].map((item) => h('button', {
                key: item.id,
                type: 'button',
                className: `gos-segment${state.taskFilter === item.id ? ' is-active' : ''}`,
                onClick: () => store.setTaskFilter(item.id),
              }, item.label))),
              h('span', { className: 'gos-filter-hint' }, `${filtered.length} 条`)),
            filtered.length === 0
              ? h('div', { className: 'gos-empty-inline' }, '没有符合条件的任务。')
              : h('div', { className: 'gos-task-table' }, filtered.map((task) => h('article', { key: task.id, className: 'gos-task-card' },
                h('button', { type: 'button', className: `gos-check${task.status === 'done' ? ' is-done' : ''}`, 'aria-pressed': task.status === 'done', onClick: () => store.updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' }), title: task.status === 'done' ? '标记为待办' : '标记完成' }, task.status === 'done' ? h(CheckIcon, { size: 12 }) : null),
                h('div', { className: 'gos-task-main' },
                  h('div', { className: `gos-task-title${task.status === 'done' ? ' is-done' : ''}` }, task.title),
                  task.detail ? h('div', { className: 'gos-task-detail' }, task.detail) : null,
                  h('div', { className: 'gos-task-meta' }, [task.dueDate ? `截止 ${task.dueDate}` : '', `更新于 ${formatTime(task.updatedAt)}`].filter(Boolean).join(' · '))),
                h('button', { type: 'button', className: `gos-task-status gos-task-${task.status}`, onClick: () => cycle(task), title: '切换状态' }, TASK_LABELS[task.status]),
                h('button', { type: 'button', className: 'gos-icon-btn', onClick: () => store.deleteTask(task.id), title: '删除任务', 'aria-label': '删除任务' }, h(TrashIcon, { size: 15 })))))),
        h(DataFooter, { dataFile: state.dataFile, workspace: state.workspace }))
    }

    function GrowthView({ data }) {
      const active = activeProject(data)
      const [type, setType] = React.useState('question')
      const [title, setTitle] = React.useState('')
      const [content, setContent] = React.useState('')
      const allEntries = state.entryProjectOnly && active
        ? entriesOf(data, active.id)
        : data.entries
      const filtered = allEntries
        .filter((entry) => state.entryFilter === 'all' || entry.type === state.entryFilter)
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt)
      const counts = active ? entryCounts(data, active.id) : { question: 0, report: 0, decision: 0, outcome: 0, review: 0 }
      const submit = async (event) => {
        event.preventDefault()
        const entry = await store.createEntry({ type, title, content, module: 'growth' })
        if (entry) {
          setTitle('')
          setContent('')
        }
      }
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '研究生成长档案'),
            h('h2', { className: 'gos-page-title' }, '研究过程的可复用资产'),
            h('p', { className: 'gos-page-sub' }, active ? `当前项目：${active.title}` : '尚未选择项目；记录会要求先选择项目。')),
          h('span', { className: 'gos-count-pill' }, `${data.entries.length} 条总记录`)),
        h('div', { className: 'gos-growth-stats' }, ENTRY_TYPES.map((item) => h('div', { key: item, className: 'gos-growth-stat' },
          h('strong', null, String(counts[item] || 0)),
          h('span', null, ENTRY_LABELS[item])))),
        h('form', { className: 'gos-form', onSubmit: submit },
          h('div', { className: 'gos-form-title' }, '新增研究记录'),
          h('div', { className: 'gos-form-grid' },
            h('label', { className: 'gos-field' },
              h('span', { className: 'gos-field-label' }, '记录类型'),
              h('select', { className: 'gos-select', value: type, onChange: (event) => { setType(event.target.value); store.markDirty() } },
                ENTRY_TYPES.map((item) => h('option', { key: item, value: item }, ENTRY_LABELS[item])))),
            h('label', { className: 'gos-field gos-field-wide' },
              h('span', { className: 'gos-field-label' }, '记录标题'),
              h('input', { className: 'gos-input', value: title, onChange: (event) => { setTitle(event.target.value); store.markDirty() }, placeholder: '例：为什么选择两次测量的设计', maxLength: 200 })),
            h('label', { className: 'gos-field gos-field-wide' },
              h('span', { className: 'gos-field-label' }, '记录内容'),
              h('textarea', { className: 'gos-textarea', rows: 4, value: content, onChange: (event) => { setContent(event.target.value); store.markDirty() }, placeholder: '问题、判断、证据、决策理由或复盘结论；只写你真实掌握的内容', maxLength: 50000 }))),
          h('div', { className: 'gos-form-actions' },
            h('button', { type: 'submit', className: 'gos-btn gos-btn-primary', disabled: !!state.busy || !active || !title.trim() }, h(PlusIcon, { size: 15 }), '写入成长档案'),
            !active ? h('span', { className: 'gos-form-hint' }, '请先创建或选择研究项目。') : null)),
        h('div', { className: 'gos-filter-row' },
          h('div', { className: 'gos-segmented' }, [{ id: 'all', label: '全部' }, ...ENTRY_TYPES.map((item) => ({ id: item, label: ENTRY_LABELS[item] }))].map((item) => h('button', {
            key: item.id,
            type: 'button',
            className: `gos-segment${state.entryFilter === item.id ? ' is-active' : ''}`,
            onClick: () => store.setEntryFilter(item.id),
          }, item.label))),
          h('label', { className: 'gos-toggle' },
            h('input', { type: 'checkbox', checked: state.entryProjectOnly, onChange: (event) => store.setEntryProjectOnly(event.target.checked) }),
            h('span', null, '仅当前项目'))),
        filtered.length === 0
          ? h('div', { className: 'gos-empty-inline' }, '还没有符合条件的研究记录。')
          : h('div', { className: 'gos-entry-list' }, filtered.map((entry) => {
            const project = projectById(data, entry.projectId)
            return h('article', { key: entry.id, className: 'gos-entry-card' },
              h('div', { className: 'gos-entry-head' },
                h('div', { className: 'gos-entry-tags' },
                  h('span', { className: `gos-entry-type gos-entry-${entry.type}` }, ENTRY_LABELS[entry.type] || entry.type),
                  h('span', { className: 'gos-chip' }, MODULE_LABELS[entry.module] || entry.module || '手动记录'),
                  project ? h('span', { className: 'gos-entry-project' }, project.title) : null),
                h('span', { className: 'gos-entry-time' }, formatTime(entry.createdAt))),
              h('h3', { className: 'gos-entry-title' }, entry.title),
              entry.content
                ? h('details', { className: 'gos-entry-details' },
                  h('summary', null, '查看记录内容'),
                  h('div', { className: 'gos-entry-content' }, entry.content))
                : null,
              h('div', { className: 'gos-entry-foot' },
                entry.sourceRef && entry.sourceRef.id ? h('span', { className: 'gos-entry-source' }, `来源：${MODULE_LABELS[entry.sourceRef.module] || entry.sourceRef.module || '模块'} · ${entry.sourceRef.id}`) : h('span', null),
                h('button', { type: 'button', className: 'gos-icon-btn', onClick: () => store.deleteEntry(entry.id), title: '删除记录', 'aria-label': '删除记录' }, h(TrashIcon, { size: 15 }))))
          })),
        h(DataFooter, { dataFile: state.dataFile, workspace: state.workspace }))
    }

    function MeetingPanel({ meeting, data }) {
      const active = activeProject(data)
      const archived = new Set(
        (active ? entriesOf(data, active.id) : [])
          .filter((entry) => entry.type === 'report' && entry.sourceRef && entry.sourceRef.id)
          .map((entry) => entry.sourceRef.id),
      )
      return h('section', { className: 'gos-panel' },
        h('div', { className: 'gos-panel-head' },
          h('div', null,
            h('h2', { className: 'gos-panel-title' }, 'AI组会模拟室'),
            h('p', { className: 'gos-panel-sub' }, meeting.status === 'connected'
              ? `已连接 · ${meeting.provider || '默认模型'} / ${meeting.model || '默认模型'}`
              : `尚未连接组会服务${meeting.error ? `：${meeting.error}` : ''}`)),
          h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.openMeeting() }, h(SparkIcon, { size: 15 }), '打开组会模拟室')),
        meeting.list.length === 0
          ? h('div', { className: 'gos-empty-inline' }, '还没有组会记录。打开组会模拟室开始第一次组会。')
          : h('div', { className: 'gos-meeting-list' }, meeting.list.slice(0, 5).map((item) => h('div', { key: item.id, className: 'gos-meeting-row' },
            h('div', { className: 'gos-meeting-main' },
              h('div', { className: 'gos-meeting-title' }, item.topic),
              h('div', { className: 'gos-meeting-meta' }, `${formatTime(item.updatedAt)} · ${item.questionCount || 0} 个问题 · ${item.hasReport ? '已有报告' : '未生成报告'}`)),
            h('div', { className: 'gos-meeting-actions' },
              item.hasReport ? h('button', {
                type: 'button',
                className: 'gos-btn gos-btn-ghost',
                disabled: !active || !!state.busy || archived.has(item.id),
                title: !active ? '请先选择研究项目' : archived.has(item.id) ? '该报告已归档到当前项目' : '把报告内容复制到当前项目的成长档案',
                onClick: () => store.importMeeting(item.id),
              }, archived.has(item.id) ? '已归档' : '归入当前项目') : null)))),
        h('p', { className: 'gos-footnote' }, '组会数据仍保存在 .grad-os/gradmeeting；归档只复制报告到当前项目，不修改组会原始记录。'))
    }

    function ModulesView({ modules, meeting, data }) {
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '模块中心'),
            h('h2', { className: 'gos-page-title' }, '四大科研训练模块'),
            h('p', { className: 'gos-page-sub' }, '已完成模块可直接使用；开发中与规划中模块只展示结构与入口。')),
          h('div', { className: 'gos-legend' },
            h('span', { className: 'gos-legend-item' }, h('span', { className: 'gos-legend-dot gos-legend-success' }), '已完成'),
            h('span', { className: 'gos-legend-item' }, h('span', { className: 'gos-legend-dot gos-legend-warn' }), '开发中'),
            h('span', { className: 'gos-legend-item' }, h('span', { className: 'gos-legend-dot gos-legend-idle' }), '规划中'))),
        h('div', { className: 'gos-module-grid gos-module-grid-wide' }, modules.map((module) => h(ModuleCard, {
          key: module.id,
          module,
          onOpen: () => store.setNav(`module:${module.id}`),
        }))),
        h(MeetingPanel, { meeting, data }),
        h(DataFooter, { dataFile: state.dataFile, workspace: state.workspace }))
    }

    function TriageResult({ result, activeProjectId }) {
      const analysis = result && result.analysis ? result.analysis : {}
      const causes = Array.isArray(analysis.causes) ? analysis.causes : []
      const solutions = Array.isArray(analysis.solutions) ? analysis.solutions : []
      const actions = Array.isArray(analysis.actions) ? analysis.actions : []
      const warnings = Array.isArray(analysis.warnings) ? analysis.warnings : []
      const [added, setAdded] = React.useState(false)
      const projectMismatch = !!(result.entry && result.entry.projectId && activeProjectId && result.entry.projectId !== activeProjectId)
      return h('section', { className: 'gos-triage-result' },
        h('div', { className: 'gos-triage-result-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '诊断已完成'),
            h('h3', { className: 'gos-triage-title' }, '科研卡点诊断结果'),
            h('p', { className: 'gos-panel-sub' }, `模型：${result.provider || '默认模型'} / ${result.model || '默认模型'} · 报告已写入成长档案`)),
          h('div', { className: 'gos-triage-actions' },
            h('button', {
              type: 'button',
              className: 'gos-btn gos-btn-primary',
              disabled: !!state.busy || actions.length === 0 || projectMismatch || added,
              onClick: async () => {
                const created = await store.addTriageTasks(actions, result.entry.projectId)
                if (created) setAdded(true)
              },
            }, h(PlusIcon, { size: 15 }), projectMismatch ? '请切回原项目加入任务' : added ? '已加入任务' : '把行动计划加入任务'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('growth') }, '查看成长档案'))),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '一、问题识别'),
          h('div', { className: 'gos-triage-meta' }, h('span', { className: 'gos-chip' }, analysis.problemType || '其他')),
          h('p', { className: 'gos-triage-text' }, analysis.problemStatement || '模型未返回问题识别。')),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '二、原因诊断'),
          causes.length === 0
            ? h('p', { className: 'gos-triage-text' }, '模型未返回原因诊断。')
            : causes.map((cause, index) => h('div', { key: `${index}-${cause.cause}`, className: 'gos-triage-cause' },
              h('div', { className: 'gos-triage-cause-head' },
                h('strong', null, cause.cause),
                h('span', { className: 'gos-chip' }, `置信度：${cause.confidence}`)),
              h('p', { className: 'gos-triage-text' }, `材料依据：${cause.evidence}`),
              h('p', { className: 'gos-triage-text' }, `验证方法：${cause.verification}`)))),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '三、解决方案'),
          solutions.length === 0
            ? h('p', { className: 'gos-triage-text' }, '模型未返回解决方案。')
            : solutions.map((solution, index) => h('div', { key: `${index}-${solution.title}`, className: 'gos-triage-solution' },
              h('strong', null, `方案 ${index + 1}：${solution.title}`),
              h('p', { className: 'gos-triage-text' }, `做法：${solution.description}`),
              h('p', { className: 'gos-triage-text' }, `代价/风险：${solution.tradeoffs}`),
              h('p', { className: 'gos-triage-text' }, `所需资源/条件：${solution.resources}`)))),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '四、行动计划'),
          actions.length === 0
            ? h('p', { className: 'gos-triage-text' }, '模型未返回行动计划。')
            : actions.map((action, index) => h('div', { key: `${index}-${action.title}`, className: 'gos-triage-action' },
              h('span', { className: 'gos-triage-action-index' }, String(index + 1)),
              h('div', null,
                h('div', { className: 'gos-triage-action-title' }, action.title),
                h('div', { className: 'gos-triage-text' }, action.detail),
                h('div', { className: 'gos-triage-meta' }, `建议时间：${action.dueHint}`))))),
        warnings.length > 0
          ? h('div', { className: 'gos-triage-section gos-triage-warnings' },
            h('h4', null, '信息边界与提示'),
            warnings.map((warning, index) => h('p', { key: `${index}-${warning}`, className: 'gos-triage-text' }, `· ${warning}`)))
          : null)
    }

    function TriageDetail({ module, data }) {
      const active = activeProject(data)
      const [form, setForm] = React.useState({
        title: '',
        description: '',
        context: '',
        attempted: '',
        goal: '',
        constraints: '',
      })
      const [result, setResult] = React.useState(null)
      const [showSaved, setShowSaved] = React.useState(false)
      const saved = active ? entriesOf(data, active.id).filter((entry) => entry.type === 'report' && entry.module === 'triage') : []
      const update = (key, value) => {
        setForm((current) => ({ ...current, [key]: value }))
        store.markDirty()
      }
      const submit = async (event) => {
        event.preventDefault()
        const generated = await store.triage(form)
        if (generated) setResult(generated)
      }
      const reset = () => {
        if (!window.confirm('清空当前卡点表单与诊断结果？已写入成长档案的报告不会删除。')) return
        setForm({ title: '', description: '', context: '', attempted: '', goal: '', constraints: '' })
        setResult(null)
        store.clearDirty()
      }
      const steps = [
        { title: '问题识别', desc: '把“卡住了”转写为可判断的科研问题：是选题、设计、数据、写作还是时间管理问题。' },
        { title: '原因诊断', desc: '区分表面症状与根因：概念不清、证据不足、方法不匹配、资源限制或决策拖延。' },
        { title: '解决方案', desc: '给出多个可选方案，并说明代价、风险、所需资源与适用条件。' },
        { title: '行动计划', desc: '把方案拆成可检查的下一步动作、负责人和时间点。' },
      ]
      if (!module.ready) {
        return h('div', { className: 'gos-view' },
          h('div', { className: 'gos-page-head' },
            h('div', null,
              h('div', { className: 'gos-kicker' }, '模块 02'),
              h('h2', { className: 'gos-page-title' }, module.name),
              h('p', { className: 'gos-page-sub' }, module.summary)),
            h(StatusChip, { status: module.status, label: moduleStatusLabel(module) })),
          h('div', { className: 'gos-status-banner gos-status-banner-idle' },
            h(AlertIcon, { size: 18 }),
            h('div', null,
              h('strong', null, '该模块当前尚未接入 AI 诊断'),
              h('p', null, '只展示四步结构，不提供问题识别、诊断或方案生成功能。'))),
          h('div', { className: 'gos-steps' }, steps.map((step, index) => h('article', { key: step.title, className: 'gos-step-card' },
            h('div', { className: 'gos-step-index' }, `0${index + 1}`),
            h('h3', null, step.title),
            h('p', null, step.desc)))),
          h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('modules') }, '返回模块中心'))
      }
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '模块 02'),
            h('h2', { className: 'gos-page-title' }, module.name),
            h('p', { className: 'gos-page-sub' }, module.summary)),
          h(StatusChip, { status: module.status, label: moduleStatusLabel(module) })),
        h('div', { className: 'gos-status-banner gos-status-banner-success' },
          h(CheckIcon, { size: 18 }),
          h('div', null,
            h('strong', null, '已接入 AI 诊断，可真实使用'),
            h('p', null, '只依据你填写的卡点材料；原因必须给出材料依据与置信度，材料没有的写“材料未说明”。诊断报告会自动写入当前项目的成长档案。'))),
        !active
          ? h('div', { className: 'gos-empty' },
            h(FolderIcon, { size: 28 }),
            h('h2', { className: 'gos-page-title' }, '请先选择一个研究项目'),
            h('p', { className: 'gos-page-text' }, '卡点诊断需要项目上下文。创建或选择一个项目后，诊断报告会自动归档。'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('projects') }, '去创建研究项目'))
          : h('form', { className: 'gos-form', onSubmit: submit },
            h('div', { className: 'gos-form-title' }, '描述你当前的科研卡点'),
            h('div', { className: 'gos-form-grid' },
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '卡点标题'),
                h('input', { className: 'gos-input', value: form.title, onChange: (event) => update('title', event.target.value), placeholder: '例：横断面设计能否支持因果结论', maxLength: 120 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '卡点描述'),
                h('textarea', { className: 'gos-textarea', rows: 4, value: form.description, onChange: (event) => update('description', event.target.value), placeholder: '具体卡在哪里、已经出现什么现象、为什么推进不下去', maxLength: 3000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '研究阶段 / 背景（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.context, onChange: (event) => update('context', event.target.value), placeholder: '例：已完成问卷初稿，准备开题', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '已经尝试过（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.attempted, onChange: (event) => update('attempted', event.target.value), placeholder: '试过哪些做法、结果如何', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '希望达到的结果（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.goal, onChange: (event) => update('goal', event.target.value), placeholder: '例：判断现有设计能支持什么结论，并决定下一步补什么数据', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '资源 / 时间约束（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.constraints, onChange: (event) => update('constraints', event.target.value), placeholder: '例：两周内要交开题报告；只能使用现有样本', maxLength: 1000 }))),
            h('div', { className: 'gos-form-actions' },
              h('button', {
                type: 'submit',
                className: 'gos-btn gos-btn-primary',
                disabled: !!state.busy || !form.title.trim() || !form.description.trim(),
              }, h(SparkIcon, { size: 15 }), state.busy ? 'AI正在诊断…' : '开始诊断'),
              result ? h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: reset }, '重新填写') : null,
              h('span', { className: 'gos-form-hint' }, '诊断会调用当前默认模型；一次请求生成四步结果。'))),
        result ? h(TriageResult, { key: result.entry ? result.entry.id : 'triage-result', result, activeProjectId: active ? active.id : null }) : null,
        h('section', { className: 'gos-panel' },
          h('div', { className: 'gos-panel-head' },
            h('div', null,
              h('h2', { className: 'gos-panel-title' }, '历史诊断'),
              h('p', { className: 'gos-panel-sub' }, active ? `${saved.length} 份已归档到当前项目` : '请先选择项目')),
            saved.length > 0 ? h('button', { type: 'button', className: 'gos-link-btn', onClick: () => setShowSaved((value) => !value) }, showSaved ? '收起' : '展开') : null),
          saved.length === 0
            ? h('div', { className: 'gos-empty-inline' }, '还没有卡点诊断记录。完成一次诊断后，报告会出现在这里和成长档案中。')
            : showSaved
              ? h('div', { className: 'gos-triage-history' }, saved.map((entry) => h('details', { key: entry.id, className: 'gos-triage-history-item' },
                h('summary', null, `${entry.title} · ${formatTime(entry.createdAt)}`),
                h('pre', { className: 'gos-triage-report' }, entry.content))))
              : null),
        h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('modules') }, '返回模块中心'))
    }

    function CommitteeResult({ result, activeProjectId }) {
      const analysis = result && result.analysis ? result.analysis : {}
      const committee = Array.isArray(analysis.committee) ? analysis.committee : []
      const consensus = Array.isArray(analysis.consensus) ? analysis.consensus : []
      const disagreements = Array.isArray(analysis.disagreements) ? analysis.disagreements : []
      const revisions = Array.isArray(analysis.revisions) ? analysis.revisions : []
      const nextActions = Array.isArray(analysis.nextActions) ? analysis.nextActions : []
      const warnings = Array.isArray(analysis.warnings) ? analysis.warnings : []
      const feasibility = analysis.feasibility && typeof analysis.feasibility === 'object' ? analysis.feasibility : { level: '未评估', reasons: [], conditions: [] }
      const verdict = analysis.verdict && typeof analysis.verdict === 'object' ? analysis.verdict : { decision: '未结论', rationale: '模型未返回结论理由。' }
      const [added, setAdded] = React.useState(false)
      const projectMismatch = !!(result.entry && result.entry.projectId && activeProjectId && result.entry.projectId !== activeProjectId)
      return h('section', { className: 'gos-triage-result gos-committee-result' },
        h('div', { className: 'gos-triage-result-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '论证已完成'),
            h('h3', { className: 'gos-triage-title' }, 'AI选题论证结果'),
            h('p', { className: 'gos-panel-sub' }, `模型：${result.provider || '默认模型'} / ${result.model || '默认模型'} · 报告已写入成长档案`)),
          h('div', { className: 'gos-triage-actions' },
            h('button', {
              type: 'button',
              className: 'gos-btn gos-btn-primary',
              disabled: !!state.busy || nextActions.length === 0 || projectMismatch || added,
              onClick: async () => {
                const created = await store.addCommitteeTasks(nextActions, result.entry.projectId)
                if (created) setAdded(true)
              },
            }, h(PlusIcon, { size: 15 }), projectMismatch ? '请切回原项目加入任务' : added ? '已加入任务' : '把下一步行动加入任务'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('growth') }, '查看成长档案'))),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '一、选题概述'),
          h('p', { className: 'gos-triage-text' }, analysis.topicSummary || '模型未返回选题概述。')),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '二、委员会意见'),
          h('div', { className: 'gos-committee-grid' }, committee.map((item) => h('article', { key: item.role, className: 'gos-committee-card' },
            h('div', { className: 'gos-committee-head' },
              h('strong', null, item.role),
              h('span', { className: 'gos-chip' }, item.stance)),
            item.keyPoints.length > 0
              ? h('div', null, h('div', { className: 'gos-committee-label' }, '关键判断'), h('ul', { className: 'gos-committee-list' }, item.keyPoints.map((point, index) => h('li', { key: `${index}-${point}` }, point))))
              : null,
            item.questions.length > 0
              ? h('div', null, h('div', { className: 'gos-committee-label' }, '追问'), h('ul', { className: 'gos-committee-list' }, item.questions.map((question, index) => h('li', { key: `${index}-${question}` }, question))))
              : null,
            item.risks.length > 0
              ? h('div', null, h('div', { className: 'gos-committee-label' }, '风险'), h('ul', { className: 'gos-committee-list' }, item.risks.map((risk, index) => h('li', { key: `${index}-${risk}` }, risk))))
              : null,
            h('p', { className: 'gos-triage-text' }, `建议：${item.recommendation}`))))),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '三、共识与分歧'),
          consensus.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '共识'), h('ul', { className: 'gos-committee-list' }, consensus.map((item, index) => h('li', { key: `${index}-${item}` }, item))))
            : h('p', { className: 'gos-triage-text' }, '模型未返回明确共识。'),
          disagreements.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '分歧'), disagreements.map((item, index) => h('div', { key: `${index}-${item.issue}`, className: 'gos-committee-disagreement' },
              h('strong', null, item.issue),
              h('p', { className: 'gos-triage-text' }, item.positions))))
            : h('p', { className: 'gos-triage-text' }, '模型未返回明确分歧。')),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '四、可行性与风险'),
          h('div', { className: 'gos-triage-meta' }, h('span', { className: 'gos-chip' }, `可行性：${feasibility.level}`)),
          Array.isArray(feasibility.reasons) && feasibility.reasons.length > 0
            ? h('ul', { className: 'gos-committee-list' }, feasibility.reasons.map((reason, index) => h('li', { key: `${index}-${reason}` }, `依据：${reason}`)))
            : null,
          Array.isArray(feasibility.conditions) && feasibility.conditions.length > 0
            ? h('ul', { className: 'gos-committee-list' }, feasibility.conditions.map((condition, index) => h('li', { key: `${index}-${condition}` }, `条件：${condition}`)))
            : null),
        h('div', { className: 'gos-triage-section gos-committee-verdict' },
          h('h4', null, '五、论证结论'),
          h('div', { className: 'gos-verdict-decision' }, verdict.decision),
          h('p', { className: 'gos-triage-text' }, verdict.rationale)),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '六、选题修改建议'),
          revisions.length > 0
            ? h('ul', { className: 'gos-committee-list' }, revisions.map((item, index) => h('li', { key: `${index}-${item}` }, item)))
            : h('p', { className: 'gos-triage-text' }, '模型未返回修改建议。')),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '七、下一步行动'),
          nextActions.length > 0
            ? nextActions.map((action, index) => h('div', { key: `${index}-${action.title}`, className: 'gos-triage-action' },
              h('span', { className: 'gos-triage-action-index' }, String(index + 1)),
              h('div', null,
                h('div', { className: 'gos-triage-action-title' }, action.title),
                h('div', { className: 'gos-triage-text' }, action.detail),
                h('div', { className: 'gos-triage-meta' }, `建议时间：${action.dueHint}`))))
            : h('p', { className: 'gos-triage-text' }, '模型未返回下一步行动。')),
        warnings.length > 0
          ? h('div', { className: 'gos-triage-section gos-triage-warnings' },
            h('h4', null, '信息边界与提示'),
            warnings.map((warning, index) => h('p', { key: `${index}-${warning}`, className: 'gos-triage-text' }, `· ${warning}`)))
          : null)
    }

    function TopicCommitteeDetail({ module, data }) {
      const active = activeProject(data)
      const [form, setForm] = React.useState({
        title: '',
        statement: '',
        background: '',
        approach: '',
        contribution: '',
        constraints: '',
      })
      const [result, setResult] = React.useState(null)
      const [showSaved, setShowSaved] = React.useState(false)
      const saved = active ? entriesOf(data, active.id).filter((entry) => entry.type === 'report' && entry.module === 'topic-committee') : []
      const update = (key, value) => {
        setForm((current) => ({ ...current, [key]: value }))
        store.markDirty()
      }
      const submit = async (event) => {
        event.preventDefault()
        const generated = await store.committee(form)
        if (generated) setResult(generated)
      }
      const reset = () => {
        if (!window.confirm('清空当前选题表单与论证结果？已写入成长档案的报告不会删除。')) return
        setForm({ title: '', statement: '', background: '', approach: '', contribution: '', constraints: '' })
        setResult(null)
        store.clearDirty()
      }
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '模块 03'),
            h('h2', { className: 'gos-page-title' }, module.name),
            h('p', { className: 'gos-page-sub' }, module.summary)),
          h(StatusChip, { status: module.status, label: moduleStatusLabel(module) })),
        h('div', { className: 'gos-status-banner gos-status-banner-success' },
          h(CheckIcon, { size: 18 }),
          h('div', null,
            h('strong', null, '已接入五角色 AI 论证，可真实使用'),
            h('p', null, '只依据你填写的选题材料；每位专家必须表明立场与依据，材料没有的写“材料未说明”。论证报告会自动写入当前项目成长档案。'))),
        !active
          ? h('div', { className: 'gos-empty' },
            h(FolderIcon, { size: 28 }),
            h('h2', { className: 'gos-page-title' }, '请先选择一个研究项目'),
            h('p', { className: 'gos-page-text' }, '选题论证需要项目上下文。创建或选择一个项目后，报告会自动归档。'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('projects') }, '去创建研究项目'))
          : h('form', { className: 'gos-form', onSubmit: submit },
            h('div', { className: 'gos-form-title' }, '提交选题，邀请五位专家论证'),
            h('div', { className: 'gos-form-grid' },
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '选题名称'),
                h('input', { className: 'gos-input', value: form.title, onChange: (event) => update('title', event.target.value), placeholder: '例：生成式AI辅助写作对研究生学术写作能力的影响', maxLength: 120 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '选题陈述 / 研究问题'),
                h('textarea', { className: 'gos-textarea', rows: 4, value: form.statement, onChange: (event) => update('statement', event.target.value), placeholder: '用一段话说明研究问题、研究对象、核心变量与预期结论', maxLength: 3000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '研究背景（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.background, onChange: (event) => update('background', event.target.value), placeholder: '为什么现在做、已有讨论与缺口', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '初步思路 / 研究方法（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.approach, onChange: (event) => update('approach', event.target.value), placeholder: '研究设计、数据来源、分析方法', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '预期贡献 / 创新点（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.contribution, onChange: (event) => update('contribution', event.target.value), placeholder: '相对已有工作，增量在哪里', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '资源 / 时间约束（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.constraints, onChange: (event) => update('constraints', event.target.value), placeholder: '例：开题前只有三个月；样本仅限本校', maxLength: 1000 }))),
            h('div', { className: 'gos-form-actions' },
              h('button', {
                type: 'submit',
                className: 'gos-btn gos-btn-primary',
                disabled: !!state.busy || !form.title.trim() || !form.statement.trim(),
              }, h(PeopleIcon, { size: 15 }), state.busy ? 'AI正在组织论证…' : '开始论证'),
              result ? h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: reset }, '重新填写') : null,
              h('span', { className: 'gos-form-hint' }, '五位专家：学术价值、理论基础、研究方法、创新性、反方评委。'))),
        result ? h(CommitteeResult, { key: result.entry ? result.entry.id : 'committee-result', result, activeProjectId: active ? active.id : null }) : null,
        h('section', { className: 'gos-panel' },
          h('div', { className: 'gos-panel-head' },
            h('div', null,
              h('h2', { className: 'gos-panel-title' }, '历史论证'),
              h('p', { className: 'gos-panel-sub' }, active ? `${saved.length} 份已归档到当前项目` : '请先选择项目')),
            saved.length > 0 ? h('button', { type: 'button', className: 'gos-link-btn', onClick: () => setShowSaved((value) => !value) }, showSaved ? '收起' : '展开') : null),
          saved.length === 0
            ? h('div', { className: 'gos-empty-inline' }, '还没有选题论证记录。完成一次论证后，报告会出现在这里和成长档案中。')
            : showSaved
              ? h('div', { className: 'gos-triage-history' }, saved.map((entry) => h('details', { key: entry.id, className: 'gos-triage-history-item' },
                h('summary', null, `${entry.title} · ${formatTime(entry.createdAt)}`),
                h('pre', { className: 'gos-triage-report' }, entry.content))))
              : null),
        h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('modules') }, '返回模块中心'))
    }

    function CollisionResult({ result, activeProjectId }) {
      const analysis = result && result.analysis ? result.analysis : {}
      const support = analysis.support && typeof analysis.support === 'object' ? analysis.support : { thesis: '模型未返回支持者观点。', arguments: [], conditions: [], risks: [] }
      const challenge = analysis.challenge && typeof analysis.challenge === 'object' ? analysis.challenge : { thesis: '模型未返回质疑者观点。', objections: [], counterexamples: [], alternativeExplanations: [] }
      const synthesis = analysis.synthesis && typeof analysis.synthesis === 'object' ? analysis.synthesis : { commonGround: [], keyDifferences: [], evidenceBalance: '模型未返回证据权衡。', tentativeConclusion: '模型未返回暂定结论。', confidence: '未评估', conditions: [], nextSteps: [] }
      const supportArguments = Array.isArray(support.arguments) ? support.arguments : []
      const objections = Array.isArray(challenge.objections) ? challenge.objections : []
      const counterexamples = Array.isArray(challenge.counterexamples) ? challenge.counterexamples : []
      const alternatives = Array.isArray(challenge.alternativeExplanations) ? challenge.alternativeExplanations : []
      const commonGround = Array.isArray(synthesis.commonGround) ? synthesis.commonGround : []
      const keyDifferences = Array.isArray(synthesis.keyDifferences) ? synthesis.keyDifferences : []
      const conditions = Array.isArray(synthesis.conditions) ? synthesis.conditions : []
      const nextSteps = Array.isArray(synthesis.nextSteps) ? synthesis.nextSteps : []
      const warnings = Array.isArray(analysis.warnings) ? analysis.warnings : []
      const [added, setAdded] = React.useState(false)
      const projectMismatch = !!(result.entry && result.entry.projectId && activeProjectId && result.entry.projectId !== activeProjectId)
      return h('section', { className: 'gos-triage-result gos-collision-result' },
        h('div', { className: 'gos-triage-result-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '碰撞已完成'),
            h('h3', { className: 'gos-triage-title' }, '学术思想碰撞结果'),
            h('p', { className: 'gos-panel-sub' }, `模型：${result.provider || '默认模型'} / ${result.model || '默认模型'} · 报告已写入成长档案`)),
          h('div', { className: 'gos-triage-actions' },
            h('button', {
              type: 'button',
              className: 'gos-btn gos-btn-primary',
              disabled: !!state.busy || nextSteps.length === 0 || projectMismatch || added,
              onClick: async () => {
                const created = await store.addCollisionTasks(nextSteps, result.entry.projectId)
                if (created) setAdded(true)
              },
            }, h(PlusIcon, { size: 15 }), projectMismatch ? '请切回原项目加入任务' : added ? '已加入任务' : '把下一步行动加入任务'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('growth') }, '查看成长档案'))),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '一、讨论主题与观点'),
          h('p', { className: 'gos-triage-text' }, analysis.claimSummary || '模型未返回讨论主题概括。')),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '二、支持者观点'),
          h('p', { className: 'gos-triage-text' }, support.thesis),
          supportArguments.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '支持论点'), h('ul', { className: 'gos-committee-list' }, supportArguments.map((item, index) => h('li', { key: `${index}-${item.point}` }, `${item.point}（强度：${item.strength}）—— 依据：${item.evidence}`))))
            : null,
          Array.isArray(support.conditions) && support.conditions.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '成立条件'), h('ul', { className: 'gos-committee-list' }, support.conditions.map((item, index) => h('li', { key: `${index}-${item}` }, item))))
            : null,
          Array.isArray(support.risks) && support.risks.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '支持方也需承认的风险'), h('ul', { className: 'gos-committee-list' }, support.risks.map((item, index) => h('li', { key: `${index}-${item}` }, item))))
            : null),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '三、质疑者观点'),
          h('p', { className: 'gos-triage-text' }, challenge.thesis),
          objections.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '质疑点'), h('ul', { className: 'gos-committee-list' }, objections.map((item, index) => h('li', { key: `${index}-${item.point}` }, `${item.point}（严重度：${item.severity}）—— 依据：${item.evidence}`))))
            : null,
          counterexamples.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '反例与失败情形'), h('ul', { className: 'gos-committee-list' }, counterexamples.map((item, index) => h('li', { key: `${index}-${item}` }, item))))
            : null,
          alternatives.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '替代解释'), h('ul', { className: 'gos-committee-list' }, alternatives.map((item, index) => h('li', { key: `${index}-${item}` }, item))))
            : null),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '四、综合者分析'),
          commonGround.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '共同基础'), h('ul', { className: 'gos-committee-list' }, commonGround.map((item, index) => h('li', { key: `${index}-${item}` }, item))))
            : null,
          keyDifferences.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '关键分歧'), h('ul', { className: 'gos-committee-list' }, keyDifferences.map((item, index) => h('li', { key: `${index}-${item}` }, item))))
            : null,
          h('div', { className: 'gos-committee-label' }, '证据权衡'),
          h('p', { className: 'gos-triage-text' }, synthesis.evidenceBalance),
          h('div', { className: 'gos-triage-meta' }, h('span', { className: 'gos-chip' }, `置信度：${synthesis.confidence}`)),
          h('p', { className: 'gos-triage-text' }, `暂定结论：${synthesis.tentativeConclusion}`),
          conditions.length > 0
            ? h('div', null, h('div', { className: 'gos-committee-label' }, '结论成立条件'), h('ul', { className: 'gos-committee-list' }, conditions.map((item, index) => h('li', { key: `${index}-${item}` }, item))))
            : null),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '五、下一步行动'),
          nextSteps.length > 0
            ? nextSteps.map((action, index) => h('div', { key: `${index}-${action.title}`, className: 'gos-triage-action' },
              h('span', { className: 'gos-triage-action-index' }, String(index + 1)),
              h('div', null,
                h('div', { className: 'gos-triage-action-title' }, action.title),
                h('div', { className: 'gos-triage-text' }, action.detail),
                h('div', { className: 'gos-triage-meta' }, `建议时间：${action.dueHint}`))))
            : h('p', { className: 'gos-triage-text' }, '模型未返回下一步行动。')),
        warnings.length > 0
          ? h('div', { className: 'gos-triage-section gos-triage-warnings' },
            h('h4', null, '信息边界与提示'),
            warnings.map((warning, index) => h('p', { key: `${index}-${warning}`, className: 'gos-triage-text' }, `· ${warning}`)))
          : null)
    }

    function ThoughtCollisionDetail({ module, data }) {
      const active = activeProject(data)
      const [form, setForm] = React.useState({
        title: '',
        claim: '',
        context: '',
        evidenceFor: '',
        evidenceAgainst: '',
        goal: '',
      })
      const [result, setResult] = React.useState(null)
      const [showSaved, setShowSaved] = React.useState(false)
      const saved = active ? entriesOf(data, active.id).filter((entry) => entry.type === 'report' && entry.module === 'thought-collision') : []
      const update = (key, value) => {
        setForm((current) => ({ ...current, [key]: value }))
        store.markDirty()
      }
      const submit = async (event) => {
        event.preventDefault()
        const generated = await store.collision(form)
        if (generated) setResult(generated)
      }
      const reset = () => {
        if (!window.confirm('清空当前碰撞表单与结果？已写入成长档案的报告不会删除。')) return
        setForm({ title: '', claim: '', context: '', evidenceFor: '', evidenceAgainst: '', goal: '' })
        setResult(null)
        store.clearDirty()
      }
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '模块 04'),
            h('h2', { className: 'gos-page-title' }, module.name),
            h('p', { className: 'gos-page-sub' }, module.summary)),
          h(StatusChip, { status: module.status, label: moduleStatusLabel(module) })),
        h('div', { className: 'gos-status-banner gos-status-banner-success' },
          h(CheckIcon, { size: 18 }),
          h('div', null,
            h('strong', null, '已接入三角色 AI 碰撞，可真实使用'),
            h('p', null, '支持者构建最强论证，质疑者寻找漏洞与反例，综合者权衡证据并给出有条件的暂定结论。报告自动写入当前项目成长档案。'))),
        !active
          ? h('div', { className: 'gos-empty' },
            h(FolderIcon, { size: 28 }),
            h('h2', { className: 'gos-page-title' }, '请先选择一个研究项目'),
            h('p', { className: 'gos-page-text' }, '思想碰撞需要项目上下文。创建或选择一个项目后，报告会自动归档。'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('projects') }, '去创建研究项目'))
          : h('form', { className: 'gos-form', onSubmit: submit },
            h('div', { className: 'gos-form-title' }, '提出一个值得碰撞的学术观点'),
            h('div', { className: 'gos-form-grid' },
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '讨论主题'),
                h('input', { className: 'gos-input', value: form.title, onChange: (event) => update('title', event.target.value), placeholder: '例：生成式AI辅助写作是否削弱研究生的原创性', maxLength: 120 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '观点陈述 / 待讨论主张'),
                h('textarea', { className: 'gos-textarea', rows: 4, value: form.claim, onChange: (event) => update('claim', event.target.value), placeholder: '用一段话说明你要支持或质疑的主张，以及它的边界', maxLength: 3000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '背景材料（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.context, onChange: (event) => update('context', event.target.value), placeholder: '已有讨论、现实背景或课程情境', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '支持该观点的证据/理由（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.evidenceFor, onChange: (event) => update('evidenceFor', event.target.value), placeholder: '你目前掌握的支持证据、案例或推理', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '反对该观点的证据/质疑（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.evidenceAgainst, onChange: (event) => update('evidenceAgainst', event.target.value), placeholder: '你担心的反例、漏洞或替代解释', maxLength: 2000 })),
              h('label', { className: 'gos-field gos-field-wide' },
                h('span', { className: 'gos-field-label' }, '希望形成的结论/决策（可选）'),
                h('textarea', { className: 'gos-textarea', rows: 2, value: form.goal, onChange: (event) => update('goal', event.target.value), placeholder: '例：判断这个观点能否作为论文的理论假设', maxLength: 1000 }))),
            h('div', { className: 'gos-form-actions' },
              h('button', {
                type: 'submit',
                className: 'gos-btn gos-btn-primary',
                disabled: !!state.busy || !form.title.trim() || !form.claim.trim(),
              }, h(CompassIcon, { size: 15 }), state.busy ? 'AI正在组织碰撞…' : '开始碰撞'),
              result ? h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: reset }, '重新填写') : null,
              h('span', { className: 'gos-form-hint' }, '三个角色：支持者、质疑者、综合者。'))),
        result ? h(CollisionResult, { key: result.entry ? result.entry.id : 'collision-result', result, activeProjectId: active ? active.id : null }) : null,
        h('section', { className: 'gos-panel' },
          h('div', { className: 'gos-panel-head' },
            h('div', null,
              h('h2', { className: 'gos-panel-title' }, '历史碰撞'),
              h('p', { className: 'gos-panel-sub' }, active ? `${saved.length} 份已归档到当前项目` : '请先选择项目')),
            saved.length > 0 ? h('button', { type: 'button', className: 'gos-link-btn', onClick: () => setShowSaved((value) => !value) }, showSaved ? '收起' : '展开') : null),
          saved.length === 0
            ? h('div', { className: 'gos-empty-inline' }, '还没有思想碰撞记录。完成一次碰撞后，报告会出现在这里和成长档案中。')
            : showSaved
              ? h('div', { className: 'gos-triage-history' }, saved.map((entry) => h('details', { key: entry.id, className: 'gos-triage-history-item' },
                h('summary', null, `${entry.title} · ${formatTime(entry.createdAt)}`),
                h('pre', { className: 'gos-triage-report' }, entry.content))))
              : null),
        h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('modules') }, '返回模块中心'))
    }

    function DocumentResult({ result, activeProjectId }) {
      const analysis = result && result.analysis ? result.analysis : {}
      const roleAnalyses = Array.isArray(analysis.roleAnalyses) ? analysis.roleAnalyses : []
      const crossCutting = Array.isArray(analysis.crossCutting) ? analysis.crossCutting : []
      const nextActions = Array.isArray(analysis.nextActions) ? analysis.nextActions : []
      const warnings = Array.isArray(analysis.warnings) ? analysis.warnings : []
      const [added, setAdded] = React.useState(false)
      const moduleLabel = result.moduleLabel || (DOC_MODULE_MAP[result.module] ? DOC_MODULE_MAP[result.module].label : result.module)
      const projectMismatch = !!(result.entry && result.entry.projectId && activeProjectId && result.entry.projectId !== activeProjectId)
      return h('section', { className: 'gos-triage-result gos-doc-result' },
        h('div', { className: 'gos-triage-result-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '文档分析已完成'),
            h('h3', { className: 'gos-triage-title' }, '按模块角色的文档分析'),
            h('p', { className: 'gos-panel-sub' }, `${moduleLabel} · 模型：${result.provider || '默认模型'} / ${result.model || '默认模型'} · 报告已写入成长档案`)),
          h('div', { className: 'gos-triage-actions' },
            h('button', {
              type: 'button',
              className: 'gos-btn gos-btn-primary',
              disabled: !!state.busy || nextActions.length === 0 || projectMismatch || added,
              onClick: async () => {
                const created = await store.addDocumentTasks(nextActions, result.entry.projectId, result.module)
                if (created) setAdded(true)
              },
            }, h(PlusIcon, { size: 15 }), projectMismatch ? '请切回原项目加入任务' : added ? '已加入任务' : '把下一步行动加入任务'),
            h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('growth') }, '查看成长档案'))),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '一、文档概述'),
          h('p', { className: 'gos-triage-text' }, analysis.documentSummary || '模型未返回文档概述。')),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '二、按角色分析'),
          h('div', { className: 'gos-committee-grid' }, roleAnalyses.map((item) => h('article', { key: item.role, className: 'gos-committee-card' },
            h('div', { className: 'gos-committee-head' },
              h('strong', null, item.role),
              item.focus ? h('span', { className: 'gos-chip' }, item.focus) : null),
            Array.isArray(item.observations) && item.observations.length > 0
              ? h('div', null, h('div', { className: 'gos-committee-label' }, '观察'), h('ul', { className: 'gos-committee-list' }, item.observations.map((point, index) => h('li', { key: `${index}-${point}` }, point))))
              : null,
            Array.isArray(item.questions) && item.questions.length > 0
              ? h('div', null, h('div', { className: 'gos-committee-label' }, '追问'), h('ul', { className: 'gos-committee-list' }, item.questions.map((question, index) => h('li', { key: `${index}-${question}` }, question))))
              : null,
            Array.isArray(item.risks) && item.risks.length > 0
              ? h('div', null, h('div', { className: 'gos-committee-label' }, '风险/证据缺口'), h('ul', { className: 'gos-committee-list' }, item.risks.map((risk, index) => h('li', { key: `${index}-${risk}` }, risk))))
              : null,
            Array.isArray(item.recommendations) && item.recommendations.length > 0
              ? h('div', null, h('div', { className: 'gos-committee-label' }, '建议'), h('ul', { className: 'gos-committee-list' }, item.recommendations.map((recommendation, index) => h('li', { key: `${index}-${recommendation}` }, recommendation))))
              : null)))),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '三、跨角色问题'),
          crossCutting.length > 0
            ? h('ul', { className: 'gos-committee-list' }, crossCutting.map((item, index) => h('li', { key: `${index}-${item}` }, item)))
            : h('p', { className: 'gos-triage-text' }, '模型未返回跨角色问题。')),
        h('div', { className: 'gos-triage-section' },
          h('h4', null, '四、下一步行动'),
          nextActions.length > 0
            ? nextActions.map((action, index) => h('div', { key: `${index}-${action.title}`, className: 'gos-triage-action' },
              h('span', { className: 'gos-triage-action-index' }, String(index + 1)),
              h('div', null,
                h('div', { className: 'gos-triage-action-title' }, action.title),
                h('div', { className: 'gos-triage-text' }, action.detail),
                h('div', { className: 'gos-triage-meta' }, `建议时间：${action.dueHint}`))))
            : h('p', { className: 'gos-triage-text' }, '模型未返回下一步行动。')),
        warnings.length > 0
          ? h('div', { className: 'gos-triage-section gos-triage-warnings' },
            h('h4', null, '文档边界与提示'),
            warnings.map((warning, index) => h('p', { key: `${index}-${warning}`, className: 'gos-triage-text' }, `· ${warning}`)))
          : null)
    }

    function DocumentAnalysisView({ data, documents, currentDocument }) {
      const [moduleId, setModuleId] = React.useState('topic-committee')
      const [roles, setRoles] = React.useState(DOC_MODULE_MAP['topic-committee'].roles)
      const [result, setResult] = React.useState(null)
      const active = activeProject(data)
      const moduleConfig = DOC_MODULE_MAP[moduleId] || DOC_MODULE_MAP['topic-committee']
      const busy = !!state.busy
      React.useEffect(() => {
        store.loadDocuments()
      }, [])
      React.useEffect(() => {
        setResult(null)
      }, [currentDocument && currentDocument.id])
      const chooseModule = (nextModule) => {
        setModuleId(nextModule)
        setRoles(DOC_MODULE_MAP[nextModule].roles)
        setResult(null)
      }
      const toggleRole = (role) => {
        setRoles((current) => current.includes(role) ? current.filter((item) => item !== role) : [...current, role])
        setResult(null)
      }
      const onFile = async (event) => {
        const file = event.target.files && event.target.files[0]
        event.target.value = ''
        if (!file) return
        setResult(null)
        await store.uploadDocument(file)
      }
      const analyze = async () => {
        if (!currentDocument) {
          toast('请先上传文档')
          return
        }
        if (!active) {
          toast('请先选择研究项目')
          return
        }
        if (roles.length === 0) {
          toast('请至少选择一个角色')
          return
        }
        const generated = await store.analyzeDocument({
          documentId: currentDocument.id,
          module: moduleId,
          roles,
        })
        if (generated) setResult(generated)
      }
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '文档分析'),
            h('h2', { className: 'gos-page-title' }, '上传文档，按模块角色分析'),
            h('p', { className: 'gos-page-sub' }, '支持 .docx / .txt / .md / .csv / .json；提取正文后按所选模块的角色分析，并归档到当前项目。')),
          h('span', { className: 'gos-count-pill' }, active ? `当前项目：${active.title}` : '未选择项目')),
        h('section', { className: 'gos-panel' },
          h('div', { className: 'gos-panel-head' },
            h('div', null,
              h('h2', { className: 'gos-panel-title' }, '① 上传文档'),
              h('p', { className: 'gos-panel-sub' }, '最大 8 MB；不支持 PDF 与旧版 .doc。文档只用于本次分析，原文保存在工作区 uploads 目录。'))),
          h('label', { className: 'gos-doc-upload' },
            h('input', {
              type: 'file',
              accept: '.docx,.txt,.md,.markdown,.csv,.json',
              disabled: busy,
              onChange: onFile,
            }),
            h('div', { className: 'gos-doc-upload-main' },
              h('strong', null, currentDocument ? '重新上传文档' : '选择文档'),
              h('span', null, currentDocument ? '当前：' + currentDocument.filename : '点击选择 .docx / .txt / .md 文件'))),
          currentDocument
            ? h('div', { className: 'gos-doc-current' },
              h('div', { className: 'gos-doc-current-head' },
                h('strong', null, currentDocument.filename),
                h('span', { className: 'gos-chip' }, `${currentDocument.textLength} 字符`)),
              h('p', { className: 'gos-doc-preview' }, currentDocument.preview || '（无预览）'))
            : null),
        h('section', { className: 'gos-panel' },
          h('div', { className: 'gos-panel-head' },
            h('div', null,
              h('h2', { className: 'gos-panel-title' }, '② 选择模块与角色'),
              h('p', { className: 'gos-panel-sub' }, '不同模块使用不同的角色视角；可多选角色。'))),
          h('div', { className: 'gos-doc-module-grid' }, DOC_MODULES.map((item) => h('button', {
            key: item.id,
            type: 'button',
            className: `gos-doc-module${moduleId === item.id ? ' is-active' : ''}`,
            onClick: () => chooseModule(item.id),
          }, item.label))),
          h('div', { className: 'gos-doc-roles' }, moduleConfig.roles.map((role) => h('button', {
            key: role,
            type: 'button',
            className: `gos-chip gos-doc-role${roles.includes(role) ? ' is-active' : ''}`,
            onClick: () => toggleRole(role),
          }, roles.includes(role) ? '✓ ' : '', role))),
          h('div', { className: 'gos-form-actions' },
            h('button', {
              type: 'submit',
              className: 'gos-btn gos-btn-primary',
              disabled: busy || !currentDocument || !active || roles.length === 0,
              onClick: analyze,
            }, h(SparkIcon, { size: 15 }), busy ? 'AI正在分析…' : '开始文档分析'),
            h('span', { className: 'gos-form-hint' }, !active ? '请先选择研究项目。' : `将按 ${moduleConfig.label} 的 ${roles.length} 个角色分析。`))),
        result ? h(DocumentResult, { key: result.entry ? result.entry.id : 'doc-result', result, activeProjectId: active ? active.id : null }) : null,
        h('section', { className: 'gos-panel' },
          h('div', { className: 'gos-panel-head' },
            h('div', null,
              h('h2', { className: 'gos-panel-title' }, '最近上传的文档'),
              h('p', { className: 'gos-panel-sub' }, '点击可切换到该文档，再次分析。')),
            h('button', { type: 'button', className: 'gos-link-btn', onClick: () => store.loadDocuments() }, h(RefreshIcon, { size: 13 }), '刷新')),
          documents.length === 0
            ? h('div', { className: 'gos-empty-inline' }, '还没有上传记录。')
            : h('div', { className: 'gos-doc-history' }, documents.slice(0, 8).map((item) => h('button', {
              key: item.id,
              type: 'button',
              className: `gos-doc-history-item${currentDocument && currentDocument.id === item.id ? ' is-active' : ''}`,
              onClick: () => store.selectDocument(item),
            },
            h('span', { className: 'gos-doc-history-name' }, item.filename),
            h('span', { className: 'gos-doc-history-meta' }, `${item.textLength} 字符 · ${formatTime(item.createdAt)}`))))),
        h(DataFooter, { dataFile: state.dataFile, workspace: state.workspace }))
    }

    function RoleFramework({ module, roles }) {
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, module.id === 'topic-committee' ? '模块 03' : '模块 04'),
            h('h2', { className: 'gos-page-title' }, module.name),
            h('p', { className: 'gos-page-sub' }, module.summary)),
          h(StatusChip, { status: module.status, label: moduleStatusLabel(module) })),
        h('div', { className: 'gos-status-banner gos-status-banner-warn' },
          h(SparkIcon, { size: 18 }),
          h('div', null,
            h('strong', null, '该模块当前为开发中'),
            h('p', null, '角色框架已经建立；生成、质询、讨论与综合交互将在后续版本提供。本页不会伪造分析结果。'))),
        h('div', { className: 'gos-role-grid' }, roles.map((role) => h('article', { key: role, className: 'gos-role-card' },
          h('div', { className: 'gos-role-mark' }, h(PeopleIcon, { size: 18 })),
          h('h3', null, role),
          h('p', null, ROLE_DETAILS[role] || '该角色的关注点将在后续版本中明确。')))),
        h('div', { className: 'gos-framework-note' },
          h('strong', null, '当前可用替代'),
          h('p', null, '在模块正式开放前，可以先用「AI组会模拟室」的四类角色对研究材料进行多视角质询，并把复盘报告归档到当前项目。'),
          h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('module:meeting') }, '打开 AI组会模拟室')),
        h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('modules') }, '返回模块中心'))
    }

    function ModuleDetailView({ moduleId, modules, meeting, data }) {
      const module = modules.find((item) => item.id === moduleId)
      if (!module) {
        return h('div', { className: 'gos-view' }, h('div', { className: 'gos-empty' }, h(CompassIcon, { size: 28 }), h('p', null, '没有找到这个模块。'), h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.setNav('modules') }, '返回模块中心')))
      }
      if (module.id === 'triage') return h(TriageDetail, { key: `triage-${data.activeProjectId || 'none'}`, module, data })
      if (module.id === 'topic-committee') {
        if (!module.ready) return h(RoleFramework, { module, roles: module.roles || [] })
        return h(TopicCommitteeDetail, { key: `committee-${data.activeProjectId || 'none'}`, module, data })
      }
      if (module.id === 'thought-collision') {
        if (!module.ready) return h(RoleFramework, { module, roles: module.roles || [] })
        return h(ThoughtCollisionDetail, { key: `collision-${data.activeProjectId || 'none'}`, module, data })
      }
      const active = activeProject(data)
      return h('div', { className: 'gos-view' },
        h('div', { className: 'gos-page-head' },
          h('div', null,
            h('div', { className: 'gos-kicker' }, '模块 01'),
            h('h2', { className: 'gos-page-title' }, module.name),
            h('p', { className: 'gos-page-sub' }, module.summary)),
          h(StatusChip, { status: module.status, label: moduleStatusLabel(module) })),
        h('div', { className: 'gos-status-banner gos-status-banner-success' },
          h(CheckIcon, { size: 18 }),
          h('div', null,
            h('strong', null, '该模块已完成并可真实调用'),
            h('p', null, '由独立插件 @grad-os/gradmeeting 提供：问题生成、四种角色、连续追问、八段式报告与历史记录。'))),
        h('div', { className: 'gos-meeting-hero-actions' },
          h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.openMeeting() }, h(SparkIcon, { size: 15 }), '打开 AI组会模拟室'),
          h('span', { className: 'gos-footnote' }, meeting.status === 'connected' ? `组会服务已连接 · ${meeting.provider || ''} / ${meeting.model || ''}` : '组会服务未连接')),
        h(MeetingPanel, { meeting, data }),
        h('button', { type: 'button', className: 'gos-btn gos-btn-ghost', onClick: () => store.setNav('modules') }, '返回模块中心'))
    }

    // ---------------------------------------------------------------------
    // Shell
    // ---------------------------------------------------------------------
    function Launcher(props) {
      const wide = !!(props && props.wide)
      return h('button', {
        type: 'button',
        className: 'gos-launcher',
        title: '打开 Graduate OS',
        'aria-label': '打开 Graduate OS 主工作台',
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
      h('span', {
        style: {
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#13a89e', flex: '0 0 auto',
        },
      }, h(LogoIcon, { size: 18 })),
      wide ? h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, 'Graduate OS') : null)
    }

    function LoadingView() {
      return h('div', { className: 'gos-view gos-loading' },
        h('div', { className: 'gos-loading-mark' }, h(LogoIcon, { size: 32 })),
        h('div', { className: 'gos-loading-title' }, '正在载入你的研究中枢'),
        h('div', { className: 'gos-loading-sub' }, '读取研究项目、任务与成长档案…'))
    }

    class ErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) {
        return { error }
      }
      componentDidCatch(error, info) {
        console.error('[graduate-os] view crashed', error, info)
      }
      render() {
        if (this.state.error) {
          const message = this.state.error && this.state.error.message
            ? this.state.error.message
            : String(this.state.error)
          return h('div', { className: 'gos-view' },
            h('div', { className: 'gos-empty' },
              h(AlertIcon, { size: 28 }),
              h('h2', { className: 'gos-page-title' }, '界面遇到错误'),
              h('p', { className: 'gos-page-text' }, `视图渲染失败：${message}。研究数据仍保存在本地文件中。`),
              h('button', {
                type: 'button',
                className: 'gos-btn gos-btn-primary',
                onClick: () => {
                  this.setState({ error: null })
                  store.loadAll()
                },
              }, h(RefreshIcon, { size: 14 }), '重新加载')))
        }
        return this.props.children
      }
    }

    function Overlay() {
      const s = useStore()
      const dialogRef = React.useRef(null)
      React.useEffect(() => {
        if (!s.open) return undefined
        const previous = document.activeElement
        const timer = window.setTimeout(() => {
          const root = dialogRef.current
          if (!root) return
          const first = root.querySelector('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
          if (first) first.focus()
          else root.focus()
        }, 0)
        return () => {
          window.clearTimeout(timer)
          if (previous && typeof previous.focus === 'function') previous.focus()
        }
      }, [s.open])
      React.useEffect(() => {
        if (!s.open) return undefined
        const focusables = () => {
          const root = dialogRef.current
          if (!root) return []
          return Array.from(root.querySelectorAll('button:not([disabled]), [href], textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        }
        const onKey = (event) => {
          if (event.defaultPrevented) return
          if (event.key === 'Escape') {
            event.stopPropagation()
            store.close()
            return
          }
          if (event.key !== 'Tab') return
          const nodes = focusables()
          if (nodes.length === 0) return
          const first = nodes[0]
          const last = nodes[nodes.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        const onFocusIn = (event) => {
          const root = dialogRef.current
          if (!root || root.contains(event.target)) return
          const nodes = focusables()
          if (nodes.length > 0) nodes[0].focus()
        }
        window.addEventListener('keydown', onKey)
        window.addEventListener('focusin', onFocusIn)
        return () => {
          window.removeEventListener('keydown', onKey)
          window.removeEventListener('focusin', onFocusIn)
        }
      }, [s.open])
      if (!s.open) return null
      const data = s.data
      const modules = s.modules || []
      let view = null
      if (!data && s.loading) {
        view = h(LoadingView)
      } else if (!data && s.error) {
        view = h('div', { className: 'gos-view' },
          h('div', { className: 'gos-empty' },
            h(AlertIcon, { size: 28 }),
            h('h2', { className: 'gos-page-title' }, '无法载入研究中枢'),
            h('p', { className: 'gos-page-text' }, s.error),
            h('button', { type: 'button', className: 'gos-btn gos-btn-primary', onClick: () => store.loadAll() }, h(RefreshIcon, { size: 14 }), '重试')))
      } else if (data) {
        if (s.nav === 'home') view = h(HomeView, { data, modules, meeting: s.meeting })
        else if (s.nav === 'projects') view = h(ProjectsView, { key: `projects-${data.activeProjectId || 'none'}`, data })
        else if (s.nav === 'tasks') view = h(TasksView, { key: `tasks-${data.activeProjectId || 'none'}`, data })
        else if (s.nav === 'growth') view = h(GrowthView, { key: `growth-${data.activeProjectId || 'none'}`, data })
        else if (s.nav === 'documents') view = h(DocumentAnalysisView, { key: `documents-${data.activeProjectId || 'none'}`, data, documents: s.documents, currentDocument: s.document })
        else if (s.nav === 'modules') view = h(ModulesView, { modules, meeting: s.meeting, data })
        else if (s.nav.startsWith('module:')) view = h(ModuleDetailView, { moduleId: s.nav.slice('module:'.length), modules, meeting: s.meeting, data })
        else view = h(HomeView, { data, modules, meeting: s.meeting })
      }
      return h('div', {
        className: 'gos-backdrop',
        onClick: (event) => {
          if (event.target === event.currentTarget) store.close()
        },
      },
        h('style', null, CSS()),
        h('div', {
          className: 'gos-shell',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '研究生第二大脑 Graduate OS',
          tabIndex: -1,
          ref: dialogRef,
        },
        h(Hero, { data, modules }),
        h(NavTabs, { nav: s.nav, data }),
        h('main', { className: 'gos-content', role: 'tabpanel', 'aria-label': 'Graduate OS 内容' },
          h(BusyBar, { busy: s.busy }),
          s.warning ? h(WarningBanner, { message: s.warning, onClose: () => setState({ warning: '' }) }) : null,
          s.error && data ? h(ErrorBanner, { message: s.error, onRetry: () => store.loadAll(), onClose: () => setState({ error: '' }) }) : null,
          h(ErrorBoundary, null, view)),
        s.toast ? h('div', { className: 'gos-toast', role: 'status', 'aria-live': 'polite' }, s.toast) : null))
    }

    // ---------------------------------------------------------------------
    // Styles
    // ---------------------------------------------------------------------
    function CSS() {
      return `
.gos-backdrop{position:fixed;inset:0;z-index:82;display:flex;align-items:center;justify-content:center;padding:20px;background:color-mix(in srgb,var(--dsw-alias-state-idle-primary) 48%,transparent);pointer-events:auto}
.gos-shell{position:relative;--gos-navy:#0b2545;--gos-navy-2:#123a5a;--gos-teal:#0f766e;--gos-teal-bright:#13a89e;--gos-warm:#f7f3ea;width:min(1280px,96vw);height:min(920px,94vh);display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:20px;overflow:hidden;box-shadow:0 30px 100px color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent);color:var(--dsw-alias-label-primary);font-size:14px}
.gos-shell:focus{outline:none}
.gos-hero{position:relative;flex:0 0 auto;overflow:hidden;background:linear-gradient(135deg,#081d33 0%,var(--gos-navy) 45%,#0f4c5c 100%);color:var(--gos-warm);padding:22px 26px 18px}
.gos-hero-glow{position:absolute;right:-120px;top:-140px;width:420px;height:420px;border-radius:50%;background:radial-gradient(circle,rgba(94,234,212,.28),rgba(94,234,212,0) 68%);pointer-events:none}
.gos-hero-content{position:relative;display:flex;align-items:flex-start;justify-content:space-between;gap:20px}
.gos-brand{display:flex;align-items:center;gap:14px;min-width:0}
.gos-brand-mark{width:52px;height:52px;border-radius:15px;display:flex;align-items:center;justify-content:center;background:rgba(247,243,234,.10);border:1px solid rgba(94,234,212,.35);color:#5eead4;flex:0 0 auto}
.gos-brand-text{min-width:0}
.gos-eyebrow{font-size:10px;letter-spacing:.22em;color:#5eead4;font-weight:700}
.gos-hero-title{margin:5px 0 4px;font-size:26px;line-height:1.15;letter-spacing:.04em;font-weight:700;color:var(--gos-warm)}
.gos-hero-subtitle{margin:0;font-size:12px;letter-spacing:.14em;color:rgba(247,243,234,.72)}
.gos-hero-right{display:flex;align-items:flex-start;gap:14px;flex:0 0 auto}
.gos-welcome{font-size:13px;color:rgba(247,243,234,.9);font-weight:600;text-align:right;line-height:1.6}
.gos-date{font-size:11px;color:rgba(247,243,234,.62);text-align:right;line-height:1.6}
.gos-close{border:1px solid rgba(247,243,234,.28);background:rgba(247,243,234,.08);color:var(--gos-warm);width:34px;height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center;cursor:pointer}
.gos-close:hover{background:rgba(247,243,234,.18)}
.gos-hero-bottom{position:relative;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:20px;padding-top:16px;border-top:1px solid rgba(247,243,234,.14)}
.gos-project-picker{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.gos-project-picker-label{font-size:11px;color:rgba(247,243,234,.62);white-space:nowrap}
.gos-hero-select{max-width:420px;min-width:200px;background:rgba(247,243,234,.10);color:var(--gos-warm);border-color:rgba(247,243,234,.26);font-size:12px}
.gos-hero-select option{color:#0b2545;background:#f7f3ea}
.gos-hero-actions{display:flex;gap:8px;flex:0 0 auto}
.gos-btn-warm{background:var(--gos-warm);color:var(--gos-navy);border-color:transparent}
.gos-btn-warm:hover:not(:disabled){filter:brightness(.96)}
.gos-btn-ghost-light{background:transparent;color:var(--gos-warm);border-color:rgba(247,243,234,.32)}
.gos-btn-ghost-light:hover:not(:disabled){background:rgba(247,243,234,.12)}
.gos-hero-strip{position:relative;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;font-size:10.5px;color:rgba(247,243,234,.55);letter-spacing:.05em}
.gos-hero-dot{width:3px;height:3px;border-radius:50%;background:#5eead4;opacity:.7}
.gos-nav{display:flex;align-items:center;gap:4px;padding:9px 22px 0;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);flex:0 0 auto;overflow-x:auto}
.gos-nav-tab{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;padding:9px 12px 11px;border-bottom:2px solid transparent;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.gos-nav-tab:hover{color:var(--dsw-alias-label-primary)}
.gos-nav-tab.is-active{color:var(--dsw-alias-label-primary);border-bottom-color:var(--gos-teal-bright);font-weight:650}
.gos-nav-badge{font-size:10px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center}
.gos-content{flex:1;overflow-y:auto;padding:22px 26px 30px;background:var(--dsw-alias-bg-base)}
.gos-view{max-width:1180px;margin:0 auto}
.gos-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}
.gos-stat{position:relative;border:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-label-primary) 2%,var(--dsw-alias-bg-layer-1));border-radius:12px;padding:13px 14px}
.gos-stat-icon{position:absolute;right:12px;top:12px;color:var(--gos-teal-bright);opacity:.8}
.gos-stat-value{font-size:26px;font-weight:700;line-height:1.1;letter-spacing:.02em}
.gos-stat-label{font-size:11.5px;font-weight:600;margin-top:4px}
.gos-stat-hint{font-size:10.5px;color:var(--dsw-alias-label-secondary);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gos-panel{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:14px;padding:16px 18px;margin-bottom:14px}
.gos-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap}
.gos-panel-title{margin:0;font-size:16px;font-weight:650;line-height:1.35}
.gos-panel-sub{margin:4px 0 0;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.gos-panel-desc{margin:8px 0 0;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.gos-kicker{font-size:10.5px;letter-spacing:.16em;color:var(--dsw-alias-brand-primary);font-weight:700;margin-bottom:4px}
.gos-onboarding{display:flex;align-items:flex-start;gap:16px;border-color:color-mix(in srgb,var(--gos-teal-bright) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--gos-teal-bright) 5%,var(--dsw-alias-bg-layer-1))}
.gos-onboarding-mark{width:48px;height:48px;border-radius:13px;background:color-mix(in srgb,var(--gos-teal-bright) 12%,transparent);color:var(--gos-teal);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.gos-active-project{background:linear-gradient(135deg,color-mix(in srgb,var(--gos-teal-bright) 5%,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-layer-1))}
.gos-project-meta{margin:5px 0 0;font-size:11px;color:var(--dsw-alias-label-secondary)}
.gos-project-stats{display:flex;gap:22px;flex-wrap:wrap;margin-top:12px}
.gos-mini-stat{display:flex;flex-direction:column;gap:1px}
.gos-mini-stat strong{font-size:19px;line-height:1.2}
.gos-mini-stat span{font-size:10px;color:var(--dsw-alias-label-secondary)}
.gos-quick-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.gos-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-weight:600;border-radius:8px;padding:7px 11px;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,opacity .15s ease}
.gos-btn:disabled{opacity:.45;cursor:not-allowed}
.gos-btn-primary{background:var(--gos-teal);color:var(--gos-warm)}
.gos-btn-primary:hover:not(:disabled){filter:brightness(1.1)}
.gos-btn-ghost{border-color:var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.gos-btn-ghost:hover:not(:disabled){border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.gos-btn-danger{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1));color:var(--dsw-alias-state-error-primary);background:transparent}
.gos-btn-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent)}
.gos-link-btn{border:0;background:transparent;color:var(--dsw-alias-brand-primary);font:inherit;font-size:11px;font-weight:650;cursor:pointer;display:inline-flex;align-items:center;gap:4px;padding:2px 0}
.gos-link-btn:hover{text-decoration:underline}
.gos-section{margin:18px 0 14px}
.gos-section-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:12px}
.gos-section-title{margin:0;font-size:17px;font-weight:650}
.gos-section-sub{margin:4px 0 0;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.gos-module-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.gos-module-grid-wide{grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:14px}
.gos-module-card{position:relative;display:flex;flex-direction:column;gap:8px;border:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-label-primary) 2%,var(--dsw-alias-bg-layer-1));border-radius:13px;padding:14px;min-height:210px}
.gos-module-card::before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:0 3px 3px 0;background:var(--dsw-alias-state-idle-primary)}
.gos-module-success::before{background:var(--dsw-alias-state-success-primary)}
.gos-module-warn::before{background:var(--dsw-alias-state-warn-primary)}
.gos-module-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.gos-module-mark{width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-secondary)}
.gos-module-success .gos-module-mark{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,var(--dsw-alias-bg-base))}
.gos-module-warn .gos-module-mark{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,var(--dsw-alias-bg-base))}
.gos-module-title{margin:2px 0 0;font-size:14px;font-weight:650;line-height:1.4}
.gos-module-summary{margin:0;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary);flex:1}
.gos-chip-row{display:flex;flex-wrap:wrap;gap:4px}
.gos-chip{font-size:10.5px;line-height:1.5;padding:1px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);white-space:nowrap}
.gos-module-action{margin-top:auto;border:0;background:transparent;color:var(--dsw-alias-brand-primary);font:inherit;font-size:11px;font-weight:650;cursor:pointer;display:inline-flex;align-items:center;gap:4px;padding:4px 0;text-align:left}
.gos-module-action:hover{text-decoration:underline}
.gos-status{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:650;padding:2px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);white-space:nowrap}
.gos-status-dot{width:5px;height:5px;border-radius:50%;background:currentColor;flex:0 0 auto}
.gos-status-success{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 7%,transparent)}
.gos-status-warn{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 7%,transparent)}
.gos-status-idle{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}
.gos-two-col{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:14px;align-items:start}
.gos-stack{display:flex;flex-direction:column;gap:0}
.gos-activity-list{display:flex;flex-direction:column;gap:2px;margin-top:8px}
.gos-activity-row{display:flex;align-items:center;gap:10px;width:100%;border:0;background:transparent;color:inherit;font:inherit;text-align:left;padding:8px 6px;border-radius:8px;cursor:pointer}
.gos-activity-row:hover{background:var(--dsw-alias-bg-layer-2)}
.gos-activity-dot{width:6px;height:6px;border-radius:50%;background:var(--gos-teal-bright);flex:0 0 auto}
.gos-activity-main{min-width:0;flex:1;display:flex;flex-direction:column;gap:1px}
.gos-activity-title{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gos-activity-meta{font-size:10.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gos-activity-time{font-size:10.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.gos-task-list{display:flex;flex-direction:column;gap:2px;margin-top:6px}
.gos-task-row{display:flex;align-items:center;gap:8px;padding:7px 4px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.gos-task-row:last-child{border-bottom:0}
.gos-check{width:18px;height:18px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-bg-base);display:flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto;padding:0}
.gos-check.is-done{background:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-bg-layer-1)}
.gos-task-main{min-width:0;flex:1}
.gos-task-title{font-size:12px;font-weight:600;line-height:1.4}
.gos-task-title.is-done{text-decoration:line-through;color:var(--dsw-alias-label-secondary)}
.gos-task-detail{font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);margin-top:2px}
.gos-task-meta{font-size:10.5px;color:var(--dsw-alias-label-secondary);margin-top:2px}
.gos-task-status{font:inherit;font-size:10.5px;padding:1px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);white-space:nowrap;cursor:pointer}
.gos-task-doing{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-border-l1))}
.gos-task-done{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1))}
.gos-growth-entry{background:linear-gradient(135deg,color-mix(in srgb,var(--gos-navy) 6%,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-layer-1))}
.gos-growth-counts{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:14px}
.gos-growth-count{display:flex;flex-direction:column;gap:1px;padding:8px;border-radius:8px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1)}
.gos-growth-count strong{font-size:17px;line-height:1.1}
.gos-growth-count span{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.gos-data-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:16px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1)}
.gos-data-label{font-size:10px;letter-spacing:.1em;color:var(--dsw-alias-label-secondary);text-transform:uppercase}
.gos-data-path{font-size:10.5px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;max-width:520px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gos-data-actions{display:flex;gap:6px}
.gos-page-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px}
.gos-page-title{margin:0;font-size:21px;font-weight:700;letter-spacing:.02em}
.gos-page-sub{margin:5px 0 0;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.gos-page-text{margin:8px 0;font-size:12px;line-height:1.7;color:var(--dsw-alias-label-secondary)}
.gos-count-pill{font-size:10.5px;padding:4px 9px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.gos-form{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:13px;padding:15px 16px;margin-bottom:14px}
.gos-form-title{font-size:13px;font-weight:650;margin-bottom:10px}
.gos-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.gos-field{display:flex;flex-direction:column;gap:5px}
.gos-field-wide{grid-column:1 / -1}
.gos-field-label{font-size:11px;font-weight:600}
.gos-input,.gos-select,.gos-textarea{width:100%;box-sizing:border-box;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;font:inherit;font-size:12.5px;line-height:1.55}
.gos-textarea{resize:vertical;min-height:44px}
.gos-input:focus,.gos-select:focus,.gos-textarea:focus{outline:none;border-color:var(--gos-teal-bright);box-shadow:0 0 0 2px color-mix(in srgb,var(--gos-teal-bright) 18%,transparent)}
.gos-input::placeholder,.gos-textarea::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8}
.gos-form-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px}
.gos-form-hint{font-size:10px;color:var(--dsw-alias-label-secondary)}
.gos-project-list{display:flex;flex-direction:column;gap:9px}
.gos-project-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;padding:13px 15px}
.gos-project-card.is-active{border-color:color-mix(in srgb,var(--gos-teal-bright) 55%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--gos-teal-bright) 4%,var(--dsw-alias-bg-layer-1))}
.gos-project-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.gos-project-card-title{font-size:14px;font-weight:650;line-height:1.4}
.gos-current-badge{font-size:9.5px;padding:2px 7px;border-radius:999px;background:var(--gos-teal);color:var(--gos-warm);white-space:nowrap}
.gos-project-desc{margin:6px 0 0;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.gos-project-card-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:10px;padding-top:9px;border-top:1px solid var(--dsw-alias-border-l1)}
.gos-project-card-stats{display:flex;gap:14px;flex-wrap:wrap;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.gos-project-card-actions{display:flex;gap:6px}
.gos-filter-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:12px 0}
.gos-segmented{display:flex;gap:4px;flex-wrap:wrap}
.gos-segment{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;border-radius:7px;padding:5px 9px;cursor:pointer}
.gos-segment:hover{border-color:var(--dsw-alias-border-l2)}
.gos-segment.is-active{border-color:var(--gos-teal-bright);color:var(--gos-teal);background:color-mix(in srgb,var(--gos-teal-bright) 8%,var(--dsw-alias-bg-base));font-weight:650}
.gos-filter-hint{font-size:10px;color:var(--dsw-alias-label-secondary)}
.gos-toggle{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.gos-task-table{display:flex;flex-direction:column;gap:7px}
.gos-task-card{display:flex;align-items:flex-start;gap:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:11px 13px}
.gos-task-card .gos-task-main{min-width:0;flex:1}
.gos-task-card .gos-task-title{font-size:13px}
.gos-icon-btn{border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:4px;border-radius:6px;display:flex;align-items:center;justify-content:center}
.gos-icon-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.gos-growth-stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px;margin-bottom:14px}
.gos-growth-stat{display:flex;flex-direction:column;gap:1px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:9px;padding:9px 10px}
.gos-growth-stat strong{font-size:20px;line-height:1.1}
.gos-growth-stat span{font-size:10px;color:var(--dsw-alias-label-secondary)}
.gos-entry-list{display:flex;flex-direction:column;gap:8px}
.gos-entry-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:11px;padding:12px 14px}
.gos-entry-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.gos-entry-tags{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.gos-entry-type{font-size:9.5px;font-weight:650;padding:2px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.gos-entry-question{color:var(--gos-teal);border-color:color-mix(in srgb,var(--gos-teal-bright) 35%,var(--dsw-alias-border-l1))}
.gos-entry-report{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1))}
.gos-entry-decision{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-border-l1))}
.gos-entry-outcome{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-border-l2)}
.gos-entry-review{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l2)}
.gos-entry-project{font-size:10.5px;color:var(--dsw-alias-label-secondary);max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gos-entry-time{font-size:10.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.gos-entry-title{margin:7px 0 0;font-size:13px;font-weight:650;line-height:1.45}
.gos-entry-details{margin-top:6px}
.gos-entry-details summary{font-size:10.5px;color:var(--dsw-alias-brand-primary);cursor:pointer}
.gos-entry-content{margin-top:6px;font-size:11.5px;line-height:1.7;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;max-height:320px;overflow-y:auto;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:9px 10px}
.gos-entry-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px}
.gos-entry-source{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.gos-meeting-list{display:flex;flex-direction:column;gap:5px;margin-top:10px}
.gos-meeting-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 4px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.gos-meeting-row:last-child{border-bottom:0}
.gos-meeting-main{min-width:0}
.gos-meeting-title{font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gos-meeting-meta{font-size:10px;color:var(--dsw-alias-label-secondary);margin-top:2px}
.gos-meeting-actions{display:flex;gap:6px}
.gos-meeting-hero-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.gos-footnote{margin:8px 0 0;font-size:10.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.gos-status-banner{display:flex;align-items:flex-start;gap:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;padding:12px 14px;margin-bottom:14px;background:var(--dsw-alias-bg-layer-1)}
.gos-status-banner-success{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 6%,var(--dsw-alias-bg-layer-1))}
.gos-status-banner-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 6%,var(--dsw-alias-bg-layer-1))}
.gos-status-banner-idle{border-color:var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.gos-status-banner strong{font-size:12.5px}
.gos-status-banner p{margin:4px 0 0;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.gos-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-bottom:14px}
.gos-step-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:11px;padding:13px}
.gos-step-index{font-size:10px;font-weight:700;letter-spacing:.12em;color:var(--dsw-alias-brand-primary)}
.gos-step-card h3{margin:7px 0 4px;font-size:13px}
.gos-step-card p{margin:0;font-size:10.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.gos-role-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:9px;margin-bottom:14px}
.gos-role-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:11px;padding:13px}
.gos-role-mark{width:32px;height:32px;border-radius:9px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--gos-teal-bright) 10%,var(--dsw-alias-bg-base));color:var(--dsw-alias-brand-primary)}
.gos-role-card h3{margin:9px 0 5px;font-size:13px}
.gos-role-card p{margin:0;font-size:10.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.gos-framework-note{border:1px dashed var(--dsw-alias-border-l2);border-radius:11px;padding:13px 14px;margin-bottom:14px}
.gos-framework-note strong{font-size:12px}
.gos-framework-note p{margin:5px 0 10px;font-size:11px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.gos-legend{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.gos-legend-item{display:inline-flex;align-items:center;gap:4px}
.gos-legend-dot{width:6px;height:6px;border-radius:50%}
.gos-legend-success{background:var(--dsw-alias-state-success-primary)}
.gos-legend-warn{background:var(--dsw-alias-state-warn-primary)}
.gos-legend-idle{background:var(--dsw-alias-state-idle-primary)}
.gos-triage-result{border:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 5%,var(--dsw-alias-bg-layer-1));border-radius:14px;padding:16px 18px;margin:14px 0}
.gos-triage-result-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.gos-triage-title{margin:0;font-size:17px;font-weight:700}
.gos-triage-actions{display:flex;gap:6px;flex-wrap:wrap}
.gos-triage-section{border-top:1px solid var(--dsw-alias-border-l1);padding:12px 0 2px;margin-top:10px}
.gos-triage-section h4{margin:0 0 8px;font-size:13px;font-weight:650}
.gos-triage-text{margin:4px 0;font-size:11.5px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.gos-triage-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:10.5px;color:var(--dsw-alias-label-secondary);margin:4px 0}
.gos-triage-cause,.gos-triage-solution{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);border-radius:8px;padding:9px 11px;margin:8px 0}
.gos-triage-cause-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
.gos-triage-solution strong{font-size:12px}
.gos-triage-action{display:flex;gap:8px;border-bottom:1px dashed var(--dsw-alias-border-l1);padding:8px 0}
.gos-triage-action:last-child{border-bottom:0}
.gos-triage-action-index{width:20px;height:20px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,var(--dsw-alias-bg-base));color:var(--dsw-alias-brand-primary);display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;flex:0 0 auto}
.gos-triage-action-title{font-size:12px;font-weight:600;line-height:1.45}
.gos-triage-warnings{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-border-l1))}
.gos-triage-history{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.gos-triage-history-item summary{font-size:11px;color:var(--dsw-alias-brand-primary);cursor:pointer}
.gos-triage-report{white-space:pre-wrap;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:10px;font-size:11px;line-height:1.65;max-height:360px;overflow:auto;margin:8px 0 0;font-family:inherit}
.gos-committee-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:9px;margin-top:8px}
.gos-committee-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);border-radius:9px;padding:11px 12px}
.gos-committee-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;margin-bottom:5px}
.gos-committee-label{font-size:10.5px;font-weight:650;color:var(--dsw-alias-label-secondary);margin-top:6px}
.gos-committee-list{margin:3px 0 0;padding-left:16px;font-size:10.5px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.gos-committee-list li{margin:2px 0}
.gos-committee-disagreement{border-left:2px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 55%,var(--dsw-alias-border-l1));padding-left:8px;margin-top:6px}
.gos-committee-disagreement strong{font-size:11.5px}
.gos-committee-verdict{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 45%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 6%,var(--dsw-alias-bg-layer-1))}
.gos-verdict-decision{font-size:16px;font-weight:700;margin:2px 0 4px;color:var(--dsw-alias-label-primary)}
.gos-doc-upload{display:flex;align-items:center;gap:12px;border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;padding:12px 14px;cursor:pointer;background:color-mix(in srgb,var(--dsw-alias-label-primary) 2%,var(--dsw-alias-bg-base));margin-top:8px}
.gos-doc-upload:hover{border-color:var(--dsw-alias-brand-primary)}
.gos-doc-upload input{display:none}
.gos-doc-upload-main{display:flex;flex-direction:column;gap:2px;min-width:0}
.gos-doc-upload-main strong{font-size:12px}
.gos-doc-upload-main span{font-size:10.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gos-doc-current{margin-top:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);border-radius:9px;padding:10px 12px}
.gos-doc-current-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
.gos-doc-preview{margin:6px 0 0;font-size:10.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);max-height:86px;overflow:auto;white-space:pre-wrap}
.gos-doc-module-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:6px;margin:8px 0}
.gos-doc-module{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);border-radius:8px;padding:8px 10px;font:inherit;font-size:11px;cursor:pointer;text-align:left}
.gos-doc-module:hover{border-color:var(--dsw-alias-border-l2)}
.gos-doc-module.is-active{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);font-weight:650}
.gos-doc-roles{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0}
.gos-doc-role{font:inherit;font-size:11px;cursor:pointer;padding:3px 9px}
.gos-doc-role.is-active{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-base))}
.gos-doc-history{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.gos-doc-history-item{display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);border-radius:8px;padding:7px 10px;font:inherit;font-size:11px;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left}
.gos-doc-history-item:hover{border-color:var(--dsw-alias-border-l2)}
.gos-doc-history-item.is-active{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,var(--dsw-alias-bg-base))}
.gos-doc-history-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gos-doc-history-meta{font-size:9.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.gos-empty{display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:32px 6px;color:var(--dsw-alias-label-secondary)}
.gos-empty p{margin:0;font-size:12px;line-height:1.65}
.gos-empty-inline{padding:16px 4px;font-size:11.5px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.gos-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:360px;gap:8px;color:var(--dsw-alias-label-secondary)}
.gos-loading-mark{width:64px;height:64px;border-radius:18px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--gos-teal-bright) 12%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-brand-primary);margin-bottom:6px}
.gos-loading-title{font-size:15px;font-weight:650;color:var(--dsw-alias-label-primary)}
.gos-loading-sub{font-size:11px}
.gos-busy{display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:7px 11px;margin-bottom:10px}
.gos-spinner{width:12px;height:12px;border-radius:50%;border:2px solid color-mix(in srgb,var(--gos-teal-bright) 25%,transparent);border-top-color:var(--gos-teal-bright);animation:gos-spin .8s linear infinite;flex:0 0 auto}
@keyframes gos-spin{to{transform:rotate(360deg)}}
.gos-error{border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%,var(--dsw-alias-bg-layer-1));border-radius:10px;padding:11px 13px;margin-bottom:10px}
.gos-error-head{display:flex;align-items:center;gap:7px;color:var(--dsw-alias-state-error-primary);font-size:12px}
.gos-error-text{margin:6px 0 0;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.gos-error-actions{display:flex;gap:6px;margin-top:8px}
.gos-warning{border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 7%,var(--dsw-alias-bg-layer-1));border-radius:10px;padding:11px 13px;margin-bottom:10px}
.gos-warning-head{display:flex;align-items:center;gap:7px;color:var(--dsw-alias-state-warn-primary);font-size:12px}
.gos-warning-text{margin:6px 0 0;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.gos-warning-close{margin-top:8px;padding:3px 8px;font-size:10.5px}
.gos-toast{position:absolute;right:22px;bottom:18px;max-width:70%;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:8px 13px;font-size:11.5px;box-shadow:0 10px 28px color-mix(in srgb,var(--dsw-alias-label-primary) 16%,transparent)}
@media (max-width:1180px){.gos-module-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.gos-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:980px){.gos-backdrop{padding:0}.gos-shell{width:100vw;height:100vh;max-height:none;border-radius:0}.gos-content{padding:16px}.gos-two-col{grid-template-columns:1fr}.gos-module-grid,.gos-module-grid-wide{grid-template-columns:repeat(2,minmax(0,1fr))}.gos-steps{grid-template-columns:repeat(2,minmax(0,1fr))}.gos-hero{padding:16px 18px 14px}.gos-hero-title{font-size:21px}.gos-welcome,.gos-date{display:none}.gos-hero-bottom{gap:10px}.gos-hero-select{max-width:100%;min-width:0;flex:1}.gos-project-picker{flex:1 1 100%}.gos-hero-actions{width:100%}.gos-hero-actions .gos-btn{flex:1}}
@media (max-width:640px){.gos-module-grid,.gos-module-grid-wide{grid-template-columns:1fr}.gos-stats{grid-template-columns:1fr 1fr}.gos-growth-counts{grid-template-columns:repeat(3,minmax(0,1fr))}.gos-growth-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.gos-form-grid{grid-template-columns:1fr}.gos-field-wide{grid-column:auto}.gos-page-title{font-size:18px}.gos-hero-title{font-size:19px}.gos-brand-mark{width:42px;height:42px}.gos-steps{grid-template-columns:1fr}.gos-data-path{max-width:220px}}
`
    }

    // ---------------------------------------------------------------------
    // Plugin
    // ---------------------------------------------------------------------
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'graduate-os.launcher',
          order: 10,
          label: () => 'Graduate OS',
        }, Launcher))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'graduate-os.overlay',
          order: 20,
          label: () => 'Graduate OS',
        }, Overlay))
      },
    }
  },
})
