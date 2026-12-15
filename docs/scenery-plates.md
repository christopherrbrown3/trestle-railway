# Scenery plates

Run `node scripts/scenery-plates.mjs` from the project root with the project dependencies and Playwright WebKit installed. The script uses the local Vite renderer and writes `public/scenery.png`. The editor loads one transparent strip. Opening the shelf needs no additional 3D scene.

## Making a plate

The generator calls the same `forest` and `createVillage` functions as the railway. Each piece has a fixed seed, camera bearing and elevation. The catalogue uses the summer models on both routes so each choice has a consistent silhouette. A warm key light, rim light and sky fill reveal the shape against the dark shelf. The generator hides ground shadows and light pools, clips buried roots and rock below ground, then fits the visible silhouette into a 160 × 120 cell. Empty or clipped renders fail the run. The models and textures retain the credits in [Assets](assets.md).

## Keeping the shelf in sync

The editor and generator both use the order of `objects` in `src/world/types.ts`. The 17 cells form a 2720 × 120 PNG. When adding a model, give it a label and group in `src/editor/scenery.ts`, add its bearing, elevation and seed in the generator, and rerender the strip. Regenerate after reordering the objects too. The button text supplies its accessible name. The image is decorative. Until the strip has loaded and decoded, or if it cannot load, each choice shows a drawn Lucide mark instead. The shelf tries the strip again the next time it opens.

To check a change, open Build and choose Scenery. Confirm each miniature matches its label. On a narrow screen, swipe or use the mouse wheel to reach Delivery van. Select it and turn it one step to the right. The shelf should stay put and the angle should read 15°. Switch tools and return to Scenery to check that the selected model and scroll position persist. Tab through the shelf and press Enter to check that focus stays on the selected button.
