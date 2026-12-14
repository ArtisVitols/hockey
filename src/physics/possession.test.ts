import { expect,test } from 'vitest'
import { World } from './world'
import { emptyIntent } from '../input/intent'

test('possession transitions, mirrored shields and separation',()=>{
  for (const sign of [-1,1]) {
    for (const protect of [true,false]) {
      const w=new World(1)
      const a=w.addSkater(0,0), b=w.addSkater(0,sign*1.1)
      w.teamOf.set(a,0)
      w.teamOf.set(b,1)
      w.intents.set(a,{...emptyIntent(),trackPuck:protect})
      b.heading=-sign*Math.PI/2
      const log:string[]=[]
      w.possession.onChange=state=>log.push(state)
      w.placePuck(0.7,0)
      w.possession.release(0)
      w.step(1/120)
      w.step(1/120)
      expect(w.pokeCheck(b)).toBe(!protect)
      if(protect) {
        a.pos.x=5
        w.step(1/120)
      }
      expect(w.possession.owner).toBeNull()
      expect(log).toEqual(['receiving',protect?'protected':'contested','released'])
      w.step(1/120)
      expect(log.at(-1)).toBe('free')
    }
  }
})
test('pickup boundaries and equal draws',()=>{
  let wins=0
  const w=new World(5)
  const a=w.addSkater(-1.1,0), b=w.addSkater(0.9,0)
  b.stunTimer=1
  w.placePuck(0,0)
      w.possession.release(0)
  w.step(1/120)
  expect(w.possession.owner).toBeNull()
  a.pos.x=-0.9
  b.stunTimer=0
  for(let n=0;n<1000;n++){
    w.placePuck(0,0)
      w.possession.release(0)
    w.step(1/120)
    if(w.possession.owner===a) wins++
  }
  expect(wins).toBeGreaterThanOrEqual(450)
  expect(wins).toBeLessThanOrEqual(550)
})

test('shield responds to an active opponent, never to a passing teammate or a fallen opponent',()=>{
  const world=new World(22)
  const carrier=world.addSkater(0,0)
  const mate=world.addSkater(0,-1)
  const defender=world.addSkater(0,1.3)
  world.teamOf.set(carrier,0)
  world.teamOf.set(mate,0)
  world.teamOf.set(defender,1)
  world.intents.set(carrier,{...emptyIntent(),trackPuck:true})
  const states:string[]=[]
  world.possession.onChange=state=>states.push(state)
  world.placePuck(1,0)
  world.possession.owner=carrier
  defender.stunTimer=1
  world.step(1/120)
  expect(world.possession.state).toBe('controlled')
  expect(world.puck.vel.z).toBe(0)
  defender.stunTimer=0
  world.step(1/120)
  expect(world.puck.vel.z).toBeLessThan(0)
  expect(states).toEqual(['controlled','protected'])
})
