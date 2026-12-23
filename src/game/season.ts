import { RandomStream } from '../core/random'
import { clubs, rating } from './clubs'

// A knock-out cup, or a short league followed by play-offs. Only the player's
// own games are played on the ice, all others are drawn from club strengths.
export type Kind = 'cup' | 'season'
export type Ending = '' | 'OT' | 'SO'
export interface Game { home: number, away: number, score?: [number, number], ending?: Ending }
export interface Goal { club: number, player: number }
export interface Competition {
  version: 1
  kind: Kind
  club: number
  difficulty: 'easy' | 'medium' | 'hard'
  period: number
  rules: 'Standard' | 'Arcade'
  seed: number
  rounds: Game[][]
  // goals by `club:player`
  scorers: Record<string, number>
}
export interface Row { club: number, played: number, won: number, late: number, lost: number, scored: number, conceded: number, points: number }

export const LEAGUE_ROUNDS = clubs.length - 1
const LAST: Record<Kind, number> = { cup: 3, season: LEAGUE_ROUNDS + 2 }
export const leagueRound = (c: Competition, round: number) => c.kind === 'season' && round < LEAGUE_ROUNDS

export function roundName(c: Competition, round: number): string {
  if (leagueRound(c, round)) return `ROUND ${round + 1} OF ${LEAGUE_ROUNDS}`
  return ['QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'][3 - (LAST[c.kind] - round)]!
}

function shuffled<T>(list: T[], random: RandomStream): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random.next() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

export function createCompetition(kind: Kind, club: number, seed: number, options: Pick<Competition, 'difficulty' | 'period' | 'rules'>): Competition {
  const order = shuffled(clubs.map((_, i) => i), new RandomStream(seed))
  const n = order.length
  const rounds: Game[][] = kind === 'cup' ? [Array.from({ length: n / 2 }, (_, i) => ({ home: order[i * 2]!, away: order[i * 2 + 1]! }))] : []
  if (kind === 'season') {
    // circle method: everyone meets everyone once
    for (let r = 0; r < LEAGUE_ROUNDS; r++) {
      const ring = [order[0]!, ...order.slice(1).map((_, i) => order[1 + (i + r) % (n - 1)]!)]
      rounds.push(Array.from({ length: n / 2 }, (_, i) => {
        const pair = [ring[i]!, ring[n - 1 - i]!] as const
        return (r + i) % 2 ? { home: pair[1], away: pair[0] } : { home: pair[0], away: pair[1] }
      }))
    }
  }
  return { version: 1, kind, club, seed, rounds, scorers: {}, ...options }
}

const winnerOf = (g: Game) => g.score![0] > g.score![1] ? g.home : g.away
const has = (g: Game, club: number) => g.home === club || g.away === club

// index of the first round with an open game
export function currentRound(c: Competition): number {
  const open = c.rounds.findIndex(round => round.some(g => !g.score))
  return open < 0 ? c.rounds.length : open
}

export function nextGame(c: Competition): Game | null {
  return c.rounds[currentRound(c)]?.find(g => !g.score && has(g, c.club)) ?? null
}

export function champion(c: Competition): number | null {
  const last = c.rounds[LAST[c.kind] - 1]?.[0]
  return last?.score ? winnerOf(last) : null
}

export function table(c: Competition): Row[] {
  const rows = clubs.map((_, club): Row => ({ club, played: 0, won: 0, late: 0, lost: 0, scored: 0, conceded: 0, points: 0 }))
  c.rounds.forEach((round, r) => {
    if (!leagueRound(c, r)) return
    for (const { home, away, score, ending } of round) if (score) [home, away].forEach((club, side) => {
      const row = rows[club]!
      const won = score[side]! > score[1 - side]!
      row.played++
      row.scored += score[side]!
      row.conceded += score[1 - side]!
      // two points for a win, one for losing after regular time
      if (won) row.won++
      else if (ending) row.late++
      else row.lost++
      row.points += won ? 2 : ending ? 1 : 0
    })
  })
  return rows.sort((a, b) => b.points - a.points || (b.scored - b.conceded) - (a.scored - a.conceded) || b.scored - a.scored || a.club - b.club)
}

export function topScorers(c: Competition, count = 5): (Goal & { goals: number })[] {
  return Object.entries(c.scorers).map(([key, goals]) => {
    const [club, player] = key.split(':').map(Number) as [number, number]
    return { club, player, goals }
  }).sort((a, b) => b.goals - a.goals || a.club - b.club || a.player - b.player).slice(0, count)
}

const credit = (c: Competition, { club, player }: Goal) => {
  const key = `${club}:${player}`
  c.scorers[key] = (c.scorers[key] ?? 0) + 1
}

function poisson(mean: number, random: RandomStream): number {
  const limit = Math.exp(-mean)
  let n = 0
  for (let p = random.next(); p > limit; p *= random.next()) n++
  return n
}

// forwards score more than defenders
const SHARE = [0.3, 0.52, 0.74, 0.87, 1]

function simulate(c: Competition, game: Game, random: RandomStream) {
  const strength = [rating(clubs[game.home]!.style), rating(clubs[game.away]!.style)] as const
  // computer matches bring about half a goal per club and minute
  const base = Math.max(1.5, Math.min(5, c.period / 40))
  const score: [number, number] = [0, 1].map(t =>
    poisson(base * strength[t as 0 | 1].attack / strength[1 - t as 0 | 1].defence, random)) as [number, number]
  game.ending = ''
  if (score[0] === score[1]) {
    game.ending = random.next() < 0.6 ? 'OT' : 'SO'
    score[random.next() < 0.5 ? 0 : 1]++
  }
  game.score = score
  score.forEach((goals, t) => {
    // a shootout winner is nobody's goal
    const real = goals - (game.ending === 'SO' && goals > score[1 - t]! ? 1 : 0)
    for (let i = 0; i < real; i++) {
      const roll = random.next()
      credit(c, { club: t ? game.away : game.home, player: SHARE.findIndex(s => roll < s) })
    }
  })
}

// Draw the open games of the current round; the next play-off round follows.
function finishRound(c: Competition) {
  const round = currentRound(c)
  const random = new RandomStream(c.seed + 7919 * (round + 1))
  for (const game of c.rounds[round] ?? []) if (!game.score) simulate(c, game, random)
  const next = round + 1
  if (next >= LAST[c.kind] || c.rounds[next]) return
  const through = leagueRound(c, round) ? (([a, b, d, e]) => [a!, e!, b!, d!])(table(c).slice(0, 4).map(r => r.club))
    : c.rounds[round]!.map(winnerOf)
  c.rounds.push(Array.from({ length: through.length / 2 }, (_, i) => ({ home: through[i * 2]!, away: through[i * 2 + 1]! })))
}

// Enter the player's own result, [own club, opponent], and finish the round.
// Once the club is out, the rest of the competition is drawn at once.
export function record(c: Competition, own: number, other: number, ending: Ending, goals: Goal[]) {
  const game = nextGame(c)
  if (!game || own === other) return
  game.score = game.home === c.club ? [own, other] : [other, own]
  game.ending = ending
  for (const goal of goals) credit(c, goal)
  finishRound(c)
  while (champion(c) === null && !nextGame(c)) finishRound(c)
}

const isInt = (v: unknown, low: number, high: number): v is number => Number.isInteger(v) && (v as number) >= low && (v as number) <= high

// Saved data comes from the browser and may be old or damaged.
export function readCompetition(raw: string | null): Competition | null {
  try {
    const c = JSON.parse(raw ?? 'null') as Competition | null
    if (!c || c.version !== 1 || !(c.kind in LAST) || !isInt(c.club, 0, clubs.length - 1) || !['easy', 'medium', 'hard'].includes(c.difficulty) ||
      !['Standard', 'Arcade'].includes(c.rules) || !isInt(c.period, 1, 3600) || !Number.isFinite(c.seed) || !Array.isArray(c.rounds) || !c.rounds.length || c.rounds.length > LAST[c.kind]) return null
    const club = (v: unknown) => isInt(v, 0, clubs.length - 1)
    for (const round of c.rounds) {
      if (!round.length) return null
      for (const g of round) {
        if (!club(g.home) || !club(g.away) || g.home === g.away) return null
        if (g.score && !(g.score.length === 2 && g.score.every(n => isInt(n, 0, 99)) && g.score[0] !== g.score[1])) return null
      }
    }
    for (const [key, goals] of Object.entries(c.scorers)) if (!/^[0-7]:[0-6]$/.test(key) || !isInt(goals, 1, 999)) return null
    return champion(c) === null && !nextGame(c) ? null : c
  } catch { return null }
}
