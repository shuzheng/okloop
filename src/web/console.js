'use strict'
function mountConsole() {
  if (location.protocol === 'file:') return
  const dialog = document.querySelector('#admin'),
    body = dialog.querySelector('section'),
    error = dialog.querySelector('output')
  const { esc, jsonHTML } = OkAdmin
  const routes = {}
  const date = (ms) => (ms ? new Date(ms).toLocaleString('zh-CN', { hour12: false }) : '—')
  const show = (v) => OkAdmin.pre(v)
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
  function attachTabInk(bar) {
    const ink = document.createElement('span')
    ink.className = 'formTabInk'
    ink.setAttribute('aria-hidden', 'true')
    bar.prepend(ink)
    const place = (instant = false, flash = false) => {
      const b = bar.querySelector("button[aria-selected='true']")
      if (!b || !b.offsetWidth) return
      if (instant) ink.classList.add('still')
      ink.style.width = b.offsetWidth + 'px'
      ink.style.transform = 'translateX(' + b.offsetLeft + 'px)'
      if (instant) requestAnimationFrame(() => ink.classList.remove('still'))
      if (flash) {
        ink.classList.remove('flash')
        void ink.offsetWidth
        ink.classList.add('flash')
      }
    }
    new ResizeObserver(() => place(true, false)).observe(bar)
    return place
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
    function addField(field, holder) {
      if (field.tabs) {
        const bar = document.createElement('div')
        bar.className = 'formTabs'
        bar.setAttribute('role', 'tablist')
        const panels = field.tabs.map((tab, i) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.setAttribute('role', 'tab')
          b.innerHTML = (tab.icon ? icon(tab.icon) : '') + '<span>' + esc(tab.title) + '</span>'
          const panel = document.createElement('div')
          panel.className = 'formPanel'
          panel.setAttribute('role', 'tabpanel')
          if (tab.hint) panel.innerHTML = '<p class="hint">' + esc(tab.hint) + '</p>'
          for (const child of tab.fields) addField(child, panel)
          b.onclick = () => select(i)
          bar.append(b)
          return [b, panel]
        })
        // 选中背景与首页实时动态 Tab 保持一致：独立流光滑块 + 切换扫光 + 内容滑入
        const placeInk = attachTabInk(bar)
        let current = -1
        const select = (i) => {
          if (i === current) return
          const dir = current < 0 ? '' : i > current ? 'next' : 'prev'
          current = i
          panels.forEach(([b, panel], j) => {
            b.setAttribute('aria-selected', String(i === j))
            panel.hidden = i !== j
            if (i === j) {
              panel.dataset.dir = dir
              panel.style.animation = 'none'
              void panel.offsetWidth
              panel.style.animation = ''
            }
          })
          placeInk(!dir, !!dir)
          if (dir) bar.scrollTo({ left: panels[i][0].offsetLeft - bar.clientWidth / 2 + panels[i][0].offsetWidth / 2, behavior: 'smooth' })
        }
        holder.append(bar, ...panels.map(([, panel]) => panel))
        select(0)
        return
      }
      const [key, title, kind = 'text', fallback = ''] = field
      const value = values[key] ?? fallback
      if (kind?.types) {
        const editor = typeEditor(value, kind.types)
        inputs[key] = editor
        holder.append(editor.el)
        return
      }
      if (Array.isArray(kind) && Array.isArray(value)) {
        const pick = multiPick(title, kind, value)
        inputs[key] = pick.input
        holder.append(pick.el)
        return
      }
      const l = document.createElement(key === 'icon' ? 'div' : 'label')
      l.className = 'control'
      l.innerHTML = '<span>' + esc(title) + '</span>'
      const input = document.createElement(
        Array.isArray(kind) ? 'select' : kind === 'area' ? 'textarea' : 'input',
      )
      input.name = key
      if (Array.isArray(kind)) {
        for (const opt of kind) {
          const [v, text] = Array.isArray(opt) ? opt : [opt, opt]
          input.add(new Option(text, v, false, value === v))
        }
      } else if (kind === 'checkbox') {
        input.type = kind
        input.checked = !!value
      } else {
        if (kind === 'area') {
          input.rows = /Prompt$|^prompt$|^taskRules$/.test(key) ? 12 : 4
          if (key === 'taskRules') input.placeholder = RULES_TEMPLATE, input.spellcheck = false
          if (input.rows > 4) input.classList.add('promptArea')
        }
        else input.type = kind
        input.value = value
      }
      inputs[key] = input
      l.append(input)
      holder.append(l)
    }
    for (const field of fields) addField(field, f)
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
  // Same checkbox dropdown as the Loop picker on the workbench header.
  function multiPick(title, kind, value) {
    const el = document.createElement('div')
    el.className = 'control multiPick'
    el.innerHTML =
      '<span>' + esc(title) + '</span><button type="button" class="multiTrigger" aria-expanded="false"><span></span>' +
      icon('down') + '</button><div class="multiMenu" hidden><div class="multiHead"><span>可多选</span>' +
      '<span><button type="button" data-all>全选</button><button type="button" data-none>清空</button></span></div>' +
      '<div class="multiOptions"></div></div>'
    const chosen = new Set(value)
    const list = el.querySelector('.multiOptions'),
      menu = el.querySelector('.multiMenu'),
      trigger = el.querySelector('.multiTrigger')
    const items = kind.map((opt) => (Array.isArray(opt) ? opt : [opt, opt]))
    list.innerHTML = items
      .map(
        ([v, text, glyph]) =>
          '<label><input type="checkbox" value="' + esc(v) + '"' + (chosen.has(v) ? ' checked' : '') + '>' +
          (glyph || '') + '<span>' + esc(text) + '</span></label>',
      )
      .join('') || '<small>暂无可选项</small>'
    const sync = () => {
      const names = items.filter(([v]) => chosen.has(v)).map(([, text]) => text)
      const text = !names.length ? '未选择' : names.length === items.length && items.length > 1
        ? '全部（' + names.length + ' 个）' : names.length <= 2 ? names.join('、') : '已选 ' + names.length + ' 个'
      trigger.firstElementChild.textContent = text
      trigger.classList.toggle('empty', !names.length)
      for (const input of list.querySelectorAll('input')) input.checked = chosen.has(input.value)
    }
    const toggle = (open) => {
      menu.hidden = !open
      trigger.setAttribute('aria-expanded', String(open))
    }
    trigger.onclick = () => toggle(menu.hidden)
    list.onchange = (e) => {
      if (e.target.checked) chosen.add(e.target.value)
      else chosen.delete(e.target.value)
      sync()
    }
    el.querySelector('[data-all]').onclick = () => {
      for (const [v] of items) chosen.add(v)
      sync()
    }
    el.querySelector('[data-none]').onclick = () => {
      chosen.clear()
      sync()
    }
    const outside = (e) => {
      if (!el.isConnected) return document.removeEventListener('pointerdown', outside, true)
      if (!el.contains(e.target)) toggle(false)
    }
    document.addEventListener('pointerdown', outside, true)
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) {
        e.stopPropagation()
        toggle(false)
        trigger.focus()
      }
    })
    sync()
    return {
      el,
      input: {
        multiple: true,
        get selectedOptions() {
          return items.filter(([v]) => chosen.has(v)).map(([v]) => ({ value: v }))
        },
      },
    }
  }
  // Task types for one Loop: what analysis may choose and how execution handles each one.
  function typeEditor(list, agentOptions) {
    const el = document.createElement('div')
    el.className = 'control typeEditor'
    el.innerHTML =
      '<span>任务规则（可选）</span><p class="hint">默认由 Agent 自主分类、选择处理方法，只读执行。可按需为特定场景配置额外权限。设置了规则但未命中的任务先转人工确认。</p><div class="typeList"></div>'
    const holder = el.querySelector('.typeList')
    const pick = (options, current) =>
      options
        .map(([v, t]) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(t)}</option>`)
        .join('')
    function addRow(t = {}) {
      const row = document.createElement('fieldset')
      row.className = 'typeRow'
      row.innerHTML = `<div class="typeGrid">
        <label><span>标识</span><input data-k="key" placeholder="multica_issue" value="${esc(t.key || '')}"></label>
        <label><span>名称</span><input data-k="name" placeholder="创建 Multica issue" value="${esc(t.name || '')}"></label>
        <label><span>执行 Agent</span><select data-k="agentId">${pick([['', '同执行阶段'], ...agentOptions], t.agentId || '')}</select></label>
        <label><span>人工确认</span><select data-k="confirm">${pick([['always', '始终确认'], ['agent', '由分析判断'], ['never', '无需确认']], t.confirm || 'always')}</select></label>
        <label><span>权限</span><select data-k="access">${pick([['none', '无工具'], ['read', '只读'], ['write', '可执行外部操作']], t.access || 'none')}</select></label>
        <label><span>允许的工具</span><input data-k="allowedTools" placeholder="Bash(multica *)，多个用逗号" value="${esc((t.allowedTools || []).join(', '))}"></label>
        <label class="wide"><span>什么时候用</span><input data-k="description" placeholder="有人在群里提需求或报 bug" value="${esc(t.description || '')}"></label>
        <label class="wide"><span>执行规则</span><textarea data-k="prompt" rows="3" placeholder="先查重，再用 multica issue create 创建…">${esc(t.prompt || '')}</textarea></label>
      </div>`
      const drop = document.createElement('button')
      drop.type = 'button'
      drop.className = 'tool typeDrop'
      drop.textContent = '删除类型'
      drop.onclick = () => row.remove()
      row.append(drop)
      holder.append(row)
    }
    for (const t of list || []) addRow(t)
    const more = document.createElement('button')
    more.type = 'button'
    more.className = 'tool'
    more.textContent = '添加任务类型'
    more.onclick = () => addRow()
    el.append(more)
    return {
      el,
      get value() {
        return [...holder.children].map((row) => {
          const t = {}
          for (const input of row.querySelectorAll('[data-k]')) t[input.dataset.k] = input.value.trim()
          t.allowedTools = t.allowedTools ? t.allowedTools.split(/[,，]\s*/).filter(Boolean) : []
          return t
        }).filter((t) => t.key || t.name)
      },
    }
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
    const raw = e.raw_json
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
        ['ownerId', '本人发送者 ID（可选）'],
        ['personalActivity', '仅本人操作日志（非消息源）', 'checkbox'],
        ['role','数据用途',[['active','主动事件 · 触发分析'],['record','工作记录 · 总结与复盘'],['context','辅助上下文 · 仅供检索']]],
        ['format', '格式', ['jsonl', 'json', 'otlp']],
        ['root', '绝对目录'],
        ['match', '路径规则', ['glob', 'regex']],
        ['pattern', '相对路径', 'text', '*.jsonl'],
        ['intervalMs', '周期 ms', 'number', 60000],
        ['order', '显示顺序', 'number', 0],
        ['icon', '图标', Object.keys(sourceIcons), 'db'],
        ['enabled', '启用', 'checkbox'],
      ],
      { role:s.recordOnly?'record':'active', ...s, name: sourceLabel(s) || '' },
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
    const selectedSourceIds = [
      ...new Set(
        (Array.isArray(filter.sourceIds)
          ? filter.sourceIds
          : sourceId
            ? [sourceId]
            : []
        ).filter((s) => typeof s === 'string' && s.trim()),
      ),
    ]
    const selectedTypes = [
      ...new Set(
        (Array.isArray(filter.types) ? filter.types : filter.type ? [filter.type] : []).filter(
          (t) => typeof t === 'string' && t.trim(),
        ),
      ),
    ]
    const queryFilter = {
      ...(filter.q ? { q: filter.q } : {}),
      ...(selectedSourceIds.length ? { sourceIds: selectedSourceIds } : {}),
      ...(selectedTypes.length ? { types: selectedTypes } : {}),
      ...(filter.before ? { before: filter.before } : {}),
    }
    const [rows, typeRows, allSources] = await Promise.all([
      call('receiver.events', null, queryFilter),
      call(
        'receiver.eventTypes',
        null,
        selectedSourceIds.length ? { sourceIds: selectedSourceIds } : {},
      ).catch(() => null),
      loadSources(),
    ])
    const reopen = (next) => events(null, next)
    const back = () => reopen(queryFilter)
    const removeEvent = async (id, row) => {
      await call('receiver.eventDelete', id)
      if (!row?.isConnected) return back()
      row.classList.add('leaving')
      setTimeout(() => row.remove(), 220)
    }
    page('事件检索', '', () => reopen(queryFilter), events)

    // Top scope & summary bar
    const top = document.createElement('div')
    top.className = 'eventTop'
    const scopeHtml =
      selectedSourceIds.length === 1
        ? sourceChip(selectedSourceIds[0])
        : '<span class="eventScopeAll">' +
          (selectedSourceIds.length > 1
            ? '已选 ' + selectedSourceIds.length + ' 个数据源'
            : '全部数据源') +
          '</span>'
    top.innerHTML =
      '<div class="eventScopeRow">' +
      scopeHtml +
      '<span class="eventCount">显示 ' +
      rows.length +
      ' 条' +
      (selectedTypes.length ? ' · 已选 ' + selectedTypes.length + ' 类事件' : '') +
      '</span></div>'
    if (dialog.querySelector('#adminBack').hidden) buttons({ 返回: sources }, top)
    body.append(top)

    // Search & linked multi-select toolbar
    const formEl = document.createElement('form')
    formEl.className = 'eventFilter'
    const rowEl = document.createElement('div')
    rowEl.className = 'eventFilterRow'
    const pickersEl = document.createElement('div')
    pickersEl.className = 'eventFilterPickers'

    const qInput = document.createElement('input')
    qInput.type = 'search'
    qInput.className = 'eventQuery'
    qInput.name = 'q'
    qInput.placeholder = '搜索标题或正文关键词…'
    qInput.value = queryFilter.q || ''

    const chosenSources = new Set(selectedSourceIds)
    const chosenTypes = new Set(selectedTypes)
    const chips = document.createElement('div')
    chips.className = 'eventActiveTypes'

    const openMenus = []
    function closeOtherMenus(except) {
      for (const m of openMenus) if (m !== except) m.close()
    }

    function buildPicker({ label, title, emptyText, chosen, onChange }) {
      const picker = document.createElement('div')
      picker.className = 'typePicker'
      const trigger = document.createElement('button')
      trigger.type = 'button'
      trigger.className = 'typeTrigger'
      trigger.setAttribute('aria-expanded', 'false')
      const menu = document.createElement('div')
      menu.className = 'typeMenu'
      menu.hidden = true

      const menuHead = document.createElement('div')
      menuHead.className = 'typeMenuHead'
      menuHead.innerHTML = '<span>' + esc(title) + '</span>'
      const ops = document.createElement('div')
      ops.className = 'typeMenuOps'
      const selectAllBtn = document.createElement('button')
      selectAllBtn.type = 'button'
      selectAllBtn.textContent = '全选'
      const clearBtn = document.createElement('button')
      clearBtn.type = 'button'
      clearBtn.textContent = '清空'
      ops.append(selectAllBtn, clearBtn)
      menuHead.append(ops)
      menu.append(menuHead)

      const optionsEl = document.createElement('div')
      optionsEl.className = 'typeOptions'
      menu.append(optionsEl)
      picker.append(trigger, menu)

      let items = []
      const close = () => {
        menu.hidden = true
        trigger.setAttribute('aria-expanded', 'false')
      }
      const api = { picker, close, setItems, syncTrigger }
      openMenus.push(api)

      function syncTrigger() {
        const list = [...chosen]
        const labels = list.map((v) => items.find((i) => i.value === v)?.label || v)
        const summary =
          !labels.length ? '全部' : labels.length <= 2 ? labels.join(', ') : '已选 ' + labels.length + ' 项'
        trigger.innerHTML =
          '<span class="typeTriggerText"><span class="typeTriggerLabel">' +
          esc(label) +
          '</span><span class="typeTriggerVal">' +
          esc(summary) +
          '</span></span>' +
          icon('down')
        for (const cb of optionsEl.querySelectorAll('input[type="checkbox"]'))
          cb.checked = chosen.has(cb.value)
      }

      function setItems(nextItems) {
        items = nextItems
        optionsEl.innerHTML = ''
        if (!items.length) {
          optionsEl.innerHTML = '<p class="typeEmpty">' + esc(emptyText) + '</p>'
        } else {
          for (const item of items) {
            const opt = document.createElement('label')
            opt.className = 'typeOption'
            const cb = document.createElement('input')
            cb.type = 'checkbox'
            cb.value = item.value
            cb.checked = chosen.has(item.value)
            cb.onchange = () => {
              if (cb.checked) chosen.add(item.value)
              else chosen.delete(item.value)
              syncTrigger()
              onChange()
            }
            const nameSpan = document.createElement('span')
            nameSpan.className = 'typeOptionName'
            nameSpan.innerHTML = (item.iconHtml || '') + '<span>' + esc(item.label) + '</span>'
            opt.append(cb, nameSpan)
            if (item.count !== undefined) {
              const countEm = document.createElement('em')
              countEm.className = 'typeOptionCount'
              countEm.textContent = String(item.count)
              opt.append(countEm)
            }
            optionsEl.append(opt)
          }
        }
        syncTrigger()
      }

      selectAllBtn.onclick = () => {
        for (const item of items) chosen.add(item.value)
        syncTrigger()
        onChange()
      }
      clearBtn.onclick = () => {
        chosen.clear()
        syncTrigger()
        onChange()
      }
      trigger.onclick = () => {
        const opening = menu.hidden
        closeOtherMenus(api)
        menu.hidden = !opening
        trigger.setAttribute('aria-expanded', String(opening))
      }
      return api
    }

    function toTypeItems(list, fallbackRows = []) {
      const counts = new Map()
      if (Array.isArray(list)) {
        for (const r of list) counts.set(r.type, r.count)
      } else {
        for (const r of fallbackRows) {
          const t = r.event_type || 'event'
          counts.set(t, (counts.get(t) || 0) + 1)
        }
      }
      for (const t of chosenTypes) if (!counts.has(t)) counts.set(t, 0)
      return [...counts.entries()].map(([t, count]) => ({ value: t, label: t, count }))
    }

    function syncChips() {
      const srcList = [...chosenSources]
      const typeList = [...chosenTypes]
      chips.hidden = !srcList.length && !typeList.length
      chips.innerHTML = ''
      for (const sid of srcList) {
        const s = sourceMap.get(sid)
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.className = 'typeChip sourceChipTag'
        chip.innerHTML =
          (s ? sourceGlyph(s.icon) : icon('db')) +
          '<span>' +
          esc(s ? sourceLabel(s) : '已删除的数据源') +
          '</span><span aria-hidden="true">×</span>'
        chip.onclick = () => {
          chosenSources.delete(sid)
          reopen({
            ...(qInput.value.trim() ? { q: qInput.value.trim() } : {}),
            ...(chosenSources.size ? { sourceIds: [...chosenSources] } : {}),
            ...(chosenTypes.size ? { types: [...chosenTypes] } : {}),
          })
        }
        chips.append(chip)
      }
      for (const t of typeList) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.className = 'typeChip'
        chip.innerHTML = '<span>' + esc(t) + '</span><span aria-hidden="true">×</span>'
        chip.onclick = () => {
          chosenTypes.delete(t)
          reopen({
            ...(qInput.value.trim() ? { q: qInput.value.trim() } : {}),
            ...(chosenSources.size ? { sourceIds: [...chosenSources] } : {}),
            ...(chosenTypes.size ? { types: [...chosenTypes] } : {}),
          })
        }
        chips.append(chip)
      }
    }

    let typeReqSeq = 0
    const typePicker = buildPicker({
      label: '事件类型',
      title: '事件类型（可多选）',
      emptyText: '所选数据源暂无事件类型',
      chosen: chosenTypes,
      onChange: syncChips,
    })

    const sourcePicker = buildPicker({
      label: '数据源',
      title: '数据源（可多选）',
      emptyText: '暂无数据源',
      chosen: chosenSources,
      onChange: async () => {
        syncChips()
        const seq = ++typeReqSeq
        const ids = [...chosenSources]
        const nextTypes = await call(
          'receiver.eventTypes',
          null,
          ids.length ? { sourceIds: ids } : {},
        ).catch(() => null)
        if (seq !== typeReqSeq || !typePicker.picker.isConnected) return
        if (Array.isArray(nextTypes)) {
          const valid = new Set(nextTypes.map((r) => r.type))
          for (const t of [...chosenTypes]) if (!valid.has(t)) chosenTypes.delete(t)
          typePicker.setItems(toTypeItems(nextTypes))
          syncChips()
        }
      },
    })

    const sourceItems = allSources.map((s) => ({
      value: s.id,
      label: sourceLabel(s),
      iconHtml: sourceGlyph(s.icon),
    }))
    for (const sid of chosenSources) {
      if (!sourceMap.has(sid))
        sourceItems.push({ value: sid, label: '已删除的数据源', iconHtml: icon('db') })
    }
    sourcePicker.setItems(sourceItems)
    typePicker.setItems(toTypeItems(typeRows, rows))
    syncChips()

    const onOutside = (e) => {
      if (!formEl.isConnected) {
        document.removeEventListener('click', onOutside)
        document.removeEventListener('keydown', onEsc)
        return
      }
      for (const m of openMenus) if (!m.picker.contains(e.target)) m.close()
    }
    const onEsc = (e) => {
      if (!formEl.isConnected) {
        document.removeEventListener('click', onOutside)
        document.removeEventListener('keydown', onEsc)
        return
      }
      if (e.key === 'Escape' && openMenus.some((m) => !m.picker.querySelector('.typeMenu').hidden)) {
        e.stopPropagation()
        closeOtherMenus(null)
      }
    }
    document.addEventListener('click', onOutside)
    document.addEventListener('keydown', onEsc)

    const actionsEl = document.createElement('div')
    actionsEl.className = 'eventFilterActions'
    const searchBtn = document.createElement('button')
    searchBtn.type = 'submit'
    searchBtn.className = 'tool primary'
    searchBtn.textContent = '搜索'
    actionsEl.append(searchBtn)
    if (queryFilter.q || selectedSourceIds.length || selectedTypes.length) {
      const resetBtn = document.createElement('button')
      resetBtn.type = 'button'
      resetBtn.className = 'tool'
      resetBtn.textContent = '重置'
      resetBtn.onclick = handle(() => reopen({}))
      actionsEl.append(resetBtn)
    }

    rowEl.append(qInput, actionsEl)
    pickersEl.append(sourcePicker.picker, typePicker.picker)
    formEl.append(rowEl, pickersEl, chips)
    formEl.onsubmit = handle(async () => {
      closeOtherMenus(null)
      await reopen({
        ...(qInput.value.trim() ? { q: qInput.value.trim() } : {}),
        ...(chosenSources.size ? { sourceIds: [...chosenSources] } : {}),
        ...(chosenTypes.size ? { types: [...chosenTypes] } : {}),
      })
    })
    body.append(formEl)

    // Event list
    const listEl = document.createElement('div')
    listEl.className = 'eventList'
    if (!rows.length) {
      listEl.innerHTML = '<div class="eventEmpty">暂无符合条件的事件</div>'
    } else {
      const showCardSource = selectedSourceIds.length !== 1
      for (const r of rows) {
        const cardEl = document.createElement('article')
        cardEl.className = 'eventCard'
        const openDetail = handle(async () => {
          inspectEvent(await call('receiver.event', r.id), back, { 删除: () => removeEvent(r.id) })
        })
        cardEl.innerHTML =
          '<div class="eventMeta"><div class="eventMetaLeft">' +
          (showCardSource ? sourceChip(r.datasource_id) : '') +
          '<span class="eventTypeTag">' +
          esc(r.event_type || 'event') +
          '</span></div><time class="eventTime">' +
          esc(date(r.occurred_at)) +
          '</time></div>' +
          '<button type="button" class="eventTitle">' +
          esc(r.title || '事件') +
          '</button>' +
          '<p class="eventExcerpt">' +
          esc(r.content || '') +
          '</p>' +
          '<div class="eventCardFoot"></div>'
        cardEl.querySelector('.eventTitle').onclick = openDetail
        buttons(
          {
            详情: async () => {
              inspectEvent(await call('receiver.event', r.id), back, { 删除: () => removeEvent(r.id) })
            },
            删除: () => removeEvent(r.id, cardEl),
          },
          cardEl.querySelector('.eventCardFoot'),
        )
        listEl.append(cardEl)
      }
    }
    body.append(listEl)

    if (rows.length === 100) {
      const pager = document.createElement('div')
      pager.className = 'eventPager'
      buttons({ 加载下一页: () => reopen({ ...queryFilter, before: rows.at(-1).seq }) }, pager)
      body.append(pager)
    }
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
      '<p>启用后，有积压的阶段会自动运行。分析与执行各自空闲时立即接收新工作，待确认任务获批后才执行。调用 Agent 可能产生费用。</p>',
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
      row.innerHTML = `<div class="flowTitle"><strong>${esc(f.name)}</strong>${f.pendingApply ? '<span class="pendingApply" title="当前阶段结束后自动生效，期间不启动新阶段">配置待生效</span>' : ''}</div>
        <p>${f.sourceIds.length} 个数据源 · 按采集批次分析（每轮最多 ${f.analyzeMaxEvents} 条）· ${f.taskTypes?.length ? f.taskTypes.length + ' 种任务类型 · ' : ''}${Object.keys(actions).join(' → ')}</p>`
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
          事项:async()=>{
            const items=await call('items.list',f.id)
            page(f.name+' · 工作事项',items.length?'':'<p>还没有工作事项</p>')
            for(const i of items){
              body.insertAdjacentHTML('beforeend','<article><strong>'+esc(i.title)+'</strong><p>'+esc(i.progress||'')+' · '+esc(i.state)+(i.follow_at?' · '+date(i.follow_at):'')+'</p></article>')
              buttons({时间线:async()=>inspect(i.title,await call('items.detail',i.id),flows),
                跟进:async()=>{const t=prompt('跟进时间，例如 2026-12-31 10:00');if(t){const at=Date.parse(t);if(!Number.isFinite(at))throw Error('时间无效');await call('items.update',i.id,{follow_at:at,state:'waiting'});await flows()}},
                结束:async()=>{await call('items.update',i.id,{state:'done'});await flows()}},body.lastElementChild)
            }
          },
          版本:async()=>{
            const versions=await call('flow.versions',f.id)
            page(f.name+' · 配置版本')
            for(const v of versions){
              body.insertAdjacentHTML('beforeend','<details><summary>'+ (v.created?date(v.created):'升级前配置')+'</summary>'+show(v.config)+'</details>')
              buttons({恢复:async()=>{if(confirm('恢复该版本？已有游标将保留。')){await call('flow.restore',f.id,{version:v.id});await flows()}}},body.lastElementChild)
            }
          },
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
    const nav = { 返回: flows }
    if (f.skillId) nav['Skill 进化审核'] = () => changes({ id: f.skillId, name: f.skill || f.name })
    buttons(nav)
    const back = () => flowHistory(f, stage)
    const filter = document.createElement('div')
    filter.className = 'formTabs runFilter'
    filter.setAttribute('role', 'tablist')
    const list = document.createElement('div')
    list.className = 'runList'
    body.append(filter, list)
    const tabs = [['', '全部'], ...Object.entries(stageNames)]
    let current = null
    const placeInk = attachTabInk(filter)
    const draw = (pick) => {
      const moved = current !== null && current !== pick
      current = pick
      for (const b of filter.querySelectorAll('button')) b.setAttribute('aria-selected', String(b.value === pick))
      placeInk(!moved, moved)
      list.replaceChildren(...rows.filter((row) => !pick || row.stage === pick).map((row) => runCard(row, back)))
      if (!list.children.length) list.innerHTML = '<p class="runEmpty">暂无阶段记录</p>'
    }
    for (const [key, title] of tabs) {
      const b = document.createElement('button')
      b.type = 'button'
      b.value = key
      b.setAttribute('role', 'tab')
      const count = rows.filter((row) => !key || row.stage === key).length
      b.innerHTML = (key ? icon(stageGlyphs[key]) : '') + '<span>' + title + '</span><small>' + count + '</small>'
      b.onclick = () => draw(key)
      filter.append(b)
    }
    draw(stage || '')
  }
  const stageGlyphs = { analyze: 'scan', execute: 'bolt', evolve: 'spark' }
  const runStates = { running: '运行中', succeeded: '成功', failed: '失败', skipped: '已跳过', cancelled: '已取消' }
  const elapsed = (ms) =>
    ms < 1000 ? ms + ' ms' : ms < 60000 ? (ms / 1000).toFixed(1) + ' 秒' : Math.floor(ms / 60000) + ' 分 ' + Math.round((ms % 60000) / 1000) + ' 秒'
  function runStats(row) {
    const d = row.detail || {},
      stats = []
    const add = (label, value) => value != null && value !== '' && stats.push([label, value])
    if (row.stage === 'analyze') {
      add('事件', d.input?.events ?? d.window?.events)
      add('批次', d.input?.batches?.length)
      add('顺延', d.input?.deferred || null)
      add('关联历史', d.recall?.events?.length || null)
      const acts = {}
      for (const x of d.decisions || []) acts[x.action] = (acts[x.action] || 0) + 1
      for (const [k, label] of [['CREATE', '新建'], ['UPDATE', '更新'], ['IGNORE', '忽略']]) add(label, acts[k])
    } else if (row.stage === 'execute') {
      const results = d.results || []
      add('任务', results.length || null)
      const by = {}
      for (const x of results) by[x.status] = (by[x.status] || 0) + 1
      for (const [k, n] of Object.entries(by)) add(states[k] || k, n)
    } else if (row.stage === 'evolve') {
      add('工作事件', d.input?.events)
      add('观察', d.observations)
      add('对话', d.conversations)
      add('Skill 变更', d.patches?.length ?? (d.patch ? 1 : null))
      if (d.patches?.length || d.patch) add('审批', d.approval ? '需确认' : '自动应用')
    }
    return stats
  }
  function runCard(row, back) {
    const el = document.createElement('article')
    el.className = 'runCard'
    el.dataset.state = row.status
    const d = row.detail
    const took = row.ended ? elapsed(row.ended - row.started) : row.status === 'running' ? elapsed(Date.now() - row.started) : ''
    const reason = d?.error || d?.message || d?.reason
    el.innerHTML =
      '<div class="runHead"><span class="runStage">' + icon(stageGlyphs[row.stage] || 'activity') +
      '<strong>' + esc(stageNames[row.stage] || row.stage) + '</strong></span>' +
      '<span class="runState" data-state="' + esc(row.status) + '">' + esc(runStates[row.status] || row.status) + '</span>' +
      '<time>' + esc(date(row.started)) + (took ? '<small>' + (row.status === 'running' ? '已运行 ' : '耗时 ') + esc(took) + '</small>' : '') + '</time></div>'
    if (row.status === 'running')
      el.insertAdjacentHTML('beforeend', '<div class="runProgress"><i></i><span>Agent 正在处理，完成后显示结果</span></div>')
    else if (row.status === 'skipped' && !reason)
      el.insertAdjacentHTML('beforeend', '<p class="runNote">没有需要处理的新工作，本轮跳过</p>')
    if (reason) el.insertAdjacentHTML('beforeend', '<p class="runError">' + esc(String(reason)) + '</p>')
    const stats = runStats(row)
    if (stats.length)
      el.insertAdjacentHTML(
        'beforeend',
        '<dl class="runStats">' + stats.map(([k, v]) => '<div><dt>' + esc(k) + '</dt><dd>' + esc(String(v)) + '</dd></div>').join('') + '</dl>',
      )
    const decisions = d?.decisions || []
    if (decisions.length) {
      const box = document.createElement('div')
      box.className = 'runDecisions'
      for (const x of decisions) {
        const item = document.createElement('details')
        const title = (x.content || x.key || '').split(/[。\n]/)[0]
        item.innerHTML =
          '<summary><span class="actTag" data-act="' + esc(x.action) + '">' + esc(x.action) + '</span><span class="runTitle">' +
          esc(title || x.key || '—') + '</span><small>' + (x.eventIds?.length || 0) + ' 条依据</small>' + icon('down') + '</summary>' +
          (x.reason ? '<p class="runReason">' + esc(x.reason) + '</p>' : '') + '<div class="runEvents"></div>'
        const events = item.querySelector('.runEvents')
        for (const id of x.eventIds || []) {
          const b = document.createElement('button')
          b.type = 'button'
          b.textContent = '原文 ' + id.slice(-6)
          b.onclick = handle(async () => inspectEvent(await call('receiver.event', id), back))
          events.append(b)
        }
        box.append(item)
      }
      el.append(box)
    }
    if (row.stage === 'evolve' && row.status === 'succeeded') {
      const patchItems = d?.patchItems || []
      const lessons = d?.lessons || []
      const patchStates = { pending: '待审批', applied: '已应用', rejected: '已拒绝', rolled_back: '已回滚', writing: '写入中' }
      const lessonStates = { verified: '已验证', candidate: '候选', applied: '已应用', rejected: '已拒绝', forgotten: '已遗忘' }
      if (patchItems.length) {
        const pbox = document.createElement('div')
        pbox.className = 'runPatches'
        for (const p of patchItems) {
          const prow = document.createElement('div')
          prow.className = 'runPatchRow'
          prow.innerHTML =
            '<span class="actTag" data-act="' + (p.status === 'applied' ? 'CREATE' : p.status === 'pending' ? 'UPDATE' : '') + '">' +
            esc(patchStates[p.status] || p.status) + '</span>' +
            '<code class="runPatchFile">' + esc(p.file || 'Skill 变更') + '</code>' +
            '<small>' + (p.count || 0) + ' 条变更</small>'
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'tool' + (p.status === 'pending' ? ' primary' : '')
          btn.textContent = p.status === 'pending' ? '查看差异 / 审批' : '查看差异'
          btn.onclick = handle(async () => {
            const patch = await call('evolution.detail', p.id)
            page('文件变更 · ' + (patchStates[patch.status] || patch.status), show(patch.diff) + show(patch.detail))
            const act = (key) => async () => {
              await call('evolution.' + key, p.id)
              await back()
            }
            buttons({
              返回: back,
              批准: patch.status === 'pending' && act('approve'),
              拒绝: patch.status === 'pending' && act('reject'),
              回滚: patch.status === 'applied' && act('rollback'),
            })
          })
          prow.append(btn)
          pbox.append(prow)
        }
        el.append(pbox)
      }
      if (lessons.length) {
        const lbox = document.createElement('div')
        lbox.className = 'runDecisions runLessons'
        for (const l of lessons) {
          const item = document.createElement('details')
          item.open = lessons.length <= 2
          const tagAct = l.state === 'applied' || l.state === 'verified' ? 'CREATE' : l.state === 'candidate' ? 'UPDATE' : ''
          const shortFile = l.file ? l.file.split('/').slice(-2).join('/') : '待归属'
          item.innerHTML =
            '<summary><span class="actTag" data-act="' + tagAct + '">' + esc(lessonStates[l.state] || l.state) + '</span>' +
            '<span class="runTitle">' + esc(l.topic || '—') + '</span>' +
            '<small>' + esc(shortFile) + '</small>' + icon('down') + '</summary>' +
            '<p class="runReason lessonBody">' + esc(l.body || '') + '</p>' +
            '<div class="lessonMeta">' +
            (l.file ? '<span>目标文件：<code>' + esc(l.file) + (l.heading ? ' · ' + esc(l.heading) : '') + '</code></span>' : '<span>目标文件：未指定（暂留候选）</span>') +
            '<span>依据：' + (l.evidenceCount || 0) + ' 条' + (l.state === 'candidate' ? '（满 2 条独立依据后生成文件变更）' : '') + '</span>' +
            '</div>'
          lbox.append(item)
        }
        el.append(lbox)
      } else if (!patchItems.length) {
        el.insertAdjacentHTML('beforeend', '<p class="runNote">本轮复盘未发现需要沉淀的新经验</p>')
      }
    }
    if (d && !(row.status === 'skipped' && Object.keys(d).length === 1)) {
      const raw = document.createElement('details')
      raw.className = 'runRaw'
      raw.innerHTML = '<summary>' + icon('file') + '<span>原始结果 JSON</span>' + icon('down') + '</summary>'
      raw.addEventListener('toggle', () => {
        if (raw.open && !raw.querySelector('pre'))
          raw.insertAdjacentHTML('beforeend', '<pre class="jsonView">' + jsonHTML(d) + '</pre>')
      })
      el.append(raw)
    }
    return el
  }
  const RULES_TEMPLATE =
    '| 规则 | 什么时候用 | 人工确认 | 权限 | 允许工具 | 执行 Agent | 执行说明 |\n' +
    '|---|---|---|---|---|---|---|\n' +
    '| 资料整理 | 整理纪要、汇总进度、写草稿 | 无需确认 | 无 |  |  |  |\n\n' +
    '人工确认：始终确认 / 由分析判断 / 无需确认。权限：无 / 只读 / 可写。表格外的文字会作为补充说明交给分析和执行。'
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
    const stageFields = (key, label) => [
      [key + 'Agent', label + ' Agent', [['', key === 'analyze' ? '请选择' : '不启用此阶段'], ...options(agents)]],
      [
        key + 'Trigger',
        '触发方式',
        [
          ['auto', key === 'analyze' ? '采集批次完成后' : key === 'execute' ? '有可执行任务时' : '满足触发条件时'],
          ['timer', '定时'],
          ['manual', '只手动运行'],
        ],
        'auto',
      ],
      [key + 'IntervalMs', '定时间隔 ms', 'number', 3600000],
      [key + 'Prompt', label + '提示词', 'area'],
    ]
    const fields = [
      {
        tabs: [
          {
            title: '基础',
            icon: 'dashboard',
            fields: [
              ['name', '名称'],
              ['sourceIds', '数据源', src.map((s) => [s.id, sourceLabel(s), sourceGlyph(s.icon)]), []],
              ['skillId', '个人 Skill', options(skills)],
              [
                'first',
                '首次范围',
                [
                  ['all', '全部'],
                  ['now', '从现在开始'],
                ],
              ],
              ['enabled', '启动运行', 'checkbox'],
            ],
          },
          {
            title: '分析',
            icon: 'scan',
            hint: '读取新采集批次，结合个人 Skill 与相关历史，创建或更新任务。',
            fields: [...stageFields('analyze', '分析'), ['analyzeMaxEvents', '单次分析事件上限', 'number', 200]],
          },
          {
            title: '执行',
            icon: 'bolt',
            hint: '执行待执行和已批准的任务。Agent 留空时跳过本阶段。',
            fields: [
              ...stageFields('execute', '执行'),
              ['requireApproval', '全部任务需审批', 'checkbox', true],
              ['executeRetries', '失败自动重试次数', 'number', 2],
              ['taskRules', '任务规则（Markdown 表格）', 'area', ''],
              ['trustExecutor', '信任自定义执行器', 'checkbox'],
            ],
          },
          {
            title: '自进化',
            icon: 'spark',
            hint: '按个人 Skill 的结构沉淀经验。Agent 留空时跳过本阶段。',
            fields: [
              ...stageFields('evolve', '进化'),
              ['evolveMinEvents', '累计工作事件数', 'number', 10],
              ['evolveMinItems', '累计多少条结果后运行', 'number', 10],
              ['evolveMaxWaitMs', '最长等待 ms', 'number', 86400000],
              ['evolveApproval', '进化需审批（任一层要求即生效）', 'checkbox', true],
            ],
          },
        ],
      },
    ]
    const inputs = form(fields, f, async (data) => {
      const saved = await save('flow', f, data)
      await flows()
      // 运行中保存时，配置先暂存，等当前阶段结束后自动生效，生效后刷新列表
      if (saved?.pendingApply) {
        const opened = OkAdmin.version()
        const poll = async () => {
          if (!dialog.open || opened !== OkAdmin.version()) return
          const s = await call('flow.status', saved.id).catch(() => null)
          if (s?.pendingApply) return setTimeout(poll, 3000)
          if (dialog.open && opened === OkAdmin.version()) flows()
        }
        setTimeout(poll, 3000)
      }
    })
    for (const key of Object.keys(stageNames)) {
      const trigger = inputs[key + 'Trigger'],
        interval = inputs[key + 'IntervalMs'].closest('label')
      const sync = () => (interval.hidden = trigger.value !== 'timer')
      trigger.addEventListener('change', sync)
      sync()
    }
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
    let text = raw
    let source = ''
    let glyph = 'db'
    const prefix = text.match(/^来源[：:][ \t]*([^。；\n]{1,48})[。；\n]+\s*(?=\S)/)
    if (prefix) {
      source = prefix[1].trim()
      text = text.slice(prefix[0].length)
      glyph = /企信|微信|消息/.test(source) ? 'chat' : /GitLab/i.test(source) ? 'git'
        : /邮件/.test(source) ? 'mail' : /告警/.test(source) ? 'activity' : 'db'
    } else {
      const chatGroup = text.match(/^([^\s：:（）()]{1,24})\s*在[「“"]([^」”"\n]{1,36})[」”"]群?[：:]\s*/)
      const chatDirect = !chatGroup && text.match(/^((?:senderId\s*)?[^\s：:（）()]{1,24})\s*[（(](私聊|群聊|机器人|会话[^）)]{0,40})[）)][：:]\s*/)
      if (chatGroup) {
        source = chatGroup[1] + ' · ' + chatGroup[2]
        text = text.slice(chatGroup[0].length)
        glyph = 'chat'
      } else if (chatDirect) {
        const kind = chatDirect[2].startsWith('会话') ? '会话' : chatDirect[2]
        source = chatDirect[1].replace(/^senderId\s+/, '#') + ' · ' + kind
        text = text.slice(chatDirect[0].length)
        glyph = 'chat'
      }
    }
    const chip = source
      ? '<span class="eventSource">' + icon(glyph) + '<span>' + esc(source) + '</span></span>'
      : ''

    // Highlight key anchors (quotes, identifiers, action/risk cues) for fast ADHD scanning.
    const highlight = (s) =>
      esc(s)
        .replace(/([「“][^」”]{1,60}[」”])/g, '<mark class="adhdQuote">$1</mark>')
        .replace(/(`[^`]{1,80}`)/g, (_, m) => '<code>' + m.slice(1, -1) + '</code>')
        .replace(
          /(等我确认|先经我授权|只读排查|只读确认|只读核查|未核实|还没核实|还没看|不要回|不要改|可以关闭|已处理|已人工处理|无需重复)/g,
          '<strong class="adhdCue">$1</strong>',
        )

    const split = text.search(/[。\n]/)
    let title = (split > 0 ? text.slice(0, split) : text).trim()
    let rest = split > 0 ? text.slice(split + 1).trim() : ''
    if (title.length > 52) {
      const cut = title.slice(24).search(/[，；：]/)
      if (cut > 0) {
        const head = title.slice(0, 24 + cut)
        const tail = title.slice(24 + cut + 1).trim()
        title = head
        rest = tail ? tail + (rest ? '\n' + rest : '') : rest
      }
    }
    const scope = title.match(/^(.{0,12}?)\s*([\w.-]+)\s+集群\s*([\w.-]+)\s+命名空间下\s*([\w.-]+)\s+(.+)$/)
    let context = ''
    if (scope) {
      title = scope[1] + scope[5]
      context = '<span class="taskScope">' +
        ['集群', '命名空间', '组件'].map((label, i) =>
          '<span>' + label + ' <code>' + esc(scope[i + 2]) + '</code></span>'
        ).join('') + '</span>'
    }

    // Group remaining text into ADHD-friendly visual chunks: Actions, Warnings/Cues, Background.
    const actions = []
    const warns = []
    const infos = []
    let mode = 'info'
    for (const rawLine of rest.split(/\n+/)) {
      const line = rawLine.trim()
      if (!line) continue
      const secAction = line.match(/^(?:待做|后续要做|要做的事|下一步[^：:]{0,12}|建议)[：:]\s*(.*)$/)
      const secWarn = line.match(/^(?:注意|卡点|风险|待确认|可能有关联[^：:]{0,16}|下面的线索[^：:]{0,16})[：:]\s*(.*)$/)
      const secInfo = line.match(/^(?:背景|新进展[^：:]{0,10}|已经查清的情况|进展)[：:]\s*(.*)$/)
      if (secAction) {
        mode = 'action'
        if (secAction[1].trim()) actions.push(secAction[1].trim())
        continue
      }
      if (secWarn) {
        mode = 'warn'
        if (secWarn[1].trim()) warns.push(secWarn[1].trim())
        continue
      }
      if (secInfo) {
        mode = 'info'
        if (secInfo[1].trim()) infos.push(secInfo[1].trim())
        continue
      }
      const numbered = line.match(/^\d+[.、)）]\s*(.+)$/)
      if (numbered) {
        actions.push(numbered[1].trim())
        mode = 'action'
        continue
      }
      const bulleted = line.match(/^[-*•]\s*(.+)$/)
      if (bulleted) {
        ;(mode === 'action' ? actions : mode === 'warn' ? warns : infos).push(bulleted[1].trim())
        continue
      }
      if (/(?:还没看|还没核实|未核实|不能排除|先等我确认|回复企信前|要我确认)/.test(line)) {
        warns.push(line)
      } else if (mode === 'action') {
        actions.push(line)
      } else if (mode === 'warn') {
        warns.push(line)
      } else {
        infos.push(line)
      }
    }

    const renderBlock = (cls, label, items, ordered = false) => {
      if (!items.length) return ''
      const renderItems = (list, start = 0) =>
        list
          .map((item, idx) =>
            ordered
              ? '<div class="adhdStep"><em class="adhdNum">' + (start + idx + 1) + '</em><span>' + highlight(item) + '</span></div>'
              : '<div class="adhdPoint"><span>' + highlight(item) + '</span></div>',
          )
          .join('')
      const fold = !ordered && items.length > 2
      const headItems = fold ? items.slice(0, 2) : items
      const tailItems = fold ? items.slice(2) : []
      return (
        '<div class="adhdBlock ' + cls + '">' +
        '<div class="adhdLabel">' + label + '</div>' +
        '<div class="adhdItems">' + renderItems(headItems) + '</div>' +
        (tailItems.length
          ? '<details class="adhdMore"><summary>展开其余 ' + tailItems.length + ' 条背景</summary><div class="adhdItems">' +
            renderItems(tailItems) + '</div></details>'
          : '') +
        '</div>'
      )
    }

    const blocks =
      renderBlock('isAction', '⚡ 批准后做什么', actions, true) +
      renderBlock('isWarn', '⚠️ 注意 / 未核实', warns, false) +
      renderBlock('isInfo', '📌 发生了什么', infos, false)
    const notes = blocks ? '<div class="adhdBlocks">' + blocks + '</div>' : ''
    return { chip, body: '<span class="taskTitle">' + esc(title) + '</span>' + context + notes }
  }
  function taskRow(t, back) {
    const row = document.createElement('button')
    row.className = 'taskRow'
    const copy = taskCopy(t.content)
    const type = t.task_type ? '<span class="typeTag">' + esc(t.task_type.replace(/^(auto:)+/, '')) + '</span>' : ''
    row.innerHTML = '<span class="taskMeta">' + stateTag(t) + type + copy.chip + '</span>' +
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
    // Already handled by a person: the note field doubles as what was done.
    const done = async () => {
      await call('work.done', id, { text: note?.value.trim() || '' })
      await badge()
      await back()
    }
    const wait = t.status === 'waiting_hitl',
      editable = wait || ['approved', 'pending'].includes(t.status)
    const controls = buttons({
      返回: back,
      '授权本次操作': wait && t.risk && (async()=>{
        if(confirm('仅允许以下操作一次，5 分钟内有效\n'+t.risk.operation)) await act('authorize',{requestId:t.risk.id})()
      }),
      批准: wait && !t.risk && act('approve', { verified: true }, () => note),
      我已处理: ['waiting_hitl', 'pending', 'approved', 'failed'].includes(t.status) && done,
      拒绝: wait && act('reject'),
      取消: (editable || t.status === 'running') && act('cancel'),
      重试: t.status === 'failed' && act('retry'),
      重新执行: ['succeeded', 'cancelled', 'rejected'].includes(t.status) && act('rerun'),
    })
    if(t.risk) body.insertAdjacentHTML('beforeend',show(JSON.parse(t.risk.operation)))
    if(t.evidence?.length) body.insertAdjacentHTML('beforeend',show(t.evidence))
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
      if (b.textContent === '我已处理') {
        b.classList.add('doneTool')
        b.title = '已经自己处理过了，直接记为已完成，不调用 Agent'
        b.insertAdjacentHTML('afterbegin', icon('done'))
      }
      if (b.textContent === '取消') b.classList.add('quietCancel')
    }
    if (editable) taskEditor('修改任务', t.content, (data) => act('edit', data)(), '修改并待审')
    body.insertAdjacentHTML('beforeend', taskRecords(t))
  }
  routes.tasks = () => work()
  function openInbox() {
    return OkInbox.open({
      async load() {
        const [rows] = await Promise.all([call('work.inbox'), loadSources()])
        return Object.values(Object.groupBy(rows, (r) => r.loop_id)).map((group) => ({
          name: group[0].loopName,
          items: group.map((t) => {
            const copy = taskCopy(t.content)
            const holder = document.createElement('div')
            holder.innerHTML = copy.body
            const title = holder.querySelector('.taskTitle')
            const text = title?.textContent || t.content
            title?.remove()
            const label = t.typeName || t.task_type?.replace(/^(auto:)+/, '')
            const type = label ? '<span class="typeTag">' + esc(label) + '</span>' : ''
            const rest = holder.innerHTML.trim()
            return {
              id: t.id,
              title: text,
              chips: type + copy.chip,
              body: rest || (t.content.trim() !== text.trim() ? '<p>' + esc(t.content) + '</p>' : ''),
              uncertain: !!t.uncertain,risk:t.risk,
              createdAt: t.created_at,
              type: t.task_type,
              types: t.types || [],
            }
          }),
        }))
      },
      async act(item, action, note, rule) {
        if(action==='approve' && item.risk){
          if(!confirm('仅授权一次，5 分钟内有效\n'+item.risk.operation)) return false
          return call('work.authorize',item.id,{requestId:item.risk.id})
        }
        if (action === 'approve' && item.uncertain && !confirm('已核对外部结果并确认可以继续？')) return false
        if (action === 'approve' && rule && rule !== item.type) await call('work.retype', item.id, { type: rule })
        if (action === 'done') return call('work.done', item.id, { text: note })
        if (note) await call('work.supplement', item.id, { text: note })
        await call('work.' + action, item.id, action === 'approve' ? { verified: true } : undefined)
      },
      after() {
        badge().catch(() => {})
        window.dispatchEvent(new Event('okloop-stage-start'))
      },
      detail(item) {
        OkInbox.close()
        handle(() => taskDetail(item.id, async () => {
          dialog.close()
          await openInbox()
        }))()
      },
    })
  }
  routes.inbox = openInbox
  async function changes(s, initialTab = 'patches') {
    const [patches, lessons] = await Promise.all([
      call('evolution.list', s.id),
      call('evolution.lessons', s.id),
    ])
    let activeTab = initialTab
    const back = () => changes(s, activeTab)
    const patchStates = { pending: '待审批', applied: '已应用', rejected: '已拒绝', rolled_back: '已回滚', writing: '写入中' }
    const lessonStates = { verified: '已验证', candidate: '候选', applied: '已应用', rejected: '已拒绝', forgotten: '已遗忘' }
    page(
      s.name + ' · 进化历史',
      '<p>根据技能库索引选择归属文件，两条独立依据后按文件生成变更。批准前检查脱敏及准确性。</p>',
      back,
      changes,
    )
    buttons({ 返回: personal, 刷新: back })
    const tabBar = document.createElement('div')
    tabBar.className = 'formTabs runFilter'
    tabBar.setAttribute('role', 'tablist')
    const panel = document.createElement('div')
    body.append(tabBar, panel)

    const appendCard = (title, info, actions, primaryLabel) => {
      const el = document.createElement('article')
      el.innerHTML = '<strong>' + esc(title) + '</strong><p>' + esc(info) + '</p>'
      panel.append(el)
      const bar = buttons(actions, el)
      if (primaryLabel)
        for (const b of bar.children) if (b.textContent === primaryLabel) b.classList.add('primary')
      return el
    }

    let currentTab = null
    const placeInk = attachTabInk(tabBar)
    const draw = (pick) => {
      const moved = currentTab !== null && currentTab !== pick
      currentTab = pick
      activeTab = pick
      for (const b of tabBar.querySelectorAll('button')) b.setAttribute('aria-selected', String(b.value === pick))
      placeInk(!moved, moved)
      panel.innerHTML = ''
      if (pick === 'patches') {
        if (!patches.length) {
          panel.innerHTML = '<p class="runEmpty">暂无文件变更提案</p>'
          return
        }
        for (const p of patches) {
          const stateLabel = patchStates[p.status] || p.status
          const btnLabel = p.status === 'pending' ? '查看差异 / 审批' : '查看差异'
          appendCard(
            (p.file || '历史变更') + ' · ' + date(p.created),
            stateLabel,
            {
              [btnLabel]: async () => {
                const patch = await call('evolution.detail', p.id)
                page('文件变更 · ' + (patchStates[patch.status] || patch.status), show(patch.diff) + show(patch.detail))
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
            },
            p.status === 'pending' ? btnLabel : '',
          )
        }
      } else {
        if (!lessons.length) {
          panel.innerHTML = '<p class="runEmpty">暂无经验记录</p>'
          return
        }
        for (const l of lessons) {
          appendCard(l.topic, (lessonStates[l.state] || l.state) + ' · ' + l.body, {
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
      }
    }

    const pendingCount = patches.filter((p) => p.status === 'pending').length
    const tabs = [
      ['patches', '文件变更', 'file', pendingCount ? pendingCount + '/' + patches.length : patches.length],
      ['lessons', '经验库', 'book', lessons.length],
    ]
    for (const [key, title, glyph, count] of tabs) {
      const b = document.createElement('button')
      b.type = 'button'
      b.value = key
      b.setAttribute('role', 'tab')
      b.innerHTML = icon(glyph) + '<span>' + title + '</span><small>' + count + '</small>'
      b.onclick = () => draw(key)
      tabBar.append(b)
    }
    draw(activeTab)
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
      if (key === 'out2') return openInbox()
      const status = [
        'pending',
        'approved',
        'waiting_hitl',
        'running',
        'succeeded',
        'failed',
        'rejected',
        'cancelled',
      ][Number(key.slice(3))]
      const back = async () => {
        const rows = await call('work.list', loop.id, { status })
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
  return { call,overview, tools, openNode, confirmRound, setupCounts }
}
