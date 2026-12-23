import type { PersonStats } from './ledger'

export interface Star<T> { who: T, stats: PersonStats, line: string }

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function describe(s: PersonStats): string {
  if (s.saves + s.conceded > 0 && !s.goals && !s.assists)
    return `${plural(s.saves, 'save')}${s.conceded ? '' : ' · shutout'}`
  return [s.goals && plural(s.goals, 'goal'), s.assists && plural(s.assists, 'assist'), s.hits && plural(s.hits, 'hit'),
    !s.goals && !s.assists && plural(s.shots, 'shot')].filter(Boolean).join(' · ')
}

export function value(s: PersonStats, won: boolean): number {
  const keeper = s.saves + s.conceded > 0
  return s.goals * 3 + s.assists * 1.8 + s.shots * 0.12 + s.hits * 0.15 + (won ? 0.9 : 0)
    + (keeper ? s.saves * 0.38 - s.conceded * 0.9 + (s.conceded ? 0 : 2) : 0)
}

// The three best players of a match, best first.
export function threeStars<T>(people: ReadonlyMap<T, PersonStats>, winner: 0 | 1): Star<T>[] {
  return [...people].map(([who, stats], order) => ({ who, stats, order, points: value(stats, stats.team === winner) }))
    .filter(s => s.stats.goals + s.stats.assists + s.stats.shots + s.stats.hits + s.stats.saves > 0)
    .sort((a, b) => b.points - a.points || a.order - b.order).slice(0, 3)
    .map(({ who, stats }) => ({ who, stats, line: describe(stats) }))
}

export interface GoalFacts { oneTimer: boolean, distance: number, passes: number, winner: boolean, late: boolean }

// How much a goal is worth seeing again.
export const goalAppeal = (g: GoalFacts) =>
  (g.oneTimer ? 2.5 : 0) + Math.min(g.distance, 20) * 0.12 + g.passes * 0.5 + (g.winner ? 2 : 0) + (g.late ? 1.5 : 0)
