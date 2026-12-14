// CPU projection checks only. T7 hardware capture and M1 remain separate.
import {createServer} from 'vite'
import {Vector3} from 'three'
import assert from 'node:assert/strict'
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'})
try {
  const load=path=>server.ssrLoadModule('/src/'+path+'.ts')
  const {GameSession}=await load('game/session')
  const {PlayerSwitcher}=await load('input/switching')
  const {DIFFICULTIES}=await load('ai/skaterBrain')
  const {CAMERA_MODES,FollowCamera}=await load('render/followCamera')
  globalThis.window={innerWidth:1280,innerHeight:720}
  const point=new Vector3()
  const views=CAMERA_MODES.flatMap(mode=>[16/9,16/10,4/3].map(aspect=>{
    const rig=new FollowCamera()
    rig.mode=mode
    rig.camera.aspect=aspect
    rig.camera.updateProjectionMatrix()
    return {rig,stats:{mode,aspect,samples:0,player:0,puck:0,receiver:0,passes:0,demo:0,demoPuck:0}}
  }))
  const cases={positive:0,negative:0,faceoff:0,goal:0,longPass:0,breakaway:0,scramble:0,switches:0,transitions:0}
  const game=new GameSession(43,DIFFICULTIES.hard,180)
  const {match,world}=game
  const picker=new PlayerSwitcher(game.teams[0],()=>match.defendsOf(0))
  const visible=(p,camera)=>{
    point.copy(p).project(camera)
    return Math.abs(point.x)<=0.9 && Math.abs(point.y)<=0.9 && Math.abs(point.z)<1
  }
  let demo=false
  for(let tick=0;tick<120*1800 && match.phase!=='game_over';tick++){
    const prev=picker.current
    if(!game.teams[0].includes(prev)) picker.reset()
    const body=picker.update(world,1/120,false)
    game.step(1/120)
    if(prev!==body) cases.switches++
    if(tick%2) continue
    if(tick && tick%1800===0){demo=!demo;cases.transitions++}
    const {puck,passTarget,skaters}=world
    const owner=world.possession.owner
    const side=match.defendsOf(0)
    const live=match.phase==='play'
    const followPlayer=!demo && skaters.includes(body)
    if(match.phase==='goal') cases.goal++
    if(match.phase==='faceoff') cases.faceoff++
    if(live){
      cases[side===1?'positive':'negative']++
      if(passTarget && passTarget.pos.distanceTo(puck.pos)>10) cases.longPass++
      const team=world.teamOf.get(owner)
      if(owner && team!==undefined && !world.blockers.has(owner)){
        const sign=match.attackDirOf(team)
        if(owner.pos.x*sign>9 && !skaters.some(b=>!world.blockers.has(b) &&
            world.teamOf.get(b)!==team && (b.pos.x-owner.pos.x)*sign>0)) cases.breakaway++
      }
      if(Math.abs(puck.pos.x)>21 && Math.abs(puck.pos.z)<5 &&
          skaters.filter(b=>b.pos.distanceTo(puck.pos)<3).length>=3) cases.scramble++
    }
    for(const {rig,stats} of views){
      rig.update(1/60,followPlayer?body.pos:puck.pos,puck.pos,side,puck.vel,passTarget?.pos)
      rig.camera.updateMatrixWorld()
      if(!live) continue
      if(!followPlayer){
        stats.demo++
        if(visible(puck.pos,rig.camera)) stats.demoPuck++
        continue
      }
      stats.samples++
      if(visible(body.pos,rig.camera)) stats.player++
      if(visible(puck.pos,rig.camera)) stats.puck++
      if(passTarget){
        stats.passes++
        if(visible(passTarget.pos,rig.camera)) stats.receiver++
      }
    }
  }
  console.log(JSON.stringify({cases,phase:match.phase,score:match.score}))
  assert.equal(match.phase,'game_over')
  assert.ok(Object.values(cases).every(n=>n>0))
  for(const {stats:s} of views){
    console.log(JSON.stringify(s))
    assert.ok(s.samples>10000 && s.demo>10000 && s.passes>100)
    assert.ok(s.puck/s.samples>=0.99 && s.player/s.samples>=0.95 && s.demoPuck/s.demo>=0.99)
  }
} finally {await server.close()}
