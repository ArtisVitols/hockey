import { expect, test } from 'vitest'
import { boardsSDF } from '../physics/geometry'
import { SkaterBody } from '../physics/skaterBody'
import { Officials } from './officials'

test('officials follow play, stay on the ice and keep clear of players', () => {
  const crew = new Officials()
  const skaters = Array.from({ length: 10 }, () => new SkaterBody())
  const puck = { x: 0, z: 0 }
  let crowded = 0
  let steps = 0
  let farthest = 0
  for (let t = 0; t < 120; t += 1 / 60) {
    puck.x = 27 * Math.sin(t * 0.35)
    puck.z = 13 * Math.sin(t * 0.8)
    skaters.forEach((s, i) => s.pos.set(puck.x + 4 * Math.cos(i * 2 + t), 0, Math.max(-14, Math.min(14, puck.z + 5 * Math.sin(i * 3 + t)))))
    crew.update(1 / 60, puck, skaters, false)
    for (const body of crew.bodies) {
      steps++
      expect(boardsSDF(body.pos.x, body.pos.z)).toBeLessThan(-0.5)
      expect(Math.hypot(body.vel.x, body.vel.z)).toBeLessThan(8.4)
      if (skaters.some(s => s.pos.distanceTo(body.pos) < 0.7)) crowded++
    }
    farthest = Math.max(farthest, Math.abs(crew.bodies[0]!.pos.x - puck.x))
  }
  // brief brushes happen when play runs over an official, as on real ice
  expect(crowded / steps).toBeLessThan(0.05)
  // this puck peaks at 9.5 m/s, faster than anyone but a sprinting player
  expect(farthest).toBeLessThan(18)
})

test('the nearer linesman takes the faceoff and backs out afterwards', () => {
  const crew = new Officials()
  const dot = { x: 19.8, z: 7 }
  for (let i = 0; i < 600; i++) crew.update(1 / 60, dot, [], true)
  const gaps = crew.bodies.map(b => Math.hypot(b.pos.x - dot.x, b.pos.z - dot.z))
  expect(gaps[2]).toBeLessThan(1.4)
  expect(Math.min(gaps[0]!, gaps[1]!)).toBeGreaterThan(5)
  for (let i = 0; i < 240; i++) crew.update(1 / 60, dot, [], false)
  expect(Math.hypot(crew.bodies[2]!.pos.x - dot.x, crew.bodies[2]!.pos.z - dot.z)).toBeGreaterThan(4)
})

test('a paused game does not move the officials', () => {
  const crew = new Officials()
  const before = crew.bodies.map(b => b.pos.toArray())
  crew.update(0, { x: 20, z: 5 }, [], true)
  expect(crew.bodies.map(b => b.pos.toArray())).toEqual(before)
})
