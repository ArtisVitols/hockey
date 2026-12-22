import type { Scene } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import type { SkaterBody } from '../physics/skaterBody'
import { IceMarks } from './iceMarks'
import { NO_REFLECTION } from './layers'
import { SnowSpray } from './snowSpray'

interface Trail { phase: number, feet: ([number, number] | null)[], owed: number }

const STEP = 0.1       // metres skated between two stamps
const TELEPORT = 1.2   // longer jumps are faceoff placements, not skating

// Blade cuts, scraped snow and spray from the motion of every skater.
export class IceEffects {
  sprayAmount = 1
  readonly marks = new IceMarks()
  readonly snow = new SnowSpray()
  private trails = new Map<SkaterBody, Trail>()

  constructor(scene: Scene) {
    this.snow.mesh.layers.set(NO_REFLECTION)
    scene.add(this.snow.mesh)
  }

  // fresh ice: new game or new period
  reset(): void {
    this.trails.clear()
    this.marks.clear()
    this.snow.reset()
  }

  update(dt: number, skaters: SkaterBody[]): void {
    if (dt > 0) for (const body of skaters) this.skate(dt, body)
    this.snow.update(dt)
  }

  render(renderer: WebGPURenderer): void {
    this.marks.flush(renderer)
  }

  private skate(dt: number, body: SkaterBody): void {
    let trail = this.trails.get(body)
    if (!trail) this.trails.set(body, trail = { phase: Math.random() * 6, feet: [null, null], owed: 0 })
    const speed = Math.hypot(body.vel.x, body.vel.z)
    if (speed < 0.6) {
      trail.feet = [null, null]
      return
    }
    trail.phase += speed * dt * 1.15
    const nx = -Math.sin(body.heading)
    const nz = Math.cos(body.heading)
    const stopping = body.braking && speed > 1.5
    const gliding = body.motion === 'glide' || stopping
    for (const side of [0, 1]) {
      // strides push outward and lift, which leaves the familiar curved cuts
      const swing = Math.cos(trail.phase + side * Math.PI)
      if (!gliding && swing < -0.45) {
        trail.feet[side] = null
        continue
      }
      const offset = (side ? 1 : -1) * (0.13 + (gliding ? 0 : 0.17 * Math.max(0, swing)))
      const x = body.pos.x + nx * offset
      const z = body.pos.z + nz * offset
      const last = trail.feet[side]
      const moved = last ? Math.hypot(x - last[0], z - last[1]) : 0
      if (last && moved < STEP) continue
      if (last && moved < TELEPORT) {
        // blades turned across the travel direction scrape a wide band
        if (stopping) this.marks.stamp(last[0], last[1], x, z, 0.26, 0.14, 0.3)
        else this.marks.stamp(last[0], last[1], x, z, 0.022, 0.55, 0.12)
      }
      trail.feet[side] = [x, z]
    }
    if (stopping) this.spray(dt, body, trail, speed)
  }

  private spray(dt: number, body: SkaterBody, trail: Trail, speed: number): void {
    trail.owed = Math.min(trail.owed + dt * 300 * speed * this.sprayAmount, 160)
    const ux = body.vel.x / speed
    const uz = body.vel.z / speed
    for (; trail.owed >= 1; trail.owed--) {
      const turn = (Math.random() - 0.5) * 1.5
      const push = speed * (0.45 + Math.random() * 0.75)
      const mist = Math.random() < 0.09
      const along = (Math.random() - 0.5) * 0.7
      this.snow.emit(
        body.pos.x + ux * 0.15 - uz * along, 0.02, body.pos.z + uz * 0.15 + ux * along,
        (ux * Math.cos(turn) - uz * Math.sin(turn)) * push,
        mist ? 0.6 + Math.random() : 0.7 + Math.random() ** 2 * 3.4,
        (uz * Math.cos(turn) + ux * Math.sin(turn)) * push,
        mist ? 0.16 + Math.random() * 0.16 : 0.016 + Math.random() * 0.036)
    }
  }
}
