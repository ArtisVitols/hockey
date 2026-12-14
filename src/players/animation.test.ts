import {expect,test} from 'vitest'
import {Group} from 'three'
import {buildProceduralPlayer} from './proceduralPlayer'
import {captureRig} from './rigMap'
import {buildGoalieClips,buildSkaterClips} from './hockeyClips'
import {AnimController} from './animController'

test.each([true,false])('directional footwork and action recovery, goalie=%s',goalie=>{
  const root=new Group()
  const {mesh}=buildProceduralPlayer({jersey:1,pants:2,accent:3,skin:4},goalie)
  root.add(mesh)
  root.updateMatrixWorld()
  const rig=captureRig(root,'procedural')
  const clips=goalie?buildGoalieClips(rig):buildSkaterClips(rig)
  const controller=new AnimController(root,clips)
  const pose=()=>mesh.skeleton.bones.flatMap(b=>b.quaternion.toArray()).map(n=>n.toFixed(5)).join(',')
  const poses=new Set<string>()
  for(const motion of ['stride','backskate','shuffle','crossover','pivot'] as const){
    controller.reset()
    for(let i=0;i<32;i++) controller.update(1/60,4,false,motion,1)
    poses.add(pose())
  }
  expect(poses.size).toBe(5)
  for(const action of ['slap','backhand','wrist','snap','oneTimer','pass'] as const){
    controller.playShot(action)
    controller.update(1/60,4)
    expect(pose()).not.toContain('NaN')
  }
  controller.playButterfly()
  controller.playStumble()
  for(let n=0;n<150;n++) controller.update(1/60,5)
  const before=pose()
  for(let n=0;n<10;n++) controller.update(1/60,5)
  expect(pose()).not.toEqual(before)
  expect(pose()).not.toContain('NaN')
})
