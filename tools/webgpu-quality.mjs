// Changes the quality level in a running WebGPU match. The picture must stay
// visible and the browser must not reject a frame. Needs the dev server on :5173.
import { chromium } from 'playwright-core'
import { check } from './smoke.mjs'

const browser = await chromium.launch({
  executablePath: chromium.executablePath(),
  args: ['--use-angle=swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 240, height: 200 } })
  page.setDefaultTimeout(150000)
  page.on('pageerror', error => check('pageerror', false, error.stack))
  const rejected = []
  let stage = 'start'
  page.on('console', message => { if (/ValidationError|used in a submit/i.test(message.text())) rejected.push(`at ${stage}: ${message.text().slice(0, 200)}`) })
  await page.addInitScript(() => {
    localStorage.setItem('hockey.Quality', '1')
    window.framesDrawn = 0
    const count = () => { window.framesDrawn++; requestAnimationFrame(count) }
    requestAnimationFrame(count)
  })
  await page.goto('http://localhost:5173/?renderer=webgpu&seed=13&manualClock&menu=0&ai=1&camview=broadcast')
  await page.waitForSelector('#loading.hidden', { state: 'attached' })
  const frames = async n => {
    const from = await page.evaluate(() => window.framesDrawn)
    await page.waitForFunction(to => window.framesDrawn >= to, from + n)
  }
  // brightness of the ice in the lower half, read from a real screenshot
  const brightness = async () => {
    const shot = (await page.screenshot({ type: 'png' })).toString('base64')
    return page.evaluate(async data => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(0, image.height / 2, image.width, image.height / 3).data
      let sum = 0
      for (let i = 0; i < pixels.length; i += 4) sum += pixels[i + 1]
      return Math.round(sum / (pixels.length / 4))
    }, shot)
  }
  await frames(2)
  const start = await brightness()
  check('match is visible', start > 90, start)
  for (const level of ['Medium', 'Low']) {
    stage = level
    await page.evaluate(level => {
      document.querySelector('#menu [data-action=graphics]').click()
      const select = document.querySelector('[data-option=quality]')
      select.value = level
      select.dispatchEvent(new Event('change', { bubbles: true }))
      document.querySelector('.graphics-card [data-cancel]').click()
    }, level)
    await frames(2)
    const light = await brightness()
    check(`still visible after changing to ${level}`, light > 90, light)
  }
  check('no frame was rejected', !rejected.length, `${rejected.length} ${rejected[0] ?? ''}`)
} finally { await browser.close() }
