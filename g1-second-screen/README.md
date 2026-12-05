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

**The app in the demo is Vox.** Vox is an Android app in prunewhip's ScouterKit fork, under
[`examples/ssh` on the `phone-termux-screen` branch](https://github.com/prunewhip/scouter_kit/tree/phone-termux-screen/examples/ssh)
(reviewed at commit `12b027fe4b912348e477befac297f424bcee5351`). Its **Preview** mode (Alt+D) is the tour in the
video: phone screen, phone terminal, laptop screen, then laptop terminal, each opening with a full-screen title card.

How Vox works:
- **The phone is the hub.** One foreground service holds both arms over Bluetooth.
- **Sources** are terminals (mosh/SSH to a laptop, or Termux on the phone itself), the phone's screen (Android
  screen sharing), and a laptop's screen (the `vox-screen` helper over SSH sends grey PNG frames, about 5 fps).
- **Switching** uses the TouchBar (left hold: next source), Alt+arrows on a Bluetooth keyboard, or a Quick
  Settings tile. The display shows when you look up and hides when you look down.
- **Extras:** a dashboard, voice commands, live captions, a trackpad pointer, and more. `AGENT_GUIDE.md` in the
  fork lists every feature and the file it lives in.
- **Limits:** screens are slideshows (5–30 fps), not video. It uses noticeable battery. It asks for many Android
  permissions. Vox is **GPL-3.0**.

`host/second_screen.py` in this folder is a simple PC-only pixel mirror. You can use it before you set up a phone,
or on its own.

## Layout

| Path | What |
|---|---|
| `ios/` | **iPhone app** (Vox's job, rebuilt for iOS); see `ios/README.md` and the tailored ideas in `ios/USE_CASES.md` |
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

### Phase 3: Install Vox on the phone (the demo's setup)
17. **Try it with no risk first.** Install `scouter-phone-emulated-debug.apk` from the fork's
    [`scouter-phone-latest` release](https://github.com/prunewhip/scouter_kit/releases/tag/scouter-phone-latest).
    It has two emulated arms built in. Then install `scouter-phone.apk` (Android 12+), or build it yourself from
    the fork's `examples/ssh` with `./gradlew assembleGlassesDebug`.
18. **Pair the glasses.** With the glasses in the open case, pair each arm in Android's Bluetooth settings.
    Then in Vox, go to Settings → Glasses → "Use the bonded glasses". This uses one of each arm's 3 bond
    slots, so the PC from Phase 2 keeps its pairing.
19. **Terminal on the phone.** In [Termux](https://termux.dev), download and run the fork's setup script:
    ```bash
    curl -fsSLO https://raw.githubusercontent.com/prunewhip/scouter_kit/phone-termux-screen/examples/ssh/termux/scouter.sh && bash scouter.sh
    ```
    Read `scouter.sh` before you run it. Then in Vox, choose Settings → Terminal server → "Termux on this phone".
20. **Laptop terminal.** On the laptop, install `openssh-server`, `mosh` and `tmux`. In Vox, add the laptop as a
    server with the command `tmux new -A -s main`. Run `claude` in that tmux session, and it shows on the glasses
    as in the video.
21. **Laptop screen.** Copy the fork's `examples/ssh/server/vox-screen` to `~/.local/bin/` on the laptop. It
    needs X11 and GStreamer, which an Ubuntu desktop already has. Vox then lists the laptop's screen as a
    source.
22. **Allow permissions.** Grant Nearby devices and notifications, the "Vox keyboard shortcuts" accessibility
    service for hotkeys, notification access for the dashboard, and screen sharing for the phone's screen.
23. Press **Alt+D** (or tap **Preview on the glasses**) to play the demo tour.

### Phase 3b: PC only, no phone
- **Terminal:** run this from `vendor/scouter_kit/go`. It needs Go 1.22+ and was build-checked here:
  ```bash
  go run ./examples/term
  ```
- **Screen mirror:** mirror the whole primary monitor, or one region:
  ```bash
  .venv/bin/python host/second_screen.py
  ```
  ```bash
  .venv/bin/python host/second_screen.py --region 0,0,1280,800 --fps 8 --invert
  ```
  Black is see-through on the lenses, so use dark themes. `--gamma 2.2` brings out mid-tones.

### Phase 4: Make it your own
- **Fork Vox** and keep only the sources and panels you use. The fork's `AGENT_GUIDE.md` has recipes for
  adding a source, hotkey or panel. You could also have Claude Code read it and walk you through the setup.
- **Extended desktop:** `VOX_DUAL=1` in `vox-screen` gives the glasses a monitor of their own above the
  laptop's screen, rather than a mirror.
- **Head tracking:** use the IMU (`go/examples/cube`) to pan a wider virtual desktop as your head turns.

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
ScouterKit is MIT (`vendor/scouter_kit/LICENSE`), except `examples/ssh/`, which is GPL-3.0. Vox (the
prunewhip fork) is GPL-3.0. It is linked here, not copied, so this repo's other code stays under its own licence. Third-party
notices are in `vendor/scouter_kit/third_party/`. Even's firmware binaries are never stored here.
