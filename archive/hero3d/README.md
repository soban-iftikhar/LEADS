# 3D house hero (archived)

A three.js version of the buyer home hero: a modern house on a lawn that turns slowly, can be dragged,
switches between day and dusk (lit windows), and carries the "Why LEADS" points as labels pinned to the
house. It was replaced by a photo hero. This folder is outside `leads-app`, so it is never built,
bundled or typechecked.

## Files

| File | Was at |
|---|---|
| `HeroStage.tsx` | `leads-app/src/features/buyer/components/HeroStage.tsx` (the 3D version) |
| `HouseCanvas.tsx` | `leads-app/src/features/buyer/components/HouseCanvas.tsx` |
| `hero3d/house.ts` | `leads-app/src/features/buyer/hero3d/house.ts` (the scene) |
| `hero3d.css` | rules that were in `leads-app/src/styles/buyer.css` |

## Restoring

1. In `leads-app`: `npm install three@0.187.0 && npm install -D @types/three@0.187.0`
2. Copy the files back to the paths above and append `hero3d.css` to `src/styles/buyer.css`.
3. The page passes `listings`, `spots` and `fallback` to `HeroStage`, the same props the photo hero uses.

The scene is loaded with a dynamic `import()` after the page paints, and falls back to the drawn street
scene (`fallback`) when WebGL2 is missing, data saver is on or the device has under 2 GB of memory.
