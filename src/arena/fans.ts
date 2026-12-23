import { AdditiveBlending, CylinderGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, type BufferGeometry } from 'three'
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import { attribute, cos, float, fract, mix, positionLocal, sin, smoothstep, step, uniform, uv, vec3, vec4 } from 'three/tsl'
import type { Place } from './seating'

const FLAGS = 26
const FLASHES = 220
const pick = (seats: Place[], count: number, rows: [number, number]) => {
  const pool = seats.filter(s => s.row >= rows[0] && s.row <= rows[1])
  return Array.from({ length: count }, (_, i) => pool[Math.floor((i + Math.random()) * pool.length / count)]!)
}

function instanced(shape: BufferGeometry, data: Record<string, [number[], number]>, count: number) {
  const geometry = new InstancedBufferGeometry()
  geometry.index = shape.index
  for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, shape.getAttribute(name))
  for (const [name, [values, size]] of Object.entries(data)) geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), size))
  geometry.instanceCount = count
  return geometry
}

export interface FanGear {
  group: Group
  // 0..1, how many cameras are flashing
  flash: Node<'float'> & { value: number }
}

// Club flags and camera flashes in the stands. Everything moves in the vertex
// shader: each kind is one draw call and costs the CPU nothing.
export function buildFanGear(seats: Place[], time: Node<'float'>, cheer: Node<'float'>[], clubs: Node<'color'>[], accents: Node<'color'>[]): FanGear {
  const group = new Group()
  const spots = pick(seats, FLAGS, [4, 11])
  const place = spots.flatMap(s => [s.x, s.y + 1.15, s.z, s.yaw])
  const look = spots.flatMap(s => [Math.random(), s.x < 0 ? 0 : 1])
  const at = attribute<'vec4'>('place', 'vec4')
  const own = attribute<'vec2'>('look', 'vec2')
  const seed = own.x
  // flags come up with the noise of their own end, a few always wave
  const joy = mix(cheer[0]!, cheer[1]!, own.y)
  const up = smoothstep(seed.mul(0.6), seed.mul(0.6).add(0.3), joy.add(step(seed, 0.3).mul(0.5)))
  const swing = sin(time.mul(mix(float(1.6), float(3.6), joy)).add(seed.mul(40))).mul(mix(float(0.22), float(0.5), joy))
  const planted = (local: Node<'vec3'>) => {
    // sway around the hands, hide the flag behind the row when it is down
    const tilt = vec3(local.x.mul(cos(swing)).sub(local.y.mul(sin(swing))), local.x.mul(sin(swing)).add(local.y.mul(cos(swing))), local.z.add(0.18)).mul(up)
    const c = cos(at.w)
    const s = sin(at.w)
    return vec3(tilt.x.mul(c).add(tilt.z.mul(s)), tilt.y, tilt.z.mul(c).sub(tilt.x.mul(s))).add(at.xyz)
  }
  const cloth = new MeshStandardNodeMaterial({ roughness: 0.8, side: 2 })
  const ripple = sin(uv().x.mul(7).sub(time.mul(7)).add(seed.mul(30))).mul(uv().x).mul(0.1)
  cloth.positionNode = planted(vec3(positionLocal.x, positionLocal.y.add(ripple.mul(0.4)), ripple))
  const club = mix(clubs[0]!, clubs[1]!, own.y)
  const trim = mix(accents[0]!, accents[1]!, own.y)
  const band = step(uv().y.sub(0.5).abs(), 0.14)
  cloth.colorNode = vec4(mix(club, trim, band).mul(ripple.mul(3).add(1)), 1)
  const pole = new MeshStandardNodeMaterial({ color: 0xb9bec6, roughness: 0.5 })
  pole.positionNode = planted(positionLocal)
  const data: Record<string, [number[], number]> = { place: [place, 4], look: [look, 2] }
  for (const [shape, material] of [
    [new PlaneGeometry(1.25, 0.8, 10, 2).translate(0.64, 1.55, 0), cloth],
    [new CylinderGeometry(0.014, 0.014, 2, 5).translate(0, 1, 0), pole],
  ] as const) {
    const mesh = new Mesh(instanced(shape, data, FLAGS), material)
    mesh.frustumCulled = false
    group.add(mesh)
  }

  const flash = uniform(0)
  const cameras = pick(seats, FLASHES, [0, 15])
  const spot = attribute<'vec4'>('place', 'vec4')
  // each camera has its own rhythm and stays dark for most of it
  const beat = time.mul(1.3).add(spot.w.mul(97)).toVar()
  const chance = fract(sin(beat.floor().mul(12.9898).add(spot.w.mul(78.233))).mul(43758.5453))
  const lit = step(chance, flash.mul(0.5)).mul(smoothstep(0, 0.12, fract(beat)).mul(smoothstep(0.12, 0.3, fract(beat)).oneMinus()))
  const spark = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })
  spark.positionNode = positionLocal.mul(lit.add(0.001)).add(spot.xyz)
  spark.colorNode = vec3(0.85, 0.93, 1).mul(smoothstep(0, 0.5, uv().sub(0.5).length()).oneMinus().pow(2)).mul(lit).mul(3)
  // two crossed quads show from every side
  const sparks = instanced(new PlaneGeometry(0.75, 0.75), { place: [cameras.flatMap(s => [s.x, s.y + 1.25, s.z, Math.random()]), 4] }, FLASHES)
  const front = new Mesh(sparks, spark)
  const side = new Mesh(instanced(new PlaneGeometry(0.75, 0.75).rotateY(Math.PI / 2), { place: [Array.from(sparks.getAttribute('place').array), 4] }, FLASHES), spark)
  spark.side = 2
  for (const mesh of [front, side]) {
    mesh.frustumCulled = false
    group.add(mesh)
  }
  return { group, flash }
}
