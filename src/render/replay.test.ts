import { PerspectiveCamera } from 'three'
import { expect, test } from 'vitest'
import { DIFFICULTIES } from '../ai/skaterBrain'
import { GameSession } from '../game/session'
import { ReplayDirector, ReplayRecorder } from './replay'

const STEP = 1 / 120

function recorded(seconds: number) {
  const g = new GameSession(3, DIFFICULTIES.medium!)
  const bodies = [...g.world.skaters, ...g.extras]
  const recorder = new ReplayRecorder(bodies)
  const history: { x: number, z: number, puck: number }[] = []
  while (g.match.phase !== 'play') g.step(STEP)
  for (let i = 0; i < seconds * 120; i++) {
    g.step(STEP)
    recorder.record(STEP, g.world)
    if (i % 2 === 0) history.push({ x: bodies[2]!.pos.x, z: bodies[2]!.pos.z, puck: g.world.puck.pos.x })
  }
  return { g, bodies, recorder, history }
}

test.each([6, 15])('playback repeats the recorded play after %i s, also when the buffer wrapped', seconds => {
  const { recorder, history } = recorded(seconds)
  recorder.mark()
  expect(recorder.cue()).toBe(true)
  const goal = history.length
  for (let i = 0; i < 200; i++) {
    const frame = Math.round(goal + recorder.time * 60)
    expect(recorder.stand[2]!.pos.x).toBeCloseTo(history[frame]!.x, 3)
    expect(recorder.stand[2]!.pos.z).toBeCloseTo(history[frame]!.z, 3)
    expect(recorder.puck.x).toBeCloseTo(history[frame]!.puck, 3)
    recorder.step(1 / 60, () => {})
  }
})

test('animation triggers return once and in place', () => {
  const { g, bodies, recorder } = recorded(3)
  const play = () => {}
  recorder.act(bodies[4]!, play)
  for (let i = 0; i < 60; i++) { g.step(STEP); recorder.record(STEP, g.world) }
  recorder.mark()
  recorder.cue()
  const heard: number[] = []
  while (!recorder.done) recorder.step(0.007, body => heard.push(body))
  expect(heard).toEqual([4])
})

test('a goal seconds after the faceoff has no replay', () => {
  const { recorder } = recorded(0.5)
  recorder.mark()
  expect(recorder.cue()).toBe(false)
})

test('the director shows two looks, ends, restores the camera and leaves the match alone', () => {
  const { g, recorder } = recorded(7)
  recorder.mark()
  const before = JSON.stringify([g.world.puck.pos, g.world.skaters.map(b => b.pos), g.world.random.state, g.match.clock])
  const camera = new PerspectiveCamera(46, 16 / 9)
  let resets = 0
  const director = new ReplayDirector(recorder, () => { resets++ })
  expect(director.start(1, camera)).toBe(true)
  let seconds = 0
  while (director.update(1 / 60, camera, () => {})) {
    expect(Number.isFinite(camera.position.x + camera.position.y + camera.position.z)).toBe(true)
    expect(seconds += 1 / 60).toBeLessThan(18)
  }
  expect(seconds).toBeGreaterThan(5)
  director.stop(camera)
  expect(camera.fov).toBe(46)
  expect(resets).toBe(3)
  expect(JSON.stringify([g.world.puck.pos, g.world.skaters.map(b => b.pos), g.world.random.state, g.match.clock])).toBe(before)
})

test('a kept goal plays back the same after the match has moved on', () => {
  const { g, bodies, recorder } = recorded(12)
  recorder.act(bodies[1]!, () => {})
  recorder.mark()
  for (let i = 0; i < 100; i++) { g.step(STEP); recorder.record(STEP, g.world) }
  const watch = (r: ReplayRecorder) => {
    expect(r.cue()).toBe(true)
    const seen: number[] = []
    while (!r.done) {
      seen.push(r.time, r.owner, r.puck.x, r.stand[3]!.pos.x, r.stand[3]!.heading)
      r.step(0.05, body => seen.push(body))
    }
    return seen
  }
  const clip = recorder.keep()!
  const before = watch(recorder)
  recorder.clear()
  for (let i = 0; i < 2000; i++) { g.step(STEP); recorder.record(STEP, g.world) }
  const after = watch(clip)
  expect(after).toHaveLength(before.length)
  after.forEach((v, i) => expect(v).toBeCloseTo(before[i]!, 4))
})
