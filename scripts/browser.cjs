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
    await p.click('#admin [data-edit=""]')
    await p.fill('#admin input[name=name]', 'demo-test')
    await p.fill('#admin input[name=path]', '~/test')
    await Promise.all([p.waitForEvent('load'), p.click('#admin form button.primary')])
    await p.waitForSelector('article:has-text("demo-test")')
    assert.ok(cli('skills', 'list').data.some((s) => s.name === 'demo-test'))
    await p.click('#admin [aria-label=关闭管理]')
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
