import { Scene } from 'three'
import { IceEffects } from '../render/iceEffects'
import { impactNoise } from '../audio/noise'
import { expect, test } from 'vitest'
import { Engine } from '../core/engine'
import { DIFFICULTIES } from '../ai/skaterBrain'
import { GameSession } from './session'

const commands = Array.from({ length: 7200 }, (_, tick) => ({
  moveX: Math.cos(tick / 180), moveZ: Math.sin(tick / 180),
  sprint: tick % 240 < 60, shoot: tick % 120 === 0,
}))

function replay(fps: number, cosmeticActivity: boolean) {
  const session = new GameSession(103, DIFFICULTIES.medium!)
  const { world, match, teams } = session
  const human = teams[0][0]!
  const intent = world.intents.get(human)!
  const effects = cosmeticActivity ? new IceEffects(new Scene()) : null
  const samples = new Float32Array(4320)
  const engine = new Engine()
  const hashes: number[] = []
  const events: string[] = []
  match.onEvent = e => events.push(e.type)
  world.onAction = (action, team) => {
    events.push(action+team)
    if (cosmeticActivity) impactNoise(samples)
  }
  const step = (dt: number) => {
    const cmd = commands[hashes.length]!
    intent.moveX = cmd.moveX
    intent.moveZ = cmd.moveZ
    intent.sprint = cmd.sprint
    if (cmd.shoot && match.phase === 'play') world.wristShot(human, 26.5, 0.6)
    session.step(dt, human)
    const snapshot = JSON.stringify([
      match.phase, match.clock, match.period, match.score, events, world.random.state,
      match.ledger,world.possession.state,world.passStats,
      session.brains.map(b=>[b.challenger&&world.skaters.indexOf(b.challenger),b.slotGuard&&world.skaters.indexOf(b.slotGuard)]),
      world.puck.pos, world.puck.vel, world.possession.owner && world.skaters.indexOf(world.possession.owner),
      world.passTarget && world.skaters.indexOf(world.passTarget),
      world.skaters.map(b => [b.pos, b.vel, b.heading, b.stunTimer, b.checkCooldown,
        b.pokeCooldown, b.dekeCooldown, world.intents.get(b)]),
    ])
    let hash = 2166136261
    for (let i = 0; i < snapshot.length; i++) hash = Math.imul(hash ^ snapshot.charCodeAt(i), 16777619)
    hashes.push(hash)
    events.length = 0
  }
  for (let frame = 0; frame < 60 * fps; frame++) {
    // Perturb the global source used by audio/particle generation between frames.
    if (cosmeticActivity) for (let i = 0; i < 30; i++) Math.random()
    engine.advance(1 / fps, step)
    effects?.update(1/fps,world.skaters)
  }
  expect(hashes.length).toBe(7200)
  return hashes
}

test('60 second input log reproduces every tick across render rates', () => {
  const baseline = replay(60, false)
  for (const fps of [10, 15, 30, 60, 120]) {
    for (const effects of [true, false]) {
      const first = replay(fps, effects).findIndex((hash, i) => hash !== baseline[i])
      expect(first, `fps=${fps} effects=${effects} first divergent tick`).toBe(-1)
    }
  }
}, 60000)

test('visibility freeze and bounded hitch accounting', () => {
  const engine = new Engine()
  let ticks = 0
  const step = () => ticks++
  engine.advance(0.2, step)
  expect(ticks).toBe(24)
  engine.setHidden(true)
  engine.advance(60, step)
  expect(ticks).toBe(24)
  engine.setHidden(false)
  engine.advance(1/60, step)
  expect(ticks).toBe(26)
  engine.advance(1, step)
  expect(ticks).toBe(56)
  expect(engine.droppedSeconds).toBe(0.75)
})

test('pause during shots and goal, reset dirty session 100 times', () => {
  const s = new GameSession(13, DIFFICULTIES.medium!)
  const { world, match } = s
  const body = s.teams[0][0]!
  const snapshot = () => JSON.stringify([s.elapsed,match.phase,match.score,match.clock,match.ledger,
    world.random.state,world.puck.pos,world.puck.vel,world.skaters.map(b=>[b.pos,b.vel,b.stunTimer])])
  const initial = snapshot()
  for (let cycle=0;cycle<100;cycle++) {
    while (match.phase !== 'play') s.step(1/120)
    world.possession.owner = body
    world.wristShot(body,26.5,0)
    if (cycle % 2) world.onGoal!({side:1})
    s.paused = true
    const before = snapshot()
    for (let i=0;i<600;i++) s.step(1/120)
    expect(snapshot()).toBe(before)
    s.keepers[0].enabled = false
    world.blockers.delete(s.goalies[0])
    body.stunTimer = 1
    s.restart()
    expect(snapshot()).toBe(initial)
    expect(world.blockers.size).toBe(2)
    expect(world.skaters.length).toBe(12)
    expect(world.intents.size).toBe(12)
    expect(world.passTarget).toBeNull()
  }
})
