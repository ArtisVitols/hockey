import { chromium } from 'playwright-core'

export function check(label, condition, detail = '') {
  console.log(label, condition ? 'PASS' : 'FAIL', detail)
  if (!condition) process.exitCode = 1
}

export async function openGame(width, height) {
  const browser = await chromium.launch({
    executablePath: chromium.executablePath(),
    args: ['--use-angle=swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', error => check('pageerror', false, error.stack))
  page.on('crash', () => check('browser crash', false))
  return { browser, page }
}
