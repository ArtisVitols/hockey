import { GOAL, RINK } from '../config'
import type { World } from '../physics/world'
import type { SkaterBody } from '../physics/skaterBody'
import type { PlayerIntent } from '../input/intent'
import { steerToward, stop } from './steering'
import type { LineRole } from '../game/teams'
import { decideCarrier, type CarrierAction, type Difficulty } from './skaterBrain'
import {
  teamState,
  roleTarget,
  repelTargets,
  circleTopAx,
  type SkaterRole,
  type TeamState,
  type Pt,
} from './positioning'

const isDefense = (role: LineRole | undefined) => role === 'D1' || role === 'D2'
// the extra attacker makes a centre's decisions
const job = (role: LineRole): SkaterRole => role === 'X' ? 'C' : role

// Team tactical brain: classifies the situation (offense / breakout /
// advance / defense / forecheck / neutral), sends every skater to his
// system position, and picks a role-appropriate puck pursuer.
export class TeamBrain {
  challenger?: SkaterBody
  slotGuard?: SkaterBody
  // playing short because of a penalty
  manDown = false
  lateMargin = 0
  tagUp = false
  enforceEntry = true
  private targets: Pt[] = []
  private formationTimer = 0
  private formationState?: TeamState
  private route?: Extract<CarrierAction, {kind:'carry'}>
  private carrier?: SkaterBody
  private decisionTimer = 0
  private routePressured = false
  // per-skater delay between poke attempts (120 Hz steps would otherwise
  // strip every carrier the instant the cooldown expires)
  private observedOwner: SkaterBody | null = null
  private challengeDelay = 0
  private pokeTimers = new Map<SkaterBody, number>()
  // sticky tactical state: passes in flight briefly have no owner, which
  // must not yo-yo the whole formation between systems
  private state: TeamState = 'neutral'
  private stateTimer = 0
  private rand: () => number

  constructor(
    private team: 0 | 1,
    private skaters: SkaterBody[],
    private world: World,
    private attackDirOf: () => 1 | -1,
    public diff: Difficulty,
    private seed = 1,
    // jobs of `skaters`, same order
    private roles: readonly LineRole[] = ['C', 'LW', 'RW', 'D1', 'D2'],
  ) {
    this.rand = this.createRandom()
  }

  private createRandom() {
    let s = this.seed
    return () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff
      return s / 0x7fffffff
    }
  }

  reset() {
    this.rand = this.createRandom()
    this.challenger = this.slotGuard = undefined
    this.pokeTimers.clear()
    this.observedOwner = null
    this.challengeDelay = 0
    this.carrier = this.route = this.formationState = undefined
    this.decisionTimer = this.formationTimer = this.stateTimer = 0
    this.state = 'neutral'
    this.tagUp = false
  }

  update(dt: number, playing: boolean, excluded: SkaterBody | null): void {
    const intents = this.world.intents
    if (!playing) {
      for (const s of this.skaters) {
        if (s === excluded) continue
        const i = intents.get(s)
        if (i) stop(i)
      }
      return
    }

    const a = this.attackDirOf()
    const puck = this.world.puck
    const owner = this.world.possession.owner
    if (owner !== this.observedOwner) {
      this.observedOwner = owner
      this.challengeDelay = this.diff.reaction
    }
    this.challengeDelay -= dt
    if (owner !== this.carrier) this.route = undefined
    const ownerTeam = owner ? this.world.teamOf.get(owner) : undefined
    const possessionTeam = ownerTeam === undefined ? null : ownerTeam
    const rawState = teamState(possessionTeam, this.team, puck.pos.x * a)

    // Loose-puck states (pass in flight, rebounds) must not yo-yo the
    // formation, so they need 0.7 s persistence. Gaining possession or
    // dropping into defense is unambiguous — switch immediately.
    const immediate =
      rawState === 'defense' || rawState === 'offense' || rawState === 'breakout' || rawState === 'advance'
    if (rawState === this.state) {
      this.stateTimer = 0
    } else if (immediate || (this.stateTimer += dt) > 0.7) {
      this.state = rawState
      this.stateTimer = 0
    }
    const state = this.state

    this.decisionTimer -= dt

    const chaser = this.pickChaser(state, a, excluded)
    this.challenger = chaser ?? undefined
    // Assign the weak-side defender to the low slot. If the nearest D
    // crossed over to pressure, the remaining defender takes that job.
    let guard: SkaterBody | undefined
    if (state === 'defense') {
      const pair = [this.roles.indexOf('D1'), this.roles.indexOf('D2')]
      if (puck.pos.z <= 0) pair.reverse()
      for (const index of [...pair,0,2,1]) {
        const candidate = this.skaters[index]
        if (candidate && candidate !== excluded && candidate !== chaser && candidate.stunTimer <= 0) {
          guard = candidate
          break
        }
      }
    }
    this.slotGuard = guard

    // system positions for everyone, with anti-overlap
    this.formationTimer -= dt
    if (this.targets.length !== this.skaters.length || this.formationTimer <= 0 || this.formationState !== state) {
      this.formationState = state
      this.formationTimer = this.diff.reaction * 0.3
      this.targets = this.skaters.map((_, idx) => {
        const role = this.roles[idx]!
        const target = roleTarget(job(role), state, puck.pos.x, puck.pos.z, a)
        if (role === 'X') {
          target.x = puck.pos.x - 4*a
          target.z = puck.pos.z > 0 ? -5 : 5
        }
        if (this.manDown && state === 'defense' && !isDefense(role) && role !== 'X') {
          // penalty kill box: forwards above the slot, sliding with the puck
          target.x = -a * (GOAL.lineX - 9)
          target.z = (this.roles.includes('LW') ? role === 'C' ? 3.2 : -3.2 : 0) + puck.pos.z * 0.25
        }
        if (state === 'offense' && !isDefense(role) && role !== 'X') {
          // Slide into space on the open side of a nearby marker.
          for (const opponent of this.world.skaters) {
            if (this.world.teamOf.get(opponent) === this.team) continue
            const gap = Math.hypot(target.x - opponent.pos.x, target.z - opponent.pos.z)
            if (gap < 3) target.z += (target.z >= opponent.pos.z ? 1 : -1) * (3 - gap) * 0.6
          }
          target.z = Math.max(-12, Math.min(12, target.z))
        }
        if (state === 'defense' && (isDefense(role) || role === 'X') && target.z * puck.pos.z > 0) {
          target.x += (puck.pos.x - target.x) * 0.18
          target.z += (puck.pos.z - target.z) * 0.22
        }
        return target
      })
      repelTargets(this.targets)
    }
    const targets = this.targets

    const blue = RINK.blueLineFromCenter
    const entering = this.enforceEntry && puck.pos.x * a <= blue &&
      (ownerTeam === this.team || (!owner && this.world.lastTouchTeam === this.team))
    const trapped = entering && this.skaters.some(b => b !== owner && b.pos.x * a > blue + 0.42)

    this.skaters.forEach((s, idx) => {
      if (s === excluded) return
      const intent = intents.get(s)
      if (!intent) return
      intent.shootHeld = false
      intent.passPressed = false

      // Brake before the line, including during a lead pass. Once flagged,
      // all attackers must clear before resuming pursuit.
      const forward = Math.max(0, s.vel.x * a)
      const stopping = forward * forward / 32 + forward * 0.08
      if (this.tagUp || (entering && owner !== s && s.pos.x * a + stopping >= blue - 0.5)) {
        const retreat = Math.max(0.5, s.pos.x * a - blue + 1.4)
        steerToward(intent, s, s.pos.x - a * retreat, s.pos.z)
        return
      }
      if (owner === s && trapped && s.pos.x * a > blue - 4.5) {
        steerToward(intent, s, a * (blue - 4), s.pos.z * 0.65)
        return
      }
      if (owner === s) {
        this.driveCarrier(s, job(this.roles[idx]!), state, intent, a)
        return
      }

      // run the route: the intended pass receiver skates to meet the puck,
      // leading it further when it's farther away
      if (this.world.passTarget === s) {
        const dist = Math.hypot(puck.pos.x - s.pos.x, puck.pos.z - s.pos.z)
        const lead = Math.min(0.48, dist / Math.max(8, Math.hypot(puck.vel.x, puck.vel.z)))
        steerToward(intent, s, puck.pos.x + puck.vel.x * lead, puck.pos.z + puck.vel.z * lead, false)
        return
      }

      if (chaser === s) {
        // pursue the puck; poke attempts are rate-limited per skater so
        // carriers get realistic time on the puck between challenges
        steerToward(intent, s, puck.pos.x + puck.vel.x * 0.25, puck.pos.z + puck.vel.z * 0.25, true)
        const pokeTimer = (this.pokeTimers.get(s) ?? 0) - dt
        this.pokeTimers.set(s, pokeTimer)
        if (owner && this.challengeDelay <= 0 && pokeTimer <= 0 && Math.hypot(puck.pos.x - s.pos.x, puck.pos.z - s.pos.z) < 1.5) {
          this.pokeTimers.set(s, 1.2 + this.rand() * 0.8)
          if (this.world.teamOf.get(owner) !== this.team && s.vel.length() > 5 && this.rand() < 0.32 * (this.diff.hitting ?? 1)) {
            this.world.bodyCheck(s)
          } else this.world.pokeCheck(s)
        }
        return
      }

      if (s === guard) {
        const x = -a*(GOAL.lineX-1.9)
        const z = Math.max(-1.25,Math.min(1.25,-puck.pos.z*0.18))
        steerToward(intent,s,x,z,Math.abs(s.pos.x-x)>6)
        return
      }
      const t = targets[idx]!
      // sprint when out of position (harder during transitions so D reach
      // the points while the zone is still established)
      const far = Math.hypot(t.x - s.pos.x, t.z - s.pos.z) > (state === 'offense' ? 5 : 9)
      steerToward(intent, s, t.x, t.z, far)
    })
  }

  // Role-aware pursuit: forwards forecheck, D only pressure low in our zone,
  // nobody chases while we possess (nearest forward hunts loose rebounds).
  private pickChaser(state: TeamState, a: 1 | -1, excluded: SkaterBody | null): SkaterBody | null {
    const puck = this.world.puck
    const owner = this.world.possession.owner
    const wePossess = owner !== null && this.world.teamOf.get(owner!) === this.team

    const nearest = (indices: number[]): SkaterBody | null => {
      let best: SkaterBody | null = null
      let bestD = Infinity
      for (const i of indices) {
        const s = this.skaters[i]!
        if (s === excluded || s.stunTimer > 0) continue
        const lead = 0.38 - this.diff.reaction * 0.45
        const d = Math.hypot(s.pos.x - puck.pos.x + (s.vel.x - puck.vel.x) * lead,
          s.pos.z - puck.pos.z + (s.vel.z - puck.vel.z) * lead)
        if (d < bestD) {
          bestD = d
          best = s
        }
      }
      return best
    }
    const FORWARDS = this.roles.flatMap((role, i) => role === 'X' || isDefense(role) ? [] : [i])
    // three forwards in overtime: the wingers cover down low
    const DEFENSE = this.roles.some(isDefense) ? this.roles.flatMap((role, i) => isDefense(role) ? [i] : []) : [2, 1]

    if (wePossess) {
      // loose-rebound insurance only: no chaser while a teammate carries
      return null
    }

    switch (state) {
      case 'defense': {
        const puckAx = puck.pos.x * a
        if (puckAx < -circleTopAx()) {
          // deep in our zone: strong-side D pressures (roleTarget already
          // sends him to the puck); C is the extra man
          return nearest(DEFENSE)
        }
        return nearest([0]) ?? nearest(FORWARDS)
      }
      case 'forecheck':
      case 'neutral': {
        return nearest(FORWARDS)
      }
      default:
        return nearest(FORWARDS)
    }
  }

  private driveCarrier(
    carrier: SkaterBody,
    role: SkaterRole,
    state: TeamState,
    intent: PlayerIntent,
    a: 1 | -1,
  ): void {
    if (carrier.stunTimer>0 || this.world.preparingShot(carrier)) return
    const pressured = this.world.skaters.some(b => this.world.teamOf.get(b) !== this.team &&
      b.stunTimer <= 0 && b.pos.distanceToSquared(carrier.pos) < 2.4**2)
    if (this.decisionTimer > 0 && this.routePressured === pressured) {
      if (this.route && this.carrier === carrier) {
        steerToward(intent, carrier, this.route.tx, this.route.tz, this.route.sprint)
        return
      }
      // A new receiver should not inherit another skater's route or cooldown.
    }
    this.routePressured = pressured
    this.carrier = carrier
    this.route = undefined
    this.decisionTimer = this.diff.reaction

    const mates = this.skaters.filter((s) => s !== carrier)
    const opponents = this.world.skaters.filter((s) => {
      const t = this.world.teamOf.get(s)
      return t !== undefined && t !== this.team
    })
    const action = decideCarrier(carrier, role, state, mates, opponents, a, this.diff, this.rand, this.lateMargin)

    switch (action.kind) {
      case 'shoot': {
        const kind = pressured ? 'snap' : action.charge < 0.6 ? 'wrist' : 'slap'
        this.world.prepare(carrier,kind,action.tx,action.tz,action.charge)
        break
      }
      case 'pass':
        this.world.passTo(carrier, action.to)
        break
      case 'carry':
        // killing a penalty under pressure: off the boards and down the ice
        if (this.manDown && pressured && carrier.pos.x * a < -4) {
          this.world.pass(carrier, a * GOAL.lineX, (carrier.pos.z < 0 ? -1 : 1) * 11)
          break
        }
        this.route = action
        steerToward(intent, carrier, action.tx, action.tz, action.sprint)
        break
    }
  }
}
