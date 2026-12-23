// A virtual controller plays a one-player match, and stays with player two in
// a two-player match. Needs the dev server on :5173.
import { check, openGame } from './smoke.mjs'

const { browser, page } = await openGame(320, 200)
page.setDefaultTimeout(60000)
await page.addInitScript(() => {
  window.shakes = []
  window.pad = { vibrationActuator: { playEffect: async (type, effect) => { window.shakes.push({ type, ...effect }); return 'complete' }, reset: async () => 'complete' }, index: 0, id: 'test', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
  Object.defineProperty(navigator, 'getGamepads', { value: () => [window.pad] })
  window.press = (i, down) => { window.pad.buttons[i] = { pressed: down, value: +down } }
})
const run = fn => page.evaluate(fn)
try {
  await page.goto('http://localhost:5173/?webgl=1&seed=3&manualClock&nodraw&menu=0&frames=2')
  await page.waitForFunction(() => window.__game)
  const draw = await run(() => {
    const game = window.__game
    while (game.match().phase !== 'faceoff') game.advance(0.05)
    window.pad.axes[0] = 1
    game.advance(0.05)
    return document.getElementById('sb-period').textContent
  })
  check('faceoff hint names the controller button', draw === 'DRAW · LB', draw)
  const moved = await run(() => {
    const game = window.__game
    while (game.match().phase !== 'play') game.advance(0.05)
    const from = game.player()
    game.advance(0.1)
    const right = game.p1move()
    window.pad.axes[0] = 0
    game.advance(0.1)
    return { from, right, idle: game.p1move() }
  })
  check('left stick skates and lets go', moved.right.x > 0.9 && moved.idle.x === 0 && moved.idle.z === 0, moved)
  const switched = await run(() => {
    const game = window.__game
    for (let n = 0; n < 40; n++) {
      if (!game.hasPossession()) {
        const before = game.player().index
        window.press(3, true)
        game.advance(0.02)
        window.press(3, false)
        game.advance(0.02)
        if (game.player().index !== before) return true
      }
      game.advance(0.25)
    }
    return false
  })
  check('Y switches player', switched)
  const actions = await run(() => {
    const game = window.__game
    const row = name => game.statistics()[name][0]
    const seek = () => { // chase the puck until our player has it
      for (let n = 0; n < 600 && !game.hasPossession(); n++) {
        const me = game.player(), puck = game.puck(), d = Math.hypot(puck.x - me.x, puck.z - me.z) || 1
        window.pad.axes[0] = (puck.x - me.x) / d
        window.pad.axes[1] = (puck.z - me.z) / d
        game.advance(0.15)
      }
      window.pad.axes[0] = window.pad.axes[1] = 0
      return game.hasPossession()
    }
    const press = button => {
      window.press(button, true)
      game.advance(0.05)
      window.press(button, false)
      game.advance(0.3)
    }
    const out = {}
    const passes = () => row('Passes') + row('Clearances')
    for (let n = 0; n < 5 && !out.pass; n++) { const before = passes(); if (seek()) press(4); out.pass = passes() > before }
    for (let n = 0; n < 5 && !out.shot; n++) { const before = row('Shots'); if (seek()) press(7); out.shot = row('Shots') > before }
    return out
  })
  check('LB passes and RT shoots', actions.pass && actions.shot, actions)
  const shakes = await run(() => window.shakes)
  check('the controller vibrates with the game', shakes.length > 2 && shakes.every(s => s.type === 'dual-rumble' && s.duration > 0 && s.strongMagnitude <= 1 && s.weakMagnitude <= 1), shakes.length)
  check('vibration can be switched off', await run(() => {
    const box = document.querySelector('#rumble')
    box.checked = false
    box.dispatchEvent(new Event('change'))
    window.shakes.length = 0
    for (let n = 0; n < 60; n++) window.__game.advance(0.5)
    const quiet = window.shakes.length === 0
    box.checked = true
    box.dispatchEvent(new Event('change'))
    return quiet
  }))
  await page.keyboard.down('KeyW')
  const keys = await run(() => { while (window.__game.match().phase !== 'play') window.__game.advance(0.1); window.__game.advance(0.1); return window.__game.p1move() })
  await page.keyboard.up('KeyW')
  check('keyboard still works beside it', keys.z < -0.9, keys)

  await page.goto('http://localhost:5173/?webgl=1&seed=3&manualClock&nodraw&frames=2')
  await page.waitForFunction(() => window.__game)
  const two = await run(() => {
    document.querySelector('[data-mode="2p"]').click()
    const game = window.__game
    while (game.match().phase !== 'play') game.advance(0.05)
    window.pad.axes[0] = 1
    game.advance(0.2)
    return game.p1move()
  })
  check('in two-player it does not move player one', two.x === 0 && two.z === 0, two)
} finally { await browser.close() }
