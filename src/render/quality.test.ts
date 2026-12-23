import {expect,test} from 'vitest'
import { QualityControl } from './quality'

test('auto lowers load and recovers with a five second minimum dwell',()=>{
  let t=0
  const changes:{at:number,level:string}[]=[]
  const controller=new QualityControl((_,level)=>changes.push({at:t,level}))
  controller.choose('Auto')
  for(let i=0;i<600;i++) controller.frame(0.05),t+=0.05
  expect(changes.at(-1)?.level).toBe('Low')
  for(let i=0;i<6000;i++) controller.frame(0.01),t+=0.01
  expect(changes.at(-1)?.level).toBe('High')
  for(let i=1;i<changes.length;i++) expect(changes[i]!.at-changes[i-1]!.at).toBeGreaterThanOrEqual(5)
  controller.choose('Ultra')
  for(let i=0;i<600;i++) controller.frame(0.05)
  expect(changes.at(-1)?.level).toBe('Ultra')
  controller.choose('Medium')
  for(let i=0;i<600;i++) controller.frame(0.05)
  expect(changes.at(-1)?.level).toBe('Medium')
})

test('auto does not bounce between a level that is too slow and one that is fast',()=>{
  const levels:string[]=[]
  const controller=new QualityControl((_,level)=>levels.push(level))
  controller.choose('Auto')
  // this machine runs Medium at 70 fps and High at 30 fps
  for(let t=0;t<600;){
    const dt=levels.at(-1)==='High'?1/30:1/70
    controller.frame(dt)
    t+=dt
  }
  expect(levels.at(-1)).toBe('Medium')
  // tries of High back off: after 5 s, then 20, 40, 80, 160 and 320 s apart
  expect(levels.filter(l=>l==='High').length).toBeLessThanOrEqual(6)
})
