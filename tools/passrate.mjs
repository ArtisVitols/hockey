// Measures targeted-pass completion in an AI-vs-AI game.
import { openGame, check } from './smoke.mjs'
const { browser, page } = await openGame(320, 200)
try {
  await page.goto('http://localhost:5173/?webgl=1&seed=1&manualClock&frames=2&ai=1', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#loading.hidden', { timeout: 60000 })
  await page.evaluate(() => window.__game.advance(240))
  const s = await page.evaluate(() => window.__game.passStats())
  const pct = s.attempts ? ((100 * s.completed) / s.attempts).toFixed(0) : 'n/a'
  console.log(`PASS COMPLETION: ${pct}% (${s.completed}/${s.attempts}) over 4 sim-minutes`)
  console.log(`  intercepted: ${s.intercepted} · missed (nobody got it): ${s.missed}`)
  check('completion', s.attempts > 0 && s.completed / s.attempts >= 0.75)
} finally { await browser.close() }
