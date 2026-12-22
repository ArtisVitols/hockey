# Input and presentation qualification for bf38cb5e

The [manifest](revision.txt) records the working tree on 22dbf1c. See [local environment](environment.log) and [reproduction commands](../../../TESTING.md). The [earlier measurements](../verified-local/measurements.md) remain separate. The intermediate controller directory includes runs during edits. Only the files here are used to qualify bf38cb5e. The 100 cycles and pause checks were queued before the charge fix and ran afterwards on fresh Vite servers.

## Input and restart

The [handoff regression](../controller/before.log) reproduced inherited charge when disconnecting one of two pads. New logic cancels stale presses on device changes and tracks the controller queue separately. [Unit tests](unit.log) passed 199/199 across 38 files. The [build](build.log) emitted 1,131.70 kB of JavaScript, 320.18 kB gzip. The chunk warning remains. [Fault injection](faults.log) passed three exit checks.

The [intermediate comparison](../controller/parity.log) caught charge 0.2499999999999999 at 24 ticks. Shared classification now tolerates floating point error at 200 ms. All [18 live browser shots](parity.log) in the first open-net lane agreed on release tick and velocity for matching aim. At 23 held ticks, wrist shots fired after nine simulation steps. At 24, slap shots fired after five. The diagnostic module only reads the aim, charge, type, velocity and count. Physical pad and user experience checks remain open. A button pressed and released entirely between Gamepad API polls may be unobservable.

[100 cycles](cycles.log) compared post-GC medians over cycles 11–20 and 91–100. Heap grew from 27,577,028 to 27,807,548 bytes (0.84%). Both windows recorded 58 listeners, 31 textures, 176 geometries, 12 actors, one timer and two loops. The added disconnect listener accounts for one more registration than the previous build.

## Presentation

[Projection log](framing.log) covers Hard seed 43 with three 180 s periods. Player tracking alternated with puck tracking every 15 simulated seconds. For each of nine view and aspect combinations the player and puck stayed inside the inner 90% on 16,204/16,204 player frames, and the puck on 16,212/16,212 demo frames. All 5,439 intended receiver samples in player view were also inside. The switcher selected a subject from AI skating trajectories. Faceoffs and goals contributed to tracking but were excluded from live play denominators. Long passes mean a receiver over 10 m away, breakaways have no opposing skater ahead past x=9 m in attack coordinates, and scrambles include three bodies within 3 m of a low-slot puck. These counts describe samples, not distinct plays. Real GPU footage and human evaluation remain open.

[Paired crowd renders](crowd.log) compare the same noise with and without danger. All ten trials produced one swell despite repeated danger updates. The first difference above 0.001 arrived after 391–554 samples at 48 kHz (8.15–11.55 ms). RMS rose to 4.12–4.18 times the baseline and returned to parity in the last second. Offline measurement excludes device latency.

[AI and mouse comparison](ai-release.log) uses the home team brain to choose a wrist release in each of six open-net lanes within seven metres. After a drill reset a pointer tap aimed at the same target. In each pair the shot count went from zero to one on tick nine. The largest absolute difference across sampled puck and skater motion, stick offset, possession and count was below 7 × 10⁻¹³ over 15 ticks. This verifies wrist releases for this setup. AI chooses its own targets and charge during ordinary matches.

[Live pause checks](pause.log) kept all sampled states frozen through five rendered shot frames over 5.098 s and six goal frames over 5.871 s. Celebration expiry resumed and restart cleared the active pull and charge. The [software trace](profile.log) passed integrity checks on Chromium 149 WebGL2. SwiftShader throughput cannot qualify a hardware profile.

## Simulation

[Short games and difficulty comparisons](cohorts.log) completed 100/100 per tier. Intended pass rates were 84.55%, 84.45% and 83.08% for Easy, Medium and Hard. Median defensive reaction times were 66, 42 and 25 ticks. Hard won 82/100 games across 50 paired seeds against Easy. [Default-length matches](regulation.log) completed 10/10 per tier, with 87, 125 and 204 combined goals. Hard scoring pace still needs human evaluation. The [unit log](unit.log) reports 6 offsides in 172 Standard entries and zero offsides or icing on 180 Arcade entries. [Endurance](endurance.log) reached tick 864,000 with 10 finished matches and 190 goals. This covers two simulated hours only.

## Distribution

The original build lacked the runtime notice. After adding public/three-LICENSE.txt to the [manifest](revision.txt) the [second build](notice-build.log) emitted a byte-identical copy of node_modules/three/LICENSE. The [eleven earlier files](pre-notice.txt) all [matched](unchanged.log), including the bundled JavaScript and original assets. See the [asset inventory](../assets.md) for missing model documentation.

[Production preview](preview.log) and all 13 [browser scripts](browser.log) exited zero. Swapping controllers during a charge emitted zero shots, followed by one on the next press. Guarded trials scored 4/10 with pointer, 10/10 with Classic and 4/10 with virtual pad. The fixed aim strategies differ. Both live scoring scripts passed. Intended pass completion was 116/145 over four simulated minutes.
