// Entrance of the players, light show, best goals and the trophy scene in the
// running game. Needs the dev server on :5173.
import { check, openGame } from './smoke.mjs'

const { browser, page } = await openGame(240, 160)
page.setDefaultTimeout(90000)
const text = id => page.textContent('#' + id)
const show = (scene, seconds) => page.evaluate(([a, b]) => window.__game.show(a, b), [scene, seconds])
const active = () => page.evaluate(() => window.__game.show().active)
try {
  await page.addInitScript(() => {
    localStorage.setItem('hockey.Quality', '1')
    localStorage.setItem('hockey.gfx', '{"effects":"On"}')
  })
  await page.goto(`http://localhost:5173/?manualClock&seed=4&renderer=webgl2&camview=broadcast`)
  await page.waitForFunction(() => window.__game)
  await page.evaluate(() => {
    for (const [name, index] of [['Home', 4], ['Away', 7]]) {
      const select = document.querySelector(`[aria-label=${name}]`)
      select.selectedIndex = index
      select.dispatchEvent(new Event('change'))
    }
    document.querySelector('#menu [data-mode=demo]').click()
  })
  const before = await page.evaluate(() => JSON.stringify([window.__game.match(), window.__game.puck(), window.__game.formation()]))
  const first = await show('intro', 2.6)
  check('the first club skates out one by one', first.active && first.players >= 4 && first.players <= 6, JSON.stringify(first))
  check('line-up names the club and its players', /HARBOR[^]*Petrov[^]*Salazar/.test(await text('lineup')), (await text('lineup')).replace(/\s+/g, ' '))
  check('the commentator welcomes everyone', /Harbor.*Ember/.test(await page.evaluate(() => window.__game.said())), await page.evaluate(() => window.__game.said()))
  await show(undefined, 4.8)
  check('then the second club', /EMBER/.test(await text('lineup')))
  const both = await show(undefined, 3)
  check('both clubs stand on the ice', both.players === 12, both.players)
  check('match waits during the show', before === await page.evaluate(() => JSON.stringify([window.__game.match(), window.__game.puck(), window.__game.formation()])))
  await page.keyboard.press('Space')
  check('a key skips the show', !await active() && !await page.isVisible('#lineup') && !await page.isVisible('#replay-tag'))

  // run the match in small steps, so that the picture loop can keep the goals
  const goal = await page.evaluate(() => {
    const game = window.__game
    for (let i = 0; i < 9000 && game.match().phase !== 'goal'; i++) game.advance(0.1)
    return game.match().phase
  })
  check('a goal is scored', goal === 'goal')
  check('the scorer is called by name', await page.evaluate(() => {
    const name = document.querySelector('#hud-detail').textContent.split('·').map(s => s.trim()).find(s => s.includes('#')).split(' ').at(-1)
    return window.__game.said().toUpperCase().includes(name)
  }), `${await text('hud-detail')} / ${await page.evaluate(() => window.__game.said())}`)
  check('coloured beams dim the arena', await page.evaluate(() => window.__game.lights(1.2)) > 0.3)
  await page.evaluate(() => { window.__game.advance(2.75); window.__game.replay(0.1) })
  await page.keyboard.press('Space')
  await page.evaluate(() => { window.__game.replay(1); window.__game.advance(1) })
  await page.keyboard.press('Space')
  await page.evaluate(() => { while (window.__game.match().phase !== 'game_over') window.__game.advance(5) })
  await page.waitForSelector('dialog[open] .stars')
  const stars = await page.$$eval('.stars div', list => list.map(n => n.textContent))
  check('three stars are named', stars.length === 3 && stars.every(s => /HARBOR|EMBER/.test(s)), JSON.stringify(stars))
  await page.click('dialog[open] [data-reel]')
  await page.waitForFunction(() => document.querySelector('#replay-note').textContent.startsWith('Best goals 1'))
  await page.evaluate(() => window.__game.replay(2.5))
  check('best goals play', await page.isVisible('#replay-tag') && !await page.$('dialog[open]'), await text('replay-note'))
  for (let i = 0; i < 3 && !await page.$('dialog[open]'); i++) {
    await page.evaluate(() => window.__game.replay(1))
    await page.keyboard.press('Space')
  }
  check('afterwards the results return', await page.isVisible('dialog[open] .stars'))

  await page.evaluate(() => document.querySelector('dialog[open] .big').click())
  const won = await show('trophy', 6)
  check('the champions stand around the trophy', won.active && won.players === 6, won.players)
  await show(undefined, 12)
  check('the trophy scene ends', !await active())
} finally { await browser.close() }
