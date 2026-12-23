import { expect, test } from 'vitest'
import { clubs } from './clubs'
import { champion, createCompetition, currentRound, LEAGUE_ROUNDS, nextGame, readCompetition, record, roundName, table, topScorers, type Competition } from './season'

const options = { difficulty: 'medium', period: 180, rules: 'Standard' } as const
const winAll = (c: Competition) => {
  let games = 0
  while (nextGame(c)) { record(c, 3, 1, '', [{ club: c.club, player: 0 }, { club: c.club, player: 0 }]); games++ }
  return games
}

test('a cup takes three wins and names the rounds', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const c = createCompetition('cup', seed % 8, seed, options)
    expect(roundName(c, 0)).toBe('QUARTER-FINAL')
    expect(winAll(c)).toBe(3)
    expect(champion(c)).toBe(c.club)
    expect(c.rounds.map(r => r.length)).toEqual([4, 2, 1])
    expect(roundName(c, 2)).toBe('FINAL')
    expect(topScorers(c)[0]!.goals).toBeGreaterThanOrEqual(6)
  }
})

test('losing ends a cup run at once and somebody else wins', () => {
  const c = createCompetition('cup', 2, 5, options)
  record(c, 0, 2, '', [])
  expect(nextGame(c)).toBeNull()
  expect(champion(c)).not.toBeNull()
  expect(champion(c)).not.toBe(2)
})

test('in the league everyone meets everyone once, then four clubs play off', () => {
  const c = createCompetition('season', 4, 9, options)
  const pairs = new Set(c.rounds.flat().map(g => [g.home, g.away].sort().join()))
  expect(c.rounds).toHaveLength(LEAGUE_ROUNDS)
  expect(pairs.size).toBe(28)
  for (const round of c.rounds) expect(new Set(round.flatMap(g => [g.home, g.away])).size).toBe(8)
  for (let i = 0; i < LEAGUE_ROUNDS; i++) record(c, 4, 1, '', [])
  const rows = table(c)
  expect(rows.every(r => r.played === LEAGUE_ROUNDS && r.won + r.late + r.lost === LEAGUE_ROUNDS)).toBe(true)
  expect(rows[0]).toMatchObject({ club: 4, points: 14 })
  expect(rows.reduce((n, r) => n + r.scored - r.conceded, 0)).toBe(0)
  expect(roundName(c, currentRound(c))).toBe('SEMI-FINAL')
  // first meets fourth
  expect(nextGame(c)).toMatchObject({ home: 4, away: rows[3]!.club })
  expect(winAll(c)).toBe(2)
  expect(champion(c)).toBe(4)
})

test('a club at the bottom of the league misses the play-offs', () => {
  const c = createCompetition('season', 1, 3, options)
  for (let i = 0; i < LEAGUE_ROUNDS; i++) record(c, 0, 5, '', [])
  expect(nextGame(c)).toBeNull()
  expect(champion(c)).not.toBeNull()
  expect(table(c).at(-1)!.club).toBe(1)
})

test('points: two for a win, one for losing in overtime or a shootout', () => {
  const c = createCompetition('season', 0, 1, options)
  record(c, 1, 2, 'SO', [])
  const row = table(c).find(r => r.club === 0)!
  expect([row.late, row.points]).toEqual([1, 1])
})

test('drawn games look like hockey and stronger styles do not run away', () => {
  const wins = clubs.map(() => 0)
  let goals = 0, games = 0
  for (let seed = 0; seed < 400; seed++) {
    const c = createCompetition('cup', 0, seed, options)
    record(c, 0, 1, '', [])
    wins[champion(c)!]!++
    for (const g of c.rounds.flat()) { goals += g.score![0] + g.score![1]; games++; expect(g.score![0]).not.toBe(g.score![1]) }
  }
  expect(goals / games).toBeGreaterThan(5)
  expect(goals / games).toBeLessThan(11)
  for (const n of wins.slice(1)) expect(n).toBeGreaterThan(20)
})

test('a saved competition continues exactly, damaged data is refused', () => {
  const c = createCompetition('season', 6, 77, options)
  record(c, 2, 1, 'OT', [{ club: 6, player: 3 }])
  const copy = readCompetition(JSON.stringify(c))!
  expect(copy).toEqual(c)
  record(c, 2, 0, '', [])
  record(copy, 2, 0, '', [])
  expect(copy).toEqual(c)
  for (const raw of [null, '', '{', '[]', '7', '{"version":2}', JSON.stringify({ ...c, club: 9 }), JSON.stringify({ ...c, rounds: [] }),
    JSON.stringify({ ...c, rounds: [[{ home: 1, away: 1 }]] }), JSON.stringify({ ...c, scorers: { '9:1': 2 } }), JSON.stringify({ ...c, rounds: 5 }),
    JSON.stringify({ ...c, rounds: [[{ home: 1, away: 6, score: [2, 2] }]] })]) expect(readCompetition(raw)).toBeNull()
})
