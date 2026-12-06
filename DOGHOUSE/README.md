# Doozie’s Doghouse

The Box Hunt game, maintained in the `DOGHOUSE/` subdivision of `nsm0101/nsm`.

[Original hosted game](https://doozies-doghouse-box-adventure.amusedibex7.chatgpt.site)

## Run locally

From the repository root:

```sh
python3 -m http.server 8000 --directory DOGHOUSE/dist
```

Open http://localhost:8000 in a browser. No dependency installation is required.
Progress is saved in the current browser when browser storage is available.

For offline play, open `dist/Doozies-Doghouse.html` directly in a browser.

## Edit and revise

- `dist/index.html`: page structure.
- `dist/cast.js`: character portraits, names, and room definitions.
- `dist/world.js`, `dist/activities.js`, `dist/game.js`: scene, activities, and game logic.
- `dist/style.css`, `dist/activities.css`: styling.
- `dist/front.jpg`, `dist/back.jpg`: original doghouse drawings.
- `scripts/offline.py`: rebuilds the downloadable single-file game.
- `.openai/hosting.json`: original Sites project identity and static hosting configuration.

Edit the separate source files first, then rebuild the offline game:

```sh
python3 DOGHOUSE/scripts/offline.py
```

Create a branch such as `doghouse/improve-controls`, test the game in a browser,
update `CHANGELOG.md`, commit, and push the branch for review. Keep game changes
within `DOGHOUSE/`. Tag playable milestones with names such as `doghouse-v0.1.0`.
Git history supports comparing and restoring earlier revisions.

GitHub commits do not automatically update the original ChatGPT Site. Publishing
there is a separate Sites deployment from the `DOGHOUSE/` project directory.

## Source baseline

Imported on 2026-12-05 from the original Sites source repository at commit
`90bb7971d88f80ed26d6cd3fde8a12ccc2b48e0b`. The initial import preserved game files unchanged; subsequent revisions are documented
in `CHANGELOG.md`.

## Performance verification

The renderer keeps at most two recent stationary scene/host pairs and two player meshes,
reuses geometry across front/back views, and renders only while something changes.
Software rendering uses a maximum 720×540 backing canvas. Backgrounding pauses
scene animation and activity cues; WebGL resources are rebuilt after context loss.

See `tests/PERFORMANCE.md` for measurements and limitations. To run the browser
regression suite, start the local server above, install Playwright in a temporary
location, and run:

```sh
npm install --prefix /tmp/doghouse-qa playwright
NODE_PATH=/tmp/doghouse-qa/node_modules node DOGHOUSE/tests/browser.cjs
```

Use `npx --prefix /tmp/doghouse-qa playwright install chromium` if a Playwright
browser is not installed, or set `CHROME_PATH` to an existing Chrome executable.
Set `DOGHOUSE_SCREENSHOTS` to an output directory to save phone/tablet captures.
