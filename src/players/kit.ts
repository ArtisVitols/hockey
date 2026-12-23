import { CanvasTexture, LinearSRGBColorSpace, MeshPhysicalMaterial, MeshStandardMaterial, SRGBColorSpace, Vector2 } from 'three'
import type { ProceduralPlayerColors } from './proceduralPlayer'
import { surfaceTexture } from '../core/textures'
import { eyeColor, type Look } from './looks'

// Paints the two textures used by the Blender models. The layouts mirror the
// constants marked KIT in blender/build_players.py.
export type KitColors = Pick<ProceduralPlayerColors, 'jersey' | 'pants' | 'accent'>

// ---- palette: 4×8 swatches on the left, face tile and sock tile on the right
const SIZE = 512
const CELL = SIZE / 8
// [colour or club key, roughness, metalness]
const swatches: Array<[number | keyof KitColors, number, number]> = [
  ['jersey', 0.72, 0], ['pants', 0.66, 0], ['accent', 0.6, 0], ['pants', 0.2, 0.05],
  [0xf2f4f5, 0.32, 0], [0xc9d0d6, 0.22, 1], [0x101215, 0.42, 0], [0xd9a37e, 0.55, 0],
  ['pants', 0.58, 0], [0xe6e4da, 0.85, 0], [0xe9ebec, 0.46, 0], [0xb4bbc1, 0.3, 0.9],
  [0x17191d, 0.28, 0.1], [0x0e0f11, 0.9, 0], [0x15171b, 0.36, 0.05], [0x0b0c0e, 0.9, 0],
  [0x2a1c12, 0.9, 0],
]

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0')
const channel = (c: number, shift: number) => (c >> shift & 255) / 255
export const luminance = (c: number) => 0.2126 * channel(c, 16) + 0.7152 * channel(c, 8) + 0.0722 * channel(c, 0)
const shade = (c: number, k: number) => {
  const part = (s: number) => Math.round(Math.max(0, Math.min(255, (c >> s & 255) * k)))
  return `rgb(${part(16)},${part(8)},${part(0)})`
}

function canvasTexture(width: number, height: number, srgb: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const texture = new CanvasTexture(canvas)
  texture.flipY = false // glTF texture orientation
  texture.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace
  texture.anisotropy = 8
  return { ctx: canvas.getContext('2d')!, texture }
}

let surface: CanvasTexture | undefined
// roughness in green, metalness in blue, shared by every player
function surfaceMap() {
  if (surface) return surface
  const { ctx, texture } = canvasTexture(SIZE, SIZE, false)
  ctx.fillStyle = 'rgb(0,190,0)'
  ctx.fillRect(0, 0, SIZE, SIZE)
  swatches.forEach(([, rough, metal], i) => {
    ctx.fillStyle = `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`
    ctx.fillRect(i % 4 * CELL, Math.floor(i / 4) * CELL, CELL, CELL)
  })
  ctx.fillStyle = 'rgb(0,138,0)'
  ctx.fillRect(SIZE / 2, 0, SIZE / 2, SIZE / 2)
  return surface = texture
}

function paintPalette(ctx: CanvasRenderingContext2D, colors: KitColors, look: Look) {
  const { skin, hair } = look
  swatches.forEach(([value], i) => {
    ctx.fillStyle = hex(i === 7 ? skin : i === 16 ? hair : typeof value === 'number' ? value : colors[value])
    ctx.fillRect(i % 4 * CELL, Math.floor(i / 4) * CELL, CELL, CELL)
  })
  // face: 0.24 m square centred between the eyes
  const half = SIZE / 2
  const P = half / 0.24
  const cx = half + half / 2
  const cy = half / 2
  ctx.fillStyle = hex(skin)
  ctx.fillRect(half, 0, half, half)
  const blot = (x: number, y: number, rx: number, ry: number, color: string, alpha: number) => {
    ctx.globalAlpha = alpha
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(cx + x * P, cy - y * P, rx * P, ry * P, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }
  // uneven skin: many faint spots, the same for a person every time
  let seed = skin ^ look.head * 7919 ^ look.stubble * 97
  const random = () => (seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0, (seed >>> 0) / 4294967296)
  for (let i = 0; i < 260; i++) blot((random() - 0.5) * 0.2, (random() - 0.6) * 0.18, 0.002 + random() * 0.006, 0.002 + random() * 0.005, shade(skin, random() < 0.5 ? 0.86 : 1.1), 0.1)
  // light from above: shade beside the nose, under the lip and along the jaw
  blot(0, -0.028, 0.014, 0.007, shade(skin, 0.55), 0.3)
  blot(0, -0.079, 0.016, 0.004, shade(skin, 0.6), 0.35)
  blot(0, -0.128, 0.07, 0.02, shade(skin, 0.6), 0.3)
  blot(0, 0.006, 0.006, 0.022, shade(skin, 1.12), 0.25)
  for (const s of [-1, 1]) {
    blot(s * 0.009, -0.036, 0.0042, 0.0026, shade(skin, 0.3), 0.7)
    blot(s * 0.047, -0.035, 0.02, 0.016, '#c2503f', 0.16)
    blot(s * 0.03, -0.004, 0.021, 0.013, shade(skin, 0.6), 0.35)
    blot(s * 0.0302, 0, 0.0125, 0.0066, '#dedbd5', 1)
    blot(s * 0.0302, 0, 0.0058, 0.0058, eyeColor(look), 1)
    blot(s * 0.0302, 0, 0.0028, 0.0028, '#050505', 1)
    // upper lid
    blot(s * 0.0302, 0.0062, 0.0135, 0.0022, shade(skin, 0.4), 0.8)
    // brows from short strokes, thicker toward the nose
    ctx.strokeStyle = hex(hair)
    for (let i = 0; i < 46; i++) {
      const t = i / 45
      const x = 0.013 + t * 0.035
      const y = 0.019 + 0.0045 * Math.sin(t * 2.2) - 0.003 * t + (random() - 0.5) * 0.006 * (1 - 0.6 * t)
      ctx.globalAlpha = 0.75
      ctx.lineWidth = 0.0012 * P
      ctx.beginPath()
      ctx.moveTo(cx + s * x * P, cy - y * P)
      ctx.lineTo(cx + s * (x + 0.0045) * P, cy - (y + 0.0022) * P)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  // stubble from single hairs over a soft shade, thinner toward the cheeks
  if (look.stubble) {
    blot(0, -0.09, 0.058, 0.036, hex(hair), look.stubble * 0.2)
    for (let i = 0; i < 1500 * look.stubble; i++) {
      const a = random() * Math.PI * 2
      const r = Math.sqrt(random())
      blot(Math.cos(a) * r * 0.072, -0.086 + Math.sin(a) * r * 0.04, 0.0006, 0.0009, hex(hair), 0.45)
    }
  }
  blot(0, -0.0645, 0.021, 0.0035, shade(skin, 0.68), 0.9)
  blot(0, -0.0705, 0.018, 0.0042, shade(skin, 0.82), 0.9)
  blot(0, -0.067, 0.022, 0.0011, '#3a1814', 0.8)
  // sock stripes, bottom of the tile is the ankle
  ctx.fillStyle = hex(colors.jersey)
  ctx.fillRect(half, half, half, half)
  for (const [t, h, key] of [[0.36, 0.05, 'accent'], [0.43, 0.09, 'pants'], [0.54, 0.05, 'accent']] as const) {
    ctx.fillStyle = hex(colors[key])
    ctx.fillRect(half, SIZE - (t + h) * half, half, h * half)
  }
}

// ---- jersey sewing pattern: front panel above, back panel below
const JERSEY = { width: 1024, height: 1216, halfSpan: 0.8, bottom: 0.72, scale: 640 }

// black and white stripes with a crest number; the referee wears orange bands
function paintStripes(ctx: CanvasRenderingContext2D, number: number, referee: boolean) {
  const { width, height, scale } = JERSEY
  const panel = height / 2
  ctx.fillStyle = '#f1f3f4'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#111317'
  const stripe = 0.056 * scale
  for (let x = width / 2 - stripe / 2 - stripe * 16; x < width; x += stripe * 2) ctx.fillRect(x, 0, stripe, height)
  if (referee) {
    ctx.fillStyle = '#ff5a1c'
    for (const s of [-1, 1]) ctx.fillRect(width / 2 + s * 0.42 * scale - 0.045 * scale, 0, 0.09 * scale, height)
  }
  ctx.fillStyle = '#111317'
  ctx.fillRect(width / 2 - 0.1 * scale, panel + 0.2 * scale, 0.2 * scale, 0.17 * scale)
  ctx.fillStyle = '#ffffff'
  ctx.font = `900 ${Math.round(0.14 * scale)}px "Arial Black", Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(number), width / 2, panel + 0.29 * scale)
}

function paintJersey(ctx: CanvasRenderingContext2D, name: string, person: string, colors: KitColors, number: number, goalie: boolean) {
  const { width, scale } = JERSEY
  const panel = JERSEY.height / 2
  const light = luminance(colors.jersey) > 0.42
  const ink = light ? '#14161c' : '#ffffff'
  const edge = light ? '#ffffff' : '#0b1020'
  const X = (x: number) => width / 2 + x * scale
  for (const back of [0, 1]) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, back * panel, width, panel)
    ctx.clip()
    const Y = (z: number) => back * panel + panel - (z - JERSEY.bottom) * scale
    ctx.fillStyle = hex(colors.jersey)
    ctx.fillRect(0, back * panel, width, panel)
    // contrast yoke over the shoulders
    ctx.fillStyle = hex(colors.pants)
    ctx.beginPath()
    ctx.moveTo(X(-0.36), Y(1.68))
    ctx.lineTo(X(-0.33), Y(1.5))
    ctx.quadraticCurveTo(X(0), Y(1.44), X(0.33), Y(1.5))
    ctx.lineTo(X(0.36), Y(1.68))
    ctx.fill()
    ctx.strokeStyle = hex(colors.accent)
    ctx.lineWidth = 0.012 * scale
    ctx.beginPath()
    ctx.moveTo(X(-0.33), Y(1.5))
    ctx.quadraticCurveTo(X(0), Y(1.44), X(0.33), Y(1.5))
    ctx.stroke()
    // hem and sleeve bands
    const band = (z0: number, z1: number, key: keyof KitColors) => {
      ctx.fillStyle = hex(colors[key])
      ctx.fillRect(X(-0.32), Y(z1), 0.64 * scale, (z1 - z0) * scale)
    }
    band(0.972, 1.072, 'pants')
    band(0.99, 1.01, 'accent')
    band(1.034, 1.054, 'accent')
    for (const s of [-1, 1]) {
      const cuff = (a: number, b: number, key: keyof KitColors) => {
        ctx.fillStyle = hex(colors[key])
        ctx.fillRect(X(s > 0 ? a : -b), back * panel, (b - a) * scale, panel)
      }
      cuff(0.545, 0.635, 'pants')
      cuff(0.56, 0.577, 'accent')
      cuff(0.603, 0.62, 'accent')
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    const text = (value: string, x: number, z: number, size: number, max: number) => {
      ctx.font = `900 ${Math.round(size * scale)}px "Arial Black", Arial, sans-serif`
      ctx.lineWidth = size * scale * 0.12
      ctx.strokeStyle = edge
      ctx.strokeText(value, X(x), Y(z), max * scale)
      ctx.fillStyle = ink
      ctx.fillText(value, X(x), Y(z), max * scale)
    }
    if (back) {
      text(person, 0, 1.415, 0.062, 0.34)
      text(String(number), 0, 1.235, 0.27, 0.36)
    } else {
      // club shield
      ctx.beginPath()
      ctx.moveTo(X(-0.105), Y(1.37))
      ctx.quadraticCurveTo(X(0), Y(1.4), X(0.105), Y(1.37))
      ctx.lineTo(X(0.095), Y(1.24))
      ctx.quadraticCurveTo(X(0.06), Y(1.17), X(0), Y(1.135))
      ctx.quadraticCurveTo(X(-0.06), Y(1.17), X(-0.095), Y(1.24))
      ctx.closePath()
      ctx.fillStyle = hex(colors.accent)
      ctx.fill()
      ctx.lineWidth = 0.012 * scale
      ctx.strokeStyle = hex(colors.pants)
      ctx.stroke()
      ctx.font = `italic 900 ${Math.round(0.15 * scale)}px "Arial Black", Arial, sans-serif`
      ctx.fillStyle = hex(colors.pants)
      ctx.fillText(name[0]!, X(0), Y(1.268))
    }
    if (!goalie) for (const s of [-1, 1]) text(String(number), s * 0.42, 1.52, 0.085, 0.12)
    ctx.restore()
  }
}

let glass: MeshPhysicalMaterial | undefined

export interface Kit {
  materials: { kit: MeshStandardMaterial, jersey: MeshStandardMaterial, glass: MeshPhysicalMaterial }
  // `person` goes on the back, the club's initial on the front
  paint(name: string, colors: KitColors, look: Look, person?: string): void
}

export type Official = 'referee' | 'linesman'

// One palette and one jersey texture per player. Club changes repaint them in
// place, so materials, geometry and pipelines are never rebuilt.
export function createKit(number: number, goalie: boolean, official?: Official): Kit {
  const palette = canvasTexture(SIZE, SIZE, true)
  const cloth = canvasTexture(JERSEY.width, JERSEY.height, true)
  const map = surfaceMap()
  const kit = new MeshStandardMaterial({ map: palette.texture, roughnessMap: map, metalnessMap: map, roughness: 1, metalness: 1, vertexColors: true })
  const jersey = new MeshStandardMaterial({
    map: cloth.texture,
    normalMap: surfaceTexture('jersey_folds', { flipY: false }),
    // no tangents in the file: green points up the image, as in GLTFLoader
    normalScale: new Vector2(1, -1),
    roughness: 0.78,
    vertexColors: true,
  })
  glass ??= new MeshPhysicalMaterial({ color: 0xcfe2ee, transparent: true, opacity: 0.2, roughness: 0.04, depthWrite: false })
  return {
    materials: { kit, jersey, glass },
    paint(name, colors, look, person = name) {
      paintPalette(palette.ctx, colors, look)
      if (official) paintStripes(cloth.ctx, number, official === 'referee')
      else paintJersey(cloth.ctx, name, person.toUpperCase(), colors, number, goalie)
      palette.texture.needsUpdate = cloth.texture.needsUpdate = true
    },
  }
}
