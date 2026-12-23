import { expect, test } from 'vitest'
import { DIFFICULTIES } from '../ai/skaterBrain'
import type { PersonStats } from './ledger'
import { GameSession } from './session'
import { goalAppeal, threeStars } from './stars'

const row = (team: 0 | 1, part: Partial<PersonStats>): PersonStats => ({ team, goals: 0, assists: 0, shots: 0, hits: 0, saves: 0, conceded: 0, ...part })

test('goals beat assists, a shutout goalie can be a star, idle players cannot', () => {
  const stars = threeStars(new Map([['helper', row(0, { assists: 2 })], ['scorer', row(0, { goals: 2, shots: 3 })],
    ['wall', row(0, { saves: 12 })], ['sieve', row(1, { saves: 3, conceded: 4 })], ['idle', row(0, {})]]), 0)
  expect(stars.map(s => s.who)).toEqual(['wall', 'scorer', 'helper'])
  expect(stars.map(s => s.line)).toEqual(['12 saves · shutout', '2 goals', '2 assists'])
  expect(threeStars(new Map(), 0)).toEqual([])
})

test('a late winning one-timer is the goal to show again', () => {
  const plain = { oneTimer: false, distance: 4, passes: 0, winner: false, late: false }
  expect(goalAppeal({ ...plain, oneTimer: true, winner: true, late: true })).toBeGreaterThan(goalAppeal({ ...plain, distance: 20, passes: 2 }))
})

test('personal numbers of a whole match add up to the team totals', () => {
  const g = new GameSession(11, DIFFICULTIES.medium!, 60)
  const goals: number[] = [0, 0]
  g.match.onEvent = e => { if (e.type === 'goal' && e.scorer && !g.match.shootout) goals[e.scoringTeam!]!++ }
  for (let i = 0; i < 120 * 900 && g.match.phase !== 'game_over'; i++) g.step(1 / 120)
  expect(g.match.phase).toBe('game_over')
  const { people, totals } = g.match.ledger
  const sum = (key: keyof PersonStats, team: 0 | 1) => [...people.values()].reduce((n, p) => n + (p.team === team ? p[key] : 0), 0)
  for (const t of [0, 1] as const) {
    expect(sum('goals', t)).toBe(goals[t])
    expect(sum('shots', t)).toBe(totals.Shots[t])
    expect(sum('saves', t)).toBe(totals.Saves[t])
    expect(sum('hits', t)).toBe(totals.Hits[t])
    expect(sum('conceded', t)).toBe(totals.Goals[1 - t])
  }
})
