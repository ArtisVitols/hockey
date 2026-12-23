import { test,expect,vi } from 'vitest'
import { Vector3 } from 'three'
import { CAMERA_MODES,CEILING,DISTANCE,FollowCamera,readDistances } from './followCamera'
import { BANK_Y } from './lighting'
import { GameSession } from '../game/session'
import { DIFFICULTIES } from '../ai/skaterBrain'

test('puck and player framing at nine camera and aspect combinations',()=>{
  vi.stubGlobal('window',{innerWidth:1280,innerHeight:720})
  try {
    const rigs=CAMERA_MODES.flatMap(mode=>[16/9,16/10,4/3].map(aspect=>{
      const rig=new FollowCamera()
      rig.mode=mode
      rig.camera.aspect=aspect
      rig.camera.updateProjectionMatrix()
      return {rig,aspect,puck:0,player:0,top:0,lens:0}
    }))
    const g=new GameSession(13,DIFFICULTIES.medium!,30)
    const v=new Vector3()
    let samples=0
    for(let i=0;i<24000 && g.match.phase!=='game_over';i++){
      g.step(1/120)
      if(i%2) continue
      const live=g.match.phase==='play'
      if(live) samples++
      const {puck}=g.world
      const body=g.teams[0][0]!
      for(const row of rigs){
        const {rig}=row
        rig.update(1/60,body.pos,puck.pos,g.match.defendsOf(0),puck.vel)
        rig.camera.updateMatrixWorld()
        row.top=Math.max(row.top,rig.camera.position.y)
        if(!live) continue
        row.lens+=rig.camera.fov
        for(const target of ['player','puck'] as const){
          v.copy(target==='player'?body.pos:puck.pos).project(rig.camera)
          if(Math.abs(v.x)<=0.9 && Math.abs(v.y)<=0.9 && Math.abs(v.z)<1) row[target]++
        }
      }
    }
    expect(samples).toBeGreaterThan(5000)
    for(const {rig,aspect,puck,player,top,lens} of rigs){
      console.log(rig.mode,aspect,puck/samples,player/samples,top,lens/samples)
      expect.soft(top).toBeLessThanOrEqual(CEILING+1e-6)
      expect.soft(puck/samples).toBeGreaterThanOrEqual(0.99)
      expect.soft(player/samples).toBeGreaterThanOrEqual(0.95)
    }
  } finally {vi.unstubAllGlobals()}
},30000)

test('quick changes of direction and jumps of play do not jerk the camera',()=>{
  vi.stubGlobal('window',{innerWidth:1280,innerHeight:720})
  try {
    for(const mode of CAMERA_MODES){
      const rig=new FollowCamera()
      rig.mode=mode
      const skater=new Vector3(0,0,0),puck=new Vector3(0,0,0),velocity=new Vector3()
      rig.update(4,skater,puck,1)
      const last=rig.camera.position.clone(),step=new Vector3(),before=new Vector3()
      const run=(seconds:number,move:(t:number)=>void)=>{
        let jolt=0,least=Infinity,most=-Infinity
        for(let i=0;i<seconds*60;i++){
          move(i/60)
          rig.update(1/60,skater,puck,1,velocity)
          step.subVectors(rig.camera.position,last).multiplyScalar(60)
          last.copy(rig.camera.position)
          jolt=Math.max(jolt,before.distanceTo(step))
          before.copy(step)
          const along=mode==='vertical'?last.z:last.x
          least=Math.min(least,along)
          most=Math.max(most,along)
        }
        return {jolt,sway:most-least}
      }
      // stickhandling: a metre either way, turning round three times a second
      const deke=run(4,t=>{
        puck.x=puck.z=Math.sin(t*Math.PI*3)
        velocity.x=velocity.z=3*Math.PI*Math.cos(t*Math.PI*3)
      })
      expect(deke.sway).toBeLessThan(0.4)
      // the player switches to a team mate nine metres away
      expect(run(2,()=>{ skater.set(-8,0,4) }).jolt).toBeLessThan(6)
      // a hard pass comes straight back off the boards
      const pass=run(1.6,t=>{
        velocity.set(0,0,t<0.6?18:-18)
        puck.z=t<0.6?t*18:Math.max(-8,10.8-(t-0.6)*18)
      })
      expect(pass.jolt).toBeLessThan(8)
    }
  } finally {vi.unstubAllGlobals()}
})

test('the camera stays below the lamps at every distance, farther shows more',()=>{
  vi.stubGlobal('window',{innerWidth:1280,innerHeight:720})
  try {
    expect(CEILING).toBeLessThan(BANK_Y-1)
    for(const mode of CAMERA_MODES){
      let before=0
      for(const own of [DISTANCE.least,1,1.3,DISTANCE.most]){
        const rig=new FollowCamera()
        rig.mode=mode
        rig.distance[mode]=own
        // the puck is far away from the player: the widest picture of a match
        rig.update(4,new Vector3(-22,0,-9),new Vector3(22,0,9),1)
        expect(rig.camera.position.y).toBeLessThanOrEqual(CEILING+1e-6)
        rig.update(4,new Vector3(),new Vector3(1,0,0),1)
        expect(rig.camera.position.y).toBeLessThanOrEqual(CEILING+1e-6)
        const shown=rig.camera.position.y*Math.tan(rig.camera.fov*Math.PI/360)
        expect(shown).toBeGreaterThan(before*1.1)
        before=shown
      }
    }
  } finally {vi.unstubAllGlobals()}
})

test('saved camera distances are checked one by one',()=>{
  expect(readDistances('{"vertical":1.4,"close":9,"broadcast":"x"}')).toEqual({broadcast:1,close:1,vertical:1.4})
  for(const raw of [null,'{bad','null','7']) expect(readDistances(raw)).toEqual({broadcast:1,close:1,vertical:1})
})
