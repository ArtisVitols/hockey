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
  // explains failures of any later step: the software driver sometimes stops under load
  page.on('console', message => {
    if (/device lost|context lost|out of memory/i.test(message.text())) console.log('graphics:', message.text().replace(/\s+/g, ' ').slice(0, 200))
  })
  return { browser, page }
}
