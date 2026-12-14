import {expect,test} from 'vitest'
import {GameSession} from '../game/session'
import {DIFFICULTIES} from './skaterBrain'

for(const team of [0,1] as const){
  test('carry remains committed until pressure or timeout, team '+team,()=>{
    for(const pressure of [false,true]){
      const game=new GameSession(13,DIFFICULTIES.medium!)
      const {world,teams,match}=game
      const coach=game.brains[team]
      const a=match.attackDirOf(team)
      const carrier=teams[team][0]!
      const outlet=teams[team][1]!
      const opponent=teams[1-team]![0]!
      for(const b of world.skaters) b.pos.set(-a*27,0,10)
      carrier.pos.set(-a*18,0,1)
      world.placePuck(-a*17,1)
      world.possession.owner=carrier
      coach.update(1/120,true,null)
      const intent=world.intents.get(carrier)!
      expect(intent.moveX*a).toBeGreaterThan(0)
      expect(intent.moveZ).toBeGreaterThan(0)
      outlet.pos.set(-a*10,0,-6)
      for(let tick=0;tick<20;tick++){
        coach.update(1/120,true,null)
        expect(world.passTarget).toBeNull()
        expect(intent.moveZ).toBeGreaterThan(0)
      }
      if(pressure) opponent.pos.set(-a*19,0,2)
      coach.update(1/120,true,null)
      expect(world.passTarget===outlet).toBe(pressure)
      for(let tick=0;tick<24;tick++) coach.update(1/120,true,null)
      expect(world.passTarget===outlet).toBe(true)
      expect(world.passStats.attempts).toBe(1)
    }
  })

  test('two attackers face independent pressure and lane protection, team '+team,()=>{
    for(let n=0;n<10;n++){
      const game=new GameSession(n+1,DIFFICULTIES.medium!)
      const {world,teams,match}=game
      const coach=game.brains[team]
      const end=match.defendsOf(team)
      const side=n%2?-1:1
      const attack=teams[1-team]!
      const carrier=attack[0]!,receiver=attack[1]!
      const near=teams[team][3]!,support=teams[team][4]!
      for(const b of world.skaters) b.pos.set(-end*12,0,0)
      carrier.pos.set(end*(18+n*0.25),0,side*6)
      receiver.pos.set(end*24,0,-side*3)
      near.pos.set(end*21,0,side*4)
      support.pos.set(end*22,0,-side*3)
      world.placePuck(carrier.pos.x,carrier.pos.z)
      world.possession.owner=carrier
      coach.update(1/120,true,null)
      expect(coach.challenger===near).toBe(true)
      expect(coach.slotGuard===support).toBe(true)
      const gap=world.intents.get(near)!, lane=world.intents.get(support)!
      expect(gap.moveZ*side).toBeGreaterThan(0)
      expect(lane.moveX*end).toBeGreaterThan(0)
      expect(lane.moveZ*side).toBeGreaterThan(0)
      expect(lane.sprint).toBe(false)
    }
  })
}
