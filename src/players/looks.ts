// Who a player is to look at. The models hold several faces and helmets; every
// person on a roster always gets the same ones.
export interface Look {
  head: number
  helmet: number
  skin: number
  hair: number
  eyes: number
  // share of the full stubble shade, 0 for a fresh shave
  stubble: number
}

const LIGHT = [0xe2b08c, 0xd9a37e, 0xf0c4a4, 0xe8bb98]
const DARK = [0x8d5f43, 0x6f4630, 0xa3714f]
const MIDDLE = [0xc98f6a, 0xb98160, 0xd9a37e]
const HAIR = [0x2a1c12, 0x5b3d22, 0x14100d, 0x8a6236, 0xa9814a, 0x7a3b1c]
const BLACK = [0x14100d, 0x1c1411]
const EYES = ['#3d5a75', '#4a3423', '#55663f', '#5b4630']

// skin and hair that belong to each head of HEADS in blender/build_players.py
const HEADS: { skins: number[], hairs: number[] }[] = [
  { skins: LIGHT, hairs: HAIR }, { skins: LIGHT, hairs: HAIR }, { skins: DARK, hairs: BLACK }, { skins: [0xe8bb98, 0xd9a37e, 0xc98f6a], hairs: BLACK },
  { skins: LIGHT, hairs: HAIR }, { skins: LIGHT, hairs: HAIR }, { skins: MIDDLE, hairs: BLACK }, { skins: [...LIGHT, ...MIDDLE], hairs: HAIR },
]
export const HEAD_COUNT = HEADS.length
export const HELMETS = 2

function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h ^ h >>> 13) >>> 0
}

export function lookOf(name: string, person: string): Look {
  const h = hash(`${name}/${person}`)
  const pick = <T>(list: readonly T[], shift: number) => list[(h >>> shift) % list.length]!
  const head = h % HEAD_COUNT
  return { head, helmet: (h >>> 5) % HELMETS, skin: pick(HEADS[head]!.skins, 7), hair: pick(HEADS[head]!.hairs, 11), eyes: (h >>> 15) % EYES.length, stubble: (h >>> 18) % 4 / 3 }
}
// a head with its first colours, for review
export const headLook = (head: number) => ({ head, helmet: head % HELMETS, skin: HEADS[head]!.skins[0]!, hair: HEADS[head]!.hairs[0]! })
export const eyeColor = (look: Look) => EYES[look.eyes]!

// Height factor and build by jersey number: defenders are the big ones.
const BUILDS: Record<number, [size: number, broad: boolean]> = { 19: [1, false], 12: [0.965, false], 88: [1.02, true], 4: [1.045, true], 27: [1.03, true], 9: [0.98, false] }
export const buildOf = (number: number): [size: number, broad: boolean] => BUILDS[number] ?? [1, false]

