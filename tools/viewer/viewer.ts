// Player-only scene for reviewing the Blender models without the arena.
// /tools/viewer/?webgl=1&poses=idle,skate:0.3,goalie&clubs=0,1&view=front&level=0
// Pose syntax: name[:seconds]. `rest` shows the T-pose. Drag to orbit.
import { Color, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, CylinderGeometry, Scene } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createRenderer } from '../../src/render/renderer'
import { setupLighting } from '../../src/render/lighting'
import { loadPlayerModel } from '../../src/core/assets'
import { PlayerVisual } from '../../src/players/playerVisual'
import { SkaterBody } from '../../src/physics/skaterBody'
import { clubs } from '../../src/ui/exhibition'
import { PUCK } from '../../src/config'
import { HEAD_COUNT, headLook, lookOf } from '../../src/players/looks'

const q = new URLSearchParams(location.search)
const list = (key: string, fallback: string) => (q.get(key) ?? fallback).split(',')
const poses = list('poses', 'idle,skate:0.3,windup:0.4,slap:0.12,goalie,butterfly:0.3')
const club = list('clubs', '0,1').map(Number)
const spacing = Number(q.get('spacing') ?? 1.7)

const marks: [string, number][] = [['script', performance.now()]]
const mark = (name: string) => marks.push([name, performance.now()])
const { renderer } = await createRenderer(document.getElementById('app')!, q.has('webgl') ? 'WebGL2' : 'Auto')
mark('renderer')
const scene = new Scene()
const { key } = setupLighting(scene, q.has('fullenv') ? 1024 : 256)
scene.background = new Color(0x39424e)
key.shadow.mapSize.setScalar(1024)
const reach = poses.length * spacing / 2 + 2
Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach })
const ice = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: 0xe9f0f5, roughness: 0.25 }))
ice.rotation.x = -Math.PI / 2
ice.receiveShadow = true
scene.add(ice)

const models = q.has('fallback') ? null : await loadPlayerModel()
mark('models')
const report: Record<string, unknown>[] = []
poses.forEach((entry, i) => {
  const [pose = 'idle', time = '0.5'] = entry.split(':')
  const keeper = pose === 'goalie' || pose === 'butterfly' || pose === 'goalierest'
  const c = clubs[club[i % club.length]!]!
  const visual = new PlayerVisual({ jersey: c.jersey, pants: c.pants, accent: c.accent, skin: 0xd9a37e }, keeper, models, [19, 12, 88, 4, 27, 31][i % 6]!, c.name)
  visual.setClub(c.name, c, c.roster[i % 7]!.name)
  // &heads=0 shows the heads in order from 0, whoever the player is
  if (q.has('heads')) visual.wear({ ...lookOf(c.name, c.roster[i % 7]!.name), ...headLook((i + Number(q.get('heads'))) % HEAD_COUNT) })
  const body = new SkaterBody()
  const view = q.get('view') ?? 'front'
  // camera looks along -z; heading +90° faces it
  body.heading = view === 'back' ? -Math.PI / 2 : view === 'side' ? 0 : view === 'three' ? 0.9 : Math.PI / 2
  body.pos.set((i - (poses.length - 1) / 2) * spacing, 0, 0)
  body.prevPos.copy(body.pos)
  const motion = { skate: 'stride', sprint: 'sprint', cross: 'crossover', back: 'backskate', glide: 'glide', stop: 'stop' }[pose]
  if (motion) {
    body.motion = motion as SkaterBody['motion']
    const speed = pose === 'sprint' ? 10 : 6
    body.vel.set(Math.cos(body.heading) * speed, 0, Math.sin(body.heading) * speed)
    body.braking = pose === 'stop'
  }
  if (pose === 'backhand') body.stickOffset = -0.8
  const puck = body.pos.clone()
  puck.x += Math.cos(body.stickHeading) * 1.05
  puck.z += Math.sin(body.stickHeading) * 1.05
  const settle = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) visual.sync(body, 1, 1 / 60, puck, !keeper) }
  if (!pose.endsWith('rest')) {
    settle(1.2)
    if (pose === 'windup') visual.charge = 1
    if (['wrist', 'snap', 'slap', 'backhand', 'pass', 'oneTimer'].includes(pose)) visual.anim.playShot(pose as 'slap')
    if (pose === 'poke') visual.anim.playPoke()
    if (pose === 'check') visual.anim.playCheck()
    if (pose === 'fall') visual.anim.playStumble()
    if (pose === 'butterfly') visual.anim.playButterfly()
    settle(Number(time))
  }
  if (q.has('level')) visual.setDistance([0, 15, 40][Number(q.get('level'))]!)
  if (pose.endsWith('rest')) {
    visual.group.position.copy(body.pos)
    visual.group.rotation.y = -body.heading
  }
  scene.add(visual.group)
  if (!keeper) {
    const disc = new Mesh(new CylinderGeometry(PUCK.radius, PUCK.radius, PUCK.height, 20), new MeshStandardMaterial({ color: 0x0a0a0c }))
    disc.scale.setScalar(2.2)
    disc.position.set(puck.x, 0.03, puck.z)
    scene.add(disc)
  }
  visual.group.updateMatrixWorld(true)
  report.push({ pose, height: visual.group.position.y })
})

mark('players')
const camera = new PerspectiveCamera(Number(q.get('fov') ?? 32), innerWidth / innerHeight, 0.1, 200)
const [tx = 0, ty = 0.95, tz = 0] = list('target', '0,0.95,0').map(Number)
const distance = Number(q.get('distance') ?? poses.length * spacing / (2 * Math.tan(camera.fov * Math.PI / 360) * camera.aspect) + 1.2)
camera.position.set(tx, ty + Number(q.get('lift') ?? 0.5), tz + distance)
camera.lookAt(tx, ty, tz)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(tx, ty, tz)
controls.update()
let frames = 0
renderer.setAnimationLoop(() => {
  renderer.render(scene, camera)
  mark('frame')
  if (++frames === Number(q.get('frames') ?? Infinity)) {
    renderer.setAnimationLoop(null)
    console.log('TIMING ' + marks.map(([n, t]) => `${n} ${Math.round(t)}`).join(' | '))
    // same task as the render, before the drawing buffer is cleared
    ;(window as unknown as { shot: string }).shot = renderer.domElement.toDataURL('image/png')
    mark('pixels')
    console.log('TIMING pixels ' + Math.round(performance.now()))
    document.title = 'done'
  }
})
