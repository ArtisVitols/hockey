import type { SkaterBody } from '../physics/skaterBody'
import type { World } from '../physics/world'

export const FULL_CHARGE_SECONDS = 0.8
const SLAP_THRESHOLD_SECONDS = 0.2

export function chargeStep(charge: number, dt: number) {
  return Math.min(1, charge + dt / FULL_CHARGE_SECONDS)
}

export function chargedKind(charge: number) {
  // At 120 Hz, 24 additions can put a 200 ms hold just below the cutoff.
  return charge * FULL_CHARGE_SECONDS + 1e-9 >= SLAP_THRESHOLD_SECONDS ? 'slap' : 'wrist'
}

const RECEPTION_WINDOW = 0.32

export class ShotBuffer {
  private shot?: {receiver: SkaterBody, x: number, z: number, remaining: number}

  arm(receiver: SkaterBody, x: number, z: number) {
    this.shot = {receiver,x,z,remaining:RECEPTION_WINDOW}
  }

  clear() { this.shot = undefined }

  step(dt: number, world: World, playing: boolean) {
    const shot = this.shot
    if (!shot) return null
    shot.remaining -= dt
    if (!playing || shot.remaining < 0) this.clear()
    else if (world.received === shot.receiver && world.possession.owner === shot.receiver) {
      this.clear()
      if (!world.prepare(shot.receiver,'oneTimer',shot.x,shot.z)) return null
      return shot.receiver
    } else if (world.passTarget !== shot.receiver) this.clear()
    return null
  }
}
