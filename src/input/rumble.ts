import { preferences } from './preferences'
import { readPad } from './gamepad'

// [milliseconds, heavy motor, light motor]
const PATTERNS = {
  shot: [90, 0.15, 0.55],
  slap: [140, 0.45, 0.8],
  pass: [45, 0, 0.3],
  receive: [40, 0, 0.35],
  hitGiven: [180, 0.7, 0.4],
  hitTaken: [320, 1, 0.8],
  post: [70, 0, 0.9],
  save: [110, 0.35, 0.5],
  goal: [700, 0.8, 0.6],
  conceded: [260, 0.35, 0.1],
} as const
export type Rumble = keyof typeof PATTERNS

let busyUntil = 0
let strongest = 0

// Shake the controller. A weaker effect never cuts a stronger one short.
export function rumble(kind: Rumble, now = performance.now()): boolean {
  if (!preferences.rumble) return false
  const actuator = readPad()?.vibrationActuator
  if (!actuator?.playEffect) return false
  const [duration, strongMagnitude, weakMagnitude] = PATTERNS[kind]
  const force = strongMagnitude + weakMagnitude
  if (now < busyUntil && force < strongest) return false
  busyUntil = now + duration
  strongest = force
  // rejected when the page loses focus or the controller is unplugged
  void Promise.resolve(actuator.playEffect('dual-rumble', { duration, strongMagnitude, weakMagnitude })).catch(() => {})
  return true
}
