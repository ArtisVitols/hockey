import { BufferAttribute, BufferGeometry, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh, Quaternion, Sphere, Vector3, type Bone, type Object3D } from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import type { PlayerModels } from '../core/assets'
import { captureRig, type Rig } from './rigMap'
import { captureArm, type Arm } from './ik'
import { createKit, type Kit, type Official } from './kit'
import { buildOf, HEAD_COUNT, HELMETS, type Look } from './looks'

export interface BuiltPlayer {
  root: Group
  rig: Rig
  kit: Kit
  arms: { left: Arm, right: Arm }
  setDetail(level: number): void
  setLook(look: Look): void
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

type Pick = (level: number, look: Look) => BufferGeometry
const picks = new WeakMap<GLTF, Pick>()

// Put meshes with the same attribute layout behind each other in one buffer.
function stack(geometries: BufferGeometry[]) {
  const out = new BufferGeometry()
  for (const name of Object.keys(geometries[0]!.attributes)) {
    const parts = geometries.map(g => g.attributes[name] as BufferAttribute | InterleavedBufferAttribute)
    const first = parts[0]!
    const arrays = parts.map(p => p instanceof InterleavedBufferAttribute ? p.data.array : p.array)
    const Kind = arrays[0]!.constructor as new (length: number) => Int8Array
    const all = new Kind(arrays.reduce((n, a) => n + a.length, 0))
    let at = 0
    for (const array of arrays) { all.set(array, at); at += array.length }
    out.setAttribute(name, first instanceof InterleavedBufferAttribute
      ? new InterleavedBufferAttribute(new InterleavedBuffer(all, first.data.stride), first.itemSize, first.offset, first.normalized)
      : new BufferAttribute(all, first.itemSize, first.normalized))
  }
  return out
}

// The file holds every head and helmet as a mesh of its own. They move into the
// buffers of the kit mesh, and a look is only a list of the triangles to draw:
// no extra draw calls, and every player shares the same vertices.
function looksOf(model: GLTF): Pick {
  const known = picks.get(model)
  if (known) return known
  const levels = [0, 1].map(level => {
    const mesh = (name: string) => model.scene.getObjectByName(`L${level}_${name}`) as Mesh | undefined
    const kit = mesh('kit')!
    const names = [...Array.from({ length: HEAD_COUNT }, (_, i) => `head${i}`), ...Array.from({ length: HELMETS }, (_, i) => `helmet${i}`)]
    const extra = names.map(mesh).filter(m => !!m)
    if (extra.length !== names.length) throw Error('skater.glb lacks heads or helmets, run blender/build.sh')
    const parts = [kit, ...extra].map(m => m.geometry)
    const shared = stack(parts)
    let base = 0
    const triangles = parts.map(g => {
      const list = Array.from(g.index!.array, i => i + base)
      base += g.attributes.position!.count
      return list
    })
    for (const m of extra) m.removeFromParent()
    const made = new Map<number, BufferGeometry>()
    const pick = (look: Look) => {
      const key = look.head * HELMETS + look.helmet
      let geometry = made.get(key)
      if (!geometry) {
        geometry = new BufferGeometry()
        for (const [name, attribute] of Object.entries(shared.attributes)) geometry.setAttribute(name, attribute)
        geometry.setIndex([...triangles[0]!, ...triangles[1 + look.head]!, ...triangles[1 + HEAD_COUNT + look.helmet]!])
        made.set(key, geometry)
      }
      return geometry
    }
    kit.geometry = pick({ head: 0, helmet: 0 } as Look)
    return pick
  })
  const pick: Pick = (level, look) => levels[level]!(look)
  picks.set(model, pick)
  return pick
}

// Clone a Blender-built player. Geometry is shared by the whole team, each
// clone has its own skeleton and kit textures. The files are authored at game
// scale, standing on the ice, facing +Z (glTF forward).
export function buildGlbPlayer(models: PlayerModels, goalie: boolean, number: number, official?: Official): BuiltPlayer {
  const pick = goalie ? null : looksOf(models.skater)
  const clone = cloneSkeleton((goalie ? models.goalie : models.skater).scene)
  const root = new Group()
  const inner = new Group()
  inner.add(clone)
  root.add(inner)
  inner.rotation.y = Math.PI / 2 // characters face +X in the game
  const [size, broad] = goalie || official ? [1, false] : buildOf(number)
  inner.scale.setScalar(size)
  root.updateWorldMatrix(true, true)

  const kit = createKit(number, goalie, official)
  const levels: Mesh[][] = Array.from({ length: DETAIL_LEVELS }, () => [])
  const byName = new Map<string, Object3D>()
  // Poses and lunges stay within this sphere, measured from the ice.
  const bounds = new Sphere(new Vector3(0, 0.9, 0), 1.7)
  // one of the two jerseys fits
  for (let level = 0; level < DETAIL_LEVELS; level++) {
    const wide = clone.getObjectByName(`L${level}_broad`)
    if (!wide) continue
    clone.getObjectByName(`L${level}_${broad ? 'jersey' : 'broad'}`)!.removeFromParent()
    if (broad) wide.name = `L${level}_jersey`
  }
  const dressed: Mesh[] = []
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
    if (slot === 'kit') dressed[Number(level.slice(1))] = mesh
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
  const setLook = (look: Look) => { if (pick) for (const level of [0, 1]) dressed[level]!.geometry = pick(level, look) }
  return { root, rig, kit, arms, setDetail, setLook }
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
