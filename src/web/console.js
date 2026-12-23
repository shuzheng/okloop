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
  function page(title, html = '', render, key) {
    OkAdmin.navigate(title, render, key)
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
      if (!fn || (name === '返回' && !dialog.querySelector('#adminBack').hidden)) continue
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'tool ' + (name === '删除' || name === '拒绝' ? 'danger' : '')
      b.textContent = name
      b.onclick = handle(fn)
      bar.append(b)
    }
    return bar
  }
  function card(title, info, actions, detail = '') {
    const el = document.createElement('article')
    el.innerHTML = '<strong>' + esc(title) + '</strong><p>' + esc(info) + '</p>' + detail
    body.append(el)
    buttons(actions, el)
    return el
  }
  function form(fields, values, submit, label = '保存', parent = body) {
    const f = document.createElement('form')
    const inputs = {}
    for (const [key, title, kind = 'text', fallback = ''] of fields) {
      const value = values[key] ?? fallback
      const l = document.createElement(key === 'icon' ? 'div' : 'label')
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
    save.className = parent === body ? 'tool primary' : 'tool'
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
    parent.append(f)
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
  let sourceMap = new Map()
  async function loadSources() {
    const rows = await call('receiver.list')
    sourceMap = new Map(rows.map((s) => [s.id, s]))
    return rows
  }
  function sourceChip(id) {
    const s = sourceMap.get(id)
    if (!s) return '<span class="eventSource">' + icon('db') + '<span>已删除的数据源</span></span>'
    return '<span class="eventSource">' + sourceGlyph(s.icon) + '<span>' + esc(sourceLabel(s)) + '</span></span>'
  }
  function eventHTML(e) {
    let raw = e.raw_json
    try {
      raw = JSON.stringify(JSON.parse(raw), null, 2)
    } catch {}
    const rows = [
      ['事件 ID', e.id],
      ['来源事件 ID', e.source_event_id],
      ['来源 / 类型', [e.source, e.event_type].filter(Boolean).join(' / ')],
      ['发生时间', date(e.occurred_at)],
      ['入库时间', date(e.ingested_at)],
      ['链接', e.url],
    ]
      .filter(([, v]) => v)
      .map(([k, v]) => '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>')
      .join('')
    return (
      '<section class="taskText">' + sourceChip(e.datasource_id) + '<h4>' + esc(e.title || '事件') + '</h4><p>' + esc(e.content || '') + '</p><dl>' + rows + '</dl></section>' +
      '<details class="taskRecords" open><summary>原始事件 JSON</summary>' + show(raw || '') + '</details>'
    )
  }
  async function inspectEvent(e, back, extra = {}) {
    if (!sourceMap.has(e.datasource_id)) await loadSources()
    page('事件详情', eventHTML(e))
    buttons({ 返回: back, ...extra })
  }
  function inspect(title, data, back) {
    page(title, show(data))
    buttons({ 返回: back })
  }
  // Same switch as scheduled jobs. It updates only its own row, so the list never re-renders.
  function enableSwitch(head, item, name, save, onChange) {
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'jobSwitch'
    toggle.setAttribute('role', 'switch')
    toggle.innerHTML = '<i></i><span></span>'
    const paint = (on) => {
      toggle.setAttribute('aria-checked', String(on))
      toggle.setAttribute('aria-label', (on ? '暂停' : '启动') + name)
      toggle.lastChild.textContent = on ? '运行中' : '已暂停'
    }
    paint(item.enabled)
    toggle.onclick = async () => {
      if (toggle.classList.contains('busy')) return
      const next = !item.enabled
      toggle.classList.add('busy')
      paint(next)
      error.textContent = ''
      try {
        Object.assign(item, await save(next))
        item.enabled = next
      } catch (err) {
        error.textContent = err.message
      } finally {
        toggle.classList.remove('busy')
        paint(item.enabled)
        onChange?.()
      }
    }
    head.classList.add('jobHead')
    head.append(toggle)
    return toggle
  }
  async function sources() {
    const rows = await loadSources()
    page('数据源 · 本机', '<p>文件按完整行增量采集。推送凭证只在生成时显示一次。</p>', sources)
    buttons({
      新建数据源: () => editSource({}),
      跨源检索: () => events(),
      异常记录: async () => inspect('采集异常', await call('receiver.errors'), sources),
    })
    for (const s of rows) {
      const token = async () => {
        if (confirm('原凭证立即失效，确定重置？')) reveal(await call('receiver.rotate', s.id))
      }
      const row = card(
        sourceLabel(s),
        [
          s.mode,
          s.format,
          s.mode === 'pull' ? s.root + '/' + s.pattern : '/api/datasource/otel/' + s.id,
        ].join(' · '),
        {
          事件: () => events(s.id),
          编辑: () => editSource(s),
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
      const title = row.querySelector(':scope > strong')
      title.insertAdjacentHTML('afterbegin', sourceGlyph(s.icon))
      const head = document.createElement('div')
      title.replaceWith(head)
      head.append(title)
      enableSwitch(head, s, s.name, (on) => call('receiver.update', s.id, { enabled: on }))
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
        ['icon', '图标', Object.keys(sourceIcons), 'db'],
        ['enabled', '启用', 'checkbox'],
      ],
      { ...s, name: sourceLabel(s) || '' },
      async (data) => {
        const result = await save('receiver', s, data)
        if (result.token) reveal(result)
        else await sources()
      },
    )
    sourceIconPicker(f.icon)
    f.mode.onchange = () => {
      for (const k of ['root', 'match', 'pattern', 'intervalMs'])
        f[k].parentElement.style.display = f.mode.value === 'pull' ? '' : 'none'
    }
    f.mode.onchange()
  }
  async function events(sourceId, filter = {}) {
    const [rows] = await Promise.all([call('receiver.events', null, { ...filter, sourceId }), loadSources()])
    const back = () => events(sourceId, filter)
    const removeEvent = async (id, row) => {
      await call('receiver.eventDelete', id)
      if (!row?.isConnected) return back()
      row.classList.add('leaving')
      setTimeout(() => row.remove(), 220)
    }
    page('事件检索', sourceId ? '<p class="eventScope">' + sourceChip(sourceId) + '</p>' : '<p class="eventScope">全部数据源</p>', () => events(sourceId, filter), events)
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
    for (const r of rows) {
      const row = card(r.title, date(r.occurred_at) + ' · ' + r.content, {
        详情: async () => {
          inspectEvent(await call('receiver.event', r.id), back, { 删除: () => removeEvent(r.id) })
        },
        删除: () => removeEvent(r.id, row),
      })
      row.querySelector('strong').insertAdjacentHTML('beforebegin', sourceChip(r.datasource_id))
    }
    if (rows.length === 100)
      buttons({ 下一页: () => events(sourceId, { ...filter, before: rows.at(-1).seq }) })
  }
  async function personal() {
    const rows = await call('personal.list')
    page(
      '个人 Skill · 本机',
      '<p>导入已有目录，或在空目录创建 SKILL.md。移除配置保留文件。</p>',
      personal,
    )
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
      () => browse(s),
      browse,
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
      '<p>启用后，有积压的阶段会自动运行。同一 Loop 串行处理，待确认任务获批后才执行。调用 Agent 可能产生费用。</p>',
      flows,
    )
    buttons({ '创建 Loop': () => editFlow({}) }).firstElementChild.classList.add('primary')
    for (const f of items) {
      const actions = {}
      for (const [key, title] of Object.entries(stageNames))
        if (f[key + 'Agent'])
          actions[title] = async () => {
            page(title + '中…', '<p>运行中，离开页面后可在阶段历史查看结果。</p>')
            const opened = OkAdmin.version()
            const pending = call('flow.' + key, f.id)
            window.dispatchEvent(new Event('okloop-stage-start'))
            const r = await pending
            if (dialog.open && opened === OkAdmin.version()) inspect(title + '结果', r, flows)
          }
      const row = document.createElement('article')
      row.className = 'flowCard'
      row.innerHTML = `<div class="flowTitle"><strong>${esc(f.name)}</strong></div>
        <p>${f.sourceIds.length} 个数据源 · 每批 ${f.batch} 条 · ${Object.keys(actions).join(' → ')}</p>`
      enableSwitch(
        row.firstElementChild,
        f,
        f.name,
        (on) => call('flow.update', f.id, { enabled: on }),
        () => window.dispatchEvent(new Event('okloop-stage-start')),
      )
      body.append(row)
      if (Object.keys(actions).length) {
        const stages = buttons(actions, row)
        stages.classList.add('stageActions')
        const glyphs = { 分析: 'scan', 执行: 'bolt', 进化: 'spark' }
        for (const b of stages.children) b.insertAdjacentHTML('afterbegin', icon(glyphs[b.textContent]))
      }
      const links = buttons(
        {
          编辑: () => editFlow(f),
          历史: () => flowHistory(f),
        },
        row,
      )
      links.classList.add('flowLinks')
      const more = document.createElement('details')
      more.innerHTML = '<summary>更多' + icon('down') + '</summary>'
      links.append(more)
      buttons(
        {
          游标: async () => inspect('增量游标', await call('flow.cursors', f.id), flows),
          删除: remove('flow', f, flows),
        },
        more,
      )
    }
  }
  async function flowHistory(f, stage) {
    const rows = await call('flow.history', f.id)
    page(
      f.name + ' · ' + (stageNames[stage] || '阶段') + '历史',
      '',
      () => flowHistory(f, stage),
      flowHistory,
    )
    buttons({ 返回: flows })
    if (!rows.some((row) => !stage || stage === row.stage))
      body.insertAdjacentHTML('beforeend', '<p>暂无阶段记录</p>')
    for (const row of rows) {
      if (stage && stage !== row.stage) continue
      const links = {}
      for (const d of row.detail?.decisions || [])
        for (const id of d.eventIds)
          links['原文 ' + id.slice(-6)] = async () =>
            inspectEvent(await call('receiver.event', id), () => flowHistory(f, stage))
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
      '<p>首次范围仅用于新绑定的数据源。分析 Agent 必选，执行和进化留空时跳过对应阶段。启用后将自动处理已有积压，Agent 会收到事件与个人 Skill 上下文。</p>',
    )
    buttons({ 返回: flows })
    const fields = [
      ['name', '名称'],
      ['sourceIds', '数据源', src.map((s) => [s.id, sourceLabel(s)]), []],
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
      )
    fields.push(['trustExecutor', '信任自定义执行器', 'checkbox'], ['enabled', '启动运行', 'checkbox'])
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
  function stateTag(t) {
    const status = t.uncertain ? 'uncertain' : t.status || 'waiting_hitl'
    const text = t.uncertain ? '需核对' : states[status] || status
    return `<span class="stateTag" data-state="${esc(status)}">${esc(text)}</span>`
  }
  // Keep the original task untouched for editing, approval and execution.
  function taskCopy(content) {
    const raw = content.trim()
    const prefix = raw.match(/^来源[：:][ \t]*([^。；\n]{1,48})[。；\n]+\s*(?=\S)/)
    const source = prefix?.[1].trim()
    const text = source ? raw.slice(prefix[0].length) : raw
    const glyph = /企信|微信|消息/.test(source) ? 'chat' : /GitLab/i.test(source) ? 'git'
      : /邮件/.test(source) ? 'mail' : /告警/.test(source) ? 'activity' : 'db'
    const chip = source
      ? '<span class="eventSource">' + icon(glyph) + '<span>' + esc(source) + '</span></span>'
      : ''
    const split = text.search(/[。\n]/)
    let title = split > 0 ? text.slice(0, split) : text
    const rest = split > 0 ? text.slice(split + 1).trim() : ''
    const scope = title.match(/^(.{0,12}?)\s*([\w.-]+)\s+集群\s*([\w.-]+)\s+命名空间下\s*([\w.-]+)\s+(.+)$/)
    let context = ''
    if (scope) {
      title = scope[1] + scope[5]
      context = '<span class="taskScope">' +
        ['集群', '命名空间', '组件'].map((label, i) =>
          '<span>' + label + ' <code>' + esc(scope[i + 2]) + '</code></span>'
        ).join('') + '</span>'
    }
    const steps = rest.split(/\n+|(?<=[。；])|，(?=确认|提出|核对|检查|验证|修复|排查)/)
      .map((line) => line.trim()).filter(Boolean)
    const notes = steps.length ? '<span class="taskSteps">' + steps.map((line) =>
      '<span>' + esc(line) + '</span>').join('') + '</span>' : ''
    return { chip, body: '<span class="taskTitle">' + esc(title) + '</span>' + context + notes }
  }
  function taskRow(t, back) {
    const row = document.createElement('button')
    row.className = 'taskRow'
    const copy = taskCopy(t.content)
    row.innerHTML = '<span class="taskMeta">' + stateTag(t) + copy.chip + '</span>' +
      '<span class="taskCopy">' + copy.body + '</span>' + icon('right')
    row.title = t.content
    row.onclick = handle(() => taskDetail(t.id, back))
    body.append(row)
  }
  function taskRecords(t) {
    const block = (title, text, fields = {}) => {
      const meta = Object.entries(fields)
        .filter(([, value]) => value)
        .map(([label, value]) => `<dt>${label}</dt><dd>${esc(value)}</dd>`)
        .join('')
      return `<section class="taskText"><h4>${title}</h4><p>${esc(text)}</p>${meta ? '<dl>' + meta + '</dl>' : ''}</section>`
    }
    const group = (
      title,
      items,
    ) => `<details class="taskRecords"><summary>${title} · ${items.length}</summary>
      ${items.join('') || '<p>暂无记录</p>'}</details>`
    return (
      (t.feedback ? block('补充信息', t.feedback) : '') +
      group(
        '事件依据',
        t.events.map(eventHTML),
      ) +
      group(
        '执行记录',
        t.logs.map((log) =>
          block(stateTag(log) + ' ' + date(log.started_at), log.error || log.result || '尚无执行结果', {
            结束时间: log.finished_at && date(log.finished_at),
            日志ID: log.id,
            运行ID: log.agent_run_id,
            会话ID: log.session_id,
          }),
        ),
      )
    )
  }
  function taskEditor(title, value, submit, label) {
    const editor = document.createElement('details')
    editor.className = 'taskEditor'
    editor.innerHTML = '<summary>' + title + icon('down') + '</summary>'
    body.append(editor)
    const fields = form([['text', title, 'area']], { text: value }, submit, label, editor)
    fields.text.required = true
  }
  async function work(waiting = false, offset = 0) {
    const rows = await call(waiting ? 'work.inbox' : 'work.list', null, { offset })
    page(
      waiting ? '待我确认' : '任务中心',
      '<p>按 Loop 分组。已启用且配置执行 Agent 的 Loop 会自动处理已批准任务，运行中断时请先核对外部状态。</p>',
      () => work(waiting, offset),
      'work:' + waiting + ':' + offset,
    )
    buttons({
      [waiting ? '全部任务' : '待我确认']: () => work(!waiting),
      刷新: () => work(waiting, offset),
      操作审计: async () => inspect('操作审计', await call('work.audit'), () => work(waiting, offset)),
    })
    if (!rows.length) body.insertAdjacentHTML('beforeend', '<p>暂无任务</p>')
    for (const group of Object.values(Object.groupBy(rows, (r) => r.loop_id))) {
      body.insertAdjacentHTML(
        'beforeend',
        `<h3 class="taskGroup">${esc(group[0].loopName)}<span>${group.length}</span></h3>`,
      )
      for (const t of group) taskRow(t, () => work(waiting, offset))
    }
    if (rows.length === 100 && !waiting) buttons({ 下一页: () => work(false, offset + 100) })
  }
  async function taskDetail(id, back) {
    const [t] = await Promise.all([call('work.detail', id), loadSources()])
    const copy = taskCopy(t.content)
    page(
      '任务详情',
      `<div class="taskSummary"><span class="taskMeta">${stateTag(t)}${copy.chip}</span><time>${date(t.updated_at)}</time></div>
      <div class="taskBody">${copy.body}</div>` +
        (t.error || t.result
          ? `<div class="taskResult"><b>${t.error ? '异常信息' : '执行结果'}</b><p>${esc(t.error || t.result)}</p></div>`
          : ''),
    )
    const act = (name, data, note) => async () => {
      if (name === 'approve' && t.uncertain && !confirm('已核对外部结果并确认可以继续？')) return
      if (['retry', 'rerun'].includes(name) && !confirm('确认重新执行？请先检查是否已产生外部操作。'))
        return
      // Optional note from the inline field is saved first, so the executor receives it with the approval.
      const text = note?.()?.value.trim()
      if (text) await call('work.supplement', id, { text })
      await call('work.' + name, id, data)
      await badge()
      await back()
    }
    const wait = t.status === 'waiting_hitl',
      editable = wait || ['approved', 'pending'].includes(t.status)
    const controls = buttons({
      返回: back,
      批准: wait && act('approve', { verified: true }, () => note),
      拒绝: wait && act('reject'),
      取消: (editable || t.status === 'running') && act('cancel'),
      重试: t.status === 'failed' && act('retry'),
      重新执行: ['succeeded', 'cancelled', 'rejected'].includes(t.status) && act('rerun'),
    })
    controls.classList.add('taskDecisions')
    let note = null
    for (const b of controls.children) {
      if (b.textContent === '批准') {
        b.classList.add('primary')
        b.insertAdjacentHTML('afterbegin', icon('checkBox'))
        note = document.createElement('input')
        note.type = 'text'
        note.className = 'taskNote'
        note.placeholder = '补充信息'
        note.setAttribute('aria-label', '补充信息，随批准一起提交')
        note.onkeydown = (e) => {
          if (e.key === 'Enter' && !e.isComposing) b.click()
        }
        b.after(note)
      }
      if (b.textContent === '取消') b.classList.add('quietCancel')
    }
    if (editable) taskEditor('修改任务', t.content, (data) => act('edit', data)(), '修改并待审')
    body.insertAdjacentHTML('beforeend', taskRecords(t))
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
      back,
      changes,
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
  // The diagram owns the layout and animation. This drawer only handles live actions.
  const overview = () => call('monitor.overview', null, { workbench: true })
  async function tools(live) {
    return handle(async () => {
      const s = await overview()
      const percent = (n) => (n == null ? '暂无样本' : n + '%')
      page('运行监控', '<p>本机数据 · ' + date(s.now) + '</p>', () => tools(live), tools)
      buttons({
        [live ? '查看演示' : '本机监控']: () => {
          sessionStorage.setItem('okloop.mode', live ? 'demo' : 'live')
          location.reload()
        },
        Playground: routes.play,
        异常记录: routes.errors,
        指标口径: routes.metrics,
      })
      card(
        '任务执行',
        '成功率 ' +
          percent(s.successRate) +
          ' · ' +
          s.success +
          ' / ' +
          s.finished +
          ' 次 · 人工介入率 ' +
          percent(s.interventionRate),
        { 任务中心: () => work() },
      )
      card(
        'Agent 用量',
        '平均耗时 ' +
          (s.usage.avgMs == null ? '不可用' : s.usage.avgMs + ' ms') +
          ' · Token ' +
          (s.usage.tokens ?? '不可用') +
          ' · 有用量记录 ' +
          s.usage.samples +
          ' / ' +
          s.usage.runs +
          ' 次',
        {},
      )
      card(
        '个人 Skill',
        '候选 ' +
          s.evolution.candidates +
          ' · 待审 ' +
          s.evolution.pending +
          ' · 生效变更 ' +
          s.evolution.applied,
        { 查看: personal },
      )
      card('采集事件', s.events + ' 条 · ' + s.sources.length + ' 个数据源', { 跨源检索: () => events() })
    })()
  }
  function openNode(loop, key, entry) {
    handle(async () => {
      if (entry?.sourceId)
        return inspectEvent(await call('receiver.event', entry.id), () => events(entry.sourceId))
      if (entry || key === 'history' || key.startsWith('phase'))
        return flowHistory(loop, entry?.stage || Object.keys(stageNames)[Number(key.slice(5))])
      if (key.startsWith('src')) return events(loop.inputs[Number(key.slice(3))].id)
      if (key === 'db') return sources()
      if (key === 'loop') return flows()
      if (key === 'skill') return changes({ id: loop.skillId, name: loop.skill })
      if (key === 'out2') return work(true)
      const status = ['pending', 'running', 'waiting_hitl', 'succeeded', 'failed'][Number(key.slice(3))]
      const back = async () => {
        const rows = await call('work.list', loop.id, { status })
        if (status === 'pending') rows.push(...(await call('work.list', loop.id, { status: 'approved' })))
        page(
          loop.name + ' · ' + (states[status] || '任务中心'),
          rows.length ? '' : '<p>暂无任务</p>',
          back,
        )
        for (const t of rows) taskRow(t, back)
      }
      return back()
    })()
  }
  function confirmRound(ids, refresh) {
    handle(async () => {
      const selected = (await call('flow.list')).filter((f) => ids.includes(f.id))
      const stages = (f) => Object.keys(stageNames).filter((k) => f[k + 'Agent'])
      page(
        '运行一轮',
        '<p>依次触发以下真实阶段，包括仅手动运行的 Loop。可能调用模型、执行任务及写入个人 Skill。运行后保留原有启用状态。</p>',
      )
      for (const f of selected)
        card(
          f.name,
          stages(f)
            .map((k) => stageNames[k])
            .join(' → '),
          {},
        )
      buttons({
        确认运行:
          selected.length &&
          (async () => {
            const results = []
            const opened = OkAdmin.version()
            // The toolbar button shows a running lap animation for the whole round.
            const runButton = document.querySelector('#run')
            runButton?.classList.add('running')
            try {
              for (const f of selected) {
                const pending = call('flow.round', f.id)
                window.dispatchEvent(new Event('okloop-stage-start'))
                for (const r of await pending)
                  results.push(f.name + ' · ' + stageNames[r.stage] + (r.skipped ? ' · 无增量' : ' · 已结束'))
                await refresh()
              }
            } finally {
              runButton?.classList.remove('running')
            }
            if (dialog.open && opened === OkAdmin.version()) page('运行结果', show(results.join('\n')))
          }),
        取消: () => dialog.close(),
      })
    })()
  }
  routes.metrics = () =>
    page(
      '指标口径',
      '<p>四条折线按小时统计入库事件、分析事件、成功执行和写入经验，最后一格为当前小时。节点上的数字是该 Loop 的当前总量，经验按关联 Skill 统计。</p><p>执行成功率 = 成功执行记录 ÷ 成功与失败记录之和。人工介入率 = 有人工任务操作的任务数 ÷ 全部任务数。</p><p>Agent 耗时取已结束且有耗时的运行均值。Token 仅累计返回用量的调用。没有样本时不估算。</p>',
    )
  routes.errors = async () => {
    const rows = await call('monitor.errors')
    page('异常记录', '<p>最近 100 条 · ' + rows.length + ' 条</p>', routes.errors)
    for (const r of rows) card(r.kind, date(r.at), { 详情: () => inspect('异常详情', r, routes.errors) })
  }
  async function playground(filter = {}, preset = {}) {
    const rows = await call('receiver.events', null, filter)
    page(
      'Playground · 隔离回放',
      '<p>在内存里比较同一批事件。规则模式仅识别 包含「词」、排除「词」、人工确认、沉淀「经验」。其他文字不参与判断。可选填两版 decisions JSON 数组，按实际模型输出回放。不会调用模型或工具。</p>',
      () => playground(filter, preset),
      playground,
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
  async function setupCounts() {
    const [agents, skills] = await Promise.all([call('agents'), call('personal.list')])
    return [agents.length, skills.length]
  }
  return { overview, tools, openNode, confirmRound, setupCounts }
}
