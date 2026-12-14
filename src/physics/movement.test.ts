import { test, expect } from 'vitest'
import { emptyIntent } from '../input/intent'
import { SkaterBody } from './skaterBody'
import { World } from './world'
import { GoalieBrain } from '../ai/goalieBrain'

const dt = 1/120
test.each([-1,1] as const)('goalie stays square at end %i', side => {
  const world = new World()
  const g = world.addSkater(25.6 * side, 0)
  const brain = new GoalieBrain(g, world, () => side)
  world.blockers.add(g)
  world.intents.set(g, emptyIntent())
  world.placePuck(19 * side, 3)
  for (let tick = 0; tick < 480; tick++) {
    if (tick === 240) world.placePuck(19 * side, -3)
    const v = g.vel.clone()
    brain.update(dt, true)
    world.step(dt)
    expect(g.vel.length()).toBeLessThanOrEqual(5.0001)
    expect(v.distanceTo(g.vel)).toBeLessThanOrEqual(20.001 * dt)
    if (tick % 240 >= 60) {
      const bearing = Math.atan2(world.puck.pos.z - g.pos.z, world.puck.pos.x - g.pos.x)
      expect(Math.cos(g.heading - bearing)).toBeGreaterThan(Math.cos(5*Math.PI/180))
    }
  }
})

test.each([-1,1])('backskate and edge changes %i', dir => {
  const body = new SkaterBody()
  body.heading = dir === 1 ? 0 : Math.PI
  const i = { ...emptyIntent(), moveX: -dir, facing: body.heading, stickAim: body.heading + 0.4 }
  for (let tick=0; tick<240; tick++) {
    body.step(dt,i)
    expect(Math.cos(i.facing-body.heading)).toBeGreaterThan(Math.cos(Math.PI/18))
  }
  expect(body.vel.x*dir).toBeLessThan(-2)
  expect(body.motion).toBe('backskate')
  expect(Math.sin(body.stickHeading-body.heading)).toBeCloseTo(Math.sin(0.4))
  i.moveX = dir
  body.step(dt,i)
  expect(body.vel.x*dir).toBeLessThan(0)
  expect(body.braking).toBe(true)
})

test('a screen delays a butterfly and recovery suppresses a second dive', () => {
  function response(screen: boolean) {
    const world = new World()
    const keeper = world.addSkater(25.6,0)
    const brain = new GoalieBrain(keeper,world,()=>1)
    world.intents.set(keeper,emptyIntent())
    world.placePuck(21,0)
    world.puck.vel.x = 27
    if (screen) world.addSkater(23,0)
    const triggers = []
    for (let i=0;i<120;i++) {
      brain.update(dt,true)
      if (brain.saveTriggered) triggers.push(i)
    }
    expect(triggers).toHaveLength(1)
    return triggers[0]!
  }
  expect(response(true)).toBeGreaterThan(response(false))
})

test.each([-1,1])('locomotion transitions and analog speed at end %i',dir=>{
  const b=new SkaterBody()
  b.pos.x=-dir*18
  b.heading=dir>0?0:Math.PI
  const i=emptyIntent()
  const run=(x:number,z:number,n:number)=>{
    i.moveX=x*dir
    i.moveZ=z*dir
    for(let tick=0;tick<n;tick++){
      const before=b.vel.clone()
      b.step(dt,i)
      if(before.length()>3) expect(before.dot(b.vel)).toBeGreaterThanOrEqual(0)
    }
    return b.motion
  }
  expect(run(0.5,0,120)).toBe('stride')
  const half=b.vel.length()
  expect(run(1,0,120)).toBe('stride')
  expect(b.vel.length()).toBeGreaterThan(half)
  i.sprint=true
  expect(run(1,0,60)).toBe('sprint')
  expect(run(0,0,2)).toBe('glide')
  expect(run(0,1,1)).toBe('crossover')
  expect(run(-1,0,1)).toBe('stop')
  while(b.vel.length()>3.5) run(-1,0,1)
  expect(run(-1,0,1)).toBe('pivot')
  b.vel.setScalar(0)
  i.facing=dir>0?0:Math.PI
  expect(run(0,1,45)).toBe('shuffle')
})
