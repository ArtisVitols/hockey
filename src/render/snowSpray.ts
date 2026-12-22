import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import {
  attribute, cameraProjectionMatrix, cameraViewMatrix, exp, float, max, positionGeometry, smoothstep, step, uniform,
  uv, varying, vec3, vec4,
} from 'three/tsl'

export const SNOW_CAPACITY = 6144
const DRAG = 2.4
const GRAVITY = 9.81
export const SNOW_LIFE = 1.3

// Snow thrown up by blades. Only the launch of each flake is written, once; the
// vertex shader works out its flight from the launch time. The CPU cost is
// therefore the same for one flake or thousands, on WebGPU and WebGL2 alike.
export class SnowSpray {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>
  private launch = new InstancedBufferAttribute(new Float32Array(SNOW_CAPACITY * 4), 4) // origin, birth
  private motion = new InstancedBufferAttribute(new Float32Array(SNOW_CAPACITY * 4), 4) // velocity, size
  private clock = uniform(0)
  private time = 0
  private cursor = 0
  private used = 0
  private written = 0
  private lastBirth = -Infinity

  constructor() {
    const plane = new PlaneGeometry(1, 1)
    const geometry = new InstancedBufferGeometry()
    geometry.index = plane.index
    geometry.setAttribute('position', plane.getAttribute('position'))
    geometry.setAttribute('uv', plane.getAttribute('uv'))
    geometry.setAttribute('launch', this.launch.setUsage(DynamicDrawUsage))
    geometry.setAttribute('motion', this.motion.setUsage(DynamicDrawUsage))
    geometry.instanceCount = 0

    const launch = attribute<'vec4'>('launch', 'vec4')
    const motion = attribute<'vec4'>('motion', 'vec4')
    const age = this.clock.sub(launch.w)
    const alive = step(0, age).mul(step(age, SNOW_LIFE))
    // closed form of falling with linear drag
    const spent = exp(age.mul(-DRAG)).oneMinus().div(DRAG)
    const flight = launch.xyz.add(motion.xyz.mul(spent))
      .sub(vec3(0, age.sub(spent).mul(GRAVITY / DRAG), 0))
    const world = vec3(flight.x, max(flight.y, 0.012), flight.z)
    const mist = step(0.08, motion.w)
    const size = motion.w.mul(age.mul(mist).mul(2.2).add(1)).mul(alive)
    const view = cameraViewMatrix.mul(vec4(world, 1))

    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
    material.vertexNode = cameraProjectionMatrix.mul(view.add(vec4(positionGeometry.xy.mul(size), 0, 0)))
    material.colorNode = vec3(0.86, 0.92, 1)
    const fade = varying(smoothstep(0.35, 1, age.div(SNOW_LIFE)).oneMinus().mul(mist.mul(-0.86).add(1)))
    material.opacityNode = smoothstep(0.1, 0.5, uv().sub(0.5).length()).oneMinus().mul(fade).mul(float(0.9))
    this.mesh = new Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  // number of flakes that can still be in the air
  get active(): number { return this.mesh.visible ? this.used : 0 }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void {
    const i = this.cursor
    this.launch.setXYZW(i, x, y, z, this.time)
    this.motion.setXYZW(i, vx, vy, vz, size)
    this.cursor = (i + 1) % SNOW_CAPACITY
    this.used = Math.max(this.used, i + 1)
    this.written++
    this.lastBirth = this.time
  }

  update(dt: number): void {
    if (this.written) {
      const count = Math.min(this.written, SNOW_CAPACITY)
      const start = (this.cursor - count + SNOW_CAPACITY) % SNOW_CAPACITY
      for (const data of [this.launch, this.motion]) {
        data.clearUpdateRanges()
        data.addUpdateRange(start * 4, Math.min(count, SNOW_CAPACITY - start) * 4)
        if (start + count > SNOW_CAPACITY) data.addUpdateRange(0, (start + count - SNOW_CAPACITY) * 4)
        data.needsUpdate = true
      }
      this.written = 0
    }
    this.time += dt
    this.clock.value = this.time
    this.mesh.visible = this.time - this.lastBirth < SNOW_LIFE
    if (!this.mesh.visible) this.cursor = this.used = 0
    this.mesh.geometry.instanceCount = this.used
  }

  reset(): void {
    this.cursor = this.used = this.written = 0
    this.lastBirth = -Infinity
    this.mesh.visible = false
    this.mesh.geometry.instanceCount = 0
  }
}
