import { expect, test } from 'vitest'
import { DIFFICULTIES } from '../ai/skaterBrain'
import { clubs, NEUTRAL, rating, styled } from './clubs'
import { GameSession } from './session'

const distance = (a: number, b: number) => Math.hypot(...[16, 8, 0].map(s => (a >> s & 255) - (b >> s & 255)))

test('eight clubs with full rosters, own initials and jerseys that can be told apart', () => {
  expect(clubs).toHaveLength(8)
  expect(new Set(clubs.map(c => c.name.slice(0, 3))).size).toBe(8)
  expect(new Set(clubs.flatMap(c => c.roster.map(p => p.name))).size).toBe(56)
  for (const club of clubs) {
    expect(club.roster).toHaveLength(7)
    expect(new Set(club.roster.map(p => p.number)).size).toBe(7)
  }
  for (const a of clubs) for (const b of clubs) if (a !== b) expect(distance(a.jersey, b.jersey), `${a.name} ${b.name}`).toBeGreaterThan(45)
})

test('no club is simply better than the others', () => {
  for (const club of clubs) {
    const { attack, defence } = rating(club.style)
    expect(attack * defence, club.name).toBeGreaterThan(0.93)
    expect(attack * defence, club.name).toBeLessThan(1.16)
  }
})

test('a balanced club plays exactly like the chosen difficulty', () => {
  const { hitting, ...rest } = styled(DIFFICULTIES.medium!, NEUTRAL)
  expect(rest).toEqual(DIFFICULTIES.medium)
  expect(hitting).toBe(1)
})

test('styles reach skaters, coaches and goalies and survive a difficulty change', () => {
  const g = new GameSession(3, DIFFICULTIES.medium!)
  const fast = clubs.find(c => c.name === 'SUMMIT')!.style
  const wall = clubs.find(c => c.name === 'WILDWOOD')!.style
  g.setStyles(fast, wall)
  expect(g.teams[0][0]!.pace).toBe(fast.pace)
  expect(g.extras[1].pace).toBe(wall.pace)
  expect(g.keepers[1].skill.latency).toBeLessThan(DIFFICULTIES.medium!.keeper.latency)
  g.setDifficulty(DIFFICULTIES.hard!)
  expect(g.keepers[1].skill.latency).toBeCloseTo(DIFFICULTIES.hard!.keeper.latency / wall.keeper)
  expect(g.brains[0].diff.aimError).toBeCloseTo(DIFFICULTIES.hard!.aimError / fast.shooting)
})
