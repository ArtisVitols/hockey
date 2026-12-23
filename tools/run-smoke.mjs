import { createServer } from 'vite'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const server = await createServer({ server: { host: 'localhost', strictPort: true, hmr: false } })
try {
  await server.listen()
  // graphics and speedtest draw the heaviest frames: keep them apart when run side by side
  const suite = ['graphics','broadcast','controller','event-audio','poses','audio', 'navigation', 'menu-paths', 'modes', 'webgpu-quality', 'speedtest', 'webgpu-show', 'exhibition', 'training', 'drive', 'classic-drive', 'pausecam', 'passrate', 'show', 'season', 'online', 'soak']
  const selected=process.argv.slice(2)
  for(const name of selected) if(!suite.includes(name)) throw Error('Unknown smoke script '+name)
  // JOBS=n runs scripts side by side. Each one drives its own browser with a
  // manual simulation clock, so results do not depend on machine load.
  const queue = selected.length ? [...selected] : [...suite]
  const worker = async () => {
    for (let script; (script = queue.shift());) {
      const start = Date.now()
      const child = spawn(process.execPath, [`tools/${script}.mjs`, ...(script === 'soak' ? ['5'] : [])], {
        stdio: ['ignore', 'pipe', 'pipe'], timeout: 330000,
      })
      let output = ''
      child.stdout.on('data', data => { output += data })
      child.stderr.on('data', data => { output += data })
      const [code, signal] = await once(child, 'close')
      console.log(output.trimEnd() + `\n${script} ${code} ${signal} ${Math.round((Date.now() - start) / 1000)}s`)
      if (code !== 0) process.exitCode = 1
    }
  }
  await Promise.all(Array.from({ length: Number(process.env.JOBS ?? 1) }, worker))
} finally { await server.close() }
