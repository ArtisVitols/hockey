import { expect, test } from 'vitest'
import { line, SpeedRun, STEPS, summarize } from './speedTest'

test('average and slowest hundredth of the frames', () => {
  const frames = [...Array(198).fill(0.01), 0.05, 0.05] as number[]
  const m = summarize(frames, 4, 200, [...Array(99).fill(2), 12] as number[])
  expect(m.fps).toBeCloseTo(200 / 2.08, 3)
  expect(m.low).toBeCloseTo(20)
  expect([m.cpu, m.cpuLow]).toEqual([2.1, 12])
})

test('every step is measured once, without its warm-up', () => {
  const begun: string[] = []
  const run = new SpeedRun(step => begun.push(step.name))
  let since = 0
  let seen = 1
  for (let i = 0; i < 1e5; i++) {
    if (begun.length > seen) { seen = begun.length; since = 0 }
    // slow frames right after each change must not count
    const dt = since < 2 ? 0.2 : 0.01
    since += dt
    if (run.frame(dt, 5, 100, 1)) break
  }
  expect(begun).toEqual(STEPS.map(s => s.name))
  expect(run.results).toHaveLength(STEPS.length)
  for (const r of run.results) expect(r.fps).toBeCloseTo(100)
})

test('an interrupted step starts over', () => {
  const run = new SpeedRun(() => {})
  for (let i = 0; i < 1000; i++) run.frame(0.01, 0, 1, 1)
  run.again()
  run.frame(5, 0, 1, 1) // the gap after returning falls into no sample
  run.again()
  while (!run.results.length) run.frame(0.01, 0, 1, 1)
  expect(run.results[0]!.fps).toBeCloseTo(100)
})

test('result line leaves out GPU time that was not measured', () => {
  const m = { fps: 143.6, low: 98.2, gpu: 0, draws: 199, cpu: 2.04, cpuLow: 9.5 }
  expect(line('WebGL2', 'High', '1920×1080', m)).toBe('WebGL2 · High · 1920×1080: 144 fps, slowest 1% 98 fps, game 2.0 ms, slowest 1% 9.5 ms, 199 draws')
  expect(line('WebGPU', 'Low', '960×540', { ...m, gpu: 3.21 })).toContain('GPU 3.2 ms')
})
