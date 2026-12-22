// @ts-expect-error -- the browser tsconfig carries no node types
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { boardsSDF } from '../physics/geometry'
import { FRONT, layoutSeats, ROWS } from './seating'
import { screenColor } from './scoreboard'

const { seats, stairs } = layoutSeats()

test('the bowl closes around the rink without overlapping seats', () => {
  expect(seats.length).toBeGreaterThan(5000)
  expect(seats.length).toBeLessThan(6500) // instance budget
  for (const s of seats) expect(boardsSDF(s.x, s.z)).toBeGreaterThan(FRONT)
  for (let row = 0; row < ROWS; row++) {
    const places = [...seats, ...stairs].filter(s => s.row === row)
      .sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x))
    let widest = 0
    places.forEach((s, i) => {
      const next = places[(i + 1) % places.length]!
      const gap = Math.hypot(s.x - next.x, s.z - next.z)
      expect(gap).toBeGreaterThan(0.42)
      widest = Math.max(widest, gap)
    })
    expect(widest).toBeLessThan(2.2)
  }
})

test('every seat faces the ice', () => {
  for (const s of seats) {
    const ahead = boardsSDF(s.x + Math.sin(s.yaw), s.z + Math.cos(s.yaw))
    expect(ahead).toBeLessThan(boardsSDF(s.x, s.z) - 0.95)
  }
})

test('dark club colours stay readable on the screens', () => {
  for (const c of [0x0a3a7c, 0xb01020, 0x008661, 0xffaa18, 0x000000]) {
    const [r, g, b] = screenColor(c).match(/\d+/g)!.map(Number) as [number, number, number]
    expect(Math.max(r, g, b)).toBeGreaterThan(c ? 200 : 20)
  }
})

function glb(name: string) {
  const data: Uint8Array = readFileSync(`public/assets/models/${name}.glb`)
  const length = new DataView(data.buffer, data.byteOffset).getUint32(12, true)
  const doc = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + length)))
  const triangles: Record<string, number> = {}
  for (const m of doc.meshes) triangles[m.name] = doc.accessors[m.primitives[0].indices].count / 3
  return { size: data.length, triangles, attributes: Object.keys(doc.meshes[0].primitives[0].attributes) }
}

test('arena models stay within budget and carry what the shader reads', () => {
  const crowd = glb('crowd')
  expect(Object.keys(crowd.triangles).sort()).toEqual(
    ['man_far', 'man_near', 'toque_far', 'toque_near', 'woman_far', 'woman_near'])
  for (const [name, n] of Object.entries(crowd.triangles)) expect(n).toBeLessThanOrEqual(name.endsWith('far') ? 135 : 430)
  expect(crowd.attributes).toEqual(expect.arrayContaining(['POSITION', 'NORMAL', '_CHEER', '_CHEER_NORMAL', '_PART']))
  const props = glb('props')
  expect(Object.keys(props.triangles).sort()).toEqual(['benches', 'penalty'])
  expect(crowd.size + props.size).toBeLessThan(500_000)
})
