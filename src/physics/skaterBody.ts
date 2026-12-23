import { Vector3 } from 'three'
import type { PlayerIntent } from '../input/intent'
import { boardsSDF, boardsNormal } from './geometry'

const MAX_SPEED = 8.2 // m/s cruising
const SPRINT_SPEED = 11.5
const ACCEL = 10 // m/s^2 toward target speed
const BRAKE = 16 // when reversing direction
const GLIDE_FRICTION = 0.7 // m/s^2 passive glide decay
const TURN_RATE = 4.2 // rad/s at standstill; tightens with speed
export const CREASE_SPEED = 5
export const CREASE_ACCEL = 20
const angleDelta = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
type Motion = 'glide' | 'stride' | 'sprint' | 'stop' | 'pivot' | 'shuffle' | 'backskate' | 'crossover'
export const SKATER_RADIUS = 0.42

// Kinematic skating controller: accelerates toward the intent direction, but
// velocity direction can only carve at a speed-limited turn rate — fast
// skaters turn wide, slow skaters pivot tight.
export class SkaterBody {
  readonly pos = new Vector3()
  readonly prevPos = new Vector3()
  readonly vel = new Vector3()
  heading = 0
  // skating speed of this player, 1 = average
  pace = 1
  stickOffset = 0
  get stickHeading() { return this.heading + this.stickOffset }
  motion: Motion = 'glide'
  // while > 0, input is ignored (body-check knockdown)
  stunTimer = 0
  // true while executing a hard direction reversal at speed (hockey stop)
  braking = false
  // action cooldowns (seconds remaining)
  pokeCooldown = 0
  checkCooldown = 0
  dekeCooldown = 0

  step(dt: number, intent: PlayerIntent): void {
    this.prevPos.copy(this.pos)
    this.pokeCooldown = Math.max(0, this.pokeCooldown - dt)
    this.checkCooldown = Math.max(0, this.checkCooldown - dt)
    this.dekeCooldown = Math.max(0, this.dekeCooldown - dt)

    if (this.stunTimer > 0) {
      this.stunTimer -= dt
      // stunned: no control, scrub speed hard
      const speed = Math.hypot(this.vel.x, this.vel.z)
      if (speed > 0) {
        const scale = Math.max(0, speed - 7 * dt) / speed
        this.vel.x *= scale
        this.vel.z *= scale
      }
      this.pos.x += this.vel.x * dt
      this.pos.z += this.vel.z * dt
      this.collideBoards()
      return
    }

    this.braking = false
    const speed = Math.hypot(this.vel.x, this.vel.z)
    const pressure = Math.min(1, Math.hypot(intent.moveX, intent.moveZ))

    this.motion = 'glide'
    if (intent.crease) {
      const scale = CREASE_SPEED / Math.max(1, Math.hypot(intent.moveX, intent.moveZ))
      const dx = intent.moveX * scale - this.vel.x
      const dz = intent.moveZ * scale - this.vel.z
      const fraction = Math.min(1, CREASE_ACCEL * dt / (Math.hypot(dx, dz) || 1))
      this.vel.x += dx * fraction
      this.vel.z += dz * fraction
      this.motion = 'shuffle'
    } else if (pressure > 0.01) {
      const facing = intent.facing
      const alignment = facing === undefined ? 1 :
        (intent.moveX * Math.cos(facing) + intent.moveZ * Math.sin(facing)) / pressure
      this.motion = alignment < -0.5 ? 'backskate' : alignment < 0.5 ? 'shuffle' :
        intent.sprint ? 'sprint' : 'stride'
      const targetSpeed = pressure * this.pace * (this.motion === 'backskate' ? 5.8 :
        this.motion === 'shuffle' ? 5 : intent.sprint ? SPRINT_SPEED : MAX_SPEED)
      const desiredAngle = Math.atan2(intent.moveZ, intent.moveX)

      if (speed < 0.3) {
        // from (near) standstill: accelerate straight toward the input
        const newSpeed = Math.min(targetSpeed, speed + ACCEL * dt)
        this.vel.x = Math.cos(desiredAngle) * newSpeed
        this.vel.z = Math.sin(desiredAngle) * newSpeed
      } else {
        const curAngle = Math.atan2(this.vel.z, this.vel.x)
        let diff = desiredAngle - curAngle
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2

        // carve: turn rate falls off with speed
        const maxTurn = (TURN_RATE / (1 + speed * 0.21)) * dt
        const turn = Math.max(-maxTurn, Math.min(maxTurn, diff))
        const newAngle = curAngle + turn

        // hard direction reversals brake instead of turning
        const reversing = Math.abs(diff) > Math.PI * 0.7
        this.braking = reversing && speed > 3.5
        if (reversing) this.motion = this.braking ? 'stop' : 'pivot'
        else if (Math.abs(diff) > 0.35 && speed > 3 && facing === undefined) this.motion = 'crossover'
        const rate = reversing ? -BRAKE : speed < targetSpeed ? ACCEL : pressure < 0.9 ? -BRAKE : -ACCEL * 0.5
        const newSpeed = reversing ? Math.max(0, speed - BRAKE * 1.25 * dt)
          : speed > targetSpeed ? Math.max(targetSpeed, speed + rate * dt)
          : Math.min(targetSpeed, speed + rate * dt * (1.3 - 0.5 * speed / targetSpeed))
        this.vel.x = Math.cos(newAngle) * newSpeed
        this.vel.z = Math.sin(newAngle) * newSpeed
      }
      if (intent.facing === undefined) this.heading = Math.atan2(this.vel.z, this.vel.x)
    } else if (speed > 0) {
      // glide: keep direction, bleed speed slowly
      const newSpeed = Math.max(0, speed - GLIDE_FRICTION * dt)
      const scale = speed > 0 ? newSpeed / speed : 0
      this.vel.x *= scale
      this.vel.z *= scale
    }

    if (intent.facing !== undefined) {
      const limit = (intent.crease ? 10 : 7) * dt
      this.heading += Math.max(-limit, Math.min(limit, angleDelta(intent.facing - this.heading)))
    }
    const offset = angleDelta((intent.stickAim ?? this.heading) - this.heading)
    this.stickOffset += Math.max(-9 * dt, Math.min(9 * dt, Math.max(-1, Math.min(1, offset)) - this.stickOffset))

    this.pos.x += this.vel.x * dt
    this.pos.z += this.vel.z * dt
    this.collideBoards()
  }

  collideBoards(): void {
    const sd = boardsSDF(this.pos.x, this.pos.z)
    if (sd > -SKATER_RADIUS) {
      const { nx, nz } = boardsNormal(this.pos.x, this.pos.z)
      const push = sd + SKATER_RADIUS
      this.pos.x += nx * push
      this.pos.z += nz * push
      const vn = this.vel.x * nx + this.vel.z * nz
      if (vn < 0) {
        this.vel.x -= vn * nx
        this.vel.z -= vn * nz
      }
    }
  }
}
