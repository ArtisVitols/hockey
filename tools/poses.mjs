import {openGame,check} from './smoke.mjs'
const {browser,page}=await openGame(480,360)
try{
  await page.goto('http://localhost:5173/src/players/playerVisual.ts')
  const rows=await page.evaluate(async()=>{
    const {PlayerVisual}=await import('/src/players/playerVisual.ts')
    const {SkaterBody}=await import('/src/physics/skaterBody.ts')
    const base=document.createElement('base')
    base.href='/'
    document.head.append(base)
    const {loadPlayerModel}=await import('/src/core/assets.ts')
    const model=await loadPlayerModel()
    if(!model) throw Error('model load failed')
    const rows=[]
    for(const asset of [model,null]) for(const goalie of [false,true]){
      const player=new PlayerVisual({jersey:0x0044cc,pants:0x333333,accent:0xffffff,skin:0xaa8844},goalie,asset)
      const body=new SkaterBody()
      const pose=()=>Object.values(player.rig.bones).map(info=>info.bone.quaternion.toArray().map(n=>n.toFixed(5)).join(',')).join('/')
      const frames=n=>{
        for(let i=0;i<n;i++){
          player.sync(body,1,1/60,body.pos)
          player.group.updateMatrixWorld()
          player.group.traverse(o=>{
            if(!o.matrixWorld.elements.every(Number.isFinite)) throw Error('nonfinite '+o.name)
          })
        }
        return pose()
      }
      const stances=new Set()
      for(const motion of ['stride','backskate','shuffle','crossover','pivot','glide','sprint','stop']){
        player.anim.reset()
        body.motion=motion
        body.vel.set(motion==='sprint'?10:4,0,0)
        body.braking=motion==='stop'
        stances.add(frames(motion==='stop'?6:31))
      }
      body.braking=false
      body.motion='stride'
      const releases=[]
      for(const shot of ['wrist','snap','slap','backhand','oneTimer','pass']){
        player.anim.reset()
        frames(60)
        const before=frames(1)
        player.anim.reset()
        frames(60)
        player.anim.playShot(shot)
        releases.push(frames(1)!==before)
      }
      for(const action of ['receive','playPoke','playCheck','playButterfly','playStumble']){
        player.anim[action]()
        frames(45)
      }
      const recovery=frames(120)!==frames(12)
      // with no time passing every bone, the stick and the body must hold still
      player.anim.playShot('slap')
      frames(8)
      const still=()=>{
        player.sync(body,1,0,body.pos)
        player.group.updateMatrixWorld(true)
        const m=[]
        player.group.traverse(o=>m.push(...o.matrixWorld.elements))
        return m
      }
      const first=still()
      for(let i=0;i<200;i++) still()
      const drift=Math.max(...still().map((n,i)=>Math.abs(n-first[i])))
      rows.push({rig:asset?'model':'fallback',goalie,states:stances.size,releases,recovery,drift})
    }
    return rows
  })
  for(const row of rows) check('skeleton motion',row.states===8 && row.releases.every(Boolean) && row.recovery && row.drift===0,row)
} finally {await browser.close()}
