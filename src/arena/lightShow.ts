import { AdditiveBlending, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, Quaternion, Vector3 } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { normalView, positionViewDirection, smoothstep, uniform, uv } from 'three/tsl'
import { BANK_Y } from '../render/lighting'
import { NO_REFLECTION } from '../render/layers'

export type ShowMode = 'intro' | 'goal' | 'trophy'

const LAMPS: readonly [number, number][] = [[-21, -8.5], [-9, 8.5], [9, -8.5], [21, 8.5], [-15, 0], [15, 0], [-3, -8.5], [3, 8.5]]
const TOP = BANK_Y - 0.7
const DOWN = new Vector3(0, -1, 0)
const _from = new Vector3()
const _to = new Vector3()
const _q = new Quaternion()

// Where beam `i` meets the ice. Slow sweeps, so nothing in the arena strobes.
export function beamTarget(mode: ShowMode, i: number, seconds: number, focusX: number, focusZ: number): [x: number, z: number, radius: number] {
  const phase = seconds * (mode === 'goal' ? 1.7 : 0.8) + i * 0.785
  if (mode === 'intro') return i < 4
    ? [focusX + Math.sin(phase) * 1.4, focusZ + Math.cos(phase * 0.7) * 1.4, 2.1]
    : [Math.sin(phase * 0.6 + i) * 20, Math.cos(phase * 0.45) * 9, 1.7]
  if (mode === 'trophy') return i === 4 ? [focusX, focusZ, 3] : [Math.cos(phase * 0.5) * 9, Math.sin(phase * 0.5) * 7, 1.8]
  return [focusX * 0.55 + Math.sin(phase) * 9, Math.cos(phase * 0.8) * 9.5, 1.9]
}

// Coloured search lights hanging from the lamp trusses. The beams are glowing
// cones with a bright patch on the ice, not real lights: no shader of the
// arena has to change when a show begins.
export class LightShow {
  readonly group = new Group()
  // 0..1, how far the arena lamps should be turned down
  dim = 0
  enabled = true
  private readonly colors = [uniform(new Color()), uniform(new Color())]
  private readonly power = uniform(0)
  private readonly beams: { cone: Mesh, pool: Mesh, x: number, z: number }[] = []
  private mode: ShowMode = 'goal'
  private until = -Infinity
  private time = 0
  private readonly focus = { x: 0, z: 0 }

  constructor() {
    const cone = new CylinderGeometry(0.06, 1, 1, 28, 1, true).translate(0, -0.5, 0)
    const disc = new CircleGeometry(1, 28).rotateX(-Math.PI / 2)
    const materials = this.colors.map(color => {
      const beam = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
      // soft edges where the cone is seen edge-on, fading on the way down
      const face = normalView.dot(positionViewDirection).abs()
      beam.colorNode = color.mul(this.power).mul(face.mul(face)).mul(uv().y.mul(0.32).add(0.05))
      const pool = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })
      pool.colorNode = color.mul(this.power).mul(smoothstep(0.1, 0.5, uv().sub(0.5).length()).oneMinus()).mul(0.55)
      return { beam, pool }
    })
    LAMPS.forEach(([x, z], i) => {
      const { beam, pool } = materials[i % 2]!
      const parts = { cone: new Mesh(cone, beam), pool: new Mesh(disc, pool), x, z }
      parts.cone.position.set(x, TOP, z)
      parts.pool.layers.set(NO_REFLECTION)
      this.beams.push(parts)
      this.group.add(parts.cone, parts.pool)
    })
    this.group.visible = false
  }

  get running() { return this.time < this.until }

  start(mode: ShowMode, colors: [number, number], seconds: number, x = 0, z = 0) {
    if (!this.enabled) return
    this.mode = mode
    this.until = this.time + seconds
    this.aim(x, z)
    // dark club colours still have to read as light
    colors.forEach((c, i) => {
      const color = this.colors[i]!.value.setHex(c)
      const top = Math.max(color.r, color.g, color.b, 0.02)
      color.multiplyScalar(1 / top).lerp(WHITE, 0.12)
    })
  }

  aim(x: number, z: number) {
    this.focus.x = x
    this.focus.z = z
  }

  stop() { this.until = -Infinity }

  update(dt: number) {
    this.time += dt
    const ease = 1 - Math.exp(-5 * dt)
    this.power.value += ((this.running ? this.mode === 'goal' ? 0.6 : 0.85 : 0) - this.power.value) * ease
    this.dim += ((this.running ? this.mode === 'goal' ? 0.45 : this.mode === 'intro' ? 0.86 : 0.6 : 0) - this.dim) * ease
    if (!this.running && this.power.value < 0.01) this.power.value = this.dim = 0
    this.group.visible = this.power.value > 0
    if (!this.group.visible) return
    this.beams.forEach(({ cone, pool, x, z }, i) => {
      const [tx, tz, radius] = beamTarget(this.mode, i, this.time, this.focus.x, this.focus.z)
      _from.set(x, TOP, z)
      _to.set(tx, 0, tz).sub(_from)
      const length = _to.length()
      cone.quaternion.copy(_q.setFromUnitVectors(DOWN, _to.divideScalar(length)))
      cone.scale.set(radius, length, radius)
      pool.position.set(tx, 0.016 + i * 0.001, tz)
      pool.scale.setScalar(radius * 1.15)
    })
  }

  reset() {
    this.stop()
    this.power.value = this.dim = 0
    this.group.visible = false
  }
}
const WHITE = new Color(1, 1, 1)
