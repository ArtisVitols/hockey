import { expect,test,vi } from 'vitest'
import {GOAL} from '../config'
import {World} from './world'

test.each([-1,1])('mesh impact follows a scoring puck at end %i',dir=>{
  const w=new World()
  const net=vi.fn()
  const goal=vi.fn()
  w.puck.onMesh=net
  w.onGoal=goal
  w.placePuck(dir*(GOAL.lineX-0.1),0.38)
  w.puck.vel.x=dir*32
  for(let n=0;n<100;n++) w.step(1/120)
  expect(goal).toHaveBeenCalledOnce()
  expect(net).toHaveBeenCalledOnce()
  const [x,y,z]=net.mock.calls[0]!
  expect(Math.hypot(x-dir*(GOAL.lineX+GOAL.depth),y,z-0.38)).toBeLessThan(0.25)
})
