# Local measurements for 7726bc85

This snapshot has a [source manifest](revision.txt) and [tool versions](environment.log). It is a dirty working tree on 22dbf1c. Reproduce the environment and commands with [TESTING.md](../../../TESTING.md). The [gate index](../README.md) tracks limitations.

## Simulation

[Unit tests](unit.log) passed 196 checks in 38 suites. The [build](build.log) produced a 1,131.21 kB JS chunk, 319.94 kB gzip. The size warning remains. No release deployment was attempted.

In the Medium regulation comparison, seeds 1 through 10 played three 60-second periods per ruleset. Standard had 172 entries, including 156 carries, 9 passes in flight and 7 other loose-puck entries. Six offside whistles gave 3.49% and left 166 entries without an offside whistle. The original audit measured 83/188 or 44.15%. Standard also had three icing whistles, 262 attempts and 41 goals. Arcade had 180 entries, 141 carries, 32 passes and 7 loose entries, zero offside or icing whistles, 263 attempts and 50 goals.

| Cohort | Difficulty | Finished | Intended passes received | Rate | Goals | OT | SO |
|---|---|---:|---:|---:|---:|---:|---:|
| 30 s periods | Easy | 100/100 | 5376/6358 | 84.55% | 162 | 33 | 19 |
| 30 s periods | Medium | 100/100 | 5453/6457 | 84.45% | 225 | 27 | 12 |
| 30 s periods | Hard | 100/100 | 5697/6857 | 83.08% | 372 | 18 | 4 |
| 180 s periods | Easy | 10/10 | 2953/3481 | 84.83% | 87 | 1 | 0 |
| 180 s periods | Medium | 10/10 | 3104/3672 | 84.53% | 125 | 2 | 0 |
| 180 s periods | Hard | 10/10 | 3363/4027 | 83.51% | 204 | 1 | 0 |

See [short matches and paired difficulty run](cohorts.log) and [default-length run](regulation.log). Shootouts are a subset of overtime games. Goal counts sum final scores, including shootout decisions. Hard won 82 of 100 games over Easy using 50 seed pairs with swapped sides. Median defensive delays were 66, 42 and 25 ticks, approximately 550, 350 and 208 ms. Trailing teams released more shots in 20/20 paired late-score comparisons. These are scenario results. A Hard-vs-Hard scoring rate of 20.4 combined goals per default match merits review against player expectations for realism.

The [simulation endurance run](endurance.log) covered 864,000 ticks with 12 checkpoints. Ten complete matches and a partial eleventh elapsed using one shared session. This advances two hours of simulation and does not substantiate any real-time GPU or audio claims.

## Chromium with software WebGL2

All 13 [browser checks](browser.log) exited zero. The [fault tests](faults.log) confirmed that failures propagate. The [production preview](preview.log) loaded from a nested path. Both live scoring scripts scored. The pointer script uses a diagnostic shooting command and Classic sends keys. In ten fixed guarded trials per input each command released one shot. Mouse and virtual pad each scored four and Classic scored ten. Different aiming strategies limit direct comparisons. Intended passes completed 116/145 in four simulated minutes. The five-minute game ended 5–4.

Navigation included the second virtual controller slot, remapping conflicts, persisted preferences and all five mode paths. Audio tests exercised mute and offline output across 15 event categories. A running crowd bed prevents isolating the swell from onset alone. Physical latency, listening quality and controller feel require separate evaluation.

Across [100 browser cycles](cycles.log), post-GC median heap grew from 27,554,494 to 27,800,386 bytes (+0.89%) comparing cycles 11–20 and 91–100. Both windows measured 57 listeners, 31 textures, 176 geometries, 12 actors, one timer and two audio loops. These samples cannot exclude longer-term leaks.

[Lineup and input probes](rigs.log) passed. The asset error was injected deliberately on the second load. Both the [loaded model](hockey-rig-model.png) and [procedural fallback](hockey-rig-fallback.png) reported 12 visible equipped actors. At 480×360 both captures show opposing uniforms, center puck, selected player ring and legible scoreboard. The close camera clips peripheral skaters. These stills do not establish animation quality. The real ArrowRight event reached the page and player X increased from −0.900 to −0.805 m as play started.

## A4 live rendering

The [supplemental browser test](../pause-render.mjs) observes the Vite module through a Playwright response hook. It adds read-only accessors without changing game logic. The [passing run](pause-chase.log) sampled 8 frames in 5.493 seconds for a live shot and 7 frames in 5.606 seconds for a scored goal. Both snapshots stayed identical across all sampled frames and a five-second simulation advance attempt. The lights and banner cleared on resume. After winning possession, pulling the goalie and holding Space, the home line changed from five to six and charge reached 1/96. Confirmed restart returned all sampled fields to their initial values.

Earlier [wrist shot](pause-restart.log) and [stationary skater](pause-final.log) fixtures did not establish charge. Both failed the positive precondition. The final script pursues the puck and explicitly requires possession. The manual simulation clock and software rendering limit these results to state consistency. See replay.test.ts for 600 direct paused ticks and cycles.log for resource counts.
