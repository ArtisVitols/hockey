import {
  BufferGeometry,
  BufferAttribute,
  CanvasTexture,
  Camera,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  DoubleSide,
  BoxGeometry,
  RepeatWrapping,
  Vector4,
  type Texture,
} from 'three'
import { MeshPhysicalNodeMaterial } from 'three/webgpu'
import { exp, float, normalLocal, positionGeometry, positionLocal, sin, step, uniform, uv } from 'three/tsl'
import { RINK } from '../config'
import { perimeterPoints } from '../physics/geometry'
import { paintIceTexture, makeScratchTexture } from './icePainter'
import { createIceMaterial } from '../render/iceMaterial'
import { BENCH } from './benches'
import { surfaceTexture } from '../core/textures'

// metres of boards covered by one repeat of the painted boards texture
const BOARD_TILE = 16

export interface RinkResult {
  group: Group
  iceMesh: Mesh
  setReflection(scale:number):void
  watch(camera:Camera):void
  // the panes next to a point on the boards start to shake
  shakeGlass(x:number,z:number,strength:number):void
  setTime(seconds:number):void
}

export function buildRink(marks: Texture): RinkResult {
  const group = new Group()

  // ---- ice sheet (rounded-rect shape so corners follow the boards)
  const shape = roundedRectShape()
  const iceGeo = new ShapeGeometry(shape, 24)
  remapShapeUVs(iceGeo)
  iceGeo.rotateX(-Math.PI / 2)

  const { material: iceMat, reflectionTarget, setReflection, watch } = createIceMaterial(paintIceTexture(), makeScratchTexture(), marks)
  const iceMesh = new Mesh(iceGeo, iceMat)
  iceMesh.receiveShadow = true
  group.add(iceMesh)
  group.add(reflectionTarget)

  // ---- boards (inward-facing ribbon around the perimeter)
  const pts = perimeterPoints()
  const boardsGeo = wallRibbon(pts, 0, RINK.boardHeight, true)
  const boardsMat = new MeshStandardMaterial({
    map: makeBoardsTexture(),
    // real HDPE dasher-board roughness (scuffed plastic) tiled ~2 m
    roughnessMap: surfaceTexture('boards_rough', { repeat: [BOARD_TILE / 2, 0.55] }),
    roughness: 0.75,
    metalness: 0.0,
  })
  const boards = new Mesh(boardsGeo, boardsMat)
  boards.receiveShadow = true
  group.add(boards)

  // top rail (cap) along the boards
  const railGeo = wallRibbon(pts, RINK.boardHeight, RINK.boardHeight + 0.06, true, 0.09)
  const rail = new Mesh(railGeo, new MeshStandardMaterial({ color: 0x10214d, roughness: 0.4 }))
  group.add(rail)

  // ---- plexiglass above the boards
  const glassGeo = wallRibbon(pts, RINK.boardHeight + 0.06, RINK.boardHeight + 0.06 + RINK.glassHeight, true, 0, openAtBench)
  const glassMat = new MeshPhysicalNodeMaterial({
    color: 0xdfeaf2,
    transparent: true,
    opacity: 0.14,
    roughness: 0.05,
    metalness: 0,
    envMapIntensity: 1.6,
    side: DoubleSide,
    depthWrite: false,
  })
  // damped ringing around the last impact, strongest at the free upper edge
  const clock = uniform(0)
  const impact = uniform(new Vector4(0, 0, 0, -100)) // x, z, strength, time
  const age = clock.sub(impact.w)
  const away = positionGeometry.xz.sub(impact.xy)
  const ringing = exp(age.mul(-4.2)).mul(impact.z).mul(exp(away.dot(away).mul(-0.16))).mul(step(0, age))
  glassMat.positionNode = positionLocal.add(normalLocal.mul(sin(age.mul(46)).mul(ringing).mul(uv().y.mul(0.8).add(0.2)).mul(0.11)))
  glassMat.opacityNode = float(0.14).add(ringing.mul(0.14))
  const glass = new Mesh(glassGeo, glassMat)
  group.add(glass)

  // ---- glass stanchions
  const stanchionGeo = new BoxGeometry(0.06, RINK.glassHeight, 0.1)
  const stanchionMat = new MeshStandardMaterial({ color: 0x3a4048, roughness: 0.5, metalness: 0.6 })
  const posts = new InstancedMesh(stanchionGeo, stanchionMat, Math.ceil(pts.length / 6))
  const post = new Object3D()
  for (let i = 0; i < pts.length; i += 6) {
    const p = pts[i]!
    const next = pts[(i + 1) % pts.length]!
    post.scale.setScalar(openAtBench(p, next) ? 0 : 1)
    post.position.set(p.x, RINK.boardHeight + 0.06 + RINK.glassHeight / 2, p.z)
    post.rotation.y = -Math.atan2(next.z - p.z, next.x - p.x)
    post.updateMatrix()
    posts.setMatrixAt(i / 6, post.matrix)
  }
  group.add(posts)

  // ---- dark surround floor outside the boards
  const floorGeo = new ShapeGeometry(outerFloorShape())
  floorGeo.rotateX(-Math.PI / 2)
  // rubber arena flooring; ShapeGeometry UVs are in metres → 2.5 m tiles
  const floorMat = new MeshStandardMaterial({
    map: surfaceTexture('rubber_color', { srgb: true, repeat: [0.4, 0.4] }),
    normalMap: surfaceTexture('rubber_normal', { repeat: [0.4, 0.4] }),
    color: 0x6a7280,
    roughness: 0.85,
  })
  const floor = new Mesh(floorGeo, floorMat)
  floor.position.y = -0.01
  group.add(floor)

  return {
    group, iceMesh, setReflection, watch,
    shakeGlass(x, z, strength) {
      // a soft bump must not silence a hard one that is still ringing
      const left = impact.value.z * Math.exp(-4.2 * (clock.value - impact.value.w))
      if (strength > left) impact.value.set(x, z, Math.min(1, strength), clock.value)
    },
    setTime(seconds) { clock.value = seconds },
  }
}

// no glass in front of the players' benches
function openAtBench(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const x = Math.abs(a.x + b.x) / 2
  return a.z < 0 && b.z < 0 && Math.abs(a.z + RINK.halfWidth) < 0.01 && x > BENCH[0] && x < BENCH[1]
}

function roundedRectShape(): Shape {
  const hl = RINK.halfLength
  const hw = RINK.halfWidth
  const r = RINK.cornerRadius
  const s = new Shape()
  s.moveTo(-hl + r, -hw)
  s.lineTo(hl - r, -hw)
  s.absarc(hl - r, -hw + r, r, -Math.PI / 2, 0, false)
  s.lineTo(hl, hw - r)
  s.absarc(hl - r, hw - r, r, 0, Math.PI / 2, false)
  s.lineTo(-hl + r, hw)
  s.absarc(-hl + r, hw - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(-hl, -hw + r)
  s.absarc(-hl + r, -hw + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

function outerFloorShape(): Shape {
  const s = new Shape()
  const m = 40 // margin beyond the boards
  s.moveTo(-RINK.halfLength - m, -RINK.halfWidth - m)
  s.lineTo(RINK.halfLength + m, -RINK.halfWidth - m)
  s.lineTo(RINK.halfLength + m, RINK.halfWidth + m)
  s.lineTo(-RINK.halfLength - m, RINK.halfWidth + m)
  s.closePath()
  s.holes.push(roundedRectShape())
  return s
}

// ShapeGeometry UVs equal the shape's XY coords; remap them to [0,1]
// so the painted ice texture spans the whole sheet.
function remapShapeUVs(geo: BufferGeometry): void {
  const uv = geo.getAttribute('uv') as BufferAttribute
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) + RINK.halfLength) / RINK.length, (uv.getY(i) + RINK.halfWidth) / RINK.width)
  }
  uv.needsUpdate = true
}

// Builds a vertical ribbon along a closed polyline between heights y0..y1.
// faceInward flips winding/normals toward the rink. Optional `inset` pushes
// the ribbon slightly outward (for the top rail overhang).
function wallRibbon(
  pts: Array<{ x: number; z: number }>,
  y0: number,
  y1: number,
  faceInward: boolean,
  outset = 0,
  skip?: (a: { x: number; z: number }, b: { x: number; z: number }) => boolean,
): BufferGeometry {
  const n = pts.length
  const positions = new Float32Array((n + 1) * 2 * 3)
  const uvs = new Float32Array((n + 1) * 2 * 2)
  const indices: number[] = []

  // cumulative arclength for u
  let total = 0
  const arc: number[] = [0]
  for (let i = 1; i <= n; i++) {
    const a = pts[i % n]!
    const b = pts[i - 1]!
    total += Math.hypot(a.x - b.x, a.z - b.z)
    arc.push(total)
  }

  for (let i = 0; i <= n; i++) {
    const p = pts[i % n]!
    const prev = pts[(i - 1 + n) % n]!
    const next = pts[(i + 1) % n]!
    // outward direction approximated from the local tangent
    let ox = 0
    let oz = 0
    if (outset > 0) {
      const tx = next.x - prev.x
      const tz = next.z - prev.z
      const tl = Math.hypot(tx, tz) || 1
      ox = (tz / tl) * outset
      oz = (-tx / tl) * outset
    }
    // u follows the perimeter direction, which reads left-to-right from
    // inside the rink; one texture repeat spans BOARD_TILE metres of boards
    const u = (arc[i]! / total) * (total / BOARD_TILE)
    positions.set([p.x + ox, y0, p.z + oz], (i * 2 + 0) * 3)
    positions.set([p.x + ox, y1, p.z + oz], (i * 2 + 1) * 3)
    uvs.set([u, 0], (i * 2 + 0) * 2)
    uvs.set([u, 1], (i * 2 + 1) * 2)
    if (i < n && !skip?.(p, next)) {
      const a = i * 2
      // perimeterPoints() runs counter-clockwise seen from above, so the
      // (a, a+1, a+2) order faces OUT of the rink; inward needs the flip
      if (faceInward) indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
      else indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('uv', new BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// White dasher boards: yellow kickplate, a run of distinct sponsor panels
// and the black puck scuffs real boards collect along the bottom.
// One repeat spans BOARD_TILE metres.
function makeBoardsTexture(): CanvasTexture {
  const panels = 5
  const pw = 640 // px per panel (~3.2 m)
  const w = pw * panels
  const h = 224
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#f4f5f6'
  ctx.fillRect(0, 0, w, h)

  const ads: Array<{ text: string; bg: string; fg: string; style: 'block' | 'text' | 'stripe' }> = [
    { text: 'GLACIER', bg: '#0a3a7c', fg: '#ffffff', style: 'block' },
    { text: 'NORTHBANK', bg: '#f4f5f6', fg: '#7c1020', style: 'text' },
    { text: 'ICE PRO', bg: '#14181f', fg: '#f2c230', style: 'block' },
    { text: 'RINKSIDE', bg: '#0e5c38', fg: '#ffffff', style: 'stripe' },
    { text: 'POLAR AIR', bg: '#f4f5f6', fg: '#0a3a7c', style: 'text' },
  ]
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < panels; i++) {
    const ad = ads[i]!
    const x0 = i * pw
    const top = h * 0.14
    const ph = h * 0.6
    if (ad.style === 'block') {
      ctx.fillStyle = ad.bg
      ctx.fillRect(x0 + pw * 0.04, top, pw * 0.92, ph)
    } else if (ad.style === 'stripe') {
      ctx.fillStyle = ad.bg
      ctx.fillRect(x0 + pw * 0.04, top, pw * 0.92, ph)
      ctx.fillStyle = 'rgba(255,255,255,0.18)'
      for (let k = 0; k < 6; k++) ctx.fillRect(x0 + pw * (0.08 + k * 0.03), top, pw * 0.012, ph)
    }
    ctx.fillStyle = ad.fg
    ctx.font = `900 ${Math.round(h * (ad.style === 'text' ? 0.36 : 0.3))}px system-ui, Arial, sans-serif`
    ctx.fillText(ad.text, x0 + pw / 2, top + ph / 2 + 2, pw * 0.84)
  }

  // yellow kickplate at the ice edge (bottom of the ribbon: v=0)
  ctx.fillStyle = '#f2c230'
  ctx.fillRect(0, h * 0.86, w, h * 0.14)

  // puck marks: dark streaks concentrated low on the boards
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * w
    const y = h * (0.62 + Math.pow(Math.random(), 0.6) * 0.3)
    const len = 6 + Math.random() * 34
    ctx.strokeStyle = `rgba(20,20,24,${0.15 + Math.random() * 0.45})`
    ctx.lineWidth = 1.5 + Math.random() * 4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + len * (Math.random() < 0.5 ? -1 : 1), y + (Math.random() - 0.5) * 6)
    ctx.stroke()
  }
  // faint grime gradient toward the ice
  const grime = ctx.createLinearGradient(0, h * 0.55, 0, h * 0.86)
  grime.addColorStop(0, 'rgba(60,64,72,0)')
  grime.addColorStop(1, 'rgba(60,64,72,0.12)')
  ctx.fillStyle = grime
  ctx.fillRect(0, h * 0.55, w, h * 0.31)

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.anisotropy = 8
  return tex
}
