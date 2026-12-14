import { describe, it, expect } from 'vitest'
import { SkaterBody } from '../physics/skaterBody'
import { pickOpenMate, autoShotTarget, leadPoint } from './targeting'
import { GOAL } from '../config'

function skater(x: number, z: number, vx = 0, vz = 0): SkaterBody {
  const s = new SkaterBody()
  s.pos.set(x, 0, z)
  s.vel.set(vx, 0, vz)
  return s
}

describe('pickOpenMate', () => {
  it('prefers the open teammate ahead over a covered one', () => {
    const carrier = skater(0, 0)
    const openAhead = skater(6, -4)
    const covered = skater(8, 4)
    const defender = skater(8.5, 4.5) // right on top of `covered`
    const pick = pickOpenMate(carrier, [carrier, openAhead, covered], [defender], 1)
    expect(pick).toBe(openAhead)
  })

  it('returns null when everyone is covered', () => {
    const carrier = skater(0, 0)
    const mate = skater(5, 0)
    const defender = skater(5.5, 0.5)
    expect(pickOpenMate(carrier, [mate], [defender], 1)).toBeNull()
  })

  it('leads a moving receiver', () => {
    const receiver = skater(5, 0, 4, 0)
    const p = leadPoint(receiver)
    expect(p.x).toBeGreaterThan(5)
  })
})

describe('autoShotTarget', () => {
  it('aims at the attacked goal, far corner from the shooter', () => {
    const shooter = skater(10, 5)
    const t = autoShotTarget(shooter, 1)
    expect(t.x).toBe(GOAL.lineX)
    expect(t.z).toBeLessThan(0) // shooter on +z aims to -z corner
  })
})

it('resets instead of forcing an outlet through a waiting defender',()=>{
  const carrier=skater(-8,0)
  const outlet=skater(9,0)
  expect(pickOpenMate(carrier,[outlet],[skater(1,0)],1)).toBeNull()
})
it('prefers a short clean exit to a long contested stretch pass',()=>{
  const carrier=skater(-14,0)
  const outlet=skater(-7,5)
  const stretch=skater(8,0)
  expect(pickOpenMate(carrier,[stretch,outlet],[skater(-1,1.8)],1)).toBe(outlet)
})

it('projects crossing traffic against the receiver lead',()=>{
  const carrier=skater(0,0)
  const target=skater(12,0,0,5)
  const opponent=skater(6,5,0,-6)
  expect(pickOpenMate(carrier,[target],[opponent],1)).toBeNull()
})

it('classic aim reads the unguarded lane even when the goalie anticipates the far corner',()=>{
  for(const dir of [-1,1] as const) for(const side of [-1,1]){
    const shooter=skater(dir*19,side*0.9)
    const goalie=skater(dir*25.6,-side*0.55)
    const target=autoShotTarget(shooter,dir,goalie,shooter.pos)
    expect(target.z*side).toBeGreaterThan(0.5)
    expect(Math.abs(target.z)).toBeLessThan(GOAL.width/2-0.1)
  }
})
