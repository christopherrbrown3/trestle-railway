<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/trestle.svg">
  <img src="docs/gallery/mark-on-light.svg" width="88" alt="">
</picture>

# Trestle

**A model railway workshop for the browser.**<br>
Drive hand-built lines through the Alps and the Appalachians, lay your own track and photograph the miniature world.<br>
Nothing to install, no account, nothing leaves your browser.

[![Play Trestle](https://img.shields.io/badge/Play_now-trestle.christopherbrown.ai-f4d397?style=for-the-badge&labelColor=13271f)](https://trestle.christopherbrown.ai/)

[![Railway checks](https://github.com/christopherrbrown3/trestle-railway/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/christopherrbrown3/trestle-railway/actions/workflows/verify.yml)
[![Three.js r187](https://img.shields.io/badge/Three.js-r187-111?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![WebGL 2](https://img.shields.io/badge/WebGL-2-990000?logo=webgl&logoColor=white)](https://www.khronos.org/webgl/)
[![TypeScript 7](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite 8](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![Safari first](https://img.shields.io/badge/Safari-first-0fb5ee?logo=safari&logoColor=white)](#browsers-and-devices)
[![Network at runtime: none](https://img.shields.io/badge/network_at_runtime-none-2f6f4f)](docs/architecture.md)

<br>

<img src="docs/gallery/trestle.gif" width="720" alt="The red Alpen Express crosses a stone viaduct, its arches reflect in a mountain river, the train runs past a station under the peaks, and a blue diesel passes a snowy village before the Trestle title appears">

<sub>Ten seconds of the real renderer: Lichtensee in summer, then Wintertal in the snow. Made with <code>node scripts/showcase.mjs --teaser</code>.</sub>

</div>

---

## Contents

- [Highlights](#highlights)
- [Gallery](#gallery)
- [Play in a minute](#play-in-a-minute)
- [User guide](#user-guide)
- [Browsers and devices](#browsers-and-devices)
- [How it works](#how-it-works)
- [Develop](#develop)
- [Documentation](#documentation)

## Highlights

- **Three finished routes, ready to drive.** **Laurel Gap**, new in 2.0, is an Appalachian valley in October: a streamlined steam engine crosses a 220 m steel trestle over the river gorge while a coal train works the tipple line below. **Lichtensee** is a summer line through the Alps with two stone viaducts, a lake and a tunnel into the pines. **Wintertal** is a snowy figure eight at dusk with a chestnut market and a second train waiting in the yard.
- **A real controller.** It has a throttle with momentum, forward and reverse, a brake that holds, headlights, a horn or whistle, a bell on the engines that carry one and a speed dial in scale km/h.
- **Five cameras.** Choose Follow, Driver's cab, Trackside, Overview or Close-up. Each one looks through a miniature lens with depth of field, so the scene reads as a model on a table.
- **A forgiving workshop.** Lay straight and curved track with live previews. Junctions and diamond crossings form where lines meet. Build grades, tunnels and bridges in stone, steel or timber, shape the terrain and place 32 kinds of scenery. Start on metre or standard gauge. Assemble trains up to 40 vehicles long from four locomotives and their cars, and run any train on any layout. Undo and redo cover the last 100 steps.
- **Switches with interlocking.** Points are locked while a train stands on them, and the list tells you so.
- **Light and sound.** Switch between daylight, golden hour and night with lit windows. Each of the four locomotives has its own synthesised voice, from the electric's motor to the steam engine's exhaust beats and three-note whistle. Wheels click over the rail joints, and birds sing in the valley.
- **Photographs.** P saves a clean PNG of the current view. At Fine and Studio quality the lake reflects the passing train.
- **Your layouts stay yours.** Layouts are saved in your browser and can be exported as `.json` files. The game contacts no other server.

## Gallery

<table>
  <tr>
    <td width="50%"><img src="docs/gallery/drive.jpg" alt="The Alpen Express crossing the Lichtensee viaduct with the controller at the bottom of the screen"><br><sub><b>Operate.</b> The Alpen Express on the Lichtensee viaduct.</sub></td>
    <td width="50%"><img src="docs/gallery/driver.jpg" alt="The view from the driver's cab with a working instrument panel"><br><sub><b>Driver's cab.</b> Working gauges, lamps and the line ahead.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/gallery/water.jpg" alt="The viaduct and its arches reflected in a calm mountain river"><br><sub><b>Reflections.</b> The viaduct mirrored in the river below.</sub></td>
    <td><img src="docs/gallery/winter-night.jpg" alt="A blue diesel pulling freight past a snowy village at night with lit windows and festive lights"><br><sub><b>Night in Wintertal.</b> Lit windows, lamps and falling snow.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/gallery/workbench.jpg" alt="Build mode showing the whole Lichtensee layout from above with the scenery tray"><br><sub><b>Build.</b> The whole table from above, with the scenery tray.</sub></td>
    <td><img src="public/routes/laurelgap.jpg" alt="A black streamlined steam engine with a red stripe leads its coaches over a steel trestle above autumn woods"><br><sub><b>Laurel Gap.</b> Northern No. 917 on the gorge viaduct.</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/gallery/phones.jpg" width="100%" alt="Trestle on two phones in portrait, driving Lichtensee and Wintertal"><br><sub><b>On a phone.</b> The same controls fit portrait screens with 44 px touch targets.</sub></p>

## Play in a minute

1. Open **[trestle.christopherbrown.ai](https://trestle.christopherbrown.ai/)** in Safari or another current browser with WebGL 2.
2. The Alpen Express pulls away once the loading screen clears. Raise or lower the **Throttle** to change speed.
3. Press **2**, or tap **Follow** at the bottom left and choose **Driver's cab**, to ride up front through the tunnel.
4. Tap the **speaker** at the top right to turn on sound, then sound the **Horn**.
5. Tap **Lichtensee** at the top left to open **Laurel Gap** or **Wintertal**, or to start a **Blank board**.
6. Press **Build** at the top to change the layout. Press **Run** to drive again.

## User guide

The complete **[player and builder guide](docs/guide.md)** covers every control and limit. Here is the short version.

### The screen

| Where | Control | Use |
| --- | --- | --- |
| Top left | Layout name | Open the layout gallery |
| Top centre | Operate · Build | Drive trains or change the layout |
| Top right | Sun · speaker · menu | Time of day, sound, and the menu with save, photograph, picture settings, Controls and the version |
| Bottom left | Camera | Choose one of five cameras |
| Bottom centre | Controller | Pause, speed dial, throttle, direction, brake, lights, horn or whistle, and bell |
| Bottom right | Train name | Choose a train and change switches |

### Driving

**Brake** brings the train to a stop, holds it and sets the throttle to zero. To move off, raise the throttle again. **Trains and switches**, at the bottom right, picks the train you drive and sets each switch to route A or B. A switch with a train on it stays locked until the last car has cleared.

<details>
<summary><b>Keys while driving</b></summary>

| Key | Action |
| --- | --- |
| W S · ↑ ↓ | Throttle up or down |
| A D · ← → | Reverse or forward |
| Space | Pause or resume |
| B | Brake |
| Q | Horn or whistle |
| N | Bell on or off, on engines that have one |
| L | Headlights |
| M | Sound on or off |
| 1 – 5 | Follow, Driver's cab, Trackside, Overview, Close-up |
| C | Next camera |
| P | Save a photograph |
| H | Hide or restore the controls |
| Esc | Close a menu or restore hidden controls |
| ? | Show every shortcut |

Keys work once no dialog is open. Tap the scene first if a control has the focus.

</details>

<details>
<summary><b>Touch and trackpad gestures</b></summary>

| Gesture | Driving | Building |
| --- | --- | --- |
| Drag | Orbit, or look around in the cab | Use the active tool |
| Pinch or scroll | Zoom | Zoom |
| Two fingers or Shift + drag | Pan in Overview or Close-up | Move the view |
| Tap | Centre the view, or restore hidden controls | Use the active tool, or restore hidden controls |

A second finger during a stroke cancels it, so you can move the view without leaving a mark.

</details>

### Building

Choose **Blank board** in the gallery to start on an empty meadow, or press **Build** on any route. On an empty board, **Oval** and **Passing loop** lay a complete circuit you can drive at once.

| Key | Tool | What it does |
| --- | --- | --- |
| 1 | Select | Inspect, move, bend or remove track. Switch any piece between ground, bridge and tunnel |
| 2 | Track | Drag or tap both ends to lay line. Start on a line to make a junction, cross one for a diamond |
| 3 | Scenery | Alpine and Appalachian trees, stations, houses, a coal tipple, signals, travellers and more |
| 4 | Terrain | Raise, lower or flatten the ground with three brush sizes |
| 5 | Trains | Design a train, place it on a line, or edit one already on the layout |

<details>
<summary><b>Keys while building</b></summary>

| Key | Action |
| --- | --- |
| 1 – 5 | Select, track, scenery, terrain, trains |
| Enter | Show the crosshair, then use the tool there |
| Arrows | Nudge the selection or move the view |
| R · [ ] | Rotate, lower or raise the selection |
| C | Curved or straight track |
| D · Delete | Duplicate or remove the selection |
| Right-drag · , . | Turn the view |
| ⌘Z · ⇧⌘Z | Undo and redo |
| Esc | Cancel, then clear the selection |

</details>

### Saving and sharing

**Save layout** in the menu keeps the layout in this browser, with a photograph of the view as its cover. **Export file** downloads it as `.json` and **Import file** reads one back, or you can drop the file on the gallery. Use Export to back up a layout or move it to another browser. The website and the offline package keep separate shelves.

### Pictures

**Picture settings** in the menu has four quality levels. **Auto** follows the frame rate, **Economy** suits slower computers, **Fine** adds full lens effects and **Studio** adds sharper shadows for photographs. The same panel sets depth of field and moves the light anywhere between day and night.

## Browsers and devices

| Platform | Status |
| --- | --- |
| Safari 27 on an Apple silicon Mac | Main target. Tested in a normal browser tab on an Apple M2, averaging 59 fps on the two Alpine routes at 1680 × 871. Laurel Gap asks for more, and following a train there can drop below 55 fps on a hot laptop |
| Chrome on macOS | Tested with Metal for construction, editing and recordings |
| Playwright WebKit and Chromium | Every pull request runs the browser tests in Chromium. WebKit runs locally |
| iPhone, Android phones and iPad | Layouts and touch input were tested on emulated screens. Physical devices have not been tested yet |

Trestle needs WebGL 2. The [release checks](docs/release-checks.md) record each test with its browser, version and hardware.

**Which build am I on?** The foot of the menu and of the Controls guide shows a line such as `Trestle 1.1.0 (ff38ab6)`: the version, then the commit. **Menu → About and bug report → Copy details for a bug report** copies that line with the browser, system, screen, quality and graphics card for a [defect report](https://github.com/christopherrbrown3/trestle-railway/issues/new?template=defect.yml). Scripts can read `/version.json` or the `trestle-version` meta tag instead. Each published version has a [release](https://github.com/christopherrbrown3/trestle-railway/releases) listing its changes.

### Play offline

The private release package runs without the internet. Unzip it and double-click **Start Trestle.command** on a Mac. Safari opens `http://127.0.0.1:4272/`. On other systems, run `node launcher.mjs` in the unzipped folder. The launcher needs Node.js 24 or later. See [package and public site](docs/package.md).

## How it works

Trestle is a static web app. Rendering, simulation, sound, editing and storage all run in the browser. The production build loads only its own files from the origin that serves it.

```mermaid
flowchart TD
  ui["<b>ui</b><br>controller, workbench, gallery, dialogs"]
  editor["<b>editor + build</b><br>track tools, scenery, terrain, undo"]
  view["<b>view</b><br>Three.js renderer, cameras, terrain, water, sky"]
  library["<b>library</b><br>validation and the browser shelf"]
  world["<b>world</b><br>layout data and the three routes"]
  rail["<b>rail</b><br>track graph, switches, train dynamics"]
  sound["<b>sound</b><br>Web Audio synthesis"]
  models["<b>stock + village</b><br>Blender trains, procedural buildings"]
  ui --> editor & view & library
  editor --> world & library & rail
  view --> world & rail & sound & models
  library --> world
  world --> rail
```

<sub>Each arrow points from a module in `src/` to one it uses. `rail` depends on nothing else, so the simulation can be tested without a browser.</sub>

- **Simulation on the actual track.** Layouts are plain data. Nodes join straight and cubic track pieces into a graph. Each train is a signed speed and a position along that graph, and every vehicle is placed on the rail. The simulation is deterministic and independent of WebGL.
- **A miniature at 1∶87.** The world uses prototype metres, on metre gauge in the Alps and standard gauge at Laurel Gap. The lens and depth of field make it read as a model on a table.
- **Original assets.** The rolling stock is generated by the Blender programs in [`tools/stock`](tools/stock/). The buildings, trees, rocks and people of Laurel Gap come from Blender too, and the Alpine village is procedural. The ground, rock and masonry textures are CC0 scans from ambientCG and Poly Haven. Every source and license is listed in [the asset ledger](docs/assets.md).
- **Budgeted.** The build is about 45 MiB with 409 KiB of gzipped JavaScript, and a layout loads only the trains it shows. `npm run build` fails if it exceeds 46 MiB, 6 MiB per file or 480 KiB of gzipped JavaScript.

[Architecture and handoff](docs/architecture.md) has the code map and the shared data contract.

## Develop

Install Node 24.13 or later, then run:

```sh
npm ci
npx playwright install chromium --only-shell webkit   # once, for the browser tests
npm run dev                                           # http://127.0.0.1:5173/
```

| Command | Use |
| --- | --- |
| `npm run dev` | Development server on loopback |
| `npm run verify` | Biome, TypeScript, Node unit tests, production build and asset budgets |
| `npm run e2e` | Playwright tests in Chromium and WebKit, covering the production build and a separate test build. Set `TRESTLE_E2E_PORT` to move its two servers off ports 4273 and 4274 |
| `node scripts/showcase.mjs --teaser` | Render the README GIF at 720 and 960 px. Needs Google Chrome and [gifski](https://gif.ski/) |
| `node scripts/showcase.mjs` | Render the 44 second film. Needs Google Chrome and FFmpeg |
| `node scripts/release.mjs` | Package the verified `dist/` as a private ZIP |
| **Publish Trestle** in Actions | Publish one reviewed `main` commit to the public site, by hand |

Every pull request runs the **Railway checks**: `npm run verify`, the Playwright tests in Chromium, split into eight shards, and the `@smoke` tests in Playwright WebKit, split into six shards, all side by side. The shards are balanced by each test's measured time in [`e2e/timings.json`](e2e/timings.json); a test missing from it still runs, so add or correct a time only when shards drift apart. The required `verify` check passes only when all of them pass. Pull requests use auto-merge and land once the checks pass on a branch that is up to date with `main`. Native Safari on a real Mac is a separate check. [Contributing](AGENTS.md) explains branches, evidence and the release rules.

## Documentation

| For | Read |
| --- | --- |
| Players and builders | [Guide](docs/guide.md) · [Laurel Gap notes](docs/laurelgap.md) · [Wintertal notes](docs/wintertal.md) |
| Maintainers | [Architecture](docs/architecture.md) · [Rail](docs/rail.md) · [Rail tools](docs/rail-tools.md) · [Library](docs/library.md) · [Rendering edits](docs/edits.md) |
| Art and assets | [Design system](DESIGN.md) · [Art references](docs/references.md) · [Materials](docs/materials.md) · [Stock](docs/stock.md) · [Village](docs/village.md) · [Sources and licenses](docs/assets.md) |
| Quality | [Release checks](docs/release-checks.md) · [Sound checks](docs/sound-checks.md) · [Light on the water](docs/water.md) · [Showcase recording](docs/showcase.md) |
| Visual reviews | [First crossing](docs/first-crossing.md) · [Ride and cab](docs/running-review.md) · [Workshop](docs/workshop-review.md) · [Construction](docs/construction-review.md) |
| Product | [Product brief](PRODUCT.md) · [Appalachian expansion plan](docs/expansions/appalachian.md) · [Pull requests](https://github.com/christopherrbrown3/trestle-railway/pulls) |

## How it was made

AI coding agents built Trestle in Orca, working to the owner's brief. They planned the work in GitHub issues and wrote the code. They generated the rolling stock with Blender scripts and checked each change in real browsers before it merged through a pull request.

The source is public. The project board, release packages and preview builds stay private. Only the production build of a reviewed `main` commit is published, through the **Publish Trestle** workflow.
