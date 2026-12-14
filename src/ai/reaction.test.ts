import { expect,test } from 'vitest'
import { GameSession } from '../game/session'
import { DIFFICULTIES } from './skaterBrain'

test('a defender needs time to react to a new carrier',()=>{
  const g=new GameSession(1,DIFFICULTIES.medium!)
  const w=g.world
  w.possession.owner=g.teams[0][0]!
  g.brains[1].update(1/120,true,null)
  expect(w.possession.owner).toBe(g.teams[0][0])
  for(let i=0;i<60;i++) g.brains[1].update(1/120,true,null)
  expect(w.possession.owner).toBeNull()
})

test('AI release is prepared and interruptible before the puck leaves',()=>{
  const g=new GameSession(12,DIFFICULTIES.hard!)
  const {world:w,match:m}=g
  m.phase='play'
  const body=g.teams[0][0]!
  body.pos.set(23,0,0)
  w.placePuck(24,0)
  w.possession.owner=body
  g.step(1/120)
  expect(m.ledger.totals.Shots[0]).toBe(0)
  expect(w.possession.owner===body).toBe(true)
  body.stunTimer=0.5
  for(let n=0;n<40;n++) g.step(1/120)
  expect(m.ledger.totals.Shots[0]).toBe(0)
})
