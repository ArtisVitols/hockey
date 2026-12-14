import { ShotBuffer } from '../input/release'
import { emptyIntent } from '../input/intent'
import { expect,test } from 'vitest'
import { boardsSDF } from './geometry'
import { World } from './world'

for(const side of [-1,1]) {
  test.each(['bank','saucer','direct'] as const)('pass '+side+' %s',type=>{
    const w=new World(5)
    const a=w.addSkater(0,8*side), b=w.addSkater(12*side,8*side)
    w.teamOf.set(a,0)
    w.teamOf.set(b,0)
    w.placePuck(0,8*side)
    w.possession.owner=a
    const hits:number[]=[]
    w.puck.onBoardHit=(_,x,z)=>hits.push(z)
    if(type==='saucer'){
      const d=w.addSkater(6*side,9.05*side)
      d.heading=-side*Math.PI/2
      w.teamOf.set(d,1)
    }
    w.passTo(a,b,type)
    let apex=0
    for(let n=0;n<440 && !w.possession.owner;n++){
      w.step(1/120)
      apex=Math.max(apex,w.puck.pos.y)
    }
    expect(w.possession.owner).toBe(b)
    expect(hits.length).toBe(type==='bank'?1:0)
    if(type==='bank') expect(Math.sign(hits[0]!)).toBe(side)
    if(type==='saucer') expect(apex).toBeGreaterThan(0.15)
    expect(w.puck.pos.y).toBeLessThan(0.25)
  })
  test('lead stays in rounded rink '+side,()=>{
    const w=new World()
    const a=w.addSkater(0,0),b=w.addSkater(24*side,10)
    b.vel.set(7*side,0,6)
    w.possession.owner=a
    w.passTo(a,b)
    const {x,z}=w.passEndpoint!
    expect(boardsSDF(x,z)).toBeLessThan(-0.4)
  })
}

for(const side of [-1,1]){
  test('interception cancels the queued reception at end '+side,()=>{
    const w=new World(22)
    const a=w.addSkater(0,0),b=w.addSkater(10*side,0),d=w.addSkater(3*side,0)
    w.teamOf.set(a,0)
    w.teamOf.set(b,0)
    w.teamOf.set(d,1)
    w.placePuck(0,0)
    w.possession.owner=a
    w.passTo(a,b)
    const queue=new ShotBuffer()
    queue.arm(b,26*side,0)
    for(let n=0;n<28 && w.passTarget;n++){
      w.step(1/120)
      queue.step(1/120,w,true)
    }
    expect(w.passStats.intercepted).toBe(1)
    expect(w.passTarget).toBeNull()
    // A later unrelated pickup inside the original window must not fire.
    w.received=b
    w.possession.owner=b
    expect(queue.step(1/120,w,true)).toBeNull()
    expect(w.lastShot).toBeUndefined()
  })
  test('lead crosses moving receiver route at end '+side,()=>{
    const w=new World(19)
    const a=w.addSkater(0,0),b=w.addSkater(10*side,0)
    w.teamOf.set(a,0)
    w.teamOf.set(b,0)
    w.placePuck(0,0)
    w.possession.owner=a
    b.vel.z=side*4.1
    w.intents.set(b,{...emptyIntent(),moveZ:side*0.5})
    w.passTo(a,b)
    expect(w.passEndpoint!.z*side).toBeGreaterThan(2)
    for(let n=0;n<130 && !w.possession.owner;n++) w.step(1/120)
    expect(w.possession.owner===b).toBe(true)
    expect(w.passStats.completed).toBe(1)
  })
}
