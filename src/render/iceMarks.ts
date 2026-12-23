import {
  AddEquation, CustomBlending, DoubleSide, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Object3D,
  OneFactor, OneMinusSrcColorFactor, OrthographicCamera, PlaneGeometry, RenderTarget, RGFormat, Scene, Color,
  type Texture,
} from 'three'
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu'
import { smoothstep, uv, vec3 } from 'three/tsl'
import { RINK } from '../config'

const CAPACITY = 128

// The whole ice sheet as one texture that skates draw into. Red holds blade
// cuts, green holds loose snow. Nothing is stored per mark, so a period of
// skating costs the same as the first second.
export class IceMarks {
  private target = new RenderTarget(2048, 1024, {
    format: RGFormat, depthBuffer: false, generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8,
  })
  private scene = new Scene()
  // looking down with -z at the top of the image
  private camera = new OrthographicCamera(-RINK.halfLength, RINK.halfLength, RINK.halfWidth, -RINK.halfWidth, 1, 20)
  private stamps: InstancedMesh
  private transform = new Object3D()
  private color = new Color()
  private wipe = true
  pending = 0

  constructor() {
    const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, side: DoubleSide, transparent: true })
    // result = mark + old * (1 - mark): repeated passes approach full wear
    material.blending = CustomBlending
    material.blendEquation = AddEquation
    material.blendSrc = OneFactor
    material.blendDst = OneMinusSrcColorFactor
    const across = uv().y.sub(0.5).abs().mul(2)
    material.colorNode = vec3(smoothstep(0.2, 1, across).oneMinus())
    this.stamps = new InstancedMesh(geometry, material, CAPACITY)
    this.stamps.setColorAt(0, this.color)
    this.stamps.frustumCulled = false
    this.scene.add(this.stamps)
    this.camera.up.set(0, 0, -1)
    this.camera.position.set(0, 10, 0)
    this.camera.lookAt(0, 0, 0)
  }

  get texture(): Texture { return this.target.texture }

  resize(width: number): void {
    if (this.target.width === width) return
    this.target.setSize(width, width / 2)
    this.wipe = true
  }

  // metres covered by one texel; thinner marks would break into dots
  get texel(): number { return RINK.length / this.target.width }

  // a straight mark between two points on the ice
  stamp(x0: number, z0: number, x1: number, z1: number, width: number, cut: number, snow: number): void {
    if (this.pending === CAPACITY) return
    const wide = Math.max(width, this.texel * 1.8)
    // a widened line keeps its total strength
    const strength = Math.min(1, width / wide * 1.4)
    const o = this.transform
    o.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2)
    o.rotation.y = -Math.atan2(z1 - z0, x1 - x0)
    o.scale.set(Math.hypot(x1 - x0, z1 - z0) + this.texel, 1, wide)
    o.updateMatrix()
    this.stamps.setMatrixAt(this.pending, o.matrix)
    this.stamps.setColorAt(this.pending++, this.color.setRGB(cut * strength, snow * strength, 0))
  }

  clear(): void {
    this.pending = 0
    this.wipe = true
  }

  // draws the stamps collected since the last frame into the texture
  flush(renderer: WebGPURenderer): void {
    if (!this.pending && !this.wipe) return
    // an invisible mark, so that the first real one finds its shader built
    if (!this.pending) this.stamp(0, 0, 0, 0, 0, 0, 0)
    this.stamps.count = this.pending
    this.stamps.visible = this.pending > 0
    this.stamps.instanceMatrix.needsUpdate = true
    this.stamps.instanceColor!.needsUpdate = true
    const { autoClear } = renderer
    const before = renderer.getRenderTarget()
    renderer.autoClear = this.wipe
    renderer.setRenderTarget(this.target)
    renderer.render(this.scene, this.camera)
    renderer.setRenderTarget(before)
    renderer.autoClear = autoClear
    this.pending = 0
    this.wipe = false
  }
}
