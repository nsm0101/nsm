# Making the G1 work for you

Ideas fitted to your work as a pediatric physician, educator (CloseDose, PALS, POCUS), MBA and inventor, and to life
outside work. ✅ means the iOS app already has it. The rest are proposals, roughly in order of value for the effort.

> **Patient data:** keep protected health information (PHI) off the glasses and away from personal servers and
> Shortcuts unless your institution approves the setup. The glasses show whatever the phone sends, and screens can
> be seen through the lens at an angle. Treat clinical screens as references, not decision support: confirm with
> your institution's protocols.

## Clinical and teaching
| Use | How | Status |
|---|---|---|
| **PALS code timer**, hands-free | CPR cycle countdown, when epinephrine is due, shock count, weight-based dose card, TouchBar logging and a log to export for the debrief. Start with simulations and mock codes. | ✅ `CODE // PALS` |
| **Simulation instructor view** | During a code-simulator session, show the scenario timeline, the expected next action and the team's performance (time to compressions, time to first epinephrine) on the instructor's glasses, fed from `code-simulator.html` through a Shortcut or a small websocket | Proposal |
| **POCUS teaching cues** | Probe position, the windows checklist (FAST/RUSH), and pearls per view from the Pass the Pointer deck, paged with taps while scanning with a learner | ✅ with Notes; a dedicated deck is a small addition |
| **Talk teleprompter** | Speaker notes for `pocus-presentation.html` and grand rounds, advanced with taps | ✅ `NOTES // PROMPTER` (send the notes with Share or *Show on Glasses*) |
| **Quick reference cards** | CloseDose concentration tables and weight-based dosing (acetaminophen, ibuprofen, antihistamines) as offline cards, picked by weight | Proposal: port `calculator.html`'s formulas the way `CodeSource` ported the PALS doses |
| **Shift dashboard** | Next meeting or clinic block, sign-out time, on-call reminders from Calendar and Reminders, with no PHI | ✅ `PHONE // STATUS` |
| **Procedure checklists** | Sedation, LP or intubation checklists, one step per tap | ✅ with Notes; saved checklists are a small addition |

## Building (patents, MBA, CloseDose development)
| Use | How | Status |
|---|---|---|
| **Claude Code on your face** | Watch and steer agent sessions (like this one) while walking or away from the desk: the demo's setup | ✅ `LAPTOP // TERMINAL` with tmux |
| **Invention capture** | Say an idea, have it transcribed on device, show it on the glasses to confirm, and append it to a dated invention log (for your patent workflow) | Roadmap item 3 (voice) |
| **Meeting copilot** | Agenda and talking points in view, plus live captions in loud rooms | Notes ✅; captions are roadmap item 3 |
| **Deploy and CI glance** | GitHub Actions or Vercel status for closedose pushed through a Shortcut or webhook to *Show on Glasses* | ✅ with a Shortcut |

## Life
| Use | How | Status |
|---|---|---|
| **3D print monitor** | The Bambu A1's progress, layer, time left and errors (local MQTT or Home Assistant) on the status screen. Look up to check a print from across the house. | Proposal: a `PrinterSource`, about 100 lines |
| **Recipes and DIY** | Step-by-step text with taps while your hands are busy | ✅ with Notes |
| **Commute and travel** | Boarding pass time, gate and next connection from Calendar; walking directions as text | Status ✅; directions need a Shortcut |
| **Focus mode** | A personal Focus turns on look-up-only mode with brightness low | Proposal (App Intents) |

## Suggested next three builds
1. **CloseDose reference cards.** It reuses your existing calculator formulas and is the most direct clinical win.
2. **Bambu print monitor.** It's small and fun, and it tests the background updates.
3. **Voice capture.** It unlocks invention logging, the meeting copilot and captions.
