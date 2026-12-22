import { expect, test } from 'vitest'
import { Object3D, Quaternion, Vector3 } from 'three'
import { captureArm, holdShaft, solveElbow } from './ik'

const random = (() => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647 })()
const vector = (scale: number) => new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2 * scale)

test('elbow keeps both segment lengths for reachable, distant and folded targets', () => {
  const elbow = new Vector3()
  for (let i = 0; i < 2000; i++) {
    const shoulder = vector(1)
    const asked = shoulder.clone().add(vector(i % 3 === 0 ? 2 : i % 3 === 1 ? 0.3 : 0.01))
    const wrist = asked.clone()
    const exact = solveElbow(shoulder, wrist, 0.3, 0.26, vector(1), elbow)
    expect(elbow.distanceTo(shoulder)).toBeCloseTo(0.3, 5)
    expect(elbow.distanceTo(wrist)).toBeCloseTo(0.26, 5)
    if (exact) expect(wrist.distanceTo(asked)).toBeLessThan(1e-9)
    else expect(asked.distanceTo(shoulder) > 0.558 || asked.distanceTo(shoulder) < 0.041).toBe(true)
  }
})

test('degenerate targets and poles stay finite', () => {
  const elbow = new Vector3()
  const origin = new Vector3()
  for (const [wrist, pole] of [
    [new Vector3(), new Vector3(0, -1, 0)],
    [new Vector3(0, -0.4, 0), new Vector3(0, -1, 0)],
    [new Vector3(0.4, 0, 0), new Vector3()],
  ] as const) {
    solveElbow(origin, wrist.clone(), 0.3, 0.26, pole, elbow)
    expect(elbow.toArray().every(Number.isFinite)).toBe(true)
    expect(elbow.length()).toBeCloseTo(0.3, 5)
  }
})

function makeArm() {
  const root = new Object3D()
  root.position.set(0.2, 1.4, -0.3)
  const [upper, lower, hand, grip] = [0, 1, 2, 3].map(() => new Object3D()) as [Object3D, Object3D, Object3D, Object3D]
  root.add(upper)
  upper.add(lower)
  lower.add(hand)
  hand.add(grip)
  lower.position.set(0, 0, 0.29)
  hand.position.set(0, 0, 0.27)
  grip.position.set(0, -0.036, 0.082)
  grip.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(1, 0, 0))
  root.updateMatrixWorld(true)
  return { root, grip, arm: captureArm(upper, lower, hand, grip) }
}

test('a held shaft passes through the fist and repeated solves do not drift', () => {
  const { root, grip, arm } = makeArm()
  const at = new Vector3()
  const axis = new Vector3()
  for (let i = 0; i < 400; i++) {
    const point = root.position.clone().add(vector(1).setLength(0.2 + random() * 0.25))
    const along = vector(1).normalize()
    const pole = new Vector3(0.1, -1, 0.3)
    holdShaft(arm, point, along, pole)
    grip.getWorldPosition(at)
    axis.set(0, 1, 0).applyQuaternion(grip.getWorldQuaternion(new Quaternion()))
    expect(axis.dot(along)).toBeGreaterThan(0.999)
    expect(at.distanceTo(point)).toBeLessThan(0.012)
    const before = at.clone()
    holdShaft(arm, point, along, pole)
    expect(grip.getWorldPosition(at).distanceTo(before)).toBeLessThan(1e-4)
  }
})
