import { test, expect } from 'vitest'
import { GameSession } from './session'
import { DIFFICULTIES } from '../ai/skaterBrain'

function drill() {
  const s = new GameSession(7, DIFFICULTIES.medium!)
  const { world, match } = s
  while (match.phase !== 'play') s.step(1/120)
  for (const [i,b] of world.skaters.entries()) b.pos.set(i,0,9)
  const shooter = s.teams[0][0]!
  shooter.pos.set(14,0,0)
  world.placePuck(15,0)
  world.possession.owner = shooter
  return { ...s, shooter, totals:match.ledger.totals }
}

test.each(['goal','save','block','miss','deflection'])('one shot ledger for %s', outcome => {
  const { world, match, shooter, teams, goalies, totals } = drill()
  if (outcome === 'save') goalies[1].pos.set(25.6,0,0)
  if (outcome === 'block') teams[1][1]!.pos.set(20,0,0)
  if (outcome === 'deflection') teams[0][1]!.pos.set(20,0,0.2)
  world.wristShot(shooter,26.5,outcome === 'miss' ? 3 : 0)
  for(let i=0;i<100;i++) world.step(1/120)
  expect(totals.Shots).toEqual([1,0])
  if (outcome === 'goal') {
    expect(totals.Goals).toEqual([1,0])
    expect(match.score).toEqual([1,0])
  }
  if (outcome === 'save') expect(totals.Saves).toEqual([0,1])
  if (outcome === 'block') expect(totals.Blocks).toEqual([0,1])
  if (outcome === 'miss') expect(totals.Misses).toEqual([1,0])
  if (outcome === 'deflection') expect(totals.Deflections).toEqual([1,0])
  expect(match.ledger.summary(1)['On target']![0]).toBe(totals.Goals[0]+totals.Saves[1])
})

test.each(['Completed','Recoveries','Interceptions','Clearances'] as const)('pass outcome %s', kind => {
  const {world,teams,shooter,totals,match} = drill()
  const target = teams[0][1]!
  if (kind==='Clearances') world.pass(shooter,20,0)
  else {
    target.pos.set(24,0,0)
    if (kind==='Recoveries') teams[0][2]!.pos.set(20,0,0)
    if (kind==='Interceptions') teams[1][2]!.pos.set(20,0,0)
    world.passTo(shooter,target)
  }
  for (let i=0;i<90;i++) world.step(1/120)
  expect(totals[kind][kind==='Interceptions'?1:0]).toBe(1)
  expect(world.passStats.completed).toBe(totals.Completed[0])
  expect(world.passStats.attempts).toBe(totals.Passes[0])
  match.restart()
  expect(world.passStats.attempts).toBe(0)
  expect(totals[kind]).toEqual([0,0])
})

test('cover under pressure whistles once at the defensive dot', () => {
  const {world,match,goalies,teams,keepers} = drill()
  const g = goalies[0]
  g.pos.set(-25.5,0,0.3)
  world.placePuck(-25.4,0.3)
  world.possession.owner = g
  teams[1][0]!.pos.set(-24,0,0)
  const events: string[] = []
  match.onEvent = e => events.push(e.type)
  for (let tick=0;tick<120;tick++) keepers[0].update(1/120,match.phase==='play')
  expect(events).toEqual(['cover'])
  expect(match.phase).toBe('stoppage')
  match.step(2)
  expect(world.puck.pos.x).toBeCloseTo(-19.8)
  expect(world.puck.pos.z).toBeCloseTo(7)
})

test('keeper cutting off a wide shot does not inflate saves',()=>{
  const {world,shooter,goalies,totals}=drill()
  goalies[1].pos.set(25.6,0,1.2)
  world.wristShot(shooter,26.5,1.3)
  for(let n=0;n<100;n++) world.step(1/120)
  expect(totals.Saves).toEqual([0,0])
  expect(totals.Misses).toEqual([1,0])
})

test('defensive deflection does not become an own goal, a controlled clearance can',()=>{
  for(const own of [false,true]){
    const {world,match,shooter}=drill()
    world.wristShot(shooter,own?-26.5:26.5,0)
    // An incidental touch changes icing attribution but not who released the shot.
    if(!own) world.lastTouchTeam=1
    world.onGoal!({side:own?-1:1})
    world.onGoal!({side:own?-1:1})
    const stats=match.statistics()
    expect(stats['Own goals']).toEqual([Number(own),0])
    expect(stats.Goals).toEqual(own?[0,1]:[1,0])
    expect(stats['On target']).toEqual([Number(!own),0])
  }
})

test('draw credited once on first control even with repeated possession changes',()=>{
  const {match}=drill()
  expect(match.ledger.awaitingDraw).toBe(true)
  match.ledger.control(1,1/120)
  match.ledger.control(0,1/120)
  match.ledger.control(1,1/120)
  expect(match.statistics().Faceoffs).toEqual([0,1])
})
