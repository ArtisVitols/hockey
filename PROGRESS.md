# Development handoff

## Update 2026-12-23

Added on branch `season-show`: cup and season, eight clubs with styles, online match for two (WebRTC, host simulates), entrance show, line-ups, three stars, best goals, trophy scene, commentator, goal lights, shaking glass, flags and flashes, controller vibration, eight player heads with beards, two helmets and builds. Checked by unit tests and the browser suite, including two pages that play each other. Not checked: online play between two real networks, vibration on a physical controller, the new effects on a real GPU.

## Current work

Local qualification of bf38cb5e passed T1, replay, extended matches and restart checks. See [measurements](qa/roadmap/charge/measurements.md) and [all 33 gates](qa/roadmap/README.md). Release remains open. Next collect physical controller, display, GPU, real-time endurance and human review evidence on this manifest. Review Classic aim and Hard scoring with players before tuning.

Starting point is main at 22dbf1c plus 26 pre-existing modified or untracked entries. The commit alone does not reproduce the audited game. Keep those changes including the league test, ice effects, exhibition UI and exhibition smoke script. No release candidate has been qualified.

## Previously delivered behavior and evidence

Historical implementation includes four club choices, Standard and Arcade, buffered one-timers, scoring fixes, new movement and AI, post substeps, ice effects, results and rematch. Presence in source does not establish acceptance.

| Date | Verification | Result and limits |
|---|---|---|
| 2026-12-13 | Typecheck, Vitest, production compilation | Passed 38 tests across five suites. Minified JS about 1.09 MB. Chunk warning remains. |
| 2026-12-13 | Earlier seeded league, 30 games per tier, 30 s periods | 90 finished. Goals 50/53/66 and targeted completions 2099/2556, 2309/2734, 2456/2824 in Easy/Medium/Hard order. Short matches only. |
| 2026-12-13 | Audit, separate 12 games per tier | 36 finished, 242 offsides, 71 goals, longest 17 OT periods. Simulation-only CPU about 0.009–0.010 ms/tick. |
| 2026-12-13 | Audit, Medium seeds 1–10, three 60 s periods, regulation only | Standard 83 offsides on 188 observed entries, 9 icing calls, 209 attempts, 33 goals. Arcade 189 entries, 286 attempts, 48 goals. |
| 2026-12-13 | Prior Chromium WebGL runs | Startup, restart, rematch, switching, pause and camera verified in individual runs. Both live-opponent scoring scripts failed to score. Other runs showed intermittent movement and goalie pull failures. Open-net unit shots passed. Final visual tweaks lack fresh capture. |
| 2026-12-13 | Audit probes | At 10/15 FPS only 5/7.5 simulation seconds elapsed over 10 s. Keeper heading changed from 2.715 to 1.084 radians in one step. |

Historical results are summaries. Raw logs are not attached. Real GPU, physical controller, human experience, memory and cross-browser gates remain open.

## Open defects and decisions

| Audit references | Finding and follow-up |
|---|---|
| HCK-001,008,021 | Excess offsides, premature routes and possible double pressure. D1–D4. |
| HCK-002,015,018 | Keeper facing conflict, save shape mismatch and missing cover. E1–E2. |
| HCK-003,012 | Frame clamp and frame-driven inputs. A2, B2. |
| HCK-004,006,010 | Repeated OT, no sixth attacker, no equivalent timed AI draw. E3–E4. |
| HCK-005,007 | Human scoring unresolved and skater blocks missing. C1–C4. |
| HCK-009,011,013,022 | Hit presentation, divergent pass totals, pause timers and shared randomness. A2–A4, F2. |
| HCK-014,016,017 | Switching risk, original crowd colors and resolution-only presets. B3, F1, H1. |
| HCK-019,020 | Smoke failures can exit zero and deployment lacks test gates. A1. |
| HCK-023,024,025 | Memory and controller verification gaps and large bundle. G3, H2. |

Decisions from audit: retain Three.js, TypeScript 5.9, existing rigs and simulation. Favor accessible hockey and legal attacks. Preserve Standard enforcement while fixing tactics. Use three-on-three OT then shootout. See [QUALITY.md](QUALITY.md) for scoring policy. No dependencies or asset replacements authorized by this framework alone.

## Task ledger

Use OPEN, ACTIVE, PARTIAL, BLOCKED, VERIFIED or REOPENED. VERIFIED is scoped to the logged manifest. Reopen any affected gate after subsequent changes. Keep one row per ID and append evidence below.

| ID | Task | State | Evidence |
|---|---|---|---|
| A1 | Make smoke checks fail reliably and add CI gates | VERIFIED | bf38cb5e T1 fault exits, workflow inspection, build, preview and 13 browser children |
| A2 | Extract session, simulation clock and independent random streams | VERIFIED | bf38cb5e T2 tick hashes, hidden resume and hitch fixtures |
| A3 | Centralize actions, match events and statistics | VERIFIED | bf38cb5e T2 ledger fixtures and exhibition HUD, all result rows and period totals |
| A4 | Own pause, restart, rematch and teardown in the session | VERIFIED | bf38cb5e replay, pause.log and cycles.log. Live poses, action timers, puck, banner and lights frozen over 5 s per case. Held charge and pulled goalie reset. 100 cycles passed. |
| B1 | Separate skating direction, body facing and stick aim | VERIFIED | bf38cb5e T3 movement and adapters at both ends across views, physical checks remain for release |
| B2 | Unify keyboard, mouse, gamepad and AI action execution | PARTIAL | 16 adapter tests, 10 pad tests, 18 shot trials and six AI comparisons. Physical pad and gamepad polling between frames remain unverified. |
| B3 | Improve predictive automatic and manual switching | PARTIAL | Five switching fixtures pass. B2 dependency. |
| B4 | Model reach, receiving, forehand, backhand, protection and contests | PARTIAL | Active-opponent pressure, state transitions and 1,000 draws pass. B2 dependency. |
| B5 | Resolve checks, overlapping skaters and boards iteratively | VERIFIED | bf38cb5e T3 contact.test.ts, 1,000 seeds below 2 cm, legal and rejected checks. Both player slots and teamBrain use World.bodyCheck. |
| C1 | Extend continuous puck contacts to sticks, bodies, pads and frame | PARTIAL | Sweep, net, collision and horn tests pass. B4 and B5 prerequisites. |
| C2 | Differentiate wrist, snap, slap, backhand and one-timer releases | PARTIAL | Paired aim error and five releases pass. M1 missing. |
| C3 | Constrain lead targets and add bank and elevated passes | PARTIAL | 12 passing fixtures including intercepted queue and moving reception. C1 prerequisite. |
| C4 | Build reproducible practice and scoring fixtures | PARTIAL | Drill and training records in charge/browser.log. C2 and C3 prerequisites. |
| D1 | Predict legal entry, delayed offside and tag-up | VERIFIED | bf38cb5e T5 mirrored entry and stranded puck tests. Standard 6/172 offsides, Arcade 0/180 and no icing. |
| D2 | Share perception and assign challenger, support and coverage | PARTIAL | 480/480 settled coverage samples. B3 dependency. |
| D3 | Choose breakouts, cycles, counterattacks, screens and rebounds | PARTIAL | 20/20 for five scenarios and carry commitment cases. C3 and D2 dependencies. |
| D4 | Coordinate gap control, marking, lane denial and recovery | PARTIAL | 20/20 recoveries, mirrored pressure and slot coverage. D2 dependency. |
| D5 | Tune difficulty and score-aware decisions | PARTIAL | Median 66/42/25 ticks, 20/20 late situations, 82/100 wins. D3 and D4 dependencies. |
| E1 | Give keepers independent orientation, depth and lateral control | VERIFIED | bf38cb5e T4 mirrored movement plus crease.test.ts post and challenge caps |
| E2 | Synchronize pad, torso, glove, blocker and stick saves | PARTIAL | Keeper, crease, recovery and cover tests. C1 dependency. |
| E3 | Add directional draws, AI timing and extra attacker | PARTIAL | Draw, reserve, F9/F10 tests. B4 and D2 dependencies. |
| E4 | Bound overtime and add shootout resolution | PARTIAL | OT and shootout fixtures, inactive keeper, horn, rematch. A4, E2 and E3 dependencies. |
| F1 | Improve silhouettes, gear, numbers, crests and home/away uniforms | PARTIAL | 12 previews, equipped model and fallback. Physical T7 and M2 unavailable. |
| F2 | Layer locomotion, torso, stick and save animation | PARTIAL | 8 movement states and 6 first-frame action changes per role and rig. T7 and M2 missing. |
| F3 | Improve lighting, spray, puck feedback, net response and celebrations | PARTIAL | Spray, reset, braking and net origin tests. T7 and M2 missing. |
| F4 | Frame puck, receiver, player and relevant goal dynamically | PARTIAL | 9 projections across 32,416 live samples each. Hardware, full sequence capture and M1 missing. |
| G1 | Layer blade, contact, crowd, arena, menu and music audio | PARTIAL | 15 event categories and 10 paired crowd tests. Physical onset and M3 missing. |
| G2 | Upgrade matchup, live HUD and final statistics | PARTIAL | HUD and final stats reconciled in exhibition. M2 missing. |
| G3 | Unify settings, accessibility and navigation | PARTIAL | Second slot, focus, conflicts, persistence and recovery. Physical T6 and M1 missing. |
| G4 | Expose free skate, shooting practice and standalone shootout | PARTIAL | 5 mode entry/exit paths and training trials. M1 missing. |
| H1 | Instrument frame cost and implement scalable rendering | PARTIAL | Trace and quality tests. Physical devices unavailable. |
| H2 | Profile allocations and validate long-session stability | PARTIAL | 864,000 simulation ticks and 100 restart cycles. Continuous physical soak outstanding. |
| H3 | Qualify release, document limitations and reproduce results | ACTIVE | Evidence index, release notes, hardware matrix and blank review sheet. No release sign-off. |

## Append-only verification and decision log

For each session record date, ID, candidate commit plus dirty diff identifier, changes, decision and rationale, exact commands, seed or device, expected and actual measurements, evidence location, pass/fail/unverified, remaining issue and next action. Update current work and ledger before handoff. Keep failed attempts and link subsequent fixes.

2026-12-13 · A1/A2 · main 22dbf1c, starting tracked diff SHA256 3bbccade5c80391d8eaad21131b6196200e711f95b92b5bc4f1ab821fe1cd5b4 plus untracked files. Node 24.18.1. Prior drive tools printed FAIL with zero exit. node tools/check-smoke.mjs passed clean, forced failure and Chromium exception child exit checks (0/1/1). CI configured with lockfile Chromium, typecheck, unit, build and six browser gates before Pages. No deployment run. Production and league now share GameSession and seeded possession/draw random stream. Browser suite started before session extraction, rerun on candidate required.

2026-12-13 · Local A1 run (node tools/run-smoke.mjs) completed all six scripts with process exit 0 including both human goals, 133/148 passes and 7–2 soak. Mixed development revisions during run, repeat on release candidate. A2 npm run typecheck, npm test (40/40), npm run build passed including 7200-tick pose/intent replay at 10/15/30/60/120 FPS, bounded 200 ms hitch, hidden accumulator freeze. Replay perturbs cosmetic randomness but needs actual device toggles and detailed AI state.
B1/E1 npm test -- movement reproduced 2 failures before changes, then 4/4 passed. C or RB faces puck, crease motion is independent of facing. Remaining drills and hardware validation outstanding. D1 npm test -- entry --reporter=verbose --silent=false on seeds 1–10 reproduced 87/185 Standard offsides before route changes, then 4/162, 330 attempts, 16 goals. Arcade unchanged at 0/180, 325 attempts, 11 goals. Additional illegal touch fixtures pending. Low shot conversion warrants goalkeeper balance investigation.

2026-12-13 · 22dbf1c tracked diff 603ce3b9, untracked src/tools manifest f503faf6. A3 introduced MatchLedger, diagnostics and final period/percentage rows. Wrong receiver now a recovery, untargeted dump a clearance. Initial ledger fixtures placed receivers outside reach, corrected via real flight. Two remaining failures reproduced missing traffic contacts. Added swept player contacts for shots. C1 full matrix and A3 HUD comparison remain outstanding.
D1 mirrored illegal goal, touch and retreat tests pass. T5 seeds 1–10 after blocks 13/166 Standard offsides but 7 goals. Keeper latency, pressure cover and outlet experiments missed the 150 entry floor twice (147 then 141). D3 retained committed routes, prevented backwards handoffs during advance. Standard now 14/184, 318 shots, 24 goals, 5 icing. Arcade 0/186, 323 shots, 18 goals. E2 screen delay and single cover whistle pass. Independent save shapes pending.
A4/B2 added simulation-time celebrations, pause and reset cleanup. npm run typecheck && npm test && npm run build passed 62/62 including 100 simulation resets and 5 s paused shots/goals. JS 1096.18 kB, warning remains. Browser soak and memory proof still required.

2026-12-13 · B3 predictive switching and pinning passed 3 focused tests after two initial failures. C4/G4 five practice layouts reset ten times. Guarded browser baseline zero goals in ten per scheme. E2 fixed pre-reaction tracking, B5 relieved center draw standoff. Standard seeds 1–10 now 6/165 offsides, 267 shots and 70 goals. Arcade 0/154, 265 shots and 57 goals. Typecheck, 70 tests and build passed before contact suite. Prior browser run ended after exhibition without complete evidence. Repeating with logs. B5 npm test -- contact failed seed 15 with 18 cm penetration.
B5 six bounded constraint iterations alone left 18 cm at seed 15. Alternating the coincident separation axis starting across the rink freed the trapped column. Corrected test net dimensions to use GOAL. npm test -- contact passed both tests including 1,000 seeds and shared stumble event. C4 mouse 4/10, Classic 2/10, pad 0/10. Radial dead zone alone left pad at 0. A1 drive failed movement and scoring. Investigating.
2026-12-13 · B4 added state callbacks, mirrored C/RB shield and reach checks. Fixed premature controlled transition when separating. 1,000 equal pickups within 45–55%. npm run typecheck, npm test (74/74) and build passed, JS chunk 1101.10 kB warning. C4 node tools/training.mjs returned 0 after pad origin correction. Goals on layouts 1,2,5,6 mouse and pad, 1,2 Classic. All other shots saved. 30/30 releases. B3 first held steering fixture failed, now 5/5 including coverage. Drive scored but movement compared different skaters as possession changed. Added indexed position to track original skater. Prior mixed browser run Classic, pause, 80/101 passes and 5–0 soak passed. Retry after port release. E4 starting from unlimited repeated overtime. Tracked diff 01aeaa95.
E4 added three-on-three OT and physical shootout. Initial AI repeated saves for 180 s. Varied approach and depth, focused tests 3/3 including paired sudden death and rematch. T1 79/79 passed before reaction changes. Movement still failed with indexed skater (x 0.398) and sprint lane (1.42), Classic failed scoring. AI was stripping immediately on possession. New carrier observation delay by difficulty passed regression and live drive (x 5.006, goal 1–0). D1 repeated medium seeds 1–10, Standard 22/173, 2 icing, 47 goals, Arcade 0/184, 0 icing, 44 goals. 7/7 reaction and entry tests. Recheck after draw changes.
E3 two failing pull fixtures now pass for both teams. Added two reserve visuals, swap roster in place, reset coverage on period change. Directional F and pad draws, independent AI estimates using elapsed time. Six timing/direction tests and six D1 tests passed. Standard 13/165, 3 icing, 222 shots, 40 goals. Arcade 0/188, 0 icing, 260 shots, 57 goals. E4 pre-draw VITE_GAMES=100 npm test -- league --reporter=verbose --silent=false passed 300/300 in 161.39 s with 213/265/381 goals. Repeat on candidate. Third browser exhibition reached OT, shootout 1–2 and final 2–3, then rematch reset to 0–0. Earlier Classic scoring still failed. B2 inspecting lost between-tick charge taps and pad parity.
B2 classic between-tick tap and buffered one-timer boundary ticks 1/38/39 pass. Initial T1 91/92 caught 14 intent records after adding reserves. Remove inactive reserve records on swaps. Retested typecheck, unit 92/92 and build. Browser run three all seven exit 0 including Classic sprint lane, WASD x 5.93, 75/93 passes and 7–3 soak. Mixed development revisions. C1 direct sweep 4 failures (bar, body, blade, exact threshold). Added bar response, relative blade and body sweeps for loose pucks, exact crossing correction. Ledger missed blocked pass during release cooldown. Now cancels intended route and records interception. sweep entry ledger 24/24 including 3072 direct trajectories. T4 angles outstanding. C3 new mirrored tests 6 failures, 2 direct passes.
C3 mirrored direct, bank, saucer over blade and corner lead 8/8. B/V and D-pad left/up select passes. Typecheck, 108 tests and build passed. Standard 2/188, Arcade 0/200 offside. VITE_GAMES=100 pre-C1/C3 300/300 completed (215,260,371 goals). Browser HUD and visual team identity under review. Existing exhibition had no uniform preview, crowd kept original colors and SO winner score did not reconcile with period rows.
G2 exhibition updated crowd allegiance, selection preview, HUD possession/charge/pass target, stats and shootout decision. First browser run four exhibition result 4–2 with all twelve ordered uniform previews checked. Human readability, rendering, sound and paired review remain open. D2/D4 investigating duplicate strong-side pursuit when the nearest assigned defender is on the other side.
D2/D4 slot guard assignment and challenge separation passed 480/480 settled samples and goal-side recovery 20/20 turnovers in scripted defensive movement. Mirrored live lanes still under review. Extended T5 now asserts >=500 passes and >=75% and checks finite bodies every tick. Before coverage changes, Easy 3219/4519 and Medium 3661/5145 failed. Classic live scoring regressed 0 goals on 6 shots. Routing changes and D5 paired tests in progress.
D5 20 high slot variants initially no late adjustment. Added final-minute score-aware carry/shot choice. VITE_BALANCE=1 npm test -- difficulty entry --reporter=verbose --silent=false passed, 84 Hard wins in 100 side-swapped matches, median reaction ticks 66/42/25. Pre-final routes. D3 blocked reset went from 0 to 20/20 with pressure curl, other four at 20/20. Changed threat interrupts timed carry. Hard earlier failed passing 4306/5959. First outlet fix improved short cohorts to about 79% but fixed 240 s seed 1 still 94/131. Updated targeting to calculate relative approach on predicted receiving segment after crossing defender regression. Now 117/137, ten seed quick checks Easy 84.6%, Medium 88.3%, Hard 86.9%. T5 Standard 5/173, Arcade 0/182. Tracked diff b7d7d218. Repeating long cohorts and live browser tests.
Before shooting changes, 100 games per tier all ended with 5430/6430 Easy, 5541/6575 Medium and 5803/6962 Hard. Hard won 84 of 100 mixed matchups. C2 118 tests passed including 100 paired samples per factor and preparation/release types. E3 new goalie bench stoppage regression failed then passed with sixth skater slot. Browser five 132/149 passes, both scoring scripts failed live. Further review in progress.
After tool quota interruption, recovered /tmp/leaguefull result (VITE_PERIOD=180 VITE_GAMES=10, 30 games finished, pre-C2). H1 manual tier settings and Auto 5.1 s sampling added. Typecheck and synthetic 30 s overload / 60 s recovery passed. H1 measured hardware checks open. WASD live seeded drive passed after aiming with more post clearance. Classic route under test. F4 starting projection samples.
F4 fixed-seed 60 FPS projections across all nine mode/aspect combinations. Puck baseline 55.8–97.2%, now 100% puck and skater for each. Dynamic frustum fit includes optional receiver and near goal. Hardware captures and M1 open. G1 adding independent music and bus verification.
G1 added independently mixed original synth music, stride sounds, save sounds and danger swells. Chromium offline stress peaks initially 2.76 full-scale units. Added soft ceiling and tightened check to <1. node tools/audio.mjs passed silent 0, music 0.145, effects 0.757, crowd 0.462, combined 0.757. Physical capture and T7 event matrix outstanding. Sixth browser run Classic and WASD goals, pull, guarded scoring and pause passed. G3 missing input rebinding and cancelable destructive menu actions.
G3 added persistent binding swaps, pad navigation, sensitivity/dead zone, contrast and motion settings plus restart/exit confirmation. npm run typecheck, 121 tests and build passed before preferences unit. node tools/navigation.mjs Chromium emulation passed malformed storage, D-pad range, toggle, cancel/confirm and reload. Browser seven exhibition cancel and rematch passed. F1 fallback multi-material skinned mesh was skipped by recoloring. F2 reviewing release events, F3 mesh impacts.
F1–3 added generated uniform textures on torso bones, number and club initial, event-driven releases and catches, visual stick aim, localized impact ripples and accessible puck marker. Forced model fetch failure and regular GLB captures both yielded 12 equipped actors. Captures precede narrow-screen debug badge fix. Net impact fixtures at both ends within 25 cm. H2 first browser wait timed out and second run collected six transient listeners per cycle until delayed cleanup. Explicit dialog dismissal stabilized all 100 cycles at 53 listeners, 31 textures, 176 geometries, 12 actors. Low WebGL2 SwiftShader 400×300 manual clock, median heap 26781520 to 27021136 bytes, +0.89%. This covers accelerated menu cycling, not two hours of real rendering. B1 seven movement tests pass. A2 added particle updates and audio noise generation to replay tests. E4/G4 standalone shootout and roster restoration passed. C1 angle regression caught 1272 missed post contacts. Analytic cylinder intersection fixed all tested cases. Candidate tracked code diff 7996aae8 per qa/roadmap/revision.txt, 128/128 tests and production build passed. Extended cohort and browser T1 in progress. No release sign-off.

Candidate 7996aae8 completed T1 browser suite and extended cohorts including 30 regulation games. Nested production model and lineup passed on /showcase/. Subsequent mirrored horn fixtures exposed full-tick scoring past expiry. GameSession clips live integration to the remaining clock. Low torso contacts masked pad saves. Adjusted lower torso height and verified five keeper regions plus corner goals and outlets. Wide keeper interceptions now count as misses based on projected crossing. Focused keeper/movement/entry 17 passed and ledger/league/keeper 25 passed. B2 ACTIVE for held controls across focus and device changes.

B2 regression findings. Pause and unplug both replayed held actions. First neutral latch fixed those cases but suppressed nine fresh pad attempts after neutral drill resets in /tmp/new-browser. Added direct reproduction, sampled buttons at reset, 7/7 gamepad tests pass including fresh shot and B/R3/deke edges. Keyboard pointerdown now also updates the aim position and cancellation resets held actions. C1 angle matrix extended to mesh, boards, bar, bodies, blades and pads. Initial bar reference assumed constant altitude and counted separating contact. Independent closest point check includes vertical acceleration. Both new keeper shoulder fixtures failed because a 1.15 m prefilter overrode 1.18 m standing coverage. Removed redundant cutoff. Keeper and sweep 21/21 pass. Extended cohorts before shoulder fix passed 13/13, Hard 79 wins, 30 regulation games finished. Rechecking.

T1 local rerun at tracked diff f0e80cdd (see qa/roadmap/current/revision.txt, 22dbf1c plus uncommitted changes). Typecheck, 157 tests, build, 3/3 child fault checks and nested preview pass. New input parity and pointer tests 7/7. 360×800, 1280×720 and 1920×1080 fit, 5 modes entered and exited cleanly including F10. Practice actual events 10/10 releases, 4 goals and 6 saves each mouse, Classic and virtual pad. Standard 4 whistles/163 entries, Arcade 0/173. 300 short matches and 30 full matches finished, intended receptions 5366/6414, 5574/6631 and 5938/7175, Hard wins 79/100, response 66/42/25 ticks. See league-revision.txt for earlier keyboard-only rotation placement. Later browser scripts ran alongside visual development. Repeat on stable build.
F2 equal-speed procedural regression first produced 2 distinct poses for 5 movements. Added separate authored clip cycles and motion-driven transitions. A3 fixed defender tips being mistaken for own goals by separating deliberate control from rule touches. New shot and faceoff counts, procedural movement and recovery pass 15/15 combined. Added HUD and final row browser assertions. H1 opt-in bounded frame trace with overflow reporting. Local Intel integrated render device is inaccessible to this session, no display, no physical pad, no second GPU or review panels. T7/T8 hardware and M1–M3 remain unverified.

2026-12-13 resumed after usage limit. Archived d5ef0bd5 build passed typecheck and 162 tests. Offline scheduled effects initially silent for nine categories. Shared ready guard and separate blade synthesis, 15/15 event classes passed ten enabled and one muted sample each. Skeleton pose tests passed for model and fallback skaters and goalies, eight states, six first-frame changes and recovery. T8 trace probe recorded 514 median draws on SwiftShader. Only trace integrity evaluated.
B2 immediate AI release failed interruption fixture. AI now uses shared preparation and stun checks, including shootouts. Retained first-tick decision requirement plus actual release by tick 29 for the final-minute comparison, 20/20 paired. Inactive goalie no longer blocks shootouts, overtime and shootout horn cases fixed. Revision 45a40d04 passed 165 tests and 300 short + 30 full games, Hard 82/100 wins, completions 5376/6358, 5453/6457, 5697/6857. Standard 6/172 offsides and Arcade 0/180. Intermediate T1 mixed revision failed Classic scoring at seed 1 with all three on-target shots saved. Added Classic auto-aim fixture for goalie anticipating the far side. Compare projected keeper depth and motion for both corner rays. Seed 1 now passes goal, switch, pull. Moving receiver and intercepted one-timer cases pass, mirrored icing and Arcade stranded puck 4/4 pass. Full stable rerun pending.

Qualification manifest 624e64bc in qa/roadmap/qualification, Linux x86_64 Node 24.18.1. Local typecheck, 174 tests, production build 1130.40 kB JS (319.69 gzip, chunk warning), 3 child fault checks, nested preview, all 12 smoke cases including exhibition statistics, Classic live scoring and 116/145 intended passes passed. Guarded mouse 4/10, Classic 10/10, pad 4/10. Auto-aim chooses open lanes while scripted pointer and pad aim far corner. Keep this difference for M1 evaluation. League 13/13 plus 10/10 default-length tests, every game finished. Same counts as 45a40d04. Further tests added for route commitments, spray cleanup and crossing plays. Initial high shot reference at 0.77 m was within glove reach, unequal warm-up resulted from incidental pickup. Isolated keeper warm-up, checked both 0.77 m contact and clear 0.82 m ray. Four mirrored crease tests pass. No changes to player or keeper contact sizes. Browser cycle run in progress.

Additional coverage after 624e64bc. 185 tests pass (unit-expanded.log). The expanded entry harness is a test-only reporting change after that snapshot. Standard entries 156 carries + 9 attempted passes + 7 loose entries, 166 legal. Arcade 141 + 32 + 7, all 180 legal. All ten entry fixtures pass. VITE_ENDURANCE=1 npm test -- endurance --reporter=verbose --silent=false passed 864,000 simulation ticks at Hard seed 43 with automatic rematches. Production source unchanged during these runs.

G3 new menu-paths regression first failed forward tab wrap, controls guide focus and controller slot 2. Shared device lookup and overlay keyboard handling fixed all three. Full preferences, conflict swap, reload, guide return and all five mode paths passed via virtual pad. Game-over no longer repeats the horn on the same tick as a deciding shootout goal. 624e64bc cycles completed, before/after post-GC median 27528264/27557000, listeners 54/54, textures 31/31, geometries 176/176, actors 12/12. Added timer and loop sampling to subsequent cycles. B4 shield regression exposed deflection toward an active opponent because a nearer teammate was mistaken for a threat. Now selects the nearest active opponent. Thirty-three focused tests passed. Final local manifest 7726bc85, 196/196 unit tests and production compilation passed. Broader checks running. Physical two-hour runner in qa/roadmap/hardware-soak.mjs syntax checked only. Human reviews still uncollected.

### 2026-12-13 local qualification closeout

Manifest 7726bc85 passed SHA-256 verification and git diff --check. [Results and raw evidence](qa/roadmap/verified-local/measurements.md) cover typecheck, 196 tests, build, three failure probes, nested preview, 13 browser scripts, model and fallback screenshots, Classic arrow probe, 300 short and 30 default matches, 100 side-swapped games, 864,000 accelerated ticks and 100 browser cycles. Post-GC median heap increased 0.89% with stable object counts. B5 and D1 passed on this manifest. Seven rows verified, 25 partial, H3 active. Prior progress entries are historical.

Collect T6 physical controller, T7 video and T8 real GPU and continuous soak evidence using [hardware matrix](qa/roadmap/hardware.md), then complete [M1–M3 sheets](qa/roadmap/reviews.md). No accessible render device, physical pad, display or independent player panel here. Preserve the Classic trial disparity and Hard scoring rate for human review. Keep release pending until dependent gates, visual pause checks and asset rights review close. No deployment.

### A4 supplemental verification on 7726bc85

[Live render and restart probe](qa/roadmap/verified-local/pause-chase.log) passed after correcting the charge setup and pursuing possession. Both failed setups remain archived. See [measurements](qa/roadmap/verified-local/measurements.md) for the observed state and timings. Together with T2 and 100 browser cycles this closes A4. Eight verified, 24 partial and H3 active. No game source changes. The physical GPU remains unreadable, no display is attached and the local input event inventory contains no controller. Physical and panel gates remain open.

### Controller handoff and 200 ms threshold

The B2 two-controller test reproduced inherited 0.5104167 charge after swapping active devices. An explicit device identity check, disconnect handling, stoppage cancellation and independent pad queue now protect releases. The real browser handoff yielded zero unsolicited shots and one fresh shot. A new live comparison found a shared 24-tick rounding error in 4130e204. See [original failure](qa/roadmap/controller/parity.log). Shared charge integration and threshold now classify 24 ticks as a slap shot. On bf38cb5e all 18 [live trials](qa/roadmap/charge/parity.log), typecheck, 199 tests, fault exit checks and production build passed. Full regression in progress. Existing ledger verification refers to its recorded snapshot pending requalification. Controller directory contains exploratory runs spanning edits and is not release evidence.

### 2026-12-14 requalification of bf38cb5e

Final serial smoke and nested preview exited zero. All 13 browser cases, 199 unit tests, 3 failure probes, 330 same-tier games, 100 side-swapped games, 100 restart cycles and two accelerated simulation hours passed. [Measurements](qa/roadmap/charge/measurements.md) include frame projections, paired crowd output, controller swap and matched shot timing. All 137 manifest checks and git diff --check passed. The added Three.js notice was verified against the package and all 11 prior distribution files remained identical. Eight gates verified, 24 partial and H3 active. Release still requires physical T3/T6, T7, T8, independent M1–M3 and model distribution documentation. No deployment.

### 2026-12-22 Blender player models (branch graphics-players)

F1/F2. The Xbot mannequin and its box gear were replaced by skater.glb, goalie.glb and sticks.glb, generated by blender/build_players.py over the CC0 MakeHuman body. Near models are 15.9k and 17.7k triangles (Xbot body alone was 49k), with two lower levels by distance. All three files total 1.7 MB (Xbot 2.9 MB). The software profile probe reports 181 draw calls per frame against 514 before. This is not a hardware frame-rate result.

New in play: two-hand stick solver with the blade on the puck, separate wrist, snap, slap and backhand releases, slap shot back-swing while charging, skates held at ice height, a real butterfly. Simulation, AI and rules are unchanged. Side-splay signs in the original clips pushed legs inward and were corrected. Hemisphere light now has a bright ground colour for ice bounce, replacing the jersey glow.

The A4 pause check caught a regression during this work: procedural corrections were applied again on top of a still clip, so paused poses crept. The clip pose is now restored before each update. poses.mjs asserts zero drift over 200 zero-time frames on both rigs. pause-render.mjs now records all four shot actions and the stick stroke.

Deviations from the plan: ambient occlusion is stored in vertex colours instead of a baked texture, folds and stitching are a generated normal map, and review images come from tools/viewer (the real renderer) instead of a Blender render script.

Captures are in qa/players. F1 and F2 stay PARTIAL: real GPU footage (T7), frame rate (T8) and human review (M2) are still missing. The earlier note that nothing was deployed predates the 14 December push of 5cff071 to main, which triggers the Pages workflow. Its result was not checked here.

### 2026-12-22 Ice, light, effects and graphics settings (branch graphics-ice)

The player models were pushed to main as 2455da9 on the user's request. Pages run 51061599705 passed and the live skater.glb matches the local file by SHA-256.

New: skate cuts and scraped snow drawn into one render texture that lasts until the next period; up to 6144 snow flakes with shader-computed flight; linear HDR arena environment with lamps at the real fixture positions; GTAO, SMAA, colour grade; instanced fixtures and glass posts; objects on the ice left out of the reflection pass; GPU timer. Graphics settings offer Auto, WebGPU or WebGL2, the presets and nine single options, in the main and pause menus. The panel states why WebGPU is not in use.

Fixed: a lost graphics device left a blank canvas with a running fps counter. It now stops with a choice to reload or use WebGL2. Auto quality no longer bounces between a slow and a fast level; retries back off from 20 s.

Evidence: type check, 214 unit tests, build, 14 browser cases, production preview, A4 pause check. The software profile probe reports 160 draw calls (181 before). First real WebGPU rendering on this workstation, through Chromium's software Vulkan driver; it matches WebGL2 in the captures in qa/ice.

Deviations from the plan: snow uses launch data plus a vertex shader instead of a compute pass, which gives the same flight on both backends at lower cost. Temporal anti-aliasing was left out because it smears a fast puck; MSAA and SMAA are offered.

Open: hardware frame rate and GPU time at each preset (T8), real GPU footage (T7), human review (M2).

### 2026-12-22 Arena, crowd and officials (branch graphics-arena)

Phase 2 was pushed to main as 5cfc3ad on the user's request. Pages run 51068723242 passed every check, then failed while publishing because GitHub did not find the uploaded artifact. A re-run succeeded and the live bundle matches the local build (index-C01Anggh.js).

New: a seating bowl around the whole rink including corners; spectators from the CC0 MakeHuman body in three variants with seated and cheering shapes; goal reactions by club; team benches with substitutes in club kits and an opening in the glass; penalty boxes with scorekeepers; concourse windows and roof; a live centre cube and LED ribbon with score, period and goal messages; one referee and two linesmen. Officials are not part of the simulation, so rules, AI and physics are unchanged. Graphics settings can switch them off.

Evidence: type check, 221 unit tests, build, 14 browser cases, production preview with all five models, A4 pause check. The software profile probe reports 199 draw calls (160 before). Captures from both backends are in qa/arena.

Not included from the plan: extra glass supports, since the existing posts already stand at every panel joint. Substitutes of one club share a jersey number because they are one merged mesh.

Open: hardware frame rate with the heavier stands (T8), officials and crowd reviewed in motion by a person (M2).

### 2026-12-22 Penalties, replays, celebrations and scoring balance (branch gameplay-broadcast)

Phase 3 was pushed to main as 45bb5f9 on the user's request. Pages run 51074022817 succeeded and the live bundle matches the local build (index-C9v_ig1Y.js).

New: tripping, interference and checking from behind with a delayed call, penalty box, power play, penalty-kill formation and free icing while short-handed; scorer and assist credit; celebrations; two-camera slow-motion replays that leave the simulation untouched; a Goal replays switch.

Balance (`node tools/balance.mjs 18`, AI against AI, default length): 10.6 / 8.3 / 9.6 goals on Easy / Medium / Hard, before 8.7 / 12.6 / 20.8 over 9 matches. Causes were slap shots from 4-7 m that arrived before the goalie could react, and forwards who always hit the open corner. A first version reached 5.5 on Hard but its Medium goalie saved all ten mouse and all ten controller shots in the guarded drill, so it was rejected. The final drill result is mouse 4, classic 8, pad 4 of 10, each on one fixed set of positions. Hard beat Easy in 68 of 100 short matches (82 in the earlier record).

Evidence: type check, 237 unit tests, build, 15 browser cases, production preview, A4 pause check. In the first full run the browser page crashed in pausecam with three jobs in parallel. It passed in the final run with two jobs. Cause not established (see the next entry). Pictures are in qa/broadcast.

Open: replays, celebrations and penalties judged in motion by a person (M1, M2), scoring against people, hardware frame rate (T8).

### 2026-12-22 Release preparation (branch release-checks)

Phase 4 was pushed to main as 83cecc8 on the user's request. Pages run 51086332508 succeeded and the live bundle matches the local build (index-CfvUhaSd.js).

New: a speed test in the graphics settings (five settings on WebGPU and WebGL2, one text to copy, player settings untouched); the controller works in every one-player mode; a play test checklist in qa/roadmap/play-checklist.md.

Evidence: 241 unit tests, build, production preview, A4 pause check, 17 browser cases. In the last full run speedtest timed out beside the graphics case. After moving them apart in the suite it passed next to modes, exhibition and training. Only test files changed after the full run. The routine check measures Medium and Low; all five settings passed once in a longer run. The routine check has no WebGPU. One separate run with software WebGPU went through both renderers and measured Medium and Low on each. It showed no GPU time, so that field is untested.

Pausecam crash: 27 repeats with three browsers at once gave one failure, in which the page ignored keys, and no page crash. Six plain page loads were clean. A software graphics driver stopping under load would explain both, but this was not observed. Failures now print graphics messages and any open dialog.

### 2026-12-23 Release checks published, calmer camera (branch calm-camera)

Speed test and one-player controller support were pushed to main as 141ffec on the user's request. Pages run 51120301160 succeeded and the live bundle matches the local build (index-DckBgXZ3.js).

First speed test on real hardware, integrated AMD graphics, WebGL2: 60 fps at Low, Medium and High, slowest 1% 34 fps at High. WebGPU was not available in that browser. No quality level changed.

The user reported that the camera is locked to the puck and swings with it. Cause: the follow target changed instantly with puck speed, passes, player switches and net proximity, and the zoom opened in one frame. Now play may drift a few metres before the camera moves, a damped spring moves it, quick reversals are filtered out, and the zoom opens in advance and gradually.

Measured over two seeded matches with the real player switching, old and new: camera reversals per minute 44 and 17 (Broadcast), 64 and 23 (Close), 50 and 22 (Vertical). Puck inside 90% of the frame at least 99% of the time (100% before), controlled player at least 95%. Mean camera height is 10 to 17% greater. How it feels still needs the user's judgement.

Evidence: build, 242 unit tests, production preview, pause check, 15 of 17 browser cases in the full run. controller and speedtest hit page timeouts while other projects loaded the machine (load 12 on 4 cores) and passed when rerun one at a time.

### 2026-12-23 Ultra level, height limit and distance for the camera (branch ultra-quality)

The calmer camera was pushed to main as 8eea645 on the user's request. Pages run 51283738712 succeeded and the live bundle matches the local build (index-C98WFbWd.js).

First WebGPU speed test on real hardware, integrated AMD graphics: 60 fps at Low, Medium and High, 7.6 ms GPU time at High. Double resolution 40 fps, 22.7 ms. Dips did not follow the graphics load.

New:
- Ultra quality, by choice only: 1.25 times the resolution, 4096 shadows, 0.75 reflections, full resolution ambient occlusion, detailed players at twice the distance. Its speed on real hardware is not measured.
- Shaders of hidden and off-screen objects are built in the first frame. A count on WebGL2 at Low showed 4 programs built during a match before and none after. Whether the dips on real hardware shrink is not known.
- The speed test includes Ultra and reports the game's own time per frame.
- The user reported that the vertical camera rises above the lamps. Lamps hang at 15.5 m, the camera averaged 22 m. It now stays at or below 14 m in every view and inside the building; for a wider picture it slides back and widens the lens. Over two seeded matches the puck was on screen 98.7 to 99.3% of the time.
- Camera distance slider in the pause menu, saved per view.
- The ice no longer feeds the light glow. Lamps mirrored in it had washed out players and lines, confirmed by switching the glow off.

Evidence: 245 unit tests, build, production preview, pause check. 16 of 17 browser cases passed in the full run; speedtest timed out because of the new first frame, now skipped in its shortened form. After the last changes (glow, slider view, speed test) speedtest, graphics, pausecam, menu-paths, navigation and broadcast were rerun and passed; the other 11 were not repeated.

### 2026-12-23 Black screen under WebGPU (branch webgpu-black)

Ultra, the camera height limit and the distance slider were pushed to main as 28ff4f7 on the user's request. Pages run 51293803314 succeeded and the live bundle matches the local build (index-BuE_vxMD.js).

The user reported a black picture with only the interface left, under WebGPU. Reproduced with software WebGPU by changing the quality from Medium to High in a running match. Cause: a new shadow size makes three.js delete the shadow texture while its bindings still use it, and WebGPU rejects the frames. Auto does this change by itself. Resizing the texture between frames did not help. Now the key light is replaced when the shadow size changes.

The user's WebGPU speed test numbers for Medium and Low were taken after such a change and are probably invalid. High came first and is not affected.

Evidence: visible and no rejected frame through High, Low, Ultra and Medium. New browser case webgpu-quality passes in 111 s and fails on the old code with 32 rejected frames. 245 unit tests, build, pausecam, graphics, broadcast, modes and speedtest pass. The other 11 cases were not repeated. Not yet confirmed on the user's hardware.
