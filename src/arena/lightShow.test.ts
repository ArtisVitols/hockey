import { expect, test } from 'vitest'
import { RINK } from '../config'
import { beamTarget, LightShow } from './lightShow'

test('beams stay on the ice and sweep slowly', () => {
  for (const mode of ['intro', 'goal', 'trophy'] as const) for (let i = 0; i < 8; i++) for (let t = 0; t < 30; t += 0.05) {
    const [x, z, r] = beamTarget(mode, i, t, mode === 'goal' ? 26 : 9, 0)
    expect(Math.abs(x) + r).toBeLessThan(RINK.halfLength)
    expect(Math.abs(z) + r).toBeLessThan(RINK.halfWidth)
    const [nx, nz] = beamTarget(mode, i, t + 0.05, mode === 'goal' ? 26 : 9, 0)
    expect(Math.hypot(nx - x, nz - z) / 0.05).toBeLessThan(20)
  }
})

test('a show dims the arena, ends by itself and leaves the lamps at full power', () => {
  const show = new LightShow()
  show.start('goal', [0x0a3a7c, 0xffffff], 2)
  for (let t = 0; t < 1.5; t += 1 / 60) show.update(1 / 60)
  expect(show.group.visible).toBe(true)
  expect(show.dim).toBeCloseTo(0.45, 1)
  for (let t = 0; t < 3; t += 1 / 60) show.update(1 / 60)
  expect(show.dim).toBe(0)
  expect(show.group.visible).toBe(false)
  show.enabled = false
  show.start('goal', [1, 1], 2)
  show.update(0.1)
  expect(show.group.visible).toBe(false)
})
