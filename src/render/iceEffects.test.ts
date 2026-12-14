import {expect,test} from 'vitest'
import {Scene,InstancedMesh} from 'three'
import {SkaterBody} from '../physics/skaterBody'
import {IceEffects} from './iceEffects'
import {profiles} from './quality'

test.each(Object.values(profiles))('spray follows braking and clears on reset ($spray)',profile=>{
  const scene=new Scene()
  const fx=new IceEffects(scene)
  fx.sprayCount=profile.spray
  const body=new SkaterBody()
  const [marks,spray]=scene.children as [InstancedMesh,InstancedMesh]
  const advance=(n:number)=>{for(let i=0;i<n;i++) fx.update(1/60,[body])}
  advance(60)
  expect([marks.count,spray.count]).toEqual([0,0])
  body.vel.x=6
  advance(60)
  expect(marks.count).toBeGreaterThan(0)
  expect(spray.count).toBe(0)
  body.braking=true
  advance(4)
  expect(spray.count).toBe(profile.spray)
  body.vel.x=0
  advance(60)
  expect(spray.count).toBe(0)
  body.vel.x=6
  advance(1000)
  expect(marks.count).toBeLessThanOrEqual(1800)
  expect(spray.count).toBeLessThanOrEqual(144)
  fx.reset()
  expect([marks.count,spray.count]).toEqual([0,0])
})
