// Verifies the pause menu (Esc) and camera views: vertical-cam input remap,
// clock freeze while paused, camera switch + persistence.
import { openGame, check } from './smoke.mjs'
const { browser, page } = await openGame(800, 600)
try {
  await page.goto('http://localhost:5173/?webgl=1&seed=1&manualClock&frames=2&menu=0&camview=vertical', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#loading.hidden', { timeout: 60000 })
  await page.evaluate(() => window.__game.advance(4)) // through faceoff into play

  // under the vertical cam, W (screen-up) must map to the attack direction
  // (±x), not rink -z; assert on the post-rotation intent — position deltas
  // race the auto-switcher (controlled identity can change mid-hold)
  await page.keyboard.down('KeyW')
  await page.evaluate(() => window.__game.advance(0.1))
  const mv = await page.evaluate(() => window.__game.p1move())
  await page.keyboard.up('KeyW')
  await page.evaluate(() => window.__game.advance(0.1))
  console.log(`W move intent under vertical cam: x=${mv.x.toFixed(2)} z=${mv.z.toFixed(2)}`)
  const upIce = Math.abs(mv.x) > 0.9 && Math.abs(mv.z) < 0.1
  console.log(upIce ? 'VERTICAL MOVE REMAP: PASS' : 'VERTICAL MOVE REMAP: FAIL')

  // pause menu: Esc opens it and freezes the clock, camera click works, Esc resumes
  await page.keyboard.press('Escape')
  const menuVisible = await page.evaluate(() => !document.getElementById('pause-menu').classList.contains('hidden'))
  const c1 = await page.evaluate(() => window.__game.match().clock)
  await page.evaluate(() => window.__game.advance(2))
  const c2 = await page.evaluate(() => window.__game.match().clock)
  console.log(`PAUSE MENU: visible=${menuVisible} clockFrozen=${c1 === c2}`)
  // the distance slider belongs to the current view and shows at once behind the menu
  const distance = await page.evaluate(() => {
    const slider = document.querySelector('.camera-distance input')
    const spread = value => {
      slider.value = value
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      const a = window.__game.project(0, -4), b = window.__game.project(0, 4)
      return Math.hypot(a.x - b.x, a.z - b.z)
    }
    const near = spread(0.6), far = spread(1.6)
    spread(1.3)
    return { near, far, saved: localStorage.getItem('hockey.cameraDistance') }
  })
  if (process.argv[2]) {
    // raw CDP capture — page.screenshot waits for frame stability that the
    // ~2 fps swiftshader render loop never reaches. The 0.3 s fade-in also
    // never advances under the starved animation clock, so force it off,
    // then give the compositor a few frames to paint the overlay.
    await page.addStyleTag({ content: '#pause-menu { transition: none; }' })
    await page.waitForTimeout(3000)
    const cdp = await page.context().newCDPSession(page)
    const shot = await cdp.send('Page.captureScreenshot')
    const { writeFileSync } = await import('fs')
    writeFileSync(process.argv[2], Buffer.from(shot.data, 'base64'))
  }
  await page.locator('#pause-menu button[data-v="broadcast"]').evaluate(button => button.click())
  await page.locator('#pause-menu button[data-action="resume"]').evaluate(button => button.click())
  const resumed = await page.evaluate(() => document.getElementById('pause-menu').classList.contains('hidden'))
  const saved = await page.evaluate(() => localStorage.getItem('hockey.camera'))
  console.log(`RESUME: hidden=${resumed} savedCamera=${saved}`)
  const message = await page.evaluate(() => document.querySelector('dialog[open]')?.textContent ?? '')
  check('no message over the game', !message, message)
  check('VERTICAL MOVE REMAP', upIce)
  check('distance slider', distance.near > distance.far * 1.2 && JSON.parse(distance.saved).vertical === 1.3 && JSON.parse(distance.saved).close === 1, distance)
  check('pause freeze', menuVisible && c1 === c2)
  check('resume and camera', resumed && saved === 'broadcast')
} finally { await browser.close() }
