# First crossing · visual review

![Electric No. 614 with three coaches on the Lichtensee viaduct](gallery/crossing-study.jpg)

This is a real WebGL 2 render captured in Playwright WebKit on an M2 Mac. The image is from the private staging harness, with the then committed stock (3f8a017) and village (b67a0d3) added to the landscape. It previews the integration before the operating controls. No painted or generated overlay was added.

## Camera and art notes

The lens is at (32,41,119) looking at (0,25,74) with a 34° vertical field of view, 88% focus distance and aperture 6. The palette is 19% of the way from day toward evening. Across early revisions, rebaking the height field closed a gap over each tunnel portal. Lower haze when the table fills the frame preserves the mountain texture. The conifers use individual three-dimensional branch sprays with alpha-tested needles. Loose rocks and deciduous trees still need scrutiny near the line. Fine overhead cables can shimmer on lower resolutions.

## Early measurements

The staging harness ran 10 warmup frames followed by 120 measured frames at 1914 × 1149 render pixels, 1366 × 820 CSS, 2× multisample, full static train, village and scenery, without the app UI. The browser reported ANGLE Metal Apple M2 in Chrome and Apple GPU in WebKit. Mean animation-frame intervals were 16.66 and 16.67 ms respectively, with 95th percentiles of 19.5 and 18 ms. These intervals include the refresh cap. They are neither a GPU timer nor evidence of physical-device performance on iPad or iPhone. Measure again with cameras, sound and simulation active.

## Next decisions

Connect the controller and cameras to the same train poses. Inspect the couplings, wire clearance and lens transition in motion. Recheck lamp balance and cab sightlines at dusk and at night before scaling the art to another line.
