import { expect,test } from 'vitest'
import { GameSession } from './session'
import { DIFFICULTIES } from '../ai/skaterBrain'
import { Shootout } from './shootout'

test('early clinch, third round and paired sudden death',()=>{
  const early=new Shootout()
  for (const goal of [true,false,true]) expect(early.record(goal)).toBeNull()
  expect(early.record(false)).toBe(0)
  const late=new Shootout()
  for(let n=0;n<6;n++) expect(late.record(true)).toBeNull()
  expect(late.record(false)).toBeNull()
  expect(late.record(true)).toBe(1)
})
function tied(){
  const game=new GameSession(1,DIFFICULTIES.medium!,60)
  const m=game.match
  m.period=3
  m.phase='play'
  m.clock=0
  m.step(1/120)
  m.step(4)
  expect(m.period).toBe(4)
  expect(game.world.skaters).toHaveLength(8)
  return game
}
test('first OT goal decides winner and rematch restores both lines',()=>{
  const g=tied()
  g.match.phase='play'
  g.world.onGoal!({side:-1})
  g.match.step(3)
  expect(g.match.phase).toBe('game_over')
  expect(g.match.score).toEqual([1,0])
  g.restart()
  expect(g.teams.map(t=>t.length)).toEqual([5,5])
  expect(g.world.skaters).toHaveLength(12)
})
test('real AI attempts resolve a scoreless overtime',()=>{
  const g=tied()
  for(let i=0;i<400;i++) g.step(1/120)
  g.match.clock=0
  for(let i=0;i<120*180 && g.match.phase!=='game_over';i++) g.step(1/120)
  expect(g.match.phase).toBe('game_over')
  expect(g.match.shootout?.attempts).toBeGreaterThanOrEqual(4)
  expect(g.match.period).toBe(4)
  expect(g.match.score[0]+g.match.score[1]).toBe(1)
  const rows=g.match.statistics()
  expect(rows.Goals).toEqual(g.match.score)
  expect(rows["SO decision"]).toEqual(g.match.score)
  expect(rows.Shootout).toEqual(g.match.shootout!.goals)
  g.restart()
  expect(g.match.shootout).toBeNull()
  expect(g.match.score).toEqual([0,0])
})

test('standalone shootout resolves and exits to a clean full roster',()=>{
  const game=new GameSession(13,DIFFICULTIES.medium!)
  game.match.beginShootout()
  for(let n=0;n<120*240 && game.match.phase!=='game_over';n++) game.step(1/120)
  expect(game.match.phase).toBe('game_over')
  expect(game.world.skaters).toHaveLength(2)
  expect(game.match.shootout!.attempts).toBeGreaterThanOrEqual(4)
  expect(game.match.ledger.totals.Shots).toEqual([0,0])
  game.restart()
  expect(game.world.skaters).toHaveLength(12)
  expect(game.match.shootout).toBeNull()
  expect(game.match.period).toBe(1)
})

test('only the on-ice keeper can block during each attempt',()=>{
  const game=new GameSession(13,DIFFICULTIES.medium!)
  game.match.beginShootout()
  let attempts=0
  for(let n=0;n<120*240 && game.match.phase!=='game_over';n++){
    game.step(1/120)
    if(game.match.phase==='play' && game.match.shootout!.attempts===attempts){
      const team=game.match.shootout!.team
      expect([...game.world.blockers]).toEqual([game.goalies[1-team]])
      expect(game.world.skaters).toContain(game.goalies[1-team])
      attempts++
    }
  }
  expect(attempts).toBeGreaterThanOrEqual(4)
  game.restart()
  expect(game.world.blockers.size).toBe(2)
})
