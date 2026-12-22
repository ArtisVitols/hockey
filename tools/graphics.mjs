// Renderer choice, explanation of a missing WebGPU, and recovery when the
// graphics driver stops. Uses software WebGPU where the browser offers it.
import { chromium } from 'playwright-core'
import { check } from './smoke.mjs'

const open = async (webgpu, query, store = {}) => {
  const browser = await chromium.launch({ executablePath: chromium.executablePath(), args: ['--use-angle=swiftshader',
    ...(webgpu ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] : [])] })
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } })
  page.setDefaultTimeout(90000)
  page.on('pageerror', e => check('pageerror', false, e.message))
  await page.addInitScript(([s, off]) => {
    if (off) Object.defineProperty(navigator, 'gpu', { value: undefined })
    if (!sessionStorage.seeded) for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v)
    sessionStorage.seeded = '1'
    if (!globalThis.GPUAdapter) return
    const request = GPUAdapter.prototype.requestDevice
    GPUAdapter.prototype.requestDevice = async function (d) { return window.testDevice = await request.call(this, d) }
  }, [{ 'hockey.Quality': '1', ...store }, !webgpu])
  await page.goto('http://localhost:5173/?manualClock&' + query)
  const ready = () => page.waitForFunction(() => window.__game, null, { polling: 200 })
  await ready()
  return { browser, page, ready }
}

const missing = async () => {
  const { browser, page, ready } = await open(false, 'menu=1', { 'hockey.gfx': '{"renderer":"WebGPU"}' })
  try {
    check('forced WebGPU without support is announced', await page.textContent('#hud-banner') === 'WEBGPU UNAVAILABLE')
    await page.click('#menu [data-action=graphics]')
    const text = await page.textContent('.gpu-status')
    check('settings name the backend and the reason', /Running on WebGL2.*this browser has WebGPU missing/.test(text), text)
    await page.click('.graphics-card [data-cancel]')
    await page.evaluate(() => document.querySelector('#app canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await page.waitForSelector('dialog[open] [data-webgl]')
    check('lost WebGL2 context offers a restart', (await page.textContent('dialog[open] h2')) === 'GRAPHICS STOPPED')
    await Promise.all([page.waitForNavigation(), page.click('dialog[open] [data-webgl]')])
    await ready()
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('hockey.gfx')).renderer)
    check('restart button switches the saved renderer', saved === 'WebGL2' && await page.textContent('#hud-banner') !== 'WEBGPU UNAVAILABLE', saved)
  } finally { await browser.close() }
}

const webgpu = async () => {
  const { browser, page } = await open(true, 'ai=1&renderer=webgpu')
  try {
    if (!await page.evaluate(async () => !!await navigator.gpu?.requestAdapter())) return console.log('software WebGPU not offered here, SKIPPED')
    await page.waitForFunction(() => document.querySelector('#backend-badge').textContent.startsWith('WebGPU'), null, { polling: 200 })
    check('forced WebGPU renders with WebGPU', true)
    await page.evaluate(() => window.testDevice.destroy())
    await page.waitForSelector('dialog[open] [data-again]')
    check('lost WebGPU device offers a restart', true)
  } finally { await browser.close() }
}
await Promise.all([missing(), webgpu()])
