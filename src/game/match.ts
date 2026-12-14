import { Shootout } from './shootout'
import { MatchLedger } from './ledger'
import type { World } from '../physics/world'
import type { SkaterBody } from '../physics/skaterBody'
import { TEAMS } from './teams'
import { Rules, type Stoppage } from './rules'
import { CENTER_DOT, placeTeam, endZoneDot, zSideOf, type Dot } from './faceoff'
import { PUCK } from '../config'

export type Phase =
  | 'faceoff_setup'
  | 'faceoff'
  | 'play'
  | 'between_attempts'
  | 'goal'
  | 'stoppage'
  | 'period_end'
  | 'game_over'

export interface MatchEvent {
  type: 'goal' | 'offside' | 'icing' | 'net' | 'cover' | 'period_end' | 'period_start' | 'game_over' | 'puck_drop'
  scoringTeam?: 0 | 1
}

export interface MatchOptions {
  periodSeconds: number
}

// Top-level game flow: faceoff → play → stoppage/goal → faceoff, three
// periods with side swaps, sudden-death OT if tied.
export class Match {
  shootout: Shootout | null = null
  onLineChange?: (stage: 'regular' | 'swap' | 'overtime' | 'attempt') => void
  arcade = false
  phase: Phase = 'faceoff_setup'
  period = 1
  clock: number
  readonly score: [number, number] = [0, 0]
  onEvent: ((e: MatchEvent) => void) | null = null

  private rules: Rules
  get delayedOffside() { return this.arcade ? null : this.rules.delayed }
  private timer = 1.2
  private dot: Dot = CENTER_DOT
  private drawTime = [Infinity, Infinity]

  readonly drawAttempts = [0,0]
  private drawSide = [0,0]
  drawElapsed = 0

  attemptDraw(team: 0 | 1, side = 0) {
    if (this.phase === 'faceoff' && this.drawTime[team] === Infinity) {
      this.drawTime[team] = this.timer
      this.drawSide[team] = Math.sign(side)
      this.drawAttempts[team] = 1
    }
  }

  readonly ledger = new MatchLedger()

  constructor(
    private world: World,
    private teamSkaters: [SkaterBody[], SkaterBody[]],
    private goalies: [SkaterBody, SkaterBody],
    readonly options: MatchOptions = { periodSeconds: 180 },
  ) {
    this.clock = options.periodSeconds
    this.rules = new Rules(world, teamSkaters, (t) => this.attackDirOf(t))
    world.onStatistic = (kind, team) => {
      if (this.phase === 'play' && !this.shootout) this.ledger.record(kind, team)
    }
    world.onGoal = (e) => {
      if (this.phase !== 'play') return
      const scoring = this.defendsOf(0) === e.side ? 1 : 0
      if (this.shootout) {
        this.endAttempt(scoring === this.shootout.team)
        return
      }
      if (this.delayedOffside === scoring) {
        this.enterStoppage(this.rules.whistle(scoring))
        return
      }
      this.score[scoring]++
      this.ledger.goal(scoring, this.period, world.lastControlTeam)
      this.phase = 'goal'
      this.timer = 2.4
      this.onEvent?.({ type: 'goal', scoringTeam: scoring as 0 | 1 })
    }
    this.enterFaceoffSetup(CENTER_DOT)
  }

  restart(periodSeconds?: number): void {
    this.shootout = null
    this.onLineChange?.('regular')
    if (periodSeconds) this.options.periodSeconds = periodSeconds
    this.score[0] = 0
    this.score[1] = 0
    this.period = 1
    this.clock = this.options.periodSeconds
    this.ledger.reset()
    Object.assign(this.world.passStats, {attempts:0, completed:0, intercepted:0, missed:0})
    this.enterFaceoffSetup(CENTER_DOT)
  }

  // which goal (+1/-1 x side) team t defends this period (sides swap each period)
  defendsOf(t: 0 | 1): -1 | 1 {
    const base = TEAMS[t].defends
    return this.period % 2 === 0 ? ((base * -1) as -1 | 1) : base
  }

  attackDirOf(t: 0 | 1): 1 | -1 {
    return (this.defendsOf(t) * -1) as 1 | -1
  }

  statistics() {
    const rows = this.ledger.summary(this.period)
    if (this.shootout) {
      rows.Shootout = [...this.shootout.goals]
      if (this.phase === 'game_over') {
        rows['SO decision'] = [this.score[0]-rows.Goals![0],this.score[1]-rows.Goals![1]]
        rows.Goals = [...this.score]
      }
    }
    return rows
  }

  isOvertime(): boolean {
    return this.period > 3
  }

  step(dt: number): void {
    switch (this.phase) {
      case 'faceoff_setup': {
        this.pinPuck()
        this.timer -= dt
        if (this.timer <= 0) {
          this.phase = 'faceoff'
          this.timer = 0.5 + this.world.random.next() * 0.6
        }
        break
      }
      case 'faceoff': {
        this.drawElapsed += dt
        this.pinPuck()
        this.timer -= dt
        if (this.timer <= 0) {
          // A well-timed draw gives a reach advantage, never guaranteed possession.
          const [a,b] = this.drawTime
          if (a !== b && Math.min(a!,b!) < 0.22) {
            const winner = a! < b! ? 0 : 1
            const side = this.drawSide[winner]!
            if (side) {
              this.world.possession.release(0.26)
              this.world.puck.vel.set(-this.attackDirOf(winner)*2,0,side*6)
              this.world.lastTouchTeam = winner
              this.world.lastTouchX = this.dot.x
            } else this.world.possession.drawAdvantage = this.teamSkaters[winner][0]!
          }
          this.phase = 'play'
          this.ledger.awaitingDraw = true
          this.rules.reset()
          this.onEvent?.({ type: 'puck_drop' })
        }
        break
      }
      case 'between_attempts':
        this.timer -= dt
        if (this.timer <= 0) {
          this.clock = 8
          this.onLineChange?.('attempt')
          this.phase = 'play'
          this.onEvent?.({type:'puck_drop'})
        }
        break
      case 'play': {
        this.clock -= dt
        if (this.shootout) {
          const owner = this.world.possession.owner
          if (this.clock <= 0 || (owner && this.world.blockers.has(owner)) ||
              (!owner && this.world.puck.vel.lengthSq() < 1)) this.endAttempt(false)
          break
        }
        if (this.clock <= 0) {
          this.clock = 0
          this.world.finishAttempt()
          this.phase = 'period_end'
          this.timer = 3.5
          this.onEvent?.({ type: 'period_end' })
          break
        }
        const stop = this.rules.check(dt, !this.arcade)
        if (stop && (!this.arcade || stop.reason === 'net')) this.enterStoppage(stop)
        break
      }
      case 'goal': {
        this.timer -= dt
        if (this.timer <= 0) {
          // OT sudden death ends the game on any goal
          if (this.isOvertime()) {
            this.phase = 'game_over'
            this.onEvent?.({ type: 'game_over' })
          } else {
            this.enterFaceoffSetup(CENTER_DOT)
          }
        }
        break
      }
      case 'stoppage': {
        this.timer -= dt
        if (this.timer <= 0) this.enterFaceoffSetup(this.dot)
        break
      }
      case 'period_end': {
        this.timer -= dt
        if (this.timer <= 0) {
          if (this.period >= 3 && this.score[0] !== this.score[1]) {
            this.phase = 'game_over'
            this.onEvent?.({ type: 'game_over' })
          } else {
            if (this.isOvertime()) {
              this.beginShootout()
              break
            }
            this.period++
            this.onLineChange?.(this.isOvertime() ? 'overtime' : 'swap')
            this.clock = this.isOvertime() ? this.options.periodSeconds / 2 : this.options.periodSeconds
            this.onEvent?.({ type: 'period_start' })
            this.enterFaceoffSetup(CENTER_DOT)
          }
        }
        break
      }
      case 'game_over':
        break
    }
  }

  beginShootout() {
    this.shootout = new Shootout()
    this.phase = 'between_attempts'
    this.timer = 1
    this.clock = 8
    this.world.finishAttempt()
    this.rules.reset()
  }

  private endAttempt(goal: boolean) {
    const contest = this.shootout!
    const team = contest.team
    const winner = contest.record(goal)
    this.world.finishAttempt()
    if (goal) this.onEvent?.({type:'goal', scoringTeam:team})
    if (winner !== null) {
      this.score[winner]++
      this.phase = 'game_over'
      this.onEvent?.({type:'game_over'})
    } else {
      this.phase = 'between_attempts'
      this.timer = 1.8
    }
  }

  private enterFaceoffSetup(dot: Dot): void {
    this.phase = 'faceoff_setup'
    this.rules.reset()
    this.drawTime.fill(Infinity)
    this.drawAttempts.fill(0)
    this.drawElapsed = 0
    this.world.possession.drawAdvantage = null
    this.dot = dot
    this.timer = 1.2
    for (const t of [0, 1] as const) {
      placeTeam(this.teamSkaters[t], this.goalies[t], dot, this.attackDirOf(t))
    }
    this.world.placePuck(dot.x, dot.z)
  }

  cover(team: 0 | 1) {
    if (this.phase !== 'play' || this.world.possession.owner !== this.goalies[team]) return
    this.world.possession.release(2)
    this.world.puck.vel.set(0,0,0)
    this.enterStoppage({ reason: 'cover', againstTeam: team,
      dot: endZoneDot(this.defendsOf(team), zSideOf(this.world.puck.pos.z)) })
  }

  private enterStoppage(stop: Stoppage): void {
    this.world.finishAttempt()
    this.phase = 'stoppage'
    this.dot = stop.dot
    this.timer = 1.8
    this.onEvent?.({ type: stop.reason })
  }

  private pinPuck(): void {
    // Nobody may win possession while the official is still holding the puck.
    this.world.possession.release(0)
    this.world.lastTouchTeam = null
    const p = this.world.puck
    p.pos.set(this.dot.x, PUCK.height / 2, this.dot.z)
    p.prevPos.copy(p.pos)
    p.vel.set(0, 0, 0)
  }
}
