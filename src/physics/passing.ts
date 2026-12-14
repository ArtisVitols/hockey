import { PUCK,RINK } from '../config'
import { boardsNormal,boardsSDF,collideCircleWithNets } from './geometry'
import type { SkaterBody } from './skaterBody'

export type PassStyle = 'direct' | 'bank' | 'saucer'

export function planPass(px:number,pz:number,receiver:SkaterBody,style:PassStyle) {
  const end = {x:receiver.pos.x,z:receiver.pos.z}
  const wall = (pz+end.z < 0 ? -1 : 1)*(RINK.halfWidth-PUCK.radius)
  let flight=0, speed=0, x=0, z=0
  for(let n=0;n<5;n++) {
    end.x=receiver.pos.x+receiver.vel.x*flight
    end.z=receiver.pos.z+receiver.vel.z*flight
    const excess=boardsSDF(end.x,end.z)+0.45
    if(excess>0){
      const {nx,nz}=boardsNormal(end.x,end.z)
      end.x+=excess*nx
      end.z+=excess*nz
    }
    collideCircleWithNets(end,{x:0,z:0},0.45)
    x=end.x
    z=end.z
    const dist=Math.hypot(x-px,z-pz)
    speed=Math.min(17,8+dist*0.6)
    flight=dist/Math.max(6,speed-PUCK.friction*dist/speed/2)
    if(style==='bank'){
      // Compensate for greater damping normal to the wall.
      const outward=Math.abs(wall-pz)
      const inward=Math.abs(wall-z)*PUCK.tangentialDamping/PUCK.boardRestitution
      const ratio=outward/(outward+inward)
      const bounce=px+(x-px)*ratio
      if(Math.abs(bounce)<RINK.halfLength-RINK.cornerRadius && ratio>0.01){
        speed=18
        x=bounce
        z=wall
        flight=Math.hypot(x-px,z-pz)/speed*(1+(1/ratio-1)/PUCK.tangentialDamping)
      }
    }
  }
  const lift=style==='saucer' ? Math.min(3.1,4.905*flight) : 0
  return {x,z,end,flight,speed,lift}
}
