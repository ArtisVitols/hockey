import type { SkaterBody } from '../physics/skaterBody'
import type { ShotKind } from '../physics/shooting'
import {
  AnimationMixer,
  LoopOnce,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
} from 'three'
import type { ClipSet, ShotClip } from './hockeyClips'
import { strokeLength, type StrokeKind } from './stickMotion'

const CROSSFADE = 0.22

type LocoTier = 'idle' | 'glide' | 'skate' | 'sprint' | 'backskate' | 'shuffleLeft' | 'shuffleRight' | 'crossLeft' | 'crossRight' | 'pivot'

// Locomotion layer (idle ↔ glide ↔ skate ↔ sprint cross-faded by speed,
// timeScale synced to ground velocity) + one-shot action layer + a fall
// state that locks locomotion until the get-up finishes.
export class AnimController {
  private mixer: AnimationMixer
  private loco: Record<LocoTier, AnimationAction>
  private shots: Record<ShotClip, AnimationAction>
  private windup: AnimationAction
  private poke: AnimationAction
  private check: AnimationAction
  private fall: AnimationAction
  private getup: AnimationAction
  private stop: AnimationAction
  private butterfly: AnimationAction | null = null
  private tier: LocoTier = 'idle'
  private fallTimer = 0
  private kneelTimer = 0
  // stick motion of the latest action, read by the stick solver
  stroke: { kind: StrokeKind, time: number } | null = null
  private stopCooldown = 0

  constructor(root: Object3D, clips: ClipSet) {
    this.mixer = new AnimationMixer(root)
    const loop = (c: AnimationClip) => this.mixer.clipAction(c)
    const once = (c: AnimationClip) => {
      const a = this.mixer.clipAction(c)
      a.setLoop(LoopOnce, 1)
      return a
    }
    this.loco = {
      idle: loop(clips.idle),
      glide: loop(clips.glide),
      skate: loop(clips.skate),
      sprint: loop(clips.sprint),
      backskate: loop(clips.backskate),
      shuffleLeft: loop(clips.shuffleLeft),
      shuffleRight: loop(clips.shuffleRight),
      crossLeft: loop(clips.crossLeft),
      crossRight: loop(clips.crossRight),
      pivot: loop(clips.pivot),
    }
    this.shots = {
      wrist: once(clips.shots.wrist),
      snap: once(clips.shots.snap),
      slap: once(clips.shots.slap),
      backhand: once(clips.shots.backhand),
    }
    this.windup = loop(clips.windup)
    this.poke = once(clips.poke)
    this.check = once(clips.check)
    this.fall = once(clips.fall)
    this.fall.clampWhenFinished = true
    this.getup = once(clips.getup)
    this.stop = once(clips.stop)
    if (clips.butterfly) {
      this.butterfly = once(clips.butterfly)
      this.butterfly.clampWhenFinished = true
    }
    this.loco.idle.play()
  }

  reset() {
    this.mixer.stopAllAction()
    this.tier = 'idle'
    this.stopCooldown = this.fallTimer = this.kneelTimer = 0
    this.stroke = null
    this.loco.idle.reset().play()
  }

  get down() { return this.fallTimer > 0 }
  get kneeling() { return this.kneelTimer > 0 }

  // Hold the slap shot back-swing in proportion to the charge.
  setWindup(amount: number) {
    if (amount > 0.01) this.windup.play().setEffectiveWeight(amount * 3)
    else if (this.windup.isRunning()) this.windup.stop()
  }

  update(dt: number, speed: number, braking = false,
    motion?: SkaterBody['motion'], lateral = 0): void {
    this.stopCooldown = Math.max(0, this.stopCooldown - dt)
    this.kneelTimer = Math.max(0, this.kneelTimer - dt)
    if (this.stroke && (this.stroke.time += dt) >= strokeLength(this.stroke.kind)) this.stroke = null
    if (braking && this.stopCooldown <= 0 && this.fallTimer <= 0) {
      this.stopCooldown = 0.9
      this.stop.reset().fadeIn(0.06).play()
      this.stop.fadeOut(0.45)
    }
    if (this.fallTimer > 0) {
      this.fallTimer -= dt
      if (this.fallTimer <= 0) {
        this.getup.reset().fadeIn(0.08).play()
        this.getup.fadeOut(0.9)
        this.fall.fadeOut(0.15)
        this.loco[this.tier].reset().fadeIn(0.4).play()
      }
      this.mixer.update(dt)
      return
    }

    const want: LocoTier = motion === 'pivot' ? 'pivot' :
      speed < 0.55 ? 'idle' : motion === 'glide' ? 'glide' :
      motion === 'backskate' ? 'backskate' :
      motion === 'shuffle' ? lateral < 0 ? 'shuffleLeft' : 'shuffleRight' :
      motion === 'crossover' ? lateral < 0 ? 'crossLeft' : 'crossRight' :
      speed > 9 ? 'sprint' : speed > 3 ? 'skate' : speed > 0.55 ? 'glide' : 'idle'
    if (want !== this.tier) {
      const from = this.loco[this.tier]
      const to = this.loco[want]
      to.reset().play()
      to.crossFadeFrom(from, CROSSFADE, true)
      this.tier = want
    }
    // feet match the ice: stride cycles tuned for ~5.5 (skate) / 10 (sprint) m/s
    this.loco.skate.timeScale = Math.max(0.55, speed / 5.5)
    this.loco.sprint.timeScale = Math.max(0.7, speed / 10)
    if (want.startsWith('shuffle') || want.startsWith('cross') || want==='backskate') {
      this.loco[want].timeScale = Math.max(0.6,Math.min(1.45,speed/4.5))
    }
    this.mixer.update(dt)
  }

  // Clips start at contact: the wind-up belongs to the charge.
  playShot(kind:ShotKind|'pass'): void {
    for (const shot of Object.values(this.shots)) shot.stop()
    const clip: ShotClip = kind === 'pass' ? 'wrist' : kind === 'oneTimer' ? 'slap' : kind
    const action = this.shots[clip].reset()
    action.timeScale = kind === 'pass' ? 1.4 : kind === 'oneTimer' ? 1.25 : 1
    action.setEffectiveWeight(kind === 'pass' ? 1.2 : 3)
    action.play().fadeOut(action.getClip().duration / action.timeScale)
    this.stroke = { kind, time: 0 }
  }

  receive() {
    this.stroke = { kind: 'receive', time: 0 }
    this.poke.reset().setEffectiveTimeScale(1.7).setEffectiveWeight(0.35).play().fadeOut(0.18)
  }

  playPoke(): void {
    this.stroke = { kind: 'poke', time: 0 }
    this.poke.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(0.05).play()
    this.poke.fadeOut(0.35)
  }

  playCheck(): void {
    this.stroke = { kind: 'check', time: 0 }
    this.check.reset().fadeIn(0.05).play()
    this.check.fadeOut(0.4)
  }

  // full knockdown: fall now, get up automatically (~1.5 s total)
  playStumble(): void {
    this.fallTimer = 0.65
    this.stroke = null
    this.fall.reset().setEffectiveWeight(6).fadeIn(0.06).play()
    this.loco[this.tier].fadeOut(0.15)
  }

  playButterfly(): void {
    if (!this.butterfly) return
    this.kneelTimer = 0.9
    // outweighs the stance underneath until the recovery begins
    this.butterfly.reset().setEffectiveWeight(8).play().fadeOut(1.1)
  }
}
