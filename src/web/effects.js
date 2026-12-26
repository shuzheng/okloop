'use strict'
function mountImpact(call, live, selection) {
  const root = document.querySelector('#impact'),
    esc = OkAdmin.esc
  let period = 'day',
    seq = 0,
    last = '',
    snapshot
  root.innerHTML = `<div class="impactHead"><strong><i></i>工作成效</strong><small>${live ? 'IMPACT' : '演示 · 模拟指标'}</small>
  <div class="impactPeriods"><button data-period="day" aria-pressed="true">24 小时</button><button data-period="today">今天</button><button data-period="weekly">7 天</button></div>
  <button class="askLoop" title="查看事项、时间线和工作摘要">✧ 问 Loop</button>
  <button class="expandImpact" aria-expanded="false">全部指标 ⌄</button></div>
  <div class="impactGrid"></div><div class="impactExtra" hidden></div>`
  const grid = root.querySelector('.impactGrid'),
    extra = root.querySelector('.impactExtra')
  const popup = document.createElement('dialog')
  popup.className = 'impactDialog'
  document.body.append(popup)
  popup.onclick = (e) => {
    if (e.target === popup) popup.close()
  }
  function dialog(title, html) {
    popup.innerHTML =
      '<article><button aria-label="关闭">×</button><h2>' + esc(title) + '</h2>' + html + '</article>'
    popup.querySelector('button').onclick = () => popup.close()
    popup.showModal()
  }
  function chart(values, key) {
    const max = Math.max(1, ...values),
      x = (i) => i * 10 + 2,
      y = (v) => 31 - (26 * Math.max(0, v)) / max
    if (values.includes(null)) {
      const dots = values
        .map((v, i) =>
          v == null
            ? ''
            : '<circle cx="' +
              x(i) +
              '" cy="' +
              y(v) +
              '" r="2.4" fill="currentColor"/>' +
              (i && values[i - 1] != null
                ? '<path d="M' +
                  x(i - 1) +
                  ' ' +
                  y(values[i - 1]) +
                  ' L' +
                  x(i) +
                  ' ' +
                  y(v) +
                  '" stroke="currentColor" stroke-width="1.5"/>'
                : ''),
        )
        .join('')
      return '<svg class="impactPlot" viewBox="0 0 116 36" aria-hidden="true">' + dots + '</svg>'
    }
    const pts = values.map((v, i) => [x(i), y(v)])
    const line = pts
      .map(([a, b], i) =>
        i
          ? 'C' + (a - 5) + ' ' + pts[i - 1][1] + ' ' + (a - 5) + ' ' + b + ' ' + a + ' ' + b
          : 'M' + a + ' ' + b,
      )
      .join(' ')
    return `<svg class="impactPlot" viewBox="0 0 116 36" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${key}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".38"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <path d="${line} L112 36 L2 36Z" fill="url(#${key})"/><path d="${line}" stroke="currentColor" stroke-width="1.6" fill="none" vector-effect="non-scaling-stroke"/><circle cx="112" cy="${pts.at(-1)[1]}" r="2.4" fill="currentColor"/></svg>`
  }
  function demo() {
    const values = [100, 0, 0, 96, 94, 81, 100, 4, 98, 72, 16]
    return {
      agent: 38,
      human: 7,
      waiting: 3,
      trend: [1, 3, 2, 4, 6, 2, 5, 3, 2, 6, 4, 7],
      metrics:
        '采集异常识别 确认遗漏 重复操作 建单准确率 事项召回率 自主完成率 凭证覆盖率 重复确认率 日报准确率 无效Token降幅 经验复用'
          .split(' ')
          .map((label, i) => ({
            label,
            value: values[i],
            key: 'demo' + i,
            unit: i === 1 ? '条' : [2, 10].includes(i) ? '次' : '%',
            target: [100, 0, 0, 95, 95, 80, 100, 5, 95, 70, null][i],
            hint: '演示数据，未计入本机统计。',
            n: 50,
            series: Array.from({ length: 12 }, (_, j) =>
              Math.round(values[i] * (0.8 + 0.15 * Math.sin(j + i))),
            ),
          })),
    }
  }
  async function load() {
    const mine = ++seq
    try {
      const data = live
        ? await call('report.effects', null, { ids: selection().map((l) => l.id), period })
        : demo()
      if (mine !== seq) return
      snapshot = data
      const signature = JSON.stringify([data.metrics, data.agent, data.human, data.waiting, data.trend])
      if (last === signature) return
      last = signature
      const total = data.agent + data.human
      grid.innerHTML =
        `<button class="impactTotal" data-info="summary"><span class="impactRing" style="--share:${total ? (data.agent / total) * 100 : 0}%"><b>${total}</b></span><span>完成记录<strong>Agent ${data.agent} <em>人工 ${data.human}</em></strong></span><span class="completionBars" aria-hidden="true">${data.trend.map((n) => '<i style="height:' + Math.max(5, (100 * n) / Math.max(1, ...data.trend)) + '%"></i>').join('')}</span></button>` +
        [
          ['待我确认', data.waiting, '当前队列', 'hot'],
          ['凭证覆盖率', 6, 'proof', 'mint'],
          ['重复确认率', 7, 'repeat', 'iris'],
          ['无效 Token 降幅', 9, 'savings', 'blue'],
          ['经验复用', 10, 'reuse', 'mint'],
        ]
          .map(([title, i, key, col], index) => {
            const m = index ? data.metrics[i] : null
            return `<button data-info="${m ? i : 'waiting'}" style="--tone:var(--${col})"><span>${title}</span><strong>${m ? (m.value == null ? '—' : m.value + '<em>' + m.unit + '</em>') : i}</strong>
          ${m ? (m.value == null ? '<small>待积累样本</small>' : chart(m.series, 'eff' + key)) : '<small>当前队列</small>'}</button>`
          })
          .join('')
      extra.innerHTML = data.metrics
        .map((m, i) => {
          const v = m.value,
            lower = [1, 2, 7].includes(i)
          const ok = v == null || m.target === null ? null : lower ? v <= m.target : v >= m.target
          const w = v == null ? 0 : m.unit === '%' ? Math.max(0, Math.min(v, 100)) : Math.min(v * 10, 100)
          return `<button data-info="${i}" style="--tone:var(--${ok === false ? 'hot' : ok === true ? 'mint' : 'iris'})"><span>${m.label}</span><strong>${v == null ? '—' : v + m.unit}</strong><i style="--width:${w}%"></i><small>${m.target === null ? '跟踪趋势' : '目标 ' + (lower ? '≤' : '≥') + m.target + m.unit} · ${m.n} 样本</small></button>`
        })
        .join('')
    } catch (e) {
      if (mine === seq) {
        grid.textContent = e.message
        last = ''
      }
    }
  }
  root.onclick = async (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.period) {
      period = b.dataset.period
      root.querySelectorAll('[data-period]').forEach((x) => x.setAttribute('aria-pressed', x === b))
      return load()
    }
    if (b.classList.contains('expandImpact')) {
      extra.hidden = !extra.hidden
      b.setAttribute('aria-expanded', !extra.hidden)
      b.textContent = extra.hidden ? '全部指标 ⌄' : '收起指标 ⌃'
      dispatchEvent(new Event('resize'))
      return
    }
    const k = b.dataset.info
    if (k === 'waiting') return document.querySelector('#inbox').click()
    if (k === 'summary')
      return dialog(
        '完成记录',
        `<p>Agent 执行 ${snapshot.agent} 次 · 人工标记 ${snapshot.human} 次</p>${chart(snapshot.trend, 'impactTrend')}<p>按完成时间划分 12 个时段，统计成功日志，含重跑。外部执行结果还需凭证核实。</p>`,
      )
    if (k) {
      const m = snapshot.metrics[k]
      dialog(
        m.label,
        `<p>${m.hint}</p><b>${m.value == null ? '暂无可用数据' : m.value + m.unit}</b> · 样本 ${m.n}${m.value == null ? '' : chart(m.series, 'impactInspect')}<p>${m.key === 'savings' ? '曲线显示各时段全忽略轮次的 Token 用量。' : '统计范围随顶部时间和 Loop 选择变化。'} 缺少标注或历史基线时不推算达标率。</p>`,
      )
      if (live && !['proof', 'repeat', 'reuse', 'savings'].includes(m.key)) {
        popup.querySelector('article').insertAdjacentHTML(
          'beforeend',
          '<form><select required>' +
            selection()
              .map((l) => '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>')
              .join('') +
            '</select><input required maxlength="180" placeholder="抽查样本 ID"><select><option value="1">' +
            (m.unit === '%' ? '符合' : '确认发生') +
            '</option><option value="0">' +
            (m.unit === '%' ? '不符合' : '未发生') +
            '</option></select><button class="tool primary">记录抽查</button></form><output></output>',
        )
        const f = popup.querySelector('form'),
          o = popup.querySelector('output')
        f.onsubmit = async (ev) => {
          ev.preventDefault()
          try {
            await call('report.review', f.elements[0].value, {
              metric: m.key,
              sample: f.elements[1].value.trim(),
              value: Number(f.elements[2].value),
            })
            await load()
            o.textContent = '已保存，同一指标和样本 ID 再次提交会更新记录。'
            f.elements[1].value = ''
          } catch (err) {
            o.textContent = err.message
          }
        }
      }
      return
    }
    if (!live) return dialog('问 Loop', '请在本机监控中选择 Loop 查询。')
    dialog(
      '问 Loop',
      `<form><select>${selection()
        .map((l) => '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>')
        .join('')}</select>
      <input maxlength="2000" required value="今天处理了哪些事情？还有哪些需要我跟进？"><button class="tool primary">查询</button></form><p>调用所选 Loop 的分析 Agent，使用所选时段的工作记录。可能产生模型费用。</p><output></output>`,
    )
    const f = popup.querySelector('form'),
      o = popup.querySelector('output')
    f.onsubmit = async (e) => {
      e.preventDefault()
      f.querySelector('button').disabled = true
      o.textContent = '正在整理工作记录…'
      try {
        o.textContent = (
          await call('report.ask', f.querySelector('select').value, {
            period,
            question: f.querySelector('input').value,
          })
        ).answer
      } catch (err) {
        o.textContent = err.message
      } finally {
        f.querySelector('button').disabled = false
      }
    }
  }
  if (live)
    setInterval(() => {
      if (!document.hidden) load()
    }, 30000)
  return load
}
