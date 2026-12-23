import { beforeEach, expect, test, vi } from 'vitest'
import { preferences } from '../input/preferences'
import { Commentator, pickVoice, type CallName } from './commentary'

vi.stubGlobal('localStorage', { getItem: () => null })
const said: string[] = []
let speaking = false
let now = 0
let roll = 0
const cancel = vi.fn(() => { speaking = false })
const talker = () => {
  const c = new Commentator({ speak: t => { said.push(t); speaking = true }, cancel, speaking: () => speaking }, () => roll, () => now)
  c.active = true
  return c
}
beforeEach(() => { said.length = 0; speaking = false; now = 100; roll = 0; cancel.mockClear(); preferences.commentary = true })

const facts = { club: 'GLACIER', other: 'FORGE', player: 'Okafor', assist: 'Brandt', names: ['GLACIER', 'FORGE'], score: [2, 1], foul: 'TRIPPING', period: 2 } as const

test('a goal interrupts small talk, small talk never interrupts a goal', () => {
  const c = talker()
  expect(c.say('carry', facts)).toBe(true)
  expect(c.say('goal', facts)).toBe(true)
  expect(cancel).toHaveBeenCalledOnce()
  expect(said[1]).toBe('He scores! Okafor! Set up by Brandt. Glacier lead 2 to 1.')
  expect(c.say('save', facts)).toBe(false)
  speaking = false
  expect(c.say('save', facts)).toBe(true)
})

test('everyday events keep a distance and do not repeat a sentence', () => {
  const c = talker()
  expect(c.say('save', facts)).toBe(true)
  speaking = false
  now += 3
  expect(c.say('save', facts)).toBe(false)
  now += 5
  expect(c.say('save', facts)).toBe(true)
  expect(said[0]).not.toBe(said[1])
  speaking = false
  roll = 0.99
  now += 60
  expect(c.say('save', facts)).toBe(false)
})

test('every line is a complete sentence', () => {
  const names: CallName[] = ['welcome', 'goal', 'shootoutGoal', 'save', 'post', 'hit', 'shot', 'carry', 'steal', 'penalty', 'penaltyOver', 'offside', 'icing',
    'cover', 'periodStart', 'periodEnd', 'overtime', 'shootout', 'final', 'pulled', 'trophy']
  const c = talker()
  for (const name of names) for (let i = 0; i < 6; i++) {
    speaking = false
    now += 60
    roll = i % 2 * 0.17
    expect(c.say(name, i < 3 ? facts : { ...facts, assist: undefined, score: [0, 0] }), name).toBe(true)
  }
  for (const line of said) expect(line).toMatch(/^[A-Z][^]*[.!]$/)
  for (const line of said) expect(line).not.toMatch(/undefined|NaN|GLACIER|null/)
})

test('silent in the menus, when switched off, and without any voice', () => {
  const c = talker()
  c.active = false
  expect(c.say('goal', facts)).toBe(false)
  c.active = true
  preferences.commentary = false
  expect(c.say('goal', facts)).toBe(false)
  preferences.commentary = true
  const mute = new Commentator(null)
  mute.active = true
  expect(mute.say('goal', facts)).toBe(true)
  mute.hush()
})

test('an English voice on this computer comes before online and foreign ones', () => {
  const voice = (name: string, lang: string, localService: boolean, isDefault = false) => ({ name, lang, localService, default: isDefault })
  const list = [voice('a', 'lv-LV', true, true), voice('b', 'en-US', false), voice('c', 'en-GB', true), voice('d', 'en_US', true)]
  expect(pickVoice(list)?.name).toBe('d')
  expect(pickVoice(list.slice(0, 2))?.name).toBe('b')
  expect(pickVoice(list.slice(0, 1))).toBeUndefined()
})
