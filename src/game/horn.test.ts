import {expect,test} from 'vitest'
import {GOAL,PUCK} from '../config'
import {GameSession} from './session'
import {DIFFICULTIES} from '../ai/skaterBrain'

test.each([-1,1])('full crossing has to precede the horn at end %i',dir=>{
  for(const time of [0,0.001,0.007]) {
    const g=new GameSession(12,DIFFICULTIES.medium!)
    const {world:w,match:m}=g
    w.placePuck(dir*(GOAL.lineX+PUCK.radius-0.1),0)
    w.puck.vel.x=dir*24
    m.phase='play'
    m.clock=time
    g.step(1/120)
    expect(m.score[dir>0?0:1]).toBe(time===0.007?1:0)
    expect(m.phase).toBe(time===0.007?'goal':'period_end')
  }
})

test('shootout attempts stop integrating at eight seconds',()=>{
  for(const time of [0,0.001,0.007]) {
    const g=new GameSession(12,DIFFICULTIES.medium!)
    const {world:w,match:m}=g
    m.beginShootout()
    m.step(1.1)
    w.placePuck(GOAL.lineX+PUCK.radius-0.1,0.65)
    w.puck.vel.x=24
    m.clock=time
    g.step(1/120)
    expect(m.shootout!.attempts).toBe(1)
    expect(m.shootout!.goals[0]).toBe(Number(time===0.007))
  }
})
