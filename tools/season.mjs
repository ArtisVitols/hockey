// A cup from the first click to the end, saved between page loads, and the
// trophy after a won final. Needs the dev server on :5173.
import { check, openGame } from './smoke.mjs'

const { browser, page } = await openGame(240, 160)
page.setDefaultTimeout(60000)
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('hockey.competition')))
const open = async () => {
  await page.goto('http://localhost:5173/?webgl=1&seed=5&manualClock&nodraw&frames=2')
  await page.waitForFunction(() => window.__game)
}
// our player shoots at the net whenever he has the puck
const playMatch = () => page.evaluate(() => {
  const game = window.__game
  for (let i = 0; i < 9000 && game.match().phase !== 'game_over'; i++) {
    game.advance(0.25)
    if (game.hasPossession()) {
      const dir = game.formation().attackDir[0]
      if (game.player().x * dir > 8) game.shoot(26.5 * dir, i % 2 ? 0.7 : -0.7, 0.9)
    }
  }
  return { ...game.match(), names: document.querySelector('#sb-a').textContent }
})
const click = selector => page.evaluate(q => document.querySelector(q).click(), selector)
try {
  await open()
  await click('#menu [data-group=difficulty] [data-v=easy]')
  await click('#menu [data-group=period] [data-v="60"]')
  await click('#menu [data-action=season]')
  await page.evaluate(() => { document.querySelector('.season-card select').value = '3' })
  await click('.season-card [data-kind=cup]')
  let cup = await saved()
  check('a cup begins with four quarter-finals', cup.rounds.length === 1 && cup.rounds[0].length === 4 && cup.club === 3 && cup.period === 60 && cup.difficulty === 'easy')
  check('the page shows the next match', /QUARTER-FINAL/.test(await page.textContent('.season-card')) && !!await page.$('.season-card [data-play]'))
  await click('.season-card [data-play]')
  const first = await playMatch()
  check('the club plays as the home side', first.names.startsWith('FOR'), first.names)
  cup = await saved()
  const own = cup.rounds[0].find(g => g.home === 3 || g.away === 3)
  const score = own.home === 3 ? own.score : [...own.score].reverse()
  check('the result is saved at the final horn', score.join() === first.score.join(), `${score} ${first.score}`)
  check('all other games of the round are decided', cup.rounds[0].every(g => g.score) && cup.rounds[1]?.length === 2)
  const names = Object.keys(cup.scorers).length
  check('scorers are counted', names > 0, names)
  await click('dialog[open] .big')
  check('CONTINUE returns to the cup page', await page.isVisible('.season-card') && !await page.$('#menu.hidden'))
  await open()
  await click('#menu [data-action=season]')
  check('the cup survives a reload', JSON.stringify(await saved()) === JSON.stringify(cup) && /QUARTER-FINAL/.test(await page.textContent('.season-card')))
  await click('.season-card [data-cancel]')

  // finals only: the scene after a win, and the page after either result
  const seen = {}
  for (let n = 0; n < 8 && !(seen.won && seen.lost); n++) {
    await page.evaluate(n => {
      const g = (home, away, score) => ({ home, away, ...(score ? { score, ending: '' } : {}) })
      localStorage.setItem('hockey.competition', JSON.stringify({ version: 1, kind: 'cup', club: n % 8, difficulty: n % 2 ? 'hard' : 'easy', period: 20, rules: 'Arcade', seed: n, scorers: {},
        rounds: [[g(0, 1, [1, 0])], [g(0, 1, [1, 0])], [g(n % 8, (n + 1) % 8)]] }))
    }, n)
    await click('#menu [data-action=season]')
    await click('.season-card [data-play]')
    const { score } = await playMatch()
    const won = score[0] > score[1]
    await click('dialog[open] .big')
    const scene = await page.evaluate(() => window.__game.show(undefined, 1))
    if (scene.active !== won) check('trophy scene only for champions', false, JSON.stringify({ score, scene }))
    if (won) await page.evaluate(() => window.__game.show(undefined, 20))
    const text = await page.textContent('.season-card h2')
    if (won ? /ARE CHAMPIONS/.test(text) : /WIN THE TROPHY/.test(text)) seen[won ? 'won' : 'lost'] = true
    else check('page after the final', false, text)
    await click('.season-card [data-cancel]')
  }
  check('a won final ends with the trophy, and so does the page', !!seen.won)
  check('a lost final names the other champions', !!seen.lost)
  await click('#menu [data-action=season]')
  await click('.season-card [data-new]')
  check('a finished cup makes room for a new one', !!await page.$('.season-card [data-kind=season]') && await saved() === null)
  await click('.season-card [data-kind=season]')
  check('a season shows its table', (await page.$$('.season-card tbody tr')).length === 8)
  await click('.season-card [data-new]')
  await click('dialog[open] [data-cancel]')
  check('ending a season asks first', await saved() !== null && await page.isVisible('.season-card'))
} finally { await browser.close() }
