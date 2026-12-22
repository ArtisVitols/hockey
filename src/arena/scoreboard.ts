import { BoxGeometry, CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { texture, uniform } from 'three/tsl'

export interface BoardState {
  names: [string, string]
  colors: [number, number]
  score: [number, number]
  shots: [number, number]
  clock: string
  period: string
  // club that has just scored
  goal: 0 | 1 | null
}

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0')
// dark club colours would vanish on a black screen
export function screenColor(c: number): string {
  const parts = [c >> 16 & 255, c >> 8 & 255, c & 255]
  const top = Math.max(...parts, 1)
  const gain = Math.max(1, 210 / top)
  return `rgb(${parts.map(p => Math.round(Math.min(255, p * gain + (gain > 1 ? 24 : 0)))).join()})`
}

function screen(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 8
  return { ctx: canvas.getContext('2d')!, map }
}

const FONT = '"Arial Black", Arial, sans-serif'

// Centre-hung cube and the LED ribbon around the stands. Both are redrawn only
// when something they show has changed.
export class Scoreboard {
  readonly group = new Group()
  private cube = screen(1024, 544)
  private band = screen(2048, 40)
  readonly ribbon = { map: this.band.map, scroll: uniform(0) }
  private shown = ''
  private banner = ''

  constructor() {
    this.band.map.wrapS = RepeatWrapping
    const body = new Mesh(new BoxGeometry(7, 4.5, 7), new MeshStandardMaterial({ color: 0x14161a, roughness: 0.6, metalness: 0.3 }))
    this.group.add(body)
    const material = new MeshBasicNodeMaterial()
    material.colorNode = texture(this.cube.map).rgb.mul(1.7)
    const face = new PlaneGeometry(6.4, 3.4)
    for (let i = 0; i < 4; i++) {
      const side = new Mesh(face, material)
      side.rotation.y = i * Math.PI / 2
      side.position.set(Math.sin(side.rotation.y) * 3.52, 0, Math.cos(side.rotation.y) * 3.52)
      this.group.add(side)
    }
    // above the vertical camera's height (y=15); lower it would block the view up ice
    this.group.position.set(0, 18, 0)
  }

  update(state: BoardState, seconds: number): void {
    this.ribbon.scroll.value = seconds * 0.02 % 1
    const key = JSON.stringify(state)
    if (key === this.shown) return
    this.shown = key
    this.drawCube(state)
    // the ribbon leaves the running clock out, so it changes rarely
    const banner = JSON.stringify([state.names, state.colors, state.score, state.period, state.goal])
    if (banner === this.banner) return
    this.banner = banner
    this.drawBand(state)
  }

  private drawCube({ names, colors, score, shots, clock, period, goal }: BoardState) {
    const { ctx, map } = this.cube
    const { width, height } = ctx.canvas
    ctx.fillStyle = goal === null ? '#05080f' : hex(colors[goal])
    ctx.fillRect(0, 0, width, height)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const text = (value: string, x: number, y: number, size: number, color: string, max = 460) => {
      ctx.font = `900 ${size}px ${FONT}`
      ctx.fillStyle = color
      ctx.fillText(value, x, y, max)
    }
    if (goal !== null) {
      text('GOAL!', width / 2, height * 0.4, 260, '#ffffff', 940)
      text(names[goal], width / 2, height * 0.8, 96, '#ffffff', 900)
    } else {
      for (const t of [0, 1] as const) {
        const x = t ? width - 215 : 215
        ctx.fillStyle = hex(colors[t])
        ctx.fillRect(x - 195, 28, 390, 92)
        text(names[t], x, 76, 58, '#ffffff', 370)
        text(String(score[t]), x, 268, 250, screenColor(colors[t]))
        text(`SHOTS ${shots[t]}`, x, 470, 52, '#aebccd')
      }
      text(clock, width / 2, 220, 92, '#ffd166', 250)
      text(period, width / 2, 330, 64, '#eef2f8', 230)
    }
    map.needsUpdate = true
  }

  private drawBand({ names, colors, score, period, goal }: BoardState) {
    const { ctx, map } = this.band
    const { width, height } = ctx.canvas
    ctx.fillStyle = goal === null ? '#060b16' : hex(colors[goal])
    ctx.fillRect(0, 0, width, height)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.font = `900 32px ${FONT}`
    const words: [string, string][] = goal !== null
      ? Array.from({ length: 6 }, (_, i): [string, string] => [i % 2 ? names[goal] : 'GOAL!', '#ffffff'])
      : [[names[0], screenColor(colors[0])], [`${score[0]} – ${score[1]}`, '#ffffff'], [names[1], screenColor(colors[1])],
        [period, '#ffd166'], ['HOCKEY NIGHT', '#68f2df'], ['RINKSIDE', '#7f8fa3']]
    words.forEach(([word, color], i) => {
      ctx.fillStyle = color
      ctx.fillText(word, (i + 0.5) * width / words.length, height / 2 + 2, width / words.length - 24)
    })
    map.needsUpdate = true
  }
}
