import {expect,test} from 'vitest'
import { GameSession } from '../game/session'
import { DIFFICULTIES } from './skaterBrain'

test('defensive reaction median falls with difficulty',()=>{
  const medians=[]
  for(const tier of ['easy','medium','hard']){
    const times=[]
    for(let n=1;n<=20;n++){
      const g=new GameSession(n,DIFFICULTIES[tier]!)
      const w=g.world
      w.possession.owner=g.teams[0][0]!
      let tick=0
      while(w.possession.owner && tick<120) {
        g.brains[1].update(1/120,true,null)
        tick++
      }
      expect(tick).toBeLessThan(120)
      times.push(tick)
    }
    medians.push(times.sort((a,b)=>a-b)[10]!)
  }
  console.log({medians})
  expect(medians[0]!).toBeGreaterThan(medians[1]!)
  expect(medians[1]!).toBeGreaterThan(medians[2]!)
})

test('final minute high-slot opportunities under different scorelines',()=>{
  let more=0
  for(let n=1;n<=20;n++){
    const shots=[-1,0,1].map(lead=>{
      const g=new GameSession(n,DIFFICULTIES.medium!)
      const {world:w,match:m}=g
      m.phase='play'
      m.period=3
      m.clock=20+n
      m.score[0]=1+lead
      m.score[1]=1
      const a=g.teams[0][0]!
      a.pos.set(16+n*0.14,0,n%2?1:-1)
      w.placePuck(a.pos.x+1,a.pos.z)
      w.possession.owner=a
      g.step(1/120)
      // Decide on the first tick. Count only decisions that actually
      // release by the end of the longest legal wind-up (0.24 s).
      const committed=!!w.preparingShot(a)
      expect(m.ledger.totals.Shots[0]).toBe(0)
      for(let tick=1;tick<29;tick++) g.step(1/120)
      expect(m.ledger.totals.Shots[0]).toBe(Number(committed))
      return m.ledger.totals.Shots[0]
    })
    if(shots[0]!>shots[2]!) more++
  }
  console.log({more})
  expect(more).toBeGreaterThanOrEqual(15)
})

if(import.meta.env.VITE_BALANCE==='1') test('100 side-balanced matches',()=>{
  let wins=0
  for(let seed=1;seed<=50;seed++) for(const hard of [0,1] as const){
    const g=new GameSession(seed,DIFFICULTIES.easy!,30)
    g.brains[hard].diff=DIFFICULTIES.hard!
    const m=g.match
    for(let tick=0;tick<72000 && m.phase!=='game_over';tick++) g.step(1/120)
    expect(m.phase,'seed '+seed+' side '+hard).toBe('game_over')
    if(m.score[hard]>m.score[1-hard]!) wins++
  }
  console.log({wins})
  expect(wins).toBeGreaterThan(55)
},180000)
