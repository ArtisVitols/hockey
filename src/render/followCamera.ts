import { PerspectiveCamera, Vector3 } from 'three'
import { BANK_Y } from './lighting'
import { ROWS, rowDistance } from '../arena/seating'
import { RINK } from '../config'

export type CameraMode = 'broadcast' | 'close' | 'vertical'
export const CAMERA_MODES: CameraMode[] = ['broadcast', 'close', 'vertical']

// How calmly each view follows. `free` is how far play may drift (along x and z,
// metres) before the camera moves at all, `speed` how briskly it then catches
// up, `open` and `close` how briskly it zooms out for a pass and back in.
interface Follow { free: [number, number], speed: number, open: number, close: number }
const FOLLOW: Record<CameraMode, Follow> = {
  broadcast: { free: [3.5, 2], speed: 2.1, open: 5, close: 1.6 },
  close: { free: [1.2, 0.8], speed: 3.2, open: 5, close: 2 },
  vertical: { free: [2, 2.5], speed: 2.5, open: 6, close: 1.8 },
}
const LEAD = 0.25 // seconds the camera looks ahead of play that keeps its direction
const RECENTRE = 0.35 // share of the free drift taken back per second

// Lamps and scoreboard hang above this height and would block the view. See frame()
// for what happens up here instead of climbing further.
export const CEILING = BANK_Y - 1.5
const LENS = Math.tan(46*Math.PI/360)
const MOST = 70 // largest picture size
const BEHIND = rowDistance(ROWS-1) // metres outside the boards, above the last row

// The player's own camera distance, 1 = as designed.
export const DISTANCE = { least: 0.6, most: 1.6 }
export function readDistances(raw: string | null): Record<CameraMode, number> {
  let saved: Partial<Record<string, unknown>> = {}
  try { saved = JSON.parse(raw ?? '{}') ?? {} } catch { /* corrupt settings fall back to 1 */ }
  const pick = (mode: CameraMode) => {
    const value = saved[mode]
    return typeof value === 'number' && value >= DISTANCE.least && value <= DISTANCE.most ? value : 1
  }
  return { broadcast: pick('broadcast'), close: pick('close'), vertical: pick('vertical') }
}

const AHEAD = 0.3 // seconds of puck travel kept in frame

const _ahead = new Vector3()
const _target = new Vector3()
const _side = new Vector3()
const _up = new Vector3()
const _relative = new Vector3()
const _net = new Vector3()
const _offset = new Vector3()
const _seat = new Vector3()
const _subjects = [0,1,2,3,4].map(() => new Vector3())

const ramp = (value: number, from: number, to: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

// Critically damped spring: starts and stops gently and never overshoots.
class Glide {
  velocity = 0
  constructor(public value = 0) {}
  to(goal: number, speed: number, dt: number) {
    const gap = this.value - goal
    const push = (this.velocity + speed * gap) * dt
    const fade = Math.exp(-speed * dt)
    this.velocity = (this.velocity - speed * push) * fade
    this.value = goal + (gap + push) * fade
  }
  set(value: number) {
    this.value = value
    this.velocity = 0
  }
}

// Follow camera with three selectable views:
//  broadcast — classic side-on TV framing between skater and puck
//  close     — tight on the controlled skater, lower and nearer
//  vertical  — NHL-PC up-ice view from behind the defended net at ~45°;
//              your net sits at the bottom of the screen, theirs at the top
export class FollowCamera {
  readonly camera: PerspectiveCamera
  mode: CameraMode = 'broadcast'
  reduced = false
  distance = readDistances(null)
  private size = new Glide(20)
  private x = new Glide()
  private z = new Glide()
  private focus = new Vector3()
  private anchor = new Vector3() // where the camera is heading
  private flow = new Vector3() // direction of play, ignoring quick changes

  constructor() {
    this.camera = new PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 300)
    this.camera.position.set(0, 12.5, 17.5)
    this.camera.lookAt(0, 0, 0)
  }

  // yaw that maps screen-space input (up = away from camera) to world space;
  // broadcast/close look down -z so screen axes already match the rink
  viewYaw(defendSide: 1 | -1): number {
    if (this.mode !== 'vertical') return 0
    // camera sits at x = defendSide·D looking toward -defendSide·x, so
    // screen-right is -defendSide·z → rotate inputs by -defendSide·90°
    return -defendSide * (Math.PI / 2)
  }

  update(dt: number, skaterPos: Vector3, puckPos: Vector3, defendSide: 1 | -1, velocity?: Vector3, receiver?: Vector3): void {
    if (dt <= 0) return
    const cut = dt >= 1 // restarts ask for one long step: jump there
    if (this.mode === 'close') {
      _target.copy(skaterPos).lerp(puckPos, 0.15)
      _target.x = Math.max(-27, Math.min(27, _target.x))
      _offset.set(0, 6.5, 9)
    } else if (this.mode === 'vertical') {
      _target.copy(skaterPos).lerp(puckPos, 0.3)
      // keep both nets reachable in frame; don't chase into the corners
      _target.x = Math.max(-18, Math.min(18, _target.x))
      _target.z = Math.max(-10, Math.min(10, _target.z))
      // bias the frame up-ice so more of the attack is visible
      _target.x -= defendSide * 4
      _offset.set(defendSide * 16, 15, 0)
    } else {
      _target.copy(skaterPos).lerp(puckPos, 0.35)
      _target.x = Math.max(-24, Math.min(24, _target.x))
      _offset.set(0, 12.5, 17.5)
    }
    const gap = skaterPos.distanceTo(puckPos)
    if (gap > 4) _target.lerp(puckPos,Math.min(0.35,(gap-4)*0.03))
    if (receiver) _target.lerp(receiver,0.16)
    const nearNet = ramp(Math.abs(puckPos.x),14,20)*(1-ramp(Math.abs(puckPos.z),8,12))
    _net.set(Math.sign(puckPos.x)*26.5,0.6,0)
    _target.lerp(_net,0.14*nearNet)

    // A puck that bounces back and forth barely changes the flow; a rush does.
    const { free, speed, open, close } = FOLLOW[this.mode]
    if (cut || !velocity || this.reduced) this.flow.set(0,0,0)
    else this.flow.lerp(velocity,1-Math.exp(-1.6*dt))
    _target.addScaledVector(this.flow,LEAD)

    if (cut) {
      this.anchor.copy(_target)
      this.x.set(_target.x)
      this.z.set(_target.z)
    } else {
      this.anchor.lerp(_target,1-Math.exp(-RECENTRE*dt))
      const dx = _target.x-this.anchor.x, dz = _target.z-this.anchor.z
      const out = Math.hypot(dx/free[0],dz/free[1])
      if (out > 1) {
        this.anchor.x += dx*(1-1/out)
        this.anchor.z += dz*(1-1/out)
      }
      const pace = this.reduced ? speed*0.7 : speed
      this.x.to(this.anchor.x,pace,dt)
      this.z.to(this.anchor.z,pace,dt)
    }
    this.focus.set(this.x.value,0.5,this.z.value)

    // Everything that has to be in the picture
    const own = this.distance[this.mode]
    let count = 0
    const fit = (point:Vector3) => { (_subjects[count++]!).copy(point) }
    fit(puckPos)
    // make room before a fast puck gets there
    if (velocity && !cut) {
      _ahead.copy(puckPos).addScaledVector(velocity,AHEAD)
      _ahead.set(Math.max(-29,Math.min(29,_ahead.x)),puckPos.y,Math.max(-14,Math.min(14,_ahead.z)))
      fit(_ahead)
    }
    fit(skaterPos)
    if (receiver) fit(receiver)
    if (nearNet > 0) fit(_net.lerpVectors(puckPos,_net,nearNet))
    // Open briskly for passes, ease back in slowly once the play settles.
    const least = Math.max(_offset.length()*own,this.reduced ? 30 : 0)
    // a closer camera lets play come nearer to the edge, a farther one less so
    const edge = 0.84/Math.sqrt(own)
    const shows = (size:number) => {
      const lens = this.frame(size)
      const distance = _seat.length()
      _seat.divideScalar(distance)
      _side.crossVectors(this.camera.up,_seat).normalize()
      _up.crossVectors(_seat,_side)
      const half = LENS*lens*edge
      for (let i = 0; i < count; i++) {
        _relative.subVectors(_subjects[i]!,this.focus)
        const reach = (distance-_relative.dot(_seat))*half
        if (Math.abs(_relative.dot(_up)) > reach || Math.abs(_relative.dot(_side)) > reach*this.camera.aspect) return false
      }
      return true
    }
    let size = least
    if (!shows(least)) {
      let low = least
      size = MOST
      for (let i = 0; i < 12; i++) {
        const middle = (low+size)/2
        if (shows(middle)) size = middle
        else low = middle
      }
    }
    if (cut) this.size.set(size)
    else this.size.to(size,size > this.size.value ? open : close,dt)
    const fov = Math.atan(LENS*this.frame(this.size.value))*360/Math.PI
    this.camera.position.copy(this.focus).add(_seat)
    if (Math.abs(fov-this.camera.fov) > 0.001) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
    this.camera.lookAt(this.focus)
  }

  // Turns a picture size (camera distance in metres) into the camera's seat
  // relative to the focus, and returns how much wider the lens gets. Below the
  // lamps it backs away along the view's own angle. At the height limit it
  // slides back over the stands and widens the lens, half of each.
  private frame(size: number): number {
    const length = _offset.length()
    const highest = (CEILING-this.focus.y)*length/_offset.y
    const beyond = Math.max(1,size/highest)
    _seat.copy(_offset).multiplyScalar(Math.min(size,highest)/length)
    _seat.x *= Math.sqrt(beyond)
    _seat.z *= Math.sqrt(beyond)
    // the back wall of the arena stops the slide, the lens covers the rest
    const wanted = _seat.length()
    const room = (seat: number, focus: number, half: number) =>
      Math.max(-half-BEHIND-focus,Math.min(half+BEHIND-focus,seat))
    _seat.x = room(_seat.x,this.focus.x,RINK.halfLength)
    _seat.z = room(_seat.z,this.focus.z,RINK.halfWidth)
    return Math.sqrt(beyond)*wanted/_seat.length()
  }
}
