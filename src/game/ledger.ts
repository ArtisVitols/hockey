import type { HockeyAction } from '../physics/world'
import type { SkaterBody } from '../physics/skaterBody'

type Team = 0 | 1
export type Outcome = HockeyAction | 'Goals' | 'Faceoffs' | 'Own goals' | 'Penalties' | 'Power play goals'
type Pair = [number, number]
function pair(): Pair { return [0,0] }

export interface PersonStats { team: Team, goals: number, assists: number, shots: number, hits: number, saves: number, conceded: number }
const personal = { Shots: 'shots', Hits: 'hits', Saves: 'saves' } as const

export class MatchLedger {
  readonly totals = {
    Goals: pair(), Shots: pair(), Saves: pair(), Misses: pair(), Blocks: pair(),
    Deflections: pair(), Hits: pair(), Passes: pair(), Completed: pair(),
    Recoveries: pair(), Interceptions: pair(), Clearances: pair(),
    Faceoffs: pair(), 'Own goals': pair(), Penalties: pair(), 'Power play goals': pair(), 'Control (s)': pair(),
  }
  readonly periods: Pair[] = []
  awaitingDraw = false
  readonly people = new Map<SkaterBody, PersonStats>()

  person(body: SkaterBody, team: Team) {
    let row = this.people.get(body)
    if (!row) this.people.set(body, row = { team, goals: 0, assists: 0, shots: 0, hits: 0, saves: 0, conceded: 0 })
    return row
  }

  points(team: Team, keeper: SkaterBody, scorer?: SkaterBody, assist?: SkaterBody) {
    if (scorer) this.person(scorer, team).goals++
    if (assist) this.person(assist, team).assists++
    this.person(keeper, team ? 0 : 1).conceded++
  }

  reset() {
    this.people.clear()
    this.awaitingDraw = false
    this.periods.length = 0
    for (const row of Object.values(this.totals)) row.fill(0)
  }

  record(event: Outcome, team: Team, body?: SkaterBody) {
    this.totals[event][team]++
    if (body && event in personal) this.person(body, team)[personal[event as keyof typeof personal]]++
  }

  goal(team: Team, period: number, lastControl: Team | null) {
    this.record('Goals', team)
    if (lastControl !== null && lastControl !== team) this.record('Own goals', lastControl)
    while (this.periods.length < period) this.periods.push(pair())
    this.periods[period - 1]![team]++
  }

  control(team: Team, dt: number) {
    if (this.awaitingDraw) this.record('Faceoffs', team)
    this.awaitingDraw = false
    this.totals['Control (s)'][team] += dt
  }

  summary(period: number) {
    const t = this.totals
    const rows: Record<string, Pair> = { ...t }
    const percent = (n: number, d: number) => d ? Math.round(100*n/d) : 0
    for (const key of ['On target','Passing %','Save %','Possession %']) rows[key] = pair()
    for (const team of [0,1] as const) {
      const other = team === 0 ? 1 : 0
      const faced = t.Saves[team] + t.Goals[other] - t['Own goals'][team]
      rows['On target']![other] = faced
      rows['Passing %']![team] = percent(t.Completed[team], t.Passes[team])
      rows['Save %']![team] = percent(t.Saves[team], faced)
      rows['Possession %']![team] = percent(t['Control (s)'][team], t['Control (s)'][0]+t['Control (s)'][1])
    }
    for (let i=0;i<period;i++) rows[i<3 ? 'Period '+(i+1) : 'OT '+(i-2)] = this.periods[i] ?? pair()
    return structuredClone(rows)
  }
}
