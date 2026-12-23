import { expect, test } from 'vitest'
import { readGraphics, resolveProfile } from './graphics'
import { profiles } from './quality'
import { requestedRenderer } from './renderer'

test('presets pass through and only Ultra exceeds the display resolution', () => {
  const defaults = readGraphics(null)
  for (const [level, preset] of Object.entries(profiles)) {
    const sharp = level === 'Ultra' ? 1.25 : 1
    expect(resolveProfile(preset, defaults, 1)).toEqual({ ...preset, scale: Math.min(1, preset.scale) * sharp })
    expect(resolveProfile(preset, defaults, 2)).toEqual({ ...preset, scale: preset.scale * sharp })
  }
})

test('explicit choices override the preset, including supersampling', () => {
  const chosen = readGraphics(JSON.stringify({ resolution: '150%', aa: 'SMAA', shadows: 'Ultra', reflections: 'Off', ao: 'On', bloom: 'Off', ice: 'High', crowd: 'Low' }))
  expect(resolveProfile(profiles.Medium, chosen, 1)).toEqual({
    ...profiles.Medium, scale: 1.5, aa: 'smaa', shadow: 4096, reflection: 0, ao: true, bloom: false, marks: 4096, spray: 1, fans: 0.45 })
})

test('corrupt or unknown saved values fall back one by one', () => {
  for (const raw of ['{bad', 'null', '[]', '7']) expect(readGraphics(raw)).toEqual(readGraphics(null))
  const mixed = readGraphics(JSON.stringify({ renderer: 'Vulkan', shadows: 'Low', ao: true }))
  expect([mixed.renderer, mixed.shadows, mixed.ao]).toEqual(['Auto', 'Low', 'Preset'])
})

test('the address overrides the saved renderer', () => {
  expect(requestedRenderer('', 'WebGPU')).toBe('WebGPU')
  expect(requestedRenderer('?webgl=1', 'WebGPU')).toBe('WebGL2')
  expect(requestedRenderer('?renderer=webgpu', 'WebGL2')).toBe('WebGPU')
  expect(requestedRenderer('?renderer=nonsense', 'WebGL2')).toBe('WebGL2')
})
