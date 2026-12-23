import { PerspectiveCamera, Vector3 } from 'three'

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

const AHEAD = 0.3 // seconds of puck travel kept in frame

const _ahead = new Vector3()
const _target = new Vector3()
const _side = new Vector3()
const _up = new Vector3()
const _relative = new Vector3()
const _net = new Vector3()
const _offset = new Vector3()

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
  private zoom = new Glide(1)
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

    // Project on a fixed camera basis. For every subject, solve for the
    // distance required by each half-frustum, accounting for its depth.
    const base = _offset.length()
    _offset.normalize()
    _side.crossVectors(this.camera.up,_offset).normalize()
    _up.crossVectors(_offset,_side)
    const half = Math.tan(this.camera.fov*Math.PI/360)*0.84
    const width = half*this.camera.aspect
    let distance = this.reduced ? Math.max(base,30) : base
    const fit = (point:Vector3) => {
      _relative.subVectors(point,this.focus)
      distance = Math.max(distance,_relative.dot(_offset)+Math.max(
        Math.abs(_relative.dot(_side))/width,Math.abs(_relative.dot(_up))/half))
    }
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
    const scale = distance/base
    if (cut) this.zoom.set(scale)
    else this.zoom.to(scale,scale > this.zoom.value ? open : close,dt)
    this.camera.position.copy(this.focus).addScaledVector(_offset,base*this.zoom.value)
    this.camera.lookAt(this.focus)
  }
}
