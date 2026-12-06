# G1 Screen for iOS

An iPhone app that turns Even Realities G1 glasses running ScouterKit's `g1v0` firmware into a second screen.
It does the same job as the Android app **Vox** (prunewhip's fork, see `../README.md`), rebuilt for iOS.

> **Status: a first version that has never been built.** The Bluetooth bridge (`Core/`) compiles and passes its tests against the real ScouterKit core, with both GCC and clang/libc++. The laptop helper (`server/g1-screen`) was tested on a virtual display. The Swift app has **not been compiled**: there is no Xcode here (its files pass the Swift 6 parser on Linux, but the iOS frameworks can't be type-checked there). Expect a few small fixes on the first build in Xcode, mostly around the Citadel and SwiftTerm APIs.

## What it shows

| Screen | What | Controls |
|---|---|---|
| **PHONE // STATUS** | Clock, date, the next events (Calendar), today's reminders, and the glasses' and phone's batteries | — |
| **LAPTOP // TERMINAL** | A shell on your computer over SSH (tmux by default), drawn as text, so you can run `claude` on the glasses as in the demo | Phone keyboard and a key row (esc, tab, ^C, arrows, ⇧⇥) |
| **LAPTOP // SCREEN** | The computer's desktop as grey frames, about 5 fps | — |
| **CODE // PALS** | A resuscitation timer for simulation and teaching: 2-min CPR cycles, epinephrine due times, shock count, and a weight-based dose card (same formulas as CloseDose's `code-simulator.js`), with an exportable log | TouchBar: tap = check, double tap = epinephrine, triple tap = shock |
| **NOTES // PROMPTER** | Any text, one page at a time: speaker notes, checklists | Tap = next page, double tap = back |

**On every screen:**
- Hold the **right** TouchBar for the next screen. Hold the **left** for the previous one.
- **Only when I look up** shows the display only while your head is tilted up. It has 5° of hysteresis, so it doesn't flicker at the edge.
- **Shortcuts and Siri:** use *Show on Glasses* (text) and *Next Glasses Screen*. You can also open `g1screen://show?text=…`.

## How it improves on Vox

| | Vox (Android) | G1 Screen (iOS) |
|---|---|---|
| Protocol | ScouterKit core via JNI | The same core (MIT), compiled into the app; only the Bluetooth link is new (`GlassesLink.swift` → `Core/skios.cpp`) |
| Drawing | GPL-3.0 C++ programs that run on the glasses | Screens are drawn on the phone with CoreGraphics. The core uploads only the pixels that changed, and the newest frame always replaces the one waiting, so the glasses never lag behind. No GPL code is used, so the app can go on the App Store. |
| Visible area | Terminal sized to the area both eyes see | Everything is drawn only in the area both eyes see (540 × 471), so the two eyes always agree |
| Hiding | Panel off, picture resent | The picture stays in the glasses' memory. Showing it again costs one draw command, not a new upload. |
| Laptop screen | `vox-screen`: X11 only, about 5 fps | `server/g1-screen`: **macOS and Linux**. **Live** mode uses the firmware's video codec (see below), and the view follows the mouse 1:1 so text stays sharp. Unchanged frames aren't sent. |
| Automation | Accessibility hotkeys | **App Intents**: Shortcuts, Siri, Focus and personal automations (such as "when I arrive at the hospital, show my schedule") |
| Security | SSH key in the Android keystore | Ed25519 key in the Keychain (this device only). Host keys are trusted on first use, and a changed key is refused. |
| Reconnecting | Backoff 3, 5, 8, 12, 20, then 30 s | The same backoff, plus iOS Bluetooth state restoration |

### What iOS doesn't allow (and what to use instead)
- **No Termux** on iOS. The terminal needs a computer: laptop, home server or cloud VM. An a-Shell or iSH bridge is possible later.
- **No direct mirroring of the phone's own screen** yet. Use a Mac instead: open **iPhone Mirroring** (macOS 15+) or AirPlay the iPhone to the Mac (AirPlay Receiver), then in Settings set the laptop screen's Window to `iPhone Mirroring`. A native ReplayKit version is on the roadmap.
  *Untested caveat:* iPhone Mirroring locks the iPhone while it runs. G1 Screen keeps going in the background
  while it is sending to the glasses (Bluetooth background mode), but if iOS suspends it, use AirPlay instead.
- **No reading other apps' notifications.** Use Shortcuts automations with *Show on Glasses* instead.
- **Hardware keyboard hotkeys** only work while the app is in the foreground. The TouchBar works all the time.

## Laptop screen: speed

The link carries about 10–13 KB/s per arm, so what limits speed is how many bytes each frame needs.
These counts were measured on emulated arms at 540 × 471 (one packet is up to 244 bytes):

| Mode | Packets per frame | Speed |
|---|---|---|
| Old: 16 greys with dithering (what Vox does) | 170–530 | 0.1–0.3 fps |
| **Detail:** 16 greys, no dithering | 2–276 | 1–5 fps for text |
| **Live:** 1-bit, firmware video codec (`sk_g1_video`) | 1–22 | **15–30 fps** for typing, cursor and windows |

- **Live** sends only what changed, range-coded against the previous frame on the glasses.
  The phone keeps at most one frame in flight and always sends the newest, so there is no lag build-up.
- **Follow the mouse** (default): a 540 × 471 window at 1:1 around the mouse. It moves only when the mouse
  nears an edge, so the frames stay the same and cost nothing. Shrinking a whole 1080p desktop to the glasses makes text unreadable.
- **Fit the whole desktop** (a Settings switch) shows everything at once, shrunk 3–5× on a typical laptop.
  Good for seeing where windows are; for reading small text use Detail mode or Follow.
- **Light themes** are inverted automatically (black is see-through on the G1).
- **Sharpen when still** (on by default): a second after a Live picture stops moving, the same picture is
  redrawn in 16 greys. The 1-bit and 16-level pictures both stay in the glasses' memory (about 185 of 256 KB),
  so each switch sends only what changed: the parts that move go 1-bit again, and the rest stays sharp
  (checked on the emulated arms).
- **Tap to zoom:** on the laptop screen, a TouchBar tap steps through the chosen view, 1:1 around the mouse,
  and 2× (pixels doubled, still crisp); a double-tap steps back. The change goes to `g1-screen` on its stdin, so it
  is instant, with no restart. A pinch on the phone's touchpad does the same.
- **The mouse pointer is drawn in**, since screen captures leave it out.
- Fast scrolling still costs a lot (about 2–3 fps). See the roadmap.

## The iPhone as the laptop's touchpad

The **Laptop** tab has two modes, **Touchpad** and **Terminal**. What you pick there is also what the glasses show.
Touchpad mode turns the phone into a touchpad and keyboard for the computer, so you can work the
laptop screen on the glasses without touching the laptop:

| On the phone | On the computer |
|---|---|
| Drag one finger | Move the pointer (faster swipes go further) |
| Tap · two-finger tap | Click · right-click (two taps: double-click) |
| Two fingers | Scroll (content follows your fingers) |
| Hold, then drag | Drag (select text, move windows) |
| Pinch | Zoom the glasses' view in or out |
| Keyboard button | Type on the computer, letter by letter |

Glasses you've used before connect by themselves when the app opens. While look-up mode hides the display, the
laptop stops capturing until it shows again.

It drives `server/g1-input` on the computer over the same SSH connection. Moves are combined and sent at most
60 times a second. Opening the tab puts the laptop screen on the glasses. On a Mac, also allow
`sshd-keygen-wrapper` under System Settings → Privacy & Security → **Accessibility** (to move the mouse and type).

## On a Mac

- **Native helper.** On a Mac with Xcode's command line tools (`xcode-select --install`), *Install on the
  laptop* also builds `g1-mac` from `server/g1-mac.swift` with the Mac's own `swiftc`. `g1-screen` and
  `g1-input` hand over to it, so the app is unchanged. It captures with ScreenCaptureKit (the API macOS
  supports, sending frames only when the screen changes, following the mouse in the capture itself) and
  drives the pointer with CGEvent; no Python packages are needed. Set `G1_PYTHON=1` to use the Python path.
- **Find the Mac.** Settings lists computers on the same Wi-Fi with Remote Login on: tap one, add your user
  name. If the Mac refuses the connection, the checklist says to turn on Remote Login.
- **Permissions** are asked for once, for `sshd-keygen-wrapper`: Screen Recording and Accessibility.
- **Low Power Mode** on the iPhone lowers Live from 20 to 10 fps.
- **Reader.** The *Reader* screen shows the text you're working in on the Mac (the focused field, a
  document, the terminal's last lines, from the Accessibility API) as text in the glasses' own type, with
  the caret's line bright. It is sharp at any size and sends a few hundred bytes only when the text changes,
  where the screen picture sends pixels. Tap the TouchBar for bigger type, double-tap for smaller.

## Without opening the app

- **Siri, Shortcuts, the Action button:** *Pause G1 Screen*, *Show Reader on G1 Screen*, *Next screen*,
  *Zoom*, *Show text*. Set the Action button to the *Pause Glasses* shortcut for a one-press blank.
- **Live Activity:** while the glasses are connected, the Lock Screen and the Dynamic Island show what
  they show, the computer and the battery, with a pause button.
- **TouchBar:** hold right or left to switch screens; tap and double-tap act on the screen (zoom, type size,
  pages).
- **Builds:** `.github/workflows/g1-ios.yml` builds the app, its widget and `g1-mac` on a macOS runner for
  every change.

## Staying connected

- **Tailscale** (free for personal use) gives your computer one name that works at home, at work and on
  cellular, with no router setup. Install it on the iPhone and the computer, sign both in to the same
  account, and put the computer's Tailscale name (e.g. `my-laptop`) in Settings → Computer → Host.
- **One connection:** the terminal, the laptop screen and alerts share one SSH login, each on its own
  channel, so switching sources needs no new login.
- **Back at once:** when the network changes (Wi-Fi to cellular, a new Wi-Fi), the app drops the old
  connection and reconnects straight away, instead of waiting for it to time out. After more than 20 s in
  the background (iOS cuts network connections there), it reconnects as soon as you open it. tmux keeps the
  terminal's session, so you're back where you were.

## Alerts on the glasses

`server/g1-notify` puts a short alert at the top of the glasses for 6 s, over whatever is showing, and the
phone gives a haptic tap. It's installed with `g1-screen` (Build and run, step 5). Any script can use it:
```bash
make test && g1-notify "Tests passed" || g1-notify "Tests FAILED"
```
**Claude Code:** to see on the glasses when Claude needs you or has finished, add this to
`~/.claude/settings.json` on the computer:
```json
{
  "hooks": {
    "Notification": [{ "hooks": [{ "type": "command", "command": "~/.local/bin/g1-notify" }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "~/.local/bin/g1-notify" }] }]
  }
}
```
With no text, `g1-notify` reads the hook's details and shows, for example, "nsm: Claude needs your
permission to use Bash" or "nsm: Claude is done". Settings → Alerts → **Test alert** checks the glasses side.
Keep patient details out of alerts.

## Build and run (on a Mac)

1. Install Xcode 16 or newer, then XcodeGen:
   ```bash
   brew install xcodegen
   ```
2. Generate the Xcode project:
   ```bash
   cd g1-second-screen/ios && xcodegen generate && open G1Screen.xcodeproj
   ```
3. In Xcode, set your Team and a bundle ID (`options.bundleIdPrefix` in `project.yml`), then run on your iPhone. Bluetooth doesn't work in the Simulator.
4. **First connection:**
   - The glasses must already run `g1v0` (`../README.md`, Phases 1–2).
   - Put them in the open charging case and tap **Connect**.
   - Accept iOS's Bluetooth pairing request for each arm. Each arm keeps 3 bonds, and the iPhone takes one.
5. **Terminal and laptop screen:** the Glasses tab shows a **setup checklist** until everything works. Each step
   says what's wrong and has the button that fixes it, and the list folds away when all six steps are done:
   glasses, computer, sign-in, laptop helpers, screen access, touchpad access.
   - In Settings, add your computer (or tap it under *On this Wi-Fi*), then **sign in once with its password**
     in the checklist: the app adds its own key to `~/.ssh/authorized_keys` and doesn't keep the password.
     Settings keeps several computers; the Laptop tab's menu switches between them.
   - On macOS, also turn on System Settings → General → Sharing → Remote Login.
   - **Install on the laptop** (in the checklist) copies the three helpers, which are bundled in the app, to
     `~/.local/bin` and installs their Python packages in one tap. Tested on Linux. `g1-screen --check` then reports
     what's still missing, including the Mac permissions below. To install by hand instead, run this on the computer:
     ```bash
     pip3 install --user mss pillow && install -m 755 server/g1-screen server/g1-input server/g1-notify ~/.local/bin/
     ```
     On macOS, also run `pip3 install --user pyobjc-framework-Quartz` (for the mouse and windows) and give
     `sshd-keygen-wrapper` Screen Recording and Accessibility permission. On Linux, install `xdotool` and use an
     X11 session (Wayland desktops can't be captured); the helpers find the desktop's display themselves.
6. Check the bridge on any Mac or Linux machine:
   ```bash
   Tests/run.sh
   ```

## Layout
| Path | |
|---|---|
| `Core/skios.{h,cpp}` | The C bridge: ScouterKit's `Transport` interface backed by Swift callbacks; arm detection from the advertised data |
| `App/Sources/GlassesLink.swift` | CoreBluetooth: scanning, pairing, GATT, in-order writes without response, reconnection, state restoration |
| `App/Sources/Glasses.swift` | The engine (all core calls on one queue, newest frame wins) and the UI's view of the glasses (status, battery, brightness, look-up mode, TouchBar) |
| `App/Sources/Canvas.swift` | Greyscale drawing for the glasses' area (text, cards, images) |
| `App/Sources/*Source.swift` | The screens |
| `server/g1-screen` | Laptop helper: desktop → grey PNG stream on stdout |
| `server/g1-input` | Laptop helper: the phone's touchpad and keyboard (mouse moves, clicks, scrolling, typing) |
| `server/g1-mac.swift` | Native macOS helper (ScreenCaptureKit, CGEvent, the reader's Accessibility text), built on the Mac by the installer |
| `App/Shared`, `Widgets/` | The Live Activity: its data and pause intent (shared), and the widget extension |
| `server/g1-notify` | Laptop helper: one-line alerts for the glasses (scripts, Claude Code hooks) |
| `project.yml` | XcodeGen spec. Dependencies: Citadel (SSH, MIT), SwiftTerm (terminal emulator, MIT), SwiftNIO |

## Licences
- **Your app:** the iOS app's own code and ScouterKit's core are MIT.
- **Libraries:** Citadel and SwiftTerm are MIT; SwiftNIO is Apache-2.0.
- **Compiled into the core:** concurrentqueue and TinyCrypt (both BSD), and the Departure Mono font (OFL).

An App Store build must include those licence texts. You'll find them in `../vendor/scouter_kit/third_party/`.

## Roadmap
1. **First build** on a Mac: fix the Swift compile issues, then test against real glasses (connect, draw, TouchBar, look-up).
2. **Voice:** on-device speech (SpeechAnalyzer) for dictating into the terminal and for live captions. Apple's on-device Foundation Models for summaries. This replaces Vox's bundled Parakeet, Whisper and llama.cpp, so the app stays small and runs on the Neural Engine.
3. **Translation:** Apple's Translation framework for the captions.
4. **Phone screen:** a ReplayKit broadcast extension that runs the Bluetooth link itself while broadcasting (it must stay under 50 MB), so no Mac is needed.
5. **Glasses-side look-up:** a VM program that runs on the arms (like `go/examples/dashboard`), so the phone can sleep while you look up and down.
6. **Faster scrolling:** spot a scroll on the laptop and send it as one `BLIT` move plus the new lines.
