import { expect,test } from 'vitest'
import { GOAL, PUCK, RINK } from '../config'
import { World } from './world'

const speeds = [0.1,0.25,0.5,...Array.from({length:45},(_,i)=>i+1)]
const step = 1/120
for (const kind of ['post','bar','board','mesh','body','blade','pad','clear']) {
  test('direct approach '+kind,()=>{
    for (const dir of [-1,1]) for (const speed of speeds) for (const offset of [0,0.25,0.5,0.75]) {
      const w=new World(1)
      const p=w.puck
      let goals=0
      w.onGoal=()=>goals++
      const frame=GOAL.postRadius+PUCK.radius
      let surface=GOAL.lineX-frame
      let z=kind==='post'?GOAL.width/2:0
      if(kind==='board') {surface=RINK.halfLength-PUCK.radius; z=3}
      if(kind==='mesh') {surface=GOAL.lineX+GOAL.depth-PUCK.radius}
      if(kind==='clear') surface=GOAL.lineX+PUCK.radius
      if(['body','blade','pad'].includes(kind)) {
        const body=w.addSkater(18*dir,0)
        body.heading=dir>0?Math.PI:0
        if(kind==='body') body.heading=Math.PI/2
        surface=18-0.235-PUCK.radius
        if(kind==='blade') surface=18-1.05-0.11
        if(kind==='pad'){
          w.blockers.add(body)
          w.pads.add(body)
          surface=18-0.06-0.18
          z=0.48
        }
      }
      w.placePuck(dir*(surface-offset*step*speed),z)
      if(kind==='bar') p.pos.y=GOAL.height
      p.vel.x=dir*speed
      w.step(step)
      const id=[kind,dir,speed,offset].join('/')
      if(goals !== Number(kind==='clear')) throw Error('Goal mismatch '+id)
      if(kind!=='clear' && p.vel.x*dir>=0) throw Error('No rebound '+id)
      if(Math.abs(p.vel.x)>speed+1e-6) throw Error('Energy gain '+id)
    }
  })
}

test('post contacts at 0, 30, 60 and 88 degrees and analytic clearances',()=>{
  let missed=0,falseHits=0
  const w=new World(1)
  const p=w.puck
  let contacts=0
  p.onPost=()=>contacts++
  const radius=GOAL.postRadius+PUCK.radius
  for(const side of [-1,1]) for(const height of [PUCK.height/2,0.3,1.05]) {
    for(const angle of [0,30,60,88]) for(const speed of speeds) for(const offset of [0,0.25,0.5,0.75]){
      const normal=angle*Math.PI/180
      const x=GOAL.lineX-radius*Math.cos(normal)-offset*step*speed
      for(const clear of [false,true]){
        const gap=clear?radius+0.001:radius*Math.sin(normal)
        w.placePuck(x*side,GOAL.width/2+gap)
        p.pos.y=height
        p.vel.x=side*speed
        contacts=0
        w.step(step)
        if(!clear && !contacts) missed++
        if(clear && contacts) falseHits++
        if(Math.hypot(p.vel.x,p.vel.z)>speed+1e-6) throw Error('unpowered acceleration')
      }
    }
  }
  expect({missed,falseHits}).toEqual({missed:0,falseHits:0})
})

for(const kind of ['board','mesh','bar']) {
  test(kind+' oblique impacts at both ends across the height envelope',()=>{
    const p=new World(1).puck
    const heights=kind==='bar'?[GOAL.height-0.01,GOAL.height+0.01]:
      [PUCK.height/2,0.3,1.05,GOAL.height-0.01,...(kind==='board'?[GOAL.height+0.01]:[])]
    let hits=0
    p.onPost=()=>hits++
    for(const dir of [-1,1]) for(const height of heights) for(const angle of [0,30,60,88]){
      const normal=Math.cos(angle*Math.PI/180)
      const tangent=Math.sin(angle*Math.PI/180)
      const surface=kind==='board'?RINK.halfLength-PUCK.radius:
        kind==='mesh'?GOAL.lineX+GOAL.depth-PUCK.radius:
        GOAL.lineX-Math.sqrt((GOAL.postRadius+PUCK.radius)**2-(height-GOAL.height)**2)
      for(const speed of speeds) for(const offset of [0,0.25,0.5,0.75]){
        const travel=step*offset*speed
        p.pos.set(dir*(surface-normal*travel),height,(kind==='board'?3:0)-tangent*travel)
        p.vel.set(dir*normal*speed,0,tangent*speed)
        // A slow tangent below the bar can fall clear before reaching it.
        // Compare closest approach on the gravity-adjusted free trajectory.
        let expected=0
        if(kind==='bar'){
          const steps=Math.max(1,Math.ceil(speed*step/0.04))
          let x=dir*p.pos.x-GOAL.lineX, y=height-GOAL.height
          for(let j=1;j<=steps;j++){
            const dx=normal*speed*step/steps, dy=-9.81*j*(step/steps)**2
            const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy)))
            if(t>0 && Math.hypot(x+t*dx,y+t*dy)<=GOAL.postRadius+PUCK.radius) expected=1
            x+=dx
            y+=dy
          }
        }
        hits=0
        p.step(step)
        const id=[kind,dir,height,angle,speed,offset].join('/')
        if(kind==='bar'?hits!==expected:p.vel.x*dir>=0) throw Error('missed contact '+id)
        if(p.vel.length()>Math.hypot(speed,9.81*step)+1e-6) throw Error('energy gain '+id)
      }
    }
  })
}

for(const kind of ['body','blade','pad']){
  test(kind+' grazing contacts and vertical or lateral clearance',()=>{
    for(const dir of [-1,1]){
      const w=new World(1)
      const skater=w.addSkater(18*dir,0)
      skater.heading=kind==='body'?-Math.PI/2:dir>0?Math.PI:0
      w.teamOf.set(skater,1)
      if(kind==='pad'){
        w.blockers.add(skater)
        w.pads.add(skater)
      }
      const radius=kind==='body'?0.235+PUCK.radius:kind==='blade'?0.11:0.18
      const center=kind==='blade'?16.95:kind==='pad'?17.94:18
      const high=kind==='body'?1.55:kind==='blade'?0.1:0.3
      for(const height of [PUCK.height/2,0.28,1.05,GOAL.height-0.01,GOAL.height+0.01,1.6]){
        for(const angle of [0,30,60,88]) for(const speed of speeds) for(const offset of [0,0.25,0.5,0.75]){
          for(const clear of [false,true]){
            const a=angle*Math.PI/180
            const gap=clear?radius+0.001:radius*Math.sin(a)
            w.placePuck(dir*(center-radius*Math.cos(a)-speed*offset*step),gap+(kind==='pad'?0.48:0))
            const p=w.puck
            p.pos.y=height
            p.vel.x=dir*speed
            w.step(step)
            const id=[kind,dir,height,angle,speed,offset,clear].join('/')
            if((w.lastTouchTeam===1)!==(!clear && height<=high)) throw Error('contact mismatch '+id)
            if(Math.hypot(p.vel.x,p.vel.z)>speed+1e-6) throw Error('energy gain '+id)
          }
        }
      }
    }
  })
}
