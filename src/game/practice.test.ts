import { expect,test } from 'vitest'
import { GameSession } from './session'
import { DIFFICULTIES } from '../ai/skaterBrain'
import { drills, type Drill } from './practice'

test.each(Object.keys(drills) as Drill[])('repeatable %s layout and exhibition return', drill => {
  const s = new GameSession(13, DIFFICULTIES.medium!)
  const {world} = s
  const snapshot = () => JSON.stringify([world.skaters.map(b=>[b.pos,b.vel,b.heading]),world.puck.pos,
    world.possession.owner?.pos,world.blockers.size,s.match.phase,s.match.score,s.match.clock])
  const original = snapshot()
  s.drill = drill
  for (let i=0;i<10;i++) {
    s.layout = i
    s.restart()
    const expected = snapshot()
    for (let j=0;j<10;j++) {
      world.wristShot(s.teams[0][0]!,26.5,0.7)
      for (let tick=0;tick<60;tick++) s.step(1/120)
      s.restart()
      expect(snapshot()).toBe(expected)
    }
  }
  s.drill = null
  s.restart()
  expect(snapshot()).toBe(original)
})
