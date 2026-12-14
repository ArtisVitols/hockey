import {expect,test,vi} from 'vitest'
import {bind,command,commands,preferences,validBindings} from './preferences'

test('conflicts swap and malformed assignments recover safely',()=>{
  vi.stubGlobal('localStorage',{setItem:vi.fn()})
  try {
    expect(bind(0,'KeyA')).toBe(true)
    expect(command('KeyA')).toBe('KeyW')
    expect(command('KeyW')).toBe('KeyA')
    expect(bind(0,'Escape')).toBe(false)
    expect(validBindings(null)).toEqual(commands)
    expect(validBindings(commands.map(()=>'KeyW'))).toEqual(commands)
    expect(validBindings(['invalid'])).toEqual(commands)
    expect(bind(0,'KeyW')).toBe(true)
    expect(preferences.keys).toEqual(commands)
  } finally {vi.unstubAllGlobals()}
})
