import type { SkaterBody } from './skaterBody'
import type { Puck } from './puck'

export type SaveRegion = 'stick' | 'pad' | 'torso' | 'glove' | 'blocker'
export interface SaveContact {
  t: number
  nx: number
  nz: number
  region: SaveRegion
}

// Sweep the puck against the moving keeper. Radii include puck clearance.
// Pads open sideways as the goalie drops, without making the body deeper.
export function keeperContact(puck: Puck, g: SkaterBody, drop: number): SaveContact | null {
  const x = puck.prevPos.x - g.prevPos.x
  const z = puck.prevPos.z - g.prevPos.z
  const vx = puck.pos.x - g.pos.x - x
  const vz = puck.pos.z - g.pos.z - z
  const speed2 = vx*vx + vz*vz
  const fx = Math.cos(g.heading)
  const fz = Math.sin(g.heading)
  let hit: SaveContact | null = null
  function test(region: SaveRegion, forward: number, side: number, r: number, low: number, high: number) {
    const dx = x - forward*fx + side*fz
    const dz = z - forward*fz - side*fx
    const along = dx*vx + dz*vz
    const c = dx*dx + dz*dz - r*r
    if (along >= 0 && c >= 0) return
    const disc = along*along - speed2*c
    if (disc < 0) return
    const t = c < 0 ? 0 : (-along-Math.sqrt(disc))/speed2
    if (!(t >= 0 && t <= 1) || (hit && hit.t <= t)) return
    const y = puck.prevPos.y + (puck.pos.y-puck.prevPos.y)*t
    if (y < low || y > high) return
    const length = Math.hypot(dx+vx*t,dz+vz*t)
    const nx = length ? (dx+vx*t)/length : fx
    const nz = length ? (dz+vz*t)/length : fz
    if (nx*vx+nz*vz < 0) hit = { t,nx,nz,region }
  }
  test('stick',0.32,0,0.135,0,0.12)
  test('torso',0,0,0.31,0.36-drop*0.12,1.18-drop*0.28)
  for (const sign of [-1,1]) {
    test('pad',0.06,sign*0.155,0.175,0,0.53-drop*0.18)
    if (drop > 0) test('pad',0.06,sign*(0.155+drop*0.325),0.18,0,0.30)
    test(sign > 0 ? 'glove' : 'blocker',0.1,sign*0.415,0.155,0.55-drop*0.22,1.04-drop*0.25)
  }
  return hit
}
