import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { GOAL, RINK } from '../config'
import type { AnimController } from '../players/animController'
import type { World } from '../physics/world'
import { SkaterBody } from '../physics/skaterBody'

const RATE = 60 // recorded frames per second
const SECONDS = 9
const FRAMES = RATE * SECONDS
const FIELDS = 8 // x z vx vz heading stick motion/braking on-ice
const MOTIONS = ['glide', 'stride', 'sprint', 'stop', 'pivot', 'shuffle', 'backskate', 'crossover'] as const

const BEFORE = 4 // seconds shown before the goal
const AFTER = 0.8
const SLOW = 0.35

// body -1 is not tied to a player, such as the net being hit
type Play = (anim?: AnimController) => void
interface Act { at: number, body: number, play: Play }

const turn = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t

// Remembers the last seconds of play as poses and animation triggers. Playing
// them back moves stand-in bodies, so the simulation itself never rewinds.
export class ReplayRecorder {
  readonly stand: SkaterBody[]
  readonly puck = new Vector3()
  private readonly data: Float32Array
  private readonly puckData: Float32Array
  private readonly owners: Int8Array
  private acts: Act[] = []
  private count = 0 // frames written since the last clear
  private clock = 0
  // where playback stands, as a frame number
  private cursor = 0
  private from = 0
  private to = 0
  private goalFrame = 0
  owner = -1

  // `always` are shown in every frame: officials are not part of the world
  constructor(private readonly bodies: readonly SkaterBody[], private readonly always: readonly SkaterBody[] = [], private readonly size = FRAMES) {
    this.stand = bodies.map(() => new SkaterBody())
    this.data = new Float32Array(size * bodies.length * FIELDS)
    this.puckData = new Float32Array(size * 3)
    this.owners = new Int8Array(size)
  }

  // A copy of the marked goal that outlives the running recording.
  keep(): ReplayRecorder | null {
    if (!this.cue()) return null
    const { from, to } = this
    const clip = new ReplayRecorder(this.bodies, this.always, to - from + 1)
    const row = this.bodies.length * FIELDS
    for (let i = 0; i < clip.size; i++) {
      const slot = this.slot(from + i)
      clip.data.set(this.data.subarray(slot * row, (slot + 1) * row), i * row)
      clip.puckData.set(this.puckData.subarray(slot * 3, slot * 3 + 3), i * 3)
      clip.owners[i] = this.owners[slot]!
    }
    clip.acts = this.acts.filter(a => a.at >= from && a.at <= to).map(a => ({ ...a, at: a.at - from }))
    clip.count = clip.size
    clip.goalFrame = this.goalFrame - from
    return clip
  }

  private slot(n: number) { return ((n % this.size) + this.size) % this.size }

  clear() {
    this.count = this.clock = 0
    this.acts.length = 0
  }

  // Call once per simulation step.
  record(dt: number, world: World) {
    this.clock += dt
    if (this.count && this.clock < 1 / RATE - 1e-6) return
    this.clock = 0
    const slot = this.count % FRAMES
    this.bodies.forEach((b, i) => {
      const at = (slot * this.bodies.length + i) * FIELDS
      this.data[at] = b.pos.x
      this.data[at + 1] = b.pos.z
      this.data[at + 2] = b.vel.x
      this.data[at + 3] = b.vel.z
      this.data[at + 4] = b.heading
      this.data[at + 5] = b.stickOffset
      this.data[at + 6] = MOTIONS.indexOf(b.motion) + (b.braking ? 16 : 0)
      this.data[at + 7] = world.skaters.includes(b) || this.always.includes(b) ? 1 : 0
    })
    world.puck.pos.toArray(this.puckData, slot * 3)
    this.owners[slot] = world.possession.owner ? this.bodies.indexOf(world.possession.owner) : -1
    this.count++
    while (this.acts.length && this.acts[0]!.at < this.count - this.size) this.acts.shift()
  }

  act(body: SkaterBody | null, play: Play) {
    this.acts.push({ at: this.count, body: body ? this.bodies.indexOf(body) : -1, play })
  }

  // The puck is over the line now.
  mark() { this.goalFrame = this.count }

  // Prepare the marked goal; false when too little was recorded.
  cue(): boolean {
    const first = Math.max(0, this.count - this.size)
    this.from = Math.max(first, this.goalFrame - BEFORE * RATE)
    this.to = Math.min(this.count - 1, this.goalFrame + AFTER * RATE)
    this.rewind()
    return this.goalFrame - this.from > RATE
  }

  rewind() {
    this.cursor = this.from
    this.sample()
  }

  get time() { return (this.cursor - this.goalFrame) / RATE }
  get done() { return this.cursor >= this.to }

  // Advance playback and hand out the animation triggers passed on the way.
  step(seconds: number, play: (body: number, play: Play) => void) {
    const next = Math.min(this.to, this.cursor + seconds * RATE)
    for (const act of this.acts) if (act.at >= this.cursor && act.at < next) play(act.body, act.play)
    this.cursor = next
    this.sample()
  }

  onIce(index: number) {
    return this.data[(this.slot(Math.floor(this.cursor)) * this.bodies.length + index) * FIELDS + 7] === 1
  }

  private sample() {
    const frame = Math.floor(this.cursor)
    const t = this.cursor - frame
    const a = this.slot(frame)
    const b = this.slot(Math.min(this.to, frame + 1))
    const n = this.bodies.length
    this.stand.forEach((body, i) => {
      const p = (a * n + i) * FIELDS
      const q = (b * n + i) * FIELDS
      const mix = (k: number) => MathUtils.lerp(this.data[p + k]!, this.data[q + k]!, t)
      body.pos.set(mix(0), 0, mix(1))
      body.prevPos.copy(body.pos)
      body.vel.set(mix(2), 0, mix(3))
      body.heading = turn(this.data[p + 4]!, this.data[q + 4]!, t)
      body.stickOffset = mix(5)
      const code = this.data[p + 6]!
      body.braking = code >= 16
      body.motion = MOTIONS[code % 16]!
    })
    this.puck.fromArray(this.puckData, a * 3)
    this.puck.lerp(_next.fromArray(this.puckData, b * 3), t)
    this.owner = this.owners[a]!
  }
}
const _next = new Vector3()

const _look = new Vector3()
const _spot = new Vector3()

// Two looks at a goal: the build-up from ice level beside the play, slowing
// down for the shot, then the finish again from above the net in slow motion.
export class ReplayDirector {
  active = false
  // time scale of the picture, for animation and effects
  speed = 1
  // seconds on screen
  shown = 0
  private shot = 0
  private readonly focus = new Vector3()
  private fov = 46
  private side: 1 | -1 = 1

  constructor(public recorder: ReplayRecorder, private readonly reset: () => void) {}

  start(goalSide: 1 | -1, camera: PerspectiveCamera, recorder = this.recorder): boolean {
    this.recorder = recorder
    if (!this.recorder.cue()) return false
    this.active = true
    this.side = goalSide
    this.shot = this.shown = 0
    this.fov = camera.fov
    this.focus.copy(this.recorder.puck)
    this.reset()
    return true
  }

  stop(camera: PerspectiveCamera) {
    if (!this.active) return
    this.active = false
    camera.fov = this.fov
    camera.updateProjectionMatrix()
    this.reset()
  }

  // Returns false once both looks have been shown.
  update(dt: number, camera: PerspectiveCamera, play: (body: number, play: Play) => void): boolean {
    const { recorder } = this
    this.shown += dt
    if (recorder.done) {
      if (++this.shot > 1) return false
      recorder.rewind()
      this.reset()
      // second look: only the finish
      while (recorder.time < -1.4) recorder.step(1 / RATE, play)
      this.focus.copy(recorder.puck)
    }
    const slow = this.shot === 1 || recorder.time > -0.9
    this.speed = MathUtils.damp(this.speed, slow ? SLOW : 1, 6, dt)
    recorder.step(dt * this.speed, play)
    this.focus.lerp(recorder.puck, 1 - Math.exp(-7 * dt))
    const net = this.side * GOAL.lineX
    if (this.shot === 0) {
      _spot.set(MathUtils.clamp(this.focus.x - this.side * 3, -21, 21), 2.3, Math.min(RINK.halfWidth - 1.2, this.focus.z + 9.5))
      _look.copy(this.focus).lerp(_next.set(net, 0, 0), 0.22).setY(0.7)
      camera.fov = 38
    } else {
      _spot.set(net + this.side * 2.6, 4.1, 1.6)
      _look.copy(this.focus).lerp(_next.set(net - this.side * 3, 0, 0), 0.45).setY(0.35)
      camera.fov = 52
    }
    camera.position.copy(_spot)
    camera.lookAt(_look)
    camera.updateProjectionMatrix()
    return true
  }
}
