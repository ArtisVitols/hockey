// The in-game speed test from the menu button to the copied text, with steps
// shortened to a few frames. Needs the dev server on :5173.
import { check, openGame } from './smoke.mjs'

const { browser, page } = await openGame(240, 150)
page.setDefaultTimeout(150000)
// the page notes its own labels, a busy machine may be too slow to read them
await page.addInitScript(() => new MutationObserver(() => {
  const label = document.getElementById('speed-tag')?.textContent
  if (label) window.name = label
}).observe(document, { childList: true, subtree: true }))
try {
  await page.goto('http://localhost:5173/?webgl=1&seed=1&speedscale=0.01&frames=1')
  await page.evaluate(() => {
    localStorage.setItem('hockey.Quality', '1')
    localStorage.setItem('hockey.gfx', '{"crowd":"Medium"}')
  })
  await page.waitForFunction(() => window.__game)
  // plain clicks: waiting for a still page takes long at a few frames a second
  await page.evaluate(() => {
    document.querySelector('#menu [data-action=graphics]').click()
    document.querySelector('[data-speed]').click()
  })
  await page.waitForSelector('.speed-card', { state: 'attached' })
  const label = await page.evaluate(() => window.name)
  check('progress is shown', /SPEED TEST 4 of 4 · WebGL2 · Low/.test(label), label)
  const text = await page.inputValue('.speed-card textarea')
  console.log(text)
  check('missing WebGPU is reported', /WebGPU: not available, .+/.test(text))
  check('each setting is measured', (text.match(/^WebGL2 · .*[\d.]+ fps, slowest 1% [\d.]+ fps, game [\d.]+ ms, slowest 1% [\d.]+ ms, \d+ draws$/gm) ?? []).length === 2)
  check('graphics card is named', /Graphics: .*SwiftShader/i.test(text))
  await page.evaluate(() => document.querySelector('.speed-card [data-cancel]').click())
  await page.waitForURL(url => !url.search.includes('speedtest'), { waitUntil: 'commit' })
  check('returns to the page it started from', page.url().includes('speedscale=0.01&frames=1'), page.url())
  const kept = await page.evaluate(() => [localStorage.getItem('hockey.Quality'), localStorage.getItem('hockey.gfx'), sessionStorage.length])
  check('own settings are untouched', kept.join() === '1,{"crowd":"Medium"},0', kept)
} finally { await browser.close() }
