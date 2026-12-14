import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
} from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { float, hash, instanceIndex, positionLocal, sin, uniform, vec3 } from 'three/tsl'
import { RINK } from '../config'
import { TEAMS } from '../game/teams'
import { surfaceTexture } from '../core/textures'

const ROWS = 16
const SEAT_STEP = 0.6
const ROW_STEP = 0.85
const ROW_RISE = 0.48
const AISLE_EVERY = 14 // seats between stair aisles
const OCCUPANCY = 0.88
const _s = new Vector3()

export interface Crowd {
  group: Group
  // 0 = seated idle sway, 1 = on their feet jumping (goal celebrations)
  setTime(seconds: number): void
  refreshClubs(): void
  setDensity(fraction:number):void
  setExcitement(level: number): void
}

// Instanced spectators on four grandstands: seats, torsos and heads as
// three instanced draws. Idle sway and goal-celebration jumping run in the
// vertex shader from a per-instance hash, so the CPU never touches them.
export function buildCrowd(): Crowd {
  const group = new Group()
  const time = uniform(0)
  const excitement = uniform(0)

  // rot chosen so local +back points away from the rink
  const sides = [
    { cx: 0, cz: RINK.halfWidth + 4, len: RINK.length + 10, rot: 0 },
    { cx: 0, cz: -(RINK.halfWidth + 4), len: RINK.length + 10, rot: Math.PI },
    { cx: RINK.halfLength + 4, cz: 0, len: RINK.width + 6, rot: Math.PI / 2 },
    { cx: -(RINK.halfLength + 4), cz: 0, len: RINK.width + 6, rot: -Math.PI / 2 },
  ]

  // seat slots (minus aisles), then a random subset is occupied
  const seats: Array<{ x: number; y: number; z: number; rot: number }> = []
  for (const s of sides) {
    const cols = Math.floor(s.len / SEAT_STEP)
    const cos = Math.cos(s.rot)
    const sin_ = Math.sin(s.rot)
    for (let r = 0; r < ROWS; r++) {
      const back = 1.5 + r * ROW_STEP
      const y = 2.35 + r * ROW_RISE
      for (let c = 0; c < cols; c++) {
        if (c % AISLE_EVERY === AISLE_EVERY - 1) continue
        const along = (c - cols / 2) * SEAT_STEP
        seats.push({ x: s.cx + along * cos + back * sin_, y, z: s.cz - along * sin_ + back * cos, rot: s.rot })
      }
    }
  }
  const people = seats.filter(() => Math.random() < OCCUPANCY)

  // per-instance bob: idle sway always, jumping scaled by excitement
  const phase = hash(instanceIndex).mul(6.283)
  const keen = hash(instanceIndex.add(7919)) // some fans jump harder
  const idle = sin(time.mul(1.3).add(phase)).mul(0.012)
  const jump = sin(time.mul(float(9).add(keen.mul(3))).add(phase)).abs().mul(keen.mul(0.25).add(0.08)).mul(excitement)
  const bob = positionLocal.add(vec3(0, idle.add(jump), 0))

  // seats: plastic shells in home/away blocks
  const seatGeo = new BoxGeometry(0.46, 0.42, 0.42)
  seatGeo.translate(0, 0.21, 0.04)
  const seatMat = new MeshStandardNodeMaterial({ roughness: 0.5 })
  const seatMesh = new InstancedMesh(seatGeo, seatMat, seats.length)

  // torso + shoulders: a tapered cylinder reads as a seated body at range
  const torsoGeo = new CylinderGeometry(0.17, 0.2, 0.5, 7)
  torsoGeo.translate(0, 0.62, 0)
  const torsoMat = new MeshStandardNodeMaterial({ roughness: 0.85 })
  torsoMat.positionNode = bob
  const torsos = new InstancedMesh(torsoGeo, torsoMat, people.length)

  const headGeo = new SphereGeometry(0.11, 8, 6)
  headGeo.translate(0, 0.99, 0)
  const headMat = new MeshStandardNodeMaterial({ roughness: 0.7 })
  headMat.positionNode = bob
  const heads = new InstancedMesh(headGeo, headMat, people.length)

  const m = new Matrix4()
  const color = new Color()
  const allegiance = new Uint8Array(people.length)
  const home = TEAMS[0].colors.jersey
  const away = TEAMS[1].colors.jersey
  const neutrals = [0x2c3444, 0x3d3d44, 0x5a5f6a, 0xd8d8dc, 0x1a1c22, 0x6b4a3a, 0x37415a]
  const skins = [0xf1c7a5, 0xe0ac87, 0xc68b63, 0x9a6544, 0x6e4630, 0xf5d3b8]

  seats.forEach((s, i) => {
    m.makeRotationY(s.rot + Math.PI)
    m.setPosition(s.x, s.y, s.z)
    seatMesh.setMatrixAt(i, m)
    // home fans along +x half-ish, away on the other; seat shells match
    color.setHex(s.x < 0 ? 0x16306a : 0x6a1620)
    color.offsetHSL(0, 0, (Math.random() - 0.5) * 0.04)
    seatMesh.setColorAt(i, color)
  })

  people.forEach((p, i) => {
    m.makeRotationY(p.rot + Math.PI + (Math.random() - 0.5) * 0.5)
    const scale = 0.92 + Math.random() * 0.16
    m.scale(_s.setScalar(scale))
    m.setPosition(p.x, p.y, p.z)
    torsos.setMatrixAt(i, m)
    heads.setMatrixAt(i, m)
    // jerseys: fans favor their half's team, plus plenty of street clothes
    const r = Math.random()
    if (r < 0.55) allegiance[i] = (r < 0.45) === (p.x < 0) ? 1 : 2
    const fav = p.x < 0 ? home : away
    const other = p.x < 0 ? away : home
    color.setHex(r < 0.45 ? fav : r < 0.55 ? other : neutrals[Math.floor(Math.random() * neutrals.length)]!)
    color.offsetHSL(0, (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1)
    torsos.setColorAt(i, color)
    color.setHex(skins[Math.floor(Math.random() * skins.length)]!)
    heads.setColorAt(i, color)
  })
  for (const mesh of [seatMesh, torsos, heads]) {
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    group.add(mesh)
  }

  // concrete seating bowl under the rows
  const bowlMat = new MeshStandardNodeMaterial({
    map: surfaceTexture('concrete_color', { srgb: true, repeat: [12, 4] }),
    normalMap: surfaceTexture('concrete_normal', { repeat: [12, 4] }),
    color: 0x4a505a,
    roughness: 0.92,
  })
  for (const s of sides) {
    const cos = Math.cos(s.rot)
    const sin_ = Math.sin(s.rot)
    const slabDepth = ROWS * ROW_STEP + 2
    const slab = new Mesh(new PlaneGeometry(s.len, slabDepth + 4), bowlMat)
    const midBack = 1.5 + (ROWS / 2) * ROW_STEP
    // passes just under the seat bottoms; yaw toward the rink, then tilt
    // back to the rake of the rows (normal = up and toward the ice)
    slab.position.set(s.cx + midBack * sin_, 2.35 + (ROWS / 2) * ROW_RISE - 0.03, s.cz + midBack * cos)
    slab.rotation.order = 'YXZ'
    slab.rotation.y = s.rot + Math.PI
    slab.rotation.x = Math.atan2(ROW_RISE, ROW_STEP) - Math.PI / 2
    slab.receiveShadow = true
    group.add(slab)
  }

  // dark fascia band between glass and first row, with an LED ribbon on top
  const fasciaMat = new MeshBasicMaterial({ color: 0x0c1016 })
  const ribbonMat = new MeshStandardNodeMaterial({ color: 0x000000, emissive: 0x3a6ad8, emissiveIntensity: 1.4 })
  for (const s of sides) {
    const fascia = new Mesh(new PlaneGeometry(s.len, 2.4), fasciaMat)
    fascia.position.set(s.cx + 1.2 * Math.sin(s.rot), 1.2, s.cz + 1.2 * Math.cos(s.rot))
    fascia.rotation.y = s.rot + Math.PI
    group.add(fascia)
    const ribbon = new Mesh(new PlaneGeometry(s.len, 0.35), ribbonMat)
    ribbon.position.set(s.cx + 1.19 * Math.sin(s.rot), 2.2, s.cz + 1.19 * Math.cos(s.rot))
    ribbon.rotation.y = s.rot + Math.PI
    group.add(ribbon)
  }

  return {
    group,
    setDensity(fraction) { heads.count = torsos.count = Math.round(people.length*fraction) },
    refreshClubs() {
      for (let i=0;i<allegiance.length;i++) {
        const club = allegiance[i]!
        if (!club) continue
        color.setHex(TEAMS[club-1]!.colors.jersey)
        torsos.setColorAt(i,color.offsetHSL(0,0,(i%11-5)*0.008))
      }
      if (torsos.instanceColor) torsos.instanceColor.needsUpdate = true
    },
    setTime(seconds) { time.value = seconds },
    setExcitement(level: number) {
      excitement.value = Math.max(0, Math.min(1, level))
    },
  }
}
