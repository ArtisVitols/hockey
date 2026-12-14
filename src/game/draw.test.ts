import {expect,test} from 'vitest'
import {GameSession} from './session'
import {DIFFICULTIES} from '../ai/skaterBrain'

test.each(['early','late','tied','left','right'])('draw timing %s',scenario=>{
  const g=new GameSession(1,DIFFICULTIES.medium!)
  const {match:m,world:w}=g
  m.step(1.21)
  if(scenario==='early') m.attemptDraw(0,1)
  m.step(0.55)
  if(scenario==='tied') m.attemptDraw(1,-1)
  if(scenario!=='late') m.attemptDraw(0,scenario==='left'?-1:1)
  m.step(0.15)
  expect(m.phase).toBe('play')
  m.attemptDraw(0,1)
  expect(Math.sign(w.puck.vel.z)).toBe(scenario==='left'?-1:scenario==='right'?1:0)
})

test('AI takes one attempt per team',()=>{
  const g=new GameSession(11,DIFFICULTIES.medium!)
  for(let i=0;i<300;i++) g.step(1/120)
  expect(g.match.drawAttempts).toEqual([1,1])
})
