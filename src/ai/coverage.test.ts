import {expect,test} from 'vitest'
import { GameSession } from '../game/session'
import { DIFFICULTIES } from './skaterBrain'
import { GOAL } from '../config'

test.each([false,true])('slot coverage and goal-side recovery, turnover=%s',turnover=>{
  let samples=0, covered=0, recoveries=0
  for(let n=0;n<20;n++){
    const team=n%2===0?0:1
    const g=new GameSession(n+1,DIFFICULTIES.medium!)
    const end=g.match.defendsOf(team)
    const side=n%4<2?1:-1
    const {world:w}=g
    const coach=g.brains[team]
    const carrier=g.teams[1-team]![0]!
    const skaters=g.teams[team]
    const x=turnover?15+n%4:22+n%3
    const z=side*(5+n%6)
    w.placePuck(end*x,z)
    carrier.pos.copy(w.puck.pos)
    w.possession.owner=carrier
    g.teams[1-team]![1]!.pos.set(end*(x+1),0,-side*3)
    skaters.forEach((b,i)=>b.pos.set(end*(turnover?9+i:16+2*i),0,(i-2)*side*2))
    for(let i=1;i<=360;i++){
      coach.update(1/120,true,null)
      for(const b of skaters) b.step(1/120,w.intents.get(b)!)
      if(i%12!==0) continue
      expect(coach.challenger).toBeDefined()
      expect(coach.slotGuard).toBeDefined()
      expect(coach.challenger).not.toBe(coach.slotGuard)
      const guard=coach.slotGuard!
      if(!turnover && i>=84){
        samples++
        if(Math.hypot(guard.pos.x-end*(GOAL.lineX-3),guard.pos.z)<4) covered++
      }
      if(i===360 && guard.pos.x*end>x) recoveries++
    }
  }
  console.log({turnover,samples,covered,recoveries})
  if(!turnover) expect(covered/samples).toBeGreaterThanOrEqual(0.9)
  expect(recoveries).toBeGreaterThanOrEqual(16)
})
