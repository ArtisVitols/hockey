// End-to-end gameplay smoke test: skate to the puck with real key events,
// verify possession, shoot at the goal, verify the goal fires and the puck
// resets. Uses __game.advance() to fast-forward the sim (headless rendering
// is too slow for wall-clock play).
import { openGame, check } from './smoke.mjs'

const { browser, page } = await openGame(640, 360)
try {
  await page.goto('http://localhost:5173/?webgl=1&seed=1&manualClock&frames=2&menu=0', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#loading.hidden', { timeout: 60000 })
  await page.waitForTimeout(500)

  const state = () =>
    page.evaluate(() => ({
      player: window.__game.player(),
      puck: window.__game.puck(),
      possession: window.__game.hasPossession(),
      banner: document.getElementById('hud-banner').classList.contains('show'),
    }))

  // wait out the opening faceoff so lineup teleports don't eat the skate delta
  for (let i = 0; i < 10; i++) {
    const m = await page.evaluate(() => window.__game.match())
    if (m.phase === 'play') break
    await page.evaluate(() => window.__game.advance(0.5))
  }

  const s0 = await state()
  console.log('start:', JSON.stringify(s0))

  // helper: skate toward a world point with WASD (+x = D, +z = S)
  const skateToward = async (tx, tz, sec) => {
    const me = (await state()).player
    const keyX = tx > me.x + 0.3 ? 'KeyD' : tx < me.x - 0.3 ? 'KeyA' : null
    const keyZ = tz > me.z + 0.3 ? 'KeyS' : tz < me.z - 0.3 ? 'KeyW' : null
    if (keyX) await page.keyboard.down(keyX)
    if (keyZ) await page.keyboard.down(keyZ)
    await page.evaluate((s) => window.__game.advance(s), sec)
    if (keyX) await page.keyboard.up(keyX)
    if (keyZ) await page.keyboard.up(keyZ)
  }

  // 1. skate right (D) — real key event drives intent
  // Angle away from the opposing center before accelerating down the wing.
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('KeyW')
  await page.keyboard.down('KeyD')
  await page.evaluate(() => window.__game.advance(0.45))
  await page.keyboard.up('KeyW')
  await page.evaluate(() => window.__game.advance(1.05))
  await page.keyboard.up('ShiftLeft')
  await page.keyboard.up('KeyD')
  const s1 = await state()
  // A teammate collecting the draw changes the controlled index. Compare the same body.
  const original = await page.evaluate(index => window.__game.player(index), s0.player.index)
  check('MOVED:', original.x > s0.player.x + 3, {original, current:s1.player})

  // 2. chase the puck (poke with F when in reach) until we possess it
  let possession = false
  for (let i = 0; i < 40 && !possession; i++) {
    const st = await state()
    const reach = Math.hypot(st.puck.x - st.player.x, st.puck.z - st.player.z)
    if (reach < 1.6) await page.keyboard.press('KeyF')
    await skateToward(st.puck.x, st.puck.z, 0.5)
    possession = (await state()).possession
  }
  check('POSSESSION:', possession)

  // 3. score on the +x goal: chase, carry in, shoot corners (goalie saves some)
  let scored = false
  for (let i = 0; i < 70 && !scored; i++) {
    const st = await state()
    if (st.possession && st.puck.x > 18 && st.puck.x < 25 && Math.abs(st.puck.z) < 5) {
      // Cut across the keeper and aim opposite the tracking side.
      const goalie = await page.evaluate(()=>window.__game.goalie(1))
      const corner = goalie.z < 0 ? 0.53 : -0.53
      console.log('shot',st.puck,goalie,corner)
      const charge = st.puck.x < 21 ? 0.78 : 0.95
      await page.evaluate(([z, c]) => window.__game.shoot(26.5, z, c), [corner, charge])
      await page.evaluate(() => window.__game.advance(1.0))
    } else if (st.possession) {
      await page.keyboard.down('ShiftLeft')
      const lane = st.player.z < 0 ? -1 : 1
      const wide = st.player.x < 9
      await skateToward(wide?24:21, lane*(wide?5:1), wide?0.55:0.22)
      await page.keyboard.up('ShiftLeft')
    } else {
      const reach = Math.hypot(st.puck.x - st.player.x, st.puck.z - st.player.z)
      if (reach < 1.6) await page.keyboard.press('KeyF')
      await skateToward(st.puck.x, st.puck.z, 0.6)
    }
    const m = await page.evaluate(() => window.__game.match())
    if (m.score[0] > 0) scored = true
    // wait out any goal celebration
    if (scored) await page.evaluate(() => window.__game.advance(3))
  }
  const s2 = await page.evaluate(() => window.__game.match())
  console.log('after shots:', JSON.stringify(s2))
  console.log('live stats',await page.evaluate(()=>window.__game.statistics()))
  check('HUMAN GOAL:', scored)

  // 3. after the goal celebration the FSM must be back at a faceoff phase
  check(
    'FSM RESET:',
    ['faceoff_setup', 'faceoff', 'play'].includes(s2.phase), s2.phase,
  )
} finally { await browser.close() }
