import { parentPort, workerData } from 'node:worker_threads'
import { DIFFICULTIES } from '../../src/ai/skaterBrain'
import { clubs } from '../../src/game/clubs'
import { GameSession } from '../../src/game/session'

// Every club meets every other one at home and away.
const { rounds, part, parts, period } = workerData as { rounds: number, part: number, parts: number, period: number }
const table = clubs.map(() => ({ points: 0, games: 0, scored: 0, conceded: 0, hits: 0, passes: 0, completed: 0 }))
let game = 0
for (let round = 0; round < rounds; round++) for (let a = 0; a < clubs.length; a++) for (let b = 0; b < clubs.length; b++) {
  if (a === b || game++ % parts !== part) continue
  const session = new GameSession(1000 + game, DIFFICULTIES.medium!, period)
  session.setStyles(clubs[a]!.style, clubs[b]!.style)
  const { match } = session
  for (let i = 0; i < period * 10 * 120 && match.phase !== 'game_over'; i++) session.step(1 / 120)
  ;[a, b].forEach((club, t) => {
    const row = table[club]!
    row.games++
    row.points += match.score[t]! > match.score[1 - t]! ? 2 : 0
    row.scored += match.score[t]!
    row.conceded += match.score[1 - t]!
    row.hits += match.ledger.totals.Hits[t]!
  })
}
parentPort!.postMessage(table)
