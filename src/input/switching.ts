import type { SkaterBody } from '../physics/skaterBody'
import type { World } from '../physics/world'

const MANUAL_PIN = 1.5
const AUTO_PIN = 1
const HYSTERESIS = 0.55

// Project both trajectories. A skater already moving the wrong way has to
// brake before challenging. Avoid abandoning the slot for marginal gains.
function cost(s: SkaterBody, world: World, defend: number) {
  if (s.stunTimer > 0) return Infinity
  const { pos, vel } = world.puck
  const lead = Math.min(0.35, Math.hypot(pos.x-s.pos.x,pos.z-s.pos.z)/18 + 0.08)
  const dx = pos.x - s.pos.x + (vel.x - s.vel.x) * lead
  const dz = pos.z - s.pos.z + (vel.z - s.vel.z) * lead
  const behind = defend && pos.x * defend > 8 && (s.pos.x - pos.x)*defend < -1
  return Math.hypot(dx,dz) + (behind ? 2 : 0)
}

export class PlayerSwitcher {
  current: SkaterBody
  private pinTimer = 0
  private manual = false

  constructor(private team: SkaterBody[], private defendsOf?: () => number) {
    this.current = team[0]!
  }

  reset() {
    this.pinTimer = 0
    this.manual = false
    this.current = this.team[0]!
    return this.current
  }

  update(world: World, dt = 0, steering = false): SkaterBody {
    this.pinTimer = Math.max(0, this.pinTimer - dt)
    const owner = world.possession.owner
    if (owner && this.team.includes(owner)) {
      this.pinTimer = 0
      return this.current = owner
    }
    const pinned = this.pinTimer > 1e-8 && this.current.stunTimer <= 0
    if (pinned && this.manual) return this.current
    const target = world.passTarget
    if (target && this.team.includes(target) && target.stunTimer <= 0) return this.current = target
    return pinned || (steering && this.current.stunTimer <= 0) ? this.current : this.choose(world, false)
  }

  requestSwitch(world: World): SkaterBody {
    return this.choose(world, true)
  }

  private choose(world: World, manual: boolean) {
    const defend = this.defendsOf?.() ?? 0
    let best = this.current
    let score = manual ? Infinity : cost(best, world, defend) * HYSTERESIS
    for (const body of this.team) {
      if (body === this.current) continue
      const candidate = cost(body, world, defend)
      if (candidate < score) {
        best = body
        score = candidate
      }
    }
    if (best !== this.current) {
      this.current = best
      this.manual = manual
      this.pinTimer = manual ? MANUAL_PIN : AUTO_PIN
    }
    return this.current
  }
}
