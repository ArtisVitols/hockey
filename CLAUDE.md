# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Browser-based 3D ice hockey game (5v5, IIHF rink) built on Three.js's WebGPU renderer with automatic WebGL2 fallback. No game engine, no physics library — custom fixed-timestep sim, custom AI, procedurally built players and arena, WebAudio-synthesized sound. Deployed to GitHub Pages at https://artisvitols.github.io/hockey/ by a GitHub Actions workflow on every push to `main`.

## Environment quirks (read first)

- **Node** comes from nvm (v24) and is on PATH in normal shells. If it is missing, use
  `export PATH="$HOME/.local/opt/node-v22.17.0-linux-x64/bin:$PATH"`.
- **TypeScript is pinned to 5.9.** TS 7's native compiler OOMs on this 8 GB machine against `@types/three` (7+ GB RSS, exit 137). Do not upgrade it.
- Headless Chromium (playwright-core, binary at `~/.cache/ms-playwright/chromium-1228`) renders via swiftshader at ~2 fps, so **never verify gameplay with wall-clock waits** — use the `window.__game.advance(seconds)` sim fast-forward hook. Headless WebGPU initializes but screenshots come out blank; pass `?webgl=1` for visual checks (the TSL node materials compile identically on both backends).
- Two more swiftshader traps (both hit while testing DOM overlays): **CSS transitions never advance** under the starved animation clock — an element can have its `hidden` class removed yet composite at opacity 0 forever; inject `transition: none` before screenshotting. And **`page.screenshot()` times out** waiting for frame stability — capture via a raw CDP `Page.captureScreenshot` instead (see `tools/pausecam.mjs` for both).

## Commands

```bash
npm run dev        # Vite dev server on :5173
npm run build      # tsc --noEmit && vite build → dist/
npm test           # vitest run (pure-logic tests: rules, faceoffs, targeting)
npx vitest run src/game/rules.test.ts   # single test file
npm run typecheck
```

Headless verification (dev server must be running):

```bash
node tools/screenshot.mjs "http://localhost:5173/?webgl=1&frames=10&menu=0" out.png [w] [h]
node tools/drive.mjs          # e2e mouse scheme: skate → possess → score → faceoff reset
node tools/classic-drive.mjs  # e2e classic scheme: arrows, wrist shot, switch, pull goalie
node tools/soak.mjs 5         # AI-vs-AI for N sim-minutes; checks errors/clumping/scoring
node tools/passrate.mjs       # AI-vs-AI pass completion % (+ intercepted/missed breakdown)
JOBS=3 node tools/run-smoke.mjs  # all browser checks in parallel (starts its own server on :5173)
node tools/pausecam.mjs       # pause menu, camera views, vertical-cam input remap
```

The e2e tools race a live AI sim (faceoff coin-flips, stoppages), so individual assertions occasionally fail on unlucky runs; rerun before treating a failure as real.

Debug/test URL params: `?webgl=1` force WebGL2 · `?renderer=webgpu` force WebGPU · `?menu=0` skip menu into 1P · `?ai=1` AI-vs-AI demo · `?controls=classic` classic scheme · `?camview=broadcast|close|vertical` follow-camera view · `?cam=x,y,z` orbit camera at position · `?frames=N` stop render loop after N frames (screenshots) · `?nodraw` (dev server) no drawing at all, for tests of logic only · `?period=seconds` · `?difficulty=easy|medium|hard`.

## Architecture

**Sim/render split (load-bearing rule):** `src/physics/`, `src/game/`, and `src/ai/` never import from `src/render/` or touch scene objects beyond `three` math types. The sim owns state; `src/players/` and `src/render/` consume it. This keeps rules/AI unit-testable in Node and makes the fixed-timestep split work.

**Loop structure** (`src/core/engine.ts`, wired in `src/main.ts`): the render loop runs at display rate; `Engine.advance` steps the sim at a fixed 120 Hz with an accumulator and returns an interpolation alpha. Every dynamic body keeps `prevPos`/`pos`; visuals lerp between them. `main.ts` builds one `stepSim(dt)` (brains → world → match) and one `updateP1(dt)` (input → triggers → world actions) shared by the render loop **and** the `window.__game.advance()` test hook — if you add per-frame game logic, put it in one of those two functions or headless tests won't exercise it.

**AI** (`src/ai/`): a tactical layer (`positioning.ts`, pure/unit-tested) classifies each team into offense/breakout/advance/defense/forecheck/neutral and maps role→system position (attack triangle with D at the points, d-zone coverage with wingers on the points + net-front D, 1-2-2 forecheck with pinching D, boards breakout). `teamBrain.ts` consumes it with a **sticky state** (loose-puck flickers during pass flights must not yo-yo the formation; possession gains and defense switch instantly), a role-aware chaser policy (D only pressure low in their own zone), and rate-limited poke attempts (a per-skater timer — anything keyed to the 0.8 s world cooldown alone fires every expiry at 120 Hz and shreds all possession). Carrier decisions in `skaterBrain.ts` are role/zone-aware (slot shots gated so cycles develop, D point shots need a lane, breakout outlet passes). Pass physics matter to AI quality: pass speed scales with distance and pickup tolerates ≤19 m/s relative speed — with a fixed 16 m/s pass vs a 14 m/s pickup gate, every pass was uncatchable and the game degenerated into scrambles. Passes are targeted: `world.passTo(passer, receiver)` solves the intercept iteratively (flight time ↔ receiver lead), sets `world.passTarget` so the receiver runs a route (`teamBrain.ts`) and gets a catch assist (wider pickup range/speed gate + priority in `possession.ts`); human passes snap to the teammate in a ~35° aim cone (`coneReceiver` in `main.ts`), falling back to an untargeted dump `world.pass()` toward empty ice. `tools/soak.mjs` measures formation discipline statistically (D-at-points during established zones, D-caught-deep, winger point coverage) via the `__game.formation()` hook; `tools/passrate.mjs` measures pass completion via `__game.passStats()` (healthy is ~80%+ with interceptions, not misses, as the dominant failure).

**Input contract** (`src/input/intent.ts`): humans and AI both drive skaters through the same mutable `PlayerIntent` object registered in `world.intents`. Control switching (`src/input/switching.ts`) re-points which body holds the human's intent object; the human-controlled skater must be passed as `excluded` to its team's `TeamBrain.update` each step or the AI will fight the player. Two P1 schemes exist (`keyboardMouse.ts`, `classicKeyboard.ts`); the classic scheme has no cursor, so aim points are resolved at fire time in `main.ts` via `src/ai/targeting.ts` (auto shot corner, most-open-teammate pass). Keyboard/stick movement is **screen-space**: the follow camera (`followCamera.ts`) has three modes (broadcast/close/vertical — selectable in the Esc pause menu, persisted to localStorage), and under the rotated `vertical` view `main.ts` rotates move intents by `follow.viewYaw(match.defendsOf(0))` after each input update (the gamepad rotates internally via its `viewYaw` field). Mouse aim needs no remap — it raycasts through the camera. The camera never rises above `CEILING` (just below the lamps): from there `frame()` slides it back and widens the lens, so always read `camera.fov` live.

**Game flow** (`src/game/match.ts`): a phase FSM — `faceoff_setup → faceoff → play → goal/stoppage → …` — owns clock, score, periods (sides swap each period via `defendsOf`/`attackDirOf`; always derive directions from these, never from `TEAMS[i].defends` directly). `src/game/rules.ts` watches puck line-crossings during `play` for offside/icing using `world.lastTouchTeam/lastTouchX` attribution. The world fires `onGoal`; the match validates phase and drives everything else through its `onEvent` callback (HUD banners, horn, goal lights).

**Physics** (`src/physics/`): skaters are kinematic carve-model controllers (`skaterBody.ts` — turn rate falls with speed), the puck is 2.5D (`puck.ts` — y-axis for lifted shots), and all collision geometry is analytic: rounded-rect boards SDF (`geometry.ts`), goal-post circles, goalie blocker circles (`world.blockers`), and solid goal frames — skaters (not goalies) are pushed out of the net box (`collideCircleWithNets`), and the puck only enters the net through the mouth (side/top/back netting are solid both ways; a puck resting on top triggers a `'net'` stoppage in `rules.ts`). Possession is a stick-point leash (`possession.ts`) with random tie-breaks so faceoffs are fair — pickup order must never depend on `world.skaters` insertion order (team 0 is inserted first). Action mechanics (wrist shot, poke, body check + stun, deke) live on `World` with per-skater cooldowns on `SkaterBody`.

**Rink dimensions** (`src/config.ts`): everything — ice texture painting, faceoff lineups, rules lines, goalie positioning, crowd placement — derives from `RINK`/`GOAL` constants (currently IIHF 61×30 m). Never hardcode coordinates like the goal-line x in gameplay code or tests; reference the config (tests learned this the hard way when the rink changed size).

**Rendering** (`src/render/`, `src/arena/`): all materials are TSL node materials from `three/webgpu` so one codebase compiles to WGSL and GLSL — don't import WebGL-only `examples/jsm` classes (use `three/addons/tsl/...` equivalents). The signature glossy ice (`iceMaterial.ts`) layers a canvas-painted marking texture (`icePainter.ts`), scratch-modulated roughness, clearcoat, and a real-time planar `reflector()` blended by fresnel — the reflection *replaces* diffuse at grazing angles (energy-conserving mix); a purely additive blend disappears against white ice. Arena markings/branding (ice markings, board ads, net mesh, scratch maps, environment) are generated on canvases at startup; real-world surface detail comes from small CC0 ambientCG JPGs in `public/assets/textures/` (credits in `CREDITS.md` there), loaded fire-and-forget via `surfaceTexture()` (`src/core/textures.ts`) so a missing file only loses detail. `wallRibbon()` (boards/rail/glass) relies on `perimeterPoints()` being counter-clockwise from above — the inward-facing winding is `(a, a+2, a+1)`; getting this backwards culls the boards and they render as dark slabs. `seating.ts` lays out seats and stairs around the whole rink; the bowl, wall and LED ribbon in `crowd.ts` are strips swept along `perimeterPoints(..., outset)`.

**Speed test** (`src/ui/speedTest.ts`): runs an AI match at `?speedtest` with fixed settings held in memory, reloading once per renderer. Progress is in sessionStorage, saved player settings are never written. `game` in the result is the main-thread time per frame: dips that do not show there come from outside the game's code.

**Penalties**: `World.onFoul` reports fouls, `Match.foul` holds them as a delayed call until the offending team controls the puck, and `match.penalties` is the only record of who sits. `GameSession.refreshLines()` rebuilds `teams`, `match.roles` and `world.skaters` from penalties and pulled goalies, so nothing else may edit those lists. A line can have 3 to 6 skaters: look jobs up in `match.roles`, never by index.

**Clubs and competitions**: `src/game/clubs.ts` holds the eight clubs with roster and style; `node tools/clubs.mjs 3 100` plays a round robin and prints win rates, run it after changing a style. `src/game/season.ts` is the pure logic of cup and season (saved as `hockey.competition`), `src/ui/season.ts` its page.

**Scenes** (`src/render/show.ts`): the entrance and the trophy scene move stand-in bodies like a replay, the simulation waits. `__game.show(scene, seconds)` drives them in tests. Objects that are hidden until then belong in `staged` in `main.ts`, or their shaders stall the first frame.

**Online** (`src/net/`): the host simulates, the guest never steps the world. `protocol.ts` turns the match into a 60 Hz picture (`writeFrame`/`showFrame`) and one-time events, `mirror.ts` smooths uneven packets, `link.ts` is the WebRTC connection. New state that the guest must see goes into the frame; new hooks of world, puck, match or session need a `relay()` line in `main.ts`. In `main.ts` `me` is the team of this computer's player: never assume 0 in input or camera code. Every message is validated because the other side may run changed code. Raise `PROTOCOL` when a message changes.

**Player looks**: `skater.glb` holds eight heads, two helmets and two jerseys as separate meshes. `glbPlayer.ts` stacks heads and helmets into the kit mesh, and `src/players/looks.ts` picks by club and person, so a look costs no draw call. The head list must match `HEADS` in `blender/build_players.py`.

**Replays** (`src/render/replay.ts`): `ReplayRecorder` stores poses and animation triggers at 60 Hz since the last faceoff, `ReplayDirector` plays them on stand-in bodies. The simulation is not stepped meanwhile and never rewound. New animation triggers must go through `act()` in `main.ts` or replays will miss them.

**Balance**: `node tools/balance.mjs [matches] [periodSeconds] [tiers]` plays AI matches on three threads and prints goals, save rates and shot origins. Goalie skill per difficulty is `keeper` in `DIFFICULTIES`. After changing it, also run `tools/run-smoke.mjs training`: its guarded drill shows whether people can still score; change levels through `session.setDifficulty()`.

**Arena models**: `blender/build_arena.py` writes `crowd.glb` (three spectators, near and far) and `props.glb` (benches, penalty boxes). Each spectator vertex has a seated and a cheering position plus a part number; one shader blends, colours and places every person, and `crowd.setExcitement(level, team)` raises one club's fans. Instance data is a single interleaved buffer because WebGPU allows eight vertex buffers. Constants marked CROWD and PROPS are mirrored in `crowd.ts` and `benches.ts`. Substitutes (`benches.ts`) are the skater model posed and baked into one mesh per club. Officials (`officials.ts`) are scenery with their own `SkaterBody` objects: never add them to `world`. `scoreboard.ts` redraws the cube and ribbon only when their content changes. A missing model file leaves seats or benches empty and play unaffected.

**Graphics settings** (`src/render/graphics.ts`, dialog in `src/ui/graphics.ts`): `profiles` in `quality.ts` are the presets, `resolveProfile()` puts the player's own choices on top, and `applyGraphics()` in `main.ts` is the only place that applies them. The first frame after a change goes through `drawEverything()`, which builds the shaders of hidden and off-screen objects so that they do not stall the match later (skipped with `?manualClock` and `?frames`). A new shadow size replaces the key light (`resizeShadow()`): resizing a shadow map in use leaves WebGPU with a black screen. `tools/webgpu-quality.mjs` guards this. Add a new effect to `Profile` and `choices` together. The renderer choice needs a reload; `?webgl=1` and `?renderer=webgpu|webgl2|auto` override it. Auto uses WebGPU only with a hardware driver. A lost device or context ends in `graphicsFailure()`, never in a blank canvas.

**Ice wear** (`iceMarks.ts`, `iceEffects.ts`, `snowSpray.ts`): skates stamp into one render texture (red = cuts, green = snow) that `iceMaterial.ts` reads; it is wiped only on restart and at period start. Snow flakes are launched once from the CPU and their flight is computed in the vertex shader. Objects that lie on the ice belong on the `NO_REFLECTION` layer.

**Post effects** (`postfx.ts`): scene, ambient occlusion, bloom, tone mapping and grade, SMAA. The chain is rebuilt only when an option changes. Low with MSAA renders straight to the canvas.

**Software WebGPU works in headless Chromium** with `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader --enable-features=Vulkan --use-vulkan=swiftshader`. Without the Vulkan pair the canvas surface fails and the device is lost. `tools/capture.mjs` uses it for arena shots (`gpu=webgpu`) and for the faster effects lab (`lab=1`, `/tools/fxlab/`; add `arena=1` for stands, benches and officials). It proves correctness, not speed.

**Players** (`src/players/`): skater, goalie and sticks are generated by `blender/build_players.py` (CC0 MakeHuman body + scripted equipment) into `public/assets/models/*.glb`. Never edit the GLBs by hand: change the script and run `blender/build.sh` (~10 s). Meshes are named `L{0,1,2}_{jersey,kit,glass}`: three levels of detail on one skeleton, switched by `PlayerVisual.setDistance()`. `kit.ts` paints both textures per player (jersey sewing pattern, palette with face and sock stripes); its layout constants must match the ones marked KIT in the Blender script. `proceduralPlayer.ts` + `uniform.ts` remain the automatic fallback when a GLB fails to load. Club changes go through `PlayerVisual.setClub()`.

Animations are code-authored in `hockeyClips.ts` as **character-space deltas** composed through each rig's captured rest pose (`rigMap.ts`), so one source drives both rigs. Leg splay sign: + about X spreads *left* limbs, − spreads right. After the mixer, `IceContact` (`glbPlayer.ts`) puts the lowest skate/knee/hip on the ice and levels supporting blades, then `playerVisual.holdStick()` places the blade (`stickMotion.ts` strokes, or the real puck while in possession) and `ik.ts` solves both arms onto the shaft. Arm keys in clips therefore only matter for the fallback rig. All of this is visual only. Players shoot right-handed: left hand on the butt end.

Review models with `node tools/viewer/shoot.mjs outDir name='poses=idle,slap:0.2,goalie&view=three'` against a dev server (~6 s per image) or open `/tools/viewer/` in a browser. The arena's 2048 px environment map takes ~25 s to filter on SwiftShader; `manualClock` pages and the viewer use a 256 px copy.

**Test hook**: `main.ts` exposes `window.__game` (player/puck/goalie positions, possession, match state, `advance`, `shoot`, `spread`, `p1move`). The headless tools depend on it — keep it working when refactoring `main.ts`. `advance()` no-ops while the Esc pause menu is open (it mirrors the real loop's `paused` gate), so a test that presses Escape must resume before fast-forwarding.

## Deployment

Push to `main` → `.github/workflows/deploy.yml` builds and publishes to GitHub Pages. Vite uses `base: './'` (relative asset paths) — required for the `/hockey/` subpath. Verify the live site after deploy with `tools/screenshot.mjs` against the production URL.
