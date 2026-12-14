import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { openGame, check } from './smoke.mjs'

const fault = process.argv[2]
if (fault) {
  const { browser, page } = await openGame(320, 200)
  try {
    check('assertion', fault !== 'assertion')
    if (fault === 'exception') {
      await Promise.all([
        page.waitForEvent('pageerror'),
        page.evaluate(() => setTimeout(() => { throw Error('forced exception') }, 0)),
      ])
    }
  } finally { await browser.close() }
} else {
  for (const [mode, code, pattern] of [
    ['clean', 0, /assertion PASS/],
    ['assertion', 1, /assertion FAIL/],
    ['exception', 1, /pageerror FAIL.*forced exception/],
  ]) test(mode, () => {
    const run = spawnSync(process.execPath, [process.argv[1], mode], { encoding: 'utf8', timeout: 30000 })
    assert.match(run.stdout, pattern, run.stderr)
    assert.equal(run.status, code)
  })
}
