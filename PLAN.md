# Hockey Night development roadmap

Read [AGENTS.md](AGENTS.md) first. Use [GOALS.md](GOALS.md) for gates and [PROGRESS.md](PROGRESS.md) for actual status. Each phase is a milestone. Close it only when every task has recorded passing evidence. P0 protects core play or release integrity. P1 completes showcase quality. Both are required. Follow prerequisites before priority. Parallel branches may proceed when independent.

Start A1 → A2 → A3. Then address B1, D1 and E1 early to remove the clock, offside and goalie defects before tuning balance. Recheck the comparison cohort after each gameplay milestone. Estimates total 59–99 engineering days before external art, licensing or player recruitment. They are planning estimates, not deadlines.

Keep exhibition, local multiplayer, AI demo, both rule presets and all camera modes available throughout. Defer online play, season, tournaments, career, penalties, fatigue and full line management until the candidate passes H3. Do not expose speculative menu entries.

## 1. Simulation reliability (P0, 4–7 days)

| ID | Priority | Requires | Task |
|---|---|---|---|
| A1 | P0 | – | Make smoke checks fail reliably and add CI gates |
| A2 | P0 | A1 | Extract session, simulation clock and independent random streams |
| A3 | P0 | A2 | Centralize actions, match events and statistics |
| A4 | P0 | A3 | Own pause, restart, rematch and teardown in the session |

## 2. Skating and puck control (P0, 8–12 days)

| ID | Priority | Requires | Task |
|---|---|---|---|
| B1 | P0 | A2 | Separate skating direction, body facing and stick aim |
| B2 | P0 | A3 | Unify keyboard, mouse, gamepad and AI action execution |
| B3 | P1 | B1,B2 | Improve predictive automatic and manual switching |
| B4 | P0 | B1,B2 | Model reach, receiving, forehand, backhand, protection and contests |
| B5 | P0 | B1,A3 | Resolve checks, overlapping skaters and boards iteratively |

## 3. Scoring and passing (P0, 6–10 days)

| ID | Priority | Requires | Task |
|---|---|---|---|
| C1 | P0 | B4,B5 | Extend continuous puck contacts to sticks, bodies, pads and frame |
| C2 | P0 | B2,B4,C1 | Differentiate wrist, snap, slap, backhand and one-timer releases |
| C3 | P1 | B4,C1 | Constrain lead targets and add bank and elevated passes |
| C4 | P0 | C2,C3 | Build reproducible practice and scoring fixtures |

## 4. Team intelligence and legal attacks (P0, 10–16 days)

| ID | Priority | Requires | Task |
|---|---|---|---|
| D1 | P0 | A3,B1 | Predict legal entry, delayed offside and tag-up |
| D2 | P0 | B3,D1 | Share perception and assign challenger, support and coverage |
| D3 | P1 | C3,D2 | Choose breakouts, cycles, counterattacks, screens and rebounds |
| D4 | P1 | B5,D2 | Coordinate gap control, marking, lane denial and recovery |
| D5 | P1 | D3,D4 | Tune difficulty and score-aware decisions |

## 5. Goalkeeping and match rules (P0, 8–14 days)

| ID | Priority | Requires | Task |
|---|---|---|---|
| E1 | P0 | B1,A2 | Give keepers independent orientation, depth and lateral control |
| E2 | P0 | E1,C1 | Synchronize pad, torso, glove, blocker and stick saves |
| E3 | P1 | B4,D2 | Add directional draws, AI timing and extra attacker |
| E4 | P0 | A4,E2,E3 | Bound overtime and add shootout resolution |

## 6. Presentation and movement (P1, 10–18 days)

| ID | Priority | Requires | Task |
|---|---|---|---|
| F1 | P1 | A3 | Improve silhouettes, gear, numbers, crests and home/away uniforms |
| F2 | P1 | B1,C2,E2 | Layer locomotion, torso, stick and save animation |
| F3 | P1 | F1,F2 | Improve lighting, spray, puck feedback, net response and celebrations |
| F4 | P0 | B3,C3 | Frame puck, receiver, player and relevant goal dynamically |

## 7. Audio, interface and playable content (P1, 7–12 days)

| ID | Priority | Requires | Task |
|---|---|---|---|
| G1 | P1 | A3,F2 | Layer blade, contact, crowd, arena, menu and music audio |
| G2 | P1 | A4,F1 | Upgrade matchup, live HUD and final statistics |
| G3 | P1 | B2,G2 | Unify settings, accessibility and navigation |
| G4 | P1 | C4,E4,G3 | Expose free skate, shooting practice and standalone shootout |

## 8. Performance and showcase validation (P0, 6–10 days)

| ID | Priority | Requires | Task |
|---|---|---|---|
| H1 | P0 | A2,F3,F4 | Instrument frame cost and implement scalable rendering |
| H2 | P0 | A4,G4,H1 | Profile allocations and validate long-session stability |
| H3 | P0 | D5,E4,F4,G1,G4,H2 | Qualify release, document limitations and reproduce results |
