import type { ShotKind } from '../physics/shooting'

export type StrokeKind = ShotKind | 'pass' | 'poke' | 'check' | 'receive'

// Blade offset from its resting place: angle in radians (positive toward the
// forehand side), extra reach in metres and height above the ice.
export interface BladeOffset { angle: number, reach: number, lift: number }

// [seconds after contact, angle, reach, lift]
type Key = readonly [number, number, number, number]
const strokes: Record<StrokeKind, readonly Key[]> = {
  wrist: [[0, 0.12, 0.1, 0], [0.09, -0.32, 0.32, 0.16], [0.22, -0.55, 0.3, 0.4], [0.5, 0, 0, 0]],
  snap: [[0, 0.06, 0.06, 0], [0.06, -0.18, 0.26, 0.1], [0.15, -0.25, 0.2, 0.2], [0.34, 0, 0, 0]],
  slap: [[0, 0.1, 0.05, 0], [0.07, -0.35, 0.35, 0.22], [0.2, -1.05, 0.2, 1.05], [0.34, -1.25, 0, 1.15], [0.72, 0, 0, 0]],
  oneTimer: [[0, 0.1, 0.05, 0], [0.06, -0.4, 0.35, 0.25], [0.17, -1.1, 0.2, 1.1], [0.55, 0, 0, 0]],
  backhand: [[0, -0.15, 0.1, 0], [0.1, 0.35, 0.32, 0.2], [0.24, 0.8, 0.2, 0.55], [0.52, 0, 0, 0]],
  pass: [[0, 0.1, 0.05, 0], [0.1, -0.28, 0.26, 0.05], [0.2, -0.36, 0.2, 0.08], [0.4, 0, 0, 0]],
  receive: [[0, 0, 0.12, 0], [0.09, 0.12, -0.18, 0], [0.26, 0, 0, 0]],
  poke: [[0, 0, 0, 0], [0.1, -0.1, 0.62, 0], [0.18, -0.16, 0.62, 0], [0.4, 0, 0, 0]],
  check: [[0, 0, 0, 0], [0.12, 0.55, -0.3, 0.5], [0.26, 0.4, -0.25, 0.45], [0.5, 0, 0, 0]],
}

export function strokeLength(kind: StrokeKind) {
  return strokes[kind].at(-1)![0]
}

export function sampleStroke(kind: StrokeKind, seconds: number, out: BladeOffset): BladeOffset {
  const keys = strokes[kind]
  let i = 1
  while (i < keys.length - 1 && seconds > keys[i]![0]) i++
  const a = keys[i - 1]!
  const b = keys[i]!
  let t = Math.max(0, Math.min(1, (seconds - a[0]) / (b[0] - a[0])))
  t = t * t * (3 - 2 * t)
  out.angle = a[1] + (b[1] - a[1]) * t
  out.reach = a[2] + (b[2] - a[2]) * t
  out.lift = a[3] + (b[3] - a[3]) * t
  return out
}

// Slap shot wind-up while the button is held. Short holds are wrist shots and
// keep the blade on the puck.
export function windupAmount(charge: number) {
  const t = Math.max(0, Math.min(1, (charge - 0.25) / 0.4))
  return t * t * (3 - 2 * t)
}
