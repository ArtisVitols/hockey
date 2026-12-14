import type { Puck } from './puck'
import type { SkaterBody } from './skaterBody'
import { PUCK } from '../config'

const PICKUP_RANGE = 1.0
// receivers can corral firm passes; only genuine shots stay uncatchable
const PICKUP_MAX_REL_SPEED = 19
const STICK_REACH = 1.05 // stick point ahead of the skater
const RELEASE_COOLDOWN = 0.35

// Stick-puck leash: while owned, the puck is spring-driven to a point ahead
// of the skater; pickups need proximity and a manageable closing speed.
type Control = 'free' | 'receiving' | 'controlled' | 'contested' | 'protected' | 'released'

export class Possession {
  state: Control = 'free'
  onChange?: (state: Control) => void

  private transition(state: Control) {
    if (this.state === state) return
    this.state = state
    this.onChange?.(state)
  }

  constructor(private random: () => number, private teams: ReadonlyMap<SkaterBody,0|1>) {}
  owner: SkaterBody | null = null
  drawAdvantage: SkaterBody | null = null
  private cooldown = 0

  update(dt: number, puck: Puck, skaters: SkaterBody[], passTarget: SkaterBody | null = null, protect = false): void {
    this.cooldown = Math.max(0, this.cooldown - dt)

    if (this.owner) {
      const o = this.owner
      if (Math.hypot(o.pos.x - puck.pos.x, o.pos.z - puck.pos.z) > 2.4) {
        this.release(0.12)
        return
      }
      const team = this.teams.get(o)
      let pressure: SkaterBody | undefined
      let nearest = 1.8 ** 2
      for (const skater of skaters) {
        if (skater === o || skater.stunTimer > 0) continue
        const distance = skater.pos.distanceToSquared(o.pos)
        if (distance >= nearest || this.teams.get(skater) === team) continue
        pressure = skater
        nearest = distance
      }
      const shield = protect && pressure
      this.transition(shield ? 'protected' : pressure ? 'contested' : 'controlled')
      // Pull the blade across the body away from the approaching stick.
      const side = shield ? Math.sign(Math.sin(o.heading) * (shield.pos.x - o.pos.x)
        - Math.cos(o.heading) * (shield.pos.z - o.pos.z)) : 0
      const angle = o.stickHeading + side * 0.85
      const sx = o.pos.x + Math.cos(angle) * STICK_REACH
      const sz = o.pos.z + Math.sin(angle) * STICK_REACH
      // critically-damped pull toward the stick point
      const k = 24
      this.puckToStick(puck, sx, sz, k, dt)
      return
    }

    this.transition('free')
    if (this.cooldown > 0 || puck.pos.y > 0.25) return
    // nearest eligible skater wins; random jitter breaks faceoff ties fairly
    let best: SkaterBody | null = null
    let bestD = Infinity
    for (const s of skaters) {
      if (s.stunTimer > 0) continue
      // the intended pass receiver gets soft hands: bigger reach, higher
      // tolerated closing speed, and priority over incidental bystanders
      const isTarget = s === passTarget
      const range = isTarget ? 1.9 : PICKUP_RANGE
      const maxRel = isTarget ? 24 : PICKUP_MAX_REL_SPEED
      const dx = puck.pos.x - s.pos.x
      const dz = puck.pos.z - s.pos.z
      const d = Math.hypot(dx, dz)
      if (d > range + PUCK.radius) continue
      const relX = puck.vel.x - s.vel.x
      const relZ = puck.vel.z - s.vel.z
      if (Math.hypot(relX, relZ) > maxRel) continue
      const scored = d - (s === this.drawAdvantage ? 0.12 : 0) + (this.random() - 0.5) * 0.3 - (isTarget ? 1.5 : 0)
      if (scored < bestD) {
        bestD = scored
        best = s
      }
    }
    this.drawAdvantage = null
    if (best) {
      this.owner = best
      this.transition('receiving')
    }
  }

  release(cooldown = RELEASE_COOLDOWN): void {
    if (this.owner) this.transition('released')
    this.owner = null
    this.cooldown = cooldown
  }

  private puckToStick(puck: Puck, sx: number, sz: number, k: number, dt: number): void {
    const dx = sx - puck.pos.x
    const dz = sz - puck.pos.z
    const blend = 1 - Math.exp(-65 * dt)
    puck.vel.x += (dx * k - puck.vel.x) * blend
    puck.vel.z += (dz * k - puck.vel.z) * blend
    // cap so the puck can't teleport through walls
    const sp = Math.hypot(puck.vel.x, puck.vel.z)
    const cap = 18
    if (sp > cap) {
      puck.vel.x *= cap / sp
      puck.vel.z *= cap / sp
    }
  }
}
