import { expect, test, vi } from 'vitest'
import { Scene } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import { SkaterBody } from '../physics/skaterBody'
import { IceEffects } from './iceEffects'
import { profiles } from './quality'
import { SNOW_CAPACITY } from './snowSpray'

function rink(amount = 1) {
  const fx = new IceEffects(new Scene())
  fx.sprayAmount = amount
  const body = new SkaterBody()
  const stamp = vi.spyOn(fx.marks, 'stamp')
  const skate = (seconds: number, speed: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
      body.vel.x = speed
      body.pos.x += speed / 60
      fx.update(1 / 60, [body])
    }
  }
  return { fx, body, stamp, skate }
}

const renderer = { autoClear: true, getRenderTarget: () => null, setRenderTarget: vi.fn(), render: vi.fn() }

test.each(Object.values(profiles))('snow follows braking and settles ($spray)', profile => {
  const { fx, body, stamp, skate } = rink(profile.spray)
  skate(1, 0)
  expect([stamp.mock.calls.length, fx.snow.active]).toEqual([0, 0])
  skate(1, 6)
  expect(stamp).toHaveBeenCalled()
  expect(fx.snow.active).toBe(0)
  body.braking = true
  skate(0.5, 6)
  const thrown = fx.snow.active
  expect(thrown).toBeGreaterThan(100 * profile.spray)
  expect(thrown).toBeLessThanOrEqual(SNOW_CAPACITY)
  skate(3, 0)
  expect(fx.snow.active).toBe(0)
  skate(60, 6)
  expect(fx.snow.active).toBeLessThanOrEqual(SNOW_CAPACITY)
  fx.reset()
  expect([fx.marks.pending, fx.snow.active]).toEqual([0, 0])
})

test('cuts follow the skate path and faceoff placement leaves none', () => {
  const { fx, body, stamp, skate } = rink()
  skate(1, 6)
  for (const [x0, z0, x1, z1] of stamp.mock.calls) {
    expect(Math.hypot(x1 - x0, z1 - z0)).toBeLessThan(0.6)
    expect(Math.max(Math.abs(z0), Math.abs(z1))).toBeLessThan(0.35)
  }
  stamp.mockClear()
  body.pos.set(-20, 0, 8)
  fx.update(1 / 60, [body])
  expect(stamp).not.toHaveBeenCalled()
})

test('marks accumulate in the texture and are wiped only by a reset', () => {
  const { fx, skate } = rink()
  const clears: boolean[] = []
  renderer.render.mockImplementation(() => clears.push(renderer.autoClear))
  const draw = () => fx.render(renderer as unknown as WebGPURenderer)
  draw()          // first frame starts from clean ice
  draw()          // nothing new, nothing drawn
  skate(1, 6)
  draw()
  skate(1, 6)
  draw()
  fx.reset()
  draw()
  expect(clears).toEqual([true, false, false, true])
  expect(renderer.autoClear).toBe(true)
})
