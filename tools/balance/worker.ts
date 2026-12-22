import { parentPort, workerData } from 'node:worker_threads'
import { DIFFICULTIES } from '../../src/ai/skaterBrain'
import { GOAL } from '../../src/config'
import { GameSession } from '../../src/game/session'

// One worker plays its share of seeded AI matches and reports every goal.
const { tier, seeds, period } = workerData as { tier: string, seeds: number[], period: number }
const total: Record<string, number> = { matches: 0, goals: 0, unfinished: 0 }
const add = (key: string, n = 1) => { total[key] = (total[key] ?? 0) + n }
for (const seed of seeds) {
  const session = new GameSession(seed, DIFFICULTIES[tier]!, period)
  const { world, match } = session
  let shot = { kind: 'none', distance: 0, screened: false, time: 0 }
  const release = world.onRelease
  world.onRelease = (body, kind) => {
    release?.(body, kind)
    const x = match.attackDirOf(world.teamOf.get(body)!) * GOAL.lineX
    shot = { kind, distance: Math.hypot(x - world.puck.pos.x, world.puck.pos.z), screened: false, time: session.elapsed }
    if (kind !== 'pass') add('shot ' + kind)
  }
  match.onEvent = e => {
    if (e.type !== 'goal') { add('event ' + e.type); return }
    if (match.shootout) return
    const p = world.puck.pos
    add('goal by ' + shot.kind)
    add(`goal from ${shot.distance < 4 ? '0-4' : shot.distance < 7 ? '4-7' : shot.distance < 11 ? '7-11' : '11+'} m`)
    add('goal height ' + (p.y < 0.3 ? 'low' : p.y < 0.6 ? 'mid' : 'high'))
    add('goal side ' + (Math.abs(p.z) < 0.3 ? 'centre' : 'corner'))
    if (session.elapsed - shot.time > 0.7) add('goal after rebound')
  }
  for (let i = 0; i < period * 10 * 120 && match.phase !== 'game_over'; i++) session.step(1 / 120)
  if (match.phase !== 'game_over') add('unfinished')
  add('matches')
  add('goals', match.score[0] + match.score[1])
  for (const key of ['Shots', 'Saves', 'Hits', 'Blocks', 'Misses'] as const) add(key, match.ledger.totals[key][0] + match.ledger.totals[key][1])
  for (const [key, row] of Object.entries(match.ledger.totals)) if (/Penal|Power/.test(key)) add(key, row[0]! + row[1]!)
}
parentPort!.postMessage({ tier, total })
