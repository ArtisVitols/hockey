import { choices, graphics, resetGraphics, setGraphics, type Option } from '../render/graphics'
import type { RendererStatus } from '../render/renderer'
import { dismiss } from './navigation'
import { startSpeedTest } from './speedTest'

const LEVELS = ['Auto', 'Low', 'Medium', 'High', 'Ultra']
const LABELS: Record<Option, string> = {
  renderer: 'Renderer', resolution: 'Resolution', aa: 'Anti-aliasing', shadows: 'Shadows', reflections: 'Ice reflections',
  ao: 'Ambient occlusion', bloom: 'Light glow', ice: 'Ice marks and snow', crowd: 'Crowd', effects: 'Arena show effects', officials: 'Referees on ice', display: 'Performance display',
}

export function savedQuality(): string {
  return LEVELS[Number(localStorage.getItem('hockey.Quality') ?? 0)] ?? 'Auto'
}

// null while the page runs without a game (menu tests)
export interface GraphicsPanel {
  status: RendererStatus | null
  changed(): void
  quality(level: string): void
}

function reload(renderer?: string) {
  if (renderer) setGraphics('renderer', renderer)
  // an address override would silently win over the choice made here
  const url = new URL(location.href)
  url.searchParams.delete('webgl')
  url.searchParams.delete('renderer')
  location.replace(url)
}

function describe(status: RendererStatus | null): string {
  if (!status) return ''
  const running = `Running on ${status.backend}${status.device ? ' (' + status.device + ')' : ''}.`
  return status.problem ? `${running} WebGPU is not in use: ${status.problem}.` : running
}

export function openGraphics(panel: GraphicsPanel): void {
  if (document.querySelector('dialog[open]')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'menu-card graphics-card'
  dialog.setAttribute('aria-label', 'Graphics settings')
  const field = (name: string, id: string, list: readonly string[], value: string) =>
    `<label>${name}<select data-option="${id}" aria-label="${name}">${list.map(v =>
      `<option${v === value ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`
  const draw = () => {
    dialog.innerHTML = `<h1>GRAPHICS</h1><p class="gpu-status" role="status"></p>
      ${field(LABELS.renderer, 'renderer', choices.renderer, graphics.renderer)}
      <p class="reload" hidden><button data-reload>RELOAD TO APPLY</button> A match in progress will be lost.</p>
      ${field('Quality', 'quality', LEVELS, savedQuality())}
      ${(Object.keys(LABELS) as Option[]).slice(1).map(key => field(LABELS[key], key, choices[key], graphics[key])).join('')}
      <p class="menu-help">Preset follows the quality level.</p>
      <p><button data-speed>SPEED TEST</button> Two minutes. A match in progress will be lost.</p>
      <div class="menu-row"><button data-reset>RESET</button><button data-cancel>DONE</button></div>`
    dialog.querySelector('.gpu-status')!.textContent = describe(panel.status)
    offerReload()
  }
  const offerReload = () => {
    dialog.querySelector<HTMLElement>('.reload')!.hidden = !panel.status || panel.status.requested === graphics.renderer
  }
  dialog.onchange = e => {
    const select = e.target as HTMLSelectElement
    const option = select.dataset.option!
    if (option === 'quality') {
      localStorage.setItem('hockey.Quality', String(select.selectedIndex))
      panel.quality(select.value)
    } else {
      setGraphics(option as Option, select.value)
      if (option === 'renderer') offerReload()
      else panel.changed()
    }
  }
  dialog.onclick = e => {
    if (!(e.target instanceof HTMLButtonElement)) return
    if (e.target.hasAttribute('data-reload')) return reload()
    if (e.target.hasAttribute('data-speed')) return startSpeedTest()
    if (e.target.hasAttribute('data-reset')) {
      resetGraphics()
      localStorage.removeItem('hockey.Quality')
      panel.quality('Auto')
      draw()
      dialog.querySelector<HTMLElement>('[data-reset]')!.focus()
      return
    }
    dismiss(dialog)
  }
  dialog.oncancel = e => {
    e.preventDefault()
    dismiss(dialog)
  }
  draw()
  document.body.append(dialog)
  dialog.showModal()
  dialog.querySelector('select')!.focus()
  dialog.scrollTop = 0
}

// Shown when the graphics driver stops or the game cannot start.
export function graphicsFailure(title: string, detail: string): void {
  for (const open of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dismiss(open)
  const dialog = document.createElement('dialog')
  dialog.className = 'menu-card'
  dialog.innerHTML = '<h2></h2><p></p><button autofocus data-again>RELOAD</button> <button data-webgl>USE WEBGL2</button>'
  dialog.querySelector('h2')!.textContent = title
  dialog.querySelector('p')!.textContent = detail
  dialog.oncancel = e => e.preventDefault()
  dialog.onclick = e => {
    if (!(e.target instanceof HTMLButtonElement)) return
    if (e.target.hasAttribute('data-webgl')) reload('WebGL2')
    else location.reload()
  }
  document.body.append(dialog)
  dialog.showModal()
}
