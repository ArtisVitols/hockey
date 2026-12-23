import type { Difficulty } from '../ai/skaterBrain'

// How a club plays. 1 is the league average; every club pays for its strength
// somewhere else, so no choice is simply the best one.
export interface Style {
  label: string
  pace: number     // skating speed
  shooting: number // accuracy of the computer's shots
  passing: number  // how quickly the computer moves the puck
  hitting: number  // how often the computer throws body checks
  keeper: number   // goalie reflexes
}

export interface Person { number: number, name: string }

export interface Club {
  name: string
  jersey: number
  pants: number
  accent: number
  style: Style
  // C, LW, RW, D1, D2, goalie, extra attacker: the order of the bodies on a team
  roster: Person[]
}

const NUMBERS = [19, 12, 88, 4, 27, 31, 9]
const roster = (names: string) => names.split(' ').map((name, i): Person => ({ number: NUMBERS[i]!, name }))
const style = (label: string, pace: number, shooting: number, passing: number, hitting: number, keeper: number): Style =>
  ({ label, pace, shooting, passing, hitting, keeper })

export const NEUTRAL = style('Balanced', 1, 1, 1, 1, 1)

export const clubs: Club[] = [
  { name: 'GLACIER', jersey: 0x0a3a7c, pants: 0x11214d, accent: 0xc8d2e0, style: style('Balanced', 1, 1, 1, 1, 1),
    roster: roster('Lindqvist Okafor Marchetti Brandt Kowalski Hale Sorensen') },
  { name: 'NORTHBANK', jersey: 0xb01020, pants: 0x1c1014, accent: 0xe0c8c8, style: style('Heavy hitters', 0.98, 1, 0.95, 1.7, 1.02),
    roster: roster('Dragunov Pelletier Novak Steele Harkness Virtanen Rourke') },
  { name: 'AURORA', jersey: 0x008661, pants: 0x092922, accent: 0x89ffce, style: style('Quick passing', 1.01, 0.97, 1.25, 0.7, 0.99),
    roster: roster('Ozolins Tanaka Berglund Castellan Whitlock Ferreira Nyberg') },
  { name: 'FORGE', jersey: 0xffaa18, pants: 0x201735, accent: 0x532584, style: style('Strong defence', 0.995, 1, 1, 1.25, 1.07),
    roster: roster('Mercer Bouchard Zelenko Ironside Grabowski Laine Dacey') },
  { name: 'HARBOR', jersey: 0x1b1f27, pants: 0x0c0e12, accent: 0x2fd3e6, style: style('Sharp shooters', 0.99, 1.3, 1, 0.8, 0.98),
    roster: roster('Salazar Eklund Mbeki Thorne Jansson Petrov Quinlan') },
  { name: 'SUMMIT', jersey: 0xf1f4f7, pants: 0x1d3f8f, accent: 0xd2232f, style: style('Fast skaters', 1.03, 0.96, 1.05, 0.7, 0.98),
    roster: roster('Hayashi Lemaire Falk Reinholt Obrien Szabo Vance') },
  { name: 'WILDWOOD', jersey: 0x5a2d82, pants: 0x241038, accent: 0xf4c542, style: style('Goalie wall', 0.99, 0.97, 0.95, 1, 1.12),
    roster: roster('Kalnins Moreau Ibrahim Stenberg Calloway Drexler Paquette') },
  { name: 'EMBER', jersey: 0xe8541e, pants: 0x2a1208, accent: 0xffe1b8, style: style('All-out attack', 1.02, 1.12, 1.05, 1.1, 0.93),
    roster: roster('Castillo Nieminen Adeyemi Volkov Sinclair Bergman Tremblay') },
]

export const POSITIONS = ['C', 'LW', 'RW', 'D', 'D', 'G', 'F'] as const

// Overall quality for games that are not played, 1 = average.
export function rating(style: Style) {
  return {
    attack: 1 + (style.pace - 1) * 4 + (style.shooting - 1) * 0.6 + (style.passing - 1) * 0.4 + (style.hitting - 1) * 0.08,
    defence: 1 + (style.pace - 1) * 3 + (style.keeper - 1) * 1.6 + (style.hitting - 1) * 0.12,
  }
}

// The chosen difficulty with a club's character on top.
export function styled(base: Difficulty, s: Style): Difficulty {
  return {
    ...base,
    aimError: base.aimError / s.shooting,
    reaction: base.reaction / s.passing,
    hitting: (base.hitting ?? 1) * s.hitting,
    keeper: { ...base.keeper, latency: base.keeper.latency / s.keeper, tracking: base.keeper.tracking * s.keeper },
  }
}
