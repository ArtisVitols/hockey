// Scoring balance of AI matches at each difficulty, on three worker threads.
// Usage: node tools/balance.mjs [matches=12] [periodSeconds=180] [tiers=easy,medium,hard]
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { build } from 'vite'

const matches = Number(process.argv[2] ?? 12)
const period = Number(process.argv[3] ?? 180)
const tiers = (process.argv[4] ?? 'easy,medium,hard').split(',')
const threads = 3
const out = await mkdtemp(join(tmpdir(), 'hockey-balance-'))
try {
  await build({ configFile: false, logLevel: 'error', build: { ssr: 'tools/balance/worker.ts', outDir: out, minify: false,
    rollupOptions: { output: { entryFileNames: 'worker.mjs' } } }, ssr: { noExternal: true } })
  const jobs = tiers.flatMap(tier => Array.from({ length: threads }, (_, n) => ({
    tier, period, seeds: Array.from({ length: matches }, (_, i) => i + 1).filter(seed => seed % threads === n) })))
  const totals = {}
  await Promise.all(Array.from({ length: threads }, async () => {
    for (let job; (job = jobs.shift());) {
      const { tier, total } = await new Promise((resolve, reject) => {
        const worker = new Worker(join(out, 'worker.mjs'), { workerData: job })
        worker.once('message', resolve)
        worker.once('error', reject)
      })
      const sum = totals[tier] ??= {}
      for (const [key, value] of Object.entries(total)) sum[key] = (sum[key] ?? 0) + value
    }
  }))
  for (const tier of tiers) {
    const { matches: n, goals, Saves, Shots, ...rest } = totals[tier]
    console.log(`${tier}: ${(goals / n).toFixed(1)} goals, ${(Shots / n).toFixed(1)} shots per match, save rate ${(100 * Saves / (Saves + goals)).toFixed(0)}% (${n} matches)`)
    console.log('  ' + Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key} ${(value / n).toFixed(1)}`).join(' | '))
  }
} finally {
  await rm(out, { recursive: true, force: true })
}
