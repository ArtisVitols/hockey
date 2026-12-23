import { test, expect, vi } from 'vitest'
import { World } from '../physics/world'
import { GameSession } from './session'
import { DIFFICULTIES } from '../ai/skaterBrain'
import { GOAL } from '../config'

test.each([-1,1])('full crossing over multiple steps at end %i', side => {
  const w = new World()
  const goal = vi.fn()
  w.onGoal = goal
  w.placePuck(side * (GOAL.lineX - 0.003),0)
  w.puck.vel.x = side * 2
  w.step(1/120)
  expect(goal).not.toHaveBeenCalled()
  for(let i=0;i<20;i++) w.step(1/120)
  expect(goal).toHaveBeenCalledTimes(1)
})

test('fast puck rebounds from the post', () => {
  const w = new World()
  w.placePuck(GOAL.lineX - 0.15,GOAL.width/2)
  w.puck.vel.x = 36
  w.step(1/120)
  expect(w.puck.vel.x).toBeLessThan(0)
})

test.each(Object.keys(DIFFICULTIES))('seeded league %s', level => {
  const tally = {goals:0,Shots:0,Passes:0,Completed:0,Saves:0,Hits:0,finished:0,play:0,loose:0,flight:0,entries:0,offside:0,icing:0,cover:0,net:0,OT:0,SO:0}
  const count = Number(import.meta.env.VITE_GAMES ?? 1)
  const period = Number(import.meta.env.VITE_PERIOD ?? (count>1?30:5))
  for(let seed=1;seed<=count;seed++) {
    const session = new GameSession(seed, DIFFICULTIES[level]!,period)
    const { world:w, match:m } = session
    m.onEvent = ({type})=>{
      if(type==='offside'||type==='icing'||type==='cover'||type==='net') tally[type]++
    }
    w.onAction = kind=>{ if (kind in tally) tally[kind as keyof typeof tally]++ }
    for(let i=0;i<(period>30?period*8:count>1?600:45)*120 && m.phase!=='game_over';i++){
      const playing=m.phase==='play' && !m.shootout
      if(playing) {
        tally.play+=1/120
        if(w.passTarget) tally.flight+=1/120
        else if(!w.possession.owner) tally.loose+=1/120
      }
      session.step(1/120)
      if (playing && w.lastTouchTeam!==null) {
        const a=m.attackDirOf(w.lastTouchTeam)
        if(w.puck.prevPos.x*a<=8.83 && w.puck.pos.x*a>8.83) tally.entries++
      }
      if(!Number.isFinite(w.puck.pos.lengthSq()+w.puck.vel.lengthSq())) throw Error('Invalid puck seed '+seed)
      for (const body of w.skaters) {
        if(!Number.isFinite(body.pos.lengthSq()+body.vel.lengthSq()+body.heading)) throw Error('Invalid skater seed '+seed)
      }
    }
    if(m.isOvertime()) tally.OT++
    if(m.shootout) tally.SO++
    if(count>1 && m.phase!=='game_over') console.error('unfinished seed',level,seed)
    tally.goals+=m.score[0]+m.score[1]
    if(m.phase==='game_over') tally.finished++
    m.restart()
    expect(m.score).toEqual([0,0])
  }
  console.log(level,JSON.stringify(tally))
  if(count>1) expect(tally.finished).toBe(count)
  if(count>=100) {
    expect(tally.Passes).toBeGreaterThanOrEqual(500)
    expect(tally.Completed/tally.Passes).toBeGreaterThanOrEqual(0.75)
  }
},180000)

test.each(['wrist','slap'])('%s shot scores once into an open net', kind => {
  const w = new World()
  const shooter = w.addSkater(19,0)
  w.teamOf.set(shooter,0)
  w.placePuck(20,0)
  w.possession.owner = shooter
  const goal = vi.fn()
  w.onGoal = goal
  if (kind === 'wrist') w.wristShot(shooter, GOAL.lineX,0)
  else w.shoot(shooter,GOAL.lineX,0,1)
  for(let i=0;i<80;i++) w.step(1/120)
  expect(goal).toHaveBeenCalledTimes(1)
})

test('low shot meets extended butterfly pad', () => {
  const w = new World()
  const goalie = w.addSkater(25.5,0)
  const shooter = w.addSkater(19,0.56)
  w.teamOf.set(shooter,0)
  w.teamOf.set(goalie,1)
  w.blockers.add(goalie)
  w.pads.add(goalie)
  w.placePuck(20,0.56)
  w.possession.owner = shooter
  const action = vi.fn()
  w.onAction = action
  w.wristShot(shooter,GOAL.lineX,0.56)
  for(let i=0;i<40;i++) w.step(1/120)
  expect(action).toHaveBeenCalledWith('Saves',1,goalie)
})

test('coincident skaters separate without invalid velocities', () => {
  const w = new World()
  const a = w.addSkater(3,3)
  const b = w.addSkater(3,3)
  w.step(1/120)
  expect(a.pos.distanceTo(b.pos)).toBeCloseTo(0.84)
})
