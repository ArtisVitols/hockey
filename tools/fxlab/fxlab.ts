// Ice, light and post effects with a few posed skaters, without crowd, nets or
// game. /tools/fxlab/?renderer=webgpu&fx=ao,bloom&aa=msaa&mode=skate&cam=0,5,9
// mode: skate (loops of cuts and a hockey stop), axes (stamps that show texture
// orientation), clean. joy=1 raises the sticks after a goal. Sets document.title to 'done' after the last frame.
import { Mesh, MeshStandardMaterial, CylinderGeometry, PerspectiveCamera, Scene, Vector3 } from 'three'
import { Node } from 'three/webgpu'
import { createRenderer, requestedRenderer } from '../../src/render/renderer'
import { setupLighting } from '../../src/render/lighting'
import { IceEffects } from '../../src/render/iceEffects'
import { PostProcessing } from '../../src/render/postfx'
import { NO_REFLECTION } from '../../src/render/layers'
import type { Profile } from '../../src/render/quality'
import { buildRink } from '../../src/arena/rink'
import { loadArenaModels, loadPlayerModel } from '../../src/core/assets'
import { buildBenches } from '../../src/arena/benches'
import { buildCrowd } from '../../src/arena/crowd'
import { Officials } from '../../src/arena/officials'
import { Scoreboard } from '../../src/arena/scoreboard'
import { PlayerVisual } from '../../src/players/playerVisual'
import { SkaterBody } from '../../src/physics/skaterBody'
import { clubs } from '../../src/ui/exhibition'

const q = new URLSearchParams(location.search)
;(Node as unknown as { captureStackTrace: boolean }).captureStackTrace = true
const [{ renderer, status }, models] = await Promise.all([
  createRenderer(document.getElementById('app')!, requestedRenderer(location.search, 'Auto')), loadPlayerModel()])
console.log('[lab]', JSON.stringify(status))
renderer.setPixelRatio(1)
const scene = new Scene()
const { key } = setupLighting(scene, 256)
key.shadow.mapSize.setScalar(Number(q.get('shadow') ?? 1024))
scene.environmentIntensity *= Number(q.get('env') ?? 1)
key.intensity *= Number(q.get('key') ?? 1)
const camera = new PerspectiveCamera(Number(q.get('fov') ?? 45), innerWidth / innerHeight, 0.1, 200)
camera.position.fromArray((q.get('cam') ?? '0,5,9').split(',').map(Number))
camera.lookAt(new Vector3().fromArray((q.get('look') ?? '0,0.6,0').split(',').map(Number)))
camera.layers.enable(NO_REFLECTION)
const fx = new IceEffects(scene)
fx.marks.resize(Number(q.get('marks') ?? 4096))
const rink = buildRink(fx.marks.texture)
scene.add(rink.group)
rink.watch(camera)
rink.setReflection(Number(q.get('reflection') ?? 0.5))

if (q.has('arena')) { // stands, benches, scoreboard and officials; cheer=0..1, team=0|1
  const arena = await loadArenaModels()
  const board = new Scoreboard()
  const crowd = buildCrowd(arena, board.ribbon)
  crowd.setDensity(Number(q.get('fans') ?? 1))
  crowd.setExcitement(Number(q.get('cheer') ?? 0), q.has('team') ? Number(q.get('team')) as 0 | 1 : undefined)
  for (let t = 0; t < 2; t += 0.05) crowd.setTime(t)
  board.update({ names: ['GLACIER', 'NORTHBANK'], colors: [clubs[0]!.jersey, clubs[1]!.jersey], score: [3, 2], shots: [21, 18],
    clock: '7:42', period: 'PERIOD 2', goal: q.has('goal') ? Number(q.get('goal')) as 0 | 1 : null }, 0)
  scene.add(crowd.group, board.group, buildBenches(arena, models).group)
  if (models) new Officials().bodies.forEach((body, i) => {
    const visual = new PlayerVisual({ jersey: 0x14161a, pants: 0x14161a, accent: 0x14161a, skin: 0xd9a37e }, false, models, [7, 44, 58][i]!, '', i ? 'linesman' : 'referee')
    if (q.has('crew')) body.pos.set(i * 1.3 - 1.3, 0, 3)
    if (q.has('crew')) body.heading = 1.2
    if (i === 1) { body.motion = 'stride'; body.vel.set(5, 0, 0) }
    body.prevPos.copy(body.pos)
    for (let t = 0; t < 0.6; t += 1 / 60) visual.sync(body, 1, 1 / 60, scene.position)
    scene.add(visual.group)
  })
}

const list = (q.get('fx') ?? 'ao,bloom').split(',')
const post = new PostProcessing(renderer, scene, camera)
post.configure({ ao: list.includes('ao'), bloom: list.includes('bloom'), aa: (q.get('aa') ?? 'msaa') as Profile['aa'] })

const mode = q.get('mode') ?? 'skate'
const puck = new Mesh(new CylinderGeometry(0.084, 0.084, 0.056, 24), new MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.35 }))
puck.castShadow = true
scene.add(puck)
if (mode === 'skate') {
  const paths = [0, 1, 2, 3].map(i => ({ body: new SkaterBody(), i }))
  for (let t = 0; t < Number(q.get('seconds') ?? 25); t += 1 / 60) {
    for (const { body, i } of paths) {
      const a = t * (0.9 + i * 0.13) + i * 1.7
      const x = Math.sin(a) * (5 + i), z = Math.sin(a * 2 + i) * 3
      body.vel.set((x - body.pos.x) * 60, 0, (z - body.pos.z) * 60)
      body.pos.set(x, 0, z)
      body.heading = Math.atan2(body.vel.z, body.vel.x)
    }
    fx.update(1 / 60, paths.map(p => p.body))
    if (fx.marks.pending > 60) fx.render(renderer)
  }
}
if (mode === 'axes') { // long cut along +x at z = +2, short snow along -z at x = +3
  fx.marks.stamp(0, 2, 6, 2, 0.15, 1, 0)
  fx.marks.stamp(3, 0, 3, -2, 0.3, 0, 1)
  puck.position.set(6, 0.03, 2)
}
const stopper = new SkaterBody()
stopper.motion = 'stop'
const poses = [{ body: stopper, x: 1.2, z: 1.2 }, { body: new SkaterBody(), x: -1.6, z: 0.4 }]
poses.forEach(({ body, x, z }, i) => {
  const club = clubs[i]!
  const visual = new PlayerVisual({ ...club, skin: 0xd9a37e }, false, models, 19 + i, club.name)
  body.pos.set(x, 0, z)
  body.prevPos.copy(body.pos)
  body.heading = i ? 0.4 : 2.2
  visual.celebrating = q.has('joy')
  for (let t = 0; t < 1; t += 1 / 60) visual.sync(body, 1, 1 / 60, body.pos, false)
  scene.add(visual.group)
})
if (mode === 'skate') {
  stopper.pos.x -= 1.4
  stopper.braking = true
  for (let i = 0; i < 14; i++) {
    stopper.vel.set(6, 0, 0.2)
    stopper.pos.x += 0.1
    fx.update(1 / 60, [stopper])
  }
}
const frames = Number(q.get('frames') ?? 3)
let n = 0
const start = performance.now()
renderer.setAnimationLoop(() => {
  fx.render(renderer)
  post.render()
  if (++n < frames) return
  renderer.setAnimationLoop(null)
  console.log('[lab] draws', renderer.info.render.drawCalls, 'ms', Math.round(performance.now() - start))
  document.title = 'done'
})
