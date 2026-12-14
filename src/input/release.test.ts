import { expect,test,vi } from 'vitest'
import { ClassicKeyboardInput } from './classicKeyboard'
import { World } from '../physics/world'
import { ShotBuffer } from './release'

test('classic charge tap between ticks executes once and resets',()=>{
  const keys=new EventTarget()
  vi.stubGlobal('window',keys)
  try {
    const input=new ClassicKeyboardInput()
    input.hasPuck=true
    for(const type of ['keydown','keyup']) keys.dispatchEvent(Object.assign(new Event(type),{code:'Space'}))
    input.update(1/120)
    expect(input.released).toBe(true)
    input.update(1/120)
    expect(input.released).toBe(false)
    keys.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}))
    input.update(1/120)
    input.reset()
    input.update(1/120)
    expect(input.released).toBe(false)
  } finally { vi.unstubAllGlobals() }
})
test.each([1,38,39])('one-timer at tick %i',tick=>{
  const w=new World(1)
  const receiver=w.addSkater(0,0)
  const buffer=new ShotBuffer()
  w.passTarget=receiver
  buffer.arm(receiver,26,0)
  for(let n=1;n<tick;n++) buffer.step(1/120,w,true)
  w.passTarget=null
  w.possession.owner=receiver
  w.received=receiver
  expect(buffer.step(1/120,w,true)).toBe(tick<=38?receiver:null)
  expect(buffer.step(1/120,w,true)).toBeNull()
})
