import { RenderPipeline, type Node, type WebGPURenderer } from 'three/webgpu'
import { FloatType, NearestFilter, RedFormat } from 'three'
import type { Scene, PerspectiveCamera } from 'three'
import {
  cross, float, getViewPosition, int, mix, normalize, pass, renderOutput, rtt, sample, saturation, screenUV, smoothstep,
  textureSize, uniform, vec2, vec4,
} from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { boxBlur } from 'three/addons/tsl/display/boxBlur.js'
import { smaa } from 'three/addons/tsl/display/SMAANode.js'
import type { Profile } from './quality'

// Brighter than this glows. The ice stays below it, see iceMaterial.ts.
export const GLOW = 1.15

export type PostOptions = Pick<Profile, 'ao' | 'aoScale' | 'aa' | 'bloom'>

// Scene -> ambient occlusion -> bloom -> tone mapping and grade -> SMAA.
// With only MSAA requested the scene renders straight to the canvas.
export class PostProcessing {
  private pipeline: RenderPipeline | null = null
  private parts: { dispose(): void }[] = []
  private current = ''

  constructor(private renderer: WebGPURenderer, private scene: Scene, private camera: PerspectiveCamera) {}

  configure(options: PostOptions): void {
    const key = [options.ao && options.aoScale, options.aa, options.bloom].join()
    if (key === this.current) return
    this.current = key
    this.dispose()
    if (options.aa === 'msaa' && !options.ao && !options.bloom) return
    this.pipeline = this.build(options)
  }

  private build(options: PostOptions): RenderPipeline {
    const pipeline = new RenderPipeline(this.renderer)
    const scenePass = pass(this.scene, this.camera, { samples: options.aa === 'msaa' ? 4 : 0 })
    this.parts.push(pipeline, scenePass)
    let color = scenePass.getTextureNode().rgb

    if (options.ao) {
      // single-sample copy: the occlusion shader cannot filter an MSAA depth buffer
      const depth = rtt(scenePass.getTextureNode('depth').r, null, null,
        { type: FloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false })
      const inverse = uniform(this.camera.projectionMatrixInverse)
      const at = (point: Node<'vec2'>) => getViewPosition(point, depth.sample(point).r, inverse)
      // surface direction from the nearer neighbour on each axis, so that
      // outlines do not bend the normal towards the background
      const normals = sample((point: Node<'vec2'>) => {
        const texel = vec2(1).div(vec2(textureSize(depth) as unknown as Node<'ivec2'>))
        const here = at(point).toVar()
        const left = here.sub(at(point.sub(vec2(texel.x, 0)))).toVar()
        const right = at(point.add(vec2(texel.x, 0))).sub(here).toVar()
        const down = here.sub(at(point.add(vec2(0, texel.y)))).toVar()
        const up = at(point.sub(vec2(0, texel.y))).sub(here).toVar()
        const across = left.z.abs().lessThan(right.z.abs()).select(left, right)
        const along = down.z.abs().lessThan(up.z.abs()).select(down, up)
        return normalize(cross(across, along))
      })
      const occlusion = ao(depth, normals, this.camera)
      occlusion.resolutionScale = options.aoScale
      occlusion.radius.value = 0.45
      occlusion.scale.value = 1.15
      this.parts.push(occlusion, depth)
      // the noise tile is 5x5, so a 5x5 blur removes it exactly
      const soft = boxBlur(occlusion.getTextureNode(), { size: int(2) }).r
      color = color.mul(mix(float(1), soft, 0.85))
    }
    if (options.bloom) {
      // light fixtures and glints glow, white ice does not
      const glow = bloom(vec4(color, 1), 0.3, 0.35, GLOW)
      this.parts.push(glow)
      color = color.add(glow.rgb)
    }

    pipeline.outputColorTransform = false
    const display = renderOutput(vec4(color, 1)).rgb
    const contrast = mix(display, smoothstep(0, 1, display), 0.14)
    const edge = screenUV.sub(0.5).length()
    const graded = vec4(saturation(contrast, float(1.08)).mul(smoothstep(0.5, 0.95, edge).mul(0.22).oneMinus()), 1)
    if (options.aa === 'smaa') {
      const smooth = smaa(graded)
      this.parts.push(smooth)
      pipeline.outputNode = smooth
    } else pipeline.outputNode = graded
    return pipeline
  }

  render(): void {
    if (this.pipeline) this.pipeline.render()
    else this.renderer.render(this.scene, this.camera)
  }

  private dispose(): void {
    for (const part of this.parts) part.dispose()
    this.parts = []
    this.pipeline = null
  }
}
