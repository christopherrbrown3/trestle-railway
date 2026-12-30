# Architecture and handoff

Trestle is a static web app. Vite builds strict TypeScript, Three.js with WebGL 2 and plain DOM controls into `dist/`. All rendering, simulation, audio, editing and storage run in the browser. The production build fetches its own scripts, textures, models and fonts from the origin that serves it and never contacts another host. That origin is either the public site at `https://trestle.christopherbrown.ai` or the loopback launcher in the private package. [Package and public site](package.md) covers both.

## Code map

| Path | Owns |
| --- | --- |
| `src/main.ts` | Startup, loading sheet and fatal errors |
| `src/world/` | Board data, terrain fields and the Lichtensee and Wintertal presets |
| `src/rail/` | Track graph, routes, switches and train dynamics, independent of WebGL |
| `src/build/` | Track construction geometry for curves, junctions and crossings |
| `src/editor/` | Build tools for picking, scenery, terrain, trains, starters and the undo session |
| `src/library/` | Layout validation, the bounded history and the browser shelf |
| `src/view/` | Renderer, cameras, landscape, track, forest, sky and weather |
| `src/village/`, `src/stock/` | Procedural buildings and the runtime adapter for the Blender stock |
| `src/ui/` | Controller, workbench, editor, gallery and dialogs |
| `public/` | Optimized textures, models, route covers and license notices |
| `tools/` | Blender and asset generators |
| `scripts/` | Asset budgets, the edit profiler, gallery covers, the release packager and the launcher |
| `.github/workflows/` | Railway checks on every pull request and the manual Pages publish |

Topic notes are in [rail](rail.md), [rail tools](rail-tools.md), [library](library.md), [stock](stock.md), [village](village.md), [materials](materials.md), [rendering edits](edits.md) and [assets](assets.md). The [Appalachian expansion plan](expansions/appalachian.md) sets the pull requests and contracts for #65. Until those land, this page describes the current build.

## Shared contract

Trestle uses a conceptual 1∶87 table scale. The runtime works in prototype metres with +Y up, +X toward the locomotive nose and +Z toward its right. Track coordinates follow the centre line at the top of the rails. Stock origins are on track level midway between the bogies.

The layout sets the track gauge, measured between the inner faces of the rail heads. An omitted gauge means metre. Both gauges accept every train. [GAUGES](../src/rail/types.ts) supplies the rail, tie, ballast and clearance dimensions shared by the renderer, terrain and editor.

| Layout gauge | Rail spacing | Clear on each side | Platform edge from centre | Contact wire |
| --- | --- | --- | --- | --- |
| Metre | 1.000 m | 2.2 m | 2.2 m | 5 m above the rail on Alpine and plain land |
| Standard | 1.435 m | 2.6 m | 1.75 m | None |

Both gauges need 5.6 m of headroom. Scenery keeps the greater of its own setback and the layout clearance, except for platform edges. The [rail tools](rail-tools.md) give advisory notes for tight bends, close tracks and board edges. The existing rules for crossing heights and keeping track on the board still apply.

Built-in and saved layouts are plain data with one schema. Nodes join straight and cubic tracks. Curves that cross at grade only connect through a junction or a diamond. A train is a signed speed and an oriented arc length, and every vehicle is evaluated along its path. Keep the graph, simulation and editor operations deterministic and free of WebGL. Keep GPU state, controls and audio out of the saved world. Repeated objects share materials and draw calls.

`src/library/layout.ts` validates every layout that is imported or reopened and sets the limits for nodes, tracks, trains, vehicles, scenery and terrain work. The shelf keeps layouts in `localStorage`, which belongs to the exact origin. That is why the launcher always uses `127.0.0.1:4272`. The public site keeps a separate shelf, and Export and Import move layouts between the two. A failed write keeps the previous copy.

The static build is budgeted at 28 MiB in total, 6 MiB per file and 480 KiB of gzipped JavaScript. `npm run build` enforces this.

Every build stamps its version from `package.json`, its full commit and its build time into the app, `version.json` and a `trestle-version` meta tag. `src/version.ts` formats the line `1.1.0 (ff38ab6)` and the bug report text. Only Publish Trestle builds without `-dev`. [Versions](package.md#versions) gives the policy and the release steps.

## Testing

`npm run verify` runs Biome, TypeScript, the Node unit tests and the production build with budgets. CI runs the same on every pull request and on `main`, with Playwright Chromium in eight shards and the `@smoke` tests in Playwright WebKit in six shards beside it. `scripts/e2e-shard.ts` splits the tests by the seconds in `e2e/timings.json`, the median of each test's time on GitHub's runners. WebKit runs in the Playwright image that matches `@playwright/test`, so change the two together. Run `npm run e2e` locally for the whole suite in Chromium and WebKit.

A new feature needs behaviour tests. A visible change needs a capture inspected in a real browser. Record the browser, version and hardware, and keep automated WebKit and emulation separate from native Safari and physical devices. The [release checks](release-checks.md) distinguish a normal Safari 27 tab on the M2 from WebKit automation and emulated touch layouts.

## Maintenance

Start a session with `git fetch origin`, `git worktree list`, `gh pr list` and `gh run list --limit 5`. Confirm that `git remote get-url origin` names `christopherrbrown3/trestle-railway` before you push. The owner made the source repository public. The original starter must never receive these changes.

- Work in a separate worktree per task and keep scratch files under the ignored `output/`.
- Merge `main` into a branch to update it. Do not rebase shared branches or force push.
- Open a pull request that links its issue and records the head, checks, evidence and open risks. Auto-merge waits for review and green checks.
- Keep this guide and [the user guide](guide.md) in step with the interface. Describe only what the current build does.
- Record every downloaded asset with author, link, license and changes in [assets](assets.md). Never ship reference photos.
- Package with `node scripts/release.mjs` after `npm run verify`. Keep release packages local. Do not attach them to a public release.
- Publish the public site only by running **Publish Trestle** by hand with the full SHA of a reviewed `main` commit that passed its checks. Bump the version in the pull request first. The run tags the SHA `v<version>` and refuses a version already tagged on another commit. Roll back by running it with an earlier released SHA. Never add a push or tag trigger, and never publish a branch build, sourcemaps or review files.

Blender runs in isolated background mode with a factory scene. The editable rolling stock is generated from the Blender programs in `tools/stock`. Neither Blender nor a model service is required to run Trestle.

## Milestones

The [private project](https://github.com/users/christopherrbrown3/projects/4) tracks the work.

- **First crossing** · #1 to #5. Graphics, rail graph, the electric and coach, the gorge and arches, a complete ride.
- **The workshop** · #6 to #9. Construction, local saving, the village, Wintertal, consists, audio and atmosphere.
- **Release** · #10, #11 and #41. Independent tests, visual critique, stabilization, first paint on small screens, the private package, the public site and cleanup.
- **Appalachian expansion** · #65, released as 2.0.0. Laurel Gap, steam and American diesel stock, bridge styles and a themed scenery tray. The [plan](expansions/appalachian.md) lists the decisions it assumes.
