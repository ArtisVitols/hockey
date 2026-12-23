import { BufferAttribute, BufferGeometry, Euler, Group, Mesh, Quaternion, Vector3, type SkinnedMesh } from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RINK } from '../config'
import type { ArenaModels, PlayerModels } from '../core/assets'
import { TEAMS } from '../game/teams'
import { buildGlbPlayer } from '../players/glbPlayer'
import { createKit, type Kit } from '../players/kit'
import type { Look } from '../players/looks'
import type { Rig, RigBone } from '../players/rigMap'

// PROPS: mirrored from blender/build_arena.py. Along the boards in metres.
export const BENCH: readonly [number, number] = [1.833, 11]
const FLOOR = 0.18
const SEAT = 0.98

type Turns = Partial<Record<RigBone, [x: number, y: number, z: number]>>

// character space as in hockeyClips.ts: +Z swings a hanging limb forward
const upright: Turns = {
  spine: [0, 0, -0.1], head: [0, 0.25, -0.05],
  upLegL: [0.14, 0, 1.42], upLegR: [-0.14, 0, 1.42], legL: [0, 0, -1.38], legR: [0, 0, -1.38],
  armL: [0.12, 0, 0.42], armR: [-0.12, 0, 0.42], foreArmL: [0, -0.35, 0.95], foreArmR: [0, 0.35, 0.95],
}
const leaning: Turns = {
  ...upright,
  spine: [0, 0, -0.38], spine2: [0, 0, -0.22], head: [0, -0.3, 0.35],
  armL: [0.05, 0, 0.85], armR: [-0.05, 0, 0.85], foreArmL: [0, -0.5, 0.7], foreArmR: [0, 0.5, 0.7],
}
const turned: Turns = { ...upright, spine2: [0, 0.3, 0], head: [0, 0.7, 0], armR: [-0.25, 0, 0.3], foreArmR: [0, 0.2, 1.25] }

const _e = new Euler()
const _w = new Quaternion()

function setPose(rig: Rig, turns: Turns) {
  for (const [key, info] of Object.entries(rig.bones)) {
    _w.setFromEuler(_e.set(...(turns[key as RigBone] ?? [0, 0, 0])))
    if (info.baselineWorldQ) _w.multiply(info.baselineWorldQ)
    const p = info.parentRestWorldQ
    info.bone.quaternion.copy(p).invert().multiply(_w).multiply(p).multiply(info.restLocalQ)
  }
}

// The posed skin as plain geometry in the space of the player's root. Only the
// vertices in use: the buffers also hold every other head and helmet.
function bake(mesh: SkinnedMesh): BufferGeometry {
  const source = mesh.geometry
  const place = new Map<number, number>()
  const index = Array.from(source.index!.array, i => {
    if (!place.has(i)) place.set(i, place.size)
    return place.get(i)!
  })
  const count = place.size
  const position = new Float32Array(count * 3)
  const normal = new Float32Array(count * 3)
  const p = new Vector3()
  const q = new Vector3()
  const at = source.getAttribute('position')
  const facing = source.getAttribute('normal')
  for (const [i, to] of place) {
    p.fromBufferAttribute(at, i)
    q.fromBufferAttribute(facing, i).multiplyScalar(0.01).add(p)
    mesh.applyBoneTransform(i, p)
    mesh.applyBoneTransform(i, q)
    p.applyMatrix4(mesh.matrixWorld)
    q.applyMatrix4(mesh.matrixWorld).sub(p).normalize()
    p.toArray(position, to * 3)
    q.toArray(normal, to * 3)
  }
  const out = new BufferGeometry()
  out.setAttribute('position', new BufferAttribute(position, 3))
  out.setAttribute('normal', new BufferAttribute(normal, 3))
  for (const name of ['uv', 'color']) {
    const from = source.getAttribute(name)
    const values = new Float32Array(count * from.itemSize)
    for (const [i, to] of place) for (let k = 0; k < from.itemSize; k++) values[to * from.itemSize + k] = from.getComponent(i, k)
    out.setAttribute(name, new BufferAttribute(values, from.itemSize))
  }
  out.setIndex(index)
  return out
}

const SUBSTITUTE: Look = { head: 0, helmet: 0, skin: 0xd9a37e, hair: 0x2a1c12, eyes: 1, stubble: 0.3 }

export interface Benches {
  group: Group
  refreshClubs(): void
}

// Team benches across from the main camera, penalty boxes and scorekeepers on
// the near side, and the substitutes: one merged mesh per club and material.
export function buildBenches(arena: ArenaModels | null, players: PlayerModels | null): Benches {
  const group = new Group()
  if (arena) {
    const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.55 })
    for (const name of ['benches', 'penalty']) {
      const mesh = new Mesh((arena.props.scene.getObjectByName(name) as Mesh).geometry, material)
      mesh.receiveShadow = true
      mesh.position.z = name === 'benches' ? -RINK.halfWidth : RINK.halfWidth
      if (name === 'penalty') mesh.rotation.y = Math.PI
      group.add(mesh)
    }
  }
  const kits: Kit[] = []
  if (arena && players) {
    const model = buildGlbPlayer(players, false, 21)
    const parts = { jersey: [] as Mesh[], kit: [] as Mesh[] }
    model.root.traverse(o => {
      const [level, slot] = o.name.split('_')
      if (level === 'L1' && (slot === 'jersey' || slot === 'kit')) parts[slot].push(o as Mesh)
    })
    const poses = [upright, leaning, turned].map((turns, i) => {
      setPose(model.rig, turns)
      model.setLook({ ...SUBSTITUTE, head: [0, 4, 7][i]!, helmet: i % 2 })
      model.root.updateWorldMatrix(true, true)
      const baked = { jersey: parts.jersey.map(m => bake(m as SkinnedMesh)), kit: parts.kit.map(m => bake(m as SkinnedMesh)) }
      const all = [...baked.jersey, ...baked.kit]
      let low = Infinity
      for (const g of all) {
        g.computeBoundingBox()
        low = Math.min(low, g.boundingBox!.min.y)
      }
      const hips = model.rig.bones.hips!.bone.getWorldPosition(new Vector3())
      for (const g of all) g.translate(-hips.x, -low, -hips.z)
      return baked
    })
    for (const team of [0, 1] as const) {
      const kit = createKit(21 + team * 6, false)
      kits.push(kit)
      const side = TEAMS[team].defends // each club sits on its own half
      for (const slot of ['jersey', 'kit'] as const) {
        const seated: BufferGeometry[] = []
        for (let i = 0; i < 9; i++) {
          if (i % 3 === (team ? 1 : 2) && i > 2) continue // room for the line on the ice
          const along = BENCH[0] + 1.35 + i * 0.8 + (i > 2 ? 0.25 : 0) + (i > 5 ? 0.25 : 0)
          for (const source of poses[(i * 2 + team) % 3]![slot]) {
            seated.push(source.clone()
              .rotateY(-Math.PI / 2 + Math.sin(i * 5.1 + team) * 0.22)
              .translate(side * along, FLOOR, -RINK.halfWidth - SEAT + 0.06))
          }
        }
        const mesh = new Mesh(mergeGeometries(seated)!, kit.materials[slot])
        mesh.receiveShadow = true
        group.add(mesh)
      }
    }
  }
  const refreshClubs = () => kits.forEach((kit, i) => kit.paint(TEAMS[i]!.name, TEAMS[i]!.colors, SUBSTITUTE))
  refreshClubs()
  return { group, refreshClubs }
}
