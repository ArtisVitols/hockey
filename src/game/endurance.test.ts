import {expect,test} from 'vitest'
import {GameSession} from './session'
import {DIFFICULTIES} from '../ai/skaterBrain'

// The same session stays alive across matches. This complements the real
// rendering and resource checks in T8, which require a separate device run.
const extended=import.meta.env.VITE_ENDURANCE==='1'
test('continuous seeded simulation across rematches',()=>{
  const game=new GameSession(43,DIFFICULTIES.hard!,extended?180:5)
  const {world,match}=game
  let finished=0
  let goals=0
  const interval=(extended?600:10)*120
  const ticks=interval*12
  for(let tick=1;tick<=ticks;tick++){
    game.step(1/120)
    if(!Number.isFinite(world.puck.pos.lengthSq()+world.puck.vel.lengthSq()+match.clock)){
      throw Error('Invalid puck or clock at '+tick)
    }
    for(const body of world.skaters){
      if(!Number.isFinite(body.pos.lengthSq()+body.vel.lengthSq()+body.heading+body.stickOffset)){
        throw Error('Invalid actor at '+tick)
      }
    }
    if(match.phase==='game_over'){
      const [a,b]=match.score
      expect(a).not.toEqual(b)
      expect(match.statistics().Goals).toEqual([a,b])
      goals+=a+b
      finished++
      game.restart()
      expect(world.intents.size).toBe(12)
      expect(world.blockers.size).toBe(2)
      expect(new Set(world.skaters).size).toBe(12)
      expect(match.ledger.periods).toHaveLength(0)
    }
    if(tick%interval===0){
      expect(world.intents.size).toBeLessThanOrEqual(12)
      expect(world.skaters.length).toBeLessThanOrEqual(12)
      console.log({tick,finished,goals,phase:match.phase,actors:world.skaters.length})
    }
  }
  expect(finished).toBeGreaterThanOrEqual(extended?10:1)
},extended?180000:10000)
