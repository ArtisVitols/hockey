import type { Profile } from './quality'

// Every graphics choice the player can make. The first entry is the default;
// 'Preset' follows the quality level. Renderer changes need a page reload.
export const choices = {
  renderer: ['Auto', 'WebGPU', 'WebGL2'],
  resolution: ['Preset', '50%', '75%', '100%', '125%', '150%', '200%'],
  aa: ['Preset', 'Off', 'SMAA', 'MSAA 4x'],
  shadows: ['Preset', 'Low', 'Medium', 'High', 'Ultra'],
  reflections: ['Preset', 'Off', 'Low', 'Medium', 'High', 'Ultra'],
  ao: ['Preset', 'Off', 'On'],
  bloom: ['Preset', 'Off', 'On'],
  ice: ['Preset', 'Low', 'Medium', 'High'],
  crowd: ['Preset', 'Low', 'Medium', 'High'],
  effects: ['Preset', 'Off', 'On'],
  officials: ['On', 'Off'],
  display: ['FPS', 'Off', 'Detailed'],
} as const
export type Option = keyof typeof choices
export type Graphics = { [K in Option]: (typeof choices)[K][number] }

const KEY = 'hockey.gfx'

export function readGraphics(raw: string | null): Graphics {
  let saved: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}')
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>
  } catch { /* corrupt settings fall back to the defaults */ }
  return Object.fromEntries(Object.entries(choices).map(([key, list]) =>
    [key, (list as readonly unknown[]).includes(saved[key]) ? saved[key] : list[0]])) as Graphics
}

export const graphics = readGraphics(globalThis.localStorage?.getItem(KEY) ?? null)

export function setGraphics(option: Option, value: string): boolean {
  if (!(choices[option] as readonly string[]).includes(value)) return false
  ;(graphics as Record<Option, string>)[option] = value
  localStorage.setItem(KEY, JSON.stringify(graphics))
  return true
}

export function resetGraphics(): void {
  Object.assign(graphics, readGraphics(null))
  localStorage.removeItem(KEY)
}

// Preset values with the player's own choices on top. `scale` becomes the final
// pixel ratio: presets up to High never exceed the display, Ultra and explicit
// choices may.
export function resolveProfile(preset: Profile, g: Graphics, pixelRatio: number): Profile {
  const pick = <T>(value: string, table: Record<string, T>, fallback: T): T => table[value] ?? fallback
  return {
    scale: g.resolution === 'Preset' ? Math.min(preset.scale, pixelRatio) * preset.sharp : pixelRatio * parseInt(g.resolution, 10) / 100,
    aa: pick<Profile['aa']>(g.aa, { Off: 'off', SMAA: 'smaa', 'MSAA 4x': 'msaa' }, preset.aa),
    shadow: pick(g.shadows, { Low: 512, Medium: 1024, High: 2048, Ultra: 4096 }, preset.shadow),
    reflection: pick(g.reflections, { Off: 0, Low: 0.22, Medium: 0.35, High: 0.5, Ultra: 0.75 }, preset.reflection),
    ao: pick(g.ao, { Off: false, On: true }, preset.ao),
    aoScale: preset.aoScale,
    sharp: preset.sharp,
    detail: preset.detail,
    effects: pick(g.effects, { Off: false, On: true }, preset.effects),
    bloom: pick(g.bloom, { Off: false, On: true }, preset.bloom),
    marks: pick(g.ice, { Low: 2048, Medium: 2048, High: 4096 }, preset.marks),
    spray: pick(g.ice, { Low: 0.25, Medium: 0.5, High: 1 }, preset.spray),
    fans: pick(g.crowd, { Low: 0.45, Medium: 0.75, High: 1 }, preset.fans),
  }
}
