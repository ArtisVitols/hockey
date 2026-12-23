import type { SkaterBody } from '../physics/skaterBody'
import type { GameSession } from '../game/session'
import type { Match, MatchEvent, Phase } from '../game/match'
import type { Foul, HockeyAction } from '../physics/world'
import { releaseProfile, type ShotKind } from '../physics/shooting'
import type { SaveRegion } from '../physics/coverage'

// Both sides must run the same version. Raise it when a message changes.
export const PROTOCOL = 1

// ---- picture of the match, sent about 60 times a second without repeats
export const PHASES: Phase[] = ['faceoff_setup', 'faceoff', 'play', 'between_attempts', 'goal', 'stoppage', 'period_end', 'game_over']
const MOTIONS = ['glide', 'stride', 'sprint', 'stop', 'pivot', 'shuffle', 'backskate', 'crossover'] as const
const HEAD = 34
const EACH = 7
const BOXED = 4 // most players in the penalty boxes

export interface Frame { time: number, data: Float32Array }
export const frameLength = (bodies: number) => HEAD + bodies * EACH

// the players that the two people steer
export interface Steered { hostControl: SkaterBody, guestControl: SkaterBody }

export function writeFrame(session: GameSession, bodies: readonly SkaterBody[], time: number, extra: Steered): Float32Array {
  const { world, match } = session
  const f = new Float32Array(frameLength(bodies.length))
  const at = (body: SkaterBody | null | undefined) => body ? bodies.indexOf(body) : -1
  const { pos, vel } = world.puck
  const so = match.shootout
  f.set([0, PHASES.indexOf(match.phase), match.period, match.clock, match.score[0], match.score[1], at(world.possession.owner), at(world.passTarget),
    at(extra.hostControl), at(extra.guestControl), pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, 0,
    match.delayedOffside ?? -1, so ? so.team : -1, so ? so.goals[0] : 0, so ? so.goals[1] : 0, at(match.delayed?.body), 0, 0, 0, 0])
  for (let i = 0; i < BOXED; i++) {
    const p = match.penalties[i]
    f[26 + i * 2] = p ? at(p.body) : -1
    f[27 + i * 2] = p ? p.remaining : 0
  }
  bodies.forEach((b, i) => f.set([b.pos.x, b.pos.z, b.vel.x, b.vel.z, b.heading, b.stickOffset,
    MOTIONS.indexOf(b.motion) + (b.braking ? 8 : 0) + (b.stunTimer > 0 ? 16 : 0) + (world.skaters.includes(b) ? 32 : 0)], HEAD + i * EACH))
  // a float cannot hold a long running time exactly enough, so it takes two
  f[0] = Math.floor(time)
  f[22] = time - f[0]
  return f
}

export function readFrame(buffer: unknown, bodies: number): Frame | null {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== frameLength(bodies) * 4) return null
  const data = new Float32Array(buffer)
  if (!data.every(Number.isFinite) || !PHASES[data[1]!]) return null
  return { time: data[0]! + data[22]!, data }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const turn = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t

// Put a picture between two frames into the guest's own copy of the match.
export function showFrame(session: GameSession, bodies: readonly SkaterBody[], a: Frame, b: Frame, t: number): Steered {
  const { world, match } = session
  const f = a.data, g = b.data
  const who = (k: number) => bodies[f[k]!] ?? null
  match.phase = PHASES[f[1]!]!
  match.period = f[2]!
  match.clock = mix(f[3]!, Math.abs(g[3]! - f[3]!) > 1 ? f[3]! : g[3]!, t)
  match.score[0] = f[4]!
  match.score[1] = f[5]!
  match.mirrorState({ offside: f[17]! < 0 ? null : f[17]! as 0 | 1, shootout: f[18]! < 0 ? null : { team: f[18]! as 0 | 1, goals: [f[19]!, f[20]!] },
    delayed: who(21), penalties: Array.from({ length: BOXED }, (_, i) => ({ body: who(26 + i * 2), remaining: f[27 + i * 2]! })).filter(p => p.body) as { body: SkaterBody, remaining: number }[] })
  world.possession.owner = who(6)
  world.passTarget = who(7)
  const { pos, prevPos, vel } = world.puck
  // faceoffs and drills move things at once: never slide across the rink
  const jump = Math.hypot(g[10]! - f[10]!, g[12]! - f[12]!) > 4 ? 0 : t
  pos.set(mix(f[10]!, g[10]!, jump), mix(f[11]!, g[11]!, jump), mix(f[12]!, g[12]!, jump))
  prevPos.copy(pos)
  vel.set(f[13]!, f[14]!, f[15]!)
  world.skaters.length = 0
  bodies.forEach((body, i) => {
    const p = HEAD + i * EACH
    const s = Math.hypot(g[p]! - f[p]!, g[p + 1]! - f[p + 1]!) > 2 ? 0 : t
    body.pos.set(mix(f[p]!, g[p]!, s), 0, mix(f[p + 1]!, g[p + 1]!, s))
    body.prevPos.copy(body.pos)
    body.vel.set(mix(f[p + 2]!, g[p + 2]!, s), 0, mix(f[p + 3]!, g[p + 3]!, s))
    body.heading = turn(f[p + 4]!, g[p + 4]!, s)
    body.stickOffset = mix(f[p + 5]!, g[p + 5]!, s)
    const flags = f[p + 6]!
    body.motion = MOTIONS[flags & 7]!
    body.braking = !!(flags & 8)
    body.stunTimer = flags & 16 ? 0.1 : 0
    if (flags & 32) world.skaters.push(body)
  })
  for (const team of [0, 1] as const) {
    const goalie = session.goalies[team]
    const inNet = world.skaters.includes(goalie)
    session.keepers[team].enabled = inNet
    if (inNet) world.blockers.add(goalie)
    else world.blockers.delete(goalie)
    session.teams[team].splice(0, Infinity, ...world.skaters.filter(s => s !== goalie && world.teamOf.get(s) === team))
  }
  return { hostControl: who(8) ?? bodies[0]!, guestControl: who(9) ?? bodies[0]! }
}

// ---- the guest's controls
export interface Held { moveX: number, moveZ: number, aimX: number, aimZ: number, sprint: boolean, track: boolean, stick: boolean, charge: number }
export const HELD_LENGTH = 7

export const writeHeld = (h: Held, count: number) =>
  new Float32Array([count, h.moveX, h.moveZ, h.aimX, h.aimZ, (h.sprint ? 1 : 0) + (h.track ? 2 : 0) + (h.stick ? 4 : 0), h.charge])

const within = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v))

// Everything that arrives is checked: the other side may run changed code.
export function readHeld(buffer: unknown): (Held & { count: number }) | null {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== HELD_LENGTH * 4) return null
  const f = new Float32Array(buffer)
  if (!f.every(Number.isFinite)) return null
  const size = Math.max(1, Math.hypot(f[1]!, f[2]!)) // nobody skates faster than full stick
  const flags = f[5]! | 0
  return { count: f[0]!, moveX: f[1]! / size, moveZ: f[2]! / size, aimX: within(f[3]!, 60), aimZ: within(f[4]!, 60),
    sprint: !!(flags & 1), track: !!(flags & 2), stick: !!(flags & 4), charge: Math.max(0, Math.min(1, f[6]!)) }
}

const PASSES = ['direct', 'bank', 'saucer'] as const
export type Deed =
  | { do: 'release', x: number, z: number, charge: number, style?: 'snap' | 'backhand' }
  | { do: 'pass', x: number, z: number, to: number, style: (typeof PASSES)[number] }
  | { do: 'deke' | 'draw', side: -1 | 0 | 1 }
  | { do: 'poke' | 'check' | 'switch' | 'pull' }

export function readDeed(value: unknown): Deed | null {
  if (!value || typeof value !== 'object') return null
  const d = value as Record<string, unknown>
  const point = () => typeof d.x === 'number' && typeof d.z === 'number' && Number.isFinite(d.x) && Number.isFinite(d.z)
    ? { x: within(d.x, 60), z: within(d.z, 60) } : null
  switch (d.do) {
    case 'poke': case 'check': case 'switch': case 'pull': return { do: d.do }
    case 'deke': case 'draw': return d.side === -1 || d.side === 0 || d.side === 1 ? { do: d.do, side: d.side } : null
    case 'release': {
      const p = point()
      if (!p || typeof d.charge !== 'number' || !Number.isFinite(d.charge)) return null
      return { do: 'release', ...p, charge: Math.max(0, Math.min(1, d.charge)), ...(d.style === 'snap' || d.style === 'backhand' ? { style: d.style } : {}) }
    }
    case 'pass': {
      const p = point()
      const style = PASSES.find(s => s === d.style)
      return p && style && Number.isInteger(d.to) ? { do: 'pass', ...p, to: d.to as number, style } : null
    }
    default: return null
  }
}

// ---- things that happen once: sounds, animations, whistles, goals
const FOULS: Foul[] = ['TRIPPING', 'INTERFERENCE', 'CHECKING FROM BEHIND']
export const EVENT_NAMES = ['release', 'receive', 'poke', 'check', 'stumble', 'butterfly', 'action', 'mesh', 'post', 'board', 'match'] as const
export type EventName = (typeof EVENT_NAMES)[number]
type Plain = string | number | boolean | null | undefined | Plain[] | { [key: string]: Plain }
export interface Happening { name: EventName, time: number, args: unknown[], state: [phase: number, period: number, home: number, away: number], shot?: ShotKind, save?: SaveRegion }

const ACTIONS: HockeyAction[] = ['Shots', 'Passes', 'Hits', 'Saves', 'Completed', 'Clearances', 'Misses', 'Blocks', 'Deflections', 'Recoveries', 'Interceptions']
const REGIONS: SaveRegion[] = ['stick', 'pad', 'torso', 'glove', 'blocker']
const isShot = (v: unknown): v is ShotKind => typeof v === 'string' && Object.hasOwn(releaseProfile, v)

// players travel as their place in the list
const pack = (v: unknown, bodies: readonly SkaterBody[]): Plain => {
  if (v && typeof v === 'object') {
    const i = bodies.indexOf(v as SkaterBody)
    if (i >= 0) return { player: i }
    return Object.fromEntries(Object.entries(v).map(([key, value]) => [key, pack(value, bodies)]))
  }
  return v as Plain
}
const unpack = (v: unknown, bodies: readonly SkaterBody[], depth = 0): unknown => {
  if (!v || typeof v !== 'object') return typeof v === 'string' ? v.slice(0, 40) : v
  if (depth > 3) return undefined
  if ('player' in v) return bodies[v.player as number]
  return Object.fromEntries(Object.entries(v).slice(0, 12).map(([key, value]) => [key, unpack(value, bodies, depth + 1)]))
}

export function writeEvent(name: EventName, args: unknown[], time: number, session: GameSession, bodies: readonly SkaterBody[]) {
  const { match, world } = session
  return { type: 'event', name, time, args: args.map(a => pack(a, bodies)),
    state: [PHASES.indexOf(match.phase), match.period, match.score[0], match.score[1]], shot: world.lastShot, save: world.lastSave }
}

export function readEvent(m: Record<string, unknown>, bodies: readonly SkaterBody[]): Happening | null {
  const { name, time, args, state, shot, save } = m
  if (!EVENT_NAMES.includes(name as EventName) || typeof time !== 'number' || !Number.isFinite(time) || !Array.isArray(args) || args.length > 6 ||
    !Array.isArray(state) || state.length !== 4 || !state.every(n => Number.isInteger(n) && n >= 0 && n < 200) || !PHASES[state[0]]) return null
  const out = args.map(a => unpack(a, bodies))
  const player = (v: unknown) => bodies.includes(v as SkaterBody)
  const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
  const team = (v: unknown) => v === 0 || v === 1
  const valid = name === 'match' ? validMatchEvent(out[0], player, team) : name === 'post' ? true
    : name === 'mesh' ? out.slice(0, 4).every(number) && out.length === 4 : name === 'board' ? out.slice(0, 3).every(number) && out.length === 3
    : name === 'action' ? ACTIONS.includes(out[0] as HockeyAction) && team(out[1]) && player(out[2]) : player(out[0]) && (name !== 'release' || isShot(out[1]) || out[1] === 'pass')
  if (!valid) return null
  return { name: name as EventName, time, args: out, state: state as Happening['state'],
    ...(isShot(shot) ? { shot } : {}), ...(REGIONS.includes(save as SaveRegion) ? { save: save as SaveRegion } : {}) }
}

const MATCH_EVENTS = ['delayed_penalty', 'penalty', 'penalty_over', 'goal', 'offside', 'icing', 'net', 'cover', 'period_end', 'period_start', 'game_over', 'puck_drop']
function validMatchEvent(value: unknown, player: (v: unknown) => boolean, team: (v: unknown) => boolean): value is MatchEvent {
  const e = value as MatchEvent | undefined
  if (!e || !MATCH_EVENTS.includes(e.type)) return false
  if (e.type === 'goal' && !team(e.scoringTeam) || e.scorer && !player(e.scorer) || e.assist && !player(e.assist)) return false
  if (!/penalty/.test(e.type)) return !e.penalty
  const p = e.penalty
  return !!p && team(p.team) && player(p.body) && FOULS.includes(p.foul) && Number.isFinite(p.remaining)
}

// ---- statistics for the scoreboard and the final screen
export function writeStats(match: Match, bodies: readonly SkaterBody[]) {
  const { totals, periods, people } = match.ledger
  return { type: 'stats', totals, periods, people: [...people].map(([body, p]) => [bodies.indexOf(body), p.team, p.goals, p.assists, p.shots, p.hits, p.saves, p.conceded]) }
}

export function readStats(m: Record<string, unknown>, match: Match, bodies: readonly SkaterBody[]): void {
  const { ledger } = match
  const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && n >= 0 && n < 1e5)
  const totals = (m.totals ?? {}) as Record<string, unknown>
  for (const [key, row] of Object.entries(ledger.totals)) if (pair(totals[key])) row.splice(0, 2, ...totals[key])
  if (Array.isArray(m.periods) && m.periods.length < 9 && m.periods.every(pair)) ledger.periods.splice(0, Infinity, ...m.periods)
  if (!Array.isArray(m.people) || m.people.length > bodies.length) return
  ledger.people.clear()
  for (const row of m.people as unknown[]) {
    if (!Array.isArray(row) || row.length !== 8 || !row.every(n => Number.isInteger(n) && n >= 0) || !bodies[row[0]] || row[1] > 1) continue
    const [who, team, goals, assists, shots, hits, saves, conceded] = row as number[]
    ledger.people.set(bodies[who!]!, { team: team as 0 | 1, goals: goals!, assists: assists!, shots: shots!, hits: hits!, saves: saves!, conceded: conceded! })
  }
}
