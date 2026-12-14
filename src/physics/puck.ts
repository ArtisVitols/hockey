import { Vector3 } from 'three'
import { PUCK, GOAL } from '../config'
import { boardsSDF, boardsNormal, insideNet } from './geometry'

const GRAVITY = 9.81
const ICE_BOUNCE = 0.45

// 2.5D puck: slides on the ice plane, can be lifted by shots, bounces off
// boards, goal posts, and the ice.
export class Puck {
  readonly pos = new Vector3(0, PUCK.height / 2, 0)
  readonly prevPos = new Vector3(0, PUCK.height / 2, 0)
  readonly vel = new Vector3()
  onBoardHit: ((speed: number, x: number, z: number) => void) | null = null

  onMesh?: (x:number,y:number,z:number,speed:number)=>void
  onPost?: () => void

  step(dt: number): void {
    // Limit travel near goal frames so fast shots cannot skip a post.
    const distance = this.vel.length() * dt
    const n = Math.abs(Math.abs(this.pos.x) - GOAL.lineX) < distance + 0.15
      ? Math.max(1, Math.ceil(distance / 0.04)) : 1
    const { x, y, z } = this.pos
    for (let i = 0; i < n; i++) this.integrate(dt / n)
    this.prevPos.set(x, y, z)
  }

  private integrate(dt: number): void {
    this.prevPos.copy(this.pos)

    const airborne = this.pos.y > PUCK.height / 2 + 0.001

    // ice friction only while sliding on the surface
    if (!airborne) {
      const speed = Math.hypot(this.vel.x, this.vel.z)
      if (speed > 0) {
        const scale = Math.max(0, speed - PUCK.friction * dt) / speed
        this.vel.x *= scale
        this.vel.z *= scale
      }
    }

    this.vel.y -= GRAVITY * dt
    this.pos.addScaledVector(this.vel, dt)

    // ice plane
    if (this.pos.y < PUCK.height / 2) {
      this.pos.y = PUCK.height / 2
      if (this.vel.y < 0) this.vel.y = -this.vel.y * ICE_BOUNCE
      if (Math.abs(this.vel.y) < 0.4) this.vel.y = 0
    }

    // Sweep each cylinder in its perpendicular plane. A shallow graze
    // can enter and leave the tube even within one integration substep.
    if (Math.abs(Math.abs(this.pos.x)-GOAL.lineX)<0.15) {
      const px=Math.sign(this.pos.x)*GOAL.lineX
      if (Math.abs(this.pos.z)<=GOAL.width/2) this.frameContact(px,GOAL.height,'y',dt)
      if (this.pos.y<GOAL.height && Math.abs(this.pos.z)>GOAL.width/2-0.15) {
        this.frameContact(px,Math.sign(this.pos.z)*GOAL.width/2,'z',dt)
      }
    }

    // netting: the frame only admits the puck through the mouth; side, top
    // and back netting are solid from outside. Inside, heavy damping makes
    // pucks die in the net.
    for (const side of [-1, 1] as const) {
      const p = this.pos
      const q = this.prevPos
      let inNow = insideNet(side, p.x, p.y, p.z)
      const inPrev = insideNet(side, q.x, q.y, q.z)
      if (inPrev && !inNow && p.y >= GOAL.height && p.x * side > GOAL.lineX) {
        // rising inside the cage: the top mesh holds it
        p.y = GOAL.height - 0.02
        this.vel.y = Math.min(0, this.vel.y)
        inNow = insideNet(side, p.x, p.y, p.z)
      }
      if (inPrev && !inNow && p.x * side > GOAL.lineX && p.y < GOAL.height) {
        // a hard shot stepped clean through the back/side mesh in one tick:
        // the netting holds it (clamped below)
        inNow = true
      }
      if (inNow && !inPrev) {
        const viaMouth = q.x * side <= GOAL.lineX && Math.abs(q.z) < GOAL.width / 2 && q.y < GOAL.height
        if (!viaMouth) {
          if (q.y >= GOAL.height) {
            // landed on the top netting
            p.y = GOAL.height
            this.vel.y = Math.max(0, -this.vel.y * 0.2)
          } else if (Math.abs(q.z) >= GOAL.width / 2) {
            p.z = q.z
            this.vel.z *= -0.25
          } else {
            p.x = q.x
            this.vel.x *= -0.25
          }
          continue
        }
      }
      if (inNow) {
        const damp = Math.max(0, 1 - 8 * dt)
        this.vel.multiplyScalar(damp)
        // keep it inside the back/side netting
        const backX = GOAL.lineX + GOAL.depth - PUCK.radius
        if (p.x * side > backX) {
          p.x = side * backX
          if (side*this.vel.x>1) this.onMesh?.(p.x,p.y,p.z,this.vel.length())
          this.vel.x *= -0.2
        }
        const sideZ = GOAL.width / 2 - PUCK.radius
        if (Math.abs(p.z) > sideZ) {
          p.z = Math.sign(p.z) * sideZ
          if (Math.sign(p.z)*this.vel.z>1) this.onMesh?.(p.x,p.y,p.z,this.vel.length())
          this.vel.z *= -0.2
        }
      } else if (this.onNetTop(side)) {
        // resting on the top mesh: netting grabs the puck
        if (this.vel.y < 0) {
          p.y = GOAL.height
          this.vel.y = 0
        }
        this.vel.x *= Math.max(0, 1 - 6 * dt)
        this.vel.z *= Math.max(0, 1 - 6 * dt)
      }
    }

    // boards
    const sd = boardsSDF(this.pos.x, this.pos.z)
    if (sd > -PUCK.radius) {
      const { nx, nz } = boardsNormal(this.pos.x, this.pos.z)
      const push = sd + PUCK.radius
      this.pos.x += nx * push
      this.pos.z += nz * push
      const vn = this.vel.x * nx + this.vel.z * nz
      if (vn < 0) {
        const tx = this.vel.x - vn * nx
        const tz = this.vel.z - vn * nz
        this.vel.x = tx * PUCK.tangentialDamping - vn * nx * PUCK.boardRestitution
        this.vel.z = tz * PUCK.tangentialDamping - vn * nz * PUCK.boardRestitution
        if (-vn > 2.5) this.onBoardHit?.(-vn, this.pos.x, this.pos.z)
      }
    }
  }

  private frameContact(cx:number,cy:number,axis:'y'|'z',dt:number) {
    const radius=GOAL.postRadius+PUCK.radius
    const x=this.prevPos.x-cx, y=this.prevPos[axis]-cy
    const dx=this.pos.x-this.prevPos.x, dy=this.pos[axis]-this.prevPos[axis]
    const approach=x*dx+y*dy
    const speed2=dx*dx+dy*dy
    if(approach>=0 || speed2<1e-14) return
    const disc=approach*approach-speed2*(x*x+y*y-radius*radius)
    if(disc<0) return
    const t=Math.max(0,(-approach-Math.sqrt(disc))/speed2)
    if(t>1) return
    const length=Math.hypot(x+t*dx,y+t*dy)
    if(length<1e-9) return
    const nx=(x+t*dx)/length, ny=(y+t*dy)/length
    const vn=this.vel.x*nx+this.vel[axis]*ny
    if(vn>=0) return
    this.vel.x-=1.8*vn*nx
    this.vel[axis]-=1.8*vn*ny
    this.pos.x=cx+radius*nx+this.vel.x*dt*(1-t)
    this.pos[axis]=cy+radius*ny+this.vel[axis]*dt*(1-t)
    this.onPost?.()
  }

  // puck sitting on the top netting of goal `side` (out of reach: whistle)
  onNetTop(side: 1 | -1): boolean {
    const ax = this.pos.x * side
    return (
      ax > GOAL.lineX &&
      ax < GOAL.lineX + GOAL.depth &&
      Math.abs(this.pos.z) < GOAL.width / 2 &&
      this.pos.y >= GOAL.height - 0.01 &&
      this.pos.y < GOAL.height + 0.05
    )
  }

  shootToward(target: Vector3, power: number): void {
    const dx = target.x - this.pos.x
    const dz = target.z - this.pos.z
    const len = Math.hypot(dx, dz)
    if (len < 1e-4) return
    const speed = Math.min(PUCK.maxSpeed, power)
    this.vel.x = (dx / len) * speed
    this.vel.z = (dz / len) * speed
  }
}
