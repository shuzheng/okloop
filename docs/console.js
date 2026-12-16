'use strict'
function mountConsole() {
  if (location.protocol === 'file:') return
  const dialog = document.querySelector('#admin'),
    body = dialog.querySelector('section'),
    error = dialog.querySelector('output')
  const { esc } = OkAdmin
  const routes = {}
  const date = (ms) => (ms ? new Date(ms).toLocaleString('zh-CN', { hour12: false }) : '—')
  const show = (v) =>
    '<pre class="agentResult">' + esc(typeof v === 'string' ? v : JSON.stringify(v, null, 2)) + '</pre>'
  const call = async (action, id, data) => {
    const res = await apiFetch(action === 'agents' ? '/api/agents' : '/api/core', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action === 'agents' ? 'list' : action, id, data }),
    })
    const value = await res.json()
    if (!res.ok) throw Error(value.error)
    return value
  }
  const handle = (fn) => async (e) => {
    e?.preventDefault()
    const b = e?.submitter || e?.currentTarget
    if (b) b.disabled = true
    error.textContent = ''
    try {
      await fn()
    } catch (err) {
      error.textContent = err.message
      if (!dialog.open) dialog.showModal()
    } finally {
      if (b) b.disabled = false
    }
  }
  function page(title, html = '') {
    dialog.querySelector('h2').textContent = title
    body.innerHTML = html
    error.textContent = ''
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
  }
  function buttons(entries, parent = body) {
    const bar = document.createElement('div')
    bar.className = 'adminTools'
    parent.append(bar)
    for (const [name, fn] of Object.entries(entries)) {
      if (!fn) continue
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'tool ' + (name === '删除' || name === '拒绝' ? 'danger' : '')
      b.textContent = name
      b.onclick = handle(fn)
      bar.append(b)
    }
  }
  function card(title, info, actions, detail = '') {
    const el = document.createElement('article')
    el.innerHTML = '<strong>' + esc(title) + '</strong><p>' + esc(info) + '</p>' + detail
    body.append(el)
    buttons(actions, el)
  }
  function form(fields, values, submit, label = '保存') {
    const f = document.createElement('form')
    const inputs = {}
    for (const [key, title, kind = 'text', fallback = ''] of fields) {
      const value = values[key] ?? fallback
      const l = document.createElement('label')
      l.className = 'control'
      l.innerHTML = '<span>' + esc(title) + '</span>'
      const multi = Array.isArray(value)
      const input = document.createElement(
        Array.isArray(kind) ? 'select' : kind === 'area' ? 'textarea' : 'input',
      )
      input.name = key
      if (Array.isArray(kind)) {
        input.multiple = multi
        for (const opt of kind) {
          const [v, text] = Array.isArray(opt) ? opt : [opt, opt]
          input.add(new Option(text, v, false, multi ? value.includes(v) : value === v))
        }
      } else if (kind === 'checkbox') {
        input.type = kind
        input.checked = !!value
      } else {
        if (kind === 'area') input.rows = 4
        else input.type = kind
        input.value = value
      }
      inputs[key] = input
      l.append(input)
      f.append(l)
    }
    const save = document.createElement('button')
    save.className = 'tool primary'
    save.textContent = label
    f.append(save)
    f.onsubmit = handle(async () => {
      const data = {}
      for (const [k, input] of Object.entries(inputs))
        data[k] = input.multiple
          ? [...input.selectedOptions].map((o) => o.value)
          : input.type === 'checkbox'
            ? input.checked
            : input.type === 'number'
              ? Number(input.value)
              : input.value
      await submit(data)
    })
    body.append(f)
    return inputs
  }
  function save(resource, item, data) {
    return call(resource + (item.id ? '.update' : '.create'), item.id, data)
  }
  function remove(resource, item, back) {
    return async () => {
      if (confirm('删除「' + item.name + '」？')) {
        await call(resource + '.delete', item.id)
        await back()
      }
    }
  }
  function inspect(title, data, back) {
    page(title, show(data))
    buttons({ 返回: back })
  }
  async function sources() {
    const rows = await call('receiver.list')
    page('数据源 · 本机', '<p>文件按完整行增量采集。推送凭证只在生成时显示一次。</p>')
    buttons({
      新建数据源: () => editSource({}),
      跨源检索: () => events(),
      异常记录: async () => inspect('采集异常', await call('receiver.errors'), sources),
    })
    for (const s of rows) {
      const token = async () => {
        if (confirm('原凭证立即失效，确定重置？')) reveal(await call('receiver.rotate', s.id))
      }
      card(
        s.name,
        [
          s.enabled ? '已启用' : '暂停',
          s.mode,
          s.format,
          s.mode === 'pull' ? s.root + '/' + s.pattern : '/api/datasource/otel/' + s.id,
        ].join(' · '),
        {
          事件: () => events(s.id),
          编辑: () => editSource(s),
          [s.enabled ? '暂停' : '启用']: async () => {
            await call('receiver.update', s.id, { enabled: !s.enabled })
            await sources()
          },
          采集:
            s.mode === 'pull' &&
            (async () => inspect('采集结果', await call('receiver.pull', s.id), sources)),
          游标:
            s.mode === 'pull' &&
            (async () => inspect('文件游标', await call('receiver.cursors', s.id), sources)),
          重置凭证: s.mode === 'push' && token,
          删除: remove('receiver', s, sources),
        },
      )
    }
  }
  function reveal(s) {
    inspect(
      '请保存推送凭证',
      { url: location.origin + '/api/datasource/otel/' + s.id, Authorization: 'Bearer ' + s.token },
      sources,
    )
  }
  function editSource(s) {
    page('配置数据源')
    buttons({ 返回: sources })
    const f = form(
      [
        ['name', '名称'],
        ['mode', '接入', ['pull', 'push']],
        ['format', '格式', ['jsonl', 'json', 'otlp']],
        ['root', '绝对目录'],
        ['match', '路径规则', ['glob', 'regex']],
        ['pattern', '相对路径', 'text', '*.jsonl'],
        ['intervalMs', '周期 ms', 'number', 60000],
        ['order', '显示顺序', 'number', 0],
        ['icon', '图标', ['db', 'terminal', 'clock', 'book', 'activity']],
        ['enabled', '启用', 'checkbox'],
      ],
      s,
      async (data) => {
        const result = await save('receiver', s, data)
        if (result.token) reveal(result)
        else await sources()
      },
    )
    f.mode.onchange = () => {
      for (const k of ['root', 'match', 'pattern', 'intervalMs'])
        f[k].parentElement.style.display = f.mode.value === 'pull' ? '' : 'none'
    }
    f.mode.onchange()
  }
  async function events(sourceId, filter = {}) {
    const rows = await call('receiver.events', null, { ...filter, sourceId })
    const back = () => events(sourceId, filter)
    page('事件检索')
    buttons({ 返回: sources })
    form(
      [
        ['q', '全文'],
        ['type', '事件类型'],
      ],
      filter,
      (data) => events(sourceId, data),
      '搜索',
    )
    for (const r of rows)
      card(r.title, date(r.occurred_at) + ' · ' + r.content, {
        详情: async () => inspect('事件详情', await call('receiver.event', r.id), back),
      })
    if (rows.length === 100)
      buttons({ 下一页: () => events(sourceId, { ...filter, before: rows.at(-1).seq }) })
  }
  async function personal() {
    const rows = await call('personal.list')
    page('个人 Skill · 本机', '<p>导入已有目录，或在空目录创建 SKILL.md。移除配置保留文件。</p>')
    buttons({ '添加 Skill': () => editSkill({}) })
    for (const s of rows)
      card(s.name, s.root, {
        浏览: () => browse(s),
        进化: () => changes(s),
        编辑: () => editSkill(s),
        删除: remove('personal', s, personal),
      })
  }
  function editSkill(s) {
    page('个人 Skill 配置')
    buttons({ 返回: personal })
    form(
      [
        ['name', '名称'],
        ['root', '绝对目录'],
        ...(!s.id ? [['init', '新建空目录', 'checkbox']] : []),
        ['readonly', '只读路径，每行一条', 'area'],
        ['approval', '进化审批', 'checkbox', true],
        ['commit', '自动提交', 'checkbox'],
        ['push', '自动推送', 'checkbox'],
      ],
      { ...s, readonly: (s.readonly || ['SKILL.md']).join('\n') },
      async (d) => {
        d.readonly = d.readonly
          .split('\n')
          .map((v) => v.trim())
          .filter(Boolean)
        await save('personal', s, d)
        await personal()
      },
    )
  }
  async function browse(s) {
    const info = await call('personal.info', s.id)
    page(
      s.name,
      '<p>' +
        esc(s.root) +
        '</p>' +
        show(info.status === null ? 'Git 不可用' : (info.status || '工作区干净') + '\n' + info.history),
    )
    buttons({ 返回: personal })
    for (const file of info.files)
      card(file, '', {
        预览: async () => inspect(file, await call('personal.preview', s.id, { file }), () => browse(s)),
      })
  }
  routes.skills = personal
  const stageNames = { analyze: '分析', execute: '执行', evolve: '进化' }
  const options = (rows) => rows.map((r) => [r.id, r.name])
  async function flows() {
    const items = await call('flow.list')
    page(
      'Loop · 本机',
      '<p>同一 Loop 按到期顺序串行运行。周期为 0 时只手动触发。启用调度可能产生费用。</p>',
    )
    buttons({ '创建 Loop': () => editFlow({}) })
    for (const f of items) {
      const actions = {}
      for (const [key, title] of Object.entries(stageNames))
        if (f[key + 'Agent'])
          actions[title] = async () => {
            page(title + '中…', '<p>运行中，离开页面后可在阶段历史查看结果。</p>')
            const r = await call('flow.' + key, f.id)
            if (dialog.open && dialog.querySelector('h2').textContent === title + '中…')
              inspect(title + '结果', r, flows)
          }
      card(
        f.name,
        (f.enabled ? '调度中' : '暂停') +
          ' · ' +
          f.sourceIds.length +
          ' 个来源 · 每批 ' +
          f.batch +
          ' 条',
        {
          ...actions,
          编辑: () => editFlow(f),
          [f.enabled ? '暂停' : '启用']: async () => {
            await call('flow.update', f.id, { enabled: !f.enabled })
            await flows()
          },
          游标: async () => inspect('增量游标', await call('flow.cursors', f.id), flows),
          历史: () => flowHistory(f),
          删除: remove('flow', f, flows),
        },
      )
    }
  }
  async function flowHistory(f) {
    const rows = await call('flow.history', f.id)
    page(f.name + ' · 阶段历史')
    buttons({ 返回: flows })
    for (const row of rows) {
      const links = {}
      for (const d of row.detail?.decisions || [])
        for (const id of d.eventIds)
          links['原文 ' + id.slice(-6)] = async () =>
            inspect('事件依据', await call('receiver.event', id), () => flowHistory(f))
      card(stageNames[row.stage] + ' · ' + row.status, date(row.started), links, show(row.detail))
    }
  }
  async function editFlow(f) {
    const [src, skills, agents] = await Promise.all([
      call('receiver.list'),
      call('personal.list'),
      call('agents'),
    ])
    page(
      '配置 Loop',
      '<p>数据源可多选。首次范围只作用于新绑定的源。Agent 将收到所选事件和个人 Skill 上下文。</p>',
    )
    buttons({ 返回: flows })
    const fields = [
      ['name', '名称'],
      ['sourceIds', '数据源', options(src), []],
      ['skillId', '个人 Skill', options(skills)],
      [
        'first',
        '首次范围',
        [
          ['all', '全部'],
          ['now', '从现在开始'],
        ],
      ],
      ['batch', '批量', 'number', 20],
      ['requireApproval', '全部需审批', 'checkbox', true],
    ]
    for (const [key, label] of Object.entries(stageNames))
      fields.push(
        [key + 'Agent', label + ' Agent', [['', '请选择'], ...options(agents)]],
        [key + 'Prompt', label + '提示词', 'area'],
        [key + 'Ms', label + '周期 ms', 'number', 0],
      )
    fields.push(['trustExecutor', '信任自定义执行器', 'checkbox'], ['enabled', '启用调度', 'checkbox'])
    form(fields, f, async (data) => {
      await save('flow', f, data)
      await flows()
    })
  }
  routes.loops = flows
  const states = {
    pending: '待执行',
    approved: '已批准',
    waiting_hitl: '待我确认',
    running: '执行中',
    failed: '失败',
    succeeded: '已完成',
    cancelled: '已取消',
    rejected: '已拒绝',
  }
  const inbox = document.querySelector('#inbox')
  inbox.removeAttribute('data-open')
  inbox.dataset.admin = 'inbox'
  async function badge() {
    const rows = await call('work.inbox')
    const b = inbox.querySelector('b')
    b.hidden = !rows.length
    b.textContent = rows.length
  }
  badge().catch(() => {})
  setInterval(() => {
    if (!document.hidden) badge().catch(() => {})
  }, 5000)
  async function work(waiting = false, offset = 0) {
    const rows = await call(waiting ? 'work.inbox' : 'work.list', null, { offset })
    page(
      waiting ? '待我确认' : '任务中心',
      '<p>按 Loop 分组。审批后由下一轮执行，运行中断时请先核对外部状态。</p>',
    )
    buttons({
      [waiting ? '全部任务' : '待我确认']: () => work(!waiting),
      刷新: () => work(waiting, offset),
      操作审计: async () => inspect('操作审计', await call('work.audit'), () => work(waiting, offset)),
    })
    if (!rows.length) body.insertAdjacentHTML('beforeend', '<p>暂无任务</p>')
    for (const group of Object.values(Object.groupBy(rows, (r) => r.loop_id))) {
      body.insertAdjacentHTML('beforeend', '<h3>' + esc(group[0].loopName) + '</h3>')
      for (const t of group)
        card(t.content, t.uncertain ? '结果不确定，请核对' : states[t.status] || '待我确认', {
          详情: () => taskDetail(t.id, () => work(waiting, offset)),
        })
    }
    if (rows.length === 100 && !waiting) buttons({ 下一页: () => work(false, offset + 100) })
  }
  async function taskDetail(id, back) {
    const t = await call('work.detail', id)
    page(states[t.status], show(t.content) + show(t.error || t.result || '尚无执行结果'))
    const act = (name, data) => async () => {
      if (name === 'approve' && t.uncertain && !confirm('已核对外部结果并确认可以继续？')) return
      if (['retry', 'rerun'].includes(name) && !confirm('确认重新执行？请先检查是否已产生外部操作。'))
        return
      await call('work.' + name, id, data)
      await badge()
      await back()
    }
    const wait = t.status === 'waiting_hitl',
      editable = wait || ['approved', 'pending'].includes(t.status)
    buttons({
      返回: back,
      批准: wait && act('approve', { verified: true }),
      拒绝: wait && act('reject'),
      取消: (editable || t.status === 'running') && act('cancel'),
      重试: t.status === 'failed' && act('retry'),
      重新执行: ['succeeded', 'cancelled', 'rejected'].includes(t.status) && act('rerun'),
    })
    if (wait) form([['text', '补充信息', 'area']], {}, (data) => act('supplement', data)(), '补充')
    if (editable)
      form(
        [['text', '任务内容', 'area']],
        { text: t.content },
        (data) => act('edit', data)(),
        '修改并待审',
      )
    body.insertAdjacentHTML(
      'beforeend',
      '<p>反馈、事件依据及执行记录</p>' + show({ feedback: t.feedback, events: t.events, logs: t.logs }),
    )
  }
  routes.tasks = () => work()
  routes.inbox = () => work(true)
  async function changes(s) {
    const [patches, lessons] = await Promise.all([
      call('evolution.list', s.id),
      call('evolution.lessons', s.id),
    ])
    const back = () => changes(s)
    page(
      s.name + ' · 进化历史',
      '<p>两条独立依据后生成变更，仅写入 references/okloop.md。批准前检查脱敏及准确性。</p>',
    )
    buttons({ 返回: personal, 刷新: back })
    for (const p of patches)
      card(date(p.created), p.status, {
        查看差异: async () => {
          const patch = await call('evolution.detail', p.id)
          page('文件变更 · ' + patch.status, show(patch.diff) + show(patch.detail))
          const act = (key) => async () => {
            await call('evolution.' + key, p.id)
            await back()
          }
          buttons({
            返回: back,
            批准: p.status === 'pending' && act('approve'),
            拒绝: p.status === 'pending' && act('reject'),
            回滚: p.status === 'applied' && act('rollback'),
          })
        },
      })
    body.insertAdjacentHTML('beforeend', '<h3>经验库</h3>')
    for (const l of lessons)
      card(l.topic, l.state + ' · ' + l.body, {
        遗忘:
          l.state !== 'forgotten' &&
          (async () => {
            if (confirm('遗忘此条经验？已写入的内容将生成删除提案。')) {
              await call('evolution.forget', l.id)
              await back()
            }
          }),
      })
  }
  const toolbar = document.createElement('div')
  toolbar.id = 'monitorBar'
  toolbar.className = 'flex'
  toolbar.innerHTML =
    '<h1>本机运行监控</h1><small></small><button class="tool" data-admin="choose">选择 Loop</button><button class="tool" data-admin="play">Playground</button><button class="tool" data-admin="errors">异常记录</button><button class="tool primary"></button>'
  const panel = document.createElement('div')
  panel.className = 'realPanel'
  panel.hidden = true
  const main = document.querySelector('main')
  main.prepend(toolbar, panel)
  const toggle = toolbar.querySelector('.primary')
  const hint = toolbar.querySelector('small')
  let live = null,
    last = ''
  const metric = (v) => (v == null ? '不可用' : v.toLocaleString())
  const pct = (v) => (v == null ? '暂无样本' : v + '%')
  function switchMode(value) {
    live = value
    panel.hidden = !value
    document.body.classList.toggle('monitoring', value)
    toggle.textContent = value ? '查看演示' : '本机监控'
    toolbar.querySelector('h1').textContent = value ? '本机运行监控' : '工作台 · 演示'
    if (!value) window.dispatchEvent(new Event('resize'))
  }
  function spark(values) {
    const max = Math.max(1, ...values)
    return (
      '<svg viewBox="0 0 230 50" preserveAspectRatio="none" aria-hidden="true"><polyline vector-effect="non-scaling-stroke" points="' +
      values.map((v, i) => i * 10 + ',' + (47 - (44 * v) / max)).join(' ') +
      '"/></svg>'
    )
  }
  let selected = []
  try {
    selected = JSON.parse(localStorage.getItem('okloop.liveLoops')) || []
  } catch {}
  const picker = toolbar.querySelector('[data-admin=choose]')
  routes.choose = async () => {
    const loops = await call('flow.list')
    page('选择展示的 Loop', '<p>可多选。上方指标统计所有 Loop，选择只影响流程图。</p>')
    form(
      [['ids', '展示范围', options(loops), selected.length ? selected : loops.map((l) => l.id)]],
      {},
      async (d) => {
        if (!d.ids.length) throw Error('至少选择一个 Loop')
        selected = d.ids.length === loops.length ? [] : d.ids
        localStorage.setItem('okloop.liveLoops', JSON.stringify(selected))
        dialog.close()
        await refresh()
      },
      '应用',
    )
  }
  function draw(stats) {
    picker.style.display = live && stats.loops.length > 1 ? '' : 'none'
    if (!stats.loops.some((l) => selected.includes(l.id))) selected = []
    const shown = selected.length ? stats.loops.filter((l) => selected.includes(l.id)) : stats.loops
    picker.textContent = '选择 Loop · ' + shown.length

    const { usage, evolution, trends } = stats
    const cards = [
      ['累计入库', stats.events, 'events', 'blue', 'sources'],
      ['累计任务', stats.tasks, 'tasks', 'iris', 'tasks'],
      ['成功执行', stats.success, 'success', 'mint', 'tasks'],
      ['生效变更', evolution.applied, 'evolution', 'hot', 'skills'],
    ]
    const rates = [
      ['执行成功率', pct(stats.successRate), stats.finished + ' 次成功或失败'],
      ['人工介入率', pct(stats.interventionRate), stats.intervened + ' / ' + stats.tasks + ' 个任务'],
      [
        'Agent 平均耗时',
        usage.avgMs === null ? '不可用' : metric(usage.avgMs) + ' ms',
        usage.runs + ' 次已结束',
      ],
      ['已知 Token', metric(usage.tokens), usage.samples + ' 次有用量记录'],
    ]
    let html =
      '<div class="realStats">' +
      cards
        .map(
          ([label, num, key, color, target]) =>
            '<button data-admin="' +
            target +
            '" style="color:var(--' +
            color +
            ')"><small>' +
            label +
            ' · 24h ' +
            (key === 'evolution' ? '提案' : '趋势') +
            '</small><strong>' +
            metric(num) +
            '</strong>' +
            spark(trends[key]) +
            '</button>',
        )
        .join('') +
      '</div><div class="realRates">' +
      rates
        .map(
          ([label, num, sample]) =>
            '<button data-admin="metrics"><small>' +
            label +
            '</small><strong>' +
            num +
            '</strong><small>' +
            sample +
            '</small></button>',
        )
        .join('') +
      '</div>'
    function bank(rows) {
      return (
        '<div class="realBank"><small>数据源 · 入库 / 已消费</small>' +
        rows
          .map(
            (r) =>
              '<button data-src="' +
              esc(r.id) +
              '"><span>' +
              icon(['db', 'terminal', 'clock', 'book', 'activity'].includes(r.icon) ? r.icon : 'db') +
              ' ' +
              esc(r.name) +
              '</span><strong>' +
              metric(r.total) +
              ' / ' +
              metric(r.consumed ?? 0) +
              '</strong><small>' +
              r.mode +
              (r.enabled ? '' : ' · 暂停') +
              (r.consumed == null ? '' : ' · 积压 ' + metric(r.total - r.consumed)) +
              '</small><progress max="' +
              Math.max(r.total, 1) +
              '" value="' +
              (r.consumed ?? 0) +
              '"></progress></button>',
          )
          .join('') +
        '</div>'
      )
    }
    for (const loop of shown) {
      const busy = loop.stages.some((s) => s.status === 'running')
      const waiting = loop.inputs.reduce((sum, s) => sum + s.total - s.consumed, 0)
      html +=
        '<section class="realRow">' +
        bank(loop.inputs) +
        '<div class="realOrbit ' +
        (busy ? 'isBusy' : '') +
        '"><div class="realRing"></div><button class="realName" data-admin="loops">' +
        esc(loop.name) +
        (loop.enabled ? ' · 自动' : ' · 手动') +
        '</button><div><b>' +
        metric(waiting) +
        '</b><small>待分析</small></div><button class="realSkill" data-admin="skills">' +
        esc(loop.skill) +
        '</button>'
      html += loop.stages
        .map(
          (s) =>
            '<button class="realStage ' +
            s.stage +
            ' ' +
            esc(s.status) +
            '" data-history="' +
            loop.id +
            '" title="' +
            esc(s.status || '暂无记录') +
            ' · ' +
            date(s.started) +
            '"><i></i>' +
            stageNames[s.stage] +
            '</button>',
        )
        .join('')
      html +=
        '</div><div class="realBank"><small>任务输出</small>' +
        [
          ['pending', '待执行'],
          ['running', '执行中'],
          ['waiting_hitl', '待我确认'],
          ['succeeded', '已完成'],
          ['failed', '失败'],
        ]
          .map(
            ([key, label]) =>
              '<button data-tasks="' +
              loop.id +
              '" data-state="' +
              key +
              '">' +
              label +
              '<strong>' +
              metric((loop.statuses[key] || 0) + (key === 'pending' ? loop.statuses.approved || 0 : 0)) +
              '</strong></button>',
          )
          .join('') +
        '</div></section>'
    }
    if (!stats.loops.length)
      html +=
        '<div class="realRow">' +
        bank(stats.sources) +
        '<div class="realOrbit"><div class="realRing"></div><button data-admin="loops">配置 Loop</button></div><div class="realBank"><button data-admin="sources">管理数据源</button><button data-admin="skills">个人 Skill</button></div></div>'
    html +=
      '<div class="realLog"><h3>阶段动态</h3><small>进化候选 ' +
      evolution.candidates +
      ' · 待审变更 ' +
      evolution.pending +
      '</small>' +
      stats.recent
        .map(
          (r) =>
            '<button data-admin="loops"><small>' +
            date(r.started) +
            '</small>' +
            esc(r.name) +
            ' · ' +
            esc(stageNames[r.stage]) +
            '<span>' +
            esc(
              {
                succeeded: '成功',
                failed: '失败',
                skipped: '无增量',
                running: '运行中',
                interrupted: '异常中断',
              }[r.status] || r.status,
            ) +
            '</span></button>',
        )
        .join('') +
      '</div>'
    if (last !== html) {
      const scroll = [...panel.querySelectorAll('.realBank')].map((b) => b.scrollTop)
      const values = () => [...panel.querySelectorAll('strong,.realOrbit b')]
      const prior = values().map((el) => el.textContent)
      panel.innerHTML = last = html
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        values().forEach((el, i) => {
          if (prior[i] && el.textContent !== prior[i])
            el.animate(
              [
                { transform: 'rotateX(-80deg)', opacity: 0.3 },
                { transform: 'rotateX(0)', opacity: 1 },
              ],
              320,
            )
        })
      panel.querySelectorAll('.realBank').forEach((b, i) => (b.scrollTop = scroll[i] || 0))
    }
  }
  async function refresh() {
    try {
      const stats = await call('monitor.overview')
      if (live === null) switchMode(!!stats.loops.length || !!stats.sources.length)
      draw(stats)
      hint.textContent = '本机更新 ' + new Date(stats.now).toLocaleTimeString('zh-CN', { hour12: false })
    } catch (e) {
      hint.textContent = e.message
    }
  }
  toggle.onclick = () => {
    switchMode(!live)
    refresh()
  }
  refresh()
  setInterval(() => {
    if (!document.hidden && live) refresh()
  }, 4000)
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const { src, history, tasks, state } = b.dataset
    handle(async () => {
      if (src) await events(src)
      if (history) await flowHistory((await call('flow.list')).find((f) => f.id === history))
      if (tasks) {
        if (state === 'waiting_hitl') return work(true)
        const back = async () => {
          const rows = await call('work.list', tasks, { status: state })
          if (state === 'pending') rows.push(...(await call('work.list', tasks, { status: 'approved' })))
          page(states[state])
          for (const t of rows) card(t.content, states[t.status], { 详情: () => taskDetail(t.id, back) })
        }
        await back()
      }
    })()
  })
  routes.metrics = () =>
    page(
      '指标口径',
      '<p>趋势按入库或记录时间分 24 个整点小时桶，最后一桶为当前小时。大数字为累计值。</p><p>执行成功率 = 成功执行记录 ÷ 成功与失败记录之和。人工介入率 = 有人工任务操作的任务数 ÷ 全部任务数。</p><p>Agent 耗时取已结束且有耗时的运行均值。Token 仅累计返回用量的调用。没有样本时不估算。</p>',
    )
  routes.errors = async () => {
    const rows = await call('monitor.errors')
    page('异常记录', '<p>最近 100 条 · ' + rows.length + ' 条</p>')
    for (const r of rows) card(r.kind, date(r.at), { 详情: () => inspect('异常详情', r, routes.errors) })
  }
  async function playground(filter = {}, preset = {}) {
    const rows = await call('receiver.events', null, filter)
    page(
      'Playground · 隔离回放',
      '<p>在内存里比较同一批事件。规则模式仅识别 包含「词」、排除「词」、人工确认、沉淀「经验」。其他文字不参与判断。可选填两版 decisions JSON 数组，按实际模型输出回放。不会调用模型或工具。</p>',
    )
    form([['q', '全文检索']], filter, (d) => playground(d), '搜索事件')
    if (!rows.length) {
      body.insertAdjacentHTML('beforeend', '<p>暂无匹配的事件</p>')
      return
    }
    const fields = [
      [
        'ids',
        '历史事件',
        [...rows.map((r) => [r.id, r.id.slice(-5) + ' · ' + r.content.slice(0, 52)])],
        [rows[0].id],
      ],
      ['a', '提示词 A', 'area', '人工确认'],
      ['b', '提示词 B', 'area', '全部执行'],
      ['outA', 'A 决策 JSON', 'area'],
      ['outB', 'B 决策 JSON', 'area'],
    ]
    form(
      fields,
      preset,
      async (d) => {
        const result = await call('monitor.compare', null, {
          ids: d.ids,
          a: { prompt: d.a, decisions: d.outA ? JSON.parse(d.outA) : undefined },
          b: { prompt: d.b, decisions: d.outB ? JSON.parse(d.outB) : undefined },
        })
        page('回放结果 · 未写入')
        buttons({ 调整提示词: () => playground(filter, d) })
        for (const k of ['A', 'B']) {
          const r = result[k]
          card(
            '版本 ' + k + ' · ' + r.mode,
            r.tasks.length +
              ' 个任务 · ' +
              r.executions.length +
              ' 次模拟执行 · ' +
              r.tasks.filter((t) => t.status === 'waiting_hitl').length +
              ' 个待确认',
            {},
            show(r),
          )
        }
      },
      '比较两版',
    )
    body.insertAdjacentHTML(
      'beforeend',
      '<details><summary>事件 ID 与内容</summary>' +
        show(rows.map((r) => [r.id, r.content])) +
        '</details>',
    )
  }
  routes.play = () => playground()
  routes.sources = sources
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest('[data-admin]')
      const fn = b && routes[b.dataset.admin]
      if (!fn) return
      e.stopImmediatePropagation()
      handle(fn)()
    },
    true,
  )
}
