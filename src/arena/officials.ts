import { Vector3 } from 'three'
import { RINK } from '../config'
import { boardsSDF, boardsNormal } from '../physics/geometry'
import { SkaterBody } from '../physics/skaterBody'

const SPEED = 8.2 // the players' cruising speed
const ACCEL = 9
const TURN = 5
const ROOM = 1.8 // distance officials keep from players and the puck

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

// One referee and two linesmen (the IIHF three-official system). They are for
// show only: they are not part of the simulated world, so they never touch the
// puck, a player or the rules.
export class Officials {
  readonly bodies = [new SkaterBody(), new SkaterBody(), new SkaterBody()]
  private side = -1
  private goal = new Vector3()

  constructor() { this.reset() }

  // positions for an opening faceoff at `puck`
  reset(puck: { x: number, z: number } = { x: 0, z: 0 }): void {
    this.bodies.forEach((body, i) => {
      this.aim(i, puck, i === 2)
      body.pos.copy(this.goal)
      body.prevPos.copy(body.pos)
      body.vel.set(0, 0, 0)
      body.heading = Math.atan2(puck.z - body.pos.z, puck.x - body.pos.x)
      body.motion = 'glide'
    })
  }

  update(dt: number, puck: { x: number, z: number }, skaters: readonly SkaterBody[], faceoff: boolean): void {
    if (dt <= 0) return
    // the referee works the side away from the puck, changing over only when clear
    if (puck.z * this.side > 4) this.side = -this.side
    // the linesman closest to the dot drops the puck
    const dropper = faceoff ? 1 + Number(this.gap(2, puck) < this.gap(1, puck)) : -1
    this.bodies.forEach((body, i) => {
      this.aim(i, puck, i === dropper)
      this.skate(dt, body, puck, skaters, i === dropper)
    })
  }

  private gap(i: number, p: { x: number, z: number }) {
    return Math.hypot(this.bodies[i]!.pos.x - p.x, this.bodies[i]!.pos.z - p.z)
  }

  private aim(i: number, puck: { x: number, z: number }, dropping: boolean): void {
    if (dropping) this.goal.set(puck.x, 0, puck.z - 1.05)
    else if (i === 0) this.goal.set(clamp(puck.x - Math.sign(puck.x) * 4.5, -23, 23), 0, this.side * 11.6)
    else {
      // each holds a blue line and drifts with the play
      const half = i === 1 ? -1 : 1
      const lean = clamp((puck.x * half - RINK.blueLineFromCenter) * 0.35, -4.5, 2.5)
      this.goal.set(half * (RINK.blueLineFromCenter + lean), 0, half * 13.4)
    }
  }

  private skate(dt: number, body: SkaterBody, puck: { x: number, z: number }, skaters: readonly SkaterBody[], dropping: boolean): void {
    body.prevPos.copy(body.pos)
    let wx = (this.goal.x - body.pos.x) * 1.5
    let wz = (this.goal.z - body.pos.z) * 1.5
    if (!dropping) {
      const avoid = (x: number, z: number) => {
        const dx = body.pos.x - x
        const dz = body.pos.z - z
        const d = Math.hypot(dx, dz)
        if (d >= ROOM || d < 1e-4) return
        const push = (ROOM - d) * 7 / d
        wx += dx * push
        wz += dz * push
      }
      for (const s of skaters) avoid(s.pos.x, s.pos.z)
      avoid(puck.x, puck.z)
    }
    const want = Math.hypot(wx, wz)
    if (want > SPEED) { wx *= SPEED / want; wz *= SPEED / want }
    if (want < 0.35) wx = wz = 0
    const ax = wx - body.vel.x
    const az = wz - body.vel.z
    const change = Math.hypot(ax, az)
    const k = change > ACCEL * dt ? ACCEL * dt / change : 1
    body.vel.x += ax * k
    body.vel.z += az * k
    body.pos.x += body.vel.x * dt
    body.pos.z += body.vel.z * dt
    const out = boardsSDF(body.pos.x, body.pos.z) + 0.7
    if (out > 0) {
      const { nx, nz } = boardsNormal(body.pos.x, body.pos.z)
      body.pos.x += nx * out
      body.pos.z += nz * out
    }
    // face the play: skate backwards when moving away from the puck
    const speed = Math.hypot(body.vel.x, body.vel.z)
    const toPuck = Math.atan2(puck.z - body.pos.z, puck.x - body.pos.x)
    const course = Math.atan2(body.vel.z, body.vel.x)
    const away = Math.abs(wrap(course - toPuck)) > 1.9
    const facing = speed < 1 ? toPuck : away ? course + Math.PI : course
    body.heading = wrap(body.heading + clamp(wrap(facing - body.heading), -TURN * dt, TURN * dt))
    body.motion = speed < 1 ? 'glide' : away ? 'backskate' : 'stride'
  }
}
