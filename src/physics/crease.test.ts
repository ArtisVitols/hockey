import {test,expect} from 'vitest'
import {World} from './world'
import {GoalieBrain} from '../ai/goalieBrain'
import {emptyIntent} from '../input/intent'
import {CREASE_ACCEL,CREASE_SPEED} from './skaterBody'
import {GOAL} from '../config'

const dt=1/120
for(const end of [-1,1] as const){
  function setup(){
    const w=new World(14)
    const goalie=w.addSkater(25.6*end,0)
    w.teamOf.set(goalie,1)
    w.blockers.add(goalie)
    w.intents.set(goalie,emptyIntent())
    goalie.heading=end>0?Math.PI:0
    const brain=new GoalieBrain(goalie,w,()=>end)
    return {w,goalie,brain}
  }

  test('challenge and seal both posts at end '+end,()=>{
    const {w,goalie,brain}=setup()
    for(const [x,z] of [[22,0],[28,4],[28,-4],[20,0]] as const){
      w.placePuck(x*end,z)
      for(let n=0;n<360;n++){
        const before=goalie.vel.clone()
        brain.update(dt,true)
        w.step(dt)
        expect(goalie.vel.length()).toBeLessThanOrEqual(CREASE_SPEED+1e-6)
        expect(goalie.vel.distanceTo(before)).toBeLessThanOrEqual(CREASE_ACCEL*dt+1e-6)
      }
      const depth=GOAL.lineX-goalie.pos.x*end
      expect(depth).toBeGreaterThan(0)
      if(z){
        expect(depth).toBeLessThan(0.35)
        expect(Math.abs(goalie.pos.z-Math.sign(z)*GOAL.width/2)).toBeLessThan(0.3)
      } else expect(depth).toBeGreaterThan(0.85)
    }
  })
  test('moving keeper close range, high and cross-ice release at end '+end,()=>{
    for(const cross of [false,true]) for(const high of [false,true]) for(const corner of [0,0.77,0.82]){
      const {w,goalie,brain}=setup()
      w.placePuck(22*end,cross?5:0)
      for(let n=0;n<210;n++){
        brain.update(dt,true)
        w.step(dt)
      }
      const shooter=w.addSkater(21*end,0)
      w.teamOf.set(shooter,0)
      const z=cross?-0.5:0
      w.placePuck(22*end,z)
      shooter.pos.z=z
      w.possession.owner=shooter
      const target=corner?-corner:goalie.pos.z
      shooter.heading=Math.atan2(target-z,(GOAL.lineX-22)*end)
      w.shoot(shooter,GOAL.lineX*end,target,1)
      w.puck.pos.y=high?0.76:0.04
      w.puck.vel.y=0.5
      let goals=0,saves=0
      w.onGoal=()=>goals++
      w.onAction=action=>{if(action==='Saves')saves++}
      for(let n=0;n<24;n++){
        brain.update(dt,true)
        w.step(dt)
      }
      // At this depth a high 0.77 m ray passes 0.149 m from the
      // glove/blocker center (0.155 m reach). The 0.82 m ray clears it.
      const reachable=!corner || (!cross && high && corner===0.77)
      expect([goals,saves],JSON.stringify({cross,high,corner})).toEqual(reachable?[0,1]:[1,0])
      if(reachable && corner) expect(w.lastSave).toBe(end>0?'glove':'blocker')
    }
  })
}
