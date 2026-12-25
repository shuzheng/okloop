'use strict'
function apiFetch(route,options={}){
  const headers={...options.headers,Authorization:'Bearer '+sessionStorage.getItem('okloop.session')}
  return fetch(route,{...options,headers,redirect:'error'}).then(response=>{
    if(response.status===401){sessionStorage.removeItem('okloop.session');location.reload()}
    return response
  })
}
const OkAdmin = (() => {
  const local = location.protocol === 'file:'
  const key = 'okloop.preview.1'
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    )
  const names = {
    sources: '数据源',
    schedules: '定时任务',
    loops: 'Loop',
    skills: '个人 Skill',
    tasks: '任务',
    events: '事件',
    logs: '操作记录',
    metrics: '指标',
  }
  const labels = {
    name: '名称',
    icon: '图标',
    mode: '接入模式',
    format: '数据格式',
    minutes: '间隔（分钟）',
    kind: '执行方式',
    enabled: '启用',
    sourceId: '关联数据源',
    sourceIds: '数据源',
    pins: '置顶数据源',
    skillId: '个人 Skill',
    loopId: '所属 Loop',
    agent: '本机 Agent',
    status: '初始状态',
    approval: '进化前人工确认',
    limit: '每个数据源单轮条数',
  }
  const words = {
    file: '文件',
    chat: '消息',
    monitor: '电脑',
    globe: '浏览器',
    git: 'GitLab',
    terminal: '终端',
    activity: '流水线',
    checkBox: '工单',
    error: '告警',
    mail: '邮件',
    send: '发布',
    book: '文档',
    branch: '评审',
    split: '分支',
    pull: '文件 Pull',
    push: 'HTTP Push',
    shell: 'Shell',
    agent: 'Agent',
    pending: '待执行',
    approved: '已通过',
    waiting_hitl: '待我确认',
    failed: '失败',
    succeeded: '已完成',
    rejected: '已拒绝',
    enable: '启用',
    disable: '暂停',
    run: '模拟运行',
    approve: '通过',
    reject: '拒绝',
    retry: '重试',
    create: '新建',
    update: '编辑',
    delete: '删除',
  }
  const modal = document.querySelector('#admin'),
    body = modal.querySelector('section')
  const back = modal.querySelector('#adminBack')
  const trail = []
  // Every page change or close invalidates pending renders and polling from older pages.
  let navSeq = 0
  // Keep read-only render callbacks, never replay a submit or a command.
  function navigate(title, render, key = render) {
    navSeq++
    if (!modal.open) trail.length = 0
    const index = key ? trail.findIndex((entry) => entry.key === key) : -1
    if (index >= 0) trail.length = index
    else if (trail.length) trail.at(-1).scroll = modal.scrollTop
    if (render) trail.push({ key, title, render, scroll: 0 })
    const parent = trail.at(render ? -2 : -1)
    modal.querySelector('h2').textContent = title
    back.hidden = !parent
    back.title = parent ? '返回 · ' + parent.title : ''
    back.onclick = parent && (async () => {
      back.disabled = true
      try {
        await parent.render()
        modal.scrollTop = parent.scroll
      } catch (e) {
        modal.querySelector('output').textContent = e.message
      } finally {
        back.disabled = false
      }
    })
  }
  modal.addEventListener('close', () => {
    if (modal.open) return
    navSeq++
    trail.length = 0
    back.onclick = null
    back.hidden = true
  })
  let db,
    resource,
    writing = false
  async function load() {
    if (!local) {
      const res = await apiFetch('/api/state', { cache: 'no-store' })
      if (!res.ok) throw Error('请使用 okloop start 启动工作台')
      return res.json()
    }
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(OkModel.seed()))
    return JSON.parse(localStorage.getItem(key))
  }
  async function commit(requests) {
    if (writing) throw Error('正在保存')
    writing = true
    try {
      if (local) {
        const state = await load()
        if (state.revision !== db.revision) throw Error('版本冲突，请刷新重试')
        db = OkModel.apply(state, requests).db
        localStorage.setItem(key, JSON.stringify(db))
      } else {
        const res = await apiFetch('/api/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ revision: db.revision, requests }),
        })
        const result = await res.json()
        if (!res.ok) throw Error(result.error)
        db.revision = result.revision
        for (const item of result.results) {
          const old = db.tasks.find((t) => t.id === item.id)
          if (old) Object.assign(old, item)
        }
      }
    } finally {
      writing = false
    }
  }
  const error = (e) => {
    if (modal.open) modal.querySelector('output').textContent = e.message
    else alert(e.message)
  }
  const btn = (text, attrs = '', style = '') =>
    '<button type="button" class="tool ' + style + '" ' + attrs + '>' + esc(text) + '</button>'
  const lookup = (k, id) => db[k].find((x) => x.id === id)?.name || '—'
  function summary(r) {
    switch (resource) {
      case 'sources':
        return [
          r.mode,
          r.format,
          r.mode === 'pull' ? r.path : '/api/datasource/otel/' + r.id,
          db.loops
            .filter((l) => l.sourceIds.includes(r.id))
            .map((l) => l.name)
            .join('、'),
        ]
          .filter(Boolean)
          .join(' · ')
      case 'loops':
        return [r.sourceIds.length + ' 路数据', lookup('skills', r.skillId), r.agent].join(' · ')
      case 'skills':
        return r.path
      case 'schedules':
        return [
          r.kind === 'agent' ? r.agent : r.kind,
          '每 ' + r.minutes + ' 分钟',
          lookup('sources', r.sourceId),
          r.lastRun && '上次模拟 ' + r.lastRun,
        ]
          .filter(Boolean)
          .join(' · ')
      case 'tasks':
        return [lookup('loops', r.loopId), words[r.status], r.note].join(' · ')
      case 'events':
        return lookup('sources', r.sourceId) + ' · ' + r.created
      case 'logs':
        return [names[r.resource], words[r.action], r.time, r.targetId].join(' · ')
    }
  }
  function list(k) {
    resource = k
    modal.querySelector('output').textContent = ''
    navigate(k === 'logs' ? names[k] : names[k] + '管理', () => list(k), k)
    const rows = db[k]
    body.innerHTML =
      '<div class="adminTools">' +
      (k === 'logs' ? '' : btn('＋ 新建' + names[k], 'data-edit=""', 'primary')) +
      (k === 'sources' ? btn('数据源排序', 'data-sort') + btn('查看事件', 'data-admin="events"') : '') +
      (k === 'tasks' ? btn('待我确认', 'data-todo') : '') +
      btn('操作记录', 'data-admin="logs"') +
      '</div>' +
      '<p>' +
      (local ? '独立预览 · 配置保存在当前浏览器' : '本机 SQLite · 与 CLI 共享配置') +
      '。运行仅模拟，不执行命令或写入 Skill 目录。</p>' +
      '<input type="search" placeholder="搜索名称、ID 或配置" aria-label="搜索记录">' +
      (rows
        .map((r) => {
          const actions = (OkModel.schema.actions[k] || []).filter((a) => {
            if (a === 'enable' || a === 'disable') return r.enabled === (a === 'disable')
            if (k !== 'tasks') return r.enabled
            return a === 'run'
              ? ['pending', 'approved'].includes(r.status)
              : a === 'retry'
                ? r.status === 'failed'
                : r.status === 'waiting_hitl'
          })
          const editable = !['logs', 'events'].includes(k)
          return (
            '<article data-id="' +
            r.id +
            '"><strong>' +
            (k === 'sources' ? sourceGlyph(r.icon) : '') +
            esc(k === 'sources' ? sourceLabel(r) : r.name) +
            '</strong>' +
            ('enabled' in r ? '<small>' + (r.enabled ? '已启用' : '已暂停') + '</small>' : '') +
            '<p>' +
            esc(summary(r)) +
            '</p><code>' +
            r.id +
            '</code><div class="adminTools">' +
            (editable && (k !== 'tasks' || ['pending', 'waiting_hitl'].includes(r.status))
              ? btn('编辑', 'data-edit="' + r.id + '"')
              : '') +
            actions.map((a) => btn(words[a], 'data-op="' + a + '"')).join('') +
            (editable ? btn('删除', 'data-op="delete"', 'danger') : '') +
            '</div></article>'
          )
        })
        .join('') || '<p class="empty">暂无记录</p>')
    body.querySelector('input').oninput = (e) => {
      for (const el of body.querySelectorAll('article'))
        el.hidden = !el.textContent.toLowerCase().includes(e.target.value.toLowerCase())
    }
    modal.scrollTop = 0
    if (!modal.open) modal.showModal()
  }
  function form(id) {
    const k = resource,
      row = db[k].find((r) => r.id === id) || {}
    modal.querySelector('output').textContent = ''
    navigate((id ? '编辑' : '新建') + names[k])
    const controls = Object.entries(OkModel.schema.fields[k])
      .map(([field, type]) => {
        if (k === 'tasks' && id && ['status', 'loopId'].includes(field)) return ''
        const required = OkModel.schema.required[k].includes(field)
        const value = row[field] ?? (typeof type === 'string' ? '' : type)
        const attr = ' name="' + field + '" ' + (required ? 'required' : '')
        const label = labels[field] || type
        let control
        if (type === 'sources[]') {
          const ids = [
            ...(row[field] || []),
            ...db.sources.map((r) => r.id).filter((i) => !row[field]?.includes(i)),
          ]
          control =
            '<div class="checks">' +
            ids
              .map(
                (i) =>
                  '<label><input type="checkbox" name="' +
                  field +
                  '" value="' +
                  i +
                  '" ' +
                  (row[field]?.includes(i) ? 'checked' : '') +
                  '>' +
                  esc(lookup('sources', i)) +
                  '</label>',
              )
              .join('') +
            '</div>'
        } else if (Array.isArray(type) || ['skills', 'loops', 'sources'].includes(type)) {
          const options = Array.isArray(type)
            ? type.map((id) => ({ id, name: words[id] || id }))
            : db[type]
          control =
            '<select' +
            attr +
            '>' +
            (!Array.isArray(type) ? '<option value="">请选择</option>' : '') +
            options
              .map(
                (r) =>
                  '<option value="' +
                  r.id +
                  '" ' +
                  (value === r.id ? 'selected' : '') +
                  '>' +
                  esc(r.name) +
                  '</option>',
              )
              .join('') +
            '</select>'
        } else if (typeof type === 'boolean')
          control = '<input type="checkbox"' + attr + (value ? ' checked' : '') + '>'
        else if (['command', 'prompt', 'note'].includes(field))
          control = '<textarea rows="4"' + attr + '>' + esc(value) + '</textarea>'
        else
          control =
            '<input ' +
            (typeof type === 'number' ? 'type="number" min="1"' : 'type="text"') +
            attr +
            ' value="' +
            esc(value) +
            '">'
        return (
          '<div class="control"><span>' +
          esc(label) +
          (required ? ' *' : '') +
          '</span>' +
          control +
          '</div>'
        )
      })
      .join('')
    const attach =
      k === 'sources'
        ? '<fieldset><legend>关联 Loop</legend>' +
          db.loops
            .map(
              (l) =>
                '<label><input type="checkbox" name="attach" value="' +
                l.id +
                '" ' +
                (l.sourceIds.includes(id) ? 'checked' : '') +
                '>' +
                esc(l.name) +
                '</label>',
            )
            .join('') +
          '</fieldset>'
        : ''
    body.innerHTML =
      '<form>' +
      controls +
      attach +
      '<div class="adminTools"><button class="tool primary">保存</button>' +
      btn('取消', 'data-admin="' + k + '"') +
      '</div></form>'
    modal.scrollTop = 0
    const form = body.querySelector('form')
    for (const field of form.elements)
      if (field.name)
        field.setAttribute(
          'aria-label',
          labels[field.name] || OkModel.schema.fields[k][field.name] || '关联 Loop',
        )
    if (k === 'schedules') {
      const sync = () => {
        form.elements.agent.closest('.control').hidden = form.elements.kind.value !== 'agent'
      }
      form.onchange = sync
      sync()
    }
    if (k === 'sources') {
      sourceIconPicker(form.elements.icon)
      const sync = () => {
        form.elements.path.closest('.control').hidden = form.elements.mode.value === 'push'
      }
      form.onchange = sync
      sync()
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      const fd = new FormData(form),
        data = {}
      for (const [field, type] of Object.entries(OkModel.schema.fields[k])) {
        if (k === 'tasks' && id && ['status', 'loopId'].includes(field)) continue
        data[field] =
          type === 'sources[]'
            ? fd.getAll(field)
            : typeof type === 'number'
              ? Number(fd.get(field))
              : typeof type === 'boolean'
                ? fd.has(field)
                : fd.get(field)
      }
      const request = { resource: k, id, action: id ? 'update' : 'create', data }
      if (k === 'sources') request.attach = fd.getAll('attach')
      await save(request)
    }
  }
  async function save(request) {
    try {
      await commit([request])
      sessionStorage.setItem('okloop.reopen', resource)
      location.reload()
    } catch (e) {
      error(e)
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const { admin, edit, op } = b.dataset
    if (admin === 'schedules' && !local) return b.dispatchEvent(new Event('okloop-jobs', { bubbles: true }))
    if (admin) list(admin)
    if (edit !== undefined) form(edit)
    if (op) {
      const id = b.closest('article').dataset.id
      const msg = resource === 'sources' ? '同时解除 Loop 关联，暂停相关定时任务。' : ''
      if (op === 'delete' && !confirm('确认删除「' + lookup(resource, id) + '」？' + msg)) return
      save({ resource, action: op, id })
    }
    if (b.hasAttribute('data-sort') || b.hasAttribute('data-todo')) {
      modal.close()
      window.dispatchEvent(
        new CustomEvent('okloop-detail', { detail: b.hasAttribute('data-sort') ? 'db' : 'out2' }),
      )
    }
  })

  // Pretty JSON with token colours; values are escaped before markup is added.
  function jsonHTML(value) {
    const text = JSON.stringify(value, null, 2) ?? ''
    return esc(text).replace(
      /(&quot;(?:[^&\\]|&(?!quot;)|\\.)*?&quot;)(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
      (m, str, colon, word, num) =>
        str
          ? '<span class="' + (colon ? 'jKey' : 'jStr') + '">' + str + '</span>' + (colon || '')
          : word
            ? '<span class="' + (word === 'null' ? 'jNull' : 'jBool') + '">' + word + '</span>'
            : '<span class="jNum">' + num + '</span>',
    )
  }
  // A <pre> block: objects and JSON / JSONL text are highlighted, anything else stays plain.
  function pre(value, fallback = '') {
    if (value != null && typeof value === 'object') return '<pre class="agentResult jsonView">' + jsonHTML(value) + '</pre>'
    const text = String(value ?? '') || fallback
    const trimmed = text.trim()
    if (/^[\[{]/.test(trimmed)) {
      try {
        return '<pre class="agentResult jsonView">' + jsonHTML(JSON.parse(trimmed)) + '</pre>'
      } catch {}
      const lines = trimmed.split(/\n+/)
      if (lines.length > 1)
        try {
          const parsed = lines.map((line) => JSON.parse(line))
          return '<pre class="agentResult jsonView">' + parsed.map(jsonHTML).join('\n') + '</pre>'
        } catch {}
    }
    return '<pre class="agentResult">' + esc(text) + '</pre>'
  }
  modal.querySelector('[aria-label="关闭管理"]').onclick = () => modal.close()
  return {
    esc,
    jsonHTML,
    pre,
    navigate,
    version: () => navSeq,
    commit,
    error,
    async init() {
      db = await load()
      if (!local)
        setInterval(async () => {
          if (writing || document.hidden || document.querySelector('dialog[open]')) return
          const version = db.revision
          try {
            const result = await apiFetch('/api/revision', { cache: 'no-store' })
            if (
              result.ok &&
              (await result.json()).revision !== version &&
              db.revision === version &&
              !writing &&
              !document.querySelector('dialog[open]')
            )
              location.reload()
          } catch {} // The CLI server can be restarted independently.
        }, 2500)
      const reopen = sessionStorage.getItem('okloop.reopen')
      sessionStorage.removeItem('okloop.reopen')
      if (Object.hasOwn(names, reopen)) setTimeout(() => list(reopen), 0)
      return db
    },
  }
})()
