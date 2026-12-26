'use strict'
function mountJobs({ body, esc, api, page, handle, button, tools, version }) {
  const jobs = (action, id, data) => api(action, id, data, 'jobs')
  const date = (ms) => (ms ? new Date(ms).toLocaleString() : '—')
  const statuses = {
    running: '运行中',
    succeeded: '成功',
    failed: '失败',
    cancelled: '已中断',
    interrupted: '异常停止',
    timeout: '超时',
    skipped: '跳过',
  }
  const trigger = { timer: '定时', manual: '手动', retry: '重试' }
  async function list() {
    const before = version()
    const rows = await jobs('list')
    if (before !== version()) return
    page(
      '定时任务',
      '<p>本机服务运行期间按计划执行。新任务默认暂停，启用后可能产生 Agent 费用。演示流程中的任务不会自动导入。</p>',
      list,
    )
    const bar = tools()
    button('新建定时任务', () => edit({}), 'primary', bar)
    button('刷新', list, '', bar)
    button('采集轮次',async()=>{
      const rows=await api('report.rounds',null,{},'core')
      page('采集轮次',rows.map(r=>'<details><summary>'+date(r.started)+' · '+(r.ended?'已结束':'采集中')+' · '+r.members.length+' 路 · '+Object.values(r.results).filter(x=>x?.late||x?.status==='failed'||x?.status==='timeout').length+' 异常或迟到</summary>'+OkAdmin.pre(r.results)+'</details>').join('')||'<p>暂无轮次</p>',list)
    },'',bar)
    if (!rows.length)
      body.insertAdjacentHTML(
        'beforeend',
        '<p>还没有任务。可定时运行采集脚本，或调用已配置的本机 Agent。</p>',
      )
    for (const j of rows) {
      const el = document.createElement('article')
      el.innerHTML =
        '<div class="jobHead"><strong>' +
        esc(j.name) +
        '</strong><button type="button" class="jobSwitch" role="switch" aria-checked="' +
        j.enabled +
        '" aria-label="' +
        (j.enabled ? '暂停' : '启动') +
        esc(j.name) +
        '"><i></i><span>' +
        (j.enabled ? '运行中' : '已暂停') +
        '</span></button></div><p>' +
        (j.kind === 'shell' ? 'Shell' : 'Agent') +
        ' · ' +
        (j.cron ? esc(j.cron) : '每 ' + j.intervalMs / 1000 + ' 秒') +
        ' · 下次运行 ' +
        date(j.nextAt) +
        '</p><div class="adminTools"></div>'
      body.append(el)
      const bar = el.lastChild
      const toggle = el.querySelector('.jobSwitch')
      const info = el.querySelector('p')
      const paint = () => {
        toggle.setAttribute('aria-checked', String(j.enabled))
        toggle.setAttribute('aria-label', (j.enabled ? '暂停' : '启动') + j.name)
        toggle.querySelector('span').textContent = j.enabled ? '运行中' : '已暂停'
        info.textContent =
          (j.kind === 'shell' ? 'Shell' : 'Agent') +
          ' · ' +
          (j.cron ? j.cron : '每 ' + j.intervalMs / 1000 + ' 秒') +
          ' · 下次运行 ' +
          date(j.nextAt)
      }
      // Update this row in place so the drawer does not re-render or scroll.
      toggle.onclick = async () => {
        if (toggle.classList.contains('busy')) return
        const next = !j.enabled
        toggle.classList.add('busy')
        toggle.setAttribute('aria-checked', String(next))
        toggle.querySelector('span').textContent = next ? '运行中' : '已暂停'
        try {
          Object.assign(j, await jobs(next ? 'enable' : 'disable', j.id))
        } catch (err) {
          document.querySelector('#admin output').textContent = err.message
        } finally {
          toggle.classList.remove('busy')
          paint()
        }
      }
      button(
        '立即执行',
        async () => {
          const run = await jobs('run', j.id)
          await detail(j, run.id)
        },
        'primary',
        bar,
      )
      button('历史', () => history(j), '', bar)
      button('编辑', () => edit(j), '', bar)
      button(
        '删除',
        async () => {
          if (confirm('删除「' + j.name + '」？运行记录保留。')) {
            await jobs('delete', j.id)
            await list()
          }
        },
        'danger',
        bar,
      )
    }
  }
  async function edit(j) {
    const before = version()
    const agents = await api('list')
    const sources=await api('receiver.list',null,{},'core')
    if (before !== version()) return
    const field = (name, label, content) =>
      '<label class="control" data-field="' + name + '"><span>' + label + '</span>' + content + '</label>'
    const input = (name, label, value = '', type = 'text') =>
      field(
        name,
        label,
        '<input name="' + name + '" type="' + type + '" value="' + esc(j[name] ?? value) + '">',
      )
    const select = (name, label, options) =>
      field(
        name,
        label,
        '<select name="' +
          name +
          '">' +
          options.map(([v, l]) => '<option value="' + esc(v) + '">' + esc(l) + '</option>').join('') +
          '</select>',
      )
    const area = (name, label) =>
      field(name, label, '<textarea name="' + name + '" rows="3">' + esc(j[name]) + '</textarea>')
    page(
      j.id ? '编辑定时任务' : '新建定时任务',
      '<form>' +
        input('name', '名称') +
        select('kind', '执行方式', [
          ['shell', 'Shell · /bin/sh'],
          ['agent', '本机 Agent'],
        ]) +
        area('command', '命令') +
        select('agentId', '选择 Agent', [
          ['', '请先在 Agent 菜单配置'],
          ...agents.map((a) => [a.id, a.name]),
        ]) +
        area('prompt', '提示词') +
        input('cwd', '工作目录') +
        select('mode', '触发方式', [
          ['interval', '固定间隔'],
          ['cron', 'Cron · 本机时区'],
        ]) +
        input('intervalMs', '间隔 ms', 60000, 'number') +
        input('cron', '分 时 日 月 周') +
        select('sourceId','关联数据源',[['','未绑定'],...sources.filter(s=>s.mode==='pull').map(s=>[s.id,s.name])]) +
        select('validation','Shell 结果校验',[['auto','自动识别异常'],['json','完整 JSON · ok=true'],['archive','JSON 与归档文件'],['exit','仅退出码']]) +
        input('timeoutMs', '超时 ms', 120000, 'number') +
        input('retries', '失败重试次数', 0, 'number') +
        input('retryDelayMs', '重试间隔 ms', 5000, 'number') +
        select('overlap', '重叠策略', [
          ['skip', '跳过并记录'],
          ['parallel', '允许并行'],
        ]) +
        '<label><input type="checkbox" name="collectRound">纳入采集轮次</label><label><input type="checkbox" name="enabled">启用计划</label><p>最短间隔 1000 ms。Cron 示例为 0 9 * * 1-5。勾选纳入采集轮次的任务会一起启动，全部跑完并入库后才分析。工作目录留空使用主目录或 Agent 的配置。请仅执行可信命令，采集任务建议选择跳过。</p><div class="adminTools"><button class="tool primary">保存</button></div></form>',
    )
    const form = body.querySelector('form'),
      f = form.elements
    for (const k of ['kind', 'overlap', 'agentId','validation','sourceId']) if (j[k]) f[k].value = j[k]
    f.enabled.checked = !!j.enabled
    f.collectRound.checked = !!j.collectRound
    f.mode.value = j.cron ? 'cron' : 'interval'
    const refresh = () => {
      const shell = f.kind.value === 'shell',
        cron = f.mode.value === 'cron'
      for (const [key, visible] of Object.entries({
        command: shell,
        agentId: !shell,
        prompt: !shell,
        intervalMs: !cron,
        cron,
      })) {
        f[key].closest('label').style.display = visible ? '' : 'none'
        f[key].disabled = !visible
        f[key].required = visible
      }
    }
    refresh()
    form.onchange = refresh
    button('返回', list, '', form.lastChild)
    form.onsubmit = handle(async () => {
      const data = Object.fromEntries(new FormData(form))
      delete data.mode
      data.enabled = f.enabled.checked
      data.collectRound = f.collectRound.checked
      data.cron = data.cron || ''
      for (const key of ['intervalMs', 'timeoutMs', 'retries', 'retryDelayMs'])
        if (key in data) data[key] = Number(data[key])
      await jobs(j.id ? 'update' : 'create', j.id, data)
      await list()
    })
  }
  async function history(j) {
    const before = version()
    const rows = await jobs('runs', j.id)
    if (before !== version()) return
    page(j.name + ' · 最近运行', '<p>最近 50 次，含重试和跳过记录。</p>', () => history(j), history)
    const bar = tools()
    button('返回列表', list, '', bar)
    button('刷新', () => history(j), '', bar)
    for (const r of rows)
      button(
        date(r.startedAt) +
          ' · ' +
          trigger[r.trigger] +
          ' · ' +
          statuses[r.status] +
          ' · ' +
          (r.durationMs ?? '…') +
          ' ms',
        () => detail(j, r.id),
      )
  }
  async function detail(j, id) {
    page(j.name + ' · 执行详情', '<p>读取中…</p>')
    const current = version()
    while (current === version()) {
      const r = await jobs('result', id)
      if (current !== version()) return
      body.innerHTML =
        '<strong>' +
        statuses[r.status] +
        '</strong><small>' +
        trigger[r.trigger] +
        ' · 第 ' +
        r.attempt +
        ' 次 · ' +
        (r.durationMs ?? '…') +
        ' ms</small><p>开始 ' +
        date(r.startedAt) +
        '<br>结束 ' +
        date(r.endedAt) +
        (r.retryAt ? '<br>计划重试 ' + date(r.retryAt) : '') +
        '</p><p>标准输出</p>' +
        OkAdmin.pre(r.output || '—') +
        '<p>错误与诊断</p>' +
        OkAdmin.pre([r.error, r.stderr].filter((v, i, a) => v && a.indexOf(v) === i).join('\n') || '—')
      const bar = tools()
      if (r.status === 'running' || r.retryAt)
        button(
          r.retryAt ? '取消重试' : '中断',
          async () => {
            await jobs('cancel', id)
            await detail(j, id)
          },
          'danger',
          bar,
        )
      button('历史', () => history(j), '', bar)
      button('返回列表', list, '', bar)
      if (r.status !== 'running') break
      await new Promise((resolve) => setTimeout(resolve, 600))
    }
  }
  window.addEventListener('okloop-jobs', handle(list))
}
