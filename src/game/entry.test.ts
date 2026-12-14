import { test, expect } from 'vitest'
import { RINK } from '../config'
import { GameSession } from './session'
import { DIFFICULTIES } from '../ai/skaterBrain'

test.each([false,true])('regulation zone entries, arcade=%s', arcade => {
  const counts = { entries:0, carries:0, passes:0, dumps:0, offside:0, icing:0, shots:0, goals:0 }
  for (let seed=1;seed<=10;seed++) {
    const session = new GameSession(seed, DIFFICULTIES.medium!, 60)
    const { match,world } = session
    match.arcade = arcade
    match.onEvent = e => {
      if (e.type === 'offside' || e.type === 'icing') counts[e.type]++
      if (e.type === 'goal') counts.goals++
    }
    world.onAction = kind => { if (kind === 'Shots') counts.shots++ }
    for (let tick=0;tick<60000;tick++) {
      const playing = match.phase === 'play'
      session.step(1/120)
      const t = world.lastTouchTeam
      if (playing && t !== null) {
        const a = match.attackDirOf(t)
        if (world.puck.prevPos.x*a <= RINK.blueLineFromCenter &&
          world.puck.pos.x*a > RINK.blueLineFromCenter) {
          counts.entries++
          if(world.possession.owner) counts.carries++
          else if(world.passTarget) counts.passes++
          else counts.dumps++
        }
      }
      if (match.phase === 'period_end' && match.period === 3) break
    }
    expect(match.phase).toBe('period_end')
    expect(match.period).toBe(3)
  }
  expect(counts.carries+counts.passes+counts.dumps).toBe(counts.entries)
  expect(counts.offside).toBeLessThanOrEqual(counts.entries)
  console.log({...counts,legal:counts.entries-counts.offside})
  if (arcade) expect(counts.icing + counts.offside).toBe(0)
  else {
    expect(counts.entries).toBeGreaterThanOrEqual(150)
    expect(counts.offside).toBeLessThanOrEqual(33)
    expect(counts.offside/counts.entries).toBeLessThan(0.15)
  }
}, 60000)

for (const team of [0,1] as const) {
  function entry(arcade = false, carry = false, early = true) {
    const s = new GameSession(7, DIFFICULTIES.medium!)
    const { match, world, teams } = s
    match.arcade = arcade
    while (match.phase !== 'play') s.step(1/120)
    const dir = match.attackDirOf(team)
    world.lastTouchTeam = team
    if (early) teams[team][1]!.pos.x = dir * 12
    if (carry) world.possession.owner = teams[team][0]!
    world.puck.pos.x = dir * 9
    match.step(1/120)
    return s
  }
  test(`team ${team} offside touch and goal suppression`, () => {
    const s = entry()
    expect(s.match.delayedOffside).toBe(team)
    s.world.possession.owner = s.teams[team][1]!
    s.match.step(1/120)
    expect(s.match.phase).toBe('stoppage')
    const shot = entry()
    shot.world.onGoal!({ side: shot.match.attackDirOf(team) })
    expect(shot.match.score).toEqual([0,0])
    expect(shot.match.phase).toBe('stoppage')
    expect(entry(false,true).match.phase).toBe('stoppage')
    expect(entry(false,true,false).match.phase).toBe('play')
    expect(entry(true,true).match.phase).toBe('play')
    expect(entry(true).match.delayedOffside).toBeNull()
  })
  test(`team ${team} retreat clears flag and permits re-entry`, () => {
    const {match,world,teams} = entry()
    teams[team][1]!.pos.x = 0
    match.step(1/120)
    expect(match.delayedOffside).toBeNull()
    world.puck.pos.x = 0
    match.step(1/120)
    world.puck.pos.x = match.attackDirOf(team)*10
    world.possession.owner = teams[team][0]!
    match.step(1/120)
    expect(match.phase).toBe('play')
  })
}

for(const team of [0,1] as const) for(const arcade of [false,true]){
  test('mirrored icing and stranded puck team '+team+' arcade '+arcade,()=>{
    const s=new GameSession(12,DIFFICULTIES.medium!)
    const {match,world}=s
    match.arcade=arcade
    while(match.phase!=='play') s.step(1/120)
    const dir=match.attackDirOf(team)
    const events:string[]=[]
    match.onEvent=e=>events.push(e.type)
    world.placePuck(27*dir,5)
    world.lastTouchTeam=team
    world.lastTouchX=-5*dir
    match.step(1/120)
    expect(events).toEqual(arcade?[]:['icing'])
    if(!arcade) return
    world.puck.pos.set(27*dir,1.22,0)
    for(let n=0;n<75;n++) match.step(1/120)
    expect(events).toEqual(['net'])
  })
}
