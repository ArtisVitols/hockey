import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three'

// Real-world PBR surface maps (CC0, ambientCG — see public/assets/textures/
// CREDITS.md). Loads are fire-and-forget: the returned texture is bound to
// materials immediately and fills in when the image arrives, so a missing
// file only loses surface detail, never the scene.
const loader = new TextureLoader()
const cache = new Map<string, Texture>()

export interface TexOptions {
  srgb?: boolean // color maps; data maps (normal/roughness) stay linear
  repeat?: [number, number]
  flipY?: boolean // false for maps laid out for glTF UVs
}

export function surfaceTexture(name: string, opts: TexOptions = {}): Texture {
  const key = `${name}|${opts.srgb ? 1 : 0}|${opts.repeat?.join(',') ?? ''}|${opts.flipY ?? true}`
  const hit = cache.get(key)
  if (hit) return hit
  const tex = loader.load(`assets/textures/${name}.jpg`, undefined, undefined, (err) =>
    console.warn(`[textures] ${name} failed to load`, err),
  )
  tex.wrapS = tex.wrapT = RepeatWrapping
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1])
  if (opts.flipY === false) tex.flipY = false
  if (opts.srgb) tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  cache.set(key, tex)
  return tex
}
