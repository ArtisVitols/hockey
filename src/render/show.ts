import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { RINK } from '../config'
import { SkaterBody } from '../physics/skaterBody'

export type Scene = 'intro' | 'trophy'
export interface Pose { x: number, z: number, vx: number, vz: number, heading: number }
export interface Actor { team: 0 | 1, slot: number } // slot 5 is the goalie, 6 the spare forward

export const TEAM_SECONDS = 4.6 // one club's entrance
export const INTRO_SECONDS = TEAM_SECONDS * 2 + 3
export const TROPHY_SECONDS = 16
const GAP = 0.42
const SPEED = 7.4
const SLOWING = 5.5
const GATE = 2.4
const PARTS = 40

const angle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t

// Skates from the bench gate to a place on the club's own blue line and turns
// to centre ice. `side` is the half the club defends. Null: not on the ice yet.
export function introPose(side: -1 | 1, order: number, seconds: number): Pose | null {
  const t = seconds - order * GAP
  if (t < 0) return null
  const endX = side * (RINK.blueLineFromCenter + 0.7)
  const endZ = 6.6 - order * 2.5
  const startX = side * GATE
  const startZ = -RINK.halfWidth + 0.9
  const bendX = side * 1.6
  const at = (s: number): [number, number] => {
    const a = (1 - s) ** 2, b = 2 * s * (1 - s), c = s * s
    return [a * startX + b * bendX + c * endX, a * startZ + b * endZ + c * endZ]
  }
  // distance along the curve, because even steps of `s` are not even in metres
  const marks = [0]
  let [px, pz] = [startX, startZ]
  for (let i = 1; i <= PARTS; i++) {
    const [x, z] = at(i / PARTS)
    marks.push(marks[i - 1]! + Math.hypot(x - px, z - pz))
    ;[px, pz] = [x, z]
  }
  const length = marks[PARTS]!
  // steady speed, then an even brake that ends exactly on the spot
  const brake = Math.min(SPEED / SLOWING, length / SPEED)
  const cruise = length / SPEED - brake / 2
  const speed = t < cruise ? SPEED : Math.max(0, SPEED * (1 - (t - cruise) / brake))
  const covered = t < cruise ? SPEED * t : length - speed * speed / SPEED * brake / 2
  let i = 0
  while (i < PARTS - 1 && marks[i + 1]! < covered) i++
  const s = Math.min(1, (i + (covered - marks[i]!) / (marks[i + 1]! - marks[i]!)) / PARTS)
  const [x, z] = at(s)
  const [ax, az] = at(Math.max(0, s - 0.01))
  const [bx, bz] = at(Math.min(1, s + 0.01))
  const course = Math.atan2(bz - az, bx - ax)
  const face = side > 0 ? Math.PI : 0
  return { x, z, vx: Math.cos(course) * speed, vz: Math.sin(course) * speed,
    heading: angle(course, face, MathUtils.smoothstep(t, cruise + brake * 0.5, cruise + brake + 0.35)) }
}

// Champions stand in an arc behind the trophy, facing the camera side (+z).
export function trophyPose(slot: number): Pose {
  const place = [0, 1, -1, 2, -2, 3, -3][slot]!
  const a = -Math.PI / 2 + place * 0.42
  const x = Math.cos(a) * 2.5
  const z = Math.sin(a) * 2
  return { x, z, vx: 0, vz: 0, heading: Math.atan2(2.6 - z, -x * 0.5) }
}

const _look = new Vector3()

// Short scenes before and after a match. Like the goal replay they move
// stand-in bodies, so the simulation is neither stepped nor changed.
export class ShowDirector {
  active = false
  shown = 0
  scene: Scene = 'intro'
  // club on screen; null once both stand on the ice
  club: 0 | 1 | null = 0
  readonly stand: SkaterBody[]
  readonly focus = new Vector3()
  private readonly visible: boolean[]
  private fov = 46
  private champions: 0 | 1 = 0
  private sides: [-1 | 1, -1 | 1] = [-1, 1]

  constructor(private readonly actors: readonly Actor[], private readonly reset: () => void) {
    this.stand = actors.map(() => new SkaterBody())
    this.visible = actors.map(() => false)
  }

  start(scene: Scene, camera: PerspectiveCamera, sides: [-1 | 1, -1 | 1], champions: 0 | 1 = 0) {
    Object.assign(this, { active: true, scene, shown: 0, sides, champions, club: 0 })
    this.fov = camera.fov
    this.focus.set(0, 1, 0)
    this.reset()
    this.place()
  }

  stop(camera: PerspectiveCamera) {
    if (!this.active) return
    this.active = false
    camera.fov = this.fov
    camera.updateProjectionMatrix()
    this.reset()
  }

  onIce(i: number) { return this.visible[i]! }

  private place() {
    let x = 0, z = 0, n = 0
    this.club = this.scene === 'trophy' ? this.champions : this.shown < TEAM_SECONDS ? 0 : this.shown < TEAM_SECONDS * 2 ? 1 : null
    this.actors.forEach(({ team, slot }, i) => {
      // the goalie leads his club out, the spare forward stays on the bench
      const pose = this.scene === 'trophy' ? (team === this.champions && slot < 6 ? trophyPose(slot) : null)
        : slot === 6 ? null : introPose(this.sides[team], slot === 5 ? 0 : slot + 1, this.shown - team * TEAM_SECONDS)
      this.visible[i] = !!pose
      if (!pose) return
      const body = this.stand[i]!
      body.pos.set(pose.x, 0, pose.z)
      body.prevPos.copy(body.pos)
      body.vel.set(pose.vx, 0, pose.vz)
      body.heading = pose.heading
      body.stickOffset = 0
      const speed = Math.hypot(pose.vx, pose.vz)
      body.motion = speed > 0.4 ? 'stride' : 'glide'
      body.braking = false
      if (this.scene === 'intro' && team === this.club) { x += pose.x; z += pose.z; n++ }
    })
    if (n) this.focus.set(x / n, 1.1, z / n)
  }

  // Returns false when the scene is over.
  update(dt: number, camera: PerspectiveCamera): boolean {
    this.shown += dt
    if (this.shown >= (this.scene === 'intro' ? INTRO_SECONDS : TROPHY_SECONDS)) return false
    const before = _look.copy(this.focus)
    this.place()
    if (this.scene === 'trophy') {
      const turn = Math.sin(this.shown * 0.32 - 0.5) * 0.6
      const near = MathUtils.lerp(9.5, 6.2, MathUtils.smoothstep(this.shown, 0, 5))
      camera.position.set(Math.sin(turn) * near, 1.75 + Math.sin(this.shown * 0.21) * 0.35, Math.cos(turn) * near)
      camera.fov = 42
      camera.lookAt(_look.set(0, 1.25, -0.6))
    } else if (this.club !== null) {
      const side = this.sides[this.club]
      const t = this.shown - this.club * TEAM_SECONDS
      const jump = t < dt * 1.5
      if (!jump) this.focus.lerpVectors(before.clone(), this.focus, 1 - Math.exp(-3.5 * dt))
      camera.position.set(side * (0.4 - t * 0.35), 1.5 + t * 0.12, 9.6)
      camera.fov = 40
      camera.lookAt(this.focus)
    } else {
      const t = MathUtils.smoothstep(this.shown, TEAM_SECONDS * 2, INTRO_SECONDS)
      camera.position.set(0, MathUtils.lerp(3.2, 8.5, t), MathUtils.lerp(12.5, 14, t))
      camera.fov = 62
      camera.lookAt(0, 0.6, MathUtils.lerp(-1, 0, t))
    }
    camera.updateProjectionMatrix()
    return true
  }
}
