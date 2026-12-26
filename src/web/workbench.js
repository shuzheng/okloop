'use strict'
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)]
const paths = {
  down: 'M6 9l6 6 6-6',
  right: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  upRight: 'M6 18 18 6M7 6h11v11',
  x: 'M6 6l12 12M6 18 18 6',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M21 14A9.4 9.4 0 1 1 10 3a8 8 0 0 0 11 11z',
  pin: 'M8 3h8l-1 8 4 4H5l4-4zM12 15v7',
  mail: 'M3 5h18v14H3zM4 6l8 7 8-7',
  branch: 'M6 4v12m0-4q12 0 12-6M4 18a2 2 0 1 1 4 0 2 2 0 1 1-4 0M16 4a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
  more: 'M5 12h.2M12 12h.2M19 12h.2',
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM3 16h7v5H3zM14 12h7v9h-7z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  bolt: 'M13 2 4 14h7l-1 8 10-13h-8z',
  db: 'M3 6c0-5 18-5 18 0S3 11 3 6v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0',
  book: 'M3 4q5-2 9 1 4-3 9-1v16q-5-2-9 1-4-3-9-1zM12 5v16',
  split: 'M4 12h4q3 0 3-3V8q0-3 3-3h6m-3-3 3 3-3 3M8 12q3 0 3 3v1q0 3 3 3h6m-3-3 3 3-3 3',
  chat: 'M19 12.5a8 7 0 1 0-14 2L4 19l4-2q1 .6 3 .6M22 16a5 4.5 0 1 0-2 3.6l2 1.4-.7-3zM8 10h.2m3.8 0h.2',
  monitor: 'M4 4h16q2 0 2 2v10H2V6q0-2 2-2M8 20h8m-4 0v-4',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2Q3 12 12 22 21 12 12 2',
  robot:
    'M12 3v4m-1-4h2M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2M1 12v4m22-4v4M8 12v2m8-2v2m-6 3h4',
  codex: 'M8 4h8a6 6 0 0 1 6 6v4a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6v-4a6 6 0 0 1 6-6M7 9l3 3-3 3m6 0h4',
  claude: 'M12 2v20M2 12h20M5 5l14 14M5 19 19 5M8 3l8 18M3 16l18-8M3 8l18 8M8 21l8-18',
  terminal: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M7 9l3 3-3 3m6 0h4',
  checkBox: 'M20 12v7q0 2-2 2H5q-2 0-2-2V6q0-2 2-2h10M8 11l4 4 9-10',
  scan: 'M3 8V4h5m8 0h5v4m0 8v4h-5m-8 0H3v-4M6 12h12M9 9h6m-6 6h6',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14m8-14v14',
  run: 'M13 2a10 10 0 1 1-10 10M8 3 6 4M3 7l-.6 2M10 8l6 4-6 4z',
  spark: 'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9M19 2v6m-3-3h6',
  hand: 'M7 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7q0 7-7 7-4 0-6-4l-3-5q-1-3 2-2z',
  done: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  error: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v6m0 3h.01',
  activity: 'M2 12h5l3-9 4 18 3-9h5',
  inbox: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  file: 'M5 3h10l4 4v14H5zM9 11h6m-6 4h6M14 3v5h5',
  send: 'M3 11 21 3l-7 18-3-7zM11 14 21 3',
}
function icon(k) {
  if (k === 'git')
    return '<svg viewBox="0 0 24 24" style="stroke:none"><path fill="#ff7546" d="M2 13 5 3l3 7h8l3-7 3 10-1 3-9 7-9-7Z"/><path fill="#ffac53" d="M2 13l6-3 4 13-9-7zm20 0-6-3-4 13 9-7z"/><path fill="#ff512e" d="M8 10h8l-4 13z"/></svg>'
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[k] + '"/></svg>'
}
const sourceIcons = {
  chat: '企信消息',
  monitor: '电脑事件',
  globe: '浏览器事件',
  git: 'GitLab 动态',
  terminal: 'Agent会话',
  activity: '流水线',
  checkBox: '缺陷工单',
  error: '服务告警',
  branch: '代码评审',
  mail: '工作邮件',
  send: '发布记录',
  book: '技术文档',
  file: '文件',
  split: '需求变更',
  db: '数据库',
  clock: '定时任务',
}
function sourceLabel(s) {
  if (s.icon === 'globe' && ['浏览记录', '浏览器记录'].includes(s.name)) return sourceIcons.globe
  if (s.icon === 'terminal' && s.name === 'Agent 对话') return sourceIcons.terminal
  return s.name
}
function sourceGlyph(key) {
  if (key === 'terminal') return icon('robot')
  return icon(Object.hasOwn(sourceIcons, key) ? key : 'db')
}
function sourceIconPicker(select) {
  // Keep the original field for form serialization in both local and demo modes.
  const picker = document.createElement('details')
  picker.className = 'sourcePicker'
  const summary = document.createElement('summary')
  const grid = document.createElement('div')
  picker.append(summary, grid)
  select.hidden = true
  select.after(picker)
  const update = () => {
    const current = select.value
    summary.innerHTML = sourceGlyph(current) + sourceIcons[current] + icon('down')
    summary.setAttribute('aria-label', '图标 · ' + sourceIcons[current])
    for (const button of grid.children)
      button.setAttribute('aria-pressed', button.dataset.icon === current)
  }
  for (const [key, name] of Object.entries(sourceIcons)) {
    if (!Array.from(select.options).some((option) => option.value === key)) continue
    const option = document.createElement('button')
    option.type = 'button'
    option.dataset.icon = key
    option.innerHTML = sourceGlyph(key) + name
    option.onclick = () => {
      select.value = key
      select.dispatchEvent(new Event('change', { bubbles: true }))
      picker.open = false
      summary.focus()
    }
    grid.append(option)
  }
  select.addEventListener('change', update)
  picker.onkeydown = (e) => {
    if (e.key === 'Escape' && picker.open) {
      e.preventDefault()
      picker.open = false
      summary.focus()
    }
  }
  update()
}
document.addEventListener('pointerdown', (e) => {
  const picker = document.querySelector('.sourcePicker[open]')
  if (picker && !picker.contains(e.target)) picker.open = false
})
all('[data-i]').forEach((el) => (el.outerHTML = icon(el.dataset.i)))
const hot = '#ff976e',
  iris = '#b499ff',
  mint = '#59dfbd',
  blue = '#79baff',
  amber = '#ffc273',
  red = '#ff8084'
async function boot() {
  mountEffects()
  const preview = await OkAdmin.init(),
    esc = OkAdmin.esc
  const connected = location.protocol !== 'file:'
  const monitor = mountConsole()
  const initial = connected ? await monitor.overview() : null
  const preferred = connected && sessionStorage.getItem('okloop.mode')
  const live = connected && (preferred === 'live' || (preferred !== 'demo' && initial.loops.length > 0))
  function topology(stats) {
    return JSON.stringify(
      stats.loops.map((l) => [
        l.id,
        l.name,
        l.skillId,
        l.skill,
        l.inputs.map((s) => [s.id, s.name, s.mode, s.icon]),
      ]),
    )
  }
  if (live && initial.loops.some((l) => !l.charts))
    throw Error('当前服务尚未加载新版运行数据，请重启对应的 OkLoop 实例。')
  const structure = live ? topology(initial) : null
  const state = live
    ? {
        sources: initial.sources.map((s, i) => ({
          ...s,
          icon: Object.hasOwn(sourceIcons, s.icon) || Object.hasOwn(paths, s.icon) ? s.icon : 'db',
          count: s.total,
          color: [hot, blue, iris, mint, amber][i % 5],
        })),
        loops: initial.loops.map((l) => ({
          ...l,
          sourceIds: l.inputs.map((s) => s.id),
          cursors: Object.fromEntries(l.inputs.map((s) => [s.id, s.consumed])),
        })),
        skills: initial.loops.map((l) => ({ id: l.skillId, name: l.skill })),
        events: [],
        tasks: [],
        logs: [],
      }
    : preview

  const preferences = connected ? await (await apiFetch('/api/settings')).json() : null
  async function saveSettings(data) {
    const response = await apiFetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    const result = await response.json()
    if (!response.ok) throw Error(result.error)
    Object.assign(preferences, result)
  }
  if (connected) {
    document.documentElement.dataset.theme = preferences.theme
    const modal = $('#settings'),
      form = modal.querySelector('form')
    $('#settingsButton').hidden = false
    $('#settingsButton').onclick = async () => {
      const current = await (await apiFetch('/api/settings')).json()
      form.elements.port.value = current.port
      form.elements.theme.value = current.theme
      form.elements.rotation.checked = current.rotation
      const logs = await (await apiFetch('/api/daemon-logs')).json()
      form.querySelector('pre').textContent = logs
        .map((item) =>
          [new Date(item.time).toLocaleString(), item.event, 'PID ' + item.pid, item.port, item.error]
            .filter(Boolean)
            .join(' · '),
        )
        .join('\n')
      modal.showModal()
    }
    form.querySelector('[type=button]').onclick = () => modal.close()
    form.onsubmit = async (e) => {
      e.preventDefault()
      try {
        await saveSettings({
          port: Number(form.elements.port.value),
          theme: form.elements.theme.value,
          rotation: form.elements.rotation.checked,
        })
        location.reload()
      } catch (err) {
        form.querySelector('output').textContent = err.message
      }
    }
  }
  const catalog = state.sources.map((s) => [
    esc(sourceLabel(s)),
    s.icon === 'terminal' ? 'robot' : s.icon,
    s.color || blue,
    s.count,
    s.minutes,
    s.id,
    esc(s.path),
    s,
  ])
  const states = [
    ['待执行', 'clock', blue, 'pending'],
    ['已批准', 'checkBox', mint, 'approved'],
    ['待我确认', 'hand', amber, 'waiting_hitl'],
    ['执行中', 'run', iris, 'running'],
    ['已完成', 'done', mint, 'succeeded'],
    ['执行失败', 'error', red, 'failed'],
    ['已拒绝', 'x', red, 'rejected'],
    ['已取消', 'pause', '#8a8fa6', 'cancelled'],
  ]
  const phases = [
    [
      '分析',
      'scan',
      hot,
      'Claude Code',
      '读取增量事件，结合个人 Skill、相关历史和已有任务，识别待办并消除重复。',
      ['读取增量游标', '检索相关上下文', '生成任务决策', '写入任务并推进游标'],
    ],
    [
      '执行',
      'play',
      iris,
      'Codex',
      '依次执行待办和已通过的任务。遇到需要你决策的操作，保留上下文并等待确认。',
      ['拉取待执行任务', '加载个人 Skill', '检查权限与人工确认', '执行并记录结果'],
    ],
    [
      '自进化',
      'spark',
      mint,
      'Claude Code',
      '结合你的操作、反馈和任务结果提炼候选经验。重复验证后将可复用的经验写入个人 Skill，供后续分析和执行使用。',
      ['读取新增反馈', '区分本人和 Agent 行为', '复核候选经验', '审阅差异并更新 Skill'],
    ],
  ]
  const nav = [
    ['home', 'dashboard', '工作台'],
    ['schedules', 'clock', '定时任务'],
    ['sources', 'db', '数据源'],
    ['loops', 'activity', 'Loop'],
    ['tasks', 'checkBox', '任务中心'],
    ['skills', 'book', '个人 Skill'],
  ]
  const [home, ...panels] = nav
  // 「工作台」放在菜单组第一位，是当前页；其余项打开右侧面板
  $('nav').innerHTML =
    '<div class="panelTools" role="group" aria-label="工作台导航">' +
    '<button class="navItem active" aria-current="page" data-open="home" title="回到工作台顶部">' +
    icon(home[1]) +
    home[2] +
    '</button>' +
    panels
      .map(
        ([key, i, n]) => '<button class="navItem" data-admin="' + key + '">' + icon(i) + n + '</button>',
      )
      .join('') +
    '</div>'
  mountAgents()
  if (connected) $('#agentsBtn').insertAdjacentHTML('afterbegin', icon('robot'))
  for (const button of all('.panelTools button:not([data-open=home])')) {
    button.setAttribute('aria-haspopup', 'dialog')
    button.setAttribute('aria-controls', 'admin')
    button.title = '打开右侧面板 · ' + button.textContent
  }
  if (connected) {
    $('.toolbar h1').innerHTML =
      '<button id="monitorBar" aria-label="运行总览 · 监控与工具" title="运行监控、Playground、异常记录和模式切换">运行总览' +
      icon('down') +
      '</button>'
    $('#monitorBar').onclick = () => monitor.tools(live)
    $('#monitorBar').dataset.mode = live ? '本机' : '演示'
  }
  const fmt = (n) => n.toLocaleString('en-US'),
    clock = (d = new Date()) => d.toTimeString().slice(0, 8)
  const box = (i, c) => '<span class="ico" style="--col:' + c + '">' + icon(i) + '</span>'
  const badge = (s, c) => '<span class="badge" style="--col:' + c + '">' + s + '</span>'
  let lightMode = document.documentElement.dataset.theme === 'light'
  function themeButton() {
    const btn = $('#theme')
    btn.innerHTML = icon(lightMode ? 'moon' : 'sun')
    btn.title = lightMode ? '切换到深色主题' : '切换到浅色主题'
    btn.setAttribute('aria-label', btn.title)
  }
  themeButton()
  $('#theme').onclick = () => {
    lightMode = !lightMode
    const theme = lightMode ? 'light' : 'dark'
    document.documentElement.dataset.theme = theme
    if (connected) saveSettings({ theme }).catch(OkAdmin.error)
    else
      try {
        localStorage.setItem('okloop.workbench.theme', theme)
      } catch {}
    themeButton()
    controllers.forEach((c) => c.render())
  }
  let toastID
  function toast(s) {
    $('#toast').textContent = s
    $('#toast').hidden = false
    clearTimeout(toastID)
    toastID = setTimeout(() => ($('#toast').hidden = true), 2300)
  }
  const drawer = $('#drawer'),
    detail = $('#details')
  const stack = []
  const current = () => stack.at(-1)
  function loadPreference(key) {
    try {
      return JSON.parse(localStorage.getItem('okloop.' + key))
    } catch {
      return null
    }
  }
  function savePreference(key, value) {
    try {
      localStorage.setItem('okloop.' + key, JSON.stringify(value))
    } catch {}
  }
  document.addEventListener('keydown', (e) => {
    if (!drawer.open && !$('#admin').open && e.code === 'Space' && e.target === document.body) {
      e.preventDefault()
      pause(!paused)
    }
  })

  const configs = state.loops.map((l, i) => {
    const skill = state.skills.find((s) => s.id === l.skillId)
    return {
      ...l,
      name: esc(l.name),
      skill: esc(skill.name),
      skillRecord: skill,
      ids: l.sourceIds.map((id) => state.sources.findIndex((s) => s.id === id)),
      offset: 0.1 + i * 1.6,
    }
  })
  const workspace = $('#workspace'),
    controllers = []
  let active = 0,
    paused = false,
    rate = 2,
    multi = true
  const storedTotals = new Map(catalog.map((s) => [s, s[3]]))
  const issueSource = state.sources.find((s) => s.slug === 'tests')?.id // Simulated file unavailable, used to demonstrate the hidden alert.
  // Fan one receiver write out to every subscribed row. Only consumption cursors are local.
  function publish(entries, commit, duration) {
    for (const [source, n] of entries) {
      if (commit) storedTotals.set(source, storedTotals.get(source) + n)
      else source[3] += n
    }
    controllers.forEach((c) => c.receive(entries, commit, duration))
  }
  function createLoop(config, index) {
    const root = document.createElement('div')
    root.className = 'loopRow panel'
    root.dataset.loop = index
    root.append(document.getElementById('rowTemplate').content.cloneNode(true))
    workspace.append(root)
    const $ = (key) => root.querySelector(key.replace(/^#([a-zA-Z0-9]+)/, '[data-ref="$1"]'))
    const all = (key) => [...root.querySelectorAll(key)]
    all('[data-i]').forEach((el) => (el.outerHTML = icon(el.dataset.i)))
    const sources = config.ids.map((i) => catalog[i])
    const name = config.name
    const stage = $('#stage'),
      inputs = $('#inputs')
    stage.setAttribute('aria-label', name + ' 数据流')
    $('.tile').setAttribute('aria-label', name + ' 运行记录')
    $('#core').setAttribute('aria-label', '查看' + name)
    $('#loopInfo strong').innerHTML = '<span>' + config.name + '</span>' + icon('down')
    $('#loopInfo').title = state.loops[index].name
    $('#skill b').textContent = config.skillRecord.name
    // Keep source indices stable for tasks, counters and animation packets.
    const saved = { order: config.sourceIds, pins: config.pins }
    const sourceKey = (i) => sources[i][5]
    const indices = (keys) =>
      Array.isArray(keys)
        ? keys.map((key) => sources.findIndex((s) => s[5] === key)).filter((i) => i >= 0)
        : []
    const order = [...new Set([...indices(saved?.order), ...sources.keys()])]
    const pins = new Set(indices(saved?.pins).slice(0, 3))
    const group = (pinned) => order.filter((i) => pins.has(i) === pinned)
    let page = 0,
      rotation = preferences?.rotation ?? true,
      rotateAt = 10,
      slots = [],
      pageCount = 1,
      hiddenSources = [],
      capacity = 6,
      layoutKey = ''
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const hasIssue = (i) => sources[i][5] === issueSource
    function layout() {
      const narrow = matchMedia('(max-width:780px)').matches
      const available = narrow ? 5 : 7
      const paged = sources.length > available
      capacity = available - 1
      const rest = group(false)
      const size = capacity - pins.size
      pageCount = paged ? Math.ceil(rest.length / size) : 1
      page = Math.min(page, pageCount - 1)
      const visible = [...group(true), ...(paged ? rest.slice(page * size, (page + 1) * size) : rest)]
      hiddenSources = rest.filter((i) => !visible.includes(i))
      slots = visible.map((i) => [i])
      if (hiddenSources.length) slots.push(hiddenSources)
      const key = [narrow, page, ...visible, 'pins', ...pins].join('/')
      if (key === layoutKey) return
      layoutKey = key
      inputs.style.setProperty('--slots', slots.length)
      inputs.classList.toggle('dense', slots.length > 5)
      inputs.classList.toggle('few', slots.length <= 3)
      const pager = paged
        ? '<span class="pager"><button data-page="-1" aria-label="上一页">' +
          icon('left') +
          '</button><span>' +
          (page + 1) +
          '/' +
          pageCount +
          '</span><button data-page="1" aria-label="下一页">' +
          icon('right') +
          '</button><button data-auto aria-pressed="' +
          rotation +
          '" title="自动轮播（每 10 秒）" aria-label="自动轮播">' +
          icon(rotation ? 'pause' : 'play') +
          '</button></span>'
        : ''
      inputs.innerHTML =
        '<div class="cap">数据采集 ' +
        (paged ? '' : '<small>RECEIVER</small>') +
        pager +
        '<button data-open="db" aria-label="管理数据源" title="管理数据源">' +
        icon('upRight') +
        '</button></div>' +
        slots
          .map((ids, k) => {
            const other = k === visible.length,
              i = ids[0],
              warning = ids.some(hasIssue)
            const [label, ic, col] = other ? ['其他 ' + ids.length + ' 个', 'dashboard', hot] : sources[i]
            const key = other ? 'group' : 'src' + i
            return (
              '<button data-ref="' +
              key +
              '" data-open="' +
              (other ? 'db' : key) +
              '" class="node flex' +
              (other ? ' group' : pins.has(i) ? ' pinned' : '') +
              (warning ? ' warning' : '') +
              '" title="' +
              label +
              (warning ? ' · 含异常数据源' : '') +
              '">' +
              box(ic, col) +
              '<span class="name">' +
              label +
              '</span><span class="backlog">积压 <b></b></span><span class="counts"><span>' +
              (live ? '入库' : 'JSONL') +
              ' <b class="written"></b></span><span>已消费 <b class="consumed"></b></span></span></button>'
            )
          })
          .join('')
      if (!reduced.matches)
        inputs
          .querySelectorAll('.node')
          .forEach((e, k) => e.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 220 + k * 16 }))
    }
    function changePage(delta) {
      page = (page + delta + pageCount) % pageCount
      rotateAt = t + 10
      measure()
    }
    inputs.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b) return
      if (b.dataset.page) {
        changePage(+b.dataset.page)
        inputs.querySelector('[data-page="' + b.dataset.page + '"]')?.focus({ preventScroll: true })
      }
      if (b.hasAttribute('data-auto')) {
        rotation = !rotation
        rotateAt = t + 10
        b.setAttribute('aria-pressed', String(rotation))
        b.innerHTML = icon(rotation ? 'pause' : 'play')
      }
    }
    layout()
    $('#outputs').innerHTML =
      '<div class="cap">任务输出 <small>OUTPUT</small><button data-open="dispatch" aria-label="任务中心">' +
      icon('upRight') +
      '</button></div>' +
      states
        .map(
          ([n, ic, c], i) =>
            '<button data-ref="out' +
            i +
            '" data-open="out' +
            i +
            '" class="node flex" style="--col:' +
            c +
            '">' +
            box(ic, c) +
            '<span class="copy"><b>' +
            n +
            '</b><small></small></span><span class="qty"></span></button>',
        )
        .join('')
    $('#phases').innerHTML = phases
      .map(
        ([n, ic, c], i) =>
          '<button class="anchor phase" style="--col:' +
          c +
          '" data-ref="phase' +
          i +
          '" data-open="phase' +
          i +
          '"><span class="phaseName">' +
          icon(ic) +
          n +
          '</span><span class="load">闲</span></button>',
      )
      .join('')
    const metrics = [
      ['采集事件', 'inbox', hot, '条', 'db'],
      ['已分析事件', 'activity', blue, '条', 'phase0'],
      ['完成任务', 'checkBox', iris, '项', 'out4'],
      ['沉淀经验', 'spark', mint, '条', 'phase2'],
    ]
    $('.metrics').innerHTML = metrics
      .map(
        ([n, ic, c, u, key], i) =>
          '<button class="metric" data-open="' +
          key +
          '" style="--col:' +
          c +
          '"><span class="metricHead">' +
          icon(ic) +
          n +
          '</span><div class="figure"><span data-ref="num' +
          i +
          '"></span><small>' +
          u +
          '</small></div><svg class="spark" viewBox="0 0 150 52" preserveAspectRatio="none"><defs><linearGradient id="g' +
          index +
          '-' +
          i +
          '" x2="0" y2="1"><stop stop-color="' +
          c +
          '" stop-opacity=".36"/><stop offset="1" stop-color="' +
          c +
          '" stop-opacity="0"/></linearGradient></defs><path fill="url(#g' +
          index +
          '-' +
          i +
          ')"/><path stroke="' +
          c +
          '" stroke-width="1.65" vector-effect="non-scaling-stroke"/></svg></button>',
      )
      .join('')
    // Canvas geometry follows the actual DOM terminals at each breakpoint.
    const canvas = $('#flow'),
      ctx = canvas.getContext('2d'),
      PI = Math.PI,
      TAU = PI * 2,
      { sin, cos } = Math
    let W,
      H,
      X,
      Y,
      R,
      vertical,
      dpr,
      ports,
      hub,
      arms,
      phasePoints,
      links,
      t = 0
    let seed = 35472 + index * 731
    function rnd() {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const stars = Array.from({ length: 420 }, () => [rnd(), rnd(), rnd()])
    const sparks = Array.from({ length: 300 }, () => [rnd() * TAU, rnd(), rnd()])
    function place(id, x, y) {
      Object.assign($('#' + id).style, { left: x + 'px', top: y + 'px' })
    }
    function pt(a, r = R) {
      return [X + cos(a) * r, Y + sin(a) * r]
    }
    function measure() {
      layout()
      updateCounts()
      updateQueue()
      if (stage.hidden) return
      const feed = $('#events')
      visibleEvents = matchMedia('(min-width:1240px)').matches
        ? Math.max(1, Math.floor(feed.clientHeight / 46))
        : 2
      feed.style.setProperty('--visible', visibleEvents)
      refreshLog()
      const b = canvas.getBoundingClientRect()
      W = b.width
      H = b.height
      // Keep Retina sharpness on small canvases and bound the cost of large displays.
      dpr = Math.min(2, devicePixelRatio || 1, Math.max(1, Math.sqrt(1800000 / (W * H))))
      vertical = matchMedia('(max-width:780px)').matches
      const width = Math.round(W * dpr), height = Math.round(H * dpr)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      X = W / 2
      ports = all('.node').map((e, i) => {
        const a = e.getBoundingClientRect()
        return vertical
          ? [a.left + a.width / 2 - b.left, (i < slots.length ? a.bottom : a.top) - b.top]
          : [(i < slots.length ? a.right : a.left) - b.left, a.top + a.height / 2 - b.top]
      })
      // Use the space between the input and output terminals, including their unequal heights.
      const half = (id, axis) => (axis === 0 ? $('#' + id).offsetWidth / 2 : $('#' + id).offsetHeight / 2)
      const axis = vertical ? 1 : 0
      let skillPoint, skillStart, skillEnd
      if (vertical) {
        const top = ports[0][1],
          bottom = ports[slots.length][1],
          space = (bottom - top) / 2
        Y = (top + bottom) / 2
        R = Math.min(W * 0.214, space * 0.475)
        const side = R * 1.06,
          fan = space * 0.26
        hub = [
          [X, top + fan],
          [X, bottom - fan],
        ]
        stage.style.setProperty('--upper', top + fan - 9 + 'px')
        stage.style.setProperty('--lower', H - bottom + fan - 9 + 'px')
        const rail = (X - R * 1.067) / 2
        const roomForSkill = 2 * rail > half('phase2', 0) + 2 * half('skill', 0) + 35
        const evolveX = roomForSkill ? X - side - 10 : rail
        phasePoints = [
          [X, Y - side],
          [X, Y + side],
          [evolveX, Y],
        ]
        place('loopInfo', W - rail, Y)
        if (roomForSkill) {
          skillPoint = [rail - half('phase2', 0) / 2, Y]
          skillStart = [evolveX - half('phase2', 0), Y]
          skillEnd = [skillPoint[0] + half('skill', 0), Y]
        } else {
          skillPoint = [rail, Y + 56]
          skillStart = [rail, Y + half('phase2', 1)]
          skillEnd = [rail, skillPoint[1] - half('skill', 1)]
        }
      } else {
        Y = H * 0.495
        R = Math.min(H * (multi ? 0.298 : 0.304), W * (W < 940 ? 0.111 : 0.122))
        const side = R * 1.06
        hub = [-1, 1].map((d) => [X + d * W * 0.211, Y])
        phasePoints = [
          [X - side, Y],
          [X + side, Y],
          [X, Y + R * 1.056],
        ]
        place('loopInfo', X, Y - R * 1.066 - Math.max(32, (Y - R * 1.066) * 0.49))
        skillPoint = [X, H - (multi ? 21 : 29)]
        skillStart = [X, phasePoints[2][1] + half('phase2', 1)]
        skillEnd = [X, skillPoint[1] - half('skill', 1) + 3]
      }
      place('store', ...hub[0])
      place('dispatch', ...hub[1])
      const coreDiameter = Math.min(R * 1.53, 2 * (R * 1.06 - half('phase0', axis)) - 4)
      $('#core').style.width = $('#core').style.height = coreDiameter + 'px'
      place('core', X, Y)
      phasePoints.forEach((p, i) => place('phase' + i, ...p))
      place('skill', ...skillPoint)
      links = {
        ingest: [hub[0][axis] + half('store', axis), phasePoints[0][axis] - half('phase0', axis)],
        dispatch: [phasePoints[1][axis] + half('phase1', axis), hub[1][axis] - half('dispatch', axis)],
        skill: [skillStart, skillEnd],
      }
      arms = ports.map((p, i) => {
        const q = hub[i < slots.length ? 0 : 1],
          a = i < slots.length ? p : q,
          b = i < slots.length ? q : p
        return (u, offset) => {
          if (vertical) {
            const ease = u * u * (3 - 2 * u)
            return [a[0] + (b[0] - a[0]) * ease + offset, a[1] + (b[1] - a[1]) * u + offset * 0.5]
          }
          const k = u,
            l = u * u * (3 - 2 * u)
          const spread = offset * 0.92 * sin(2.8 * u + 0.15)
          return [a[0] + (b[0] - a[0]) * k + spread, a[1] + (b[1] - a[1]) * l + offset]
        }
      })
      draw()
    }
    function line(width, col) {
      ctx.lineWidth = width
      ctx.strokeStyle = col
      ctx.stroke()
    }
    function arc(x, y, r, width, col, a = 0, len = TAU) {
      ctx.beginPath()
      ctx.arc(x, y, r, a, a + len)
      line(width, col)
    }
    function dot(x, y, r, col) {
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.arc(x, y, r, 0, TAU)
      ctx.fill()
    }
    function glow(x, y, r, col, alpha = 1) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, col)
      g.addColorStop(0.23, col + '84')
      g.addColorStop(1, col + '00')
      ctx.globalAlpha = alpha
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
      ctx.globalAlpha = 1
    }
    function star(x, y, col, s = 1) {
      glow(x, y, s * 9, col, 0.7)
      dot(x, y, s * 1.65, lightMode ? col : '#fff8ea')
      if (lightMode) dot(x, y, s * 0.74, 'white')
    }
    function ambientParticles(sample, col, reverse, count = 38, spread = 6) {
      for (let k = 0; k < count; k++) {
        let u = (k * 0.618 + t * (0.17 + (k % 7) * 0.037)) % 1
        if (reverse) u = 1 - u
        const [x, y] = sample(u, (k % (spread * 2 + 1)) - spread)
        ctx.fillStyle = col + (k % 4 ? (lightMode ? '66' : '88') : lightMode ? 'cc' : 'ff')
        ctx.fillRect(x, y, 1 + (k % 3), 1.3)
      }
    }
    // Each pulse stores the amount transferred. Idle paths have no moving packets.
    let packets = []
    // Exact pulses draw one dot per transferred item (capped for very large batches).
    function pulse(path, amount, duration = 1.15, delay = 0, exact = false) {
      if (amount > 0) packets.push({ path, amount, duration, born: t + delay, exact })
    }
    function traffic(path, point, col, ids) {
      for (const p of packets) {
        if (p.path !== path) continue
        const elapsed = (t - p.born) / p.duration
        if (elapsed < 0 || elapsed >= 1) continue
        const amount = ids ? ids.reduce((sum, i) => sum + (p.volumes.get(i) || 0), 0) : p.amount
        if (!amount) continue
        const count = p.exact ? Math.min(200, amount) : Math.min(9, Math.ceil(Math.sqrt(amount)))
        const radius = p.exact ? 1.5 : Math.min(3.2, 1.18 + 0.34 * Math.log2(amount + 1))
        const travel = p.exact && count > 1 ? Math.max(0.18, 0.52 - count * 0.004) : 0.52
        for (let j = 0; j < count; j++) {
          const f = count === 1 ? elapsed : (elapsed - (j * (1 - travel)) / (count - 1)) / travel
          if (f < 0 || f > 1) continue
          for (let k = 1; k <= 9; k++)
            if (f > k * 0.009) dot(...point(f - k * 0.009), radius * (1 - k / 10), col + '6b')
          star(...point(f), col, radius * (j ? 0.68 : 1))
        }
      }
    }
    function stream(i) {
      const path = arms[i],
        col = i < slots.length ? (lightMode ? '#e9672b' : '#ff803e') : lightMode ? '#8657ed' : '#9e70ff'
      function sample(u, j = 0) {
        return path(
          u,
          sin(u * PI) * (j * (vertical ? 1.1 : 1.75) + sin(t * 1.3 + u * 6 + j * 0.2 + i) * 2.6),
        )
      }
      for (let j = -6; j <= 6; j++) {
        ctx.beginPath()
        for (let k = 0; k <= 36; k++) ctx.lineTo(...sample(k / 36, j))
        line(j ? 0.7 : 1.4, col + (j ? (lightMode ? '24' : '28') : '94'))
      }
      ambientParticles(sample, col, false, vertical ? 26 : 38)
      if (i < slots.length) traffic('in', sample, col, slots[i])
      else traffic('out' + (i - slots.length), sample, col)
    }
    // The only edge leaving storage ends at analysis. Dispatch has its own edge from execution.
    function connector(input) {
      const col = input ? (lightMode ? '#e76a2d' : '#ff803e') : lightMode ? '#7644d9' : '#a375ff'
      const [from, to] = input ? links.ingest : links.dispatch
      const path = (u) => (vertical ? [X, from + u * (to - from)] : [from + u * (to - from), Y])
      const sample = (u, j = 0) => {
        const [x, y] = path(u),
          offset = sin(u * PI) * (j * 1.15 + sin(t * 1.8 + u * 7 + j * 0.25 + (input ? 0 : 2)) * 1.8)
        return vertical ? [x + offset, y] : [x, y + offset]
      }
      for (let j = -3; j <= 3; j++) {
        if (!j) continue
        ctx.beginPath()
        for (let k = 0; k <= 20; k++) ctx.lineTo(...sample(k / 20, j))
        line(0.55, col + (lightMode ? '22' : '2c'))
      }
      ctx.beginPath()
      ctx.moveTo(...path(0))
      ctx.lineTo(...path(1))
      line(7, col + '19')
      line(3, col + '3f')
      line(1.5, col)
      ambientParticles(sample, col, false, vertical ? 10 : 14, 3)
      if (to - from >= (vertical ? 18 : 28)) {
        ctx.save()
        ctx.translate(...path(0.5))
        if (vertical) ctx.rotate(PI / 2)
        ctx.beginPath()
        ctx.moveTo(-2, -3)
        ctx.lineTo(1, 0)
        ctx.lineTo(-2, 3)
        line(1.6, col)
        ctx.restore()
      }
      traffic(input ? 'ingest' : 'dispatch', path, col)
    }
    function orbitalRings() {
      const stops = vertical ? [-PI / 2, PI / 2, PI, PI * 1.5] : [-PI, 0, PI / 2, PI]
      const colors = lightMode ? ['#e75f30', '#7650de', '#009c86'] : ['#ff8851', '#a986ff', '#46dbb4']
      const topArc = ctx.createLinearGradient(...pt(stops[0]), ...pt(stops[1]))
      topArc.addColorStop(0, colors[0])
      topArc.addColorStop(1, colors[1])
      arc(X, Y, R * 1.067, 0.7, '#afaab349')
      arc(X, Y, R * 0.925, 0.85, '#e2ddff38')
      for (let j = 0; j < 3; j++) {
        const a = stops[j],
          l = stops[j + 1] - a,
          col = colors[j]
        arc(X, Y, R, 4, col + '19', a + 0.032, l - 0.064)
        arc(X, Y, R, 1.5, j ? col + 'ce' : topArc, a + 0.035, l - 0.07)
        arc(X, Y, R * 0.976, 0.65, col + '60', a + 0.06, l - 0.12)
        const [x, y] = pt(a),
          [x2, y2] = phasePoints[j]
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x2, y2)
        line(1, col + 'aa')
        dot(x, y, 2.3, col)
        const ticks = j ? 24 : 48
        for (let k = 0; k < ticks; k++) {
          const v = a + l * (0.05 + (0.91 * k) / ticks),
            inR = R * (k % 5 ? 0.938 : 0.928)
          ctx.beginPath()
          ctx.moveTo(...pt(v, inR))
          ctx.lineTo(...pt(v, R * 0.966))
          line(k % 5 ? 0.8 : 1.6, col + (k % 5 ? '78' : 'df'))
        }
        traffic('ring' + j, (u) => pt(a + 0.045 + u * (l - 0.09)), col)
        const v = a + l * (j ? 0.54 : 0.65)
        ctx.save()
        ctx.translate(...pt(v))
        ctx.rotate(v + PI / 2)
        ctx.beginPath()
        ctx.moveTo(-4, -4)
        ctx.lineTo(1, 0)
        ctx.lineTo(-4, 4)
        line(1.6, col)
        ctx.restore()
      }
      for (let k = 0; k < 6; k++) {
        const a = (k * PI) / 3 + t * 0.095
        arc(X, Y, R * 1.068, k % 2 ? 1.45 : 1.15, ['#ee9a69a2', '#afa0ffba', '#64dcca99'][k % 3], a, 0.28)
      }
      // Thin tilted satellite orbits around the three-stage loop.
      for (let j = 0; j < 3; j++) {
        const tilt = (vertical ? PI / 2 : 0) - 0.34 + 0.13 * sin(t * 0.33 + j * 0.67 + index),
          ra = R * (1.27 + j * 0.098),
          rb = R * (0.32 + 0.06 * j)
        ctx.save()
        ctx.translate(X, Y)
        ctx.rotate(tilt)
        ctx.beginPath()
        ctx.ellipse(0, 0, ra, rb, 0, 0, TAU)
        line(
          0.84,
          (lightMode ? ['#dc622852', '#7945e44d', '#b8776150'] : ['#fda98566', '#c49fff62', '#ffb07955'])[
            j
          ],
        )
        ctx.restore()
      }
    }
    function globe() {
      const r = R * 0.774
      ctx.save()
      ctx.translate(X, Y)
      ctx.rotate(-0.31)
      // Latitude ribbons on a deformed, rotating sphere with depth-weighted points.
      const grad = ctx.createLinearGradient(-r, -r * 0.4, r, r * 0.55)
      const palette = lightMode
        ? ['#ee5118', '#fc7b35', '#ce5297', '#7446ea']
        : ['#ff743e', '#ffaa63', '#f793b4', '#a683ff']
      palette.forEach((color, i) => grad.addColorStop([0, 0.44, 0.72, 1][i], color))
      ctx.fillStyle = grad
      ctx.strokeStyle = grad
      const rows = Math.min(68, Math.floor(r * 0.53)),
        steps = 130
      for (let j = 1; j < rows; j++) {
        const f = (j * PI) / rows,
          S = sin(f),
          B = cos(f)
        ctx.beginPath()
        for (let k = 0; k <= steps; k++) {
          const a = (k * TAU) / steps + t * 0.31 + f * 0.94 + index * 0.92,
            Z = S * sin(a),
            rho =
              r *
              (0.946 +
                0.052 * sin(a * 4 + t * 1.48 + f * 5 + index * 2) +
                0.026 * cos(a * 6 - f * 9 - t * 0.63) +
                0.024 * sin(3 * a + f * 2 - t * 2)),
            x = rho * S * cos(a),
            y = rho * (B * 0.897 + Z * 0.442),
            sz = 0.85 + (Z + 1) * 0.56
          ctx.lineTo(x, y)
          if (k % 2 === 0) {
            ctx.globalAlpha = (Z > 0 ? 0.82 : 0.25) * (j % 3 ? 1 : 0.83)
            ctx.fillRect(x, y, sz, sz)
          }
        }
        ctx.closePath()
        ctx.globalAlpha = j % 6 ? 0.285 : 0.61
        ctx.lineWidth = j % 6 ? 0.66 : 1
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      for (let [a, b, z] of sparks) {
        const s = a + t * (0.1 + b * 0.18),
          radius = r * (0.78 + 0.41 * z + 0.042 * sin(t * 1.25 + a * 4))
        ctx.fillStyle = (cos(s) > 0 ? '#c4adff' : '#ffaf72') + (b > 0.82 ? 'ee' : '79')
        ctx.fillRect(cos(s) * radius, sin(s) * radius, 1.65 * b, 1.65 * b)
      }
      ctx.restore()
    }

    function draw() {
      ctx.clearRect(0, 0, W, H)
      ctx.save()
      ctx.globalCompositeOperation = lightMode ? 'source-over' : 'lighter'
      for (const [a, b, z] of stars) {
        ctx.fillStyle =
          (lightMode ? 'rgba(127,122,185,' : 'rgba(255,219,208,') +
          (0.26 + 0.21 * sin(t * z * 2 + a * 160)) +
          ')'
        ctx.fillRect(a * W, b * H, 1.75 * z, 1.75 * z)
      }
      glow(X - R * 0.34, Y - R * 0.18, R * 1.56, '#ff532a', lightMode ? 0.17 : 0.285)
      glow(X + R * 0.44, Y + 0.15 * R, R * 1.37, '#9255fd', lightMode ? 0.17 : 0.22)
      for (let i = 0; i < arms.length; i++) stream(i)
      connector(true)
      connector(false)
      orbitalRings()
      globe()
      const [start, end] = links.skill
      ctx.beginPath()
      ctx.setLineDash([2, 4])
      ctx.moveTo(...start)
      ctx.lineTo(...end)
      line(1.4, lightMode ? '#189882' : '#8cd9c9bb')
      ctx.setLineDash([])
      traffic(
        'skill',
        (u) => [start[0] + (end[0] - start[0]) * u, start[1] + (end[1] - start[1]) * u],
        lightMode ? '#149d88' : mint,
      )
      ctx.restore()
    }
    // Demo: one batch is ingested, analyzed, executed and reviewed for reusable experience.
    const labels = ['采集', '分析', '执行', '进化'],
      hues = [hot, blue, iris, mint]
    const titles = index
      ? [
          '复核接口测试报告',
          '整理构建失败原因',
          '生成版本变更摘要',
          '汇总合并请求',
          '检查发布清单',
          '整理待修复缺陷',
          '归档回归测试结果',
          '提取代码评审意见',
          '整理技术文档',
          '生成迭代周报',
        ]
      : [
          '整理接口联调记录',
          '汇总本周提交记录',
          '生成工作日报草稿',
          '归纳浏览器调研资料',
          '提取会议行动项',
          '整理回归测试清单',
          '汇总项目讨论进展',
          '归档代码审查结论',
          '提炼常用命令',
          '更新今日工作时间线',
        ]
    let serial = 0
    function makeTask(title, s, src, extra = {}) {
      return { id: ++serial, title, s, src: src % sources.length, stamp: clock(), born: Date.now(), ...extra }
    }
    const statusIndex = {
      pending: 0,
      approved: 1,
      waiting_hitl: 2,
      running: 3,
      succeeded: 4,
      failed: 5,
      rejected: 6,
      cancelled: 7,
    }
    const tasks = state.tasks
      .filter((t) => t.loopId === config.id)
      .map((t) =>
        makeTask(esc(t.name), statusIndex[t.status], config.sourceIds.indexOf(t.sourceId), {
          record: t.id,
          note: esc(t.note || t.name),
          reason: esc(t.reason || t.note || t.name),
          approved: t.status === 'approved',
          ic: t.ic || 'file',
        }),
      )
    const rejected = ['已拒绝', 'x', red, 'rejected']
    const byState = (i) => tasks.filter((q) => q.s === i)
    const total = () => sources.reduce((a, s) => a + s[3], 0)
    // JSONL >= SQLite >= consumed. Only a successful analysis advances each Loop cursor.
    const counters = sources.map((s) => ({
      get stored() {
        return storedTotals.get(s)
      },
      consumed: config.cursors[s[5]] || 0,
    }))
    const backlog = (i) => sources[i][3] - counters[i].consumed
    const stored = () => counters.reduce((a, c) => a + c.stored, 0)
    const analyzed = () => counters.reduce((a, c) => a + c.consumed, 0)
    const work = [0, 0, 0]
    let learned = config.learned,
      filter = -1,
      visibleEvents = 2,
      round = 0,
      events = [],
      eventNo = 0
    const experience = [
      '优先按项目归纳工作记录',
      '合并同一会话中的重复待办',
      '周报保留验证结果和后续安排',
      '评审结论关联原始提交',
      '待办保留明确的负责人',
      '同一主题的连续补充合并处理',
    ]
    function log(kind, message, key, src = -1, age = 0) {
      const time = clock(new Date(Date.now() - age * 1000))
      events.unshift({
        id: ++eventNo,
        time,
        kind,
        message,
        key,
        src,
        actor: ['Receiver', 'Claude Code', 'Codex', 'Claude Code'][kind],
      })
      if (events.length > 500) events.pop()
    }
    for (const e of state.events.slice().reverse()) {
      const i = config.sourceIds.indexOf(e.sourceId)
      if (i >= 0) {
        log(0, esc(e.name), 'src' + i, i)
        events[0].time = clock(new Date(e.created))
      }
    }
    for (const entry of state.logs
      .filter((l) => l.loopId === config.id)
      .slice(0, 8)
      .reverse()) {
      log(2, esc(entry.name) + ' · ' + esc(entry.action), 'dispatch')
      events[0].time = clock(new Date(entry.time))
      events[0].actor = 'OkLoop'
    }
    // Seed the preview, then append the actual batch sizes and cumulative totals.
    const history = live
      ? config.charts
      : metrics.map((_, i) =>
          Array.from({ length: 32 }, (v, k) => {
            if (i < 2) return Math.round(11 + 7 * sin(k * 0.61 + i * 2) + rnd() * 15 + k * 0.26)
            const count = i === 2 ? byState(3).length : learned
            const elapsed = 31 - k
            const baseline = elapsed * (i === 2 ? 0.72 : 0.26),
              swing = i === 2 ? 2.6 : 1.1
            return count - Math.floor(baseline + swing * Math.sin(elapsed * 0.225) * (index ? -1 : 1))
          }),
        )
    function chart(i, v) {
      const a = history[i]
      if (v !== undefined) {
        a.shift()
        a.push(v)
      }
      const max = Math.max(...a, 1),
        min = i < 2 ? 0 : Math.min(...a) - 1,
        pts = a.map((n, k) => [k * (150 / (a.length - 1)), 48 - ((n - min) / (max - min)) * 44])
      let d = 'M' + pts[0].join(',')
      for (let k = 1; k < pts.length; k++) {
        const [x, y] = pts[k],
          prev = pts[k - 1]
        d += ' C' + (prev[0] + 1.6) + ',' + prev[1] + ' ' + (x - 1.6) + ',' + y + ' ' + x + ',' + y
      }
      const [fill, edge] = all('.spark')[i].querySelectorAll('path')
      const svg = edge.ownerSVGElement
      svg.setAttribute('aria-hidden', 'true')
      const label = ['每批采集量', '每轮分析量', '累计完成任务', '累计沉淀经验'][i]
      svg.closest('button').title = live
        ? ['按小时入库', '按小时分析', '按小时执行成功', '按小时写入经验'][i] + ' · 最近 24 小时'
        : label + ' · 最近 ' + a.length + ' 次记录'
      fill.setAttribute('d', d + 'V52H0Z')
      edge.setAttribute('d', d)
    }
    metrics.forEach((_, i) => chart(i))
    const eventsHTML = (list) =>
      list
        .map(
          (e) =>
            '<button class="line" data-open="event' +
            e.id +
            '"><time>' +
            e.time +
            '</time>' +
            badge(labels[e.kind], hues[e.kind]) +
            '<span class="eventText">' +
            e.message +
            '</span><span class="agent">' +
            e.actor +
            '</span></button>',
        )
        .join('') ||
      (live ? '<div class="empty">暂无运行记录</div>' : '<div class="empty">等待下一条模拟记录</div>')
    const activity = () => events.filter((e) => filter === -1 || e.kind === filter)
    let previousRows = null
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    function refreshLog() {
      const feed = $('#events')
      const list = activity().slice(0, visibleEvents)
      // Live row numbers change on every insertion. Track the underlying record instead.
      const keys = list.map((e) => e.entry?.id ?? e.id)
      const html = eventsHTML(list)
      if (previousRows?.html === html && previousRows.keys[0] === keys[0]) return
      const arrived = previousRows && keys.length && !previousRows.keys.includes(keys[0])
      const retained = arrived ? keys.indexOf(previousRows.keys[0]) : -1
      previousRows = { html, keys }
      feed.innerHTML = html
      if (!arrived || reducedMotion.matches || stage.hidden || document.hidden) return
      const rows = feed.querySelectorAll('.line')
      rows[0].animate([{ opacity: 0, transform: 'translateY(-7px)' }, { opacity: 1, transform: 'none' }],
        { duration: 350, easing: 'ease' })
      // Slide the retained rows only when one new item pushed them down.
      if (retained === 1) {
        const shift = rows[0].offsetTop - rows[1].offsetTop
        for (let i = 1; i < rows.length; i++)
          rows[i].animate([{ transform: 'translateY(' + shift + 'px)' }, { transform: 'none' }],
            { duration: 300, easing: 'cubic-bezier(.22,.7,.3,1)' })
      }
    }
    const tabs = $('.filters')
    const tabIcons = ['activity', 'inbox', 'scan', 'bolt', 'spark']
    tabs.innerHTML = ['全部', ...labels]
      .map((s, k) => '<button data-filter="' + (k - 1) + '">' + icon(tabIcons[k]) + s + '</button>')
      .join('')
    // 选中背景是一块独立滑块：切换时滑到目标标签，滑块内有流光和扫光
    const ink = document.createElement('span')
    ink.className = 'filterInk'
    ink.setAttribute('aria-hidden', 'true')
    tabs.prepend(ink)
    const placeInk = (instant) => {
      const b = tabs.querySelector('button.chosen')
      if (!b || !b.offsetWidth) return
      if (instant) ink.classList.add('still')
      ink.style.width = b.offsetWidth + 'px'
      ink.style.transform = 'translateX(' + b.offsetLeft + 'px)'
      if (instant) requestAnimationFrame(() => ink.classList.remove('still'))
    }
    new ResizeObserver(() => placeInk(true)).observe(tabs)
    function selectFilter(f) {
      if (filter !== f) previousRows = null
      const moved = filter !== f
      filter = f
      for (const tab of tabs.querySelectorAll('button')) {
        const chosen = Number(tab.dataset.filter) === f
        tab.classList.toggle('chosen', chosen)
        tab.setAttribute('aria-pressed', String(chosen))
      }
      placeInk(false)
      if (moved) {
        ink.classList.remove('flash')
        void ink.offsetWidth
        ink.classList.add('flash')
      }
      refreshLog()
    }
    selectFilter(-1)
    const counterFrames = new WeakMap()
    function flip(el, value) {
      const target = Number(value)
      if (!el || !Number.isFinite(target)) return
      const str = fmt(target)
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      const previous = el.dataset.value || ''
      if (previous === str) return
      const before = Number((previous || '0').replace(/,/g, ''))
      const distance = Number.isFinite(before) ? Math.abs(target - before) : 0
      const duration =
        Math.max(280, Math.min(1100, 360 + distance * 14)) / Math.max(rate || 1, 0.25)
      const frame = counterFrames.get(el)
      if (frame) clearTimeout(frame)
      el.classList.add('odometer')
      el.classList.remove('flipValue', 'turning')
      const chars = [...str]
      let nodes = [...el.children]
      const mismatch =
        !nodes.length ||
        nodes.length !== chars.length ||
        nodes.some((node, index) => {
          const digit = /\d/.test(chars[index])
          return digit ? !node.classList.contains('odoDigit') : node.textContent !== chars[index]
        })
      if (mismatch) {
        el.textContent = ''
        for (const ch of chars) {
          if (/\d/.test(ch)) {
            const digit = document.createElement('span')
            digit.className = 'odoDigit'
            const strip = document.createElement('span')
            strip.className = 'odoStrip'
            for (let n = 0; n < 10; n++) {
              const item = document.createElement('i')
              item.textContent = String(n)
              strip.appendChild(item)
            }
            digit.appendChild(strip)
            el.appendChild(digit)
          } else {
            const sep = document.createElement('span')
            sep.className = 'odoSep'
            sep.textContent = ch
            el.appendChild(sep)
          }
        }
        nodes = [...el.children]
      }
      el.dataset.value = str
      chars.forEach((ch, index) => {
        if (!/\d/.test(ch)) return
        const strip = nodes[index].firstElementChild
        const next = Number(ch)
        if (reduced || !previous) {
          strip.style.transition = 'none'
          strip.style.transform = 'translate3d(0,' + -next * 10 + '%,0)'
          strip.dataset.digit = String(next)
          return
        }
        const current = Number((strip.dataset.digit || '0').replace(/\D/g, '')) || 0
        if (current === next) {
          strip.style.transition = 'none'
          strip.style.transform = 'translate3d(0,' + -next * 10 + '%,0)'
          strip.dataset.digit = String(next)
          return
        }
        strip.style.transition = 'none'
        strip.style.transform = 'translate3d(0,' + -current * 10 + '%,0)'
        void strip.offsetWidth
        strip.style.transition = 'transform ' + duration + 'ms cubic-bezier(.18,.9,.22,1)'
        strip.style.transform = 'translate3d(0,' + -next * 10 + '%,0)'
        strip.dataset.digit = String(next)
      })
      if (!reduced && previous) {
        el.classList.add('odoPulse')
        const pulse = window.setTimeout(() => el.classList.remove('odoPulse'), duration + 40)
        counterFrames.set(el, pulse)
      }
    }
    function phaseState(i) {
      return work[i] ? '忙 · ' + fmt(work[i]) + [' 条', ' 项', ' 条'][i] : '闲'
    }
    function updateQueue() {
      const ids = [...group(true), ...group(false)],
        bars = $('#bars')
      const queued = total() - analyzed()
      flip($('#queued'), queued)
      if (bars.dataset.order !== ids.join()) {
        bars.dataset.order = ids.join()
        bars.innerHTML = ids
          .map(
            (i) =>
              '<button data-open="src' +
              i +
              '" style="--col:' +
              sources[i][2] +
              '"><span></span><i></i>' +
              icon(sources[i][1]) +
              '</button>',
          )
          .join('')
      }
      const peak = Math.max(1, ...ids.map(backlog))
      ids.forEach((i, k) => {
        const button = bars.children[k],
          count = backlog(i)
        const label = sources[i][0] + ' · 积压 ' + fmt(count) + ' 条'
        button.title = label
        button.setAttribute('aria-label', label)
        button.firstElementChild.textContent = fmt(count)
        button.children[1].style.height = 'max(2px, ' + (count / peak) * 45 + '%)'
        button.classList.toggle('zero', !count)
      })
    }
    function updateCounts() {
      const nodes = inputs.querySelectorAll('.node')
      slots.forEach((ids, k) => {
        const node = nodes[k],
          written = ids.reduce((n, i) => n + sources[i][3], 0)
        const used = ids.reduce((n, i) => n + counters[i].consumed, 0)
        flip(node.querySelector('.written'), written)
        flip(node.querySelector('.consumed'), used)
        flip(node.querySelector('.backlog b'), written - used)
        node.querySelector('.backlog').classList.toggle('clear', written === used)
        node.classList.toggle(
          'lit',
          packets.some(
            (p) => p.path === 'in' && p.born + p.duration > t && ids.some((i) => p.volumes.has(i)),
          ),
        )
      })
    }
    // Counters and packets share the same snapshot. The first paint never replays old work.
    let snapshot = null
    const outputStates = [
      ['pending'],
      ['approved'],
      ['waiting_hitl'],
      ['running'],
      ['succeeded'],
      ['failed'],
      ['rejected'],
      ['cancelled'],
    ]
    const outputCount = (row, i) => outputStates[i].reduce((n, key) => n + (row.statuses[key] || 0), 0)
    let fedRun = null
    // One dot per event, spread over a duration that grows with the batch size.
    const feedTime = (n) => Math.min(6, 1.2 + n * 0.12)
    function sync(row) {
      const previous = snapshot
      snapshot = row
      const volumes = new Map()
      let consumed = 0
      row.inputs.forEach((source, i) => {
        const old = previous?.inputs[i]
        if (old && source.total > old.total) volumes.set(i, source.total - old.total)
        if (old) consumed += Math.max(0, source.consumed - old.consumed)
        sources[i][3] = source.total
        storedTotals.set(sources[i], source.total)
        counters[i].consumed = source.consumed
      })
      const animated = !paused && !reduced.matches
      if (animated && volumes.size) packets.push({ path: 'in', volumes, duration: 1.6, born: t })
      // Analysis takes the batch from storage when the phase starts, so animate ingest -> analyze then.
      const analysis = row.stages[0] || {},
        backlog = row.inputs.reduce((n, s) => n + Math.max(0, s.total - s.consumed), 0),
        inFlight = Math.min(backlog, row.nextBatch ?? backlog)
      if (analysis.status === 'running' && animated && inFlight > 0) {
        if (fedRun !== analysis.started) {
          fedRun = analysis.started
          pulse('ingest', inFlight, feedTime(inFlight), 0, true)
        }
      }
      if (animated && consumed) {
        const fed = fedRun && fedRun === analysis.started
        if (!fed) pulse('ingest', consumed, feedTime(consumed), 0, true)
        pulse('ring0', consumed, 1.6, fed ? 0 : feedTime(consumed))
      }
      if (previous && animated) {
        states.forEach((_, i) => {
          const n = outputCount(row, i) - outputCount(previous, i)
          if (n > 0) {
            pulse('dispatch', n, 0.9)
            pulse('out' + i, n, 1.2, 0.9)
            if (i === 4 || i === 5) pulse('ring1', n, 1.5)
          }
        })
        const n = row.learned - previous.learned
        if (n > 0) {
          pulse('ring2', n, 1.6)
          pulse('skill', n, 1, 1.6)
          pulseSkill()
        }
      }
      row.stages.forEach((s, i) => (work[i] = s.status === 'running' ? 1 : 0))
      learned = row.learned
      round = row.rounds
      events = row.activity.map((a, i) => {
        const src = row.inputs.findIndex((s) => s.id === a.sourceId)
        const phase = row.stages.findIndex((s) => s.stage === a.stage)
        const status =
          { running: '运行中', failed: '失败', succeeded: '完成', interrupted: '中断' }[a.status] ||
          a.status
        return {
          id: i + 1,
          time: clock(new Date(a.at)),
          kind: phase + 1,
          entry: a,
          message:
            src >= 0 ? sources[src][0] + ' · ' + esc(a.title) : phases[phase][0] + ' · ' + esc(status),
          actor: src >= 0 ? 'Receiver' : 'OkLoop',
        }
      })
      row.charts.forEach((values, i) => {
        history[i] = values
        chart(i)
      })
      refresh()
      updateRound()
    }
    function refresh() {
      updateCounts()
      updateQueue()
      phases.forEach(([n], i) => {
        const el = $('#phase' + i)
        el.classList.toggle('lit', work[i] > 0)
        const load = el.querySelector('.load'),
          busy = work[i] > 0
        const status =
          busy && live ? '处理中' : busy ? '处理中 ' + fmt(work[i]) + [' 条', ' 项', ' 条'][i] : '休息中'
        if (load.title !== status) {
          load.title = status
          el.setAttribute('aria-label', phases[i][0] + ' · ' + status)
          load.innerHTML = busy
            ? '<svg aria-hidden="true" viewBox="0 0 24 24" style="stroke-width:3"><path d="M12 3a9 9 0 1 1-9 9"/><circle cx="6" cy="5" r="1.5" fill="currentColor"/></svg>' +
              (live ? '' : fmt(work[i]))
            : icon('moon')
        }
      })
      states.forEach((s, i) => {
        if (live) {
          flip($('#out' + i + ' .qty'), outputCount(snapshot, i))
          const latest = outputStates[i]
            .map((k) => snapshot.latest[k])
            .filter(Boolean)
            .sort((a, b) => b.updated - a.updated)[0]
          $('#out' + i + ' small').textContent = latest?.title || '暂无任务'
          return
        }
        const list = byState(i).sort((a, b) => b.stamp.localeCompare(a.stamp))
        flip($('#out' + i + ' .qty'), list.length)
        $('#out' + i + ' small').textContent = list[0]?.title || '暂无任务'
      })
      ;[total(), analyzed(), live ? outputCount(snapshot, 4) : byState(4).length, learned].forEach(
        (v, i) => flip($('#num' + i), v),
      )
      refreshLog()
    }
    const lit = new Map()
    if (live) sync(config)
    else refresh()
    function light(key, seconds = 0.72) {
      const el = $('#' + key)
      el.classList.add('lit')
      lit.set(el, t + seconds)
    }
    let batch = null,
      step = 0,
      deadline = config.offset,
      forced = false,
      queued = false
    function pulseSkill() {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        $('#skill').animate(
          [{ boxShadow: '0 0 26px #55dabb90', background: lightMode ? '#c8f3e6' : '#233e3a' }, {}],
          { duration: 1200 / rate },
        )
    }
    // Durations are in simulation seconds. All movement is emitted by a batch transition.
    const periods = [1.35, 1.35, 2.2, 1.45, 2.1, 2.1, 1.05]
    // Remaining time is measured in simulation seconds, so pausing freezes the clock too.
    function updateRound() {
      if (live) {
        const busy = work.findIndex(Boolean)
        $('#roundNo').textContent = '已分析 ' + fmt(round) + ' 轮'
        $('#roundState').textContent =
          busy >= 0
            ? phases[busy][0] + '中'
            : snapshot.enabled
              ? '自动运行'
              : '仅手动'
        $('#roundNext').textContent = ''
        return
      }
      const stageNames = ['本轮完成', '采集中', '入库中', '分析中', '分发中', '执行中', '进化中']
      const remaining =
        Math.max(0, deadline - t) +
        (step ? periods.slice(step, queued ? -1 : undefined).reduce((a, b) => a + b, 0) : 0)
      const fields = [
        ['roundNo', '第 ' + fmt(Math.max(1, round + (step ? 1 : 0))) + ' 轮'],
        [
          'roundState',
          !config.enabled ? '已停用' : paused ? '已暂停' : !step && !round ? '准备中' : stageNames[step],
        ],
        ['roundNext', !config.enabled ? '—' : '下轮 ' + Math.ceil(remaining) + ' 秒'],
      ]
      for (const [key, value] of fields) {
        const node = $('#' + key)
        if (node.textContent !== value) node.textContent = value
      }
    }
    function receive(entries, commit, duration) {
      const volumes = new Map()
      for (const [s, n] of entries) {
        const i = sources.indexOf(s)
        if (i < 0) continue
        volumes.set(i, n)
        log(0, s[0] + (commit ? ' · 增量入库 ' : ' · 写入 JSONL ') + n + ' 条', 'src' + i, i)
      }
      if (!volumes.size) return
      if (!commit) {
        packets.push({ path: 'in', volumes, duration, born: t })
        chart(
          0,
          [...volumes.values()].reduce((a, b) => a + b, 0),
        )
      }
      refresh()
    }
    function simulate() {
      const duration = periods[step]
      if (step === 0) {
        const i = (round + 1) % sources.length
        const inputs = sources.flatMap((s, k) => {
          if (!s[7].enabled || hasIssue(k) || (!forced && k !== i && k !== (i + 3) % sources.length))
            return []
          return [[s, 3 + Math.floor(rnd() * 23)]]
        })
        batch = { i, inputs }
        publish(inputs, false, duration)
      } else if (step === 1) {
        publish(batch.inputs, true, duration)
        // Snapshot this read so later arrivals cannot advance the cursor prematurely.
        batch.read = counters.map((c, k) =>
          sources[k][7].enabled ? Math.min(config.limit, c.stored - c.consumed) : 0,
        )
        if (!batch.read[batch.i]) batch.i = batch.read.findIndex(Boolean)
        batch.size = batch.read.reduce((a, b) => a + b, 0)
        pulse('ingest', batch.size, duration, 0, true)
      } else if (step === 2) {
        work[0] = batch.size
        pulse('ring0', work[0], duration)
      } else if (step === 3) {
        const { i, read, size } = batch
        read.forEach((n, k) => (counters[k].consumed += n))
        work[0] = 0
        chart(1, size)
        if (size) {
          const title = titles[round % titles.length],
            q = makeTask(title, 0, i)
          tasks.unshift(q)
          batch.task = q
          log(1, '消费 ' + size + ' 条事件，生成任务「' + title + '」', 'task' + q.id, i)
          routeTask(0)
        }
      } else if (step === 4) {
        const q = forced
          ? batch.task
          : byState(0)
              .filter((t) => !t.record)
              .at(-1)
        batch.running = q
        if (q) {
          q.s = 3
          q.stamp = clock()
          log(2, '开始执行 · ' + q.title, 'task' + q.id, q.src)
          work[1] = byState(3).length
          pulse('ring1', work[1], duration)
          routeTask(3)
        }
      } else if (step === 5) {
        const q = batch.running
        if (q) {
          q.s = 4
          q.stamp = clock()
          if (q.ic === 'book') {
            learned++
            skillLogs.unshift(q.note)
            pulseSkill()
          }
          log(2, '执行完成 · ' + q.title, 'task' + q.id, q.src)
          routeTask(4)
        }
        work[1] = 0
        chart(2, byState(4).length)
        work[2] = batch.size + (q ? 1 : 0)
        pulse('ring2', work[2], duration)
      } else {
        const fact = experience[Math.floor(round / 3) % experience.length]
        const accepted = work[2] > 0 && round % 3 === 2
        if (accepted) {
          learned++
          skillLogs.unshift(fact)
          pulseSkill()
          pulse('skill', 1, duration)
          log(3, '已复核并写入个人 Skill · ' + fact, 'skill', batch.i)
        } else if (work[2])
          log(3, (round % 3 ? '复核候选经验 · ' : '发现候选经验 · ') + fact, 'phase2', batch.i)
        work[2] = 0
        chart(3, learned)
        round++
        if (forced) {
          forced = false
          finishRun()
        }
      }
      refresh()
      if (current()?.owner === index && drawer.open && current().id === 'db') directory()
      if (current()?.owner === index && drawer.open && /^(src|phase|loop)/.test(current().id)) {
        const focus = document.activeElement.dataset.open
        detail.innerHTML = view(current().id)
        if (focus) detail.querySelector('[data-open="' + focus + '"]')?.focus({ preventScroll: true })
      }
      deadline = t + duration
      step = (step + 1) % periods.length
      if (step === 0 && queued) {
        queued = false
        forced = true
        deadline = t
      }
    }
    function routeTask(status) {
      pulse('dispatch', 1, 0.65)
      pulse('out' + status, 1, 0.75, 0.65)
    }
    function run() {
      if (!config.enabled) {
        finishRun()
        return
      }
      if (step === 0) {
        forced = true
        deadline = t
      } else queued = true
    }
    let inView = true
    const visibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
    })
    visibility.observe(canvas)
    function tick(delta) {
      if (!live && !config.enabled) return
      t += delta
      if (!live) {
        if (t >= deadline) simulate()
        updateRound()
      }
      for (let [el, end] of lit)
        if (t > end) {
          el.classList.remove('lit')
          lit.delete(el)
        }
      for (const p of packets)
        if (!p.lit && p.path.startsWith('out') && t - p.born >= p.duration - 0.06) {
          light(p.path)
          p.lit = true
        }
      if (packets.some((q) => q.path === 'in' && t - q.born >= q.duration)) updateCounts()
      packets = packets.filter((q) => t - q.born < q.duration)
      if (rotation && pageCount > 1) {
        if (stage.hidden || drawer.open || inputs.querySelector('.node:hover,.node:focus-visible'))
          rotateAt += delta
        else if (t >= rotateAt) changePage(1)
      }
      if (!stage.hidden && inView) draw()
    }
    const title = (n, d = '') => '<h2>' + n + '</h2><p>' + d + '</p>'
    const sub = (n) => '<h3>' + n + '</h3>'
    const field = (k, v) => '<div class="sideRow"><span>' + k + '</span><b>' + v + '</b></div>'
    const link = (id, n, d, i, c, v = '') =>
      '<button data-open="' +
      id +
      '" class="sideRow">' +
      box(i, c) +
      '<div class="copy"><b>' +
      n +
      '</b><small>' +
      d +
      '</small></div>' +
      v +
      icon('right') +
      '</button>'
    const note = (s) => '<p class="note">' + s + '</p>'
    const phaseLink = (i) =>
      link(
        'phase' + i,
        '0' + (i + 1) + ' · ' + phases[i][0],
        config.agent + ' · ' + phaseState(i),
        phases[i][1],
        phases[i][2],
      )
    const skillLink = () =>
      link('skill', config.skill, '个人 Skill · 已沉淀 ' + learned + ' 条经验', 'book', mint)
    const sourceLink = (i) =>
      i < 0
        ? note('未关联数据源')
        : link(
            'src' + i,
            sources[i][0],
            'JSONL ' + fmt(sources[i][3]) + ' · 已消费 ' + fmt(counters[i].consumed),
            sources[i][1],
            sources[i][2],
            badge('积压 ' + fmt(backlog(i)), backlog(i) ? hot : mint),
          )
    function sideEvents(test) {
      return sub('最近动态') + eventsHTML(events.filter(test).slice(0, 5))
    }
    const taskOpt = (q) =>
      link(
        'task' + q.id,
        q.title,
        '#' + q.id + ' · ' + (sources[q.src]?.[0] || '手工任务') + ' · ' + q.stamp,
        q.ic || 'file',
        (states[q.s] || rejected)[2],
      )
    function track(steps, color) {
      return (
        '<ol class="steps" style="--col:' +
        color +
        '">' +
        steps
          .map(
            (s, i) =>
              '<li style="--i:' + i + '"><span class="mono">0' + (i + 1) + '</span>' + s + '</li>',
          )
          .join('') +
        '</ol>'
      )
    }
    const skillLogs = config.learned
      ? [
          '按业务域合并同类消息',
          '归档经验时附上验证日期',
          '工作摘要保留原始事件链接',
          '日报按项目合并重复记录',
          '结论优先，简洁列出验证依据',
        ]
      : []
    function view(id) {
      const idx = Number(id.match(/\d+$/)?.[0])
      if (id === 'history')
        return (
          title(
            '实时动态 · ' + (labels[filter] || '全部'),
            name + ' · 最近 ' + activity().length + ' 条记录',
          ) + eventsHTML(activity())
        )
      if (id === 'loop')
        return (
          title(
            name,
            '从 ' + sources.length + ' 路工作事件识别待办，执行任务，再把验证过的经验写回个人 Skill。',
          ) +
          field('模拟状态', paused ? '已暂停' : '运行中') +
          field('本次演示已完成', round + ' 轮') +
          sub('处理阶段') +
          phases.map((_, i) => phaseLink(i)).join('') +
          sub('共享上下文') +
          skillLink() +
          sub('输入与输出') +
          link('db', '数据源', sources.length + ' 个文件数据源', 'db', hot) +
          link('dispatch', '任务中心', '查看任务和人工确认', 'split', iris)
        )
      if (id === 'db')
        return (
          '<div class="flex"><h2>数据源 · ' +
          sources.length +
          '</h2><select class="push" id="manageLoop" aria-label="选择要管理的 Loop">' +
          configs
            .map(
              (c, i) =>
                '<option value="' +
                i +
                '" ' +
                (index === i ? 'selected' : '') +
                '>' +
                c.name +
                '</option>',
            )
            .join('') +
          '</select></div>' +
          '<button class="tool" data-admin="sources">管理数据源</button><p>用上下箭头调整该 Loop 的显示顺序。最多置顶 3 个数据源，翻页时保留。置顶和未置顶的数据源分别排序。</p>' +
          '<input class="sourceSearch" type="search" placeholder="搜索数据源名称或标识" aria-label="搜索数据源"><div id="directoryTotals"></div><div id="directory"></div>'
        )
      if (id.startsWith('src')) {
        const [n, ic, c, count, m, slug, desc] = sources[idx]
        return (
          title(n, sources[idx][7].mode === 'push' ? 'HTTP Push' : '文件增量采集') +
          field('JSONL 累计', fmt(count) + ' 条') +
          field('Loop 已消费', fmt(counters[idx].consumed) + ' 条') +
          field('积压', fmt(backlog(idx)) + ' 条') +
          field('其中待入库', fmt(count - counters[idx].stored) + ' 条') +
          field('其中已入库待分析', fmt(counters[idx].stored - counters[idx].consumed) + ' 条') +
          field('数据格式', sources[idx][7].format) +
          field(
            '采集状态',
            !sources[idx][7].enabled ? '已暂停' : hasIssue(idx) ? '归档文件暂不可用' : '模拟',
          ) +
          sub('接入配置') +
          note(sources[idx][7].mode === 'push' ? '/api/datasource/otel/' + slug : desc) +
          '<div class="adminTools"><button class="tool" data-admin="sources">管理数据源</button><button class="tool" data-admin="schedules">定时任务</button></div>' +
          phaseLink(0) +
          sideEvents((e) => e.src === idx)
        )
      }
      if (id.startsWith('phase')) {
        const [n, ic, c, agent, desc, steps] = phases[idx]
        return (
          title('0' + (idx + 1) + ' · ' + n, desc) +
          field('阶段状态', phaseState(idx)) +
          field('本机 Agent', config.agent) +
          field('触发条件', ['有未分析事件', '有待执行或已批准任务', '有新的经验依据'][idx]) +
          [
            field('已消费', fmt(analyzed()) + ' 条') +
              field('已入库待分析', fmt(stored() - analyzed()) + ' 条') +
              field('单轮上限', '每个数据源 ' + config.limit + ' 条'),
            field('正在执行', byState(1).length + ' 项') + field('已完成', byState(3).length + ' 项'),
            field('已沉淀', learned + ' 条') + field('更新目标', config.skill),
          ][idx] +
          sub('阶段步骤') +
          track(steps, c) +
          sub('个人 Skill') +
          skillLink() +
          sideEvents((e) => e.kind === idx + 1) +
          sub('下一阶段') +
          phaseLink((idx + 1) % 3)
        )
      }
      if (id === 'skill')
        return (
          title(config.skill, '分析和执行阶段读取该目录，自进化阶段把验证过的经验写回同一个目录。') +
          sub('个人 Skill 路径') +
          note(esc(config.skillRecord.path)) +
          '<button class="tool" data-admin="skills">配置个人 Skill</button>' +
          field('入口文件', 'SKILL.md') +
          field('只读保护', esc(config.skillRecord.protectedFiles)) +
          field('已沉淀经验', learned + ' 条') +
          sub('近期沉淀') +
          skillLogs
            .slice(0, 5)
            .map((s, i) => field('0' + (i + 1), s))
            .join('') +
          sub('更新来源') +
          phaseLink(2) +
          sideEvents((e) => e.kind === 3)
        )
      if (id === 'dispatch')
        return (
          title('任务中心', '审批和重试会保存。动画中临时生成的任务仅用于演示。') +
          states
            .map(([n, ic, c, d], i) => link('out' + i, n, d, ic, c, fmt(byState(i).length)))
            .join('') +
          sub('执行阶段') +
          phaseLink(1) +
          sideEvents((e) => e.kind === 2)
        )
      if (id.startsWith('out')) {
        const list = byState(idx)
        return (
          title(states[idx][0] + ' · ' + list.length + ' 项', states[idx][3]) +
          (list.map(taskOpt).join('') || '<div class="empty">当前没有此类任务</div>')
        )
      }
      if (id.startsWith('task')) {
        const q = tasks.find((q) => q.id === idx)
        if (!q) return title('记录已过期')
        const s = states[q.s] || rejected
        return (
          title(q.title, '任务 ' + (q.record || '#' + q.id) + ' · ' + q.stamp) +
          field('任务状态', badge(q.approved && q.s === 0 ? '已通过，等待执行' : s[0], s[2])) +
          field('执行 Agent', config.agent) +
          (q.s === 2
            ? sub('需要你确认') +
              note(q.note) +
              '<p>仅模拟审批，页面不会发送消息、修改文件或写入日历。</p><div class="actions"><button class="tool primary" data-action="approve">通过并排队</button><button class="tool" data-action="reject">拒绝</button></div>'
            : q.s === 4
              ? note(q.reason) +
                '<div class="actions"><button class="tool primary" data-action="retry">模拟重试</button></div>'
              : q.s === 3
                ? note('已完成模拟执行，执行结果已交给进化阶段评估。')
                : q.s === 5
                  ? note('已拒绝这项操作，不会进入执行队列。')
                  : note(q.s === 0 ? '等待下一轮执行。' : '已加载个人 Skill，正在处理任务。')) +
          sub('任务流程') +
          track(
            [
              '识别待办',
              q.approved
                ? '审批通过'
                : q.s === 2
                  ? '等待人工确认'
                  : q.s === 5
                    ? '审批拒绝'
                    : '执行权限检查',
              ...([2, 5].includes(q.s) ? [] : [s[0]]),
            ],
            s[2],
          ) +
          sub('来源与执行') +
          sourceLink(q.src) +
          phaseLink(1) +
          sideEvents((e) => e.key === id)
        )
      }
      if (id.startsWith('event')) {
        const e = events.find((v) => v.id === idx)
        if (!e) return title('记录已过期', '演示仅保留最近 500 条记录。')
        return (
          title(labels[e.kind] + '记录', e.time + ' · ' + e.actor) +
          note(e.message) +
          sub('事件来源') +
          (e.src >= 0 ? sourceLink(e.src) : '') +
          (e.kind ? phaseLink(e.kind - 1) : '') +
          (e.key.startsWith('task')
            ? sub('对应任务') + taskOpt(tasks.find((q) => q.id === Number(e.key.slice(4))))
            : '') +
          (e.kind === 3 ? skillLink() : '')
        )
      }
      return title(name)
    }
    let directoryHTML
    function directory() {
      const input = detail.querySelector('.sourceSearch')
      if (current()?.owner !== index || !input) return
      const query = input.value.trim().toLowerCase()
      const pinnedIds = group(true),
        regularIds = group(false)
      const ids = [...pinnedIds, ...regularIds].filter((i) =>
        (sources[i][0] + ' ' + sourceKey(i)).toLowerCase().includes(query),
      )
      const grouped = new Set(hiddenSources)
      const selected = detail.querySelector('#directory')
      const list =
        ids
          .map((i) => {
            const pinned = pins.has(i),
              s = sources[i],
              peers = pinned ? pinnedIds : regularIds
            const status =
              (grouped.has(i) ? '已聚合 · ' : '') +
              (hasIssue(i) ? '<span class="warnText">归档异常 · </span>' : '')
            const arrow = (delta, label) =>
              '<button data-index="' +
              i +
              '" data-move="' +
              delta +
              '" aria-label="' +
              label +
              s[0] +
              '" title="' +
              (query ? '清空搜索后排序' : label) +
              '" ' +
              (query || peers[peers.indexOf(i) + delta] === undefined ? 'disabled' : '') +
              '>' +
              icon('down') +
              '</button>'
            return (
              '<div class="sourceItem">' +
              link(
                'src' + i,
                s[0],
                status + 'JSONL ' + fmt(s[3]) + ' · 已消费 ' + fmt(counters[i].consumed),
                s[1],
                s[2],
                badge('积压 ' + fmt(backlog(i)), backlog(i) ? hot : mint),
              ) +
              '<button class="pin" data-pin="' +
              i +
              '" aria-label="' +
              (pinned ? '取消置顶' : '置顶') +
              s[0] +
              '" aria-pressed="' +
              pinned +
              '" title="' +
              (pinned ? '取消置顶' : '置顶') +
              '">' +
              icon('pin') +
              '</button>' +
              '<div class="moveSource">' +
              arrow(-1, '上移') +
              arrow(1, '下移') +
              '</div></div>'
            )
          })
          .join('') || '<p class="empty">没有匹配的数据源</p>'
      detail.querySelector('#directoryTotals').textContent = query
        ? '匹配 ' + ids.length + ' 个数据源 · 清空搜索后可调整顺序'
        : '全部数据源 · JSONL ' +
          fmt(total()) +
          ' · 已入库 ' +
          fmt(stored()) +
          ' · 已消费 ' +
          fmt(analyzed()) +
          ' · 积压 ' +
          fmt(total() - analyzed())
      if (selected.childElementCount && directoryHTML === list) return
      const focus = document.activeElement.dataset
      selected.innerHTML = list
      directoryHTML = list
      if (focus.pin)
        selected.querySelector('[data-pin="' + focus.pin + '"]')?.focus({ preventScroll: true })
      if (focus.move) {
        const target = selected.querySelector(
          '[data-index="' + focus.index + '"][data-move="' + focus.move + '"]',
        )
        ;(target?.disabled ? target.parentElement.querySelector(':enabled') : target)?.focus({
          preventScroll: true,
        })
      }
    }
    function applyOrder(i) {
      OkAdmin.commit([
        {
          resource: 'loops',
          action: 'update',
          id: config.id,
          data: { sourceIds: order.map(sourceKey), pins: [...pins].map(sourceKey) },
        },
      ]).catch((e) => {
        OkAdmin.error(e)
        location.reload()
      })
      page = pins.has(i) ? 0 : Math.floor(group(false).indexOf(i) / (capacity - pins.size))
      rotateAt = t + 10
      measure()
      directory()
      detail
        .querySelector('[data-pin="' + i + '"]')
        ?.closest('.sourceItem')
        .scrollIntoView({ block: 'nearest' })
    }
    function moveSource(i, delta) {
      const peers = group(pins.has(i)),
        other = peers[peers.indexOf(i) + delta]
      if (other === undefined) return
      const a = order.indexOf(i),
        b = order.indexOf(other)
      ;[order[a], order[b]] = [order[b], order[a]]
      applyOrder(i)
    }
    function pin(i) {
      if (pins.has(i)) pins.delete(i)
      else if (pins.size < 3) pins.add(i)
      else {
        detail.querySelector('#directoryTotals').textContent =
          '每个 Loop 最多置顶 3 个数据源，请先取消一项置顶。'
        return
      }
      applyOrder(i)
    }
    async function act(action, target) {
      const key = target ? 'task' + target.id : current().id,
        q = target || tasks.find((item) => key === 'task' + item.id)
      if (!q || ![2, 4].includes(q.s)) return
      if (q.record && action !== 'done') {
        try {
          await OkAdmin.commit([{ resource: 'tasks', action, id: q.record }])
        } catch (e) {
          OkAdmin.error(e)
          return
        }
      }
      q.approved = action === 'approve'
      q.s = action === 'reject' ? 6 : action === 'approve' ? 1 : action === 'done' ? 4 : 0
      q.stamp = clock()
      if (q.s === 0 || q.s === 1) {
        tasks.splice(tasks.indexOf(q), 1)
        tasks.push(q)
      }
      const msg = { approve: '已通过并排队', reject: '已拒绝', retry: '已重新排队', done: '人工已处理' }[action]
      log(2, msg + ' · ' + q.title, key, q.src)
      events[0].actor = '人工操作'
      refresh()
      updateInbox()
      if (target) {
        pulse('out' + q.s, 1)
        return
      }
      if (stack.at(-2)?.id === 'out2') goBack()
      else {
        drawer.close()
        toast('模拟任务' + msg)
      }
      pulse('out' + q.s, 1)
      light('out' + q.s)
    }
    return {
      root,
      stage,
      measure,
      tick,
      view,
      receive,
      act,
      pin,
      moveSource,
      run,
      directory,
      selectFilter,
      updateRound,
      sync,
      openLive: (key) =>
        monitor.openNode(
          { ...snapshot, name: state.loops[index].name },
          key,
          key.startsWith('event') ? events[Number(key.slice(5)) - 1]?.entry : null,
        ),
      snapshot: () => ({
        id: config.id,
        name: state.loops[index].name,
        visible: !stage.hidden,
        paused: paused || !config.enabled,
        round,
        phase: $('#roundState').textContent,
        work,
        learned,
        sources: order.map((i) => ({
          id: sourceKey(i),
          count: sources[i][3],
          stored: counters[i].stored,
          consumed: counters[i].consumed,
          pinned: pins.has(i),
        })),
        tasks: tasks.map((q) => ({
          id: q.record || 'preview-' + q.id,
          title: q.title,
          status: (states[q.s] || rejected)[3],
        })),
        activity: events.slice(0, 25),
        history,
        experience: skillLogs.slice(0, 10),
      }),
      approvals: () => byState(2).map((q) => link('task' + q.id, q.title, q.reason, q.ic, amber)),
      approvalItems: () => byState(2),
      approve: (q, action) => act(action, q),
      render() {
        if (!stage.hidden) draw()
      },
    }
  }

  controllers.push(...configs.map(createLoop))
  function updateInbox() {
    if (location.protocol !== 'file:') return
    const count = controllers.reduce((n, c) => n + c.approvals().length, 0)
    $('#inbox b').textContent = count
    $('#inbox b').hidden = !count
  }
  updateInbox()
  let sourceCount = initial?.sources.length || 0,
    eventCount = initial?.events || 0
  let refreshSetupCounts
  if (!controllers.length) {
    $('.viewPicker').style.display = 'none'
    $('#run').disabled = $('#pause').disabled = true
    if (live) {
      workspace.innerHTML = `<section class="setupGuide" aria-label="本机配置指引">
        <div class="setupHeading"><div class="setupMeter"><b>0 / 4</b></div>
          <div><small>本机监控 · 初始配置</small><h2>创建你的第一个 Loop</h2>
          <p>点击下方步骤完成配置。创建 Loop 后，这里会显示实时数据流。</p></div>
        </div>
        <div class="setupSteps"></div>
        <p class="setupSummary" role="status"></p>
      </section>`
      const steps = [
        ['agents', 'robot', '本机 Agent', '选择已登录的 Codex 或 Claude Code。'],
        ['skills', 'book', '个人 Skill', '关联已有 SKILL.md，或新建技能目录。'],
        ['sources', 'db', '数据源', '读取 JSONL 文件或接收 HTTP 推送。'],
        ['loops', 'activity', '创建 Loop', '绑定前三项，配置分析、执行和进化。'],
      ]
      for (const [key, glyph, title, hint] of steps) {
        const step = document.createElement('button')
        if (key === 'agents') step.onclick = () => $('#agentsBtn').click()
        else step.dataset.admin = key
        step.setAttribute('aria-haspopup', 'dialog')
        step.innerHTML =
          '<span class="setupIcon">' +
          icon(glyph) +
          '</span><strong>' +
          title +
          icon('upRight') +
          '</strong><span>' +
          hint +
          '</span><small>待配置</small>'
        $('.setupSteps').append(step)
      }
      let revision = 0
      const refreshSetup = async () => {
        const current = ++revision
        try {
          const [agents, skills] = await monitor.setupCounts()
          if (current !== revision) return
          const counts = [agents, skills, sourceCount, 0]
          const done = counts.filter(Boolean).length
          $('.setupMeter b').textContent = done + ' / 4'
          $('.setupMeter').style.setProperty('--done', done * 25 + '%')
          const next = counts.indexOf(0)
          all('.setupSteps button').forEach((button, i) => {
            button.classList.toggle('ready', counts[i] > 0)
            button.classList.toggle('next', i === next)
            button.querySelector('small').textContent = counts[i]
              ? '已配置 · ' + counts[i]
              : i === next
                ? '下一步'
                : '待配置'
          })
          $('.setupSummary').textContent = sourceCount
            ? '已入库 ' + eventCount + ' 条事件 · 创建 Loop 后即可开始分析'
            : '已有采集脚本？直接接入落盘文件，无需重复配置定时任务。'
        } catch {
          $('.setupSummary').textContent = '暂时无法读取配置进度，请检查本机连接。'
        }
      }
      refreshSetupCounts = refreshSetup
      refreshSetup()
    } else workspace.innerHTML = '<button class="tool primary" data-admin="loops">创建 Loop</button>'
  }
  window.addEventListener('okloop-detail', (e) => {
    if (drawer.open) drawer.close()
    if (!controllers.length && e.detail === 'db') {
      toast('请先创建 Loop')
      return
    }
    openDetail(e.detail)
  })
  const picker = $('.viewPicker'),
    menu = $('#loopMenu'),
    viewButton = $('#view')
  const selectionKey = live ? 'monitorLoops' : 'visibleLoops'
  const savedLoops = loadPreference(selectionKey)
  const selectedLoops = new Set(
    configs.flatMap((c, i) =>
      !Array.isArray(savedLoops) || savedLoops.includes(live ? c.id : c.name) ? [i] : [],
    ),
  )
  function selectAll() {
    configs.forEach((_, i) => selectedLoops.add(i))
  }
  if (!selectedLoops.size) selectAll()
  $('#loopOptions').innerHTML = configs
    .map((c, i) => '<label><input type="checkbox" value="' + i + '">' + c.name + '</label>')
    .join('')
  const updateImpact=mountImpact(monitor?.call,live,()=>configs.filter((_,i)=>selectedLoops.has(i)))
  function showSelection() {
    updateImpact()
    const count = selectedLoops.size,
      full = count === configs.length
    multi = count > 1
    const first = configs.findIndex((_, i) => selectedLoops.has(i))
    const label = full ? '全部 Loop' : multi ? '已选 ' + count + ' 个' : state.loops[first].name
    viewButton.querySelector('span').textContent = label
    viewButton.setAttribute('aria-label', '选择展示的 Loop，当前为' + label)
    $('#selectAll').disabled = full
    all('#loopOptions input').forEach((input, i) => {
      input.checked = selectedLoops.has(i)
      input.disabled = input.checked && !multi
    })
    workspace.classList.toggle('dual', multi)
    if (!selectedLoops.has(active)) active = first
    controllers.forEach((c, i) => (c.root.hidden = c.stage.hidden = !selectedLoops.has(i)))
    controllers.forEach((c) => c.measure())
    savePreference(
      selectionKey,
      full ? null : [...selectedLoops].map((i) => (live ? configs[i].id : configs[i].name)),
    )
  }
  function toggleMenu(open) {
    menu.hidden = !open
    viewButton.setAttribute('aria-expanded', String(open))
  }
  viewButton.onclick = () => toggleMenu(menu.hidden)
  $('#loopOptions').onchange = (e) => {
    const i = +e.target.value
    if (e.target.checked) selectedLoops.add(i)
    else if (selectedLoops.size > 1) selectedLoops.delete(i)
    showSelection()
  }
  $('#selectAll').onclick = () => {
    selectAll()
    showSelection()
  }
  document.addEventListener('click', (e) => {
    if (!picker.contains(e.target)) toggleMenu(false)
  })
  document.addEventListener('focusin', (e) => {
    if (!picker.contains(e.target)) toggleMenu(false)
  })
  picker.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      toggleMenu(false)
      viewButton.focus()
    }
  })
  showSelection()

  function approvalView() {
    let total = 0
    const groups = controllers
      .map((controller, i) => {
        const items = controller.approvals()
        total += items.length
        if (!items.length) return ''
        return (
          '<section class="approvalGroup" data-owner="' +
          i +
          '"><h3>' +
          configs[i].name +
          ' ' +
          badge(items.length + ' 项', amber) +
          '</h3>' +
          items.join('') +
          '</section>'
        )
      })
      .join('')
    return (
      '<h2>待我确认 · ' +
      total +
      ' 项</h2><p>汇总所有 Loop 的待确认任务，包含未在工作台展示的 Loop。</p>' +
      (groups || '<div class="empty">所有待确认任务已处理</div>')
    )
  }
  function openDemoInbox() {
    OkInbox.open({
      load: () =>
        controllers.map((c, owner) => ({
          name: configs[owner].name,
          items: c.approvalItems().map((q) => ({
            id: owner + ':' + q.id,
            q,
            owner,
            title: q.title,
            createdAt: q.born,
            chips: '<span class="eventSource">' + icon(q.ic || 'file') + '<span>模拟任务</span></span>',
            body: '<p>' + (q.reason || '') + '</p><p class="hint">仅模拟审批，页面不会发送消息、修改文件或写入日历。</p>',
          })),
        })),
      act: (item, action) => controllers[item.owner].approve(item.q, action),
      after: updateInbox,
      detail(item) {
        OkInbox.close()
        stack.length = 0
        stack.push({ id: 'task' + item.q.id, owner: item.owner })
        renderDetail()
      },
    })
  }
  // The drawer can navigate to a task in a hidden Loop. Its owner is independent of the summary.
  function openDetail(id, owner = active) {
    if (id === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      controllers.forEach((c) => c.selectFilter(-1))
      return
    }
    if (live) {
      controllers[owner]?.openLive(id)
      return
    }
    if (id === 'out2') {
      if (drawer.open) drawer.close()
      openDemoInbox()
      return
    }
    if (!drawer.open) stack.length = 0
    stack.push({ id, owner })
    renderDetail()
  }
  function renderDetail() {
    const { id, owner } = current(),
      controller = controllers[owner]
    $('.drawerTop .mono').textContent =
      (id === 'out2' ? '全部 Loop' : state.loops[owner]?.name) + ' / 模拟数据'
    detail.innerHTML = id === 'out2' ? approvalView() : controller.view(id)
    if (id === 'db') {
      controller.directory()
      detail.querySelector('.sourceSearch').oninput = controller.directory
      $('#manageLoop').onchange = (e) => {
        current().owner = +e.target.value
        renderDetail()
      }
    }
    $('#back').style.visibility = stack.length > 1 ? 'visible' : 'hidden'
    if (!drawer.open) {
      drawer.showModal()
      document.body.style.overflow = 'hidden'
    }
    drawer.scrollTop = 0
    $('#close').focus({ preventScroll: true })
  }
  function goBack() {
    if (stack.length < 2) return
    stack.pop()
    renderDetail()
  }
  $('#back').onclick = goBack
  $('#close').onclick = () => drawer.close()
  drawer.addEventListener('close', () => {
    if (!drawer.open) {
      stack.length = 0
      document.body.style.overflow = ''
    }
  })
  for (const panel of all('dialog')) {
    const outside = (e) => {
      const r = panel.getBoundingClientRect()
      return (
        e.target === panel &&
        (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom)
      )
    }
    let startedOutside = false
    panel.addEventListener('pointerdown', (e) => {
      startedOutside = outside(e)
    })
    panel.addEventListener('click', (e) => {
      if (startedOutside && outside(e)) panel.close()
      startedOutside = false
    })
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const { open, filter: f, action, pin, move, index } = b.dataset
    const row = b.closest('.loopRow')
    if (row) active = +row.dataset.loop
    if (open) {
      const owner = drawer.contains(b)
        ? Number(b.closest('[data-owner]')?.dataset.owner ?? current().owner)
        : active
      openDetail(open, owner)
    }
    if (f !== undefined) controllers[active].selectFilter(+f)
    if (action) controllers[current().owner].act(action)
    if (pin !== undefined) controllers[current().owner].pin(+pin)
    if (move !== undefined) controllers[current().owner].moveSource(+index, +move)
  })
  function pause(val) {
    paused = val
    document.body.classList.toggle('paused', val)
    $('.status').textContent = live
      ? val
        ? '动画已暂停'
        : '本机实时'
      : val
        ? '模拟已暂停'
        : connected
          ? '模拟运行中（点击左侧进入真实环境）'
          : '模拟运行中'
    $('#pause').innerHTML = icon(val ? 'play' : 'pause') + '<span>' + (val ? '继续' : '暂停') + '</span>'
    $('#pause').setAttribute('aria-label', (val ? '继续' : '暂停') + (live ? '动画' : ''))
    $('#pause').title = live ? '仅控制动画，后台调度保持运行' : ''
    controllers.forEach((c) => c.updateRound())
  }
  $('#pause').onclick = () => pause(!paused)
  let pendingRuns = 0
  function finishRun() {
    if (--pendingRuns) return
    $('#run').disabled = false
    $('#run span').textContent = '运行一轮'
    toast('模拟完成 · 记录已更新')
  }
  $('#run').onclick = () => {
    if (live)
      return monitor.confirmRound(
        configs.filter((_, i) => selectedLoops.has(i)).map((l) => l.id),
        refreshMonitor,
      )
    pause(false)
    const targets = controllers.filter((c, i) => !c.stage.hidden && configs[i].enabled)
    if (!targets.length) {
      toast('当前 Loop 已停用')
      return
    }
    pendingRuns = targets.length
    $('#run').disabled = true
    $('#run span').textContent = '运行中'
    targets.forEach((c) => c.run())
    toast('当前轮结束后，' + targets.length + ' 个 Loop 将各运行一轮')
  }
  pause(matchMedia('(prefers-reduced-motion: reduce)').matches)
  let polling = false
  async function refreshMonitor() {
    if (!live || polling || document.hidden) return
    polling = true
    try {
      const next = await monitor.overview()
      if (topology(next) !== structure) {
        if (!document.querySelector('dialog[open]')) location.reload()
        return
      }
      if (refreshSetupCounts && (sourceCount !== next.sources.length || eventCount !== next.events)) {
        sourceCount = next.sources.length
        eventCount = next.events
        refreshSetupCounts()
      }
      next.loops.forEach((row, i) => controllers[i].sync(row))
      $('.status').textContent = paused ? '动画已暂停' : '本机实时'
    } catch (e) {
      $('.status').textContent = '连接中断'
    } finally {
      polling = false
    }
  }
  if (live) {
    setInterval(refreshMonitor, 2500)
    document.addEventListener('visibilitychange', refreshMonitor)
    $('#admin').addEventListener('close', refreshMonitor)
    window.addEventListener('okloop-stage-start', () => setTimeout(refreshMonitor, 250))
    if (refreshSetupCounts) $('#admin').addEventListener('close', refreshSetupCounts)
  }
  if (connected && !live) {
    const publishLive = () =>
      apiFetch('/api/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: state.revision, loops: controllers.map((c) => c.snapshot()) }),
      }).catch(() => {})
    publishLive()
    setInterval(() => {
      if (!document.hidden) publishLive()
    }, 2500)
  }
  window.addEventListener('resize', () => controllers.forEach((c) => c.measure()))
  let last = 0,
    wall = 0
  function frame(ms) {
    if (ms - last < 1000 / 60 - 1) {
      requestAnimationFrame(frame)
      return
    }
    if (ms - wall > 300 || !wall) {
      const value = clock()
      if ($('#clock').textContent !== value) $('#clock').textContent = value
      wall = ms
    }
    if (!paused) {
      const delta = Math.min(0.1, (ms - last) / 1000) * rate
      controllers.forEach((c) => c.tick(delta))
    }
    last = ms
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
boot().catch((e) => {
  console.error(e)
  $('#workspace').textContent = e.message
})

// Transient input feedback stays separate from the data-driven flow canvas.
function mountEffects() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const colors = ['var(--mint)', 'var(--iris)', 'var(--hot)']
  const active = new Set()
  function spark(host, x, y, color, size, dx, dy, duration, ring = false) {
    if (active.size >= 60) return
    const el = document.createElement('i')
    el.className = ring ? 'feedback ring' : 'feedback'
    el.setAttribute('aria-hidden', 'true')
    Object.assign(el.style, {
      left: x - size / 2 + 'px',
      top: y - size / 2 + 'px',
      width: size + 'px',
      height: size + 'px',
      color,
    })
    host.append(el)
    const animation = el.animate(
      [
        { opacity: 0.95, transform: ring ? 'scale(.12)' : 'scale(1)' },
        { opacity: 0, transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + (ring ? 1 : 0.1) + ')' },
      ],
      { duration, easing: 'cubic-bezier(.18,.62,.32,1)' },
    )
    active.add(animation)
    animation.onfinish = animation.oncancel = () => {
      active.delete(animation)
      el.remove()
    }
  }
  reduced.addEventListener('change', () => {
    if (reduced.matches) for (const animation of active) animation.cancel()
  })
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (reduced.matches || e.button !== 0 || !e.isPrimary) return
      const host = e.target.closest('dialog') || document.body
      const x = e.clientX,
        y = e.clientY
      spark(host, x, y, colors[2], 86, 0, 0, 480, true)
      spark(host, x, y, colors[0], 52, 0, 0, 340, true)
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * i) / 6 + Math.random() * 0.25
        const distance = 22 + Math.random() * 35
        spark(
          host,
          x,
          y,
          colors[i % 3],
          2 + Math.random() * 3,
          Math.cos(angle) * distance,
          Math.sin(angle) * distance,
          360 + Math.random() * 240,
        )
      }
    },
    { capture: true, passive: true },
  )
  const section = document.querySelector('#admin section')
  const observer = new MutationObserver(() => {
    if (reduced.matches || !section.closest('dialog[open]')) return
    section.animate(
      [
        { opacity: 0.35, translate: '10px 0' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 210, easing: 'ease-out' },
    )
  })
  observer.observe(document.querySelector('#admin h2'), { childList: true })
}
