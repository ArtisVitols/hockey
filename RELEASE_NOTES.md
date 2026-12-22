# Hockey Night development build

This is a local development build. Public showcase qualification is open. The hosted game may be older.

## What players can try

- Pick a home and away club, select Standard or Arcade, and play solo, locally with a controller, or watch AI teams. Practice includes free skate, open net, guarded slot, breakaway and passing. Standalone shootout is also available.
- Use the stick to protect the puck under pressure, skate backwards, switch to an intended receiver and queue a one-timer. Wrist, slap, snap and backhand shots have different preparation and flight. Bank and saucer passes add alternatives to a direct pass.
- Win a power play when the opponent trips, interferes or hits from behind, and kill penalties of your own. Goals are replayed in slow motion with scorer and assist.
- Time the draw and choose a wing. In Standard, watch for the tag-up prompt. Pull the goalie for a sixth skater. Tied games have one sudden-death overtime and, if needed, a shootout.
- Opponents anticipate loose pucks, assign a challenger and slot defender, and adapt their late-game decisions to the score. Goalie positioning, screens, butterfly recovery and defensive-zone covers affect play.
- The scoreboard and final summary use match events. A separate shootout decision reconciles regulation and overtime totals with the final score.

## Technical changes

The browser and simulation tests share a seeded 120 Hz session. Collision checks sweep the puck against players and goal hardware. Shot preparation can be interrupted. Match timing, input reset, skater switching, statistics, camera fit and render quality have dedicated checks. Both the Blender-built players and the procedural fallback use the same authored movement clips. All new music and effects use Web Audio. No new external service or runtime dependency is required.

## Known limitations

- Physical gamepad, real WebGPU and WebGL2 frame budgets, continuous two-hour rendering, device audio latency and independent play, visual and listening reviews are outstanding. Software-rendered browser tests cannot establish those results.
- AI matches average about 10.6, 8.3 and 9.6 combined goals on Easy, Medium and Hard (`node tools/balance.mjs`). Hard averaged 20.4 before goalies gained skill levels. Scoring against people still needs playtests.
- Penalties are not called in overtime or shootouts, and time left in the box ends with regulation. A third foul by a team already two men short is not called.
- Classic auto-aim deliberately chooses between two projected corner lanes. It scored more often in the fixed guarded drill than the scripted mouse or pad inputs. Human difficulty and perceived fairness remain open.
- The passing drill uses stationary targets. Game rules are a simplified exhibition format. The Playwright suite uses virtual controllers and accelerated clocks for most gameplay checks.
- Production compilation warns about the Three.js-heavy JS chunk. Local compressed bundle size is recorded in the build log. Real cold-start comparisons and release asset rights review remain open.

See [README.md](README.md) for controls and recovery, [the evidence index](qa/roadmap/README.md) for coverage and [PROGRESS.md](PROGRESS.md) for verification status.
