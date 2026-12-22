# Hockey Night development build

This is a local development build. Public showcase qualification is open. The hosted game may be older.

## What players can try

- Pick a home and away club, select Standard or Arcade, and play solo, locally with a controller, or watch AI teams. Practice includes free skate, open net, guarded slot, breakaway and passing. Standalone shootout is also available.
- Use the stick to protect the puck under pressure, skate backwards, switch to an intended receiver and queue a one-timer. Wrist, slap, snap and backhand shots have different preparation and flight. Bank and saucer passes add alternatives to a direct pass.
- Time the draw and choose a wing. In Standard, watch for the tag-up prompt. Pull the goalie for a sixth skater. Tied games have one sudden-death overtime and, if needed, a shootout.
- Opponents anticipate loose pucks, assign a challenger and slot defender, and adapt their late-game decisions to the score. Goalie positioning, screens, butterfly recovery and defensive-zone covers affect play.
- The scoreboard and final summary use match events. A separate shootout decision reconciles regulation and overtime totals with the final score.

## Technical changes

The browser and simulation tests share a seeded 120 Hz session. Collision checks sweep the puck against players and goal hardware. Shot preparation can be interrupted. Match timing, input reset, skater switching, statistics, camera fit and render quality have dedicated checks. Both the mannequin and procedural rig use the same authored movement clips and generated sweaters. All new music and effects use Web Audio. No new external service or runtime dependency is required.

## Known limitations

- Physical gamepad, real WebGPU and WebGL2 frame budgets, continuous two-hour rendering, device audio latency and independent play, visual and listening reviews are outstanding. Software-rendered browser tests cannot establish those results.
- Hard versus Hard averaged 20.4 combined goals across ten default-length games. Review scoring pace during human playtests.
- Classic auto-aim deliberately chooses between two projected corner lanes. It scored more often in the fixed guarded drill than the scripted mouse or pad inputs. Human difficulty and perceived fairness remain open.
- The passing drill uses stationary targets. Game rules are a simplified exhibition format. The Playwright suite uses virtual controllers and accelerated clocks for most gameplay checks.
- Production compilation warns about the Three.js-heavy JS chunk. Local compressed bundle size is recorded in the build log. Real cold-start comparisons and release asset rights review remain open.

See [README.md](README.md) for controls and recovery, [the evidence index](qa/roadmap/README.md) for coverage and [PROGRESS.md](PROGRESS.md) for verification status.
