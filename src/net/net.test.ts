import { expect, test } from 'vitest'
import { DIFFICULTIES } from '../ai/skaterBrain'
import { GameSession } from '../game/session'
import { decodeCode, encodeCode } from './link'
import { Timeline } from './mirror'
import { frameLength, PHASES, readDeed, readEvent, readFrame, readHeld, readStats, showFrame, writeEvent, writeFrame, writeHeld, writeStats, type Frame } from './protocol'

const STEP = 1 / 120
const pair = (seed = 5) => {
  const host = new GameSession(seed, DIFFICULTIES.medium!, 60)
  const guest = new GameSession(99, DIFFICULTIES.easy!, 60)
  const list = (g: GameSession) => [...g.world.skaters, ...g.extras]
  return { host, guest, h: list(host), g: list(guest) }
}
// equal apart from what a 32-bit number rounds away
const same = (a: unknown, b: unknown, path = '') => {
  if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 1.01) throw Error(`${path}: ${a} is not ${b}`) }
  else if (a && b && typeof a === 'object' && typeof b === 'object') {
    expect(Object.keys(a), path).toEqual(Object.keys(b))
    for (const key of Object.keys(a)) same(a[key as never], b[key as never], `${path}.${key}`)
  } else expect(a, path).toBe(b)
}
const exact = (p: ReturnType<typeof picture>) => ({ ...p, bodies: 0, puck: 0, clock: 0 })
const matches = (guest: ReturnType<typeof picture>, host: ReturnType<typeof picture>) => {
  expect(exact(guest)).toEqual(exact(host))
  same(guest, host)
}
const travel = (f: Float32Array) => f.buffer.slice(0) as ArrayBuffer
const picture = (g: GameSession, bodies: ReturnType<typeof pair>['h']) => {
  const { match: m, world: w } = g
  const at = (b: unknown) => bodies.indexOf(b as never)
  return { phase: m.phase, period: m.period, clock: Math.round(m.clock * 1000), score: [...m.score], owner: at(w.possession.owner), target: at(w.passTarget),
    ice: w.skaters.map(at).sort((a, b) => a - b), teams: m.shootout ? null : g.teams.map(t => t.map(at).sort((a, b) => a - b)), nets: g.goalies.map(k => w.blockers.has(k)),
    up: m.advantage(), delayed: at(m.delayed?.body), boxed: m.penalties.map(p => [p.team, at(p.body), Math.floor(p.remaining * 10 + 0.3)]), offside: m.delayedOffside,
    so: m.shootout && [m.shootout.team, ...m.shootout.goals], puck: w.puck.pos.toArray().map(v => Math.round(v * 1000)),
    bodies: w.skaters.map(at).sort((a, b) => a - b).map(i => [bodies[i]!.pos.x, bodies[i]!.pos.z, bodies[i]!.heading].map(v => Math.round(v * 1000)).concat(bodies[i]!.motion.length, +bodies[i]!.braking)) }
}

test('the guest sees exactly the same match through all phases', () => {
  const { host, guest, h, g } = pair()
  const extra = { hostControl: h[2]!, guestControl: h[8]! }
  const seen = new Set<string>()
  let fouls = 0
  let checked = 0
  host.match.onEvent = e => { if (e.type === 'penalty') fouls++ }
  for (let i = 0; i < 120 * 1500 && host.match.phase !== 'game_over'; i++) {
    host.step(STEP)
    if (i === 1500) host.pull(1, true)
    if (i === 3000) host.pull(1, false)
    if (i % 2400 === 1200) host.match.foul('TRIPPING', host.teams[i % 4800 > 2400 ? 0 : 1].at(-1)!)
    if (i % 37) continue
    const frame = readFrame(travel(writeFrame(host, h, 12345.6789 + i * STEP, extra)), h.length)!
    expect(frame.time).toBeCloseTo(12345.6789 + i * STEP, 4)
    const shown = showFrame(guest, g, frame, frame, 0)
    matches(picture(guest, g), picture(host, h))
    expect([g.indexOf(shown.hostControl), g.indexOf(shown.guestControl)]).toEqual([2, 8])
    seen.add(host.match.phase)
    checked++
  }
  expect(host.match.phase).toBe('game_over')
  expect(checked).toBeGreaterThan(500)
  expect(fouls).toBeGreaterThan(0)
  expect([...seen]).toEqual(expect.arrayContaining(['faceoff_setup', 'faceoff', 'play', 'goal', 'stoppage', 'period_end']))
  const stats = JSON.parse(JSON.stringify(writeStats(host.match, h)))
  readStats(stats, guest.match, g)
  showFrame(guest, g, readFrame(travel(writeFrame(host, h, 1, extra)), h.length)!, readFrame(travel(writeFrame(host, h, 1, extra)), h.length)!, 0)
  expect(guest.match.statistics()).toEqual(host.match.statistics())
  expect([...guest.match.ledger.people].map(([b, p]) => [g.indexOf(b), p])).toEqual([...host.match.ledger.people].map(([b, p]) => [h.indexOf(b), p]))
}, 30000) // a whole match, compared at every third of a second

test('a shootout reaches the guest', () => {
  const { host, guest, h, g } = pair(8)
  host.match.beginShootout()
  const extra = { hostControl: h[0]!, guestControl: h[6]! }
  for (let i = 0; i < 120 * 60 && host.match.phase !== 'game_over'; i++) {
    host.step(STEP)
    const f = readFrame(travel(writeFrame(host, h, i, extra)), h.length)!
    showFrame(guest, g, f, f, 0)
    matches(picture(guest, g), picture(host, h))
  }
  expect(host.match.phase).toBe('game_over')
})

test('uneven packets still give an even picture, and lost ones do not matter', () => {
  const { host, guest, h, g } = pair(3)
  const extra = { hostControl: h[0]!, guestControl: h[6]! }
  const line = new Timeline()
  let random = 7
  const roll = () => (random = (random * 16807) % 2147483647) / 2147483647
  const mail: { at: number, frame: Frame }[] = []
  while (host.match.phase !== 'play') host.step(STEP)
  const track: { x: number, z: number }[] = []
  let previous: { x: number, z: number } | null = null
  let worst = 0
  let error = 0
  for (let i = 0; i < 120 * 12; i++) {
    const now = 500 + i * STEP
    host.step(STEP)
    track.push({ x: h[0]!.pos.x, z: h[0]!.pos.z })
    // 60 frames a second, 40 to 75 ms on the way, one in ten lost
    if (i % 2 === 0 && roll() > 0.1) mail.push({ at: now + 0.04 + roll() * 0.035, frame: readFrame(travel(writeFrame(host, h, 80000 + i * STEP, extra)), h.length)! })
    for (let k = mail.length - 1; k >= 0; k--) if (mail[k]!.at <= now) line.add(mail.splice(k, 1)[0]!.frame, now)
    if (i % 2) continue
    const view = line.at(now)
    if (!view) continue
    showFrame(guest, g, view.a, view.b, view.t)
    const p = { x: g[0]!.pos.x, z: g[0]!.pos.z }
    if (previous && i > 240) {
      worst = Math.max(worst, Math.hypot(p.x - previous.x, p.z - previous.z) * 60)
      // where the player really was, at most 0.25 s ago
      error = Math.max(error, Math.min(...track.slice(Math.max(0, i - 30), i + 1).map(q => Math.hypot(p.x - q.x, p.z - q.z))))
    }
    previous = p
  }
  expect(line.delay).toBeLessThan(0.16)
  expect(error).toBeLessThan(0.12)
  expect(worst).toBeLessThan(24) // no visible jumps, sprinting is 11.5 m/s
})

test('events come in order at their moment', () => {
  const line = new Timeline()
  const frame = (time: number): Frame => ({ time, data: new Float32Array(1) })
  const event = (time: number) => ({ name: 'post' as const, time, args: [], state: [2, 1, 0, 0] as [number, number, number, number] })
  for (let i = 0; i <= 60; i++) line.add(frame(10 + i / 60), i / 60)
  line.happen(event(10.5))
  line.happen(event(10.8))
  expect(line.at(0.5)!.events).toHaveLength(0)
  expect(line.at(0.65)!.events.map(e => e.time)).toEqual([10.5])
  expect(line.at(0.4)!.a.time).toBeGreaterThanOrEqual(10.5) // never backwards
  expect(line.flush()!.events.map(e => e.time)).toEqual([10.8])
})

test('events arrive with their players, broken ones are dropped', () => {
  const { host, h, g } = pair()
  const send = (name: never, args: unknown[]) => JSON.parse(JSON.stringify(writeEvent(name, args, 3, host, h)))
  const goal = readEvent(send('match' as never, [{ type: 'goal', scoringTeam: 1, scorer: h[7], assist: h[9], powerPlay: false }]), g)!
  expect(goal.args[0]).toMatchObject({ type: 'goal', scoringTeam: 1, scorer: g[7], assist: g[9] })
  expect(PHASES[goal.state[0]]).toBe(host.match.phase)
  expect(readEvent(send('match' as never, [{ type: 'penalty', penalty: { team: 0, body: h[1], foul: 'TRIPPING', remaining: 30 } }]), g)!.args[0]).toMatchObject({ penalty: { body: g[1] } })
  expect(readEvent(send('release' as never, [h[2], 'slap']), g)!.args).toEqual([g[2], 'slap'])
  const good = send('release' as never, [h[2], 'slap'])
  for (const bad of [{ ...good, name: 'constructor' }, { ...good, time: 'x' }, { ...good, args: 'x' }, { ...good, args: [{ player: 400 }] }, { ...good, state: [99, 0, 0, 0] },
    { ...good, state: null }, { ...good, name: 'match', args: [{ type: 'goal', scoringTeam: 5 }] }, { ...good, name: 'match', args: [{ type: '<b>' }] },
    { ...good, name: 'match', args: [{ type: 'penalty', penalty: { team: 0, body: { player: 1 }, foul: '<img>', remaining: 3 } }] }, { ...good, name: 'action', args: ['Hits', 3, { player: 1 }] },
    { ...good, name: 'action', args: ['constructor', 0, { player: 1 }] }, { ...good, args: [{ player: 2 }, 'toString'] }])
    expect(readEvent(bad, g), JSON.stringify(bad)).toBeNull()
})

test('controls of the other player are limited to what a player can do', () => {
  const held = readHeld(travel(writeHeld({ moveX: 30, moveZ: 40, aimX: 1e9, aimZ: -3, sprint: true, track: false, stick: true, charge: 7 }, 5)))!
  expect(held).toMatchObject({ aimX: 60, aimZ: -3, sprint: true, track: false, stick: true, charge: 1, count: 5 })
  expect(Math.hypot(held.moveX, held.moveZ)).toBeCloseTo(1)
  for (const bad of [null, 'x', new ArrayBuffer(3), new Float32Array(7).fill(NaN).buffer]) expect(readHeld(bad)).toBeNull()
  expect(readDeed({ do: 'release', x: 1, z: 2, charge: 90, style: 'snap', extra: 1 })).toEqual({ do: 'release', x: 1, z: 2, charge: 1, style: 'snap' })
  expect(readDeed({ do: 'pass', x: 1, z: 2, to: 3, style: 'saucer' })).toEqual({ do: 'pass', x: 1, z: 2, to: 3, style: 'saucer' })
  for (const bad of [null, 5, {}, { do: 'win' }, { do: 'deke', side: 9 }, { do: 'release', x: NaN, z: 0, charge: 1 }, { do: 'pass', x: 0, z: 0, to: 0.5, style: 'direct' }]) expect(readDeed(bad)).toBeNull()
  expect(readFrame(new ArrayBuffer(8), 14)).toBeNull()
  expect(readFrame(new Float32Array(frameLength(14)).fill(NaN).buffer, 14)).toBeNull()
})

test('invite codes survive chat programs and explain mistakes', async () => {
  const sdp = `v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 ${'AB:CD:'.repeat(16)}\r\n`
  const invite = await encodeCode('offer', sdp)
  const reply = await encodeCode('answer', sdp)
  expect(invite).toMatch(/^I[\w-]+$/)
  expect(await decodeCode(` https://example.org/hockey/#join=${invite.slice(0, 30)}\n ${invite.slice(30)} `, 'offer')).toBe(sdp)
  expect(await decodeCode(reply, 'answer')).toBe(sdp)
  await expect(decodeCode(reply, 'offer')).rejects.toThrow('reply code, not an invite')
  await expect(decodeCode(invite, 'answer')).rejects.toThrow('This is an invite')
  await expect(decodeCode(reply.slice(0, 40), 'answer')).rejects.toThrow('incomplete')
  await expect(decodeCode('hello', 'answer')).rejects.toThrow('not a reply code')
})
