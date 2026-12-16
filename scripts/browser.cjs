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
    const a = cli('start', '--port', '0')
    await p.goto(a.url)
    assert.equal(await p.locator('#workspace').count(), 0)
    await p.goto(a.loginUrl)
    await p.waitForSelector('.loopRow .phase')
    assert.equal(new URL(p.url()).hash, '')
    await p.click('#settingsButton')
    await p.waitForFunction(() => document.querySelector('#settings pre').textContent.includes('started'))
    assert.equal(cli('daemon-logs').data[0].event, 'started')
    await p.fill('#settings input[name=port]', '0')
    await p.selectOption('#settings select', 'light')
    await p.uncheck('#settings input[name=rotation]')
    await Promise.all([p.waitForEvent('load'), p.click('#settings .primary')])
    await p.waitForSelector('html[data-theme=light] .phase')
    assert.deepEqual(cli('settings', 'get').data, { theme: 'light', rotation: false, port: 0 })
    assert.equal(await p.locator('[data-auto]').first().getAttribute('aria-pressed'), 'false')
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
    await click('测试与历史')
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
    await click('启用')
    await click('暂停')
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
    await admin.locator('[name=mode]').selectOption('push')
    await admin.locator('[name=enabled]').check()
    await click('保存')
    const token = JSON.parse(await admin.locator('pre').textContent())
    assert.equal((await fetch(token.url, { method: 'POST', body: '{}' })).status, 401)
    assert.equal(
      (
        await fetch(token.url, {
          method: 'POST',
          headers: { Authorization: token.Authorization },
          body: '{"text":"demo-browser"}',
        })
      ).status,
      200,
    )
    await click('返回')
    await click('事件')
    await admin.getByText(/demo-browser/).waitFor()
    await click('关闭管理')

    await p.click('nav [data-admin=loops]')
    await click('创建 Loop')
    await admin.locator('[name=name]').fill('example loop')
    await admin.locator('[name=sourceIds]').selectOption({ index: 0 })
    await admin.locator('[name=analyzeAgent]').selectOption({ index: 1 })
    await click('保存')
    await admin.getByText('example loop', { exact: true }).waitFor()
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
    for (const width of [320, 375, 390, 768, 781, 1024, 1440, 1920]) {
      await p.setViewportSize({ width, height: 900 })
      await p.waitForTimeout(70)
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
        String(width),
      )
    }
    assert.equal(cli('live').data.loops.length, 2)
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
