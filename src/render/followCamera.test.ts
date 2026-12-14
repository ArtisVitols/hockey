import { test,expect,vi } from 'vitest'
import { Vector3 } from 'three'
import { FollowCamera,CAMERA_MODES } from './followCamera'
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
      return {rig,aspect,puck:0,player:0}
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
        if(!live) continue
        for(const target of ['player','puck'] as const){
          v.copy(target==='player'?body.pos:puck.pos).project(rig.camera)
          if(Math.abs(v.x)<=0.9 && Math.abs(v.y)<=0.9 && Math.abs(v.z)<1) row[target]++
        }
      }
    }
    expect(samples).toBeGreaterThan(5000)
    for(const {rig,aspect,puck,player} of rigs){
      console.log(rig.mode,aspect,puck/samples,player/samples)
      expect.soft(puck/samples).toBeGreaterThanOrEqual(0.99)
      expect.soft(player/samples).toBeGreaterThanOrEqual(0.95)
    }
  } finally {vi.unstubAllGlobals()}
},30000)
