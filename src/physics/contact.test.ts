import { GOAL } from '../config'
import { expect,test,vi } from 'vitest'
import { RandomStream } from '../core/random'
import { emptyIntent } from '../input/intent'
import { boardsSDF } from './geometry'
import { World } from './world'
import { SKATER_RADIUS as r } from './skaterBody'

test('1,000 four-body contacts separate and stay in bounds', () => {
  const starts = [[30,0],[26.5,0.9],[28,12],[0,14.58],[0,0]] as const
  let worst = 0
  let failure = 0
  for (let seed=1;seed<=1000;seed++) {
    const w = new World(seed)
    const random = new RandomStream(seed).next
    const [x,z] = starts[seed%starts.length]!
    for (let i=0;i<4;i++) {
      const body = w.addSkater(seed%2 ? x : -x,z)
      w.intents.set(body,emptyIntent())
      if (seed%3) body.vel.set(random()*10-5,0,random()*10-5)
    }
    for (let i=0;i<60;i++) w.step(1/120)
    for (const body of w.skaters) {
      let depth = boardsSDF(body.pos.x,body.pos.z)+r
      const netDistance = Math.hypot(Math.max(0,Math.abs(Math.abs(body.pos.x)-GOAL.lineX-GOAL.depth/2)-GOAL.depth/2),
        Math.max(0,Math.abs(body.pos.z)-GOAL.width/2))
      depth = Math.max(depth,r-netDistance)
      for (const other of w.skaters) {
        if (body !== other) depth = Math.max(depth,2*r-body.pos.distanceTo(other.pos))
      }
      if (!Number.isFinite(depth+body.vel.length())) throw Error('Invalid state seed '+seed)
      if (depth>worst) { worst=depth; failure=seed }
    }
  }
  expect(worst,'largest penetration at seed '+failure).toBeLessThan(0.02)
})
test('only legal closing hits trigger one contact event', () => {
  for (const [heading,speed,legal] of [[0,5,true],[Math.PI,5,false],[0,-5,false]] as const) {
    const w = new World()
    const hitter = w.addSkater(0,0), victim = w.addSkater(1,0)
    w.teamOf.set(hitter,0)
    w.teamOf.set(victim,1)
    w.onAction = vi.fn()
    w.onStumble = vi.fn()
    hitter.heading=heading
    hitter.vel.x=speed
    w.bodyCheck(hitter)
    w.bodyCheck(hitter)
    expect(w.onAction).toHaveBeenCalledTimes(legal?1:0)
    expect(w.onStumble).toHaveBeenCalledTimes(legal?1:0)
    expect(victim.stunTimer>0).toBe(legal)
  }
})
