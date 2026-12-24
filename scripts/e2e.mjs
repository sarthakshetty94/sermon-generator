// Browser check at phone width against `npm run preview`, with simulated BT Servant,
// GDELT and ESV replies. Usage: npm run build && npm run e2e
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'

const shots = process.env.SHOTS_DIR
if (shots) mkdirSync(shots, { recursive: true })
const server = await preview({ logLevel: 'error' })
const URL_ = 'http://localhost:4173/sermon-generator/'
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' })

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
const sse = (value) => ({
  status: 200,
  headers: { ...CORS, 'Content-Type': 'text/event-stream' },
  body: `data: {"type":"status","message":"Thinking…"}\n\ndata: ${JSON.stringify({ type: 'complete', response: { responses: [value] } })}\n\n`,
})

async function open(name, { scheme = 'light', settings = { btsKey: 'test', esvKey: 'test' }, sw = 'block', width = 390 } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme, serviceWorkers: sw })
  await context.addInitScript((s) => {
    if (!localStorage.getItem('emmaus.settings')) localStorage.setItem('emmaus.settings', JSON.stringify(s))
  }, settings)
  const asked = []
  await context.route('**/api/v1/chat/stream', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const body = route.request().postDataJSON()
    asked.push(body)
    const m = body.message
    if (m.includes('"themes"')) return route.fulfill(sse('{"themes":["reconciliation","hospitality"]}'))
    if (m.includes('"choices"')) return route.fulfill(sse('{"choices":[{"number":2,"summary":"Neighbours share a meal.","connection":"Christ was known in the breaking of bread."}]}'))
    if (m.includes('"main_idea"')) return route.fulfill(sse('{"title":"Burning hearts","main_idea":"Jesus opens the Scriptures.","points":[{"heading":"He draws near","verses":"13-24","explain":"E","apply":"A"}],"closing":"Stay with us."}'))
    const who = m.includes('"who"') ? '"who":"Amy Carmichael","where":"Dohnavur","when":"1901",' : '"type":"folk tale",'
    return route.fulfill(sse('```json\n{"title":"The lamp on the road",' + who + '"story":"A traveller met a stranger at dusk.","connection":"So the two on the road."}\n```'))
  })
  await context.route('https://api.gdeltproject.org/**', (route) =>
    route.fulfill({ headers: CORS, json: { articles: [
      { url: 'https://news.example/1', title: 'First headline', seendate: '20261220T000000Z', domain: 'news.example' },
      { url: 'https://news.example/2', title: 'Village opens its homes after flood', seendate: '20261221T000000Z', domain: 'news.example' },
      ...[3, 4, 5].map((n) => ({ url: `https://news.example/${n}`, title: `Headline ${n}`, seendate: '20261221T000000Z', domain: 'news.example' })),
    ] } }))
  await context.route('https://api.esv.org/**', (route) =>
    route.fulfill({ headers: CORS, json: { passages: ['[1] First simulated verse. [2] Second simulated verse.'] } }))
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(URL_)
  const shot = (step) => shots && page.screenshot({ path: join(shots, `${name}-${step}.png`) })
  const noOverflow = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: page scrolls sideways`)
  return { page, context, errors, asked, shot, noOverflow }
}
const tab = (page, name) => page.getByRole('navigation').getByRole('button', { name }).click()
const verse = (page, n) => page.locator('.scripture [role=button]').filter({ has: page.locator('sup', { hasText: new RegExp(`^${n}$`) }) }).first()
async function select(page, a, b) {
  await verse(page, a).locator('sup').click()
  await verse(page, b).locator('sup').click()
}

const scenarios = {
  async journey() {
    const { page, errors, asked, shot, noOverflow } = await open('journey')
    await verse(page, 1).waitFor()
    await select(page, 13, 35)
    await page.getByText('Luke 24:13–35', { exact: true }).waitFor()
    await shot('1-read')
    await noOverflow()
    await page.getByRole('button', { name: 'Use passage' }).click()
    await shot('2-find-empty')
    await page.getByRole('button', { name: 'Find a story' }).click()
    await page.getByRole('button', { name: 'Find a missionary story' }).click()
    await page.getByRole('button', { name: 'Find current affairs' }).click()
    await page.getByText('Village opens its homes after flood').waitFor()
    await page.getByText('Amy Carmichael · Dohnavur · 1901').waitFor()
    assert.equal(await page.getByRole('link', { name: 'Read at news.example' }).getAttribute('href'), 'https://news.example/2')
    assert.ok(asked[0].message.includes('Luke 24:13–35') && asked[0].message.includes('Emmaus'))
    while (await page.getByRole('button', { name: 'Add to sermon' }).count()) await page.getByRole('button', { name: 'Add to sermon' }).first().click()
    await noOverflow()
    await shot('3-find')
    await tab(page, 'Sermon')
    await page.getByRole('button', { name: 'Draft an outline' }).click()
    await page.waitForFunction(() => document.querySelector('#outline').value.includes('He draws near'))
    await page.locator('#notes').fill('Remember the bread')
    await shot('4-sermon')
    await noOverflow()
    await page.waitForTimeout(300)
    await page.reload()
    await tab(page, 'Sermon')
    await page.waitForFunction(() => document.querySelector('#notes')?.value === 'Remember the bread')
    assert.equal(await page.locator('#title').inputValue(), 'Burning hearts')
    assert.equal(await page.getByRole('heading', { level: 3 }).filter({ visible: true }).count(), 3)
    // A different passage starts a new sermon and keeps the old one.
    await tab(page, 'Bible')
    await page.getByRole('button', { name: 'Previous chapter' }).click()
    await page.getByRole('button', { name: /Luke 23/ }).waitFor()
    await verse(page, 1).locator('sup').click()
    await page.getByRole('button', { name: 'Use passage' }).click()
    await tab(page, 'Sermon')
    await page.getByRole('button', { name: /^Burning hearts/ }).click()
    assert.equal(await page.locator('#notes').inputValue(), 'Remember the bread')
    assert.deepEqual(errors, [])
  },
  async indic() {
    const { page, errors, shot, noOverflow } = await open('indic', { scheme: 'dark' })
    for (const [short, slug] of [['IRV தமிழ்', 'ta'], ['IRV മലയാളം', 'ml'], ['IRV हिन्दी', 'hi']]) {
      await page.locator('header button').nth(1).click()
      await page.getByRole('button', { name: short, exact: true }).last().click()
      if (slug === 'ta') await shot('picker')
      await page.getByLabel('Find a book').fill('luke')
      await page.locator('dialog section button').first().click()
      await page.locator('dialog').getByRole('button', { name: '24', exact: true }).click()
      await verse(page, 1).waitFor()
      await select(page, 13, 15)
      await page.evaluate(() => document.fonts.ready)
      await shot(slug)
      await noOverflow()
    }
    assert.deepEqual(errors, [])
  },
  async esv() {
    const { page, context, errors, shot } = await open('esv', { settings: { btsKey: '', esvKey: '' } })
    await page.locator('header button').nth(1).click()
    await page.getByRole('button', { name: 'ESV', exact: true }).click()
    await page.getByRole('button', { name: 'Luke', exact: true }).click()
    await page.locator('dialog').getByRole('button', { name: '24', exact: true }).click()
    await page.getByText(/Add your free ESV API key/).waitFor()
    await page.getByRole('button', { name: 'Open Settings' }).click()
    await page.getByLabel('ESV API key').fill('abc')
    await shot('settings')
    await tab(page, 'Bible')
    await page.getByText('Second simulated verse.').waitFor()
    await page.getByText(/© 2001 by Crossway/).waitFor()
    await verse(page, 2).locator('sup').click()
    await page.getByRole('button', { name: 'Use passage' }).click()
    await page.getByRole('button', { name: 'Find a story' }).click()
    await page.getByText(/Add your BT Servant key/).waitFor()
    await page.getByRole('button', { name: 'Open Settings' }).click()
    await page.getByRole('textbox', { name: 'BT Servant key' }).fill('bts')
    await tab(page, 'Find')
    await page.getByRole('button', { name: 'Find a story' }).click()
    await page.getByText('The lamp on the road').waitFor()
    const stored = await page.evaluate(async () => {
      const db = await new Promise((r) => { const q = indexedDB.open('emmaus'); q.onsuccess = () => r(q.result) })
      const rows = await new Promise((r) => { const q = db.transaction('sermons').objectStore('sermons').getAll(); q.onsuccess = () => r(q.result) })
      return JSON.stringify([rows, { ...localStorage }])
    })
    assert.ok(stored.includes('"esv') && !stored.includes('simulated verse'), 'ESV text must not be stored')
    assert.deepEqual(errors, [])
    await context.close()
  },
  async twoTabs() {
    const { page: a, context } = await open('tabs')
    await verse(a, 1).waitFor()
    await tab(a, 'Sermon')
    await a.locator('#notes').fill('one')
    await a.waitForTimeout(300)
    const b = await context.newPage()
    await b.goto(URL_)
    await tab(b, 'Sermon')
    await b.locator('#notes').fill(Array(80).fill('A long paragraph that wraps over several lines on a phone.').join('\n'))
    await a.waitForFunction(() => document.querySelector('#notes').value.length > 1000)
    await a.locator('#title').fill('Title from A')
    await b.waitForFunction(() => document.querySelector('#title').value === 'Title from A')
    assert.ok((await b.locator('#notes').inputValue()).length > 1000, 'notes from the other tab must survive')
    assert.ok(await b.evaluate(() => { const t = document.querySelector('#notes'); return t.scrollHeight <= t.clientHeight }), 'long notes must not be cut off')
  },
  async offline() {
    const { page, context } = await open('offline', { sw: 'allow' })
    await verse(page, 1).waitFor()
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.waitForFunction(() => navigator.serviceWorker.controller)
    await context.unroute('**/api/v1/chat/stream')
    await context.setOffline(true)
    await page.reload()
    await verse(page, 1).waitFor()
    await page.getByRole('button', { name: 'Next chapter' }).click()
    await page.locator('header button').nth(1).click()
    await page.getByRole('button', { name: 'Genesis', exact: true }).click()
    await page.locator('dialog').getByRole('button', { name: '1', exact: true }).click()
    await page.getByText(/You are offline/).waitFor()
  },
  async desktop() {
    const { page, shot, noOverflow } = await open('desktop', { width: 1280 })
    await verse(page, 1).waitFor()
    await select(page, 13, 35)
    await shot('read')
    await noOverflow()
  },
}

const names = Object.keys(scenarios)
const results = await Promise.allSettled(names.map((n) => scenarios[n]()))
results.forEach((r, i) => {
  console.log(`${r.status === 'fulfilled' ? 'ok  ' : 'FAIL'} ${names[i]}`)
  if (r.status === 'rejected') console.error(String(r.reason?.stack ?? r.reason).slice(0, 1500))
})
await browser.close()
await server.close()
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0)
