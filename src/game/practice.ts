import type { SkaterBody } from '../physics/skaterBody'
import type { GameSession } from './session'

export const drills = {
  free: 'Free skate',
  open: 'Open net',
  guarded: 'Guarded slot',
  rush: 'Breakaway',
  passing: 'Passing',
}
export type Drill = keyof typeof drills

// Mirrored shooting lanes at five distances. Keep fixed for cross-device comparisons.
export const slotLayouts = [
  [20, 0.6], [20,-0.6], [19,2], [19,-2], [21,1], [21,-1],
  [17,3], [17,-3], [22,1.8], [22,-1.8],
] as const

export function placeDrill(session: GameSession, drill: Drill, layout: number) {
  const {world,teams,goalies,match} = session
  const [x,z] = slotLayouts[layout]!
  const shooter = teams[0][0]!
  const active = [shooter]
  const set = (b: SkaterBody, x: number, z: number, angle: number) => {
    b.pos.set(x,0,z)
    b.prevPos.copy(b.pos)
    b.vel.set(0,0,0)
    b.heading = angle
    b.stickOffset = 0
  }
  set(shooter, drill === 'free' ? 0 : drill === 'rush' ? -4 : drill === 'passing' ? 5 : x,
    drill === 'free' ? 0 : z, 0)
  world.blockers.clear()
  if (drill === 'guarded' || drill === 'rush') {
    const keeper = goalies[1]
    set(keeper,25.6,0,Math.PI)
    active.push(keeper)
    world.blockers.add(keeper)
  }
  if (drill === 'passing') {
    for (const [index, side] of [[1,-1],[2,1]] as const) {
      const mate = teams[0][index]!
      set(mate,13,side*5,Math.PI)
      active.push(mate)
    }
  }
  world.skaters.splice(0,world.skaters.length,...active)
  world.placePuck(shooter.pos.x + 1.05, shooter.pos.z)
  world.possession.owner = shooter
  match.phase = 'play'
}
