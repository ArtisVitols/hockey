import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'

export interface PlayerModels {
  skater: GLTF
  goalie: GLTF
  sticks: GLTF
}

export interface ArenaModels {
  crowd: GLTF
  props: GLTF
}

// Loads the Blender-built players and sticks (blender/build_players.py).
// Returns null on any failure so callers fall back to the procedural player.
export async function loadPlayerModel(): Promise<PlayerModels | null> {
  try {
    const loader = new GLTFLoader()
    const [skater, goalie, sticks] = await Promise.all(
      ['skater', 'goalie', 'sticks'].map(name => loader.loadAsync(`assets/models/${name}.glb`)))
    return { skater: skater!, goalie: goalie!, sticks: sticks! }
  } catch (err) {
    console.warn('[assets] player models failed to load, using procedural fallback', err)
    return null
  }
}

// Spectators and bench furniture (blender/build_arena.py). Without them the
// arena simply has empty seats.
export async function loadArenaModels(): Promise<ArenaModels | null> {
  try {
    const loader = new GLTFLoader()
    const [crowd, props] = await Promise.all(['crowd', 'props'].map(name => loader.loadAsync(`assets/models/${name}.glb`)))
    return { crowd: crowd!, props: props! }
  } catch (err) {
    console.warn('[assets] arena models failed to load, seats stay empty', err)
    return null
  }
}
