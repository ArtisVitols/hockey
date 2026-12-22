// Capture viewer pages in one browser, each in its own tab.
// node tools/viewer/shoot.mjs outDir name='query' name2='query'...
import { mkdirSync, writeFileSync } from 'fs'
import { openGame } from '../smoke.mjs'

const [dir, ...jobs] = process.argv.slice(2)
const width = Number(process.env.W ?? 960), height = Number(process.env.H ?? 420)
mkdirSync(dir, { recursive: true })
const { browser } = await openGame(width, height)
try {
  for (const job of jobs) {
    const [name, ...rest] = job.split('=')
    const page = await browser.newPage({ viewport: { width, height } })
    page.on('pageerror', e => { console.log(name, 'pageerror', e.stack); process.exitCode = 1 })
    page.on('console', m => { if (/^TIMING/.test(m.text())) console.log(name, m.text()); else if (/error|warn/.test(m.type()) && !/GPU stall|GL Driver|404/.test(m.text())) console.log(name, m.text().slice(0, 400)) })
    const start = Date.now()
    await page.goto(`http://localhost:5173/tools/viewer/?webgl=1&frames=1&${rest.join('=')}`)
    await page.waitForFunction(() => document.title === 'done', {}, { timeout: Number(process.env.LIMIT ?? 40000), polling: 100 })
    const data = await page.evaluate(() => window.shot.split(',')[1])
    writeFileSync(`${dir}/${name}.png`, Buffer.from(data, 'base64'))
    console.log(name, 'ok', Date.now() - start, 'ms')
    await page.close()
  }
} finally { await browser.close() }
