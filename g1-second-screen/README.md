# G1 Second Screen

This folder holds the Even Realities G1 work in the nsm repo. The goal is to put custom firmware on the
G1 so the glasses can show a mirrored part of a PC screen.

Based on **ScouterKit** (MIT, vendored in `vendor/scouter_kit/`, demo videos left out). ScouterKit is
open firmware (`g1v0`) for the G1's two nRF5340 arms, plus host libraries. It is the approach behind the
r/EvenRealities post "I made Even G1s a second screen":
https://www.reddit.com/r/EvenRealities/comments/1xs35w1/i_made_even_g1s_a_second_sceen/

| | Stock Even firmware | ScouterKit g1v0 |
|---|---|---|
| Usable display | 576 × 136 | **640 × 480 per eye**, 16 grey levels |
| Bitmap transfer | ~6 s per image | ~10–13 KB/s per arm, only changed pixels sent (up to 30 fps for video) |
| Host | Even app on phone | Any Linux PC (BlueZ), or phone/IoT through the protocol |

## What the Reddit demo shows

The demo video is 14 s long and filmed through the lens:
1. A **`PHONE // STATUS`** title card, then a status bar: clock, battery and link icons.
2. A **`LAPTOP // TERMINAL`** card, then a full-screen **text terminal**. It has a top bar (clock `12:51`,
   widgets) and a live Claude Code session ("Version 0.52 is installed on your phone… reconnected both arms, and
   the terminal is back on the glasses").
3. A splash screen, "YOUR COMPUTER, ON YOUR GLASSES", and the panel switching off to a single dot.

**What this means for the build:**
- The demo sends **text, not screen pixels**. Rows of glyphs are drawn in the glasses' own font, and only the
  rows that change are sent. That is why it stays sharp and fast.
- The **phone is the relay**. It holds both arms over Bluetooth and the laptop's terminal session.
- ScouterKit already does both. `go/examples/term` is a terminal from the PC. `examples/ssh` is an Android app
  that keeps a mosh session and mirrors its terminal on the glasses. `go/examples/dashboard` is a status
  screen that runs on the arms.

`host/second_screen.py` (a pixel mirror) is the fallback for GUI windows that have no text form.

## Layout

| Path | What |
|---|---|
| `host/second_screen.py` | **The second-screen app.** Captures a screen region or monitor, converts it to G1 greyscale, and streams it to both eyes |
| `vendor/scouter_kit/g1_firmware/` | The firmware: source, build containers, Renode emulator tests, `flash.py` installer |
| `vendor/scouter_kit/python/` | Python bindings used by `host/` |
| `vendor/scouter_kit/go/examples/` | Reference apps: `videoplay`, `term`, `dashboard`, `teleprompter`, `captions`, `g1` notifications |

## ⚠️ Read before flashing

These risks come from `vendor/scouter_kit/g1_firmware/README.md`:
- **You can't go back to the firmware you have now.** Only Even's public 1.6.6, 1.5.6 or 1.3.6 can be reinstalled.
- **An image that never brings Bluetooth up bricks the arm.** Fixing that means opening the arm. Flash only images that passed `gate.sh`.
- **Keep the power on while flashing.** Flash with charged arms in the case and the case on USB. Losing power during the ~20 s copy is the main danger.
- **The Even app stops working with g1v0**, and flashing probably voids the warranty.

## Steps

### Phase 0: Prepare (no risk)
1. Get a Linux PC (Debian 13 / Ubuntu 24.04+) with a BLE adapter and BlueZ 5.82 or newer.
2. Install the packages:
   ```bash
   sudo apt install podman uidmap passt fuse-overlayfs git curl build-essential pkg-config libsystemd-dev python3-venv
   ```
3. Make a Python environment:
   ```bash
   cd g1-second-screen && python3 -m venv .venv && .venv/bin/pip install -r vendor/scouter_kit/tools/requirements.txt -r host/requirements.txt
   ```
4. Build the host library:
   ```bash
   vendor/scouter_kit/python/build.sh && .venv/bin/pip install -e vendor/scouter_kit/python
   ```
5. Try the second screen on the **emulated** glasses (no hardware needed). This step was checked in this repo:
   ```bash
   .venv/bin/python host/second_screen.py --emulator --image some.png --frames 10 --save out.png
   ```

### Phase 1: Build and check the firmware (no risk)
Run these from `vendor/scouter_kit/g1_firmware/`:

6. Set up the build once. This uses about 4 GB and downloads NCS v2.5.1, the Zephyr SDK and Even's 1.6.6 images, checked by SHA-256:
   ```bash
   scripts/setup.sh build
   ```
7. Build the image:
   ```bash
   scripts/build.sh 0.5.40
   ```
   The output is `work/build/g1v0-v0540/zephyr/app_update.bin`. **Never commit it**, because it contains Even's binaries.
8. Run the emulator tests. **Every test must pass.**
   ```bash
   scripts/setup.sh emulator && scripts/gate.sh 0.5.40 all
   ```

### Phase 2: Flash the glasses (the irreversible part, left arm first)
9. Put the glasses in the case with the lid open and the case on USB. Turn the **phone's Bluetooth off**.
10. In `bluetoothctl`, run:
    ```
    agent NoInputNoOutput
    default-agent
    pairable on
    scan le
    ```
    Note the `Even G1_NN_L_…` and `…_R_…` addresses, then run `pair LEFT_ADDR`.
11. Check the arm:
    ```bash
    python3 flash.py --ble LEFT_ADDR --stock list
    ```
12. Install. Type `yes` when it asks:
    ```bash
    python3 flash.py --ble LEFT_ADDR --stock --side L install work/build/g1v0-v0540/zephyr/app_update.bin
    ```
    Write down the **new address** it prints.
13. Pair with the new address:
    ```bash
    python3 ../tools/arm_pair.py NEW_LEFT_ADDR
    ```
14. Check that the arm answers. You should see `"proto": 5` and `"encrypted": true`:
    ```bash
    python3 ../tools/g1host.py --ble NEW_LEFT_ADDR hello
    ```
15. Draw a test grid and look through the left lens:
    ```bash
    python3 ../tools/g1host.py --ble NEW_LEFT_ADDR grid --label LEFT --verify
    ```
16. Repeat steps 10–15 for the **right** arm with `--side R`.

### Phase 3: Run the second screen
17. **Terminal mode** (what the demo shows). Run it on the laptop from `vendor/scouter_kit/go`. It needs Go 1.22+:
    ```bash
    go run ./examples/term
    ```
    Anything you run in that shell, including `claude`, appears on both eyes as sharp text. Add
    `go run ./examples/dashboard` for the status screen that appears when you tilt your head up.

    **Pixel-mirror mode** (for GUI windows). Mirror the whole primary monitor:
    ```bash
    .venv/bin/python host/second_screen.py
    ```
    Or mirror one region, inverted for light-themed apps:
    ```bash
    .venv/bin/python host/second_screen.py --region 0,0,1280,800 --fps 8 --invert
    ```
18. Tune it:
    - Black is see-through on the lenses, so use dark themes.
    - `--gamma 2.2` brings out mid-tones.
    - Text needs to be large: the virtual display is 740 × 471 with the default eye offset `dx=100, dy=9`.

### Phase 4: Planned upgrades
- **Virtual monitor:** use a headless display (`xrandr --setmonitor`, a dummy plug, or a Wayland `wlr` virtual output) at 740×471, so the glasses become a real *extra* screen rather than a mirror.
- **Lower latency:** switch from 16-level bitmaps to the 2-level `VIDEO` records from `go/examples/videoplay`. That is much less data, so frame rates can reach 30 fps.
- **Head tracking:** use the IMU (`go/examples/cube`) to pan a larger virtual desktop as the head turns. Use the TouchBar to pause and recentre.
- **Phone relay (the demo's architecture):** build `examples/ssh` (Android, GPL-3.0) so the phone holds both
  arms and a mosh session to the laptop. Then add the demo's mode switcher: `PHONE // STATUS` and
  `LAPTOP // TERMINAL` title cards, and a top bar with the clock and battery. You can switch modes with the
  TouchBar or head tilt.
- **Standalone apps:** VM programs that run on the glasses with no host, such as a clock or notifications (`python/examples/vmclock.py`, `notify.py`).

### Undo: restore Even's firmware
Run from `vendor/scouter_kit/g1_firmware/`:
```bash
scripts/fetch_stock.sh 1.6.6
```
```bash
python3 flash.py --ble NEW_LEFT_ADDR --side L restore 1.6.6
```
Then do the same for the right arm. Remove both arms from `bluetoothctl` and pair the glasses with the Even app again.

## Licensing
ScouterKit is MIT (`vendor/scouter_kit/LICENSE`), except `examples/ssh/`, which is GPL-3.0. Third-party
notices are in `vendor/scouter_kit/third_party/`. Even's firmware binaries are never stored here.
