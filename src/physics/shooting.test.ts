import {expect,test} from 'vitest'
import { World } from './world'
import { emptyIntent } from '../input/intent'
import { releaseProfile,type ShotKind } from './shooting'

test('five distinct shot preparations and trajectories',()=>{
  const kinds:ShotKind[]=['snap','wrist','slap','backhand','oneTimer']
  const speeds=new Set<number>()
  const ticks=new Set<number>()
  for(const kind of kinds){
    const w=new World(1)
    const b=w.addSkater(0,0)
    w.intents.set(b,emptyIntent())
    w.teamOf.set(b,0)
    w.placePuck(1,0)
    w.possession.owner=b
    if(kind==='oneTimer'){
      expect(w.prepare(b,kind,25,0)).toBe(false)
      w.received=b
    }
    expect(w.prepare(b,kind,25,0)).toBe(true)
    let n=0
    while(w.possession.owner && n<120){
      w.step(1/120)
      n++
    }
    if(kind==='backhand') expect(b.stickOffset).toBeLessThan(-0.4)
    expect(w.possession.owner).toBeNull()
    expect(w.lastShot).toBe(kind)
    ticks.add(n)
    speeds.add(Math.round(w.puck.vel.length()))
  }
  expect(ticks.size).toBe(5)
  expect(speeds.size).toBe(5)
  expect(releaseProfile.slap.delay).toBeGreaterThan(releaseProfile.wrist.delay)
  expect(releaseProfile.slap.speed).toBeGreaterThan(releaseProfile.wrist.speed)
})
test('paired aim error rises with speed, traffic and misalignment',()=>{
  const median=(factor:string,assist=false)=>{
    const errors=[]
    for(let n=1;n<=100;n++){
      const w=new World(n)
      const b=w.addSkater(0,0)
      w.teamOf.set(b,0)
      if(factor==='traffic') w.teamOf.set(w.addSkater(0,1.3),1)
      if(factor==='speed') b.vel.x=8
      if(factor==='angle') b.heading=1.5
      w.placePuck(1,0)
      w.possession.owner=b
      w.wristShot(b,26.5,0,assist)
      errors.push(Math.abs(w.puck.vel.z/w.puck.vel.x*25.5))
    }
    return errors.sort((a,b)=>a-b)[50]!
  }
  const clean=median('clean')
  for(const factor of ['speed','traffic','angle']){
    expect(median(factor)).toBeGreaterThan(clean)
    expect(median(factor,true)).toBeLessThan(median(factor))
  }
})
