// @ts-expect-error -- the browser tsconfig carries no node types
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { detailLevel } from './glbPlayer'
import { HEAD_COUNT, HELMETS, buildOf, lookOf } from './looks'
import { clubs } from '../game/clubs'
import { sampleStroke, strokeLength, windupAmount, type StrokeKind } from './stickMotion'

interface Gltf {
  nodes: { name: string, children?: number[] }[]
  meshes: { name: string, primitives: { attributes: Record<string, number>, indices: number }[] }[]
  accessors: { count: number, max?: number[], min?: number[] }[]
  skins?: { joints: number[] }[]
}
const load = (name: string) => {
  const file: Uint8Array = readFileSync(`public/assets/models/${name}.glb`)
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const length = view.getUint32(12, true)
  return { size: file.byteLength, doc: JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + length))) as Gltf }
}
const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  ...['Left', 'Right'].flatMap(s => ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot'].map(b => s + b))]

test.each(['skater', 'goalie'])('%s has the rig, sockets and triangle budget the game relies on', name => {
  const { doc } = load(name)
  const joints = doc.skins![0]!.joints.map(i => doc.nodes[i]!.name)
  for (const bone of BONES) expect(joints).toContain('mixamorig:' + bone)
  for (const grip of ['gripLeft', 'gripRight']) expect(joints).toContain(grip)
  const triangles = [0, 0, 0]
  // of the heads, helmets and jerseys only one each is drawn
  const choices = new Map<string, number>()
  for (const mesh of doc.meshes) {
    const [level, slot] = mesh.name.split('_')
    const kind = slot!.replace(/\d$/, '').replace('broad', 'jersey')
    expect(['kit', 'jersey', 'glass', 'head', 'helmet']).toContain(kind)
    expect(mesh.primitives).toHaveLength(1)
    for (const p of mesh.primitives) {
      expect(Object.keys(p.attributes).sort()).toEqual(['COLOR_0', 'JOINTS_0', 'NORMAL', 'POSITION', 'TEXCOORD_0', 'WEIGHTS_0'])
      const count = doc.accessors[p.indices]!.count / 3
      const before = choices.get(level! + kind) ?? 0
      triangles[Number(level![1])]! += Math.max(0, count - before)
      choices.set(level! + kind, Math.max(count, before))
      const position = doc.accessors[p.attributes.POSITION!]!
      // stands on the ice at life size
      if (slot === 'kit') expect(Math.abs(position.min![1]!)).toBeLessThan(0.012)
      expect(position.max![1]!).toBeLessThan(1.98)
    }
  }
  expect(triangles[0]).toBeLessThanOrEqual(18000)
  expect(triangles[1]).toBeLessThanOrEqual(6800)
  expect(triangles[2]).toBeLessThanOrEqual(2200)
  expect(triangles[2]).toBeGreaterThan(1000)
})

test('the skater file holds every head and helmet that a look can ask for', () => {
  const names = load('skater').doc.meshes.map(m => m.name)
  for (const level of [0, 1]) {
    expect(names.filter(n => n.startsWith(`L${level}_head`))).toHaveLength(HEAD_COUNT)
    expect(names.filter(n => n.startsWith(`L${level}_helmet`))).toHaveLength(HELMETS)
    expect(names).toContain(`L${level}_broad`)
  }
})

test('each person keeps one look, and a club does not look like one family', () => {
  for (const club of clubs) {
    const looks = club.roster.map(p => lookOf(club.name, p.name))
    expect(club.roster.map(p => lookOf(club.name, p.name))).toEqual(looks)
    expect(new Set(looks.map(l => `${l.head}/${l.hair}/${l.skin}`)).size).toBeGreaterThan(4)
    for (const l of looks) expect(l.head < HEAD_COUNT && l.helmet < HELMETS).toBe(true)
  }
  const all = clubs.flatMap(c => c.roster.map(p => lookOf(c.name, p.name).head))
  for (let head = 0; head < HEAD_COUNT; head++) expect(all.filter(h => h === head).length).toBeGreaterThan(1)
  for (const n of [19, 12, 88, 4, 27, 31, 9, 7]) expect(Math.abs(buildOf(n)[0] - 1)).toBeLessThan(0.05)
})

test('all model files stay under four megabytes', () => {
  const total = ['skater', 'goalie', 'sticks'].reduce((sum, name) => sum + load(name).size, 0)
  expect(total).toBeLessThan(4e6)
})

test('detail falls with distance and does not flicker at a threshold', () => {
  expect([2, 15, 40].map(d => detailLevel(d))).toEqual([0, 1, 2])
  let level = 0
  let changes = 0
  for (let i = 0; i < 200; i++) {
    const next = detailLevel(12 + 0.4 * Math.sin(i), level)
    if (next !== level) changes++
    level = next
  }
  expect(changes).toBe(1)
})

test('strokes start on the ice, end at rest and rank by follow-through', () => {
  const out = { angle: 0, reach: 0, lift: 0 }
  const peak = {} as Record<StrokeKind, number>
  for (const kind of ['wrist', 'snap', 'slap', 'oneTimer', 'backhand', 'pass', 'receive', 'poke', 'check'] as const) {
    expect(sampleStroke(kind, 0, out).lift).toBe(0)
    peak[kind] = 0
    for (let t = 0; t <= strokeLength(kind); t += 0.01) peak[kind] = Math.max(peak[kind], sampleStroke(kind, t, out).lift)
    sampleStroke(kind, strokeLength(kind) + 1, out)
    expect([out.angle, out.reach, out.lift].map(Math.abs)).toEqual([0, 0, 0])
  }
  expect(peak.slap).toBeGreaterThan(peak.backhand)
  expect(peak.backhand).toBeGreaterThan(peak.wrist)
  expect(peak.wrist).toBeGreaterThan(peak.snap)
  expect(peak.poke).toBe(0)
  // taps stay wrist shots with the blade on the puck
  expect([0, 0.2, 0.25, 1].map(windupAmount)).toEqual([0, 0, 0, 1])
})
