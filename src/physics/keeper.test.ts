import {expect,test} from 'vitest'
import {World} from './world'
import {GOAL} from '../config'
import {GoalieBrain} from '../ai/goalieBrain'
import {emptyIntent} from '../input/intent'

for(const end of [-1,1] as const) {
  test('stationary contact regions and clear corners at end '+end,()=>{
    const cases=[
      ['stick',0,0.06],['pad',0.23,0.23],['torso',0,0.77],['glove',-0.42,0.78],
      ['blocker',0.42,0.78],['goal',0.74,0.47],['goal',-0.74,1.02],['miss',1.3,0.45],
    ] as const
    for(const [kind,z,height] of cases){
      const w=new World(14)
      const g=w.addSkater(end*25.6,0)
      const shooter=w.addSkater(end*21,0)
      w.teamOf.set(g,1)
      w.teamOf.set(shooter,0)
      w.blockers.add(g)
      g.heading=end===1?Math.PI:0
      w.placePuck(22*end,end*z)
      w.possession.owner=shooter
      w.shoot(shooter,GOAL.lineX*end,end*z,1)
      w.puck.pos.y=height
      w.puck.vel.y=0.5
      let goals=0,saves=0
      w.onGoal=()=>goals++
      w.onAction=action=>{ if(action==='Saves') saves++ }
      for(let n=0;n<32;n++) w.step(1/120)
      const result=goals?'goal':saves?w.lastSave:'miss'
      expect(result,kind).toBe(kind)
      expect(goals+saves).toBeLessThanOrEqual(1)
    }
  })
  test('unpressured keeper finds legal outlet at end '+end,()=>{
    const w=new World(2)
    const goalie=w.addSkater(25.6*end,0)
    goalie.heading=end===1?Math.PI:0
    const mate=w.addSkater(16*end,4)
    w.teamOf.set(goalie,1)
    w.teamOf.set(mate,1)
    w.intents.set(goalie,emptyIntent())
    w.blockers.add(goalie)
    const brain=new GoalieBrain(goalie,w,()=>end)
    w.placePuck(24.6*end,0)
    w.possession.owner=goalie
    for(let n=0;n<200 && w.possession.owner!==mate;n++){
      brain.update(1/120,true)
      w.step(1/120)
    }
    expect(w.passStats.completed).toBe(1)
    expect(w.possession.owner).toBe(mate)
  })
}

test.each([-1,1])('standing shoulder remains solid up to 1.18m at end %i',end=>{
  const w=new World(1)
  const keeper=w.addSkater(25*end,0)
  w.teamOf.set(keeper,1)
  w.blockers.add(keeper)
  keeper.heading=end>0?Math.PI:0
  for(const height of [1.16,1.19]){
    w.placePuck(24.6*end,0)
    w.puck.pos.y=height
    w.puck.vel.x=20*end
    w.step(1/120)
    expect(w.lastTouchTeam).toBe(height<1.18?1:null)
  }
})
