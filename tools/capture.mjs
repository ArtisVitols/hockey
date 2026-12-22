// Arena screenshots on either graphics backend, using software rendering.
//   node tools/capture.mjs outDir name='view=close&t=6&gpu=webgpu&quality=3' ...
// gpu: webgl (default) or webgpu. quality: 0 Auto, 1 Low, 2 Medium, 3 High.
// panel=1 opens the graphics settings in the pause menu.
// lab=1 opens tools/fxlab (ice, light and post effects only), which is faster.
// t: simulated seconds before the capture. Any other key is passed to the page,
// and set.<key>=<value> writes localStorage. Needs the dev server on :5173.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [dir, ...shots] = process.argv.slice(2)
if (!dir || !shots.length) throw Error('Usage: capture.mjs outDir name=query ...')
mkdirSync(dir, { recursive: true })
const limit = Number(process.env.LIMIT ?? 90000)
const one = async shot => {
  const at = shot.indexOf('=')
  const name = shot.slice(0, at)
  const q = new URLSearchParams(shot.slice(at + 1))
  const take = (key, fallback) => { const v = q.get(key) ?? fallback; q.delete(key); return v }
  const gpu = take('gpu', 'webgl'), seconds = Number(take('t', '0')), view = take('view', 'broadcast')
  const lab = take('lab', ''), panel = take('panel', '')
  const store = { 'hockey.Quality': take('quality', '1') }
  for (const [k, v] of [...q]) if (k.startsWith('set.')) { store['hockey.' + k.slice(4)] = v; q.delete(k) }
  const [width, height] = take('size', '800x450').split('x').map(Number)
  const args = ['--use-angle=swiftshader']
  if (gpu === 'webgpu') args.push(
    // without the Vulkan pair Chromium cannot create the canvas surface and drops the device
    '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader')
  q.set('renderer', gpu === 'webgpu' ? 'webgpu' : 'webgl2')
  const browser = await chromium.launch({ executablePath: chromium.executablePath(), args })
  const start = Date.now(), problems = new Set()
  try {
    const page = await browser.newPage({ viewport: { width, height } })
    page.setDefaultTimeout(limit)
    page.on('pageerror', e => problems.add('pageerror ' + e.message.slice(0, 300)))
    page.on('console', m => { if (['error', 'warning'].includes(m.type()) || m.text().startsWith('[lab]')) problems.add(m.type() + ' ' + m.text().slice(0, 900)) })
    await page.addInitScript(s => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v) }, store)
    if (lab) {
      await page.goto(`http://localhost:5173/tools/fxlab/?${q}`)
      await page.waitForFunction(() => document.title === 'done', null, { polling: 100 })
      await page.screenshot({ path: join(dir, name + '.png'), timeout: limit })
      console.log(name, 'ok', { total: Date.now() - start })
      return
    }
    await page.goto(`http://localhost:5173/?manualClock&ai=1&seed=1&camview=${view}&${q}`)
    await page.waitForFunction(() => window.__game, null, { polling: 200 })
    const ready = Date.now() - start
    // small steps, one rendered frame each, so trails and effects build up
    for (let left = seconds; left > 0; left -= 0.5) await page.evaluate(s => {
      window.__game.advance(s)
      return new Promise(r => requestAnimationFrame(r))
    }, Math.min(0.5, left))
    await page.evaluate(() => new Promise(r => { let n = 3; const f = () => n-- ? requestAnimationFrame(f) : r(); f() }))
    if (panel) await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))
      document.querySelector('#pause-menu [data-action=graphics]').click()
    })
    await page.screenshot({ path: join(dir, name + '.png'), timeout: limit })
    console.log(name, 'ok', { ready, total: Date.now() - start, badge: await page.textContent('#backend-badge') })
  } catch (e) {
    console.log(name, 'FAIL', e.message.slice(0, 300))
    process.exitCode = 1
  } finally {
    for (const p of problems) console.log(' ', name, p)
    await browser.close()
  }
}
const queue = [...shots]
await Promise.all([0, 1].map(async () => { for (let s; (s = queue.shift());) await one(s) }))
