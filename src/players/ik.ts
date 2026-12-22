import { Quaternion, Vector3, type Object3D } from 'three'

const _axis = new Vector3()
const _bend = new Vector3()

// Place the elbow of a two-segment limb. `wrist` is pulled back onto the
// reachable shell when the target is too far or too close, so the result
// always satisfies both segment lengths. Returns false when it was moved.
export function solveElbow(shoulder: Vector3, wrist: Vector3, upper: number, lower: number, pole: Vector3, elbow: Vector3): boolean {
  _axis.subVectors(wrist, shoulder)
  const asked = _axis.length()
  if (asked < 1e-6) _axis.set(0, -1, 0)
  else _axis.divideScalar(asked)
  const reach = Math.min((upper + lower) * 0.998, Math.max(Math.abs(upper - lower) * 1.002 + 1e-4, asked))
  if (reach !== asked) wrist.copy(shoulder).addScaledVector(_axis, reach)
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach)
  const out = Math.sqrt(Math.max(0, upper * upper - along * along))
  _bend.copy(pole).addScaledVector(_axis, -pole.dot(_axis))
  // a pole parallel to the limb leaves the bend plane free: pick any
  if (_bend.lengthSq() < 1e-8) _bend.set(_axis.y, _axis.z, _axis.x).cross(_axis)
  elbow.copy(shoulder).addScaledVector(_axis, along).addScaledVector(_bend.normalize(), out)
  return reach === asked
}

export interface Arm {
  upper: Object3D
  lower: Object3D
  hand: Object3D
  upperLength: number
  lowerLength: number
  // held shaft in hand space: centre, direction to the thumb side, and the
  // direction from the wrist to the knuckles
  grip: Vector3
  thumb: Vector3
  knuckles: Vector3
}

export function captureArm(upper: Object3D, lower: Object3D, hand: Object3D, grip: Object3D): Arm {
  const at = (o: Object3D) => o.getWorldPosition(new Vector3())
  const wrist = at(hand)
  const elbow = at(lower)
  const inverse = hand.getWorldQuaternion(new Quaternion()).invert()
  return {
    upper, lower, hand,
    upperLength: elbow.distanceTo(at(upper)),
    lowerLength: wrist.distanceTo(elbow),
    grip: at(grip).sub(wrist).applyQuaternion(inverse),
    // glTF bones point along +Y
    thumb: new Vector3(0, 1, 0).applyQuaternion(grip.getWorldQuaternion(new Quaternion())).applyQuaternion(inverse).normalize(),
    knuckles: wrist.clone().sub(elbow).applyQuaternion(inverse).normalize(),
  }
}

const _s = new Vector3()
const _e = new Vector3()
const _w = new Vector3()
const _f = new Vector3()
const _from = new Vector3()
const _x = new Vector3()
const _y = new Vector3()
const _hand = new Quaternion()
const _twist = new Quaternion()
const _parent = new Quaternion()
const _q = new Quaternion()

function setWorldQuaternion(o: Object3D, q: Quaternion) {
  o.parent!.getWorldQuaternion(_parent)
  o.quaternion.copy(_parent.invert().multiply(q))
  o.updateWorldMatrix(false, true)
}

function aim(o: Object3D, tip: Object3D, origin: Vector3, target: Vector3) {
  _from.setFromMatrixPosition(tip.matrixWorld).sub(origin).normalize()
  _x.subVectors(target, origin).normalize()
  _q.setFromUnitVectors(_from, _x).multiply(o.getWorldQuaternion(_twist))
  setWorldQuaternion(o, _q)
}

// Close the hand around a shaft at `point` with the thumb side toward `along`
// (unit vector). World matrices of the limb must be current.
export function holdShaft(arm: Arm, point: Vector3, along: Vector3, pole: Vector3) {
  _s.setFromMatrixPosition(arm.upper.matrixWorld)
  _f.subVectors(point, _s)
  // Hand roll follows the forearm, which depends on the wrist: two passes.
  for (let pass = 0; pass < 3; pass++) {
    _f.addScaledVector(along, -_f.dot(along))
    if (_f.lengthSq() < 1e-6) _f.set(along.y, along.z, along.x).cross(along)
    _f.normalize()
    _hand.setFromUnitVectors(arm.thumb, along)
    _y.copy(arm.knuckles).applyQuaternion(_hand)
    _y.addScaledVector(along, -_y.dot(along)).normalize()
    _twist.setFromAxisAngle(along, Math.atan2(_x.crossVectors(_y, _f).dot(along), _y.dot(_f)))
    _hand.premultiply(_twist)
    _w.copy(arm.grip).applyQuaternion(_hand)
    _w.subVectors(point, _w)
    solveElbow(_s, _w, arm.upperLength, arm.lowerLength, pole, _e)
    _f.subVectors(_w, _e)
  }
  aim(arm.upper, arm.lower, _s, _e)
  _e.setFromMatrixPosition(arm.lower.matrixWorld)
  aim(arm.lower, arm.hand, _e, _w)
  setWorldQuaternion(arm.hand, _hand)
}
