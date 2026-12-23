// The match show, its lights and the trophy with WebGPU: visible, and no frame
// rejected by the browser. Needs the dev server on :5173.
import { chromium } from 'playwright-core'
import { check } from './smoke.mjs'

const browser = await chromium.launch({
  executablePath: chromium.executablePath(),
  args: ['--use-angle=swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 200, height: 140 } })
  page.setDefaultTimeout(150000)
  page.on('pageerror', error => check('pageerror', false, error.stack))
  const rejected = []
  let stage = 'start'
  page.on('console', message => { if (/ValidationError|used in a submit|is invalid|exceeds/i.test(message.text())) rejected.push(`at ${stage}: ${message.text().slice(0, 200)}`) })
  await page.addInitScript(() => {
    localStorage.setItem('hockey.Quality', '1')
    localStorage.setItem('hockey.gfx', '{"effects":"On"}')
    window.framesDrawn = 0
    const count = () => { window.framesDrawn++; requestAnimationFrame(count) }
    requestAnimationFrame(count)
  })
  await page.goto('http://localhost:5173/?renderer=webgpu&seed=13&manualClock&ai=1&camview=broadcast')
  await page.waitForSelector('#loading.hidden', { state: 'attached' })
  const spread = async () => { // darkest and brightest part of the picture
    const from = await page.evaluate(() => window.framesDrawn)
    await page.waitForFunction(to => window.framesDrawn >= to, from + 2)
    const shot = (await page.screenshot({ type: 'png' })).toString('base64')
    return page.evaluate(async data => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(0, 0, image.width, image.height * 0.7).data
      let low = 255, high = 0
      for (let i = 0; i < pixels.length; i += 4) { const v = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3; low = Math.min(low, v); high = Math.max(high, v) }
      return Math.round(high - low)
    }, shot)
  }
  const backend = await page.waitForFunction(() => /^WebGPU/.test(document.querySelector('#backend-badge').textContent)).then(() => true)
  check('runs with WebGPU', backend)
  for (const [scene, seconds] of [['intro', 5], ['trophy', 5]]) {
    stage = scene
    await page.evaluate(([scene, seconds]) => window.__game.show(scene, seconds), [scene, seconds])
    const seen = await spread()
    check(`${scene} is visible`, seen > 80, seen)
    await page.evaluate(() => window.__game.show(undefined, 30))
  }
  check('no frame was rejected', !rejected.length, `${rejected.length} ${rejected[0] ?? ''}`)
} finally { await browser.close() }
