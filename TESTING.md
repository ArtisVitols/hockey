# Verification handbook

Use with [GOALS.md](GOALS.md) and [QUALITY.md](QUALITY.md). T1 lists existing commands. T2–T8 include proposed fixtures and instrumentation to build with their owning tasks. A procedure described here is not evidence that it exists or passed. Mark unavailable checks UNVERIFIED in [PROGRESS.md](PROGRESS.md).

## T1 — Baseline and regression

Record commit, staged and unstaged diff identity, untracked source hashes, OS, Node, browser, GPU, backend, settings and seed. Use Node 22 as in CI or record the local version. Check CLAUDE.md if Node is missing. In a clean checkout install with `npm ci`. Avoid reinstalling a working shared environment.

```bash
node -v
npm ls --depth=0
npm run typecheck
npm test
npm run build
git diff --check
./node_modules/.bin/playwright-core install chromium
node tools/check-smoke.mjs
node tools/preview.mjs
node tools/run-smoke.mjs
```

Preview serves the production build at /showcase/ on port 5193. The serial smoke runner owns localhost port 5173. For individual development checks instead start `npm run dev -- --host localhost --strictPort` and use another terminal.

```bash
node tools/audio.mjs
node tools/navigation.mjs
node tools/modes.mjs
node tools/exhibition.mjs
node tools/training.mjs
node tools/drive.mjs
node tools/classic-drive.mjs
node tools/pausecam.mjs
node tools/passrate.mjs
node tools/soak.mjs 5
```

Run browser tools serially. The smoke helper resolves the Chromium executable through the locked Playwright package. Missing browser is a blocked check. Before A1 inspect every line for FAIL, warnings, exceptions and page errors even on exit 0. Preserve stdout, stderr and the exact seed. After A1 assert process failure for a forced false check and synthetic page error in disposable tests. Confirm no deploy step runs on failure without publishing anything.

Use WebGL2 via `?webgl=1` for SwiftShader. Use `window.__game.advance(seconds)` for gameplay checks and actual elapsed times for performance. Manual advance polls gameplay adapters each tick. Menu navigation uses the render loop. Repeat controller cases through the real loop. Use CDP Page.captureScreenshot if screenshot waits stall. Disable CSS transitions only for diagnostic captures and separately verify live transitions. Run the production preview under a nested URL for asset paths. Reject missing assets, runtime errors and unexplained test or bundle regressions.

## T2 — Clock, replay and lifecycle

Build a headless fixture around the same session step used in production. Record tick-indexed input edges, fixed seed, positions, velocities, ownership, cooldowns, AI assignments, random state, phase, score, clock and events. Hash stable ordered simulation state after each tick, excluding wall time and presentation. Compare repeats on the same runtime and log the first divergent tick. Include 10 FPS as a diagnostic and 15/30/60/120 as gates, plus one 200 ms hitch and hide/resume. Count actual steps and dropped time. Reproduce the old 10 s frame clamp before fixing it.

Use hand-authored expected event sequences. Count a targeted completion only for the intended teammate. Record other recoveries separately. Separate attempts, blocks, misses, shots on goal, saves, goals and own goals. For normal scorer fixtures shots on goal equal goals plus saves. Reconcile all team totals with HUD, final screen and diagnostics. Test restart in each phase, pause during pending callbacks and rematch with identical settings. Verify no pre-restart event arrives in the new session.

## T3 — Movement, input and contact

Mirror every drill across both ends and all three cameras. Feed identical commands through WASD/mouse, Classic, emulated standard pad and AI. Repeat with physical hardware for release. Sample position, heading, speed, stick point, selected body, charge and action count each tick. Test idle, diagonal normalization, partial stick, sprint, stop, reversal, deke, poke, check, backskate, pivot, equal-distance switches and manual pin expiry. Exercise a tap entirely between frames, buffer boundary ±1 tick, blur, pause, disconnect while charging and reconnection. Verify screen-up after side swaps.

Use seeds 1–1000 for randomized contact and equal-skill draw trials. Alternate insertion order and sides. Log penetration, speed and recovery time. Include simultaneous contacts, board pinning, net corners, stunned pickup attempts and both directions of protection. Compare identical approach paths with and without protection. Test draws at 0.23, 0.21 and 0.05 s before drop, repeated input, no input and deliberately tied commands. Verify the actual configured window if changed.

## T4 — Puck, shooting and goalkeeper

Sweep each integer speed from 1 through 45 m/s plus 0.1, 0.25 and 0.5 m/s near the line. Use 0°, 30°, 60° and near-tangent trajectories, both goals, ground level, pad height, shoulder height and just above/below the bar. Offset start by 0, ¼, ½ and ¾ of one tick of travel. Compare first contact to analytic segment/shape intersections. Require full-puck crossing through the mouth exactly once. Include partial crossing, retreat, behind-net entry, crossbar, stranded puck and goal simultaneous with clock expiry.

Place goalie at (25.6,0) and puck at (19,3) in rink x,z metres. Compare desired puck bearing to post-physics heading each tick for 2 s and mirror. Shoot from 2, 4, 8 and 14 m at center, near/far corners and outside frame. Test stationary and moving keeper, uncovered and screened release, consecutive lateral passes, rebound, cover and pull. Compare contact regions to rendered poses.

For C2 use seeds 1–100 and hold target, charge and distance fixed while varying one factor. Record aim error at goal plane, release tick and speed. For C3 log receiver, legal projected endpoint, height, contacts and actual owner. For C4 freeze ten opportunity layouts before tuning. Score via real keys, pointer or pad events, never direct shoot hooks. Record attempts, giveaways, saves and goals separately. Keep the live-opponent smoke test as a distinct check.

## T5 — Tactical and rules cohorts

Existing extended test on Linux/macOS:

```bash
VITE_GAMES=100 VITE_BALANCE=1 npm test -- league difficulty --reporter=verbose --silent=false
VITE_GAMES=10 VITE_PERIOD=180 npm test -- league --reporter=verbose --silent=false
npm test -- entry routes coverage --reporter=verbose --silent=false
```

The first command runs short same-tier and side-swapped games. The second runs the default length. The third runs entry and tactical fixtures. Check logs against the thresholds below. If timeouts require batching, add a seed offset and prove ranges do not overlap. Keep unfinished matches as failures.

- Recreate the audit in a regulation-only harness. Medium, seeds 1–10, three 60 s periods, identical initial state in Standard and Arcade. Use league.test.ts seed generator and team seeds 37 × seed + team index. Stop on third period end. Count live crossings when last-touch team direction times previous puck x ≤8.83 and current value >8.83. Count each eventual offside whistle once against its entry, including delayed cases. Record passes, carries, legal entries, shots and goals. Standard must have ≤33 whistles and <15% whistles per entry with ≥150 observed entries. Zero Arcade offside and icing. Reject bypassed rules using explicit illegal-entry fixtures.
- Run 100 unique seeds per tier with 30 s periods and a 600 s simulation cap per game. Require every match finished, finite state throughout and ≥75% intended completions per tier over ≥500 attempts. Report goals, attempts, saves, hits, loose versus pass flight time, entry outcomes, stoppages and OT distribution. Include ten full default-length games per tier before release.
- For D5 run 50 seeds twice swapping Hard and Easy sides. Compare win count, reaction interval from stimulus to command, skating limits and physical caps. Freeze 20 labeled cases per tactical scenario. Evaluate assignments after 0.7 s of stable possession. Record recovery and threat distances. Compare tied, trailing and leading variants with identical geometry.
- Check mirrored icing, legal entry, tag-up, goalie freeze, draw, side swaps, pulls and extra attacker. Test regulation winner, OT winner and scoreless OT. Default shootout uses three attempts each, early mathematical clinch, then equal-attempt sudden death. Shootout attempts stay separate from regulation totals. No fixed shootout length is guaranteed.

## T6 — Navigation and modes

Exercise all twelve ordered distinct club pairs, both presets, three difficulties, all durations, three cameras and each supported mode at least once. Cover both teams, kiosk demo, keyboard-only, mouse and physical pad. Test 360×800 menu overflow, 1280×720 and 1920×1080. Tab focus must stay in the active overlay. Check cancel, pause, resume, F9/F10, restart, final, rematch, exit and reload. Inject invalid stored preferences in an isolated browser context. Verify no hidden controls activate. Compare clock, uniforms, labels, score and settings to fixture data. Check every exposed action has an observable outcome.

## T7 — Graphics and audio

Capture the same seeded sequence on real WebGPU and WebGL2 hardware, with forced model failure in a separate run. Record at 60 FPS and compare tick-stamped release, hit, save, net and celebration frames. For F4 project puck and player positions to normalized screen coordinates every live frame. Inner 90% means both coordinates in [0.05,0.95]. Report each view and aspect separately. Test both attack directions and camera changes. Inspect captures for missing geometry, broken materials, clipped labels and stuck poses. Human approval uses M2.

Capture audio bus levels and event times for skate, stop, pass, shot, check, boards, post, pad, glove, blocker, whistle, crowd, horn, menu and music. Trigger each ten times plus concurrent goal events. Muted bus peak ≤−60 dBFS, no full-scale plateau ≥10 ms, onset within 80 ms of action in captured output. Check return to idle mix, restart and pause. Record device latency and use M3 for perceived quality.

## T8 — Performance and longevity

Select and record two physical machines before tuning, one discrete-GPU desktop at 1080p High and one integrated-GPU machine at 720p Low. Record exact CPU/GPU, driver, refresh rate, AC power and browser version. No SwiftShader performance sign-off. After 30 s warm-up, run three 5 min traces per profile using the same busy replay including goals. Each run requires median FPS ≥60/30 respectively, p95 frame time ≤20/40 ms, <1% frames over 50/100 ms and p95 simulation CPU <2 ms/rendered frame. Report p99, GPU time when available, dropped ticks, draws, textures, cold startup and compressed bundle. Compare same-device baseline. Investigate >10% regressions before acceptance.

Log quality changes under 30 s overload then 60 s recovery. Require at least one cost reduction and eventual recovery when headroom returns, no more than one change per 5 s. Cycle start, pause, restart, team change, final, rematch and exit 100 times. Compare post-GC heap medians for cycles 11–20 and 91–100 at the same idle state. Allow ≤10% growth and no increase in retained listeners, timers, looping audio or GPU object counts after warm-up. Repeat measurements every 10 min for a two-hour soak. If GC or counters are unavailable mark the corresponding check unverified.

## Manual evaluation — mandatory and separate

Use at least five independent players including two newcomers and two experienced hockey-game players for M1, and three reviewers each for M2 and M3. Record anonymized participant IDs, experience, device, build, scenario, ratings and one concrete observation per dimension. Alternate baseline and candidate order where comparable. No coaching after controls introduction.

Rate each dimension independently. 1 = prevents the task, 2 = repeated disruption, 3 = succeeds with noticeable friction, 4 = succeeds with only minor friction, 5 = consistently effortless or convincing across repeats. Require median ≥4 on every dimension and no unresolved rating of 1. Retest failed dimensions on the corrected candidate and preserve prior sheets.

- M1: Each participant completes practice, two three-period 60 s exhibition matches, a defensive recovery and a breakaway. Rate responsiveness, switching predictability, believable skating, teammate usefulness, shot satisfaction, fairness, camera comfort and fun. At least four of five must independently choose another match when offered. Report completion and goal counts.
- M2: Review wide and close clips of both ends, four clubs, high and low quality, dark and bright jerseys, saves, hits, shots and full menu flow. Rate puck visibility, team recognition, pose plausibility, contact timing, lighting, composition and UI readability. Require correct possession/team identification in ≥9 of 10 labeled stills per reviewer.
- M3: Review headphones and speakers at comfortable levels. Identify ten randomized action sounds without video, then watch a full match and menu sequence. Require ≥8 correct identifications per reviewer. Rate separation, impact, crowd response, music fit and listening fatigue with higher scores meaning greater comfort.

## Local evidence and release capture

Run individual browser cases with `node tools/run-smoke.mjs navigation modes exhibition training` or omit names for the entire suite. Keep port 5173 free. The runner reports each child exit code. The event-audio case records a muted trial and ten enabled trials per sound at 48 kHz. A sample index of −1 means the signal never exceeded 0.001. The 80 ms limit equals 3,840 samples from the scheduling point. The crowd case measures an existing background bed, so this alone cannot establish swell onset. The poses case compares in-memory joint transforms. Physical audio and video review remain mandatory.

After `npm run build`, use the following commands separately.

| Command | Scope |
|---|---|
| `node tools/profile.mjs` | Three-frame 400×300 software probe of the trace interface. No performance qualification. |
| `node tools/profile.mjs High` | Headed 1920×1080 discrete GPU traces, three 300 s runs after 30 s warm-up each. |
| `node tools/profile.mjs Low` | Headed 1280×720 integrated GPU traces, same schedule. |
| `WEBGL=1 node tools/profile.mjs High` | Explicit WebGL2 trace. Verify the reported backend on every run. |
| `node qa/roadmap/ai-release.mjs` | Port 5197, seed 2 and aiming help off. Use the same wrist target from the AI and a pointer tap in each of six point-blank lanes. For 15 ticks compare puck and skater motion, stick offset, possession and shot counts to within 0.000001. Require exactly one release on tick nine. |
| `node qa/roadmap/framing.mjs` | Project a full Hard game at 60 samples per simulated second. Use all nine view and aspect combinations, alternate player and demo tracking, require both ends, faceoff, goal, long passes, breakaways, scrambles and switches. CPU projections only. |
| `node qa/roadmap/crowd.mjs` | Port 5196. Compare ten paired 48 kHz offline crowd beds with identical seeds. Require one swell on entry to danger, first difference above 0.001 within 80 ms, more than double the baseline RMS at 0.75–1 s and within 2% of baseline by 3–4 s. |
| `node qa/roadmap/shot-parity.mjs` | Starts Vite on port 5195. Use one fixed open-net lane and identical aim across Classic, mouse and virtual pad. At 1, 23, 24, 29, 48 and 96 held ticks require one shot each, wrist below 24 and slap otherwise, identical release tick and velocity components within 0.000001 m/s. |
| `node qa/roadmap/pause-render.mjs` | A4 with Vite on port 5173. Read-only instrumentation of the development module samples world matrices, animation actions, cooldowns, scoreboard, lights and puck across at least three rendered frames and five seconds per pause. Require active shot and goal, no state changes, resumed expiry and a clean restart after a goalie pull and held charge. |
| `node tools/longevity.mjs` | Development server on port 5189 and 100 accelerated start, pause, restart, finish, rematch and exit cycles, CDP heap and listener samples. |

Redirect both output streams to a unique file for each run. Include the build identity and actual browser GPU, driver, refresh rate and AC state in the matrix. Confirm native hardware acceleration and device class separately. The profiler rejects known software adapters on hardware runs. A missing display blocks the headed run. Keep the game visible and discard any interrupted trace with a recorded explanation. Use the same device, seed and quality settings for baseline comparison. The `?profile` switch enables a fixed 120,000-frame buffer. `window.__game.trace()` drains interleaved frame milliseconds, simulation CPU milliseconds, draw calls and cumulative dropped seconds. Overflow invalidates that sample. Without profiling the hook returns null. A cycle run is independent of the continuous two-hour soak.

For a simulation-only endurance run use `VITE_ENDURANCE=1 npm test -- endurance --reporter=verbose --silent=false`. The test advances the same Hard session through 864,000 ticks with rematches and logs checkpoints every 72,000 ticks. It checks actor and puck state, score reconciliation, roster restoration and reset behavior. This does not measure rendered frame rate, audio or retained browser resources.

Use `node qa/roadmap/hardware-soak.mjs Low` or `node qa/roadmap/hardware-soak.mjs High` on the corresponding physical device after building. Set `WEBGL=1` for WebGL2. The headed runner plays demo matches, clicks rematch, fails if the page is hidden and samples post-GC counters every ten minutes for two hours. Keep the browser foreground, close unrelated workloads and preserve stdout and stderr. This runner has been syntax checked only on the current headless workstation. Review GPU object and audio loop counts manually alongside the automated checks. The `loops` counter tracks looping AudioBufferSourceNodes, which cover the current music and crowd beds.

Run `node tools/run-smoke.mjs menu-paths` for Tab and Shift+Tab wrapping, focus restoration, second-slot controller navigation, binding conflicts and persisted settings. Run `node tools/run-smoke.mjs poses event-audio` for rig and audio checks. These are included in the unfiltered suite.

Penalties, celebration and replay in the running game: `node tools/run-smoke.mjs broadcast` (add `SHOTS=dir` for pictures).
