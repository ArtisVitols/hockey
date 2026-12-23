import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InstancedMesh, InterleavedBufferAttribute, Matrix4, Mesh, type Texture,
} from 'three'
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import {
  attribute, cos, float, fract, max, mix, sin, smoothstep, step, texture, transformNormalToView, uniform, uv, vec2, vec3,
} from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { ArenaModels } from '../core/assets'
import { surfaceTexture } from '../core/textures'
import { RINK } from '../config'
import { TEAMS } from '../game/teams'
import { buildFanGear } from './fans'
import { perimeterPoints } from '../physics/geometry'
import { FLOOR, FRONT, layoutSeats, ROW_RISE, ROW_STEP, rowDistance, rowHeight, ROWS, type Place } from './seating'

const OCCUPANCY = 0.9
const NEAR_ROWS = 3 // these rows get the detailed spectators
const KINDS = ['man', 'woman', 'toque'] as const

export interface Crowd {
  group: Group
  setTime(seconds: number): void
  refreshClubs(): void
  // share of the seats that are taken
  setDensity(fraction: number): void
  // 0 = seated, 1 = on their feet; fans of the other club stay down
  setExcitement(level: number, team?: 0 | 1): void
  // flags and camera flashes
  setExtras(on: boolean): void
  // share of the cameras that keep flashing, 0..1
  setFlashes(level: number): void
}

const neutrals = [0x2c3444, 0x3d3d44, 0x5a5f6a, 0xb8bcc4, 0x1a1c22, 0x6b4a3a, 0x37415a, 0x74302e, 0x3e5a48, 0x8a7f6a]
const skins = [0xf1c7a5, 0xe0ac87, 0xc68b63, 0x9a6544, 0x6e4630, 0xf5d3b8]
const hairs = [0x2a1c12, 0x5b3d22, 0x14100d, 0x8a6236, 0xb89058, 0x6f6a66]
const trousers = [0x1c2436, 0x14161a, 0x2f3338, 0x3a3128]
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!

// Seating bowl and spectators. Every person is one instance of a small model
// with a seated and a cheering shape; the vertex shader blends the two, turns
// and places them, so the CPU never touches a spectator after start-up.
export function buildCrowd(models: ArenaModels | null, ribbon: { map: Texture, scroll: Node<'float'> }): Crowd {
  const group = new Group()
  const { seats, stairs } = layoutSeats()
  group.add(buildBowl(), buildSeats(seats), buildStairs(stairs), buildRibbon(ribbon))

  const time = uniform(0)
  const cheer = [uniform(0), uniform(0)]
  const target = [0, 0]
  let last = 0
  const clubs = [uniform(new Color()), uniform(new Color())]
  const accents = [uniform(new Color()), uniform(new Color())]
  const refreshClubs = () => clubs.forEach((c, i) => {
    c.value.setHex(TEAMS[i]!.colors.jersey)
    accents[i]!.value.setHex(TEAMS[i]!.colors.accent)
  })
  refreshClubs()
  const gear = buildFanGear(seats, time, cheer, clubs, accents)
  group.add(gear.group)
  let flashes = 0

  const crowds: { geometry: InstancedBufferGeometry, people: number }[] = []
  if (models) {
    const material = spectatorMaterial(time, cheer, clubs)
    const rows: Record<string, number[][]> = {}
    for (const seat of seats) {
      if (Math.random() > OCCUPANCY) continue
      const kind = `${pick(KINDS)}_${seat.row < NEAR_ROWS ? 'near' : 'far'}`
      ;(rows[kind] ??= []).push(describePerson(seat))
    }
    // off-ice officials behind the scorekeepers' table, in dark jackets
    for (const x of [-1, 0, 1]) {
      const person = describePerson({ x, y: 0.18, z: RINK.halfWidth + 1.12, yaw: Math.PI, row: 0 })
      person.splice(6, 1, 0)
      person.splice(8, 4, 0.012, 0.016, 0.03, 0.5)
      ;(rows.man_near ??= []).push(person)
    }
    for (const [kind, people] of Object.entries(rows)) {
      const source = (models.crowd.scene.getObjectByName(kind) as Mesh).geometry
      // a random order lets setDensity thin the stands evenly
      for (let i = people.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[people[i], people[j]] = [people[j]!, people[i]!]
      }
      const geometry = new InstancedBufferGeometry()
      geometry.index = source.index
      for (const name of ['position', 'normal', '_cheer', '_cheer_normal', '_part'])
        geometry.setAttribute(name.replace(/^_/, ''), source.getAttribute(name))
      // one shared buffer: WebGPU allows only eight vertex buffers
      const data = new InstancedInterleavedBuffer(new Float32Array(people.flat()), 16)
      ;['place', 'look', 'shirt', 'tones'].forEach((name, i) =>
        geometry.setAttribute(name, new InterleavedBufferAttribute(data, 4, i * 4)))
      geometry.instanceCount = people.length
      const mesh = new Mesh(geometry, material)
      mesh.frustumCulled = false
      crowds.push({ geometry, people: people.length })
      group.add(mesh)
    }
  }

  return {
    group,
    refreshClubs,
    setDensity(fraction) {
      for (const c of crowds) c.geometry.instanceCount = Math.round(c.people * fraction)
    },
    setTime(seconds) {
      const dt = Math.max(0, Math.min(0.1, seconds - last))
      last = seconds
      time.value = seconds
      cheer.forEach((c, i) => { c.value += (target[i]! - c.value) * (1 - Math.exp(-5 * dt)) })
      gear.flash.value += (flashes - gear.flash.value) * (1 - Math.exp(-3 * dt))
    },
    setExcitement(level, team) {
      const amount = Math.max(0, Math.min(1, level))
      target[0] = team === 1 ? amount * 0.12 : amount
      target[1] = team === 0 ? amount * 0.12 : amount
    },
    setExtras(on) { gear.group.visible = on },
    setFlashes(level) { flashes = level },
  }
}

// 16 numbers: place (x y z yaw), look (seed, size, club, width), shirt rgb and
// loyalty, then skin, hair, trousers and shoes as packed colours
function describePerson(seat: Place): number[] {
  const color = new Color()
  const homeEnd = seat.x < 0
  const r = Math.random()
  // 0 street clothes, 1 or 2 club jersey; fans gather around their own end
  const club = r > 0.5 ? 0 : (r < 0.4) === homeEnd ? 1 : 2
  const loyalty = club ? club - 1 : Math.random() < 0.5 ? (homeEnd ? 0 : 1) : 0.5
  color.setHex(pick(neutrals)).offsetHSL(0, (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.1)
  // 24 bits fit a float exactly
  return [seat.x, seat.y, seat.z, seat.yaw + (Math.random() - 0.5) * 0.45,
    Math.random(), 0.92 + Math.random() * 0.15, club, 0.92 + Math.random() * 0.24,
    color.r, color.g, color.b, loyalty, pick(skins), pick(hairs), pick(trousers), 0x15161a]
}

function spectatorMaterial(time: Node<'float'>, cheer: Node<'float'>[], clubs: Node<'color'>[]) {
  const place = attribute<'vec4'>('place', 'vec4')
  const look = attribute<'vec4'>('look', 'vec4')
  const shirt = attribute<'vec4'>('shirt', 'vec4')
  const tones = attribute<'vec4'>('tones', 'vec4')
  const part = attribute<'vec2'>('part', 'vec2')
  const seed = look.x
  const other = fract(seed.mul(57.31))

  // rises in a wave because everyone needs a different level of excitement
  const excited = mix(cheer[0]!, cheer[1]!, shirt.w)
  const up = smoothstep(seed.mul(0.55), seed.mul(0.55).add(0.35), excited)
  const beat = time.mul(other.mul(3).add(8)).add(seed.mul(40))
  const wave = up.mul(sin(beat).mul(0.09).add(0.95))
  const sway = sin(time.mul(1.3).add(seed.mul(40))).mul(0.012)
  const hop = up.mul(sin(beat).abs()).mul(other.mul(0.12).add(0.03))

  const shape = mix(attribute<'vec3'>('position', 'vec3'), attribute<'vec3'>('cheer', 'vec3'), wave)
  const facing = mix(attribute<'vec3'>('normal', 'vec3'), attribute<'vec3'>('cheer_normal', 'vec3'), wave)
  const c = cos(place.w)
  const s = sin(place.w)
  const turn = (v: Node<'vec3'>) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)))
  const material = new MeshStandardNodeMaterial({ roughness: 0.85 })
  const leaning = shape.x.add(shape.y.mul(sway))
  material.positionNode = turn(vec3(leaning.mul(look.w), shape.y, shape.z).mul(look.y))
    .add(vec3(place.x, place.y.add(hop), place.z))
  material.normalNode = transformNormalToView(turn(facing)).normalize()

  // packed sRGB to linear; a square is close enough for the stands
  const unpack = (v: Node<'float'>) => {
    const rgb = fract(vec3(v.div(16777216), v.div(65536), v.div(256))).mul(256).floor().div(255)
    return rgb.mul(rgb)
  }
  const is = (n: number) => step(part.x.sub(n).abs(), float(0.5))
  // washed, faded and shaded club jerseys instead of one flat colour
  const club = mix(clubs[0]!, clubs[1]!, step(1.5, look.z)).mul(other.mul(0.5).add(0.6)).add(fract(seed.mul(91.7)).mul(0.03))
  const jersey = mix(shirt.rgb, club, step(0.5, look.z))
  const hat = mix(unpack(tones.y), jersey, step(0.72, other)) // some wear a club cap
  material.colorNode = jersey.mul(is(0)).add(unpack(tones.x).mul(is(1))).add(hat.mul(is(2)))
    .add(unpack(tones.z).mul(is(3))).add(unpack(tones.w).mul(is(4))).mul(part.y).toVarying()
  return material
}

const SEAT_COLORS = [0x16306a, 0x6a1620]

function buildSeats(seats: Place[]): Mesh {
  const cushion = new BoxGeometry(0.46, 0.07, 0.42).translate(0, 0.42, -0.06)
  const back = new BoxGeometry(0.46, 0.46, 0.05).translate(0, 0.66, -0.28)
  const mesh = new InstancedMesh(mergeGeometries([cushion, back])!, new MeshStandardNodeMaterial({ roughness: 0.5 }), seats.length)
  const m = new Matrix4()
  const color = new Color()
  seats.forEach((s, i) => {
    mesh.setMatrixAt(i, m.makeRotationY(s.yaw).setPosition(s.x, s.y, s.z))
    // shells in home and away halves
    mesh.setColorAt(i, color.setHex(SEAT_COLORS[s.x < 0 ? 0 : 1]!).offsetHSL(0, 0, (Math.random() - 0.5) * 0.04))
  })
  return mesh
}

function buildStairs(stairs: Place[]): Mesh {
  const lower = new BoxGeometry(1, ROW_RISE / 2, ROW_STEP / 2).translate(0, ROW_RISE / 4, -ROW_STEP / 4)
  const mesh = new InstancedMesh(lower, new MeshStandardNodeMaterial({ color: 0x8d939b, roughness: 0.9 }), stairs.length)
  const m = new Matrix4()
  stairs.forEach((s, i) => mesh.setMatrixAt(i, m.makeRotationY(s.yaw).setPosition(s.x, s.y, s.z)))
  return mesh
}

// Strip that follows the boards between two profile points (distance, height),
// seen from the ice.
function sweep(profile: [number, number][], tile: number): BufferGeometry {
  const position: number[] = []
  const normal: number[] = []
  const map: number[] = []
  const index: number[] = []
  const lines = profile.map(([d]) => perimeterPoints(10, 4, d))
  const n = lines[0]!.length
  let run = 0
  for (let k = 0; k + 1 < profile.length; k++) {
    const [d0, y0] = profile[k]!
    const [d1, y1] = profile[k + 1]!
    const slope = Math.hypot(d1 - d0, y1 - y0)
    const first = position.length / 3
    let along = 0
    for (let i = 0; i <= n; i++) {
      const a = lines[k]![i % n]!
      const b = lines[k + 1]![i % n]!
      const before = lines[0]![(i + n - 1) % n]!
      const here = lines[0]![i % n]!
      const after = lines[0]![(i + 1) % n]!
      if (i) along += Math.hypot(here.x - before.x, here.z - before.z)
      const tx = after.x - before.x
      const tz = after.z - before.z
      const length = Math.hypot(tx, tz)
      // counter-clockwise path: outwards is (tz, -tx)
      const ox = tz / length
      const oz = -tx / length
      const up = (d1 - d0) / slope
      const inwards = (y1 - y0) / slope
      for (const [p, y, v] of [[a, y0, run], [b, y1, run + slope]] as const) {
        position.push(p.x, y, p.z)
        normal.push(-ox * inwards, up, -oz * inwards)
        map.push(along / tile, v / tile)
      }
      if (i < n) {
        const q = first + i * 2
        index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3)
      }
    }
    run += slope
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(map), 2))
  geometry.setIndex(index)
  return geometry
}

function buildBowl(): Group {
  const group = new Group()
  const concrete = new MeshStandardNodeMaterial({
    map: surfaceTexture('concrete_color', { srgb: true }),
    normalMap: surfaceTexture('concrete_normal'),
    color: 0x5a616c,
    roughness: 0.92,
  })
  const profile: [number, number][] = [[FRONT, FLOOR]]
  for (let row = 0; row < ROWS; row++) {
    const edge = rowDistance(row) + ROW_STEP / 2
    profile.push([edge, rowHeight(row)], [edge, rowHeight(row) + (row < ROWS - 1 ? ROW_RISE : 1.1)])
  }
  const steps = new Mesh(sweep(profile, 3), concrete)
  steps.receiveShadow = true
  const wall = new Mesh(sweep([[FRONT, -0.01], [FRONT, FLOOR]], 3), new MeshStandardNodeMaterial({ color: 0x141a24, roughness: 0.7 }))

  // concourse and suites above the last row, then the underside of the roof
  const back = rowDistance(ROWS - 1) + ROW_STEP / 2 + 0.6
  const top = rowHeight(ROWS - 1) + 1.1
  const suites = new MeshStandardNodeMaterial({ color: 0x10141b, roughness: 0.8 })
  const pane = fract(uv().mul(vec2(1.2, 1)))
  const glass = step(0.12, pane.x).mul(step(pane.x, 0.88)).mul(step(0.4, uv().y)).mul(step(uv().y, 0.85))
  const lit = fract(sin(uv().x.mul(1.2).floor().mul(12.9898)).mul(43758.5))
  suites.emissiveNode = vec3(1, 0.78, 0.5).mul(glass).mul(max(0.02, lit.mul(lit).mul(0.3)))
  const upper = new Mesh(sweep([[back, top], [back, 21]], 3), suites)
  const roof = new Mesh(sweep([[back, 21], [-8, 21]], 3), new MeshStandardNodeMaterial({ color: 0x0b0d12, roughness: 1 }))
  group.add(steps, wall, upper, roof)
  return group
}

// LED band on the wall in front of the first row, readable from every camera
function buildRibbon({ map, scroll }: { map: Texture, scroll: Node<'float'> }): Mesh {
  const material = new MeshBasicNodeMaterial()
  material.colorNode = texture(map, vec2(uv().x.add(scroll), uv().y)).rgb.mul(1.5)
  const height = 0.4
  const mesh = new Mesh(sweep([[FRONT - 0.03, FLOOR - height - 0.04], [FRONT - 0.03, FLOOR - 0.04]], 1), material)
  const map2 = mesh.geometry.getAttribute('uv')
  // eight repeats around the arena, so the text never breaks at the seam
  const around = map2.getX(map2.count - 1)
  for (let i = 0; i < map2.count; i++) map2.setXY(i, map2.getX(i) / around * 8, map2.getY(i) / height)
  return mesh
}
