import { expect,test } from 'vitest'
import { GameSession } from './session'
import { DIFFICULTIES } from '../ai/skaterBrain'

test.each([0,1] as const)('sixth skater for team %i',team=>{
  const g=new GameSession(12,DIFFICULTIES.medium!)
  const {world,match}=g
  for(let n=0;n<3;n++) {
    g.pull(team,true)
    g.pull(team,true)
    expect(g.teams[team]).toHaveLength(6)
    expect(new Set(world.skaters).size).toBe(12)
    expect(world.skaters).not.toContain(g.goalies[team])
    expect(world.blockers.has(g.goalies[team])).toBe(false)
    expect(world.skaters).toContain(g.extras[team])
    for(let i=0;i<320;i++) g.step(1/120)
    if(n===0) g.pull(team,false)
    if(n===1) {
      match.phase='play'
      match.clock=0
      match.step(1/120)
      match.step(4)
    }
    if(n===2) g.restart()
    expect(g.teams[team]).toHaveLength(5)
    expect(world.skaters).toHaveLength(12)
    expect(world.blockers.has(g.goalies[team])).toBe(true)
    expect(world.skaters).not.toContain(g.extras[team])
    expect(world.intents.size).toBe(12)
    expect(g.goalies[team].pos.x*match.defendsOf(team)).toBeGreaterThan(24)
  }
})

test('stoppage organizes the sixth skater and leaves the goalie on the bench',()=>{
  const g=new GameSession(12,DIFFICULTIES.medium!)
  g.pull(0,true)
  const bench=g.goalies[0].pos.clone()
  g.match.phase='goal'
  g.match.step(3)
  expect(g.goalies[0].pos).toEqual(bench)
  expect(g.extras[0].pos.x).toBeLessThan(-2)
  expect(g.world.skaters).toHaveLength(12)
})
