# Showcase quality bar

The audit rated the working game 61/100. Its 87–90 aspiration is a design reference, not a measured release result. Release requires all [GOALS.md](GOALS.md) rows on the same candidate, [TESTING.md](TESTING.md) human gates and no unresolved critical or high defect. No weighted average can excuse a broken system.

| System | Observable standard | Gates |
|---|---|---|
| Application and timing | Fixed steps reproduce plays across frame rates. Pauses and restarts isolate sessions. | A1–A4 |
| Skating and controls | Momentum is visible, aim is independent, a tap produces one action and control changes are predictable. | B1–B3, M1 |
| Puck handling | Protection, contest, receiving and loss follow reachable stick locations. | B4, M1 |
| Physics and checking | No tunneling in the collision matrix, continuous separation and equivalent hit reactions. | B5, C1 |
| Shooting | Distinct timing, readable power, legal goals, controllable placement and repeatable guarded scoring. | C2, C4 |
| Passing | Legal lead routes, contestable bank and lifted passes, matching totals. | A3, C3, D1 |
| Hockey intelligence | One primary challenger, useful outlets, sustained attacks and goal-side recovery. | D1–D4 |
| Difficulty and fairness | Observable differences in decisions with the same physical constraints. | D5 |
| Goalkeeping | Square stance during movement, reachable saves, believable recovery and stoppages. | E1–E2, M2 |
| Rules and pacing | Fair draws, legal transitions, real extra attacker, bounded OT and resolved shootout. | D1, E3–E4 |
| Characters and animation | Identifiable uniforms and roles, visible contact, no pose lock or skating through a fall. | F1–F2, M2 |
| Arena, light and effects | Ice, net, crowd, lighting and marks reinforce play without obscuring it. | F1, F3, M2 |
| Camera | Puck and controlled player stay readable across views, ends and aspect ratios. | F4, M1 |
| Audio and music | Action types are recognizable, synchronized and independently adjustable. | G1, M3 |
| Menus, accessibility and HUD | Navigate every path, recover from invalid preferences, read correct scores and outcomes. | G2–G3, M2 |
| Modes | Local exhibition, demo, practice and shootout enter and exit without state leakage. | G4, T6 |
| Performance and memory | Meet hardware frame budgets with stable resource counts and documented startup cost. | H1–H2 |
| Architecture and QA | Typed boundaries, reproducible failures, protected CI and clean handoff evidence. | A1–A4, H3 |
| Realism and fun | Players report believable movement, agency and replay interest under a fixed evaluation. | M1–M3 |

## Defect policy

Critical means startup or match completion is blocked, state is corrupted, a legal result is wrong or play is repeatedly interrupted at the audited severity. High means a core interaction, fairness rule, supported input, performance floor or required QA gate fails. Medium means localized degradation with a reliable workaround. Low means cosmetic or documentation defects. Log reproduction, expected outcome, impact, owner task and retest. Document remaining medium and low defects in release notes.

## Review discipline

Use the anchored rating scale in TESTING.md. Record per-system medians and participant counts. If a 100-point presentation is needed, convert each median by (median − 1) × 25 and label it human review. Keep engineering pass counts and historical audit judgments separate. Missing evaluations remain unscored.
