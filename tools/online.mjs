// Two pages play one match against each other: invite, reply, controls of the
// guest, pause, final, rematch and a lost connection. Needs the dev server on :5173.
import { check, openGame } from './smoke.mjs'

const { browser, page: a } = await openGame(240, 160)
const b = await (await browser.newContext({ viewport: { width: 240, height: 160 } })).newPage()
const problems = []
for (const [name, page] of [['host', a], ['guest', b]]) {
  page.setDefaultTimeout(45000)
  page.on('pageerror', e => problems.push(`${name}: ${e.message}`))
}
const URL = 'http://localhost:5173/?webgl=1&manualClock&nodraw&frames=2&nostun&seed='
const click = (page, q) => page.evaluate(q => document.querySelector(q).click(), q)
const value = (page, name) => page.waitForFunction(n => document.querySelector(`textarea[name=${n}]`)?.value, name).then(v => v.jsonValue())
const board = page => page.evaluate(() => document.querySelector('#sb-a').textContent + ' ' + document.querySelector('#sb-b').textContent)
// the match runs by itself in both pages, faster than real time; each person
// chases the puck and shoots
const play = (page, speed) => page.evaluate(speed => {
  const game = window.__game
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }))
  const held = new Set()
  const hold = (code, on) => { if (held.has(code) !== on) { key(on ? 'keydown' : 'keyup', code); on ? held.add(code) : held.delete(code) } }
  let last = performance.now()
  let n = 0
  clearInterval(window.__run)
  window.__run = setInterval(() => {
    const now = performance.now()
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const o = game.online()
    if (o && game.match().phase !== 'game_over') {
      const p = game.player(), q = game.puck()
      const dir = game.formation().attackDir[o.me]
      const mine = game.hasPossession()
      const to = mine ? { x: 24 * dir, z: 0 } : q
      hold('ArrowRight', to.x - p.x > 0.4)
      hold('ArrowLeft', p.x - to.x > 0.4)
      hold('ArrowDown', to.z - p.z > 0.4)
      hold('ArrowUp', p.z - to.z > 0.4)
      if (mine && !o.me && p.x * dir > 8) game.shoot(26.5 * dir, ++n % 2 ? 0.7 : -0.7, 0.9)
      else if (mine && p.x * dir > 8 && ++n % 6 === 0) { key('keydown', 'KeyD'); key('keyup', 'KeyD') }
      window.__shots = (window.__shots ?? 0) + (mine && p.x * dir > 8 ? 1 : 0)
    }
    game.advance(dt * speed)
  }, 12)
}, speed)
const stop = page => page.evaluate(() => {
  clearInterval(window.__run)
  for (const code of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) window.dispatchEvent(new KeyboardEvent('keyup', { code }))
})
const until = (page, code) => page.waitForFunction(code, null, { polling: 100 })
try {
  await b.addInitScript(() => localStorage.setItem('hockey.Home', '6'))
  await Promise.all([a, b].map((page, i) => page.goto(URL + (5 + i)).then(() => page.waitForFunction(() => window.__game))))
  await click(a, '#menu [data-group=controls] [data-v=classic]')
  await a.evaluate(() => { document.querySelector('#menu [data-group=period] [data-v="60"]').dataset.v = '20' })
  await click(a, '#menu [data-group=period] [data-v="20"]')
  await click(a, '#menu [data-action=online]')
  await click(a, '[data-host]')
  const invite = await value(a, 'invite')
  check('the invite is a link', /^http:\/\/localhost:5173\/#join=I[\w-]+$/.test(invite), `${invite.length} characters`)
  await b.goto(URL + 6 + invite.slice(invite.indexOf('#')))
  check('the link opens the invitation', await value(b, 'invite') === invite.split('#join=')[1] && await b.evaluate(() => location.hash) === '')
  await b.evaluate(() => { document.querySelector('#menu [data-group=controls] [data-v=classic]').click() })
  await click(b, '[data-reply]')
  const reply = await value(b, 'reply')
  await a.fill('textarea[name=reply]', invite)
  await click(a, '[data-accept]')
  await until(a, () => /Paste the reply/.test(document.querySelector('[role=status]').textContent))
  check('a wrong code is explained', true)
  await a.fill('textarea[name=reply]', ' ' + reply + '\n')
  await click(a, '[data-accept]')
  await Promise.all([a, b].map(p => until(p, () => window.__game.online() && document.querySelector('#menu.hidden'))))
  await Promise.all([a, b].map(p => p.evaluate(() => window.__game.advance(0.05))))
  const names = [await board(a), await board(b)]
  check('both see the two chosen clubs', names[0] === names[1] && names[0] === 'GLA 0 0 WIL', names.join(' | '))

  await play(a, 3); await play(b, 1)
  await until(b, () => window.__game.match().phase === 'play')
  const before = await a.evaluate(() => ({ shots: window.__game.statistics().Shots[1] }))
  await b.waitForFunction(() => window.__shots > 6, null, { polling: 50 })
  await until(a, `window.__game.statistics().Shots[1] > ${before.shots}`)
  check('the guest skates, gets the puck and shoots', true)

  // stand still for a moment and compare
  await stop(a)
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 150))
    await a.evaluate(() => window.__game.advance(0))
  }
  await new Promise(r => setTimeout(r, 400))
  await stop(b)
  const look = page => page.evaluate(() => { const { teams, puck } = window.__game.formation(); return { m: window.__game.match(), puck, teams, o: window.__game.online() } })
  const [h, g] = [await look(a), await look(b)]
  const gap = Math.max(Math.hypot(h.puck.x - g.puck.x, h.puck.z - g.puck.z), ...h.teams.flat().map((p, i) => Math.hypot(p.x - g.teams.flat()[i].x, p.z - g.teams.flat()[i].z)))
  check('both see the same picture', gap < 0.01 && h.m.phase === g.m.phase && Math.abs(h.m.clock - g.m.clock) < 0.01 && String(h.m.score) === String(g.m.score), gap.toFixed(4))
  check('each steers the own player', h.o.mine === g.o.other && h.o.other === g.o.mine && h.o.mine < 6 && g.o.mine >= 6, JSON.stringify([h.o, g.o]))

  await b.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })))
  await until(a, () => window.__game.online().paused && document.querySelector('#pause-menu:not(.hidden)'))
  check('a pause stops both', await b.evaluate(() => window.__game.online().paused))
  check('only the host can restart', !await b.isVisible('#restart') && await a.isVisible('#restart'))
  await click(a, '#pause-menu [data-action=resume]')
  await until(b, () => !window.__game.online().paused)

  // the guest leaves the net empty, so that this match gets goals
  await b.evaluate(() => setInterval(() => {
    if (window.__game.match().phase === 'play' && !/WIL EMPTY/.test(document.querySelector('#sb-live').textContent)) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F9' }))
  }, 1500))
  await play(a, 7); await play(b, 1)
  await until(a, () => /WIL EMPTY/.test(document.querySelector('#sb-live').textContent))
  check('the guest can pull the goalie', true)
  await Promise.all([a, b].map(p => p.waitForFunction(() => /FINAL/.test(document.querySelector('dialog[open]')?.textContent), null, { polling: 200, timeout: 150000 })))
  const finals = await Promise.all([a, b].map(p => p.evaluate(() => [...document.querySelectorAll('dialog[open] h2, dialog[open] .fixture, dialog[open] .stars')].map(e => e.textContent).join('|'))))
  check('both see the same final screen', finals[0] === finals[1] && finals[0].length > 100, finals[0].slice(0, 160) + (finals[0] === finals[1] ? '' : '\n' + finals[1]))
  check('the voice of the guest speaks too', /./.test(await b.evaluate(() => window.__game.said())), await b.evaluate(() => window.__game.said()))

  await click(a, 'dialog[open] .big')
  check('a rematch waits for the other', /Waiting/.test(await a.textContent('dialog[open]')))
  await click(b, 'dialog[open] .big')
  await Promise.all([a, b].map(p => until(p, () => !document.querySelector('dialog[open]') && window.__game.match().phase !== 'game_over' && String(window.__game.match().score) === '0,0')))
  check('then a new match begins', true)

  await b.close({ runBeforeUnload: false })
  await until(a, () => /CONNECTION LOST/.test(document.querySelector('dialog[open]')?.textContent))
  check('a lost connection is reported', await a.evaluate(() => !document.querySelector('#menu.hidden') && window.__game.online() === null))
  check('no script errors', !problems.length, problems.join('\n'))
} catch (e) {
  for (const page of [a, b]) console.log(await page.evaluate(() => JSON.stringify([window.__game.match(), window.__game.online(), window.__game.puck(), document.querySelector('dialog[open]')?.textContent.slice(0, 80), document.querySelector('#pause-menu').className])).catch(String))
  console.log(problems.join('\n'))
  throw e
} finally { await browser.close() }
