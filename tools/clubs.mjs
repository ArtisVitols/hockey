// Plays AI matches between all clubs and prints their results, to see that no
// playing style dominates. Usage: node tools/clubs.mjs [rounds=2] [periodSeconds=120]
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { createServer, build } from 'vite'

const rounds = Number(process.argv[2] ?? 2)
const period = Number(process.argv[3] ?? 120)
const parts = 3
const out = await mkdtemp(join(tmpdir(), 'hockey-clubs-'))
try {
  await build({ configFile: false, logLevel: 'error', build: { ssr: 'tools/balance/clubs.ts', outDir: out, minify: false,
    rollupOptions: { output: { entryFileNames: 'worker.mjs' } } }, ssr: { noExternal: true } })
  const tables = await Promise.all(Array.from({ length: parts }, (_, part) => new Promise((resolve, reject) => {
    const worker = new Worker(join(out, 'worker.mjs'), { workerData: { rounds, part, parts, period } })
    worker.once('message', resolve)
    worker.once('error', reject)
  })))
  const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
  const { clubs } = await vite.ssrLoadModule('/src/game/clubs.ts')
  await vite.close()
  const rows = clubs.map((club, i) => {
    const sum = {}
    for (const table of tables) for (const [key, value] of Object.entries(table[i])) sum[key] = (sum[key] ?? 0) + value
    return { club: club.name, style: club.style.label, games: sum.games, won: Math.round(50 * sum.points / sum.games) + '%',
      scored: +(sum.scored / sum.games).toFixed(1), conceded: +(sum.conceded / sum.games).toFixed(1), hits: +(sum.hits / sum.games).toFixed(1) }
  })
  console.table(rows.sort((a, b) => parseInt(b.won) - parseInt(a.won)))
} finally { await rm(out, { recursive: true, force: true }) }
