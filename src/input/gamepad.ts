import { chargeStep } from './release'
import { preferences } from './preferences'
import { emptyIntent, type PlayerIntent } from './intent'
import type { SkaterBody } from '../physics/skaterBody'

export function readPad() {
  const pads = navigator.getGamepads?.() ?? []
  let pad: Gamepad | null = null
  for (const p of pads) {
    if (p && p.mapping === 'standard') {
      pad = p
      break
    }
    if (p) pad = p
  }
  return pad
}

// Player 2 on a standard-mapping gamepad: left stick skates, right stick
// aims (relative to the controlled skater), RT/A charges shots, LB/X passes,
// L3 or LT sprints. Hot-plugs via the Gamepad API.
export class GamepadInput {
  readonly intent: PlayerIntent = emptyIntent()
  switchRequested = false
  private prevSwitch = false
  connected = false
  released = false
  deviceChanged = false
  private index?: number
  private id?: string
  shootCharge = 0
  // screen→world rotation for rotated camera views (vertical NHL cam)
  viewYaw = 0
  private prevPass = false

  private waitForNeutral = false
  private prevB = false
  private prevCheck = false

  disconnect(index: number) {
    if (!this.connected || index !== this.index) return false
    this.reset(null)
    this.connected = false
    return true
  }

  reset(pad = readPad()) {
    // Menu activation and a fresh press after a drill reset can both
    // precede the next tick. Sample at reset to distinguish the two.
    this.released = false
    this.index = pad?.index
    this.id = pad?.id
    this.waitForNeutral = pad ? pad.buttons.some(b => b.pressed || b.value > 0.4)
      : this.waitForNeutral || this.connected
    this.prevB = this.prevCheck = false
    Object.assign(this.intent, emptyIntent(), { facing: undefined, stickAim: undefined, trackPuck: false, shotStyle: undefined, passStyle: undefined })
    this.shootCharge = 0
    this.prevSwitch = this.switchRequested = this.prevPass = false
  }

  update(dt: number, controlled: SkaterBody | null, origin = controlled?.pos): void {
    const pad = readPad()
    const i = this.intent
    this.released = false
    this.deviceChanged = this.connected && (!pad || pad.index !== this.index || pad.id !== this.id)
    if (this.deviceChanged) this.reset(pad)
    if (!pad) {
      this.connected = false
      return
    }
    this.index = pad.index
    this.id = pad.id
    this.connected = true
    if (this.waitForNeutral) {
      if (pad.buttons.some(b => b.pressed || b.value > 0.4)) return
      this.waitForNeutral = false
    }
    const switching = !!pad.buttons[3]?.pressed
    this.switchRequested = switching && !this.prevSwitch
    this.prevSwitch = switching
    const b = !!pad.buttons[1]?.pressed
    const check = !!pad.buttons[11]?.pressed
    const side = pad.buttons[14]?.pressed ? -1 : pad.buttons[15]?.pressed ? 1 : 0
    i.dekeDir = b && !this.prevB ? side : 0
    i.pokePressed = b && !this.prevB && !side
    i.checkPressed = check && !this.prevCheck
    this.prevB = b
    this.prevCheck = check

    const mx=pad.axes[0] ?? 0, mz=pad.axes[1] ?? 0
    const magnitude=Math.hypot(mx,mz)
    const scale=magnitude>preferences.deadzone ? Math.min(1/magnitude,preferences.sensitivity) : 0
    // sticks are screen-space; rotate into world space for the current view
    const c = Math.cos(this.viewYaw)
    const s = Math.sin(this.viewYaw)
    const rot = (x: number, z: number): [number, number] => [x * c - z * s, x * s + z * c]
    ;[i.moveX, i.moveZ] = rot(mx*scale,mz*scale)

    // right stick sets the aim point ~9 m from the skater
    const [rx, rz] = rot(pad.axes[2] ?? 0, pad.axes[3] ?? 0)
    if (origin && Math.hypot(rx, rz) > preferences.deadzone) {
      const len = Math.hypot(rx, rz)
      i.aimX = origin.x + (rx / len) * 9
      i.aimZ = origin.z + (rz / len) * 9
    } else if (controlled) {
      // default aim: straight ahead
      i.aimX = controlled.pos.x + Math.cos(controlled.heading) * 9
      i.aimZ = controlled.pos.z + Math.sin(controlled.heading) * 9
    }

    const rt = (pad.buttons[7]?.value ?? 0) > 0.4 || pad.buttons[0]?.pressed === true
    this.released = i.shootHeld && !rt
    i.shootHeld = rt
    this.shootCharge = rt ? chargeStep(this.shootCharge, dt) : this.shootCharge

    i.shotStyle = pad.buttons[15]?.pressed ? 'snap' : pad.buttons[13]?.pressed ? 'backhand' : undefined
    i.passStyle = pad.buttons[14]?.pressed ? 'bank' : pad.buttons[12]?.pressed ? 'saucer' : 'direct'
    const passNow = pad.buttons[4]?.pressed === true || pad.buttons[2]?.pressed === true
    i.passPressed = passNow && !this.prevPass
    this.prevPass = passNow

    i.trackPuck = !!pad.buttons[5]?.pressed
    i.sprint = pad.buttons[10]?.pressed === true || (pad.buttons[6]?.value ?? 0) > 0.4
  }

  // Continue polling movement and draw inputs during stoppages.
  cancelShot() {
    this.released = this.intent.shootHeld = false
    this.shootCharge = 0
  }

  consumeCharge(): number {
    const c = this.shootCharge
    this.shootCharge = 0
    return c
  }
}
