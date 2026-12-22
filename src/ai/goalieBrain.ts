import { GOAL, RINK } from '../config'
import type { World } from '../physics/world'
import type { SkaterBody } from '../physics/skaterBody'
import { pickOpenMate } from './targeting'
import { steerToward } from './steering'
import { DIFFICULTIES, type KeeperSkill } from './skaterBrain'

// Crease positioning: hold a point on the arc between the goal center and
// the puck, square to the shot. Butterfly when a fast puck closes in.
export class GoalieBrain {
  saveTriggered = false
  // false = pulled: skate to the bench and stay there (empty net)
  enabled = true
  skill: KeeperSkill = DIFFICULTIES.medium!.keeper
  private windup = 0
  private butterflyLatch = 0
  private holdTimer = 0
  private observed = 0
  private latency = 0
  onCover?: () => void

  private screened() {
    const { x, z } = this.goalie.pos
    const dx = this.world.puck.pos.x - x
    const dz = this.world.puck.pos.z - z
    const length2 = dx*dx + dz*dz
    if (length2 < 1) return false
    return this.world.skaters.some(body => {
      if (body === this.goalie) return false
      const t = ((body.pos.x-x)*dx + (body.pos.z-z)*dz) / length2
      return t > 0 && t < 0.9 && Math.hypot(body.pos.x-x-dx*t, body.pos.z-z-dz*t) < 0.45
    })
  }

  constructor(
    private goalie: SkaterBody,
    private world: World,
    private defendsOf: () => -1 | 1,
  ) {}

  reset() {
    this.enabled = true
    this.saveTriggered = false
    this.butterflyLatch = this.holdTimer = this.observed = this.latency = this.windup = 0
  }

  update(dt: number, playing: boolean): void {
    const intent = this.world.intents.get(this.goalie)
    if (!intent) return
    this.saveTriggered = false
    intent.crease = this.enabled
    intent.facing = undefined
    this.butterflyLatch = playing ? Math.max(0, this.butterflyLatch - dt) : 0
    this.world.pads.delete(this.goalie)
    this.world.drop.delete(this.goalie)
    if (this.butterflyLatch > 0.76) {
      this.world.pads.add(this.goalie)
      this.world.drop.set(this.goalie, Math.min(1, (1.2-this.butterflyLatch)/0.14))
    }

    const d = this.defendsOf()
    const goalX = d * GOAL.lineX
    const puck = this.world.puck

    if (!playing || !this.enabled) {
      this.observed = this.holdTimer = 0
      this.world.pads.delete(this.goalie)
    }
    if (!this.enabled) {
      // pulled: head for the bench gate at center ice
      steerToward(intent, this.goalie, d * 2.5, RINK.halfWidth - 1.4, true)
      return
    }

    intent.facing = Math.atan2(puck.pos.z - this.goalie.pos.z, puck.pos.x - this.goalie.pos.x)
    // caught it: hold briefly, then clear up the boards
    if (playing && this.world.possession.owner === this.goalie) {
      intent.moveX = intent.moveZ = 0
      this.holdTimer += dt
      if (this.holdTimer > 0.6) {
        this.holdTimer = 0
        const team = this.world.teamOf.get(this.goalie)
        const opponents = this.world.skaters.filter(b => this.world.teamOf.get(b) !== team)
        if (this.onCover && opponents.some(b => b.pos.distanceTo(this.goalie.pos) < 3)) {
          this.onCover()
          return
        }
        // Keep outlets inside our half so the next pass can lead a breakout.
        const mates = this.world.skaters.filter(b => this.world.teamOf.get(b) === team &&
          b.pos.x*d < GOAL.lineX-2 && b.pos.x*d > 0)
        const outlet = pickOpenMate(this.goalie, mates, opponents, d === 1 ? -1 : 1, 2)
        if (outlet) this.world.passTo(this.goalie, outlet)
        else this.world.pass(this.goalie, -d * 5, this.goalie.pos.z >= 0 ? 10 : -10)
      }
      return
    }
    this.holdTimer = 0

    if (!playing) {
      steerToward(intent, this.goalie, d * (GOAL.lineX - 0.9), 0)
      return
    }

    // arc point: from goal center toward the puck, ~1 m out, clamped to the
    // crease width and never behind the goal line
    const dx = puck.pos.x - goalX
    const dz = puck.pos.z
    const len = Math.hypot(dx, dz) || 1
    const depth = Math.max(0.45, Math.min(1.15, 1.35 - len * 0.055))
    let tx = goalX + (dx / len) * depth
    let tz = (dz / len) * 0.8
    tz = Math.max(-1.1, Math.min(1.1, tz))
    if ((tx - goalX) * d > -0.15) tx = goalX - d * 0.15
    const flight = (tx - puck.pos.x) / puck.vel.x
    const incoming = !this.world.possession.owner && puck.vel.x * d > 4 && flight > 0
    if (incoming) {
      if (!this.observed) this.latency = this.skill.latency + (this.screened() ? 0.12 : 0) - this.windup * this.skill.read
      this.observed += dt
    } else {
      this.observed = 0
      this.windup = this.world.windupAgainst(this.world.teamOf.get(this.goalie)!)
    }
    const reacting = incoming && this.observed >= this.latency
    if (incoming && Math.abs(puck.vel.x) > 12 && !reacting) {
      // Hold the pre-release tracking line until the shot has been read.
      intent.facing = this.goalie.heading
      intent.moveX = intent.moveZ = 0
      return
    }
    if (reacting && flight < 0.23) {
      const intercept = dz + puck.vel.z * flight
      if (Math.abs(intercept) < 1.5) tz = Math.max(-0.88, Math.min(0.88, intercept))
    }
    // A lateral shuffle can stop at the target without first turning up ice.
    const gain = incoming ? 1.6 : this.skill.tracking
    intent.moveX = (tx - this.goalie.pos.x) * gain
    intent.moveZ = (tz - this.goalie.pos.z) * gain
    intent.sprint = false


    // butterfly on incoming shots

    const puckSpeed = Math.hypot(puck.vel.x, puck.vel.z)
    const dist = Math.hypot(puck.pos.x - this.goalie.pos.x, puck.pos.z - this.goalie.pos.z)
    if (flight > 0 && flight < 0.2 && Math.abs(dz + puck.vel.z * flight) < 1.45 && dist < 7 && puckSpeed > 12 && reacting && this.butterflyLatch <= 0) {
      this.butterflyLatch = 1.2
      this.world.drop.set(this.goalie, 0)
      this.world.pads.add(this.goalie)
      this.saveTriggered = true
    }
  }
}
