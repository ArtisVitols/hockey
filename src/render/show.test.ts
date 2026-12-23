import { PerspectiveCamera } from 'three'
import { expect, test } from 'vitest'
import { RINK } from '../config'
import { boardsSDF } from '../physics/geometry'
import { INTRO_SECONDS, introPose, ShowDirector, TEAM_SECONDS, TROPHY_SECONDS, trophyPose, type Actor } from './show'

const actors: Actor[] = [0, 1].flatMap(team => Array.from({ length: 7 }, (_, slot) => ({ team: team as 0 | 1, slot })))

test('players skate in smoothly, stay inside the boards and never overlap', () => {
  for (const side of [-1, 1] as const) {
    for (let order = 0; order < 6; order++) {
      let last = introPose(side, order, order * 0.42 + 1e-6)!
      for (let t = order * 0.42 + 0.02; t < 9; t += 0.02) {
        const p = introPose(side, order, t)!
        expect(boardsSDF(p.x, p.z)).toBeLessThan(-0.42)
        const step = Math.hypot(p.x - last.x, p.z - last.z) / 0.02
        expect(step).toBeLessThan(8.6)
        // the animation is driven by this velocity, so it must match the movement
        expect(Math.abs(step - Math.hypot(p.vx, p.vz))).toBeLessThan(1.3)
        last = p
      }
      expect(Math.hypot(last.vx, last.vz)).toBe(0)
      expect(last.x * side).toBeGreaterThan(RINK.blueLineFromCenter)
      expect(Math.cos(last.heading) * side).toBeCloseTo(-1)
    }
    for (let t = 0; t < 8; t += 0.05) for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
      const p = introPose(side, a, t), q = introPose(side, b, t)
      if (p && q) expect(Math.hypot(p.x - q.x, p.z - q.z), `${a} ${b} at ${t}`).toBeGreaterThan(0.7)
    }
  }
})

test('the whole first club stands in line before the second one appears', () => {
  for (let order = 0; order < 6; order++) expect(introPose(1, order, TEAM_SECONDS + 0.8)!.vx).toBeCloseTo(0, 5)
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
    const p = trophyPose(a), q = trophyPose(b)
    expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.75)
  }
})

test('scenes end by themselves and give the camera lens back', () => {
  for (const [scene, seconds] of [['intro', INTRO_SECONDS], ['trophy', TROPHY_SECONDS]] as const) {
    let resets = 0
    const camera = new PerspectiveCamera(46, 1.6)
    const show = new ShowDirector(actors, () => resets++)
    show.start(scene, camera, [-1, 1], 1)
    let time = 0
    const clubs = new Set<number | null>()
    while (show.update(1 / 60, camera)) {
      time += 1 / 60
      clubs.add(show.club)
      expect(Number.isFinite(camera.position.lengthSq())).toBe(true)
      if (scene === 'trophy') expect(show.onIce(0)).toBe(false)
      expect(show.onIce(6)).toBe(false)
      if (time > 30) throw Error('does not end')
    }
    show.stop(camera)
    expect(time).toBeGreaterThan(seconds - 0.1)
    expect(camera.fov).toBe(46)
    expect(resets).toBe(2)
    expect([...clubs]).toEqual(scene === 'intro' ? [0, 1, null] : [1])
  }
})
