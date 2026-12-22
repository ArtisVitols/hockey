# Hardware and capture matrix

| Profile | Machine and runtime | Required evidence | Status |
|---|---|---|---|
| Local diagnostic | Linux x86_64, Intel Core i3-4170, Chromium 149.0.7827.55, ANGLE SwiftShader 5.0.0, WebGL2 | Startup, function and counter integrity | Probe passed. Three frames only. See current/profile.log. |
| Desktop | Discrete GPU, High, 1920×1080 | Three five-minute samples, baseline, GPU and driver identifiers, browser, refresh, AC state | Unavailable |
| Laptop | Integrated GPU, Low, 1280×720 | Same measurements | Local Intel render node lacks access. No headed display available. |
| WebGPU and WebGL2 | Both physical backends | Time-aligned 60 FPS video including both rigs, releases, hits, recoveries and HUD | Unavailable |
| Audio | Speakers and headphones | Device onset, levels, event counts, M3 | Offline Chromium samples only |
| Controls | Standard controller and keyboard | Local two-player match, drift, unplug and recovery | Virtual controller only |
| Endurance | Continuous two-hour real rendering | Heap, listeners, timers, audio loops, GPU resources every ten minutes | Unverified |

Each physical trace needs a build manifest, machine code, exact CPU and GPU, graphics driver, browser and OS versions, active renderer, refresh and power settings, quality, resolution, trial and seed. Attach frame data, startup time, p95 CPU, median FPS, p95 and p99 frame time, slow frame rate, GPU timing if available, dropped simulation time, draws, textures, heap and reference deltas. Keep the software probe separate from hardware acceptance. See [TESTING.md](../../TESTING.md).

For a quick run on a player's own PC use the [play test checklist](play-checklist.md). It does not replace the traces above.
