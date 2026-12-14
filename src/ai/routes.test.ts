import {expect,test} from 'vitest'
import { RandomStream } from '../core/random'
import { GameSession } from '../game/session'
import { decideCarrier,DIFFICULTIES } from './skaterBrain'

test('outlet, weak side, shot, rebound and reset decisions over 20 mirrored seeds',()=>{
  const counts={outlet:0,weak:0,shot:0,rebound:0,reset:0}
  for(let n=1;n<=20;n++){
    const g=new GameSession(n,DIFFICULTIES.medium!)
    const team=n%2?0:1
    const a=g.match.attackDirOf(team)
    const w=g.world
    const rand=new RandomStream(n*37+team).next
    const line=g.teams[team]
    const carrier=line[0]!, open=line[1]!, marked=line[2]!
    const defender=g.teams[1-team]![0]!
    const decide=(state:'breakout'|'offense')=>decideCarrier(carrier,'C',state,[marked,open],[defender],a,DIFFICULTIES.medium!,rand)
    carrier.pos.set(-18*a,0,1)
    open.pos.set(-10*a,0,-6)
    marked.pos.set(-7*a,0,6)
    defender.pos.copy(marked.pos)
    const outlet=decide('breakout')
    if(outlet.kind==='pass' && outlet.to===open) counts.outlet++
    carrier.pos.set(16*a,0,7)
    open.pos.set(20*a,0,-3)
    marked.pos.set(15*a,0,8)
    defender.pos.copy(marked.pos)
    const weak=decide('offense')
    if(weak.kind==='pass' && weak.to===open) counts.weak++
    open.pos.copy(marked.pos)
    const reset=decide('offense')
    if(reset.kind==='carry' && reset.tx*a<16) counts.reset++
    carrier.pos.set(21*a,0,rand()*3-1.5)
    if(decide('offense').kind==='shoot') counts.shot++
    w.placePuck(24*a,1)
    w.puck.vel.x=-4*a
    open.pos.set(22*a,0,1)
    g.brains[team].update(1/120,true,null)
    if(g.brains[team].challenger===open && w.intents.get(open)!.moveX*a>0) counts.rebound++
  }
  console.log(counts)
  for(const count of Object.values(counts)) expect(count).toBeGreaterThanOrEqual(15)
})
