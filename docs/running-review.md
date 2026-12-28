# From the bridge to the cab

![Cab and operating desk](gallery/cab-study.jpg)

Playwright WebKit 27.2 on an Apple M2, 1366 × 850, automatic quality. This is a production build with the simulation stopped by the pause control. The locomotive dial holds the simulation speed. This early capture predates the [working pressure and light indicators](stock.md#working-instrument-panel).

## Findings and corrections

The initial Claude Opus review of the operating desk found the locomotive obscured in about 16 of 28 moving Chrome captures. Frames 5 and 26 were inside a canopy, 8 and 10 looked into the ridge, and 7 showed the edge of the table. A terrain-only lift reacted too late on bends.

The new camera samples the heights of the land, treetops and roofs across a short length of the train and keeps its boom inside the table. It moves to the valley side of Lichtensee's northern cliffs and uses the cab lens inside a bore. The train still runs entirely on the track graph. The desktop desk now clears the gauges. On a narrow screen the layout turns a quarter turn for the overview, the follow angle widens, and the driver sees the windscreen frame. The gauge now labels a paused speed.

I inspected a second series of 26 positions on Lichtensee in Chrome and 35 positions on Wintertal in Playwright WebKit, with the final stock and villages. The engine remains identifiable through the major cuts. Scenery can still cross part of the foreground, especially where the Wintertal Local passes beneath the high viaduct. The [camera tests](../test/camera.test.ts) check both routes at 30 simulation steps per second. They sample terrain along the sightline, check projection and camera displacement and require the tunnel transition and a return to the start. Fine wires and transparent foliage still benefit from the higher resolution of Studio.

The 390 × 844 and 1366 × 850 production views in Playwright WebKit reached the first drawn frame in 1.16 and 1.19 seconds respectively over loopback in this run. Neither is a cold-network guarantee or evidence of a physical iPhone. The two gallery covers under `public/routes/` are local WebGL captures of Trestle, downsampled for the chooser. [Landscape sources](materials.md), [stock](stock.md) and [architecture](village.md) include the provenance.

## Handoff at the first review

Astra coordinated graphics and integration, the original stock and village artists made the two sets of models, and the rail engineer implemented the simulation and both construction geometry and Wintertal. Claude Opus implemented local persistence, reviewed the first ride and owns the editor and collection UI. OpenCode with local Qwen4 is assigned operating and asset tests. The three initial artist and rail worktrees were removed after integration. The [project board](https://github.com/users/christopherrbrown3/projects/4) tracks the remaining work. See [release checks](release-checks.md) for later editor, native Safari and package testing.

## Gallery recipe

Run `node scripts/route-covers.mjs` from the repository with Playwright WebKit installed. This opens each route using its initial train positions, default follow lens and Studio quality. The lighting is 0.15 for Lichtensee, 1.15 for Wintertal and 0.8 for Laurel Gap, whose lens is also turned and lowered to show the viaduct and the ridges behind it. WebKit captures each canvas at double size and downsamples once to JPEG quality 0.88. Compare the results in `output/covers/` to `public/routes/` and copy the reviewed originals to that directory. Browser, GPU and JPEG encoder differences can affect the pixels.
