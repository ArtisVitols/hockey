import type { SkaterBody } from './skaterBody'

// Release delay in seconds, planar and vertical speeds in metres per second.
export const releaseProfile = {
  snap: { delay:0.033, speed:24, lift:0.75 },
  wrist: { delay:0.075, speed:21, lift:1.2 },
  slap: { delay:0.24, speed:36, lift:4.2 },
  backhand: { delay:0.125, speed:18, lift:2.4 },
  oneTimer: { delay:0, speed:30, lift:2.9 },
}
export type ShotKind = keyof typeof releaseProfile
export interface Preparation {
  shooter: SkaterBody
  kind: ShotKind
  x: number
  z: number
  charge: number
  remaining: number
  assist: boolean
}

export function aimSpread(body:SkaterBody, angle:number, pressured:boolean, assist:boolean) {
  const misalignment = 1-Math.cos(body.heading-angle)
  const movement = Math.min(1,body.vel.length()/10)
  return (0.017*movement + 0.021*misalignment + (pressured ? 0.032 : 0)) * (assist ? 0.5 : 1)
}
