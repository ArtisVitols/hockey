import { RINK, GOAL } from '../config'
import type { World } from '../physics/world'
import { SKATER_RADIUS, type SkaterBody } from '../physics/skaterBody'
import { neutralDot, endZoneDot, zSideOf, type Dot } from './faceoff'

export type StoppageReason = 'offside' | 'icing' | 'net' | 'cover' | 'penalty'

export interface Stoppage {
  reason: StoppageReason
  dot: Dot
  againstTeam: 0 | 1
}

// Watches puck line-crossings each step for offside and icing.
// attackDirOf(team) → +1 if that team attacks the +x goal this period.
export class Rules {
  delayed: 0 | 1 | null = null
  private prevPuckX = 0
  // how long the puck has sat on top of a goal's netting
  private onNetTimer = 0

  constructor(
    private world: World,
    private teamSkaters: [ReadonlyArray<SkaterBody>, ReadonlyArray<SkaterBody>],
    private attackDirOf: (team: 0 | 1) => 1 | -1,
  ) {}

  reset(): void {
    this.delayed = null
    this.prevPuckX = this.world.puck.pos.x
    this.onNetTimer = 0
  }

  whistle(team: 0 | 1): Stoppage {
    this.delayed = null
    return { reason: 'offside', againstTeam: team,
      dot: neutralDot(this.attackDirOf(team), zSideOf(this.world.puck.pos.z)) }
  }

  // `shorthanded` may ice the puck freely while killing a penalty
  check(dt = 1 / 120, allowDelay = false, shorthanded: 0 | 1 | null = null): Stoppage | null {
    const puck = this.world.puck
    const prevX = this.prevPuckX
    const curX = puck.pos.x
    this.prevPuckX = curX

    // ---- puck out of reach on top of the net: whistle, faceoff in that zone
    const netSide = puck.onNetTop(1) ? 1 : puck.onNetTop(-1) ? -1 : 0
    this.onNetTimer = netSide !== 0 ? this.onNetTimer + dt : 0
    if (netSide !== 0 && this.onNetTimer > 0.6) {
      return {
        reason: 'net',
        dot: endZoneDot(netSide, zSideOf(puck.pos.z)),
        againstTeam: this.world.lastTouchTeam ?? 0,
      }
    }
    if (this.delayed !== null) {
      const team = this.delayed
      const dir = this.attackDirOf(team)
      const owner = this.world.possession.owner
      if (curX * dir <= RINK.blueLineFromCenter) this.delayed = null
      else if (owner && this.world.teamOf.get(owner) === team) return this.whistle(team)
      else if (this.teamSkaters[team].every(s => s.pos.x * dir <= RINK.blueLineFromCenter)) this.delayed = null
    }
    const touch = this.world.lastTouchTeam
    if (touch === null) return null

    const a = this.attackDirOf(touch)
    const blue = RINK.blueLineFromCenter

    // ---- offside: puck enters the attacking zone while a teammate is
    // already across the blue line
    const crossedIn = prevX * a <= blue && curX * a > blue
    if (crossedIn) {
      for (const s of this.teamSkaters[touch]) {
        if (s === this.world.possession.owner) continue
        if (s.pos.x * a > blue + SKATER_RADIUS) {
          if (!allowDelay || this.world.possession.owner) return this.whistle(touch)
          this.delayed = touch
          break
        }
      }
    }

    // ---- icing: released from behind center, crosses the far goal line
    // outside the goal frame, untouched (unowned)
    if (this.world.possession.owner === null && touch !== shorthanded) {
      const goalLine = GOAL.lineX
      const crossedGoalLine = prevX * a < goalLine && curX * a >= goalLine
      const outsideFrame = Math.abs(puck.pos.z) > GOAL.width / 2
      const fromBehindCenter = this.world.lastTouchX * a < 0
      if (crossedGoalLine && outsideFrame && fromBehindCenter) {
        return {
          reason: 'icing',
          dot: endZoneDot((a > 0 ? -1 : 1), zSideOf(puck.pos.z)),
          againstTeam: touch,
        }
      }
    }

    return null
  }
}
