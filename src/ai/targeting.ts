import { planPass } from '../physics/passing'
import { GOAL } from '../config'
import type { SkaterBody } from '../physics/skaterBody'

// Compare the two shooting lanes at the keeper's depth, allowing for
// lateral momentum. A pulled keeper or a tie leaves the far corner open.
export function autoShotTarget(shooter: SkaterBody, attackDir: 1 | -1,
  keeper?: SkaterBody, origin: {x:number,z:number}=shooter.pos) {
  const x = attackDir * GOAL.lineX
  const corner = GOAL.width/2 - 0.16
  const far = shooter.pos.z >= 0 ? -corner : corner
  const distance = (x-origin.x)*attackDir
  if (!keeper || distance < 0.5) return {x,z:far}
  const travel = (keeper.pos.x-origin.x)*attackDir
  if (travel<=0 || travel>=distance) return {x,z:far}
  const projected = keeper.pos.z + keeper.vel.z * Math.min(0.16,travel/24)
  const gap = (z:number) => Math.abs(origin.z+(z-origin.z)*travel/distance-projected)
  return {x,z:gap(-far)>gap(far)+0.04 ? -far : far}
}

// Most-open teammate biased toward the attack. Shared by the AI carrier
// brain and the classic control scheme's auto-pass.
export function pickOpenMate(
  carrier: SkaterBody,
  mates: readonly SkaterBody[],
  opponents: readonly SkaterBody[],
  attackDir: 1 | -1,
  minOpenness = 2.5,
): SkaterBody | null {
  let best: SkaterBody | null = null
  let bestScore = -Infinity
  for (const m of mates) {
    if (m === carrier) continue
    const ahead = (m.pos.x - carrier.pos.x) * attackDir
    if (m.stunTimer > 0) continue
    const { end,flight } = planPass(carrier.pos.x,carrier.pos.z,m,'direct')
    const dx = end.x - carrier.pos.x
    const dz = end.z - carrier.pos.z
    const dist = Math.hypot(dx,dz)
    let nearestOpp = 9
    let risk = 0
    for (const o of opponents) {
      if (o.stunTimer > 0) continue
      nearestOpp = Math.min(nearestOpp, Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z))
      // Minimize relative separation over the flight instead of sampling
      // at the defender's current projection on the passing lane.
      const lead = Math.min(0.65,flight)
      const vx = dx - o.vel.x*lead
      const vz = dz - o.vel.z*lead
      const x = o.pos.x - carrier.pos.x
      const z = o.pos.z - carrier.pos.z
      const t = Math.min(1,(x*vx+z*vz)/(vx*vx+vz*vz || 1))
      if (t <= 0) continue
      const gap = Math.hypot(x-vx*t,z-vz*t)
      risk = Math.max(risk,1-gap/(2+0.9*flight*t))
    }
    // Reject a closed lane and discount long routes that give coverage time to recover.
    if (risk > 0.6 && dist > 5) continue
    const score = ahead + nearestOpp * 1.25 - risk * 17 - Math.max(0, dist - 9) * 2.3
    if (nearestOpp > minOpenness && score > bestScore) {
      best = m
      bestScore = score
    }
  }
  return best
}

// Pass aim point for a chosen receiver, led by their velocity.
export function leadPoint(receiver: SkaterBody): { x: number; z: number } {
  return { x: receiver.pos.x + receiver.vel.x * 0.35, z: receiver.pos.z + receiver.vel.z * 0.35 }
}
