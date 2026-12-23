import { afterEach, expect, test, vi } from 'vitest'
import { preferences } from './preferences'
import { rumble } from './rumble'

const playEffect = vi.fn(() => Promise.reject(new Error('unplugged')))
const connect = (actuator: unknown) => vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', buttons: [], axes: [], vibrationActuator: actuator }] })

afterEach(() => {
  preferences.rumble = true
  playEffect.mockClear()
  vi.unstubAllGlobals()
})

test('a weaker effect does not cut a stronger one short', () => {
  connect({ playEffect })
  expect(rumble('hitTaken', 1000)).toBe(true)
  expect(rumble('pass', 1100)).toBe(false)
  expect(rumble('pass', 1400)).toBe(true)
  expect(rumble('goal', 1410)).toBe(true)
  expect(playEffect).toHaveBeenLastCalledWith('dual-rumble', { duration: 700, strongMagnitude: 0.8, weakMagnitude: 0.6 })
})

test('stays quiet when switched off, without a controller or without motors', () => {
  preferences.rumble = false
  connect({ playEffect })
  expect(rumble('goal', 9000)).toBe(false)
  preferences.rumble = true
  connect(undefined)
  expect(rumble('goal', 9000)).toBe(false)
  vi.stubGlobal('navigator', {})
  expect(rumble('goal', 9000)).toBe(false)
  expect(playEffect).not.toHaveBeenCalled()
})
