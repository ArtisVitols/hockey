import { WebGPURenderer } from 'three/webgpu'
import { ACESFilmicToneMapping, PCFSoftShadowMap } from 'three'
import type { Graphics } from './graphics'

export interface RendererStatus {
  requested: Graphics['renderer']
  backend: 'WebGPU' | 'WebGL2'
  device: string
  problem: string | null  // why WebGPU is not in use although it was wanted
  gpuTiming: boolean
}

// `?webgl=1` and `?renderer=webgpu|webgl2|auto` win over the saved choice.
export function requestedRenderer(search: string, saved: Graphics['renderer']): Graphics['renderer'] {
  const q = new URLSearchParams(search)
  if (q.has('webgl')) return 'WebGL2'
  const named = { webgpu: 'WebGPU', webgl2: 'WebGL2', auto: 'Auto' } as const
  return named[(q.get('renderer') ?? '').toLowerCase() as keyof typeof named] ?? saved
}

interface Adapter { info?: { vendor?: string, architecture?: string, description?: string, isFallbackAdapter?: boolean }, isFallbackAdapter?: boolean }

async function findWebGPU(): Promise<{ adapter: Adapter | null, problem: string | null }> {
  if (!window.isSecureContext) return { adapter: null, problem: 'WebGPU needs an https:// or localhost address' }
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(o: object): Promise<Adapter | null> } }).gpu
  if (!gpu) return { adapter: null, problem: 'this browser has WebGPU missing or switched off' }
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' })
    return { adapter, problem: adapter ? null : 'the browser found no graphics driver it allows for WebGPU' }
  } catch (error) {
    return { adapter: null, problem: String(error) }
  }
}

export async function createRenderer(container: HTMLElement, requested: Graphics['renderer']):
Promise<{ renderer: WebGPURenderer, status: RendererStatus }> {
  const found = requested === 'WebGL2' ? { adapter: null, problem: null } : await findWebGPU()
  let problem = found.problem
  const software = !!(found.adapter?.info?.isFallbackAdapter ?? found.adapter?.isFallbackAdapter)
  // Auto avoids a software driver; a forced choice accepts whatever exists
  if (requested === 'Auto' && software) problem = 'only a software WebGPU driver was found'
  const make = async (forceWebGL: boolean) => {
    const renderer = new WebGPURenderer({ antialias: true, forceWebGL, powerPreference: 'high-performance' })
    await renderer.init()
    return renderer
  }
  let renderer: WebGPURenderer
  if (!found.adapter || problem) renderer = await make(true)
  else try {
    renderer = await make(false)
  } catch (error) {
    problem = error instanceof Error ? error.message : String(error)
    renderer = await make(true)
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  container.appendChild(renderer.domElement)

  const backend = backendName(renderer)
  if (backend === 'WebGL2' && requested !== 'WebGL2') problem ??= 'the browser refused a WebGPU device'
  const info = found.adapter?.info
  return { renderer, status: {
    requested, backend, problem,
    device: backend === 'WebGPU' ? info?.description || [info?.vendor, info?.architecture].filter(Boolean).join(' ') : '',
    gpuTiming: backend === 'WebGPU' && renderer.hasFeature('timestamp-query'),
  } }
}

export function backendName(renderer: WebGPURenderer): RendererStatus['backend'] {
  const backend = renderer.backend as { isWebGPUBackend?: boolean }
  return backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'
}

// A crashed driver leaves a blank canvas while the game keeps running. three.js
// ignores the reason 'destroyed', which is what browsers report in that case.
export function onGraphicsLost(renderer: WebGPURenderer, lost: () => void): void {
  let leaving = false
  let reported = false
  window.addEventListener('pagehide', () => { leaving = true })
  window.addEventListener('pageshow', () => { leaving = false })
  const report = () => {
    if (leaving || reported) return
    reported = true
    lost()
  }
  const { device } = renderer.backend as { device?: { lost: Promise<unknown> } }
  device?.lost.then(report)
  renderer.domElement.addEventListener('webglcontextlost', report)
}

// GPU time of recent frames in milliseconds. Only collected while enabled.
export class GpuTimer {
  milliseconds = 0
  private busy = false
  constructor(private renderer: WebGPURenderer, private supported: boolean) {}

  set enabled(on: boolean) {
    (this.renderer.backend as unknown as { trackTimestamp: boolean }).trackTimestamp = on && this.supported
    if (!on) this.milliseconds = 0
  }

  // the query pool is small, so results are collected every frame
  collect(): void {
    if (this.busy || !(this.renderer.backend as unknown as { trackTimestamp: boolean }).trackTimestamp) return
    this.busy = true
    this.renderer.resolveTimestampsAsync('render').then(ms => {
      if (ms) this.milliseconds = this.milliseconds ? this.milliseconds * 0.9 + ms * 0.1 : ms
    }).catch(() => {}).finally(() => { this.busy = false })
  }
}
