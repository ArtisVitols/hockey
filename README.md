# Hockey Night

A 3D ice hockey game that runs in the browser. Three.js (WebGPU with WebGL2 fallback), TypeScript, Vite — no game engine, custom physics and AI.

**Play:** https://artisvitols.github.io/hockey/

## Features

- Online match against a friend: send an invite link, paste the reply, play. The two browsers connect directly, without a game server
- Cup (three wins) and season (seven rounds, table, top scorers, play-offs), saved in the browser, with a trophy scene for the champions
- Eight clubs with their own colours, rosters and playing styles
- Show before the match with light beams and line-ups, commentator, three stars and the best goals at the end
- Players with different faces, beards, helmets and builds
- Goal light show, glass that shakes on hits, flags and camera flashes in the crowd, controller vibration
- Glossy NHL-broadcast-style ice with real-time planar reflections, skate cuts that stay for the whole period and snow from hard stops
- HDR arena lighting, ambient occlusion and colour grading
- Full seating bowl whose fans stand up for their own club, substitutes on the benches, penalty boxes, a referee and two linesmen, live scoreboard and LED ribbon
- Built-in speed test (Graphics settings) that compares quality levels on WebGPU and WebGL2 and gives one text to copy
- Graphics settings with a renderer choice (Auto, WebGPU, WebGL2), presets, single options and a GPU timer
- Regulation international (IIHF) rink — 61×30 m, rulebook ice markings, regulation goals and sticks
- Full arena: white dasher boards with sponsor panels, puck scuffs and yellow kickplate; thousands of instanced fans in home/away ends who jump to their feet on goals; real CC0 PBR surface textures (rubber floor, concrete bowl, jersey weave, wood sticks)
- Solid goal frames: skaters can't skate through the net, pucks only enter through the mouth, and a puck on top of the net is whistled dead
- Penalties with a delayed call, a player in the box, power plays and a penalty-killing formation (Standard rules)
- Slow-motion goal replays from two cameras, scorer and assist credit, team celebrations
- 5v5 regulation, timed faceoffs, delayed offside, icing, one 3v3 sudden-death overtime and alternating shootout rounds
- Wrist shots, charged slap shots, poke checks, body checks with knockdowns, dekes, pull-goalie
- Blender-built skaters and goalies in full equipment, with club jerseys, names and numbers, and three levels of detail
- Both hands hold the stick, the blade follows the puck, and wrist, snap, slap and backhand shots each have their own motion; skating strides, hockey stops, falls, get-ups and butterfly saves
- Team AI with real positional systems (attack triangle, d-zone box coverage, 1-2-2 forecheck, boards breakout) and three difficulties
- Targeted passing — passes lead the receiver, who runs to meet the puck and gets a soft-hands catch assist; mouse/gamepad passes snap to the teammate you point at
- 1 player, local 2 player (gamepad), or AI demo mode; two keyboard control schemes and gamepad
- Synthesized audio: goal horn, whistle, board hits, crowd
- In-menu **Controls Guide** with keyboard schematics and a gamepad diagram
- **Esc options menu** during play: three camera views (Broadcast, Close, Vertical NHL-style up-ice), each with its own distance slider, difficulty and control scheme — all adjustable live

## Controls

Two schemes, selectable in the menu (the **CONTROLS GUIDE** button in the main menu shows all of this in-game):

**Mouse aim** (default)

| Action | Input |
|---|---|
| Skate | WASD |
| Aim | Mouse |
| Slap shot | Hold + release left mouse (charge = power/lift) |
| Wrist shot | Tap left mouse |
| Pass | E or right mouse |
| Poke check | F |
| Body check | Space |
| Deke | Q |
| Sprint | Shift |

**Classic (NHL 09)** — context-sensitive action cluster

| Action | With puck | Without puck |
|---|---|---|
| Skate | Arrow keys | Arrow keys |
| S | Pass (auto-target) | Switch player |
| D | Wrist shot (auto-aim) | Poke check |
| Space / W | Slap shot (hold to charge) | Body check |
| A | Deke | — |
| E / Shift | Sprint | Sprint |

Both schemes: **F9** pull goalie (F10 for P2 in 2-player), **Esc** options menu (pause, camera view, difficulty, controls). The camera choice and its distance are remembered between sessions. Under the Vertical camera, movement keys are screen-relative (up = up-ice).

Gamepad (player 1 in one-player modes, beside keyboard and mouse; player 2 in 2-player): left stick skate, right stick aim, RT/A shoot, LB/X pass, L3/LT sprint, B poke, B with D-pad left/right deke, R3 check, RB track puck, Y switch.

## Play online

1. Both players choose their club as home side and their own controls. Period length, rules and difficulty come from the host.
2. The host selects **PLAY ONLINE → INVITE A FRIEND** and sends the link in any chat.
3. The friend opens it, selects **MAKE MY REPLY** and sends the reply code back.
4. The host pastes the reply and selects **CONNECT**. The match starts for both.

The host's computer runs the match, so the guest's controls arrive with the delay of the connection. Either player can pause. Goal replays and the show before the match are off online. Invite and reply contain the internet address of the sender: give them only to the person you play with. There is no relay server, so some mobile, school and company networks cannot connect. A public STUN server (Google) is asked for the own address when an invite or reply is made.

## Development

```bash
npm ci
npm run dev        # dev server at localhost:5173
npm test           # unit tests: rules, faceoffs, targeting, net physics (vitest)
npm run typecheck
npm run build      # production build to dist/
```

Headless verification (needs playwright-core chromium; dev server running):

```bash
node tools/screenshot.mjs "http://localhost:5173/?webgl=1&frames=10" out.png
node tools/drive.mjs          # e2e mouse scheme: skate → possess → score → faceoff reset
node tools/classic-drive.mjs  # e2e classic scheme: arrows, wrist shot, switch, pull goalie
node tools/soak.mjs 5         # AI-vs-AI soak for N sim-minutes
node tools/passrate.mjs       # AI-vs-AI pass completion rate
node tools/pausecam.mjs       # pause menu + camera-view input remap
```

For the full local browser gate stop the development server, install the locked browser with `./node_modules/.bin/playwright-core install chromium`, then run `node tools/check-smoke.mjs`, `node tools/preview.mjs` after building, and `node tools/run-smoke.mjs`. Preserve failing logs and seed numbers. See [TESTING.md](TESTING.md) for extended cohorts and hardware checks.

URL params: `?webgl=1` force WebGL2 · `?renderer=webgpu` force WebGPU · `?menu=0` skip menu · `?ai=1` AI demo · `?controls=classic` classic scheme · `?camview=broadcast|close|vertical` camera view · `?cam=x,y,z` debug orbit camera · `?frames=N` stop after N frames · `?difficulty=easy|medium|hard` · `?period=seconds`

## Credits

Surface textures from [ambientCG](https://ambientcg.com) (CC0) — see `public/assets/textures/CREDITS.md`. Player bodies: MakeHuman base mesh (CC0); hockey equipment is generated by `blender/build_players.py`, spectators and benches by `blender/build_arena.py`. See `public/assets/models/CREDITS.md`.

Deployment: every push to `main` builds and publishes to GitHub Pages via `.github/workflows/deploy.yml`.

## Exhibition update

Pick two different clubs. Each has a playing style, shown under the choice, that changes pace, shooting, passing, hitting and its goalie a little. Standard enforces offside, icing and penalties. Arcade skips all three. A minor lasts a sixth of a period, 30 seconds in a three-minute period. Body checks away from the puck, hits from behind and stick checks close to a carrier's body risk a penalty. Any key, click or controller button skips a goal replay; the Goal replays switch turns them off. Open Gameplay & audio to adjust master, crowd, music and effect volumes. Open Graphics settings, also in the pause menu, to choose the renderer and single effects or select Auto, Low, Medium, High or Ultra quality. Ultra draws 25% more resolution in each direction with finer shadows, reflections and players; Auto stops at High. These settings and the matchup are saved in this browser.

- Tap F just before the puck drops for a better chance at the draw. Player two uses the pass button. Early taps use up the attempt.
- R switches skaters without possession. Classic also supports S, and player two can use Y.
- Release a shot during the last 0.32 seconds of a targeted pass to queue a one-timer. The receiver must actually collect the pass.
- A green ring signals control of the puck. A thin dark marker follows a loose puck.
- Escape opens live settings, restart and exit. The final screen keeps the match totals visible until you select Rematch or Main Menu. Shots count attempts, completed passes count targeted receptions, and control time excludes loose pucks.

For an extended simulation run, use `VITE_GAMES=30 npm test -- --reporter=verbose --silent=false` on Linux or macOS. This plays 30 seeded games per difficulty with 30-second periods and overtime. With the development server running, `node tools/exhibition.mjs` checks team selection, restart, game completion and rematch in Chromium.

### Draws, protection and practice

Press **F** just before the puck drops. Hold a lateral direction to sweep it toward that wing. A neutral win gives your center a pickup advantage. P2 uses the pass button for draws. Hold **C** or **RB** to track the puck or shield it in traffic. Release movement to allow automatic switching during pursuit. F9 and F10 trade a goalie for an extra skater during regulation.

Select a practice drill in the menu. **T** restores the current setup and **N** advances to the next of ten mirrored shooting lanes. The guarded slot uses the live goalie. In practice the right stick aims from the puck and RT or A releases a shot. Press Escape to return through the pause menu.

Hold **B** during a targeted pass to bank off the nearer long board or **V** to lift the pass over sticks. On a controller hold D-pad left or up respectively. Bank routes that would strike a rounded corner fall back to a direct pass.

Hold **X** for a snap shot or **Z** for a backhand while shooting. On pad hold D-pad right or down. A backhand draws the stick across the body and needs more preparation than a wrist shot. Queue a shot within 0.32 s before the intended reception for a one-timer. Shot stabilization halves extra aim spread from skating speed, pressure and body angle.

### Match and recovery guide

For exhibition select one player against the CPU or two players with a standard gamepad for the away side. Choose Easy, Medium or Hard and 1, 3 or 5 minutes per period. Watch AI Demo gives both teams to the computer. Choose Training for free skate, open net, guarded slot, breakaway or passing. Shootout starts a standalone contest against the CPU. Each side gets up to three attempts with an early clinch, then paired sudden death. In exhibition a shootout win adds one deciding goal after a tied overtime.

In Standard, retreat across the attacking blue line when prompted to tag up. Touching the puck too early stops play. An empty net gives you a sixth skater. Press the same goalie key again to restore coverage. Overtime uses three skaters per side.

Use Tab and Enter or the D-pad and A to navigate. Left and right adjust selections and ranges. B returns from the controls guide or cancels confirmation. Start pauses play. In Gameplay & audio, select a default key and activate its binding to change it. When a new key is already assigned, the two commands swap. Dead zone filters stick drift and sensitivity adjusts movement. High contrast emphasizes the puck and reduced motion limits camera effects. Settings use browser storage.

If a controller disconnects, reconnect it, release the buttons and triggers, then press again. If controls are misassigned, remap them in settings. Clearing site data resets all local preferences. WebGPU needs an https:// or localhost address; Graphics settings shows why it is not in use. If startup stalls, reload with `?webgl=1` and try Low quality. A failed player model load uses the procedural rig. Click a control to enable browser audio. The hosted version can differ from this working tree.

The sweater graphics, stick and rink effects and Web Audio score are generated by project code. No new external art or sound files are required.
