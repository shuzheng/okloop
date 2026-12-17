'use strict'
function mountAgents() {
  if (location.protocol === 'file:') return
  const nav = document.querySelector('header .panelTools')
  const open = document.createElement('button')
  open.className = 'navItem'
  open.id = 'agentsBtn'
  open.textContent = 'Agent'
  nav.append(open)
  const dialog = document.querySelector('#admin')
  const body = dialog.querySelector('section')
  const error = dialog.querySelector('output')
  const { esc } = OkAdmin
  let version = 0
  dialog.addEventListener('close', () => version++)
  async function api(action, id, data, resource = 'agents') {
    const res = await apiFetch('/api/' + resource, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, id, data }),
    })
    const value = await res.json()
    if (!res.ok) throw Error(value.error)
    return value
  }
  function page(title, html = '', render, key) {
    version++
    error.textContent = ''
    OkAdmin.navigate(title, render, key)
    body.innerHTML = html
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
  }
  function handle(fn) {
    return async (e) => {
      e.preventDefault()
      const b = e.submitter || e.target.closest('button') || e.currentTarget
      b.disabled = true
      error.textContent = ''
      const before = version
      try {
        await fn()
      } catch (err) {
        if (before === version) error.textContent = err.message
      } finally {
        b.disabled = false
      }
    }
  }
  function button(label, fn, kind = '', target = body) {
    const b = document.createElement('button')
    b.className = 'tool ' + kind
    b.type = 'button'
    b.textContent = label
    b.onclick = handle(fn)
    target.append(b)
  }
  function tools() {
    const el = document.createElement('div')
    el.className = 'adminTools'
    body.append(el)
    return el
  }
  async function list(rescan = false) {
    const before = version
    const agents = await api(rescan ? 'discover' : 'list')
    if (before !== version) return
    page(
      '本机 Agent',
      '<p>测试会真实调用本机程序，可能产生费用。演示 Loop 不会自动执行这些配置。</p>',
      list,
    )
    const bar = tools()
    button('添加 Agent', () => edit({}), 'primary', bar)
    button('重新检测', () => list(true), '', bar)
    for (const a of agents) {
      const el = document.createElement('article')
      el.innerHTML =
        '<strong class="agentTitle">' +
        icon(a.type === 'custom' ? 'terminal' : a.type) +
        esc(a.name) +
        '</strong><small>' +
        esc(a.type) +
        '</small><p>' +
        esc(a.command) +
        '</p><p>' +
        esc(a.cwd) +
        ' · 超时 ' +
        a.timeoutMs +
        ' ms · 并发 ' +
        a.concurrency +
        '</p><div class="adminTools"></div>'
      el.querySelector('.agentTitle').dataset.kind = a.type
      body.append(el)
      const actions = el.lastChild
      button('测试', () => test(a), '', actions)
      button('编辑', () => edit(a), '', actions)
      button(
        '删除',
        async () => {
          if (confirm('删除 ' + a.name + ' 的配置？历史记录仍保存在本机。')) {
            await api('delete', a.id)
            await list()
          }
        },
        'danger',
        actions,
      )
    }
    if (!agents.length)
      body.insertAdjacentHTML(
        'beforeend',
        '<p>未检测到 Codex 或 Claude Code，可手动添加或安装后重新检测。</p>',
      )
  }
  function edit(a) {
    const input = (k, label, value = '', type = 'text') =>
      '<label class="control"><span>' +
      label +
      '</span><input name="' +
      k +
      '" type="' +
      type +
      '" value="' +
      esc(a[k] ?? value) +
      '"></label>'
    page(
      a.id ? '编辑 Agent' : '添加 Agent',
      '<form>' +
        input('name', '名称') +
        '<label class="control"><span>协议</span><select name="type"><option value="custom">自定义 · stdin / stdout</option><option value="codex">Codex</option><option value="claude">Claude Code</option></select></label>' +
        input('command', '可执行文件') +
        '<label class="control"><span>参数 JSON</span><textarea name="args" rows="3">' +
        esc(JSON.stringify(a.args || [])) +
        '</textarea></label>' +
        input('cwd', '工作目录') +
        input('timeoutMs', '超时 ms', 120000, 'number') +
        input('concurrency', '并发数', 1, 'number') +
        '<p>工作目录留空默认使用用户主目录。参数为字符串数组，内置协议会自动附加非交互参数。仅配置可信程序和参数。</p><div class="adminTools"><button class="tool primary">保存</button></div></form>',
    )
    const form = body.querySelector('form')
    form.elements.type.value = a.type || 'custom'
    button('返回', list, '', form.lastChild)
    form.onsubmit = handle(async () => {
      const data = Object.fromEntries(new FormData(form))
      data.args = JSON.parse(data.args)
      if (!data.cwd) data.cwd = a.cwd || undefined
      data.timeoutMs = Number(data.timeoutMs)
      data.concurrency = Number(data.concurrency)
      await api(a.id ? 'update' : 'create', a.id, data)
      await list()
    })
  }
  async function test(a, sessionId) {
    const before = version
    const runs = await api('runs', a.id)
    if (before !== version) return
    page(
      a.name + ' · 测试',
      '<p>' +
        (a.type === 'custom' ? '自定义命令使用历史重建' : '支持原生恢复。会话丢失时可勾选历史重建。') +
        '</p><form><textarea name="prompt" required rows="4" placeholder="输入测试提示词"></textarea><p>' +
        (sessionId ? '继续会话 ' + esc(sessionId) : '新会话') +
        '</p>' +
        (sessionId && a.type !== 'custom'
          ? '<label><input type="checkbox" name="rebuild">从最近 10 轮成功记录重建</label>'
          : '') +
        '<div class="adminTools"><button class="tool primary">执行测试</button></div></form><p>最近运行</p>',
      () => test(a, sessionId),
      test,
    )
    const form = body.querySelector('form')
    button('返回列表', list, '', form.lastChild)
    form.onsubmit = handle(async () => {
      const data = {
        prompt: form.elements.prompt.value,
        sessionId,
        rebuild: !!form.elements.rebuild?.checked,
      }
      const current = version
      const run = await api('run', a.id, data)
      if (current === version) await show(a, run.id)
    })
    for (const r of runs)
      button(
        new Date(r.startedAt).toLocaleString() + ' · ' + r.status + ' · ' + (r.durationMs ?? '…') + ' ms',
        () => show(a, r.id),
      )
  }
  async function show(a, id) {
    page(a.name + ' · 运行详情', '<p>正在读取…</p>')
    const current = version
    while (version === current) {
      const r = await api('result', id)
      if (version !== current) return
      body.innerHTML =
        '<p>' +
        esc(r.status) +
        ' · ' +
        (r.durationMs ?? Math.max(0, Date.now() - r.startedAt)) +
        ' ms · ' +
        esc(r.mode) +
        '</p><p>会话 ' +
        esc(r.sessionId) +
        '</p><pre class="agentResult">' +
        esc(r.prompt) +
        '</pre><pre class="agentResult">' +
        esc(r.output || r.error || '等待回复…') +
        '</pre>'
      const bar = tools()
      if (r.status === 'running') button('中断', () => api('cancel', id), 'danger', bar)
      if (r.status === 'succeeded' || r.mode !== 'new')
        button('继续会话', () => test(a, r.sessionId), 'primary', bar)
      button('测试', () => test(a), '', bar)
      button('返回列表', list, '', bar)
      if (r.status !== 'running') break
      await new Promise((resolve) => setTimeout(resolve, 800))
    }
  }
  open.onclick = handle(list)
  mountJobs({ body, esc, api, page, handle, button, tools, version: () => version })
}
