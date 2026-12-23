import { CylinderGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, LatheGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, TorusGeometry, Vector2 } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { attribute, cos, float, fract, max, positionLocal, sin, uniform, vec3 } from 'three/tsl'

const PIECES = 900
const HEIGHT = 11

// The cup on its table at centre ice, and the paper that rains on the winners.
export class TrophyScene {
  readonly group = new Group()
  private readonly clock = uniform(0)
  private readonly cup = new Group()

  constructor() {
    const silver = new MeshStandardMaterial({ color: 0xe3e8ee, metalness: 0.8, roughness: 0.2, emissive: 0x39424c })
    const gold = new MeshStandardMaterial({ color: 0xe8b23c, metalness: 0.8, roughness: 0.25, emissive: 0x4a3208 })
    const cloth = new MeshStandardMaterial({ color: 0x6a1020, roughness: 0.85 })
    const table = new Mesh(new CylinderGeometry(0.46, 0.52, 0.8, 32), cloth)
    table.position.y = 0.4
    const profile = [[0, 0], [0.19, 0], [0.19, 0.12], [0.165, 0.14], [0.165, 0.25], [0.14, 0.27], [0.14, 0.38], [0.075, 0.42], [0.05, 0.48], [0.06, 0.52],
      [0.13, 0.57], [0.2, 0.66], [0.225, 0.78], [0.235, 0.8], [0.215, 0.79], [0.18, 0.67], [0, 0.6]].map(([x, y]) => new Vector2(x, y))
    const bowl = new Mesh(new LatheGeometry(profile, 48), silver)
    this.cup.add(bowl)
    for (const [y, r] of [[0.13, 0.186], [0.26, 0.162], [0.8, 0.228]] as const) {
      const band = new Mesh(new TorusGeometry(r, 0.012, 10, 48).rotateX(Math.PI / 2), gold)
      band.position.y = y
      this.cup.add(band)
    }
    for (const side of [-1, 1]) {
      const handle = new Mesh(new TorusGeometry(0.1, 0.014, 10, 28, Math.PI * 1.15).rotateZ(-Math.PI * 0.57), gold)
      handle.position.set(side * 0.2, 0.68, 0)
      if (side < 0) handle.rotation.y = Math.PI
      this.cup.add(handle)
    }
    this.cup.position.y = 0.8
    for (const o of [table, ...this.cup.children]) o.castShadow = true

    const plane = new PlaneGeometry(0.09, 0.06)
    const paper = new InstancedBufferGeometry()
    paper.index = plane.index
    for (const name of ['position', 'normal', 'uv']) paper.setAttribute(name, plane.getAttribute(name))
    const seeds = Float32Array.from({ length: PIECES * 4 }, () => Math.random())
    paper.setAttribute('seed', new InstancedBufferAttribute(seeds, 4))
    paper.instanceCount = PIECES
    const seed = attribute<'vec4'>('seed', 'vec4')
    // each piece falls again and again; the first ones start above the lamps' reach
    const fall = this.clock.mul(seed.w.mul(0.5).add(0.9)).div(HEIGHT).sub(seed.x)
    const y = max(fract(fall).oneMinus().mul(HEIGHT), 0.02)
    const spin = this.clock.mul(seed.w.mul(5).add(3)).add(seed.x.mul(40))
    const local = vec3(positionLocal.x.mul(cos(spin)), positionLocal.y, positionLocal.x.mul(sin(spin))).mul(fall.greaterThan(0).select(float(1), float(0)))
    const material = new MeshBasicNodeMaterial({ side: 2 })
    material.positionNode = local.add(vec3(seed.y.sub(0.5).mul(15).add(sin(spin.mul(0.4)).mul(0.25)), y, seed.z.sub(0.5).mul(12)))
    // gold, white and the colour of the light, shaded by the spin
    material.colorNode = seed.z.mul(3).floor().equal(0).select(vec3(0.95, 0.68, 0.16), seed.w.greaterThan(0.5).select(vec3(0.92, 0.94, 0.97), vec3(0.16, 0.62, 0.95)))
      .mul(cos(spin).abs().mul(0.6).add(0.4))
    const rain = new Mesh(paper, material)
    rain.frustumCulled = false
    this.group.add(table, this.cup, rain)
    this.group.visible = false
  }

  start() {
    this.clock.value = 0
    this.group.visible = true
  }

  update(dt: number) {
    this.clock.value += dt
    this.cup.rotation.y += dt * 0.35
  }

  stop() { this.group.visible = false }
}
