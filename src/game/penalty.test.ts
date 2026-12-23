import { expect, test } from 'vitest'
import { DIFFICULTIES } from '../ai/skaterBrain'
import { GOAL, RINK } from '../config'
import { GameSession } from './session'

const STEP = 1 / 120

function playing(seed = 5) {
  const g = new GameSession(seed, DIFFICULTIES.medium!)
  const events: string[] = []
  g.match.onEvent = e => events.push(e.type)
  while (g.match.phase !== 'play') g.step(STEP)
  return { g, events, w: g.world, m: g.match }
}

// call a foul on `team` and run until its player sits in the box
function shorten(team: 0 | 1, seed = 5) {
  const game = playing(seed)
  const { g, w, m } = game
  const offender = g.teams[team][3]!
  w.possession.owner = g.teams[1 - team]![0]!
  m.foul('TRIPPING', offender)
  expect(m.phase).toBe('play') // advantage first
  expect(m.delayed?.body).toBe(offender)
  w.possession.owner = g.teams[team][0]!
  m.step(STEP)
  expect(m.phase).toBe('stoppage')
  while (m.phase !== 'play') g.step(STEP)
  return { ...game, offender }
}

test('a delayed penalty is whistled on possession and leaves the team a man short', () => {
  const { g, w, m, events, offender } = shorten(1)
  expect(events).toEqual(expect.arrayContaining(['delayed_penalty', 'penalty']))
  expect(g.teams[1]).toHaveLength(4)
  expect(m.roles[1]).toEqual(['C', 'LW', 'D1', 'D2'])
  expect(w.skaters).toHaveLength(11)
  expect(w.skaters).not.toContain(offender)
  expect(offender.pos.z).toBeGreaterThan(RINK.halfWidth)
  expect(m.advantage()).toBe(0)
  expect(m.ledger.totals.Penalties).toEqual([0, 1])
  // faceoff in the offending team's end
  expect(w.puck.pos.x * m.defendsOf(1)).toBeGreaterThan(RINK.blueLineFromCenter)
})

test('the player returns through the gate when his time is up', () => {
  const { g, w, m, events, offender } = shorten(0)
  m.penalties[0]!.remaining = STEP / 2
  g.step(STEP)
  expect(events.at(-1)).toBe('penalty_over')
  expect(g.teams[0]).toHaveLength(5)
  expect(w.skaters).toHaveLength(12)
  expect(new Set(w.skaters).size).toBe(12)
  expect(Math.abs(offender.pos.z)).toBeLessThan(RINK.halfWidth)
  expect(m.advantage()).toBeNull()
})

test('a power play goal ends the penalty, a short-handed goal does not', () => {
  for (const scoring of [0, 1] as const) {
    const { g, w, m } = shorten(1)
    w.onGoal!({ side: m.attackDirOf(scoring) })
    expect(m.phase).toBe('goal')
    while (m.phase !== 'play') g.step(STEP)
    expect(g.teams[1]).toHaveLength(scoring === 0 ? 5 : 4)
    expect(m.ledger.totals['Power play goals']).toEqual([scoring === 0 ? 1 : 0, 0])
  }
})

test('a goal during the signal cancels the penalty', () => {
  const { g, w, m } = playing()
  w.possession.owner = g.teams[0][0]!
  m.foul('TRIPPING', g.teams[1][1]!)
  w.onGoal!({ side: m.attackDirOf(0) })
  expect(m.delayed).toBeNull()
  expect(m.penalties).toHaveLength(0)
})

test('no team drops below three skaters, and two men short still plays on', () => {
  const { g, w, m } = shorten(1)
  for (let n = 0; n < 2; n++) {
    w.possession.owner = g.teams[1][0]!
    m.foul('INTERFERENCE', g.teams[1][1]!)
    m.step(STEP)
    while (m.phase !== 'play') g.step(STEP)
    expect(g.teams[1]).toHaveLength(3)
  }
  expect(m.roles[1]).toEqual(['C', 'D1', 'D2'])
  for (let i = 0; i < 600; i++) g.step(STEP)
  for (const b of w.skaters) expect(Number.isFinite(b.pos.x + b.pos.z)).toBe(true)
})

test('pulling the goalie while short-handed keeps bodies and jobs consistent', () => {
  const { g, w, m } = shorten(0)
  g.pull(0, true)
  expect(m.roles[0]).toEqual(['C', 'LW', 'D1', 'D2', 'X'])
  expect(g.teams[0]).toHaveLength(5)
  expect(w.skaters).toHaveLength(11)
  m.penalties[0]!.remaining = 0
  g.step(STEP)
  expect(g.teams[0]).toHaveLength(6)
  g.pull(0, false)
  expect(g.teams[0]).toHaveLength(5)
  expect(w.skaters).toHaveLength(12)
})

test('overtime, shootouts, Arcade rules and drills call no penalties', () => {
  const { g, m } = playing()
  const body = g.teams[0][1]!
  m.arcade = true
  m.foul('TRIPPING', body)
  m.arcade = false
  m.period = 4
  m.foul('TRIPPING', body)
  m.period = 1
  g.drill = 'slot' as never
  g.world.onFoul!('TRIPPING', body)
  expect(m.delayed).toBeNull()
})

test('restart empties the penalty box', () => {
  const { g, m, w } = shorten(1)
  g.restart()
  expect(m.penalties).toHaveLength(0)
  expect(g.teams[1]).toHaveLength(5)
  expect(w.skaters).toHaveLength(12)
})

test('a hit away from the puck is interference, a hit on the carrier is not', () => {
  for (const carrier of [true, false]) {
    const { g, w } = playing()
    const [a] = g.teams[0]
    const [b, other] = g.teams[1]
    const fouls: string[] = []
    w.onFoul = f => fouls.push(f)
    a!.pos.set(0, 0, 0)
    a!.vel.set(8, 0, 0)
    a!.heading = 0
    b!.pos.set(1, 0, 0)
    b!.vel.set(0, 0, 0)
    b!.heading = Math.PI
    w.puck.pos.set(carrier ? 0.6 : 9, 0.02, 3)
    w.possession.owner = carrier ? b! : other!
    w.bodyCheck(a!)
    expect(fouls).toEqual(carrier ? [] : ['INTERFERENCE'])
  }
})

test('goals are credited to the scorer and the passer before him', () => {
  const { g, w, m } = playing()
  const [center, wing] = g.teams[0]
  w.touches.splice(0, 4, g.teams[1][0]!, wing!, center!)
  let credit: unknown[] = []
  m.onEvent = e => { if (e.type === 'goal') credit = [e.scorer, e.assist, e.scoringTeam] }
  w.onGoal!({ side: m.attackDirOf(0) })
  expect(credit).toEqual([center, wing, 0])
  // the line gathers around the scorer
  center!.pos.set(m.attackDirOf(0) * 21, 0, 2)
  wing!.pos.set(m.attackDirOf(0) * 12, 0, -5)
  for (let i = 0; i < 300; i++) g.step(STEP)
  expect(center!.pos.distanceTo(wing!.pos)).toBeLessThan(4)
  expect(Math.abs(center!.pos.x)).toBeLessThan(GOAL.lineX)
})

test('goalie skill rises with difficulty and follows a change of level', () => {
  const g = new GameSession(1, DIFFICULTIES.easy!)
  const { easy, medium, hard } = DIFFICULTIES
  expect(g.keepers.map(k => k.skill)).toEqual([easy!.keeper, easy!.keeper])
  g.setDifficulty(hard!)
  expect(g.keepers[1].skill).toEqual(hard!.keeper)
  expect(easy!.keeper.latency).toBeGreaterThan(medium!.keeper.latency)
  expect(medium!.keeper.latency).toBeGreaterThan(hard!.keeper.latency)
})
