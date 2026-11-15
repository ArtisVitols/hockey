import { describe, it, expect } from 'vitest'
import { World } from './world'
import { Puck } from './puck'
import { Rules } from '../game/rules'
import { endZoneDot } from '../game/faceoff'
import { SKATER_RADIUS } from './skaterBody'
import { GOAL, PUCK } from '../config'

const DT = 1 / 120

function run(puck: Puck, seconds: number): void {
  for (let t = 0; t < seconds; t += DT) puck.step(DT)
}

describe('goal netting', () => {
  it('stops a puck sliding into the side netting from outside', () => {
    const puck = new Puck()
    const midX = GOAL.lineX + GOAL.depth / 2
    puck.pos.set(midX, PUCK.height / 2, GOAL.width / 2 + 1)
    puck.vel.set(0, 0, -15)
    run(puck, 0.5)
    // bounced back out: never enters the frame
    expect(puck.pos.z).toBeGreaterThan(GOAL.width / 2)
  })

  it('stops a puck coming from behind the net', () => {
    const puck = new Puck()
    puck.pos.set(GOAL.lineX + GOAL.depth + 0.5, PUCK.height / 2, 0)
    puck.vel.set(-15, 0, 0)
    run(puck, 0.5)
    expect(puck.pos.x).toBeGreaterThan(GOAL.lineX + GOAL.depth)
  })

  it('still lets a shot through the mouth and keeps it in the net', () => {
    const world = new World()
    let goals = 0
    world.onGoal = () => goals++
    world.placePuck(GOAL.lineX - 3, 0)
    world.puck.vel.set(20, 0, 0.3)
    for (let t = 0; t < 2; t += DT) world.step(DT)
    expect(goals).toBe(1)
    expect(Math.abs(world.puck.pos.x)).toBeGreaterThan(GOAL.lineX)
    expect(Math.abs(world.puck.pos.x)).toBeLessThan(GOAL.lineX + GOAL.depth)
  })

  it('holds a rising slap shot inside the cage', () => {
    const world = new World()
    world.placePuck(GOAL.lineX - 2, 0)
    world.puck.vel.set(40, 5, 0)
    for (let t = 0; t < 2; t += DT) world.step(DT)
    expect(world.puck.pos.x).toBeGreaterThan(GOAL.lineX)
    expect(world.puck.pos.x).toBeLessThan(GOAL.lineX + GOAL.depth)
    expect(world.puck.pos.y).toBeLessThan(GOAL.height)
  })

  it('lands a lob on the top netting and whistles it dead', () => {
    const world = new World()
    const rules = new Rules(world, [[], []], (t) => (t === 0 ? 1 : -1))
    world.placePuck(GOAL.lineX + GOAL.depth / 2, 0)
    world.puck.pos.y = GOAL.height + 0.5
    world.lastTouchTeam = 0
    rules.reset()
    let stop = null
    for (let t = 0; t < 2 && !stop; t += DT) {
      world.step(DT)
      stop = rules.check(DT)
    }
    expect(world.puck.pos.y).toBeGreaterThanOrEqual(GOAL.height - 0.01)
    expect(stop?.reason).toBe('net')
    expect(stop?.dot).toEqual(endZoneDot(1, 1))
  })
})

describe('skater vs goal frame', () => {
  it('cannot skate through the net', () => {
    const world = new World()
    const s = world.addSkater(GOAL.lineX + GOAL.depth / 2, GOAL.width / 2 + 2)
    world.intents.set(s, { moveX: 0, moveZ: -1, sprint: false } as never)
    for (let t = 0; t < 2; t += DT) world.step(DT)
    expect(s.pos.z).toBeGreaterThanOrEqual(GOAL.width / 2 + SKATER_RADIUS - 1e-3)
  })

  it('does not push goalies (blockers) standing on the line', () => {
    const world = new World()
    const g = world.addSkater(GOAL.lineX - 0.15, 0)
    world.blockers.add(g)
    world.step(DT)
    expect(g.pos.x).toBeCloseTo(GOAL.lineX - 0.15, 5)
  })
})
