import {afterEach,expect,test,vi} from 'vitest'
import {GamepadInput} from './gamepad'

afterEach(()=>vi.unstubAllGlobals())

test.each(['pause','unplug'])('no held input resumes after %s',scenario=>{
  const buttons=Array.from({length:16},()=>({pressed:false,value:0}))
  let present=true
  vi.stubGlobal('navigator',{getGamepads:()=>present?[{buttons,axes:[],mapping:'standard'}]:[]})
  const pad=new GamepadInput()
  const tick=()=>pad.update(1/120,null)
  for(const n of [0,2,3]) buttons[n]!.pressed=true
  tick()
  expect(pad.intent.shootHeld && pad.intent.passPressed && pad.switchRequested).toBe(true)
  if(scenario==='pause') pad.reset()
  else {present=false; tick(); present=true}
  tick()
  expect(pad.intent.shootHeld || pad.intent.passPressed || pad.switchRequested).toBe(false)
  expect(pad.shootCharge).toBe(0)
  buttons.forEach(b=>b.pressed=false)
  tick()
  buttons[0]!.pressed=true
  tick()
  expect(pad.intent.shootHeld).toBe(true)
})

test.each([1,11,14,15])('pad action %i fires once per press',n=>{
  const buttons=Array.from({length:16},(_,i)=>({pressed:i===n || (n>=14 && i===1)}))
  vi.stubGlobal('navigator',{getGamepads:()=>[{buttons,axes:[],mapping:'standard'}]})
  const pad=new GamepadInput()
  for(let tick=0;tick<5;tick++){
    pad.update(1/120,null)
    const i=pad.intent
    expect([i.pokePressed,i.checkPressed,i.dekeDir]).toEqual([
      !tick && n===1,!tick && n===11,tick?0:n===14?-1:n===15?1:0])
  }
})

test('neutral reset accepts a fresh shot before the first simulation tick',()=>{
  const buttons=[{pressed:false,value:0}]
  vi.stubGlobal('navigator',{getGamepads:()=>[{buttons,axes:[],mapping:'standard'}]})
  const pad=new GamepadInput()
  pad.update(1/120,null)
  pad.reset()
  buttons[0]!.pressed=true
  pad.update(1/120,null)
  expect(pad.intent.shootHeld).toBe(true)
})

test('a second connected controller cannot release the first controller’s shot',()=>{
  const make=(index:number)=>({index,id:'pad'+index,mapping:'standard',axes:[],buttons:[{pressed:true,value:1}]})
  const first=make(0), second=make(1)
  let pads=[first,second]
  vi.stubGlobal('navigator',{getGamepads:()=>pads})
  const pad=new GamepadInput()
  pad.update(0.4,null)
  expect(pad.shootCharge).toBeCloseTo(0.5)
  pads=[second]
  pad.update(1/120,null)
  expect(pad.shootCharge).toBe(0)
  expect(pad.intent.shootHeld).toBe(false)
  expect(pad.released).toBe(false)
  second.buttons[0]={pressed:false,value:0}
  pad.update(1/120,null)
  expect(pad.released).toBe(false)
  second.buttons[0]={pressed:true,value:1}
  pad.update(0.2,null)
  second.buttons[0]={pressed:false,value:0}
  pad.update(1/120,null)
  expect(pad.released).toBe(true)
  expect(pad.consumeCharge()).toBeCloseTo(0.25)
  pad.update(1/120,null)
  expect(pad.released).toBe(false)
})

test('disconnect and reconnect in the same slot between polls cancels the hold',()=>{
  const button={pressed:true,value:1}
  const device={index:1,id:'standard',mapping:'standard',buttons:[button],axes:[]}
  vi.stubGlobal('navigator',{getGamepads:()=>[null,device]})
  const pad=new GamepadInput()
  pad.update(0.4,null)
  expect(pad.disconnect(0)).toBe(false)
  expect(pad.shootCharge).toBeCloseTo(0.5)
  expect(pad.disconnect(1)).toBe(true)
  pad.update(0.1,null)
  expect(pad.intent.shootHeld).toBe(false)
  button.pressed=false
  button.value=0
  pad.update(0.1,null)
  expect(pad.released).toBe(false)
  expect(pad.shootCharge).toBe(0)
})

test('stoppage drops charge without swallowing draw inputs',()=>{
  const buttons=Array.from({length:3},()=>({pressed:true,value:1}))
  vi.stubGlobal('navigator',{getGamepads:()=>[{buttons,axes:[],mapping:'standard'}]})
  const pad=new GamepadInput()
  pad.update(0.6,null)
  pad.cancelShot()
  expect(pad.intent.passPressed).toBe(true)
  buttons[0]!.pressed=false
  pad.update(1/120,null)
  expect(pad.released).toBe(false)
  expect(pad.shootCharge).toBe(0)
})
