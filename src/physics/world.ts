import { aimSpread,releaseProfile,type Preparation,type ShotKind } from './shooting'
import { planPass,type PassStyle } from './passing'
import { keeperContact, type SaveRegion } from './coverage'
import { RandomStream } from '../core/random'
import { Vector3 } from 'three'
import { Puck } from './puck'
import { SkaterBody, SKATER_RADIUS } from './skaterBody'
import { Possession } from './possession'
import type { PlayerIntent } from '../input/intent'
import { GOAL, PUCK } from '../config'
import { collideCircleWithNets } from './geometry'

export type HockeyAction = 'Shots' | 'Passes' | 'Hits' | 'Saves' | 'Completed' | 'Clearances' | 'Misses' | 'Blocks' | 'Deflections' | 'Recoveries' | 'Interceptions'

export type Foul = 'TRIPPING' | 'INTERFERENCE' | 'CHECKING FROM BEHIND'

export interface GoalEvent {
  // +1 = goal at +x end, -1 = goal at -x end
  side: 1 | -1
}

const _aim = new Vector3()

// Owns and steps every dynamic entity; detects goals via segment crossing of
// the goal line inside the frame.
export class World {
  lastShot?: ShotKind
  private preparing?: Preparation
  preparingShot(body: SkaterBody) {
    return this.preparing?.shooter === body ? this.preparing.kind : undefined
  }
  received: SkaterBody | null = null
  lastSave?: SaveRegion
  readonly drop = new Map<SkaterBody,number>()
  readonly pads = new Set<SkaterBody>()
  onStatistic?: (action: HockeyAction, team: 0 | 1, body?: SkaterBody) => void
  onRelease?: (body:SkaterBody,kind:ShotKind|'pass')=>void
  onReceive?: (body:SkaterBody)=>void
  onPoke?: (body:SkaterBody)=>void
  onCheck?: (checker: SkaterBody) => void
  onStumble?: (victim: SkaterBody) => void
  onAction?: (action: HockeyAction, team: 0 | 1, body: SkaterBody) => void
  onFoul?: (foul: Foul, offender: SkaterBody) => void
  // latest players in control, oldest first, for goal and assist credit
  readonly touches: SkaterBody[] = []
  // seconds an opponent of `team` has been visibly winding up a shot
  windupAgainst(team: 0 | 1): number {
    const prep = this.preparing
    return prep && this.teamOf.get(prep.shooter) !== team ? releaseProfile[prep.kind].delay - prep.remaining : 0
  }
  private shooter?: SkaterBody
  private deflected = false
  private shotTeam: 0 | 1 | undefined
  private action(kind: HockeyAction, body: SkaterBody) {
    const team = this.teamOf.get(body)
    if (kind==='Shots') this.onRelease?.(body,this.lastShot!)
    if (kind==='Passes'||kind==='Clearances') this.onRelease?.(body,'pass')
    if (kind==='Completed') this.onReceive?.(body)
    if (kind === 'Shots') {
      this.shotTeam = team
      this.shooter = body
      this.deflected = false
    }
    if (team !== undefined) {
      this.onStatistic?.(kind, team, body)
      this.onAction?.(kind, team, body)
    }
  }
  readonly puck = new Puck()
  readonly skaters: SkaterBody[] = []
  readonly possession: Possession
  readonly random: RandomStream

  constructor(seed = 1) {
    this.random = new RandomStream(seed)
    this.possession = new Possession(this.random.next,this.teamOf)
  }
  readonly intents = new Map<SkaterBody, PlayerIntent>()
  readonly teamOf = new Map<SkaterBody, 0 | 1>()
  // bodies that physically block the puck (goalies)
  readonly blockers = new Set<SkaterBody>()
  // intended receiver of the pass in flight (route-running + catch assist)
  passTarget: SkaterBody | null = null
  private passTargetTimer = 0
  // running tally of targeted passes (test/tuning telemetry)
  readonly passStats = { attempts: 0, completed: 0, intercepted: 0, missed: 0 }
  onGoal: ((e: GoalEvent) => void) | null = null
  // last team to touch the puck and where the touch/release happened
  lastTouchTeam: 0 | 1 | null = null
  lastTouchX = 0
  // Incidental deflections count for rules but do not transfer scoring credit.
  lastControlTeam: 0 | 1 | null = null
  private prevOwner: SkaterBody | null = null
  private goalLatch = false

  addSkater(x: number, z: number): SkaterBody {
    const s = new SkaterBody()
    s.pos.set(x, 0, z)
    s.prevPos.copy(s.pos)
    this.skaters.push(s)
    return s
  }

  step(dt: number): void {
    this.received = null
    for (const s of this.skaters) {
      const intent = this.intents.get(s)
      if (!intent) continue
      // Lean around a head-on obstruction instead of skating into a deadlock.
      // Both players take their own right edge. Preserve the requested input.
      const {moveX,moveZ} = intent
      if (!intent.crease && s.vel.lengthSq() < 9 && moveX*moveX+moveZ*moveZ > 0.8) {
        for (const other of this.skaters) {
          if (other === s) continue
          const dx = other.pos.x - s.pos.x
          const dz = other.pos.z - s.pos.z
          const ahead = dx*moveX + dz*moveZ
          const side = dz*moveX - dx*moveZ
          if (ahead <= 0 || ahead > 1.15 || Math.abs(side) > 0.55) continue
          const lean = side > 0.05 ? -1 : 1
          intent.moveX = moveX*0.6 - moveZ*lean*0.8
          intent.moveZ = moveZ*0.6 + moveX*lean*0.8
          break
        }
      }
      const aim = intent.stickAim
      if (this.preparing?.shooter === s && this.preparing.kind === 'backhand') intent.stickAim = s.heading-0.8
      s.step(dt, intent)
      intent.stickAim = aim
      intent.moveX = moveX
      intent.moveZ = moveZ
    }
    // A pair correction may push a neighbour into the frame or boards.
    for (let iteration = 0; iteration < 6; iteration++) {
      const overlap = this.resolveSkaterCollisions()
      let constrained = false
      for (const s of this.skaters) {
        const { x, z } = s.pos
        if (!this.blockers.has(s)) collideCircleWithNets(s.pos, s.vel, SKATER_RADIUS)
        s.collideBoards()
        if (Math.abs(x-s.pos.x) + Math.abs(z-s.pos.z) > 0.001) constrained = true
      }
      if (!constrained && overlap < 0.002) break
    }

    // pass-target bookkeeping: expires by timer or on any pickup
    if (this.passTarget) {
      this.passTargetTimer -= dt
      if (this.passTargetTimer <= 0) {
        this.passTarget = null
        this.passStats.missed++
      }
    }
    this.possession.update(dt, this.puck, this.skaters, this.passTarget,
      this.possession.owner ? this.intents.get(this.possession.owner)?.trackPuck : false)
    if (this.possession.owner && this.passTarget) {
      if (this.possession.owner === this.passTarget) {
        this.received = this.passTarget
        this.passStats.completed++
        this.action('Completed', this.passTarget)
      }
      else if (this.teamOf.get(this.possession.owner) !== this.teamOf.get(this.passTarget)) {
        this.passStats.intercepted++
        this.action('Interceptions', this.possession.owner)
      } else {
        this.passStats.missed++
        this.action('Recoveries', this.possession.owner)
      }
      this.passTarget = null
    }

    // track touches for icing/offside attribution
    const owner = this.possession.owner
    if (owner && this.shotTeam !== undefined) {
      if (this.teamOf.get(owner) !== this.shotTeam && this.blockers.has(owner)) this.recordKeeperTouch(owner)
      else this.onStatistic?.('Misses', this.shotTeam)
      this.shotTeam = undefined
    }
    if (owner) this.shooter = undefined
    if (owner && owner !== this.prevOwner) {
      if (this.touches.at(-1) !== owner) this.touches.push(owner)
      if (this.touches.length > 4) this.touches.shift()
      const team = this.teamOf.get(owner)
      if (team !== undefined) {
        this.lastControlTeam = this.lastTouchTeam = team
        this.lastTouchX = this.puck.pos.x
      }
    }
    this.prevOwner = owner

    const prep = this.preparing
    if (prep) {
      if (owner !== prep.shooter || owner.stunTimer > 0) this.preparing = undefined
      else if ((prep.remaining -= dt) <= 1e-8) {
        this.preparing = undefined
        this.releaseShot(prep)
      }
    }
    this.puck.step(dt)
    this.resolveShotTraffic()
    this.resolveBlockers()
    this.detectGoal()
    if (this.shotTeam !== undefined && (Math.abs(this.puck.pos.x) > GOAL.lineX + PUCK.radius ||
      this.puck.vel.lengthSq() < 0.01)) this.finishAttempt()
  }

  finishAttempt() {
    this.preparing = undefined
    if (this.shotTeam !== undefined) this.onStatistic?.('Misses', this.shotTeam)
    this.shotTeam = undefined
    if (this.passTarget) this.passStats.missed++
    this.passTarget = null
  }

  // Earliest relative-motion contact with a moving skater during the tick.
  private resolveShotTraffic() {
    if (this.possession.owner) return
    const { pos, prevPos, vel } = this.puck
    const dx = pos.x - prevPos.x
    const dz = pos.z - prevPos.z
    let hit: SkaterBody | undefined
    let first = Infinity
    let nx = 0, nz = 0
    for (const body of this.skaters) {
      if (body === this.shooter || this.blockers.has(body)) continue
      const vx = dx - body.pos.x + body.prevPos.x
      const vz = dz - body.pos.z + body.prevPos.z
      const speed2 = vx*vx + vz*vz
      if (speed2 < 1e-12) continue
      const startX = prevPos.x - body.prevPos.x
      const startZ = prevPos.z - body.prevPos.z
      if (Math.abs(startX) > 1.2 + Math.abs(vx) || Math.abs(startZ) > 1.2 + Math.abs(vz)) continue
      for (let blade = 0; blade <= 1; blade++) {
        const x = startX - (blade ? 1.05*Math.cos(body.stickHeading) : 0)
        const z = startZ - (blade ? 1.05*Math.sin(body.stickHeading) : 0)
        const approach = x*vx + z*vz
        if (approach >= 0) continue
        const radius = blade ? 0.11 : 0.235 + PUCK.radius
        const disc = approach*approach - speed2*(x*x + z*z - radius*radius)
        if (disc < 0) continue
        const t = Math.max(0, (-approach - Math.sqrt(disc)) / speed2)
        if (t > 1 || t >= first || prevPos.y + (pos.y-prevPos.y)*t > (blade ? 0.1 : 1.55)) continue
        first = t
        hit = body
        nx = x + vx*t
        nz = z + vz*t
      }
    }
    if (!hit) return
    const length = Math.hypot(nx,nz) || 1
    nx /= length
    nz /= length
    const normal = (vel.x-hit.vel.x)*nx + (vel.z-hit.vel.z)*nz
    if (normal >= 0) return
    pos.x = prevPos.x + dx*first
    pos.z = prevPos.z + dz*first
    pos.y = prevPos.y + (pos.y-prevPos.y)*first
    vel.x -= 1.35*normal*nx
    vel.z -= 1.35*normal*nz
    vel.multiplyScalar(0.78)
    const team = this.teamOf.get(hit)
    if (team === undefined) return
    this.lastTouchTeam = team
    this.lastTouchX = pos.x
    // A defender can cut out a pass with the blade during the release
    // cooldown, before anyone can settle the puck on their stick.
    if (this.passTarget && this.teamOf.get(this.passTarget) !== team) {
      this.passStats.intercepted++
      this.action('Interceptions',hit)
      this.passTarget = null
    }
    if (this.shotTeam === undefined) return
    if (team !== this.shotTeam) {
      this.action('Blocks', hit)
      this.shotTeam = undefined
    } else if (!this.deflected) {
      this.action('Deflections', hit)
      this.deflected = true
    }
  }

  private recordKeeperTouch(keeper:SkaterBody) {
    if (this.shotTeam === undefined) return
    const {pos,vel}=this.puck
    const side=Math.sign(keeper.pos.x)
    const time=(side*(GOAL.lineX+PUCK.radius)-pos.x)/vel.x
    const z=pos.z+vel.z*time
    const height=pos.y+vel.y*time-4.905*time*time
    if (time>=0 && Math.abs(z)<GOAL.width/2-PUCK.radius && height<GOAL.height-PUCK.radius) {
      this.action('Saves',keeper)
    } else {
      this.onStatistic?.('Misses',this.shotTeam)
    }
  }

  private resolveBlockers(): void {
    if (this.possession.owner && this.blockers.has(this.possession.owner)) return
    const p = this.puck

    for (const g of this.blockers) {
      if (this.possession.owner === g) continue
      const hit = keeperContact(p, g, this.pads.has(g) ? this.drop.get(g) ?? 1 : 0)
      if (hit) {
        const {nx,nz,t,region} = hit
        p.pos.lerpVectors(p.prevPos, p.pos, t)
        p.pos.x += nx * 0.001
        p.pos.z += nz * 0.001
        const vn = p.vel.x * nx + p.vel.z * nz
        if (vn < 0) {
          if (this.shotTeam !== undefined && this.shotTeam !== this.teamOf.get(g)) {
            this.lastSave = region
            this.recordKeeperTouch(g)
            this.shotTeam = undefined
          }
          p.vel.x = (p.vel.x - 1.6 * vn * nx) * 0.35
          p.vel.z = (p.vel.z - 1.6 * vn * nz) * 0.35
          p.vel.y = Math.min(p.vel.y, 0)
          if (region === 'glove' && !this.possession.owner) {
            this.possession.owner = g
            p.vel.set(0,0,0)
          }
        }
        const team = this.teamOf.get(g)
        if (team !== undefined) {
          this.lastTouchTeam = team
          this.lastTouchX = p.pos.x
        }
      }
    }
  }

  prepare(shooter:SkaterBody, kind:ShotKind, x:number, z:number, charge=1, assist=false, held=0) {
    if (this.possession.owner !== shooter || shooter.stunTimer>0 || this.preparing) return false
    if (kind==='oneTimer' && this.received!==shooter) return false
    const remaining = releaseProfile[kind].delay-held
    const prep = {shooter,kind,x,z,charge,assist,remaining}
    if (remaining <= 0) return this.releaseShot(prep)
    this.preparing = prep
    return true
  }

  private releaseShot({shooter,kind,x,z,charge,assist}:Preparation) {
    if (this.possession.owner !== shooter || shooter.stunTimer>0) return false
    if (kind==='backhand' && shooter.stickOffset > -0.4) return false
    const profile = releaseProfile[kind]
    const traffic = this.skaters.some(b => this.teamOf.get(b)!==this.teamOf.get(shooter) &&
      b.stunTimer<=0 && b.pos.distanceToSquared(shooter.pos)<2.4**2)
    const p = this.puck.pos
    const angle = Math.atan2(z-p.z,x-p.x)
    const spread = aimSpread(shooter,angle,traffic,assist)
    const error = spread ? (this.random.next()*2-1)*spread : 0
    const power = kind==='slap' ? Math.min(1,Math.max(0,charge)) : 1
    this.lastShot = kind
    this.action('Shots',shooter)
    this.recordRelease(shooter)
    this.possession.release()
    _aim.set(p.x+Math.cos(angle+error),0,p.z+Math.sin(angle+error))
    this.puck.shootToward(_aim,14+(profile.speed-14)*power)
    this.puck.vel.y = profile.lift*power
    return true
  }

  shoot(shooter:SkaterBody,x:number,z:number,charge:number):void {
    this.releaseShot({shooter,kind:'slap',x,z,charge,assist:false,remaining:0})
  }

  pass(passer: SkaterBody, aimX: number, aimZ: number): void {
    if (this.possession.owner !== passer || passer.stunTimer>0 || this.preparingShot(passer)) return
    this.action('Clearances', passer)
    this.recordRelease(passer)
    this.possession.release()
    _aim.set(aimX, 0, aimZ)
    // scale pace to distance so the puck arrives catchable (ice friction
    // is low; a fixed-speed pass overshoots everything nearby)
    const dist = Math.hypot(aimX - this.puck.pos.x, aimZ - this.puck.pos.z)
    this.puck.shootToward(_aim, Math.min(17, 8 + dist * 0.6))
  }

  // Targeted pass: solves the intercept so puck and receiver arrive at the
  // same spot together, and marks the receiver so he runs the route and
  // gets a catch assist. Pass speed follows the same distance scaling.
  passEndpoint?: {x:number,z:number}

  passTo(passer: SkaterBody, receiver: SkaterBody, style: PassStyle = 'direct'): void {
    if (this.possession.owner !== passer || passer.stunTimer>0 || this.preparingShot(passer)) return
    const p = this.puck.pos
    const plan = planPass(p.x,p.z,receiver,style)
    this.action('Passes', passer)
    this.recordRelease(passer)
    this.possession.release()
    _aim.set(plan.x,0,plan.z)
    this.puck.shootToward(_aim,plan.speed)
    this.puck.vel.y = plan.lift
    this.passTarget = receiver
    this.passEndpoint = plan.end
    this.passTargetTimer = plan.flight + 1.2
    this.passStats.attempts++
  }

  wristShot(shooter:SkaterBody,x:number,z:number,assist=false):void {
    this.releaseShot({shooter,kind:'wrist',x,z,charge:1,assist,remaining:0})
  }

  // stick poke: knock the puck loose from a carrier ahead of the poker.
  // Returns true if the puck was stripped (for animation triggers).
  pokeCheck(poker: SkaterBody): boolean {
    if (poker.stunTimer > 0 || poker.pokeCooldown > 0) return false
    poker.pokeCooldown = 0.8
    this.onPoke?.(poker)
    const owner = this.possession.owner
    if (!owner || owner === poker) return false
    if (this.teamOf.get(owner) === this.teamOf.get(poker)) return false
    const dx = this.puck.pos.x - poker.pos.x
    const dz = this.puck.pos.z - poker.pos.z
    const d = Math.hypot(dx, dz)
    const reach = this.possession.state === 'protected' ? 1.15 : 1.7
    if (d > reach || d < 1e-4) return false
    // must be roughly facing the puck
    const facing = (dx * Math.cos(poker.heading) + dz * Math.sin(poker.heading)) / (d || 1)
    if (facing < 0.25) return false
    // Close to the body a stick can take the skates away, most of all when it
    // comes from the side or behind.
    const ox = owner.pos.x - poker.pos.x
    const oz = owner.pos.z - poker.pos.z
    const gap = Math.hypot(ox, oz)
    const chasing = ox * Math.cos(owner.heading) + oz * Math.sin(owner.heading) > 0.3 * gap
    if (this.onFoul && gap < 1.1 && this.random.next() < (chasing ? 0.5 : 0.16)) {
      owner.stunTimer = 0.8
      this.onStumble?.(owner)
      this.onFoul('TRIPPING', poker)
    }
    this.possession.release(0.45)
    // knock the puck onward, away from the poker
    this.puck.vel.x = (dx / d) * 7
    this.puck.vel.z = (dz / d) * 7
    return true
  }

  // body check: shove the nearest opponent, stun them, strip the puck.
  // Returns the victim if a hit landed.
  bodyCheck(checker: SkaterBody): SkaterBody | null {
    if (checker.stunTimer > 0 || checker.checkCooldown > 0) return null
    checker.checkCooldown = 1.2
    this.onCheck?.(checker)
    let victim: SkaterBody | null = null
    let bestD = 1.4
    for (const s of this.skaters) {
      if (s === checker || this.blockers.has(s)) continue
      if (this.teamOf.get(s) === this.teamOf.get(checker)) continue
      const d = Math.hypot(s.pos.x - checker.pos.x, s.pos.z - checker.pos.z)
      if (d < bestD) {
        bestD = d
        victim = s
      }
    }
    if (!victim) return null
    const nx = (victim.pos.x - checker.pos.x) / (bestD || 1)
    const nz = (victim.pos.z - checker.pos.z) / (bestD || 1)
    const facing = nx * Math.cos(checker.heading) + nz * Math.sin(checker.heading)
    const closing = nx * (checker.vel.x - victim.vel.x) + nz * (checker.vel.z - victim.vel.z)
    if (facing < 0.25 || closing < 1) return null
    const impulse = Math.min(8, 2 + closing * facing * 0.65)
    victim.stunTimer = 0.25 + 0.15 * impulse
    victim.vel.x += nx * impulse
    victim.vel.z += nz * impulse
    // checker bleeds speed delivering the hit
    checker.vel.multiplyScalar(0.45)
    const behind = nx * Math.cos(victim.heading) + nz * Math.sin(victim.heading) > 0.75 && impulse > 5.5
    const away = this.possession.owner !== victim &&
      Math.hypot(victim.pos.x - this.puck.pos.x, victim.pos.z - this.puck.pos.z) > 2.2
    if (this.possession.owner === victim) this.possession.release(0.35)
    this.onStumble?.(victim)
    if (away) this.onFoul?.('INTERFERENCE', checker)
    else if (behind) this.onFoul?.('CHECKING FROM BEHIND', checker)
    this.action('Hits', checker)
    return victim
  }

  // quick lateral burst; the possession leash carries the puck along
  deke(carrier: SkaterBody, side: -1 | 1): void {
    if (carrier.stunTimer > 0 || carrier.dekeCooldown > 0) return
    carrier.dekeCooldown = 1
    // perpendicular to heading: heading rotated +90° is (-sin, +cos)
    carrier.vel.x += -Math.sin(carrier.heading) * side * 4.5
    carrier.vel.z += Math.cos(carrier.heading) * side * 4.5
  }

  private recordRelease(skater: SkaterBody): void {
    this.shooter = skater
    const team = this.teamOf.get(skater)
    if (team !== undefined) {
      this.lastControlTeam = this.lastTouchTeam = team
      this.lastTouchX = this.puck.pos.x
    }
  }

  private resolveSkaterCollisions(): number {
    let worst = 0
    for (let i = 0; i < this.skaters.length; i++) {
      for (let j = i + 1; j < this.skaters.length; j++) {
        const a = this.skaters[i]!
        const b = this.skaters[j]!
        const dx = b.pos.x - a.pos.x
        const dz = b.pos.z - a.pos.z
        const d = Math.hypot(dx, dz)
        const minD = SKATER_RADIUS * 2
        if (d < minD) {
          worst = Math.max(worst, minD - d)
          const push = (minD - d) / 2
          const nx = d > 1e-6 ? dx / d : (1 - j % 2)
          const nz = d > 1e-6 ? dz / d : (j % 2)
          const closing = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz
          if (closing > 0) {
            const impulse = closing * 0.53
            a.vel.x -= impulse * nx
            a.vel.z -= impulse * nz
            b.vel.x += impulse * nx
            b.vel.z += impulse * nz
          }
          a.pos.x -= nx * push
          a.pos.z -= nz * push
          b.pos.x += nx * push
          b.pos.z += nz * push
        }
      }
    }
    return worst
  }

  private detectGoal(): void {
    const p = this.puck
    for (const side of [1, -1] as const) {
      const lineX = side * (GOAL.lineX + PUCK.radius)
      const before = side > 0 ? p.prevPos.x <= lineX : p.prevPos.x >= lineX
      const after = side > 0 ? p.pos.x > lineX : p.pos.x < lineX
      if (before && after && !this.goalLatch) {
        // interpolate z/y at the crossing
        const t = (lineX - p.prevPos.x) / (p.pos.x - p.prevPos.x)
        const z = p.prevPos.z + (p.pos.z - p.prevPos.z) * t
        const y = p.prevPos.y + (p.pos.y - p.prevPos.y) * t
        if (Math.abs(z) < GOAL.width / 2 - PUCK.radius && y < GOAL.height - PUCK.radius) {
          this.shotTeam = undefined
          this.goalLatch = true
          this.onGoal?.({ side })
        }
      }
    }
  }

  placePuck(x: number, z: number): void {
    this.puck.pos.set(x, PUCK.height / 2, z)
    this.puck.prevPos.copy(this.puck.pos)
    this.puck.vel.set(0, 0, 0)
    this.possession.release(0.1)
    this.passTarget = null
    this.preparing = this.lastShot = undefined
    this.shooter = undefined
    this.received = null
    this.prevOwner = null
    this.shotTeam = undefined
    this.goalLatch = false
    this.lastControlTeam = this.lastTouchTeam = null
    this.touches.length = 0
  }
}
