import { RINK, GOAL } from '../config'

// Signed distance from a point on the ice to the board boundary.
// Negative inside the rink, positive outside.
export function boardsSDF(x: number, z: number): number {
  const qx = Math.abs(x) - (RINK.halfLength - RINK.cornerRadius)
  const qz = Math.abs(z) - (RINK.halfWidth - RINK.cornerRadius)
  const mx = Math.max(qx, 0)
  const mz = Math.max(qz, 0)
  return Math.min(Math.max(qx, qz), 0) + Math.hypot(mx, mz) - RINK.cornerRadius
}

// Inward-pointing boundary normal at (x, z), via central differences.
export function boardsNormal(x: number, z: number): { nx: number; nz: number } {
  const e = 0.01
  const dx = boardsSDF(x + e, z) - boardsSDF(x - e, z)
  const dz = boardsSDF(x, z + e) - boardsSDF(x, z - e)
  const len = Math.hypot(dx, dz) || 1
  // SDF gradient points outward; the inward normal is its negation.
  return { nx: -dx / len, nz: -dz / len }
}

// Sample the rounded-rect perimeter as a closed polyline (counter-clockwise
// seen from above), for building board/glass wall ribbons. `outset` moves the
// line that many metres outside the boards.
export function perimeterPoints(segmentsPerCorner = 16, segmentsPerSide = 24, outset = 0): Array<{ x: number; z: number }> {
  const hl = RINK.halfLength + outset
  const hw = RINK.halfWidth + outset
  const r = RINK.cornerRadius + outset
  const pts: Array<{ x: number; z: number }> = []

  const arc = (cx: number, cz: number, a0: number, a1: number) => {
    for (let i = 0; i < segmentsPerCorner; i++) {
      const t = a0 + ((a1 - a0) * i) / segmentsPerCorner
      pts.push({ x: cx + r * Math.cos(t), z: cz + r * Math.sin(t) })
    }
  }
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    for (let i = 0; i < segmentsPerSide; i++) {
      const t = i / segmentsPerSide
      pts.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t })
    }
  }

  line(hl - r, hw, -(hl - r), hw)
  arc(-(hl - r), hw - r, Math.PI / 2, Math.PI)
  line(-hl, hw - r, -hl, -(hw - r))
  arc(-(hl - r), -(hw - r), Math.PI, Math.PI * 1.5)
  line(-(hl - r), -hw, hl - r, -hw)
  arc(hl - r, -(hw - r), Math.PI * 1.5, Math.PI * 2)
  line(hl, -(hw - r), hl, hw - r)
  arc(hl - r, hw - r, 0, Math.PI / 2)
  return pts
}

// Push a circle (skater footprint) out of the two goal frames, treated as
// solid boxes from the goal line back to the net's depth. Mutates pos and
// strips the velocity component driving into the frame. Returns true on
// contact.
export function collideCircleWithNets(
  pos: { x: number; z: number },
  vel: { x: number; z: number },
  radius: number,
): boolean {
  let hit = false
  const halfD = GOAL.depth / 2
  const halfW = GOAL.width / 2
  for (const side of [1, -1]) {
    const cx = side * (GOAL.lineX + halfD)
    // closest point on the box to the circle center
    const qx = Math.max(cx - halfD, Math.min(cx + halfD, pos.x))
    const qz = Math.max(-halfW, Math.min(halfW, pos.z))
    let dx = pos.x - qx
    let dz = pos.z - qz
    let d = Math.hypot(dx, dz)
    if (d >= radius) continue
    if (d < 1e-6) {
      // center inside the box: exit through the nearest face
      const ex = halfD - Math.abs(pos.x - cx)
      const ez = halfW - Math.abs(pos.z)
      if (ex < ez) {
        dx = Math.sign(pos.x - cx) || side
        dz = 0
        pos.x = cx + dx * halfD
      } else {
        dx = 0
        dz = Math.sign(pos.z) || 1
        pos.z = dz * halfW
      }
      d = 0
    } else {
      dx /= d
      dz /= d
    }
    const push = radius - d
    pos.x += dx * push
    pos.z += dz * push
    const vn = vel.x * dx + vel.z * dz
    if (vn < 0) {
      vel.x -= vn * dx
      vel.z -= vn * dz
    }
    hit = true
  }
  return hit
}

// Is (x, y, z) inside goal frame `side`'s netted volume (behind the line)?
export function insideNet(side: 1 | -1, x: number, y: number, z: number): boolean {
  const ax = x * side
  return ax > GOAL.lineX && ax < GOAL.lineX + GOAL.depth && Math.abs(z) < GOAL.width / 2 && y < GOAL.height
}
