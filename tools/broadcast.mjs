// Penalty, goal, celebration and replay in the running game. SHOTS=dir also
// saves a picture of each stage. Needs the dev server on :5173.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { check, openGame } from './smoke.mjs'

const dir = process.env.SHOTS
if (dir) mkdirSync(dir, { recursive: true })
const { browser, page } = await openGame(...(dir ? [640, 360] : [320, 200]))
page.setDefaultTimeout(60000)
const text = id => page.textContent('#' + id)
const picture = async name => {
  if (!dir) return
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(dir, name + '.png') })
}
const until = (phase, limit) => page.evaluate(([phase, limit]) => {
  const game = window.__game
  // every call redraws the scoreboard, so take a tenth of a second at a time
  for (let i = 0; i < limit * 10 && game.match().phase !== phase; i++) game.advance(0.1)
  return game.match().phase
}, [phase, limit])
try {
  await page.goto('http://localhost:5173/?manualClock&ai=1&seed=4&renderer=webgl2&camview=broadcast')
  await page.waitForFunction(() => window.__game)

  await until('play', 10)
  await page.evaluate(() => window.__game.foul(1))
  check('penalty is whistled', await until('stoppage', 12) === 'stoppage')
  check('foul is announced', await text('hud-banner') === 'TRIPPING', await text('hud-detail'))
  await until('play', 10)
  const lines = await page.evaluate(() => window.__game.formation().teams.map(t => t.length))
  check('power play five on four', lines.join() === '5,4', lines)
  check('power play clock', /GLACIER POWER PLAY 0:\d\d/.test(await text('sb-live')), await text('sb-live'))
  await page.evaluate(() => window.__game.advance(1.5))
  await picture('power-play')

  let phase = 'play'
  for (let n = 0; n < 12 && phase !== 'goal'; n++) phase = await until('goal', 20)
  check('a goal is scored', phase === 'goal')
  check('scorer is named', /#\d+/.test(await text('hud-detail')), await text('hud-detail'))
  await page.evaluate(() => window.__game.advance(1.9))
  await picture('celebration')

  await page.evaluate(() => window.__game.advance(0.85))
  const before = await page.evaluate(() => JSON.stringify([window.__game.match(), window.__game.puck(), window.__game.formation()]))
  const started = await page.evaluate(() => window.__game.replay(2.6))
  check('replay runs', started.active, started.time.toFixed(2))
  check('replay tag shown', await page.isVisible('#replay-tag'))
  await picture('replay-build-up')
  // to the second look, shortly before the puck crosses the line
  const second = await page.evaluate(() => {
    let last = -9, now = window.__game.replay()
    for (let i = 0; i < 900 && now.active && now.time >= last; i++) { last = now.time; now = window.__game.replay(1 / 60) }
    for (let i = 0; i < 400 && now.active && now.time < -0.1; i++) now = window.__game.replay(1 / 60)
    return now
  })
  check('second look from above the net', second.active, second.time.toFixed(2))
  await picture('replay-finish')
  const after = await page.evaluate(() => JSON.stringify([window.__game.match(), window.__game.puck(), window.__game.formation()]))
  check('match waits during the replay', before === after)
  await page.keyboard.press('Space')
  check('a key skips the replay', !(await page.evaluate(() => window.__game.replay())).active && !await page.isVisible('#replay-tag'))
  check('play resumes with a faceoff', await until('faceoff_setup', 3) === 'faceoff_setup')
  await picture('after')
  check('all players return', await page.evaluate(() => window.__game.actors().every(a => a.visible)))
} finally { await browser.close() }
