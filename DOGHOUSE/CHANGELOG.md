# Changelog

## 2026-12-05 — Android performance revision

- Preserved the latest eight-room hosted revision, cast, activities, saved-round support, and finale.
- Removed decorative idle host bobbing to stop continuous scene redraws.
- Reused scene geometry with bounded caches and eliminated duplicate startup construction.
- Removed per-frame layout reads and temporary vertex-array growth.
- Reduced software-rendering resolution limits for devices without WebGL.
- Paused rendering and music cues while hidden; restored GPU resources after context loss.
- Released finished audio nodes and regenerated the portable offline game.
- Verified all 24 activity rounds and unchanged WebGL visuals at phone and tablet sizes.

## 2026-12-05 — Initial import

- Established the DOGHOUSE project folder and revision workflow in `nsm0101/nsm`.
- Imported the original game source, drawings, offline game, and Sites hosting manifest.
- Added local preview, offline rebuild, and revision instructions.
