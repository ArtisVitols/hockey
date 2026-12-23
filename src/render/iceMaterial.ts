import { MeshPhysicalNodeMaterial } from 'three/webgpu'
import type { Camera, CanvasTexture, Object3D, Texture } from 'three'
import { RINK } from '../config'
import {
  mix,
  texture,
  uv,
  vec2,
  vec3,
  float,
  cameraPosition,
  positionWorld,
  normalWorld,
  reflector,
  textureBicubic,
  min,
  output,
  vec4,
} from 'three/tsl'
import { GLOW } from './postfx'

export interface IceMaterialResult {
  material: MeshPhysicalNodeMaterial
  // Must be added to the scene at the ice plane's position (y = 0).
  reflectionTarget: Object3D
  // resolution of the mirrored scene, 0 removes the extra render pass
  setReflection(scale: number): void
  // keeps NO_REFLECTION objects out of the mirrored view of this camera
  watch(camera: Camera): void
}

// Layered glossy ice: painted markings in the albedo, skate scratches
// modulating roughness, clearcoat sheen, and a real-time planar reflection
// blurred by local scratch roughness and faded by fresnel. `marks` adds the
// wear of the current period: red = blade cuts, green = loose snow.
export function createIceMaterial(paintTex: CanvasTexture, scratchTex: CanvasTexture, marks: Texture): IceMaterialResult {
  const reflection = reflector({ resolutionScale: 0.5, generateMipmaps: true, bounces: false })
  reflection.target.rotateX(-Math.PI / 2)

  const scratch = texture(scratchTex, uv().mul(vec2(14, 6))).r

  const wear = texture(marks, positionWorld.xz.div(vec2(RINK.length, RINK.width)).add(0.5))
  const cut = wear.r
  const snow = wear.g

  const material = new MeshPhysicalNodeMaterial()
  material.roughnessNode = scratch.remapClamp(0, 1, 0.06, 0.42).add(cut.mul(0.3)).add(snow.mul(0.5)).min(1)
  material.metalness = 0
  material.clearcoatNode = cut.mul(0.55).add(snow).oneMinus().clamp(0, 1)
  material.clearcoatRoughness = 0.07
  material.envMapIntensity = 1.2
  // Lamps mirrored in the ice are many times brighter than white. Their glow
  // would spread over the players in front of them.
  material.outputNode = vec4(min(output.rgb, GLOW - 0.02), output.a)

  // Grazing angles reflect strongly (fresnel), scuffed areas blur and dim.
  const viewDir = cameraPosition.sub(positionWorld).normalize()
  const fresnel = viewDir.dot(normalWorld).clamp(0, 1).oneMinus().pow(float(2.5))
  const glossMask = scratch.remapClamp(0, 1, 1, 0.5)
  const reflectivity = fresnel.mul(0.88).add(0.06).mul(glossMask)
    .mul(cut.mul(0.6).add(snow.mul(0.9)).oneMinus().clamp(0, 1))
  const blurred = textureBicubic(reflection, scratch.remapClamp(0, 1, 0.05, 0.5).add(cut.mul(0.25)))

  // Energy-conserving blend: at grazing angles the mirrored scene replaces
  // the diffuse paint instead of merely adding to it — dark boards and
  // players must visibly reflect in the white ice.
  // cuts are shallow grooves that shade the ice slightly blue; snow covers paint
  const paint = texture(paintTex).rgb
  const grooved = paint.mul(mix(vec3(1), vec3(0.62, 0.74, 0.84), cut.mul(0.7)))
  const surface = mix(grooved, vec3(0.9, 0.95, 1), snow.mul(0.85))
  const mirrored = blurred.rgb.mul(reflectivity)
  material.colorNode = surface.mul(reflectivity.oneMinus())
  material.emissiveNode = mirrored

  // `?ice=mirror` renders the raw reflection target (debug aid)
  if (new URLSearchParams(window.location.search).get('ice') === 'mirror') {
    material.colorNode = vec3(0)
    material.emissiveNode = reflection.rgb
  }

  const plain = reflectivity.mul(0.5).oneMinus()
  return {
    material,
    reflectionTarget: reflection.target,
    setReflection(scale) {
      const on = scale > 0
      if (on) reflection.reflector.resolutionScale = scale
      if (on === (material.emissiveNode !== null)) return
      material.colorNode = surface.mul(on ? reflectivity.oneMinus() : plain)
      material.emissiveNode = on ? mirrored : null
      material.needsUpdate = true
    },
    watch(camera) { reflection.reflector.getVirtualCamera(camera).layers.set(0) },
  }
}
