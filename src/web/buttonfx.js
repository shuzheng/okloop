'use strict'
// Particle backgrounds for primary buttons in the side panels.
// One shared animation loop draws only buttons that are on screen, and stops when none are.
;(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const live = new Set()
  let frame = 0,
    last = 0
  const palette = {
    dark: ['255,246,232', '255,214,170', '206,180,255'],
    light: ['255,255,255', '255,236,214', '255,210,180'],
  }
  function make(w, h, n) {
    return Array.from({ length: n }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.5 + Math.random() * 1.2,
      vx: 6 + Math.random() * 14,
      vy: (Math.random() - 0.5) * 4,
      tw: Math.random() * 6.28,
      c: Math.floor(Math.random() * 3),
    }))
  }
  function attach(button) {
    if (button.querySelector(':scope > canvas.btnFx')) return
    const canvas = document.createElement('canvas')
    canvas.className = 'btnFx'
    canvas.setAttribute('aria-hidden', 'true')
    button.prepend(canvas)
    const fx = {
      button,
      canvas,
      ctx: canvas.getContext('2d'),
      dots: [],
      sparks: [],
      hot: 0,
      w: 0,
      h: 0,
      loop: button.id === 'run',
      lap: 0,
    }
    button._fx = fx
    button.addEventListener('pointerenter', () => (fx.hover = true))
    button.addEventListener('pointerleave', () => (fx.hover = false))
    button.addEventListener('pointerdown', (e) => {
      const r = button.getBoundingClientRect()
      burst(fx, e.clientX - r.left, e.clientY - r.top)
    })
    live.add(fx)
    start()
  }
  function burst(fx, x, y) {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.28,
        s = 40 + Math.random() * 110
      fx.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c: i % 3 })
    }
    start()
  }
  function size(fx) {
    const w = fx.button.clientWidth,
      h = fx.button.clientHeight,
      dpr = Math.min(2, devicePixelRatio || 1)
    if (w === fx.w && h === fx.h) return
    fx.w = w
    fx.h = h
    fx.canvas.width = w * dpr
    fx.canvas.height = h * dpr
    fx.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    fx.dots = make(w, h, Math.max(14, Math.round((w * h) / 90)))
  }
  // Point on a rounded-rect border at fraction u (clockwise from the top-left straight edge).
  function border(w, h, u, inset = 1) {
    const r = Math.min(7, h / 2 - inset),
      x0 = inset,
      y0 = inset,
      x1 = w - inset,
      y1 = h - inset
    const sw = x1 - x0 - 2 * r,
      sh = y1 - y0 - 2 * r,
      arc = (Math.PI * r) / 2
    const total = 2 * sw + 2 * sh + 4 * arc
    let d = (((u % 1) + 1) % 1) * total
    const segs = [
      [sw, (t) => [x0 + r + t * sw, y0]],
      [arc, (t) => [x1 - r + Math.sin((t * Math.PI) / 2) * r, y0 + r - Math.cos((t * Math.PI) / 2) * r]],
      [sh, (t) => [x1, y0 + r + t * sh]],
      [arc, (t) => [x1 - r + Math.cos((t * Math.PI) / 2) * r, y1 - r + Math.sin((t * Math.PI) / 2) * r]],
      [sw, (t) => [x1 - r - t * sw, y1]],
      [arc, (t) => [x0 + r - Math.sin((t * Math.PI) / 2) * r, y1 - r + Math.cos((t * Math.PI) / 2) * r]],
      [sh, (t) => [x0, y1 - r - t * sh]],
      [arc, (t) => [x0 + r - Math.cos((t * Math.PI) / 2) * r, y0 + r - Math.sin((t * Math.PI) / 2) * r]],
    ]
    for (const [len, at] of segs) {
      if (d <= len) return at(len ? d / len : 0)
      d -= len
    }
    return [x0 + r, y0]
  }
  // "Run one round": particles circulate on an infinity loop and a comet laps the border.
  function drawLoop(fx, dt, now, colors) {
    const { ctx, w, h, button } = fx
    const running = button.disabled || button.classList.contains('running')
    const energy = running ? 1 : fx.hot
    const cx = w / 2,
      cy = h / 2,
      ax = w * 0.42,
      ay = h * 0.34
    const inf = (a) => {
      const s = Math.sin(a),
        c = Math.cos(a),
        k = 1 + s * s
      return [cx + (ax * c) / k, cy + (ay * 2 * s * c) / k]
    }
    // Faint track of the loop.
    ctx.beginPath()
    for (let k = 0; k <= 64; k++) {
      const [x, y] = inf((k / 64) * 6.283)
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
    }
    ctx.strokeStyle = 'rgba(' + colors[0] + ',' + (0.16 + energy * 0.2) + ')'
    ctx.lineWidth = 0.8
    ctx.stroke()
    const speed = reduced.matches ? 0 : 0.35 + energy * 1.4
    fx.lap += dt * speed
    const n = 22
    for (let i = 0; i < n; i++) {
      const a = fx.lap * 2.2 + (i / n) * 6.283
      const [x, y] = inf(a)
      const tw = 0.55 + 0.45 * Math.sin(now / 300 + i * 1.7) ** 2
      for (let k = 1; k <= 4; k++) {
        const [tx, ty] = inf(a - k * 0.05 * (0.6 + energy))
        ctx.fillStyle = 'rgba(' + colors[i % 3] + ',' + tw * 0.18 * (1 - k / 5) + ')'
        ctx.fillRect(tx - 0.6, ty - 0.6, 1.2, 1.2)
      }
      ctx.fillStyle = 'rgba(' + colors[i % 3] + ',' + Math.min(1, tw * (0.7 + energy * 0.3)) + ')'
      ctx.beginPath()
      ctx.arc(x, y, (i % 5 ? 0.8 : 1.4) + energy * 0.3, 0, 6.28)
      ctx.fill()
    }
    // Comet lapping the border: idle it rests dimly, hover/running it races around.
    const head = fx.lap * (0.35 + energy * 0.25)
    const tail = 0.18 + energy * 0.12
    for (let k = 0; k < 28; k++) {
      const f = k / 27
      const [x, y] = border(w, h, head - f * tail)
      const a = (1 - f) ** 1.6 * (0.35 + energy * 0.65)
      ctx.fillStyle = 'rgba(' + colors[0] + ',' + a + ')'
      ctx.beginPath()
      ctx.arc(x, y, (1 - f) * 1.8 + 0.4, 0, 6.28)
      ctx.fill()
    }
    const [hx, hy] = border(w, h, head)
    const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, 7)
    g.addColorStop(0, 'rgba(' + colors[0] + ',' + (0.5 + energy * 0.5) + ')')
    g.addColorStop(1, 'rgba(' + colors[0] + ',0)')
    ctx.fillStyle = g
    ctx.fillRect(hx - 7, hy - 7, 14, 14)
    button.classList.toggle('fxRunning', running)
  }
  function draw(fx, dt, now) {
    const { ctx, button } = fx
    if (!button.isConnected) return live.delete(fx)
    if (!button.offsetParent) return
    size(fx)
    const { w, h } = fx
    if (!w) return
    const enabled = !button.disabled
    fx.hot += ((fx.hover && enabled ? 1 : 0) - fx.hot) * Math.min(1, dt * 6)
    const speed = reduced.matches ? 0 : 1 + fx.hot * 3.2
    const colors = palette[document.documentElement.dataset.theme === 'light' ? 'light' : 'dark']
    ctx.clearRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'lighter'
    if (fx.loop) {
      drawLoop(fx, dt, now, colors)
      drawSparks(fx, dt, ctx, colors)
      ctx.globalCompositeOperation = 'source-over'
      return true
    }
    // Faint flowing filaments, like the connection lines on the workbench.
    for (let k = 0; k < 3; k++) {
      ctx.beginPath()
      for (let x = 0; x <= w; x += 6) {
        const y = h / 2 + Math.sin(x / 18 + now / (900 - fx.hot * 400) + k * 2.1) * (h * (0.18 + k * 0.08))
        x ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
      }
      ctx.strokeStyle = 'rgba(' + colors[k] + ',' + (0.22 + fx.hot * 0.25) + ')'
      ctx.lineWidth = 0.8
      ctx.stroke()
    }
    for (const d of fx.dots) {
      d.x += d.vx * speed * dt
      d.y += d.vy * speed * dt
      d.tw += dt * (2 + fx.hot * 4)
      if (d.x > w + 4) {
        d.x = -4
        d.y = Math.random() * h
      }
      if (d.y < -3) d.y = h + 3
      if (d.y > h + 3) d.y = -3
      const a = Math.min(1, (0.5 + 0.5 * Math.sin(d.tw) ** 2) * (0.7 + fx.hot * 0.25))
      // Short trail behind each particle.
      ctx.fillStyle = 'rgba(' + colors[d.c] + ',' + a * 0.35 + ')'
      ctx.fillRect(d.x - 4 - fx.hot * 6, d.y - d.r * 0.4, 4 + fx.hot * 6, d.r * 0.8)
      ctx.fillStyle = 'rgba(' + colors[d.c] + ',' + a + ')'
      ctx.beginPath()
      ctx.arc(d.x, d.y, d.r * (1 + fx.hot * 0.15), 0, 6.28)
      ctx.fill()
    }
    drawSparks(fx, dt, ctx, colors)
    ctx.globalCompositeOperation = 'source-over'
    return true
  }
  function drawSparks(fx, dt, ctx, colors) {
    fx.sparks = fx.sparks.filter((s) => (s.life -= dt * 1.6) > 0)
    for (const s of fx.sparks) {
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.vx *= 0.94
      s.vy *= 0.94
      ctx.fillStyle = 'rgba(' + colors[s.c] + ',' + s.life + ')'
      ctx.beginPath()
      ctx.arc(s.x, s.y, 0.6 + s.life * 1.6, 0, 6.28)
      ctx.fill()
    }
  }
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now
    let visible = false
    for (const fx of live) if (draw(fx, dt, now)) visible = true
    frame = visible && !document.hidden ? requestAnimationFrame(tick) : 0
  }
  function start() {
    if (!frame && !document.hidden) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }
  const selector = ':is(#admin, #drawer, #inboxSheet) .tool.primary, #run'
  let queued = false
  function scan() {
    queued = false
    document.querySelectorAll(selector).forEach(attach)
    start()
  }
  new MutationObserver(() => {
    if (!queued) {
      queued = true
      queueMicrotask(scan)
    }
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['open', 'class'],
  })
  document.addEventListener('visibilitychange', start)
  scan()
})()
