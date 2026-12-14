import {test,expect} from 'vitest'
import {FrameTrace} from './frameTrace'

test('frame trace preserves slow frames, reports overflow and resets on drain',()=>{
  const trace=new FrameTrace(2)
  trace.record(16,1,100,0)
  trace.record(500,3,200,0.25)
  trace.record(15,1,100,0.25)
  expect(trace.drain()).toEqual({samples:[16,1,100,0,500,3,200,0.25],overflow:true})
  expect(trace.drain()).toEqual({samples:[],overflow:false})
})
