'use strict'
// Bottom sheet for tasks waiting on me. Live and demo data plug in through a provider:
// { load: () => [{ name, items: [{ id, title, chips, body, uncertain, createdAt }] }], act(item, action, note), detail?(item), after?() }
const OkInbox = (() => {
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    )
  const later = new Set()
  let sheet, body, error, summary, provider, seq = 0
  function build() {
    sheet = document.createElement('dialog')
    sheet.id = 'inboxSheet'
    sheet.setAttribute('aria-label', '待我确认')
    sheet.innerHTML =
      '<div class="sheetPanel"><span class="sheetGrip" aria-hidden="true"></span><div class="sheetHead"><span class="sheetIcon">' +
      icon('hand') +
      '</span><div><h2>待我确认</h2><p></p></div><button type="button" class="sheetClose" aria-label="关闭">' +
      icon('x') +
      '</button></div><output role="alert"></output><div class="sheetBody"></div></div>'
    document.body.append(sheet)
    body = sheet.querySelector('.sheetBody')
    error = sheet.querySelector('output')
    summary = sheet.querySelector('.sheetHead p')
    sheet.querySelector('.sheetClose').onclick = close
    sheet.addEventListener('cancel', (e) => {
      e.preventDefault()
      close()
    })
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) close()
    })
  }
  function close() {
    if (!sheet?.open || sheet.classList.contains('closing')) return
    sheet.classList.add('closing')
    setTimeout(() => {
      sheet.close()
      sheet.classList.remove('closing')
    }, 260)
  }
  async function open(p) {
    if (!sheet) build()
    provider = p
    error.textContent = ''
    if (!sheet.open) {
      body.innerHTML = '<div class="sheetLoading"><i></i><i></i><i></i></div>'
      sheet.showModal()
    }
    const mine = ++seq
    let groups
    try {
      groups = await p.load()
    } catch (e) {
      error.textContent = e.message
      return
    }
    if (mine === seq) render(groups)
  }
  // 今天显示时分，其他日期显示月-日 时分；悬停可看完整时间
  function when(ms) {
    if (!ms) return ''
    const d = new Date(ms)
    const p = (n) => String(n).padStart(2, '0')
    const hm = p(d.getHours()) + ':' + p(d.getMinutes())
    const today = d.toDateString() === new Date().toDateString()
    const full = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + hm + ':' + p(d.getSeconds())
    return '<time class="sheetTime" datetime="' + d.toISOString() + '" title="创建于 ' + full + '">' + icon('clock') + (today ? '今天 ' : p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ') + hm + '</time>'
  }
  // 编号按当前仍待处理的顺序连续排列，处理或稍后一项后后面的编号前移
  function number() {
    let n = 0
    for (const el of body.querySelectorAll('.sheetItem')) {
      const live = !el.classList.contains('leaving') && !el.classList.contains('later')
      const tag = el.querySelector('.sheetNo')
      const next = live ? String(++n).padStart(2, '0') : '·'
      if (tag.textContent !== next) {
        tag.textContent = next
        tag.classList.remove('bump')
        void tag.offsetWidth
        tag.classList.add('bump')
      }
    }
  }
  function count() {
    number()
    const n = body.querySelectorAll('.sheetItem:not(.leaving):not(.later)').length
    const hidden = body.querySelectorAll('.sheetItem.later').length
    summary.textContent = n ? '共 ' + n + ' 项待处理' + (hidden ? '，已稍后 ' + hidden + ' 项' : '') : hidden ? '已稍后 ' + hidden + ' 项' : '全部处理完成'
    for (const g of body.querySelectorAll('.sheetGroup')) {
      const left = g.querySelectorAll('.sheetItem:not(.leaving):not(.later)').length
      g.querySelector('h3 b').textContent = left
      g.classList.toggle('done', !left)
    }
    body.querySelector('.sheetEmpty').hidden = n > 0
    const restore = body.querySelector('.sheetRestore')
    restore.hidden = !hidden
    restore.querySelector('span').textContent = '显示稍后处理的 ' + hidden + ' 项'
  }
  function render(groups) {
    body.innerHTML = ''
    let first = true,
      index = 0
    for (const g of groups) {
      if (!g.items.length) continue
      const section = document.createElement('section')
      section.className = 'sheetGroup'
      section.innerHTML = '<h3><span>' + esc(g.name) + '</span><b></b></h3>'
      for (const item of g.items) {
        const el = row(item, index++)
        if (later.has(item.id)) el.classList.add('later')
        else if (first) {
          toggle(el, true)
          first = false
        }
        section.append(el)
      }
      body.append(section)
    }
    body.insertAdjacentHTML(
      'beforeend',
      '<div class="sheetEmpty" hidden><span>' + icon('done') + '</span><b>都处理完了</b><small>新的待确认任务会出现在这里</small></div>' +
        '<button type="button" class="sheetRestore" hidden><span></span></button>',
    )
    body.querySelector('.sheetRestore').onclick = () => {
      later.clear()
      for (const el of body.querySelectorAll('.sheetItem.later')) el.classList.remove('later')
      count()
    }
    count()
  }
  function toggle(el, open = !el.classList.contains('open')) {
    el.classList.toggle('open', open)
    el.querySelector('.sheetToggle').setAttribute('aria-expanded', String(open))
    if (open) setTimeout(() => el.querySelector('.sheetNote')?.focus({ preventScroll: true }), 280)
  }
  function row(item, index) {
    const el = document.createElement('article')
    el.className = 'sheetItem'
    el.style.setProperty('--i', Math.min(index, 8))
    el.innerHTML =
      '<div class="sheetCard"><div class="sheetTop"><span class="sheetNo" aria-hidden="true"></span><button type="button" class="sheetToggle" aria-expanded="false"><span class="sheetMeta">' +
      (item.chips || '') +
      when(item.createdAt) +
      (item.uncertain ? '<span class="stateTag" data-state="uncertain">需核对</span>' : '') +
      '</span><span class="sheetTitle">' +
      esc(item.title) +
      '</span>' +
      icon('down') +
      '</button><button type="button" class="sheetLater" aria-label="稍后处理" title="稍后处理">' +
      icon('x') +
      '</button></div><div class="sheetFold"><div><div class="sheetText">' +
      (item.body || '') +
      '</div><div class="sheetActions">' +
      ruleSelect(item) +
      '<input class="sheetNote" type="text" placeholder="补充信息" aria-label="补充信息，随批准一起提交"><button type="button" class="tool primary" data-act="approve">' +
      icon('checkBox') +
      '批准</button><button type="button" class="tool sheetDone" data-act="done" title="已经自己处理过了，直接记为已完成，不调用 Agent">' +
      icon('done') +
      '我已处理</button><button type="button" class="tool danger" data-act="reject">拒绝</button>' +
      (provider.detail ? '<button type="button" class="sheetLink" data-act="detail">详情' + icon('right') + '</button>' : '') +
      '</div></div></div></div>'
    el.querySelector('.sheetToggle').onclick = () => toggle(el)
    el.querySelector('.sheetLater').onclick = () => {
      later.add(item.id)
      leave(el, 'later')
    }
    const note = el.querySelector('.sheetNote')
    if(item.risk){
      el.querySelector('[data-act=approve]').textContent='单次安全授权'
      el.querySelector('.sheetText').insertAdjacentHTML('beforeend','<pre>'+esc(item.risk.operation)+'</pre>')
      note.hidden=true
      el.querySelector('.sheetRule')?.remove()
    }
    note.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) el.querySelector('[data-act=approve]').click()
    }
    for (const b of el.querySelectorAll('[data-act]'))
      b.onclick = async () => {
        const action = b.dataset.act
        if (action === 'detail') return provider.detail(item)
        error.textContent = ''
        el.classList.add('busy')
        for (const x of el.querySelectorAll('button,input,select')) x.disabled = true
        try {
          if ((await provider.act(item, action, note.value.trim(), el.querySelector('.sheetRule')?.value)) === false) throw null
          leave(el, action)
          provider.after?.()
        } catch (e) {
          if (e) error.textContent = e.message
          el.classList.remove('busy')
          for (const x of el.querySelectorAll('button,input,select')) x.disabled = false
        }
      }
    return el
  }
  // Rule picker: the rule decides permissions, so a person can move the task before approving.
  const ACCESS = { none: '无权限', read: '只读', write: '可写' }
  function ruleSelect(item) {
    if (!item.types?.length) return ''
    const known = item.types.some((t) => t.key === item.type)
    return (
      '<select class="sheetRule" title="执行规则，决定权限" aria-label="执行规则">' +
      (known ? '' : '<option value="" selected>未归类 · 只读</option>') +
      item.types
        .map(
          (t) =>
            '<option value="' + esc(t.key) + '"' + (t.key === item.type ? ' selected' : '') + '>' +
            esc(t.name) + ' · ' + (ACCESS[t.access] || t.access) + '</option>',
        )
        .join('') +
      '</select>'
    )
  }
  // The card plays its outcome, then its height collapses so the next tasks slide up.
  function leave(el, outcome) {
    const wasOpen = el.classList.contains('open')
    el.dataset.out = outcome
    el.classList.add('leaving')
    const next = [...body.querySelectorAll('.sheetItem:not(.leaving):not(.later)')].find(
      (x) => el.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING,
    ) || body.querySelector('.sheetItem:not(.leaving):not(.later)')
    count()
    setTimeout(() => {
      if (outcome === 'later') {
        el.classList.remove('leaving', 'open')
        el.classList.add('later')
        delete el.dataset.out
      } else el.remove()
      count()
      if (wasOpen && next) toggle(next, true)
    }, 520)
  }
  return { open, close, refresh: () => sheet?.open && provider && open(provider) }
})()
