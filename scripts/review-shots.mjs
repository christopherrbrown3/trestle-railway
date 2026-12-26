// The review-shots capture script, A3 of the Appalachian expansion (#65).
//
// It builds the lichtensee, twin, bench and laurelgap worlds and renders the fixed review
// cameras of the Laurel Gap look (docs/expansions/laurelgap-look.md section 4) into the
// ignored output/review/, so every visual pull request is compared shot for shot. Dev-only:
// it is not part of the app, never runs in CI, and the worlds it builds are never shipped or
// saved. Run it from the repository root:
//
//   node scripts/review-shots.mjs webkit --world twin --label <pr>
//
// The engine (webkit or chrome) is optional and defaults to webkit. --bridge <arch|steel|
// timber> styles the twin world's viaduct for a bridge pull request. The camera table and the
// world builders are owned by A3; L1 adds the exact Laurel Gap camera numbers and levels the
// bench, since Appalachian land now has Laurel Gap's relief. It reuses
// scripts/renderer.mjs, which serves Vite on a free port and closes it afterwards.
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { cpus, platform, release } from 'node:os'
import { join } from 'node:path'
import { withRenderer } from './renderer.mjs'

const WIDTH = 1600
const HEIGHT = 1000
const JPEG = 0.9
const WORLDS = ['lichtensee', 'twin', 'bench', 'laurelgap']
const BRIDGES = ['arch', 'steel', 'timber']

// The world's opening hour. Lichtensee opens at the game's 0.15. The Appalachian opening hour
// is about 0.8 (plan 4.3); T11 owns openingHour() once it lands, and the look doc fixes the
// number until then. The night camera is the gorge camera at 1.85 (look section 4).
const HOURS = { lichtensee: 0.15, twin: 0.8, bench: 0.8, laurelgap: 0.8 }
const NIGHT = 1.85

// The fixed review cameras, exact for Lichtensee and twin (look section 4, "Layout cameras").
// Positions are eye -> target in metres with a vertical field of view in degrees. The rig
// cameras are the game's own views; the rest are fixed positions.
const LAYOUT_CAMERAS = [
  { camera: 'overview', rig: 'overview' },
  { camera: 'gorge', eye: [-30, 32, 125], look: [0, 20, 76], fov: 38 },
  { camera: 'underdeck', eye: [8, 7.3, 98], look: [0, 20, 79], fov: 46 },
  { camera: 'tunnel', eye: [-58, 27.6, 57], look: [-76, 27.5, 51], fov: 42 },
  { camera: 'cut', eye: [176, 53.7, -76], look: [166, 52.7, -90], fov: 40 },
  { camera: 'town', eye: [176, 42, 42], look: [126, 33, 14], fov: 40 },
  { camera: 'depot', eye: [111, 28.2, 67], look: [121, 30, 53], fov: 42 },
  { camera: 'cab', rig: 'cab' },
  { camera: 'trackside', eye: [172, 26.45, 66.6], look: [150, 26.1, 64], fov: 38 },
  { camera: 'night', eye: [-30, 32, 125], look: [0, 20, 76], fov: 38, time: NIGHT },
]

// Laurel Gap's cameras: the rules of look section 4 turned into exact numbers by L1, derived from
// the layout's own viaduct, portal, deepest cut, tipple and depot, as docs/laurelgap.md explains.
const LAURELGAP_CAMERAS = [
  { camera: 'overview', rig: 'overview' },
  { camera: 'gorge', eye: [-37.9, 12, 180], look: [-37.9, 23, 110], fov: 38 },
  { camera: 'underdeck', eye: [-27, 4.9, 124], look: [-60, 25, 106], fov: 46 },
  { camera: 'tunnel', eye: [-256.5, 26.9, -48], look: [-255, 31.2, -69.3], fov: 42 },
  { camera: 'cut', eye: [-99.5, 22.3, -153.2], look: [-125.5, 23.8, -138.2], fov: 40 },
  { camera: 'town', eye: [195.9, 36.7, -16.9], look: [149.5, 22.7, -89.5], fov: 40 },
  { camera: 'depot', eye: [41, 21.4, -141], look: [41, 21.3, -157], fov: 42 },
  { camera: 'cab', rig: 'cab' },
  { camera: 'trackside', eye: [-192.5, 29.1, 111.8], look: [-120, 29.2, 110], fov: 38 },
  { camera: 'night', eye: [-37.9, 12, 180], look: [-37.9, 23, 110], fov: 38, time: NIGHT },
]

// The bench worlds: the fifteen Appalachian kinds, one at a time (look section 4, "Worlds").
// `aim` is the height of the piece's most telling detail above its ground; `lamps` marks the
// pieces with lamps or windows, which also get the dusk camera. Heights and footprints are
// read live from SCENERY, so a K pull request that corrects its own row stays in frame.
const BENCH_KINDS = [
  { kind: 'oak', aim: 1.6, lamps: false },
  { kind: 'maple', aim: 1.6, lamps: false },
  { kind: 'poplar', aim: 1.6, lamps: false },
  { kind: 'laurel', aim: 0.8, lamps: false },
  { kind: 'outcrop', aim: 1.6, lamps: false },
  { kind: 'coalpile', aim: 1, lamps: false },
  { kind: 'depot', aim: 1.5, lamps: true },
  { kind: 'tipple', aim: 3, lamps: true },
  { kind: 'camphouse', aim: 1.5, lamps: true },
  { kind: 'store', aim: 1.5, lamps: true },
  { kind: 'chapel', aim: 1.5, lamps: true },
  { kind: 'tank', aim: 6.2, lamps: true },
  { kind: 'signal', aim: 5, lamps: true },
  { kind: 'mailcart', aim: 0.7, lamps: false },
  { kind: 'crossbuck', aim: 3.2, lamps: false },
]

function usage() {
  console.log(
    'Usage: node scripts/review-shots.mjs [webkit|chrome] --world <world> --label <label> [--bridge <style>]',
  )
  console.log(`  world:  ${WORLDS.join(', ')}`)
  console.log(`  bridge: ${BRIDGES.join(', ')} (twin only)`)
}

const args = process.argv.slice(2)
let engine = 'webkit'
let world = null
let label = null
let bridge = null
const rest = []
for (let i = 0; i < args.length; i++) {
  const arg = args[i]
  if (arg === '--world') world = args[++i]
  else if (arg === '--label') label = args[++i]
  else if (arg === '--bridge') bridge = args[++i]
  else if (arg === '--help' || arg === '-h') {
    usage()
    process.exit(0)
  } else if (arg.startsWith('--')) {
    console.error(`Unknown option ${arg}`)
    usage()
    process.exit(1)
  } else rest.push(arg)
}
if (rest.length > 1) {
  console.error('Unexpected arguments')
  usage()
  process.exit(1)
}
if (rest.length) engine = rest[0]
if (!['webkit', 'chrome'].includes(engine)) {
  console.error(`Choose webkit or chrome, not ${engine}`)
  process.exit(1)
}
if (!world || !WORLDS.includes(world)) {
  console.error(`A --world of ${WORLDS.join(', ')} is required`)
  process.exit(1)
}
if (!label) {
  console.error('A --label naming the pull request is required')
  process.exit(1)
}
label = label.toLowerCase().replace(/[^a-z0-9-]+/g, '-')
if (bridge && !BRIDGES.includes(bridge)) {
  console.error(`Choose a bridge style of ${BRIDGES.join(', ')}`)
  process.exit(1)
}
if (bridge && world !== 'twin') {
  console.error("--bridge styles the twin world's viaduct, so it needs --world twin")
  process.exit(1)
}

const git = (...gitArgs) => execFileSync('git', gitArgs, { encoding: 'utf8' }).trim()
let commit
let sha
let dirty
try {
  commit = git('rev-parse', 'HEAD')
  sha = git('rev-parse', '--short', 'HEAD')
  dirty = git('status', '--porcelain') !== ''
} catch {
  console.error('Could not read the git commit; run from the repository root')
  process.exit(1)
}
if (dirty)
  console.warn('warning: the working tree is dirty; the shots capture the tree, not the commit')

const hardware = {
  platform: platform(),
  release: release(),
  cpu: cpus()[0]?.model ?? 'unknown',
  cores: cpus().length,
}

// The browser side runs inside the renderer's probe page. It imports the app's own modules
// through Vite, so the worlds are built by the game's real code. The capture constants mirror
// the look doc: the film's default aperture 5.4, the 90 settling frames for the rig cameras,
// and the bench camera rules of look section 4.
const setup = async () => {
  const { Film } = await import('/src/view/camera-film.ts')
  const { loadMaps } = await import('/src/view/materials.ts')
  const { initializeLayout, Railway } = await import('/src/view/railway.ts')
  const THREE = await import('/node_modules/three/build/three.module.js')
  const canvas = document.querySelector('canvas')
  const game = new Railway(new Film(canvas), await loadMaps(() => {}))
  game.setQuality('studio')
  window.review = { game, THREE, initializeLayout }
}

const build = async ({ world: which, kind, bridge: style }) => {
  const { game, initializeLayout } = window.review
  // An empty standard-gauge Appalachian board for the kit pieces. Appalachian land is Laurel Gap's
  // valley since L1, so stacked flatten strokes level a patch round the origin for the bench.
  const blank = (name) => ({
    version: 2,
    name,
    land: 'appalachian',
    gauge: 'standard',
    seed: 1941,
    width: 600,
    depth: 420,
    network: { nodes: [], tracks: [], switches: {} },
    trains: [],
    pieces: [],
    strokes: Array.from({ length: 4 }, () => ({ x: 8, z: 15, radius: 120, target: 15, delta: 0 })),
  })
  let layout
  if (which === 'lichtensee') {
    const { lichtensee } = await import('/src/world/lichtensee.ts')
    layout = initializeLayout(lichtensee())
  } else if (which === 'twin') {
    const { lichtensee } = await import('/src/world/lichtensee.ts')
    const { noise } = await import('/src/world/math.ts')
    const twin = lichtensee()
    // Seed the wild forest while the layout is still Alpine; the terrain stays Lichtensee's.
    initializeLayout(twin)
    twin.name = 'Twin'
    twin.land = 'appalachian'
    twin.gauge = 'standard'
    twin.version = 2
    // The fixed mapping table (look section 4, "Worlds"). Pieces the table does not name stay.
    const mapped = {
      pine: 'pine',
      shrub: 'laurel',
      boulder: 'outcrop',
      chalet: 'camphouse',
      inn: 'store',
      church: 'chapel',
      station: 'depot',
    }
    for (const piece of twin.pieces) {
      if (piece.kind === 'birch') {
        // Broadleaf trees go to the K1 mix by a drift noise (30-80 m drifts, look section 1).
        const drift = noise(piece.x / 56 + 3.1, piece.z / 56 - 7.7)
        piece.kind = drift < 0.4 ? 'maple' : drift < 0.733 ? 'oak' : 'poplar'
      } else if (mapped[piece.kind]) {
        piece.kind = mapped[piece.kind]
      }
    }
    if (style) {
      const viaduct = twin.network.tracks.find((track) => track.id === 'viaduct')
      if (viaduct) viaduct.style = style
    }
    layout = twin
  } else if (which === 'bench') {
    const bench = blank('Bench')
    // One kit piece at a time at the origin, door to +Z, at seeds 1-4, 8 m apart.
    for (const seed of [1, 2, 3, 4]) {
      bench.pieces.push({
        id: `bench-${kind}-${seed}`,
        kind,
        x: (seed - 1) * 8,
        z: 0,
        yaw: 0,
        scale: 1,
        lift: 0,
        seed,
      })
    }
    layout = bench
  } else if (which === 'stand') {
    const { noise, random } = await import('/src/world/math.ts')
    const stand = blank('Stand')
    // A 30 x 30 m stand of 40 trees in the section 4.1 mix, in drifts rather than evenly.
    const rng = random(1941)
    const spots = []
    for (let attempt = 0; spots.length < 40 && attempt < 4000; attempt++) {
      const x = (rng() - 0.5) * 30
      const z = (rng() - 0.5) * 30
      if (spots.every((s) => Math.hypot(s.x - x, s.z - z) > 2.5)) spots.push({ x, z })
    }
    spots.forEach((spot, i) => {
      const drift = noise(spot.x / 18 + 11.3, spot.z / 18 - 4.1)
      const tree =
        drift < 0.3
          ? 'maple'
          : drift < 0.55
            ? 'oak'
            : drift < 0.75
              ? 'poplar'
              : drift < 0.85
                ? 'birch'
                : 'pine'
      stand.pieces.push({
        id: `stand-${i}`,
        kind: tree,
        x: Math.round(spot.x * 100) / 100,
        z: Math.round(spot.z * 100) / 100,
        yaw: rng() * 6.28,
        scale: 1,
        lift: 0,
        seed: Math.floor(rng() * 1e6),
      })
    })
    layout = stand
  } else {
    const { laurelgap } = await import('/src/world/laurelgap.ts')
    layout = laurelgap()
  }
  await game.replace(layout, true)
  // The simulation is paused in the layout's opening state, so trains stand where they open.
  game.paused = true
  // Keep drawing until every car that picks detail levels has grafted its full level, so no shot
  // catches packed stock still loading (T13). Cars without levels are ready as they stand. The
  // near trees of the woods come in a detail file of their own.
  const cars = () => (game.table?.fleet ?? []).flatMap((stock) => stock.cars)
  const waiting = () => cars().filter((car) => car.levelled && !car.levels().includes('full'))
  const wooded = () => game.table?.woods?.whole() ?? true
  for (let i = 0; i < 2000; i++) {
    if (waiting().length === 0 && wooded()) break
    game.draw(1 / 60)
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  // A detail file that failed or timed out leaves its car on the middle level: report its kind,
  // so the shots say so instead of passing for full detail.
  const partial = [...new Set(waiting().map((car) => car.kind))].sort()
  if (!wooded()) partial.push('woods')
  return { name: layout.name, pieces: layout.pieces.length, trains: layout.trains.length, partial }
}

const capture = async (shot) => {
  const { game, THREE } = window.review
  const canvas = document.querySelector('canvas')
  // Set the target time and the eased hour together, or the sky stays at the previous hour on
  // a zero-length frame (look section 4, "Settings").
  game.time = shot.time
  game.hour = shot.time
  game.sky.setTime(shot.time)
  if (shot.rig) {
    if (shot.rig === 'cab' && !game.train) return { skip: 'this world has no train' }
    game.setView(shot.rig)
    for (let i = 0; i < 90; i++) game.draw(0.05)
    return {
      data: canvas.toDataURL('image/jpeg', 0.9),
      calls: game.film.calls,
      triangles: game.film.triangles,
      distance: game.rig.radius,
    }
  }
  let eye
  let look
  let fov
  if (shot.kind) {
    // The bench camera for a kind, measured from the piece's live size (look section 4, "Bench
    // cameras"). Heights and footprints are read from SCENERY, so a K pull request that
    // corrects its own row stays in frame.
    const { SCENERY } = await import('/src/editor/scenery.ts')
    const info = SCENERY[shot.kind]
    const height = info.height
    const half = info.half[1]
    const ground = game.field.at(0, 0)
    const tan = Math.tan((20 * Math.PI) / 180)
    if (shot.camera === 'close' || shot.camera === 'dusk') {
      // 1.7 m eye height, 4 m from the nearest surface of the piece, aimed at its most telling
      // detail, 40 degrees.
      eye = [0, ground + 1.7, half + 4]
      look = [0, ground + shot.aim, 0]
      fov = 40
    } else if (shot.camera === 'hero') {
      // 30 degrees to the right of the front, eye 1.7 m above the ground, at the distance where
      // the piece fills 80 % of the frame height (at least 4 m), aimed at 45 % of its height.
      const distance = Math.max(4, height / (1.6 * tan))
      eye = [0.5 * distance, ground + 1.7, Math.cos(Math.PI / 6) * distance]
      look = [0, ground + 0.45 * height, 0]
      fov = 40
    } else {
      // seeds 1-4 side by side, 8 m apart, from 40 m out and 10 m up, 34 degrees, aimed at 45 %
      // of the piece's height so the whole row is in frame.
      eye = [12, ground + 10, 40]
      look = [12, ground + 0.45 * height, 0]
      fov = 34
    }
  } else if (shot.camera === 'stand') {
    // The 40-tree stand from 60 m out and 15 m up, 34 degrees (look section 4).
    const ground = game.field.at(0, 0)
    eye = [0, ground + 15, 60]
    look = [0, ground + 2, 0]
    fov = 34
  } else {
    eye = shot.eye
    look = shot.look
    fov = shot.fov
  }
  const field = game.field
  const e = new THREE.Vector3(...eye)
  // Keep the eye at least 0.4 m above the terrain (look section 4, "Settings").
  e.y = Math.max(e.y, field.at(e.x, e.z) + 0.4, 0.4)
  const l = new THREE.Vector3(...look)
  const cam = game.camera
  const distance = e.distanceTo(l)
  // The game draws with its lens held here, so each car picks the detail level it shows from this
  // camera and not from the last one. Twice, because close scenery detail is only fetched after a
  // board's first picture.
  const { rig } = game
  rig.update = () => {
    cam.fov = fov
    cam.aspect = game.film.width / game.film.height
    cam.position.copy(e)
    cam.lookAt(l)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
  game.draw(0)
  game.draw(0)
  delete rig.update
  game.sky.frame(l, distance)
  // Two passes let shadow maps and reflections settle on the new view. Focus is the distance
  // from eye to target with the film's default aperture, so the subject is always sharp.
  game.film.draw(game.scene, cam, distance, 5.4)
  // Trackside pieces fetch their close detail as a camera comes near. Wait, so no shot misses it.
  await game.table.village.settled()
  game.film.draw(game.scene, cam, distance, 5.4)
  game.film.draw(game.scene, cam, distance, 5.4)
  return {
    data: canvas.toDataURL('image/jpeg', 0.9),
    calls: game.film.calls,
    triangles: game.film.triangles,
    distance,
    eye: e.toArray(),
    look: l.toArray(),
  }
}

// The shot plan for the requested world, grouped into the worlds it builds.
function plan() {
  const hour = HOURS[world]
  if (world === 'bench') {
    const groups = BENCH_KINDS.map(({ kind, aim, lamps }) => ({
      world: 'bench',
      kind,
      shots: [
        { kind, aim, camera: 'close', time: hour },
        { kind, aim, camera: 'hero', time: hour },
        { kind, aim, camera: 'seeds', time: hour },
        ...(lamps ? [{ kind, aim, camera: 'dusk', time: NIGHT }] : []),
      ],
    }))
    groups.push({ world: 'stand', shots: [{ camera: 'stand', time: hour }] })
    return groups
  }
  const shots = (world === 'laurelgap' ? LAURELGAP_CAMERAS : LAYOUT_CAMERAS).map((camera) => ({
    ...camera,
    time: camera.time ?? hour,
  }))
  return [{ world, shots }]
}

const fileName = (shot) =>
  shot.camera === 'stand'
    ? 'stand.jpg'
    : shot.kind
      ? `${shot.kind}-${shot.camera}.jpg`
      : `${shot.camera}.jpg`

const dir = join('output', 'review', label, sha, world)
await mkdir(dir, { recursive: true })
const record = []
let browserVersion = 'unknown'
await withRenderer(engine, { width: WIDTH, height: HEIGHT }, async (page, version) => {
  browserVersion = version
  page.setDefaultTimeout(600000)
  await page.evaluate(setup)
  for (const group of plan()) {
    const summary = await page.evaluate(build, { world: group.world, kind: group.kind, bridge })
    console.log(`built ${summary.name}: ${summary.pieces} pieces, ${summary.trains} trains`)
    if (summary.partial.length)
      console.warn(
        `warning: no full detail level loaded for ${summary.partial.join(', ')}; ${summary.name} shots show the middle level`,
      )
    for (const shot of group.shots) {
      const file = fileName(shot)
      if (shot.pending) {
        record.push({
          camera: shot.camera,
          kind: shot.kind ?? null,
          file: null,
          time: shot.time,
          skipped: shot.pending,
        })
        continue
      }
      const result = await page.evaluate(capture, shot)
      if (result.skip) {
        record.push({
          camera: shot.camera,
          kind: shot.kind ?? null,
          file: null,
          time: shot.time,
          skipped: result.skip,
        })
        continue
      }
      await writeFile(join(dir, file), Buffer.from(result.data.split(',')[1], 'base64'))
      record.push({
        camera: shot.camera,
        kind: shot.kind ?? null,
        file,
        time: shot.time,
        eye: result.eye ?? null,
        look: result.look ?? null,
        fov: shot.fov ?? null,
        calls: result.calls,
        triangles: result.triangles,
        distance: +result.distance.toFixed(1),
        partial: summary.partial,
      })
      console.log(
        `${engine} ${version} - ${join(dir, file)} - ${result.calls} calls - ${result.triangles} triangles`,
      )
    }
  }
})
await writeFile(
  join(dir, 'shots.json'),
  JSON.stringify(
    {
      engine,
      version: browserVersion,
      label,
      world,
      commit,
      dirty,
      bridge: bridge ?? null,
      quality: 'studio',
      viewport: { width: WIDTH, height: HEIGHT, dpr: 1 },
      jpeg: JPEG,
      hardware,
      record,
    },
    null,
    1,
  ),
)
console.log(`wrote ${record.filter((r) => r.file).length} shots to ${dir}`)
