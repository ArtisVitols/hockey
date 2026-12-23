import { GOAL, RINK } from '../config'
import { placeDrill, type Drill } from './practice'
import { World } from '../physics/world'
import { Match } from './match'
import { emptyIntent } from '../input/intent'
import { TeamBrain } from '../ai/teamBrain'
import { GoalieBrain } from '../ai/goalieBrain'
import type { Difficulty } from '../ai/skaterBrain'
import type { SkaterBody } from '../physics/skaterBody'
import { lineRoles, SKATER_ROLES } from './teams'
import { NEUTRAL, styled, type Style } from './clubs'
import { steerToward, stop } from '../ai/steering'

export class GameSession {
  drill: Drill | null = null
  layout = 0
  private readonly drawPlans = [{at:0,side:0},{at:0,side:0}]
  private readonly roster: SkaterBody[]
  // skaters each team would use without penalties
  private readonly lines: [SkaterBody[], SkaterBody[]]
  elapsed = 0
  private styles: [Style, Style] = [NEUTRAL, NEUTRAL]
  private difficulty!: Difficulty
  paused = false
  readonly world: World
  readonly match: Match
  readonly teams: [SkaterBody[], SkaterBody[]]
  readonly extras: [SkaterBody, SkaterBody]
  readonly goalies: [SkaterBody, SkaterBody]
  readonly brains: [TeamBrain, TeamBrain]
  readonly keepers: [GoalieBrain, GoalieBrain]
  onButterfly?: (body: SkaterBody) => void
  afterPhysics?: (dt: number, playing: boolean) => void

  constructor(readonly seed: number, difficulty: Difficulty, periodSeconds = 180) {
    const world = this.world = new World(seed)
    const add = (team: 0 | 1) => {
      const body = world.addSkater(0, 0)
      world.intents.set(body, emptyIntent())
      world.teamOf.set(body, team)
      return body
    }
    const home = SKATER_ROLES.map(() => add(0))
    const goalie = add(0)
    this.teams = [home, SKATER_ROLES.map(() => add(1))]
    this.goalies = [goalie, add(1)]
    this.roster = [...world.skaters]
    this.extras = [add(0),add(1)]
    world.skaters.length = this.roster.length
    for (const extra of this.extras) world.intents.delete(extra)
    for (const g of this.goalies) world.blockers.add(g)
    const match = this.match = new Match(world, this.teams, this.goalies, { periodSeconds })
    const coach = (t: 0 | 1) => new TeamBrain(t, this.teams[t], world,
      () => match.attackDirOf(t), difficulty, seed * 37 + t, match.roles[t])
    const keeper = (t: 0 | 1) => new GoalieBrain(this.goalies[t], world, () => match.defendsOf(t))
    this.brains = [coach(0), coach(1)]
    this.keepers = [keeper(0), keeper(1)]
    const full = this.teams.map(team => [...team])
    this.lines = [[...full[0]!], [...full[1]!]]
    world.onFoul = (foul, body) => { if (!this.drill) match.foul(foul, body) }
    this.setDifficulty(difficulty)
    match.onLineChange = stage => {
      if (stage === 'swap') {
        for (const t of [0,1] as const) this.pull(t,false)
        return
      }
      if (stage === 'attempt') return this.placeAttempt()
      if (stage === 'penalty') return this.refreshLines()
      for (const extra of this.extras) world.intents.delete(extra)
      for (const t of [0,1] as const) {
        this.lines[t] = full[t]!.slice(0,stage === 'regular' ? 5 : 3)
        this.keepers[t].reset()
        this.brains[t].reset()
        world.blockers.add(this.goalies[t])
      }
      this.refreshLines()
    }
    for (const t of [0,1] as const) this.keepers[t].onCover = () => match.cover(t)
  }

  setDifficulty(diff: Difficulty) {
    this.difficulty = diff
    for (const t of [0,1] as const) {
      const own = styled(diff, this.styles[t])
      this.brains[t].diff = own
      this.keepers[t].skill = own.keeper
    }
  }

  // Playing styles of the two clubs. Skating speed also counts for people.
  setStyles(home: Style, away: Style) {
    this.styles = [home, away]
    for (const [body, team] of this.world.teamOf) body.pace = this.styles[team].pace
    this.setDifficulty(this.difficulty)
  }

  boxed(body: SkaterBody) {
    return this.match.penalties.some(p => p.body === body)
  }

  // Rebuild lines, jobs and the list of bodies on the ice from the penalties
  // and pulled goalies. Players leaving the box step onto the ice at its gate.
  private refreshLines() {
    const { world, match } = this
    for (const t of [0,1] as const) {
      const pulled = !world.blockers.has(this.goalies[t])
      const line = this.lines[t].filter(b => !this.boxed(b))
      match.roles[t].splice(0,match.roles[t].length,
        ...lineRoles(line.length,this.lines[t].length === 3,pulled))
      if (pulled) line.push(this.extras[t])
      this.teams[t].splice(0,this.teams[t].length,...line)
      this.brains[t].manDown = match.advantage() === 1-t
      const side = t ? 1 : -1
      let seat = 0
      for (const body of this.lines[t]) {
        const inside = this.boxed(body)
        if (inside) {
          if (world.possession.owner === body) world.possession.release()
          if (world.passTarget === body) world.passTarget = null
          body.pos.set(side*(3.1+seat++*0.95),0,RINK.halfWidth+0.75)
        } else if (world.skaters.includes(body)) continue
        else body.pos.set(side*3.6,0,RINK.halfWidth-0.8)
        body.prevPos.copy(body.pos)
        body.vel.set(0,0,0)
        body.heading = -Math.PI/2
        body.motion = 'glide'
        body.braking = false
        body.stunTimer = body.stickOffset = 0
      }
    }
    world.skaters.splice(0,world.skaters.length,...this.roster.flatMap(b => {
      const t = world.teamOf.get(b)!
      if (b === this.goalies[t]) return [world.blockers.has(b) ? b : this.extras[t]]
      return this.teams[t].includes(b) ? [b] : []
    }))
  }

  // The scorer heads for the boards and his line joins him.
  private celebrate(home: SkaterBody | null, away: SkaterBody | null) {
    const { world, match } = this
    const scorer = match.scorer
    if (!scorer) return
    const team = world.teamOf.get(scorer)!
    const dir = match.attackDirOf(team)
    for (const body of this.teams[team]) {
      if (body === home || body === away) continue
      const intent = world.intents.get(body)
      if (!intent) continue
      if (body === scorer) steerToward(intent,body,dir*(GOAL.lineX-7),(body.pos.z < 0 ? -1 : 1)*(RINK.halfWidth-2.2))
      else if (body.pos.distanceToSquared(scorer.pos) > 1.7**2) steerToward(intent,body,scorer.pos.x,scorer.pos.z,true)
      else stop(intent)
    }
  }

  pull(team: 0 | 1, out: boolean) {
    if (this.drill || this.match.shootout || this.match.isOvertime()) return
    const { world } = this
    const goalie = this.goalies[team]
    const extra = this.extras[team]
    if (this.teams[team].includes(extra) === out) return
    const departing = out ? goalie : extra
    const entering = out ? extra : goalie
    if (!world.skaters.includes(departing)) return
    if (world.possession.owner === departing) world.possession.release()
    if (world.passTarget === departing) {
      world.passTarget = null
      world.passStats.missed++
    }
    world.pads.delete(goalie)
    world.drop.delete(goalie)
    this.keepers[team].reset()
    this.keepers[team].enabled = !out
    const end = this.match.defendsOf(team)
    if (out) {
      world.blockers.delete(goalie)
      goalie.pos.set(0,0,14)
      extra.pos.set(0,0,team ? -14 : 14)
    } else {
      world.blockers.add(goalie)
      world.intents.delete(extra)
      goalie.pos.set(end*(GOAL.lineX-0.9),0,0)
    }
    this.refreshLines()
    entering.prevPos.copy(entering.pos)
    entering.vel.set(0,0,0)
    entering.heading = end > 0 ? Math.PI : 0
    entering.stunTimer = entering.stickOffset = 0
    entering.checkCooldown = entering.pokeCooldown = entering.dekeCooldown = 0
    world.intents.set(entering,emptyIntent())
  }

  private placeAttempt() {
    const { world, match } = this
    const team = match.shootout!.team
    const dir = match.attackDirOf(team)
    const shooter = this.teams[team][0]!
    const keeper = this.goalies[1-team]!
    world.skaters.splice(0,world.skaters.length,shooter,keeper)
    world.blockers.clear()
    world.blockers.add(keeper)
    world.pads.clear()
    world.drop.clear()
    this.keepers[1-team]!.reset()
    for (const body of world.skaters) {
      body.pos.set(dir * (body === shooter ? 12 : GOAL.lineX - 0.9),0,0)
      body.prevPos.copy(body.pos)
      body.heading = (body === shooter ? dir : -dir) > 0 ? 0 : Math.PI
      body.stickOffset = body.stunTimer = body.dekeCooldown = 0
      body.vel.set(0,0,0)
      Object.assign(world.intents.get(body)!, emptyIntent(), {facing:undefined,stickAim:undefined})
    }
    world.placePuck(13.05*dir,0)
    world.possession.owner = shooter
  }

  private stepAttempt(dt: number, human: boolean) {
    const { world, match } = this
    const team = match.shootout!.team
    const dir = match.attackDirOf(team)
    const shooter = this.teams[team][0]!
    const keeper = this.keepers[1-team]!
    if (!human && world.possession.owner === shooter) {
      const intent = world.intents.get(shooter)!
      intent.moveX = dir
      const lane = match.shootout!.attempts % 4 < 2 ? 1 : -1
      intent.moveZ = lane*0.24
      if (!world.preparingShot(shooter) && shooter.pos.x*dir >= 19 + (match.shootout!.attempts % 5)) {
        const corner = world.random.next() < 0.65 ? -lane : lane
        world.prepare(shooter,'wrist',GOAL.lineX*dir,corner*0.74)
      }
    }
    keeper.update(dt,true)
    if (keeper.saveTriggered) this.onButterfly?.(this.goalies[1-team]!)
    world.step(dt)
    this.afterPhysics?.(dt,true)
  }

  restart(periodSeconds?: number) {
    this.elapsed = 0
    this.paused = false
    const { world } = this
    world.skaters.splice(0,world.skaters.length,...this.roster)
    world.random.state = this.seed
    world.pads.clear()
    for (const t of [0,1] as const) {
      this.keepers[t].reset()
      this.brains[t].reset()
      world.blockers.add(this.goalies[t])
    }
    for (const body of world.skaters) {
      body.stunTimer = body.checkCooldown = body.pokeCooldown = body.dekeCooldown = 0
      body.braking = false
      body.motion = 'glide'
      body.stickOffset = 0
      Object.assign(world.intents.get(body)!, emptyIntent(), {facing:undefined,stickAim:undefined})
    }
    this.match.restart(periodSeconds)
    if (this.drill) placeDrill(this,this.drill,this.layout)
  }

  step(dt: number, home: SkaterBody | null = null, away: SkaterBody | null = null) {
    const { world, match } = this
    if (this.paused || match.phase === 'game_over') return
    this.elapsed += dt
    if (this.drill) {
      if (match.phase === 'play') {
        if (world.blockers.has(this.goalies[1])) {
          this.keepers[1].update(dt,true)
          if (this.keepers[1].saveTriggered) this.onButterfly?.(this.goalies[1])
        }
        world.step(dt)
        this.afterPhysics?.(dt, true)
      }
      return
    }
    const playing = match.phase === 'play'
    const liveDt = playing ? Math.min(dt,Math.max(0,match.clock)) : dt
    if (match.shootout) {
      if (playing && liveDt>0) this.stepAttempt(liveDt, !!(match.shootout.team === 0 ? home : away))
      if (!playing || match.phase === 'play') match.step(dt)
      return
    }
    for (const t of [0, 1] as const) {
      if (match.phase === 'faceoff' && !(t ? away : home)) {
        // Commit from elapsed time alone. The referee's drop timer stays private.
        const plan = this.drawPlans[t]!
        if (match.drawElapsed === 0) {
          plan.at = 0.39 + world.random.next()*0.22
          plan.side = Math.round(world.random.next()*2)-1
        }
        if (match.drawElapsed >= plan.at) match.attemptDraw(t,plan.side)
      }
      this.brains[t].lateMargin = match.period === 3 && match.clock <= 60
        ? match.score[t] - match.score[1-t]! : 0
      this.brains[t].tagUp = match.delayedOffside === t
      this.brains[t].enforceEntry = !match.arcade
    }
    this.brains[1].update(dt, playing, away)
    this.brains[0].update(dt, playing, home)
    if (match.phase === 'goal') this.celebrate(home,away)
    const setup = match.phase === 'faceoff' || match.phase === 'faceoff_setup'
    for (const t of [0, 1] as const) {
      const brain = this.keepers[t]
      if (!brain.enabled) continue
      const g = this.goalies[t]
      brain.update(dt, playing)
      if (brain.saveTriggered) this.onButterfly?.(g)

    }
    if (!setup) {
      // The final tick can straddle the horn. Integrate only the live
      // fraction so neither a late goal nor a late pickup can count.
      if (liveDt>0) world.step(liveDt)
      const owner = world.possession.owner
      if (playing && owner && liveDt>0) match.ledger.control(world.teamOf.get(owner)!,liveDt)
      this.afterPhysics?.(liveDt,playing && match.phase==='play' && match.clock>dt)
    }
    match.step(dt)
  }
}
