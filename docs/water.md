# Light on the water

![The viaduct from the lake in Studio](gallery/water.jpg)

The water table is at zero metres on both routes. The upstream end of Lichtensee turns behind a ridge. At the mouth of the tunnel, a sloped bank of shale and turf covers the roof and leaves the arch open. Wintertal uses the same profile with snow on upward faces. Fractured boulders follow the local slope.

## Which reflections are visible

All four quality levels shade the lake with the sun's shadow map. Moving ripples break up the reflected sky. Wintertal's ice stays still, with windblown snow and fine seams where ice plates meet.

In Fine and Studio, a clipped mirror view adds the passing train, masonry, village and trees to the surface. The extra view shares the main shadow map and uses a maximum dimension of 512 or 896 pixels. The renderer tests the wet parts of the grid against the camera frustum first. It skips the pass in Build, on dry layouts, under the water table, when the water is out of view or if floating point targets are unavailable. Auto and Economy sample the mountain panorama instead. The mirror and its render target share the lifetime of the terrain mesh, including across edits that reuse the surface.

## Ice at dusk

On Wintertal, skylight gives the exposed ice its blue cast. The low sun warms the powder on top. Snow gathers in shallow water and softens reflections. A coarse sample of the existing rock normal map sets the shape of broad drifts. The finer streaks bend around them. Both patterns stay anchored to the lake as the train and camera move.

## Reproduce the view

Run `node scripts/check-water.mjs webkit` or `node scripts/check-water.mjs chrome` with Playwright WebKit or an installed Chrome. The comparison needs support for floating point colour attachments. It sets a camera 3.5 metres over the lake, looks south under the viaduct and renders the same instant twice. Compare the JPEG pairs under `output/water/`. The gallery image is the Chrome capture. The test compares raw pixels before JPEG encoding, checks both resolutions and counts releases across three changes to an empty table and back.

On a shared Apple M2, Chrome 158 and Playwright WebKit 27.2 changed over 220,000 pixels in the lower 40 percent of the 1120 × 700 frame. No pixels changed by more than the test threshold in the top 30 percent. The three returns to Lichtensee each reported 33 textures. The probe detected a duplicate disposal on the original implementation. The mesh now owns the material, and each mirror target is released once.

The same check opens Wintertal in Build at dusk. It saves a third image ending in `-ice.jpg` and samples a 64 × 64 pixel square near the centre of each basin. The blue channel should exceed red on average, with enough variation to distinguish snow from exposed ice. Advancing the wave clock by 30 seconds should leave both squares still. For a closer view, follow the Wintertal Local over the bridge at the north end of the eastern lake.
