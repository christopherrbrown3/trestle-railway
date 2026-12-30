# Scenery plates

The Build → Scenery tray uses one transparent PNG for both themes. Its 32 cells are 160 × 120 pixels each, enough for the 52 or 56 CSS pixel miniatures on a high-density screen. The image is decorative. Each button's text gives it an accessible name.

## Regenerate the strip

Run `node scripts/scenery-plates.mjs` from the project root with the project dependencies and Playwright WebKit installed. The script starts a local Vite renderer and writes `public/scenery.png`. Opening the tray in the game only loads the image.

Oak, maple and poplar turn only on Appalachian land. Everywhere else they grow green, so `public/scenery-summer.png` holds three more 160 × 120 cells with those leaves, in the order of `SUMMER` in [`tray-model.ts`](../src/ui/tray-model.ts). The same script writes it. The tray uses it on any layout whose land isn't Appalachian.

The strip follows [`objects`](../src/world/types.ts) from left to right, independent of the order of each theme's groups. The first 17 cells keep their Alpine and shared positions. Oak through crossing sign occupy the next 15. The [scenery registry](../src/editor/scenery.ts) still controls which choices the player sees. When adding a kind, append its id, give it a label and group, and set a camera bearing, elevation and seed in `sittings`. Rebuild after changing a model or the registry order.

## Photograph the models

The script uses the railway's WebGL materials, a warm key and rim, and cool sky fill. It keeps the Alpine summer views. The Appalachian models reflect the same ridges as the layout. A level patch in a red maple grove gives the maple, bronze oak and yellow poplar their distinct autumn colours. The Blender woodland kit supplies those trees, laurel, sandstone and the coal heap, even though the tray groups coal with Details.

The depot, company house, store and chapel come from the same Blender town kit as the layout. The tipple comes directly from its full-detail Blender file. The town, trackside pieces and woods choose levels through a perspective lens. The script waits for the model files and checks that the renderer selected close detail. The remaining views use an orthographic lens. The [asset ledger](assets.md) lists the models, materials and licenses.

Both trays share one Traveller cell. It keeps the Alpine figure, with the suitcase on the right of the picture. On Appalachian layouts the placement seed still picks one of the six local townspeople.

Ground clipping hides buried roots and footings. The script omits shadow decals and light pools, then fits each visible silhouette inside its cell with four pixels to spare on each side. An optional fourth value in `sittings` sets exposure to bring out details in dark paint and timber.

The camera renders at 800 × 800, or 1600 × 1600 to keep the whole 36 m depot in frame at close detail. Each picture is cropped and reduced once with a Lanczos filter to keep the lettering crisp. To keep the PNG under 512 KiB, the encoder rounds each RGB channel to the nearest multiple of five. That changes a channel by at most two levels out of 255. Alpha stays at full precision along leaf edges and wheel spokes. The script rejects empty or clipped renders and oversized strips before replacing the file.

## Check the result

Run `npm run verify`. The asset test decodes the 5120 × 120 RGBA strip, checks it against the tray's plate count and the 512 KiB limit, and checks every silhouette and margin.

Run `npm run e2e -- --grep 'matching plate|scenery tray switches|route drawings'` to check both themes and the fallbacks in Chromium and WebKit. A cached short strip leaves a Lucide mark on choices beyond its last cell. A missing strip leaves all the marks in place and the tray retries when it reopens.

Inspect the full strip and the actual tray on a desktop and a narrow touch viewport. In a preview build, switch themes and check the shared pieces against their labels. Scroll to the crossing sign and back to the trees. Select a piece, turn it one step and check that the facing reads 15°. Tab through the shelf and press Enter to check that the selected button retains focus.
