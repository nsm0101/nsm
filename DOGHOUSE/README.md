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
`90bb7971d88f80ed26d6cd3fde8a12ccc2b48e0b`. Game files were imported unchanged.
