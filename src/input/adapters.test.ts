import { chargedKind } from './release'
import { PerspectiveCamera } from 'three'
import { afterEach,expect,test,vi } from 'vitest'
import { SkaterBody } from '../physics/skaterBody'
import { FollowCamera } from '../render/followCamera'
import { ClassicKeyboardInput } from './classicKeyboard'
import { GamepadInput } from './gamepad'
import { KeyboardMouseInput } from './keyboardMouse'
import { emptyIntent,rotateMove } from './intent'

afterEach(()=>vi.unstubAllGlobals())

function devices(){
  const target=Object.assign(new EventTarget(),{innerWidth:800,innerHeight:600})
  const buttons=Array.from({length:16},()=>({pressed:false,value:0}))
  const axes=[0,0,0,0]
  vi.stubGlobal('navigator',{getGamepads:()=>[{mapping:'standard',axes,buttons}]})
  vi.stubGlobal('window',target)
  vi.stubGlobal('Element',class {})
  const camera=new PerspectiveCamera(50,4/3)
  camera.position.set(0,12,10)
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  const send=(type:string,code='')=>target.dispatchEvent(Object.assign(new Event(type),{code,clientX:400,clientY:300,button:0}))
  return {send,buttons,axes,camera,mouse:new KeyboardMouseInput(camera),classic:new ClassicKeyboardInput(),pad:new GamepadInput()}
}

test('mouse click without a preceding move aims at center ice and fires once',()=>{
  const {send,mouse}=devices()
  send('pointerdown')
  send('pointerup')
  mouse.update(1/120)
  expect(mouse.released).toBe(true)
  expect(Math.hypot(mouse.intent.aimX,mouse.intent.aimZ)).toBeLessThan(1e-6)
  mouse.update(1/120)
  expect(mouse.released).toBe(false)
  for(const cancel of ['blur','pointercancel']){
    send('pointerdown')
    mouse.update(1/120)
    send(cancel)
    send('pointerup')
    mouse.update(1/120)
    expect(mouse.released || mouse.intent.shootHeld || !!mouse.shootCharge).toBe(false)
  }
})

for(const mode of ['broadcast','close','vertical'] as const) for(const end of [-1,1] as const){
  test('screen up and diagonal sprint at '+mode+' end '+end,()=>{
    const {send,axes,buttons,mouse,classic,pad}=devices()
    const follow=new FollowCamera()
    follow.mode=mode
    const yaw=pad.viewYaw=follow.viewYaw(end)
    const bodies=Array.from({length:4},()=>new SkaterBody())
    for(const b of bodies) b.heading=end>0?Math.PI:0
    for(const key of ['KeyW','ArrowUp','ShiftLeft']) send('keydown',key)
    axes[1]=-1
    buttons[10]!.pressed=true
    for(let n=0;n<120;n++){
      if(n===60){
        send('keydown','ArrowRight')
        send('keydown','KeyD')
        axes[0]=1
      }
      mouse.update(1/120)
      classic.update(1/120)
      pad.update(1/120,bodies[2]!)
      const ai=emptyIntent()
      ai.sprint=true
      ai.moveX=pad.intent.moveX
      ai.moveZ=pad.intent.moveZ
      if(n===0 && mode==='vertical') expect(ai.moveX).toBe(-end)
      for(const i of [mouse.intent,classic.intent]) rotateMove(i,yaw)
      const inputs=[mouse.intent,classic.intent,pad.intent,ai]
      for(const [index,b] of bodies.entries()){
        b.step(1/120,inputs[index]!)
        expect(b.pos.distanceTo(bodies[0]!.pos)).toBeLessThan(1e-9)
        expect(b.heading).toBeCloseTo(bodies[0]!.heading,9)
      }
    }
  })
}

test.each([1,23,24,48,96,120])('all adapters charge and release once after %i ticks',duration=>{
  const {send,buttons,mouse,classic,pad}=devices()
  classic.hasPuck=true
  send('keydown','Space')
  send('pointerdown')
  buttons[7]!.value=1
  const dt=1/120
  for(let n=0;n<duration+5;n++){
    if(n===duration){
      send('keyup','Space')
      send('pointerup')
      buttons[7]!.value=0
    }
    pad.update(dt,null)
    classic.update(dt)
    mouse.update(dt)
    const release=n===duration
    expect([mouse.released,classic.released,pad.released]).toEqual([release,release,release])
    for(const device of [mouse,classic,pad]){
      expect(device.intent.shootHeld).toBe(n<duration)
      expect(device.shootCharge).toBeCloseTo(n>duration?0:Math.min(1,Math.min(n+1,duration)/96),9)
      if(release) expect(chargedKind(device.consumeCharge())).toBe(duration<24?'wrist':'slap')
    }
  }
})

test.each([
  ['passPressed','KeyE','KeyS',4,true],
  ['pokePressed','KeyF','KeyD',1,false],
  ['checkPressed','Space','Space',11,false],
] as const)('one %s edge per held command',(action,mouseKey,classicKey,button,offense)=>{
  const {send,buttons,mouse,classic,pad}=devices()
  classic.hasPuck=offense
  send('keydown',mouseKey)
  if(mouseKey!==classicKey) send('keydown',classicKey)
  buttons[button]!.pressed=true
  for(let tick=0;tick<6;tick++){
    mouse.update(1/120)
    classic.update(1/120)
    pad.update(1/120,null)
    for(const device of [mouse,classic,pad]) expect(device.intent[action]).toBe(tick===0)
  }
  send('blur')
  pad.reset()
  for(const device of [mouse,classic,pad]){
    expect(device.intent[action]).toBe(false)
    expect(device.shootCharge).toBe(0)
  }
})
