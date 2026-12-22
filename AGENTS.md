# Hockey Night engineering instructions

## Start and resume

Read [PROGRESS.md](PROGRESS.md), [PLAN.md](PLAN.md), [GOALS.md](GOALS.md), [TESTING.md](TESTING.md) and [QUALITY.md](QUALITY.md). Consult [CLAUDE.md](CLAUDE.md) for architecture and workstation quirks and [README.md](README.md) for usage. Confirm current code and installed tools when older guidance differs. User scope governs the session. A documentation or audit request does not authorize implementation.

Run `git status -sb`, `git diff --stat`, `git diff --cached --stat` and inspect relevant untracked files. Preserve unrelated work and original assets. Never discard changes to obtain a clean baseline. Record the starting revision and worktree state. Do not push, publish, replace assets or introduce paid services without authorization. Pushing main triggers Pages deployment.

## Autonomous cycle

1. Within authorized scope choose the highest-priority ready task. Check prerequisites, reproduce the issue, note the baseline and set ACTIVE. If blocked by a missing device, record the gap and continue independent work.
2. Write a failing regression or a repeatable measurement. Implement the smallest cohesive change addressing the cause. Keep stages reviewable and avoid unrelated formatting.
3. Run focused tests, T1 and all applicable [GOALS.md](GOALS.md) protocols. Diagnose failures, fix and repeat. Preserve all failed seeds. Never weaken a check, exclude a difficult case or count a rerun alone as a fix.
4. Record evidence and decisions in PROGRESS.md. Use PARTIAL for implemented work awaiting evidence. Use VERIFIED only when every criterion and prerequisite passes on an identified revision. Reopen affected rows after regressions. Update docs alongside behavior changes.
5. Continue ready work without asking about routine engineering decisions. Escalate only material scope changes, destructive actions or genuine blockers. End with tested results, omissions and the next reproducible step.

## Engineering rules

- Keep strict TypeScript 5.9, noUncheckedIndexedAccess, Vite relative assets, WebGPU and WebGL2. Use the existing lockfile. Justify and document any dependency change. Prefer tested pure functions over adding frameworks.
- Use metres, seconds, radians and a 120 Hz fixed simulation. Keep game, physics and AI independent of DOM, Web Audio and scene objects. Three.js math types are permitted. Rendering interpolates snapshots and consumes events. Gameplay timing belongs to simulation ticks.
- Give session state one owner. Use separate simulation and cosmetic random streams. Resolve human and AI actions through the same eligibility, cooldown and physics rules. No speed bonuses by difficulty. Exclude controlled bodies from AI. Derive ends from match period, never initial team colors or array order.
- Preserve both keyboard schemes, gamepad, local multiplayer, AI demo, existing URL options and window.__game diagnostics. Add compatible diagnostics behind development controls. Preserve procedural fallback and document sources and rights for new media.
- Centralize tunable constants with units. Bound pools and catch-up work. Dispose owned timers, listeners, GPU objects and audio nodes. Measure before optimizing. Ship only functional navigation and accessible settings.
- Keep task IDs stable across the three registers. New scope needs dependencies, priority, protocol, threshold and OPEN row. Explain changed targets and preserve the original baseline. Never infer subjective quality from automated results.
