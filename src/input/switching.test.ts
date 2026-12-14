import { expect,test } from 'vitest'
import { World } from '../physics/world'
import { PlayerSwitcher } from './switching'

function setup() {
  const w = new World()
  const a = w.addSkater(-6,0)
  const b = w.addSkater(1,0)
  const c = w.addSkater(4,0)
  return { w,a,b,c,select:new PlayerSwitcher([a,b,c]) }
}

test('intended receiver gets control early, unless manual selection is pinned', () => {
  const {w,a,b,c,select} = setup()
  w.passTarget = c
  expect(select.update(w)).toBe(c)
  expect(select.requestSwitch(w)).toBe(b)
  for(let i=0;i<179;i++) expect(select.update(w,1/120)).toBe(b)
  expect(select.update(w,1/120)).toBe(c)
  select.requestSwitch(w)
  w.possession.owner = a
  expect(select.update(w)).toBe(a)
})

test('bypass stunned player and prefer a reachable puck path', () => {
  const {w,a,b,c,select} = setup()
  b.stunTimer = 1
  expect(select.requestSwitch(w)).toBe(c)
  select.reset()
  a.stunTimer = 1
  expect(select.update(w)).toBe(c)
  b.stunTimer = 0
  b.vel.x = -7
  w.puck.vel.x = 14
  expect(select.requestSwitch(w)).toBe(b)
  select.reset()
  expect(select.update(w)).toBe(c)
})

test('equal distances never oscillate', () => {
  const {w,a,b,c,select} = setup()
  b.pos.x = 6
  c.pos.x = 7
  for(let i=0;i<240;i++) expect(select.update(w,1/120)).toBe(a)
})

test('sustained steering keeps the same skater until release',()=>{
  const {w,a,b,select}=setup()
  for(let i=0;i<180;i++) expect(select.update(w,1/120,true)).toBe(a)
  expect(select.update(w,1/120,false)).toBe(b)
})
test('defensive coverage prefers goal side when both options are near',()=>{
  const {w,a,b,c}=setup()
  w.puck.pos.x=-14
  b.pos.x=-12.5
  c.pos.x=-16
  expect(new PlayerSwitcher([a,b,c],()=>-1).update(w)).toBe(c)
})
