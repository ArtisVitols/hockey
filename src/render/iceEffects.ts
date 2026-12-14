import { InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry, Scene, SphereGeometry, Vector3 } from 'three'
import type { SkaterBody } from '../physics/skaterBody'

// Two fixed-size pools keep full-game skate marks and spray to two draw calls.
export class IceEffects {
  sprayCount = 8
  private marks = new InstancedMesh(new PlaneGeometry(0.018, 0.44),
    new MeshBasicMaterial({color:0x537895, transparent:true, opacity:0.16, depthWrite:false}), 1800)
  private spray = new InstancedMesh(new SphereGeometry(0.028, 4, 3),
    new MeshBasicMaterial({color:0xf2fcff}), 144)
  private particles = Array.from({length:144},()=>({pos:new Vector3(), vel:new Vector3()}))
  private cursor = 0
  private next = 0
  private timer = 0
  private transform = new Object3D()

  constructor(scene: Scene) {
    this.marks.count = this.spray.count = 0
    this.marks.frustumCulled = this.spray.frustumCulled = false
    scene.add(this.marks, this.spray)
  }

  reset() {
    this.timer = this.cursor = this.next = this.marks.count = this.spray.count = 0
    for (const p of this.particles) {
      p.pos.setScalar(0)
      p.vel.setScalar(0)
    }
  }

  update(dt: number, skaters: SkaterBody[]) {
    const obj = this.transform
    this.timer -= dt
    if (this.timer <= 0) {
      this.timer = 0.055
      for (const s of skaters) {
        if (s.vel.lengthSq() < 12) continue
        const nx = -Math.sin(s.heading)
        const nz = Math.cos(s.heading)
        for (const side of [-0.16,0.16]) {
          obj.position.set(s.pos.x + nx*side, 0.009, s.pos.z + nz*side)
          obj.rotation.set(-Math.PI/2, -s.heading, 0, 'YXZ')
          obj.updateMatrix()
          this.marks.setMatrixAt(this.cursor++ % 1800, obj.matrix)
        }
        if (s.braking) for (let i=0;i<this.sprayCount;i++) {
          const p = this.particles[this.next++ % this.particles.length]!
          p.pos.copy(s.pos)
          p.vel.set(s.vel.x*0.25 + Math.random()-0.5, 0.6 + Math.random()*1.9, s.vel.z*0.25 + Math.random()-0.5)
        }
      }
      this.marks.count = Math.min(this.cursor,1800)
      this.marks.instanceMatrix.needsUpdate = true
    }
    this.spray.count = 0
    for (const p of this.particles) {
      if (p.pos.y <= 0 && p.vel.y <= 0) continue
      p.vel.y -= 9.81*dt
      p.pos.addScaledVector(p.vel,dt)
      obj.position.copy(p.pos)
      obj.updateMatrix()
      this.spray.setMatrixAt(this.spray.count++,obj.matrix)
    }
    this.spray.instanceMatrix.needsUpdate = true
  }
}
