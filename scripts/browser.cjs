const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'okloop-browser-'))
const cli = (...args) =>
  JSON.parse(
    require('node:child_process').execFileSync(process.env.OK_BIN || path.resolve('bin/okloop.js'), [
      '--home',
      home,
      ...args,
    ]),
  )
;(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
    p.setDefaultTimeout(4000)
    const err = []
    p.on('pageerror', (e) => {
      err.push(e.message)
      console.log(e.message)
    })
    const bin = fs.realpathSync(process.env.OK_BIN || path.resolve('bin/okloop.js'))
    const offline = path.resolve(path.dirname(bin), '../src/web/workbench.html')
    await p.goto(require('node:url').pathToFileURL(offline).href)
    await p.waitForSelector('.loopRow .phase')
    const a = cli('start', '--port', '0')
    await p.goto(a.url)
    await p.locator('main header svg').waitFor()
    await p.getByText('登录本机工作台').waitFor()
    // Test copy without touching the user's clipboard.
    await p.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.copied = text
          },
        },
      }),
    )
    await p.click('#copyCommand')
    await p.getByText('已复制', { exact: true }).waitFor()
    assert.equal(await p.evaluate(() => window.copied), 'okloop start')
    await p.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw new Error('denied')
      }
    })
    await p.click('#copyCommand')
    await p.locator('#copyHint:not(:empty)').waitFor()
    assert.equal(await p.evaluate(() => getSelection().toString()), 'okloop start')
    assert.equal(await p.locator('#workspace').count(), 0)
    await p.goto(a.loginUrl)
    await p.waitForSelector('.loopRow .phase')
    assert.equal(new URL(p.url()).hash, '')
    const checkToolbar = async () => {
      const run = await p.locator('#run').boundingBox()
      const toolbar = await p.locator('.toolbar').boundingBox()
      assert.ok(Math.abs(run.x + run.width - toolbar.x - toolbar.width) < 2)
    }
    const checkHover = async () => {
      for (const selector of ['#pause', '#run']) {
        const button = p.locator(selector)
        await button.hover()
        await button.evaluate(async (el) => {
          await Promise.all(el.getAnimations().map((a) => a.finished))
        })
        const styles = await button.evaluate((el) => {
          const css = getComputedStyle(el)
          return [css.boxShadow, css.filter, css.scale, css.backgroundImage]
        })
        assert.deepEqual(styles.slice(0, 3), ['none', 'none', 'none'])
        if (selector === '#run') assert.match(styles[3], /^linear-gradient/)
        else assert.equal(styles[3], 'none')
      }
    }
    assert.equal(await p.locator('.panelTools [aria-haspopup=dialog]').count(), 6)
    assert.equal(await p.locator('nav [aria-current=page]').textContent(), '工作台')
    await checkToolbar()
    await checkHover()
    await p.mouse.move(80, 140, { steps: 5 })
    await p.mouse.down()
    await p.locator('.feedback.ring').first().waitFor({ state: 'attached' })
    await p.mouse.up()
    await p.click('#settingsButton')
    await p.waitForFunction(() => document.querySelector('#settings pre').textContent.includes('started'))
    assert.equal(cli('daemon-logs').data[0].event, 'started')
    await p.fill('#settings input[name=port]', '0')
    await p.selectOption('#settings select', 'light')
    await p.uncheck('#settings input[name=rotation]')
    await Promise.all([p.waitForEvent('load'), p.click('#settings .primary')])
    await p.waitForSelector('html[data-theme=light] .phase')
    await checkHover()
    assert.deepEqual(cli('settings', 'get').data, { theme: 'light', rotation: false, port: 0 })
    assert.equal(await p.locator('[data-auto]').first().getAttribute('aria-pressed'), 'false')
    await p.click('#monitorBar')
    await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: '本机监控' }).click()])
    await p.locator('#workspace [data-admin=loops]').waitFor()
    await p.locator('.setupSteps .next').waitFor()
    assert.equal(await p.locator('.setupSteps button').count(), 4)
    await p.click('.setupSteps button:first-child')
    await p.getByRole('button', { name: '添加 Agent' }).waitFor()
    await p.click('#admin [aria-label=关闭管理]')
    await checkToolbar()
    await p.click('#monitorBar')
    await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: '查看演示' }).click()])
    await p.waitForSelector('.loopRow .phase')
    await p.click('nav [data-admin=skills]')
    await p.getByRole('button', { name: '添加 Skill' }).click()
    await p.fill('#admin input[name=name]', 'demo-test')
    await p.fill('#admin input[name=root]', path.join(home, 'skill'))
    await p.check('#admin input[name=init]')
    await p.click('#admin form .primary')
    await p.getByRole('button', { name: '浏览', exact: true }).click()
    await p.getByRole('button', { name: '预览', exact: true }).click()
    await p
      .locator('#admin pre')
      .getByText('# demo-test')
      .or(p.locator('#admin pre:has-text("demo-test")'))
      .first()
      .waitFor()
    await p.click('#admin [aria-label=关闭管理]')
    await p.click('#agentsBtn')
    const admin = p.locator('#admin')
    const click = (name) => admin.getByRole('button', { name, exact: true }).click()
    await click('添加 Agent')
    await admin.locator('[name=name]').fill('Echo')
    await admin.locator('[name=command]').fill(process.execPath)
    await admin.locator('[name=args]').fill(JSON.stringify(['-e', 'process.stdin.pipe(process.stdout)']))
    await click('保存')
    const echo = admin.locator('article').filter({ hasText: 'Echo' })
    await echo.locator('.agentTitle svg').waitFor()
    const testAgent = echo.getByRole('button', { name: '测试', exact: true })
    assert.equal(await testAgent.evaluate((b) => b.classList.contains('primary')), false)
    await testAgent.click()
    await admin.locator('[name=prompt]').fill('test <b>OK</b>')
    await click('执行测试')
    await admin.getByText(/succeeded/).waitFor()
    assert.equal(await admin.locator('.agentResult').last().textContent(), 'test <b>OK</b>')
    await click('继续会话')
    await admin.getByText(/继续会话 /).waitFor()
    await click('关闭管理')
    await p.click('nav [data-admin=schedules]')
    await click('新建定时任务')
    await admin.locator('[name=name]').fill('sample')
    await admin.locator('[name=command]').fill('printf scheduler-ok')
    await click('保存')
    await click('立即执行')
    await admin.getByText('scheduler-ok', { exact: true }).waitFor()
    await click('历史')
    await admin.getByText(/手动 · 成功/).waitFor()
    await click('返回列表')
    await admin.locator('.jobSwitch[aria-checked=false]').click()
    await admin.locator('.jobSwitch[aria-checked=true]:not(.busy)').click()
    await admin.locator('.jobSwitch[aria-checked=false]:not(.busy)').waitFor()
    await click('编辑')
    await admin.locator('[name=mode]').selectOption('cron')
    await admin.locator('[name=cron]').fill('0 9 * * 1-5')
    await click('保存')
    await admin.getByText(/Shell · 0 9/).waitFor()
    assert.equal(cli('jobs', 'list').data[0].cron, '0 9 * * 1-5')
    await click('关闭管理')
    await p.click('nav [data-admin=sources]')
    await click('新建数据源')
    await admin.locator('[name=name]').fill('push demo')
    await admin.locator('[name=ownerId]').fill('7')
    await admin.locator('[name=mode]').selectOption('push')
    await admin.locator('.sourcePicker summary').click()
    assert.equal(await admin.locator('.sourcePicker button svg').count(), 16)
    await admin.getByRole('button', { name: '浏览器事件' }).waitFor()
    await admin.getByRole('button', { name: 'Agent会话' }).waitFor()
    await admin.locator('[data-icon=git]').click()
    assert.equal(await admin.locator('[name=icon]').inputValue(), 'git')
    await admin.locator('[name=enabled]').check()
    await click('保存')
    const token = JSON.parse(await admin.locator('pre').textContent())
    assert.equal((await fetch(token.url, { method: 'POST', body: '{}' })).status, 401)
    assert.equal(
      (
        await fetch(token.url, {
          method: 'POST',
          headers: { Authorization: token.Authorization },
          body: '{"text":"demo-browser","senderId":7}',
        })
      ).status,
      200,
    )
    await click('返回上一页')
    await admin.locator('article strong svg path[fill]').first().waitFor()
    await click('编辑')
    assert.equal(await admin.locator('.sourcePicker summary').textContent(), 'GitLab 动态')
    await click('返回上一页')
    await click('事件')
    await admin.getByText(/demo-browser/).first().waitFor()
    await click('关闭管理')

    await p.click('nav [data-admin=loops]')
    await click('创建 Loop')
    await admin.locator('[name=name]').fill('example loop')
    await admin.locator('[name=sourceIds]').selectOption({ index: 0 })
    await admin.locator('[name=analyzeAgent]').selectOption({ label: 'Echo' })
    await click('保存')
    await admin.getByText('example loop', { exact: true }).waitFor()
    await admin.locator('.flowCard .jobSwitch[aria-checked=false]').waitFor()
    await admin.locator('.flowLinks summary').click()
    await click('游标')
    await admin.locator('pre:has-text("seq")').waitFor()
    await click('关闭管理')
    await p.click('#inbox')
    await admin.getByText('暂无任务').waitFor()
    await click('全部任务')
    await admin.getByText('任务中心', { exact: true }).waitFor()
    await click('关闭管理')
    await p.click('nav [data-admin=skills]')
    await click('进化')
    await admin.getByText('经验库', { exact: true }).waitFor()
    await click('关闭管理')
    assert.equal(cli('live').data.loops.length, 2)
    await p.click('#monitorBar')
    await Promise.all([p.waitForEvent('load'), click('本机监控')])
    await p.locator('.loopRow [data-ref=phase0]').waitFor()
    assert.equal(await p.locator('.loopRow').count(), 1)
    assert.equal(await p.locator('.loopRow canvas').count(), 1)
    await p.click('#monitorBar')
    const back = admin.locator('#adminBack')
    const heading = admin.locator('h2')
    await heading.getByText('运行监控').waitFor()
    assert.equal(await back.isVisible(), false)
    await click('任务中心')
    await click('待我确认')
    await click('返回上一页')
    await heading.getByText('任务中心').waitFor()
    await click('返回上一页')
    await heading.getByText('运行监控').waitFor()
    assert.equal(await back.isVisible(), false)
    await click('指标口径')
    await back.waitFor()
    await p.mouse.click(40, 200)
    await admin.waitFor({ state: 'hidden' })
    await p.click('#monitorBar')
    await heading.getByText('运行监控').waitFor()
    assert.equal(await back.isVisible(), false)
    await click('Playground')
    await click('比较两版')
    await admin.getByText('回放结果 · 未写入').waitFor()
    await admin.getByText(/1 次模拟执行/).waitFor()
    await click('关闭管理')
    await p.click('#monitorBar')
    await click('异常记录')
    await admin.getByText(/最近 100 条/).waitFor()
    await click('关闭管理')
    // Run the entire installed workflow against a deterministic local CLI.
    const core = (action, id, data) =>
      cli('core', action, ...(id ? [id] : []), ...(data ? ['--json', JSON.stringify(data)] : [])).data
    const flow = core('flow.list')[0]
    const profile = cli('agents', 'list').data.find((a) => a.name === 'Echo')
    const program = `
      const p=JSON.parse(require('node:fs').readFileSync(0,'utf8'))
      const r=p.stage==='analyze'?{decisions:p.events.map(e=>({action:'CREATE',content:'核对采集结果',reason:'sample',key:e.id,eventIds:[e.id],confirm:true}))}:
        p.stage==='evolve'?{lessons:[{file:'references/report.md',topic:'汇报',body:'先列结果，再附依据',evidence:p.events.map(e=>e.id)}]}:
        {status:'succeeded',result:'reviewed'}
      console.log(JSON.stringify(r))
    `
    cli('agents', 'update', profile.id, '--json', JSON.stringify({ args: ['-e', program] }))
    core('flow.update', flow.id, {
      executeAgent: profile.id,
      evolveAgent: profile.id,
      trustExecutor: true,
    })
    core('flow.analyze', flow.id)
    await p.setViewportSize({ width: 375, height: 812 })
    await p.click('#inbox')
    await admin.locator('.taskRow [data-state=waiting_hitl]').waitFor()
    await admin.locator('.taskRow').click()
    await admin.locator('.taskDecisions .primary').waitFor()
    assert.equal(await admin.locator('.primary').count(), 1)
    assert.equal(await admin.locator('pre:visible').count(), 0)
    await admin.locator('.taskRecords summary').first().click()
    await admin.getByText('demo-browser').first().waitFor()
    await admin.locator('.taskEditor summary').first().click()
    await admin.locator('.taskEditor textarea').first().waitFor()
    assert.ok(await admin.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await click('批准')
    await admin.getByText('暂无任务').waitFor()
    await click('关闭管理')
    assert.equal(core('flow.execute', flow.id).results[0].status, 'succeeded')
    await p.click('nav [data-admin=tasks]')
    await admin.locator('.taskRow [data-state=succeeded]').waitFor()
    await admin.locator('.taskRow').click()
    await admin.locator('.taskResult').getByText('reviewed').waitFor()
    await click('关闭管理')
    await p.locator('.queueClear').waitFor()
    await p.setViewportSize({ width: 1440, height: 900 })
    await fetch(token.url, {
      method: 'POST',
      headers: { Authorization: token.Authorization },
      body: '{"text":"demo-followup","senderId":7}',
    })
    const patch = core('flow.evolve', flow.id).patch
    await p.click('nav [data-admin=skills]')
    await click('进化')
    await click('查看差异')
    await click('批准')
    await admin.getByText('applied', { exact: true }).waitFor()
    assert.equal(core('evolution.detail', patch).status, 'applied')
    assert.equal(core('monitor.overview').successRate, 100)
    await click('关闭管理')
    cli('settings', 'update', '--json', '{"theme":"dark"}')
    await p.reload()
    await p.locator('.loopRow [data-ref=phase1]').waitFor()
    assert.equal(await p.locator('[data-ref=loopInfo] strong').textContent(), 'example loop')
    assert.equal(await p.locator('.loopRow .metric').count(), 4)
    assert.equal(await p.locator('.loopRow .written').getAttribute('data-value'), '2')
    assert.equal(await p.locator('.loopRow .consumed').getAttribute('data-value'), '1')
    assert.equal(await p.locator('[data-ref=out3] .qty').getAttribute('data-value'), '1')
    await p.click('[data-ref=out3]')
    await admin.getByText('核对采集结果').waitFor()
    await click('关闭管理')
    await p.click('[data-ref=src0]')
    await admin.getByText(/demo-followup/).first().waitFor()
    await click('关闭管理')
    await p.click('#run')
    await click('取消')
    if (process.env.OK_PREVIEW_DIR)
      await p.screenshot({
        path: path.join(process.env.OK_PREVIEW_DIR, 'okloop-monitor.png'),
        fullPage: true,
      })
    for (const width of [320, 375, 390, 768, 781, 1024, 1440, 1920]) {
      await p.setViewportSize({ width, height: 900 })
      await p.waitForTimeout(70)
      if (width === 390 && process.env.OK_PREVIEW_DIR)
        await p.screenshot({
          path: path.join(process.env.OK_PREVIEW_DIR, 'okloop-monitor-mobile.png'),
          fullPage: true,
        })
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
        String(width),
      )
    }
    assert.equal(await p.locator('.loopRow .written').getAttribute('data-value'), '2')
    // A live refresh must update the existing row, without starting a simulated round.
    await p.click('#pause')
    await fetch(token.url, {
      method: 'POST',
      headers: { Authorization: token.Authorization },
      body: '{"text":"later"}',
    })
    await p.waitForFunction(() => document.querySelector('.written')?.dataset.value === '3')
    assert.equal(await p.locator('.consumed').getAttribute('data-value'), '1')
    assert.equal(await p.locator('[data-ref=queued]').getAttribute('data-value'), '2')
    await p.click('#pause')
    await p.click('[data-ref=phase0]')
    await admin.getByText('example loop · 分析历史').waitFor()
    await click('关闭管理')
    const shared = core('flow.create', null, {
      name: 'another',
      sourceIds: flow.sourceIds,
      skillId: flow.skillId,
      analyzeAgent: profile.id,
    })
    await p.waitForFunction(() => document.querySelectorAll('.loopRow').length === 2, null, {
      timeout: 8000,
    })
    assert.deepEqual(await p.locator('.consumed').evaluateAll(nodes => nodes.map(n => n.dataset.value)), ['1', '0'])
    await p.click('#view')
    await p.locator('#loopOptions input').first().uncheck()
    assert.equal(await p.locator('.loopRow:visible').count(), 1)
    await p.click('#selectAll')
    await p.click('#view')
    assert.equal(await p.locator('.loopRow:visible').count(), 2)
    assert.equal(core('flow.cursors', shared.id)[0].seq, 0)
    await p.click('#monitorBar')
    await Promise.all([p.waitForEvent('load'), click('查看演示')])
    await p.locator('.loopRow .phase').first().waitFor()
    assert.equal(await p.locator('.toolbar .status').textContent(), '模拟运行中（点击左侧进入真实环境）')
    await p.close()
    assert.equal(cli('status').pid, a.pid)
    assert.deepEqual(err, [])
    console.log('browser acceptance OK')
  } finally {
    await b.close()
    cli('stop')
    fs.rmSync(home, { recursive: true, force: true })
  }
})()
