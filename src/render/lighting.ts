import {
  BoxGeometry,
  Color,
  DataTexture,
  DataUtils,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  RGBAFormat,
  Scene,
} from 'three'
import { RINK } from '../config'

// Broadcast-style rig: procedural arena environment map for IBL (light banks
// reflect in the ice), one shadow-casting key light, emissive fixture meshes.
// `envWidth` sets the size of the reflected environment. Filtering the full map
// takes seconds on a software renderer, so functional tests pass a small one.
export function setupLighting(scene: Scene, envWidth = 1024): DirectionalLight {
  const env = makeArenaEnvironment(envWidth)
  scene.environment = env
  scene.environmentIntensity = 0.36
  scene.background = new Color(0x06080d)

  const key = new DirectionalLight(0xffffff, 1.4)
  key.position.set(10, 26, 8)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = -RINK.halfLength - 2
  key.shadow.camera.right = RINK.halfLength + 2
  key.shadow.camera.top = RINK.halfWidth + 2
  key.shadow.camera.bottom = -RINK.halfWidth - 2
  key.shadow.camera.near = 4
  key.shadow.camera.far = 60
  key.shadow.bias = -0.0004
  scene.add(key)

  // bright ground colour: white ice bounces light onto faces, jerseys and pads
  scene.add(new HemisphereLight(0xdfe8f5, 0xb9c6d2, 0.75))

  scene.add(buildLightFixtures())
  return key
}

// Emissive light-bank meshes above the rink — their glow is what the planar
// reflection shows streaking across the ice. NHL ceilings are dense with
// light banks, so build a full truss grid plus a center-hung jumbotron.
function buildLightFixtures(): Group {
  const group = new Group()
  const bankGeo = new BoxGeometry(3.6, 0.22, 1.5)
  const bankMat = new MeshStandardMaterial({
    color: 0x0d0f13,
    emissive: 0xf4f8ff,
    emissiveIntensity: 6,
    roughness: 0.6,
  })
  const trussGeo = new BoxGeometry(64, 0.35, 0.35)
  const trussMat = new MeshStandardMaterial({ color: 0x22262c, roughness: 0.7, metalness: 0.5 })

  const at = new Matrix4()
  const trusses = new InstancedMesh(trussGeo, trussMat, BANK_Z.length)
  BANK_Z.forEach((z, i) => trusses.setMatrixAt(i, at.makeTranslation(0, BANK_Y + 0.3, z)))
  const banks = new InstancedMesh(bankGeo, bankMat, BANK_X.length * BANK_Z.length)
  BANK_Z.forEach((z, row) => BANK_X.forEach((x, i) =>
    banks.setMatrixAt(row * BANK_X.length + i, at.makeTranslation(x, BANK_Y, z))))
  group.add(trusses, banks)

  // center-hung jumbotron: dark cube with four glowing screen faces
  const jumbotron = new Group()
  const body = new Mesh(
    new BoxGeometry(7, 4.5, 7),
    new MeshStandardMaterial({ color: 0x14161a, roughness: 0.6, metalness: 0.3 }),
  )
  jumbotron.add(body)
  const screenMat = new MeshStandardMaterial({
    color: 0x000000,
    emissive: 0x99bbee,
    emissiveIntensity: 2.2,
    roughness: 0.4,
  })
  const screenGeo = new BoxGeometry(6.2, 3.2, 0.15)
  for (let i = 0; i < 4; i++) {
    const screen = new Mesh(screenGeo, screenMat)
    screen.rotation.y = (i * Math.PI) / 2
    screen.position.set(Math.sin((i * Math.PI) / 2) * 3.55, 0, Math.cos((i * Math.PI) / 2) * 3.55)
    jumbotron.add(screen)
  }
  // hang it above the vertical follow-cam's height (y=15) — any lower and it
  // blocks that camera's up-ice sightline across center
  jumbotron.position.set(0, 18, 0)
  group.add(jumbotron)

  return group
}

// Light banks: the visible fixtures and the environment map share these, so
// highlights on helmets and visors come from where the lamps really hang.
const BANK_X = [-25, -17.5, -10, 10, 17.5, 25]
const BANK_Z = [-8.5, -3, 3, 8.5]
const BANK_Y = 15.5
const BANK_RADIANCE = 26

// Equirect view from centre ice in linear HDR. An 8-bit map would clip the
// lamps to the same white as paper, which is what made highlights look flat.
export function makeArenaEnvironment(width: number): DataTexture {
  const w = width
  const h = width / 2
  const data = new Uint16Array(w * h * 4)
  const edge = (distance: number, half: number, soft: number) =>
    Math.min(1, Math.max(0, (half + soft - Math.abs(distance)) / (2 * soft)))
  const ramp = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t)
  const roof = [0.006, 0.008, 0.013]
  const stands = [0.055, 0.07, 0.105]
  const ice = [0.2, 0.225, 0.25]
  for (let j = 0; j < h; j++) {
    const latitude = ((j + 0.5) / h - 0.5) * Math.PI
    const dy = Math.sin(latitude)
    const flat = Math.cos(latitude)
    const base = dy < 0 ? ramp(stands, ice, Math.min(1, -dy * 5)) : ramp(stands, roof, Math.min(1, dy * 2.2))
    for (let i = 0; i < w; i++) {
      const longitude = ((i + 0.5) / w - 0.5) * 2 * Math.PI
      let light = 0
      if (dy > 0.12) {
        const t = (BANK_Y - 1.4) / dy
        const x = Math.cos(longitude) * flat * t
        const z = Math.sin(longitude) * flat * t
        const soft = 0.12 + t * 0.006
        for (const bx of BANK_X) for (const bz of BANK_Z)
          light = Math.max(light, edge(x - bx, 1.8, soft) * edge(z - bz, 0.75, soft))
      }
      const at = (j * w + i) * 4
      for (let c = 0; c < 3; c++)
        data[at + c] = DataUtils.toHalfFloat(base[c]! + light * BANK_RADIANCE * (c === 2 ? 1 : 0.965))
      data[at + 3] = DataUtils.toHalfFloat(1)
    }
  }
  const map = new DataTexture(data, w, h, RGBAFormat, HalfFloatType)
  map.mapping = EquirectangularReflectionMapping
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}
