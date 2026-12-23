import { sweater } from './uniform'
import { Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Object3D } from 'three'
import type { PlayerModels } from '../core/assets'
import { buildProceduralPlayer, type ProceduralPlayerColors } from './proceduralPlayer'
import { buildGlbPlayer, buildStick, detailLevel, IceContact, type BuiltPlayer, type StickParts } from './glbPlayer'
import { captureRig, type Rig } from './rigMap'
import { buildSkaterClips, buildGoalieClips } from './hockeyClips'
import { AnimController } from './animController'
import { holdShaft } from './ik'
import { sampleStroke, windupAmount, type BladeOffset } from './stickMotion'
import type { KitColors, Official } from './kit'
import { lookOf, type Look } from './looks'
import type { SkaterBody } from '../physics/skaterBody'

// `?noanim=1` freezes rigs at rest pose (debug aid)
const NO_ANIM = new URLSearchParams(window.location.search).has('noanim')

const REACH = 1.05 // stick point of the possession model
const PUCK_SIDE = 0.1 // blade centre to puck centre

const _pos = new Vector3()
const _chest = new Vector3()
const _forward = new Vector3()
const _right = new Vector3()
const _top = new Vector3()
const _heel = new Vector3()
const _shaft = new Vector3()
const _flat = new Vector3()
const _side = new Vector3()
const _low = new Vector3()
const _pole = new Vector3()
const _down = new Vector3()
const _m = new Matrix4()
const _q = new Quaternion()
const _raised = new Vector3()
const UP = new Vector3(0, 1, 0)
const _offset: BladeOffset = { angle: 0, reach: 0, lift: 0 }

// Owns one player's scene-graph presence. Prefers the Blender-built model and
// falls back to the procedural build when it isn't available. Animation runs
// on the shared hockey clip set either way.
export class PlayerVisual {
  readonly group = new Group()
  readonly anim: AnimController
  // slap shot wind-up of a human player, 0..1
  charge = 0
  // stick overhead after a goal
  celebrating = false
  private joy = 0
  private pump = 0
  // true once a numbered club sweater has been painted
  dressed = false
  private rig: Rig
  private headBone: Object3D | null
  private body?: BuiltPlayer
  private stick?: StickParts
  private contact?: IceContact
  private detail = 0
  private prevHeading = 0
  // eased 0..1: blade follows the real puck instead of its resting point
  private onPuck = 0
  private backhand = 0
  private headYaw = 0
  // clip output of the bones that head tracking, IceContact and the arm solver
  // overwrite. The mixer skips bones whose animated value did not change, so
  // without restoring these a still clip would be corrected again every frame.
  private solved: { bone: Object3D, clip: Quaternion }[] = []
  private sweater?: ReturnType<typeof sweater>
  private colors: KitColors
  private club?: [name: string, colors: KitColors, person?: string]

  constructor(colors: ProceduralPlayerColors, private goalie = false, models: PlayerModels | null = null, private number=1, name='HOME', official?: Official) {
    this.colors = { ...colors }
    let root: Object3D
    if (models) {
      this.body = buildGlbPlayer(models, goalie, number, official)
      root = this.body.root
      this.rig = this.body.rig
      this.contact = new IceContact(root, this.rig)
      if (!official) {
        this.stick = buildStick(models, goalie, this.body.kit)
        this.group.add(this.stick.group)
      }
    } else {
      const { mesh } = buildProceduralPlayer(colors, goalie)
      const wrapper = new Group()
      wrapper.add(mesh)
      wrapper.updateWorldMatrix(true, true)
      root = wrapper
      this.rig = captureRig(wrapper, 'procedural')
      const chest = this.rig.bones.spine2?.bone
      if (chest) this.sweater = sweater(root,chest,number,goalie)
    }
    this.group.add(root)
    this.setClub(name, colors)
    const clips = goalie ? buildGoalieClips(this.rig) : buildSkaterClips(this.rig)
    this.anim = new AnimController(root, clips)
    this.headBone = this.rig.bones.head?.bone ?? null
    for (const key of ['head','armL','foreArmL','handL','armR','foreArmR','handR','footL','footR'] as const) {
      const bone = this.rig.bones[key]?.bone
      if (bone) this.solved.push({ bone, clip: bone.quaternion.clone() })
    }
  }

  setClub(name: string, colors: KitColors, person?: string) {
    if (this.body) {
      this.club = [name, colors, person]
      this.wear(lookOf(name, person ?? String(this.number)))
    } else {
      this.sweater?.(name, colors)
      // procedural materials are identified by the colour they carry
      this.group.traverse(node => {
        if (!(node instanceof Mesh)) return
        for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
          if (!(mat instanceof MeshStandardMaterial)) continue
          const key = (['jersey','pants','accent'] as const).find(k => mat.color.getHex() === this.colors[k])
          if (!key) continue
          mat.color.setHex(colors[key])
          if (key === 'jersey' && mat.emissive.getHex() !== 0) mat.emissive.copy(mat.color)
        }
      })
    }
    this.colors = { jersey: colors.jersey, pants: colors.pants, accent: colors.accent }
    this.dressed = !!(this.body || this.sweater)
  }

  wear(look: Look) {
    const [name, colors, person] = this.club!
    this.body?.setLook(look)
    this.body?.kit.paint(name, colors, look, person)
  }

  // Pick the level of detail for a camera distance in metres.
  setDistance(distance: number) {
    const level = detailLevel(distance, this.detail)
    if (level === this.detail) return
    this.detail = level
    this.body?.setDetail(level)
  }

  sync(body: SkaterBody, alpha: number, dt: number, puckPos: Vector3, hasPuck = false): void {
    _pos.copy(body.prevPos).lerp(body.pos, alpha)
    this.group.position.set(_pos.x, 0, _pos.z)
    this.group.rotation.y = -body.heading

    // lean into turns proportional to heading rate × speed
    const speed = Math.hypot(body.vel.x, body.vel.z)
    let dHeading = body.heading - this.prevHeading
    while (dHeading > Math.PI) dHeading -= Math.PI * 2
    while (dHeading < -Math.PI) dHeading += Math.PI * 2
    this.prevHeading = body.heading
    const targetLean = Math.max(-0.32, Math.min(0.32, (dHeading / Math.max(dt, 1e-4)) * speed * 0.011))
    this.group.rotation.x += (targetLean - this.group.rotation.x) * Math.min(1, 6 * dt)

    const lateral = body.motion === 'crossover' ? dHeading :
      body.vel.z*Math.cos(body.heading)-body.vel.x*Math.sin(body.heading)
    const windup = windupAmount(this.charge)
    this.anim.setWindup(windup)
    for (const { bone, clip } of this.solved) bone.quaternion.copy(clip)
    if (!NO_ANIM) this.anim.update(dt, speed, body.braking, body.motion, lateral)
    for (const { bone, clip } of this.solved) clip.copy(bone.quaternion)
    // head tracks the puck (clamped yaw on top of the clip)
    if (this.headBone) {
      const dx = puckPos.x - _pos.x
      const dz = puckPos.z - _pos.z
      let yaw = Math.atan2(dz, dx) - body.heading
      while (yaw > Math.PI) yaw -= Math.PI * 2
      while (yaw < -Math.PI) yaw += Math.PI * 2
      yaw = Math.max(-1.0, Math.min(1.0, yaw))
      this.headYaw += (-yaw * 0.7 - this.headYaw) * Math.min(1, 8 * dt)
      this.headBone.rotation.y = this.headYaw
    }

    if (!this.body || !this.contact || NO_ANIM) return
    this.group.updateWorldMatrix(true, true)
    this.contact.apply(!this.anim.down && !this.anim.kneeling)
    if (!this.stick) return
    const ease = 1 - Math.exp(-14 * dt)
    this.onPuck += ((hasPuck && !this.goalie ? 1 - windup : 0) - this.onPuck) * ease
    this.backhand += ((body.stickOffset < -0.35 ? 1 : 0) - this.backhand) * ease
    this.joy += ((this.celebrating && !this.anim.down ? 1 : 0) - this.joy) * (1 - Math.exp(-6 * dt))
    this.pump += dt
    if (this.goalie) this.holdGoalieStick(body)
    else this.holdStick(body, puckPos, windup)
  }

  // Shaft direction from the grip to the heel, kept inside the hold range so
  // the hand slides along the shaft instead of the blade leaving the ice.
  private placeStick(range: readonly [number, number]) {
    _shaft.subVectors(_heel, _top)
    const length = _shaft.length()
    _shaft.divideScalar(length || 1)
    _heel.copy(_top).addScaledVector(_shaft, Math.max(range[0], Math.min(range[1], length)))
    // keep the heel above the ice when the grip is too low for the range
    if (_heel.y < 0.004) _heel.y = 0.004
    _shaft.subVectors(_heel, _top).normalize()
    _down.copy(_shaft).negate()
    // the blade continues away from the player in the vertical shaft plane
    _flat.addScaledVector(_down, -_flat.dot(_down)).normalize()
    _side.crossVectors(_down, _flat)
    _m.makeBasis(_side, _down, _flat)
    const stick = this.stick!.group
    stick.quaternion.setFromRotationMatrix(_m)
    this.group.getWorldQuaternion(_q)
    stick.quaternion.premultiply(_q.invert())
    stick.position.copy(_heel)
    this.group.worldToLocal(stick.position)
  }

  private frame(body: SkaterBody) {
    const cos = Math.cos(body.heading)
    const sin = Math.sin(body.heading)
    _forward.set(cos, 0, sin)
    _right.set(-sin, 0, cos)
    _chest.setFromMatrixPosition(this.rig.bones.spine2!.bone.matrixWorld)
  }

  // Right-handed shot: left hand on the butt end, right hand down the shaft.
  private holdStick(body: SkaterBody, puck: Vector3, windup: number) {
    this.frame(body)
    const stroke = this.anim.stroke
    if (stroke) sampleStroke(stroke.kind, stroke.time, _offset)
    else _offset.angle = _offset.reach = _offset.lift = 0
    const angle = body.stickHeading + _offset.angle + windup * 1.75
    const reach = REACH + _offset.reach - windup * 0.25
    // where the puck sits, real or imagined
    _heel.set(_pos.x + Math.cos(angle) * reach, 0, _pos.z + Math.sin(angle) * reach)
    if (this.onPuck > 0.001) {
      _low.set(puck.x - _pos.x, 0, puck.z - _pos.z)
      _low.setLength(Math.max(0.6, Math.min(1.5, _low.length()))).add(_pos)
      _heel.x += (_low.x - _heel.x) * this.onPuck
      _heel.z += (_low.z - _heel.z) * this.onPuck
    }
    // top hand in front of the left hip, following torso lean and twist
    _top.copy(_chest).addScaledVector(_forward, 0.2 + _offset.reach * 0.25 - windup * 0.05)
      .addScaledVector(_right, -0.2 + windup * 0.12 + 0.12 * this.backhand)
    _top.y -= 0.3 - windup * 0.12 - _offset.lift * 0.2
    _flat.subVectors(_heel, _top).setY(0).normalize()
    // blade beside the puck, on the far side for a backhand
    _side.set(-_flat.z, 0, _flat.x)
    _heel.addScaledVector(_side, PUCK_SIDE * (1 - 2 * this.backhand))
    _heel.addScaledVector(_flat, -this.stick!.blade)
    _heel.y = 0.012 + _offset.lift + windup * 1.05
    const joy = this.joy < 0.002 ? 0 : this.joy
    if (joy) {
      // both hands lift the stick crosswise above the helmet
      const bounce = Math.sin(this.pump * 8) * 0.05
      _raised.copy(_chest).addScaledVector(_forward, 0.16).addScaledVector(_right, -0.44)
      _raised.y += 0.5 + bounce
      _top.lerp(_raised, joy)
      _raised.addScaledVector(_right, 1.4)
      _raised.y += 0.3
      _heel.lerp(_raised, joy)
      _flat.lerp(UP, joy).normalize()
    }
    this.placeStick(this.stick!.hold)

    const { left, right } = this.body!.arms
    _pole.copy(_right).multiplyScalar(-1).addScaledVector(_forward, -0.35)
    _pole.y = -0.55 + joy * 0.4
    holdShaft(left, _top, _shaft, _pole)
    // lower hand slides up when the shaft swings out of reach
    const limit = (right.upperLength + right.lowerLength) * 1.04
    _side.setFromMatrixPosition(right.upper.matrixWorld)
    let slide = 0.44 + joy * 0.36
    do {
      _low.copy(_top).addScaledVector(_shaft, slide)
      slide -= 0.04
    } while (slide > 0.16 && _low.distanceTo(_side) > limit)
    _pole.copy(_right).addScaledVector(_forward, -0.45)
    _pole.y = -0.5
    holdShaft(right, _low, _shaft, _pole)
  }

  // Paddle in the blocker hand with the blade across the five-hole.
  private holdGoalieStick(body: SkaterBody) {
    this.frame(body)
    const low = this.anim.kneeling ? 0.35 : 0.52
    _top.copy(_chest).addScaledVector(_forward, 0.36).addScaledVector(_right, 0.36)
    _top.y = Math.max(0.38, _chest.y - low)
    _heel.copy(_pos).addScaledVector(_forward, 0.5).setY(0.012)
    _flat.subVectors(_heel, _top).setY(0).normalize()
    _heel.addScaledVector(_flat, -this.stick!.blade)
    this.placeStick(this.stick!.hold)
    const { left, right } = this.body!.arms
    _pole.copy(_right).addScaledVector(_forward, -0.5)
    _pole.y = -0.4
    holdShaft(right, _top, _shaft, _pole)
    // catching glove open beside the hip
    _low.copy(_chest).addScaledVector(_forward, 0.34).addScaledVector(_right, -0.42)
    _low.y = Math.max(0.35, _chest.y - 0.36)
    _pole.copy(_right).multiplyScalar(-1).addScaledVector(_forward, -0.5)
    _pole.y = -0.4
    _side.copy(_right).multiplyScalar(0.35).setY(1).normalize()
    holdShaft(left, _low, _side, _pole)
  }
}
