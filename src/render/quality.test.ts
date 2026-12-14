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
  controller.choose('Medium')
  for(let i=0;i<600;i++) controller.frame(0.05)
  expect(changes.at(-1)?.level).toBe('Medium')
})
