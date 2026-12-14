import { createServer } from 'vite'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const server = await createServer({ server: { host: 'localhost', strictPort: true, hmr: false } })
try {
  await server.listen()
  const suite = ['event-audio','poses','audio', 'navigation', 'menu-paths', 'modes', 'exhibition', 'training', 'drive', 'classic-drive', 'pausecam', 'passrate', 'soak']
  const selected=process.argv.slice(2)
  for(const name of selected) if(!suite.includes(name)) throw Error('Unknown smoke script '+name)
  for (const script of selected.length ? selected : suite) {
    const child = spawn(process.execPath, [`tools/${script}.mjs`, ...(script === 'soak' ? ['5'] : [])], {
      stdio: 'inherit', timeout: 240000,
    })
    const [code, signal] = await once(child, 'close')
    console.log(script, code, signal)
    if (code !== 0) process.exitCode = 1
  }
} finally { await server.close() }
