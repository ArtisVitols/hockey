import type { Graphics } from '../render/graphics'
import type { Level } from '../render/quality'
import type { RendererStatus } from '../render/renderer'
import { dismiss } from './navigation'

// Measures an AI match at fixed settings on both renderers and shows one text
// to copy. The page reloads between renderers, so progress lives in
// sessionStorage. The player's own settings are never changed.
const KEY = 'hockey.speedtest'
const RENDERERS = ['webgpu', 'webgl2'] as const

export interface Step { name: string, level: Level, set?: Partial<Graphics> }
export const STEPS: readonly Step[] = [
  { name: 'Ultra', level: 'Ultra' },
  { name: 'High', level: 'High' },
  { name: 'High, double resolution', level: 'High', set: { resolution: '200%' } },
  { name: 'Medium', level: 'Medium' },
  { name: 'Low', level: 'Low' },
]
const WARM_UP = 2.5 // seconds ignored after each change while shaders build
const FIRST = 4 // extra seconds after loading
const MEASURE = 9
const MIN_FRAMES = 3

// cpu: the game's own milliseconds per frame, on average and in its slowest hundredth.
// Dips that are missing there come from the browser, the driver or other programs.
export interface Measurement { fps: number, low: number, gpu: number, draws: number, cpu: number, cpuLow: number }

// fps over the whole sample, and over its slowest hundredth
export function summarize(frames: readonly number[], gpu: number, draws: number, cpu: readonly number[]): Measurement {
  const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length
  const slowest = (list: readonly number[]) => mean([...list].sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(list.length / 100))))
  return { fps: 1 / mean(frames), low: 1 / slowest(frames), gpu, draws, cpu: mean(cpu), cpuLow: slowest(cpu) }
}

// Walks through the steps, fed with the time of every frame.
export class SpeedRun {
  index = 0
  readonly results: Measurement[] = []
  private time: number
  private frames: number[] = []
  private cpu: number[] = []

  constructor(private readonly begin: (step: Step) => void, private readonly scale = 1, private readonly steps = STEPS) {
    this.time = -FIRST * scale
    begin(steps[0]!)
  }

  // the tab was hidden or the window changed size: measure this step again
  again() {
    this.time = 0
    this.frames = []
    this.cpu = []
  }

  // true once every step is measured
  frame(seconds: number, gpu: number, draws: number, cpu: number): boolean {
    if (this.index >= this.steps.length) return true
    this.time += seconds
    if (this.time <= WARM_UP * this.scale) return false
    this.frames.push(seconds)
    this.cpu.push(cpu)
    if (this.time < (WARM_UP + MEASURE) * this.scale || this.frames.length < (this.scale < 1 ? 1 : MIN_FRAMES)) return false
    this.results.push(summarize(this.frames, gpu, draws, this.cpu))
    this.again()
    if (++this.index === this.steps.length) return true
    this.begin(this.steps[this.index]!)
    return false
  }
}

const rate = (fps: number) => fps < 10 ? fps.toFixed(1) : String(Math.round(fps))

export function line(renderer: string, step: string, size: string, m: Measurement): string {
  return `${renderer} · ${step} · ${size}: ${rate(m.fps)} fps, slowest 1% ${rate(m.low)} fps` +
    `, game ${m.cpu.toFixed(1)} ms, slowest 1% ${m.cpuLow.toFixed(1)} ms` +
    `${m.gpu ? `, GPU ${m.gpu.toFixed(1)} ms` : ''}, ${m.draws} draws`
}

interface Progress { part: number, lines: string[], device: string, back: string, scale: number }

function open(progress: Progress) {
  sessionStorage.setItem(KEY, JSON.stringify(progress))
  const url = new URL(location.href)
  url.search = `?speedtest&ai=1&seed=1&period=3600&camview=broadcast&renderer=${RENDERERS[progress.part]}`
  location.replace(url)
}

export function startSpeedTest() {
  const back = new URL(location.href)
  const scale = Number(back.searchParams.get('speedscale') ?? 1) // short runs for browser tests
  open({ part: 0, lines: [], device: '', back: back.href, scale })
}

function read(): Progress | null {
  if (!new URLSearchParams(location.search).has('speedtest')) return null
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Progress | null } catch { return null }
}

function webglDevice(): string {
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) return ''
  const names = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}

function browser(): string {
  const found = /(Edg|OPR|Firefox|Chrome)\/(\d+)/.exec(navigator.userAgent)
  return found ? `${{ Edg: 'Edge', OPR: 'Opera' }[found[1]!] ?? found[1]} ${found[2]}` : 'unknown browser'
}

export interface SpeedTest {
  quick: boolean // shortened for browser tests
  frame(seconds: number, gpu: number, draws: number, cpu: number, size: string): void
}

const wantedBy = (progress: Progress) => RENDERERS[progress.part] === 'webgpu' ? 'WebGPU' : 'WebGL2'

function leave(progress: Progress) {
  sessionStorage.removeItem(KEY)
  location.replace(progress.back)
}

function next(progress: Progress) {
  if (progress.part + 1 < RENDERERS.length) return open({ ...progress, part: progress.part + 1 })
  document.getElementById('speed-tag')?.remove()
  showResult([
    'Hockey speed test',
    `Graphics: ${webglDevice() || progress.device || 'unknown'}`,
    `Browser: ${browser()} · Screen ${screen.width}×${screen.height} at ${devicePixelRatio}× · Window ${innerWidth}×${innerHeight}`,
    ...progress.lines,
  ].join('\n'), () => leave(progress))
}

// Call before building the game: true when a test is running but its renderer
// does not exist here. It is noted and the test moves on.
export function speedTestSkips(status: RendererStatus): boolean {
  const progress = read()
  if (!progress || status.backend === wantedBy(progress)) return false
  progress.lines.push(`${wantedBy(progress)}: not available, ${status.problem}`)
  next(progress)
  return true
}

// Null unless the address asks for a test that was started from the menu.
export function speedTest(status: RendererStatus, apply: (step: Step) => void): SpeedTest | null {
  const progress = read()
  if (!progress) return null
  const tag = document.createElement('div')
  tag.id = 'speed-tag'
  document.body.append(tag)
  window.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return
    e.stopImmediatePropagation()
    if (e.code === 'Escape') leave(progress)
  }, true)

  const wanted = wantedBy(progress)
  progress.device ||= status.device
  // browser tests draw in software, where one High frame can take 20 seconds
  const steps = progress.scale < 1 ? STEPS.slice(-2) : STEPS
  const run = new SpeedRun(step => {
    const n = progress.part * steps.length + steps.indexOf(step) + 1
    tag.textContent = `SPEED TEST ${n} of ${RENDERERS.length * steps.length} · ${wanted} · ${step.name} · keep this tab in front · Esc stops`
    apply(step)
  }, progress.scale, steps)
  document.addEventListener('visibilitychange', () => run.again())
  window.addEventListener('resize', () => run.again())
  let finished = false
  return { quick: progress.scale < 1, frame(seconds, gpu, draws, cpu, size) {
    if (finished) return
    const before = run.results.length
    finished = run.frame(seconds, gpu, draws, cpu)
    if (run.results.length > before) progress.lines.push(line(wanted, steps[before]!.name, size, run.results[before]!))
    if (finished) next(progress)
  } }
}

function showResult(text: string, leave: () => void) {
  const dialog = document.createElement('dialog')
  dialog.className = 'menu-card speed-card'
  dialog.innerHTML = `<h1>SPEED TEST</h1><p>The frame rate cannot exceed your monitor's refresh rate.</p>
    <textarea readonly aria-label="Results" rows="16"></textarea>
    <div class="menu-row"><button data-copy autofocus>COPY RESULTS</button><button data-cancel>DONE</button></div>`
  const area = dialog.querySelector('textarea')!
  area.value = text
  dialog.oncancel = e => {
    e.preventDefault()
    leave()
  }
  dialog.onclick = async e => {
    if (!(e.target instanceof HTMLButtonElement)) return
    if (e.target.hasAttribute('data-cancel')) {
      dismiss(dialog)
      return leave()
    }
    try {
      await navigator.clipboard.writeText(text)
      e.target.textContent = 'COPIED'
    } catch {
      area.select() // no clipboard permission: leave the text selected
      e.target.textContent = 'PRESS CTRL+C'
    }
  }
  document.body.append(dialog)
  dialog.showModal()
}
