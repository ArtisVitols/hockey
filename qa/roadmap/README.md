# Hockey Night development evidence

See [asset inventory](assets.md) and [local measurements](charge/measurements.md) for combined results. Use [the latest local manifest](charge/revision.txt) to identify the tested code. Its first two lines give the Git base and tracked binary diff hash. Remaining SHA-256 values include source, tests, tooling, CI and original assets. From the project root run `tail -n +3 qa/roadmap/charge/revision.txt | sha256sum -c -` to check the listed files. Additional tests may exist after a snapshot. Use the latest entry in [PROGRESS.md](../../PROGRESS.md) for subsequent corrections.

Logs in the parent directory and in current, candidate, recheck, qualification, verified-local, controller and audit are historical development runs. In particular candidate/browser.log contains a genuine Classic scoring failure. Its follow-up is qualification/classic.log. Do not combine passing rows from different builds into a release approval. Node and dependency versions are in charge/environment.log. The serial browser tools use the Playwright Chromium binary and WebGL2 on SwiftShader, mostly with a manual simulation clock and seed 1. Simulation and presentation checks have different scopes.

## Gate index

Each row names the supporting check and any evidence still required. Test files live in src, browser cases in tools. Test output is in the corresponding unit, browser, cohorts, regulation, faults, preview and cycles logs. Formal status and prerequisite tracking live in PROGRESS.md.

| ID | Evidence and limits |
|---|---|
| A1 | check-smoke injects clean, assertion and page exception exits. Workflow orders typecheck, unit, build, Chromium, smoke and nested preview before Pages. Remote deployment has not been run. |
| A2 | replay compares 7,200 tick hashes per run including events, AI assignments, inputs and cosmetic perturbations. Visibility and hitch tests check zero hidden steps, normal resume and bounded catch-up. |
| A3 | ledger exercises shot, draw and pass accounting, wide saves, own goals and deflections. exhibition compares live HUD counts and every result row against diagnostics and sums periods. |
| A4 | bf38cb5e replay, pause.log and cycles.log. Live poses, action timers, puck, banner and lights frozen over 5 s per case. Held charge and pulled goalie reset. 100 cycles passed. |
| B1 | movement and adapters test mirrored locomotion, facing, analog input, three cameras and reversal. Physical control review remains separate. |
| B2 | release, adapters, gamepad, reaction and difficulty cover input edges, recovery and shared wind-up. parity.log and ai-release.log cover live releases. Hardware and sub-poll input remain open. |
| B3 | switching checks pursuit, coverage, receiver, pin boundaries, steering, stun and 240-tick stability. |
| B4 | possession compares mirrored shielding, separation, cooldown, pickup boundaries and 1,000 draws. |
| B5 | contact tests 1,000 four-body starts plus closing, rear and receding cases. Check event and stumble counts are independent. |
| C1 | sweep checks direct and oblique approaches and clearances. nets, horn and league cover cage, posts, line, multi-tick and expiry behavior. |
| C2 | shooting differentiates five profiles and samples 100 paired shots for each accuracy factor. release checks reception edges. Needs M1. |
| C3 | passing checks moving leads, intercepted queues, rounded corners, bank wall count and lifted clearance in both directions. |
| C4 | practice checks repeated reset snapshots. training logs ten guarded attempts per adapter via input events. drive uses a direct diagnostic release and cannot substitute for training. |
| D1 | entry compares Standard and Arcade, entry legality and delayed touch. rules includes icing and faceoff position. |
| D2 | coverage samples 20 settled scenarios and 20 turnover scenarios. Only settled samples enter the coverage ratio. |
| D3 | routes compares five tactical choices across 20 fixtures each. commitment tests route expiry and pressure change. See cohorts for targeted passing. |
| D4 | coverage checks goal-side recovery. commitment checks mirrored containment and lane protection. passing and ledger check physical interceptions and blocks. |
| D5 | difficulty compares reaction time, late score effects and 50 side-swapped seed pairs. Physical speed and cooldown code is common to all tiers. |
| E1 | movement recreates the 25.6 m probe and lateral reversal. Additional independent post-seal video would help evaluate stance quality. |
| E2 | keeper and ledger cover contact regions, corners, outlet, whistle, pressure and save attribution. movement compares screen latency and recovery. Cross-ice sequence review remains. |
| E3 | draw and extra test directional timing, pull, swap and return. modes and classic-drive exercise F10 and F9. |
| E4 | overtime and horn cover lineup, finite OT, clinch, paired rounds, on-ice keeper and timeout. training checks rematch and exit. |
| F1 | exhibition checks twelve ordered previews. rigs compares model and forced fallback. Match uniforms and crowd across all pairings require T7 and M2. |
| F2 | poses measures skeleton transforms for skaters and keepers on both rigs. animation covers recovery. T7 frame capture and M2 remain. |
| F3 | net checks impact location and iceEffects checks idle, braking, profile and reset behavior. Goal and marker review requires T7 and M2. |
| F4 | followCamera checks nine view and aspect pairs. Full device captures and M1 remain. |
| G1 | event-audio and audio measure offline event output, mute and concurrent peaks. crowd.log isolates the danger swell. Hardware latency, loop retention and M3 remain. |
| G2 | exhibition reconciles score and result rows. Human HUD and preview legibility require M2. |
| G3 | preferences, navigation, menu-paths, pausecam and modes cover bindings, settings, confirmation, remapping and viewport sizes. Physical input and M1 remain. |
| G4 | modes enters and exits all game modes. training exercises guarded scoring and standalone shootout. M1 remains. |
| H1 | quality and frameTrace exercise dwell, recovery and overflow. Software timing has no hardware qualification value. |
| H2 | longevity samples 100 accelerated restarts with CDP collection. Hardware traces and two-hour continuous capture remain. |
| H3 | See [hardware matrix](hardware.md), [review sheet](reviews.md), [testing handbook](../../TESTING.md) and [release notes](../../RELEASE_NOTES.md). No release sign-off. |
