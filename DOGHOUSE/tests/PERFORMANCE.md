# Android-oriented performance verification

Verified 2026-12-05 using desktop Chrome with a 393×851 touch viewport, device
pixel ratio 3, and 4× CPU throttling. These are simulated mobile conditions,
not measurements on a physical Android device or a guarantee of device FPS.

Baseline: GitHub commit `7690259` (Sites source `bfe9c7577b57873a4ca71ef7fe7af48ff271bf7a`).

| Measurement | Before | After |
| --- | --- | --- |
| Repeated front/back scene setup, WebGL (6 switches) | 121.7–193.6 ms | 0–0.1 ms |
| Repeated front/back scene setup, software | 107.4–162.5 ms | 0–0.6 ms |
| Startup GPU buffers created | 4 | 2 |
| Canvas layout reads during one walk | 35 WebGL / 30 software | 0 |
| Idle host animation | Whole-scene redraw every 110 ms (WebGL) / 280 ms (software) | No idle redraws |

Scene setup measures synchronous `World.set` CPU time, not total presentation
latency or frame rate. Timing varies by host load; cache reuse, buffer limits,
and zero per-frame layout reads are asserted independently by the browser suite.

## Checks completed

- Both WebGL and forced software fallback, including phone and 1280×800 tablet layouts.
- Bounded GPU buffers while visiting all eight rooms; evicted buffers released.
- No idle/background animation frames; lift resumes after backgrounding.
- WebGL context loss and restoration without browser errors.
- Touch navigation, scene drag, activity open/close, and no horizontal overflow.
- All 24 activity rounds solved through controls, all eight patches collected,
  room unlocks, finale, and saved progress verified after reload.
- Music cues pause while hidden and resume in sequence.
- Rebuilt offline bundle starts and restores progress.
- All ten WebGL views (front, back, eight rooms) matched baseline canvas
  screenshots byte-for-byte with the baseline reduced-motion setting at 393×851 and 1280×800 with pixel ratio 3.
- JavaScript syntax and Git whitespace checks passed.

The software fallback intentionally uses fewer pixels to reduce CPU work;
its image is slightly softer on larger screens. First visits still generate new
room geometry; the bounded cache avoids retaining every room on low-memory devices.

Hosts now stay still instead of bobbing at a low refresh rate. This eliminates
idle GPU/CPU work while preserving walking, camera movement, and elevator travel.
The geometry cache retains up to two scene/host pairs and two player meshes
(six live GPU buffers maximum).
