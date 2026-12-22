import { Group, Mesh, Quaternion, Sphere, Vector3, type Bone, type Object3D } from 'three'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import type { PlayerModels } from '../core/assets'
import { captureRig, type Rig } from './rigMap'
import { captureArm, type Arm } from './ik'
import { createKit, type Kit, type Official } from './kit'

export interface BuiltPlayer {
  root: Group
  rig: Rig
  kit: Kit
  arms: { left: Arm, right: Arm }
  setDetail(level: number): void
}

const _v = new Vector3()
const _axisX = new Vector3(1, 0, 0)

export const DETAIL_LEVELS = 3

// Metres from the camera at which the middle and far models take over.
export function detailLevel(distance: number, current = 0): number {
  // hold the current level for a metre past the threshold to avoid flicker
  const far = current === 2 ? 25 : 26
  const mid = current >= 1 ? 11 : 12
  return distance > far ? 2 : distance > mid ? 1 : 0
}

// Clone a Blender-built player. Geometry is shared by the whole team, each
// clone has its own skeleton and kit textures. The files are authored at game
// scale, standing on the ice, facing +Z (glTF forward).
export function buildGlbPlayer(models: PlayerModels, goalie: boolean, number: number, official?: Official): BuiltPlayer {
  const clone = cloneSkeleton((goalie ? models.goalie : models.skater).scene)
  const root = new Group()
  const inner = new Group()
  inner.add(clone)
  root.add(inner)
  inner.rotation.y = Math.PI / 2 // characters face +X in the game
  root.updateWorldMatrix(true, true)

  const kit = createKit(number, goalie, official)
  const levels: Mesh[][] = Array.from({ length: DETAIL_LEVELS }, () => [])
  const byName = new Map<string, Object3D>()
  // Poses and lunges stay within this sphere, measured from the ice.
  const bounds = new Sphere(new Vector3(0, 0.9, 0), 1.7)
  clone.traverse((o) => {
    byName.set(o.name, o)
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    const [level, slot] = mesh.name.split('_') as [string, keyof Kit['materials']]
    mesh.material = kit.materials[slot]
    mesh.castShadow = slot !== 'glass'
    mesh.receiveShadow = slot !== 'glass'
    ;(mesh as Mesh & { boundingSphere: Sphere }).boundingSphere = bounds
    levels[Number(level.slice(1))]!.push(mesh)
  })

  const rig = captureRig(root, 'mixamo')
  const b = rig.bones
  const arm = (side: 'L' | 'R', grip: string) =>
    captureArm(b[`arm${side}`]!.bone, b[`foreArm${side}`]!.bone, b[`hand${side}`]!.bone, byName.get(grip)!)
  const arms = { left: arm('L', 'gripLeft'), right: arm('R', 'gripRight') }

  // arms-down baseline: the models rest in a T-pose; every clip composes on
  // top. The right arm extends toward +Z, so +X rotation brings it down.
  // officials carry no stick, so their arms hang closer to the body
  const down = official ? 1.48 : 1.15
  b.armL!.baselineWorldQ = new Quaternion().setFromAxisAngle(_axisX, -down)
  b.armR!.baselineWorldQ = new Quaternion().setFromAxisAngle(_axisX, down)

  const setDetail = (level: number) => {
    levels.forEach((meshes, i) => { for (const mesh of meshes) mesh.visible = i === level })
  }
  setDetail(0)
  return { root, rig, kit, arms, setDetail }
}

export interface StickParts {
  group: Group
  // heel-to-grip distances the holding hand may slide between
  hold: readonly [number, number]
  // heel to the middle of the blade
  blade: number
}

// Heel at the origin, shaft along +Y, blade 45° forward of straight down (+Z).
export function buildStick(models: PlayerModels, goalie: boolean, kit: Kit): StickParts {
  const source = models.sticks.scene.getObjectByName(goalie ? 'goalieStick' : 'stick') as Mesh
  const mesh = new Mesh(source.geometry, kit.materials.kit)
  mesh.castShadow = true
  const group = new Group()
  group.add(mesh)
  return { group, hold: goalie ? [0.62, 0.8] : [1.02, 1.37], blade: goalie ? 0.18 : 0.15 }
}

const contacts: Array<[bone: keyof Rig['bones'], radius: number]> = [
  ['legL', 0.1], ['legR', 0.1], ['hips', 0.17], ['spine2', 0.17], ['head', 0.12],
]
// skate blade ends relative to the ankle in the rest pose
const HEEL = -0.085
const TOE = 0.185

interface Skate { foot: Bone, ankle: number, heel: Vector3, toe: Vector3 }

// Keeps the lowest skate, knee or body part exactly on the ice, and sets the
// supporting blades flat, whatever the authored clip does.
export class IceContact {
  private skates: Skate[] = []

  constructor(private root: Object3D, private rig: Rig) {
    root.updateWorldMatrix(true, true)
    for (const key of ['footL', 'footR'] as const) {
      const foot = rig.bones[key]!.bone
      const ankle = foot.getWorldPosition(new Vector3())
      const point = (x: number) => foot.worldToLocal(new Vector3(ankle.x + x, 0, ankle.z))
      this.skates.push({ foot, ankle: ankle.y, heel: point(HEEL), toe: point(TOE) })
    }
  }

  apply(flatten: boolean) {
    // start from the same height every frame so a paused pose is reproducible
    this.root.position.y = 0
    this.root.updateWorldMatrix(false, true)
    const height = (o: Object3D) => o.matrixWorld.elements[13]!
    if (flatten) {
      const support = Math.min(...this.skates.map(s => height(s.foot)))
      for (const s of this.skates) {
        const lift = Math.min(1, Math.max(0, (height(s.foot) - support - 0.02) / 0.12))
        if (lift >= 1) continue
        _heel.copy(s.heel).applyMatrix4(s.foot.matrixWorld)
        _toe.copy(s.toe).applyMatrix4(s.foot.matrixWorld).sub(_heel)
        _level.set(_toe.x, 0, _toe.z)
        if (_level.lengthSq() < 1e-6) continue
        _q.setFromUnitVectors(_toe.normalize(), _level.normalize())
        _q.slerp(_identity, lift)
        s.foot.parent!.getWorldQuaternion(_parent)
        s.foot.getWorldQuaternion(_own)
        s.foot.quaternion.copy(_parent.invert().multiply(_q.multiply(_own)))
        s.foot.updateWorldMatrix(false, true)
      }
    }
    let low = Infinity
    for (const s of this.skates) {
      for (const p of [s.heel, s.toe]) low = Math.min(low, _v.copy(p).applyMatrix4(s.foot.matrixWorld).y)
    }
    for (const [bone, radius] of contacts) low = Math.min(low, height(this.rig.bones[bone]!.bone) - radius)
    this.root.position.y -= low
    this.root.updateWorldMatrix(false, true)
  }
}

const _heel = new Vector3()
const _toe = new Vector3()
const _level = new Vector3()
const _q = new Quaternion()
const _own = new Quaternion()
const _parent = new Quaternion()
const _identity = new Quaternion()
