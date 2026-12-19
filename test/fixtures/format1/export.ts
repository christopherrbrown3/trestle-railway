// Writes the format 1 fixtures with Trestle 1.1.2's own code, so the tests can prove that
// everything 1.0.0 to 1.1.2 saved still opens and re-encodes unchanged. Run it from the
// repository root against the 1.1.2 sources (main at a65613f), as README.md describes:
//
//   node test/fixtures/format1/export.ts output/v112/src
import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const source = process.argv[2]
if (!source) throw new Error('Name the 1.1.2 src folder, for example output/v112/src.')
const root = resolve(source)
const from = (path: string) => import(pathToFileURL(join(root, path)).href)
const out = (name: string) => new URL(name, import.meta.url)

const library = await from('library/index.ts')
const rail = await from('rail/index.ts')
const tools = await from('build/rail-tools.ts')
const { sculpt } = await from('editor/terrain.ts')
const { placePiece } = await from('editor/scenery.ts')
const { placeTrain } = await from('editor/trains.ts')
const { Field, plantValley } = await from('world/field.ts')
const { emptyLayout, lichtensee } = await from('world/lichtensee.ts')
const { wintertal } = await from('world/wintertal.ts')

if (library.FORMAT !== 1)
  throw new Error(`${root} is not Trestle 1.1.2: it writes format ${library.FORMAT}.`)

/** What 1.1.2's Export and Save write once a layout has been opened, imported or edited. */
const written = (layout: unknown): string =>
  library.encodeLayout(library.parseLayout(library.encodeLayout(layout)))

/** As `initializeLayout` in 1.1.2's view/railway.ts plants an Alpine board on opening. */
function opened(layout: { land: string; network: unknown }) {
  if (layout.land === 'alpine')
    plantValley(layout, new Field(layout, new rail.RailGraph(layout.network)))
  return layout
}

type Spot = { kind: 'free'; point: { x: number; y: number; z: number } }
const free = (x: number, z: number, y = 5.51): Spot => ({ kind: 'free', point: { x, y, z } })
const field = (layout: { network: unknown }) => new Field(layout, new rail.RailGraph(layout.network))

/** A board built with 1.1.2's own tools: curves, junctions, diamonds, switches, a lane, a
 * flattened site, scenery and a train that has run across a switch and keeps its route. */
function built() {
  const world = emptyLayout('Junction and diamond')
  const loop = tools.addRailTemplate(world, 'passing')
  const train = placeTrain(world, loop.spawn, {
    vehicles: ['electric', 'coach', 'boxcar', 'flatbed'],
    name: 'Mixed local',
  })
  train.throttle = 0.7
  // A curved spur leaves the loop at a switch.
  const spur = tools.addRail(world, tools.snapRail(world, { x: 40, y: 5.51, z: 48 }), free(120, 96), {
    curve: true,
    bow: 14,
  })
  // A straight line crosses both sides of the loop at grade, which makes two diamonds.
  tools.addRail(world, free(-20, -105), free(-20, 105))
  world.lanes = [
    {
      width: 4,
      points: [
        [-150, -70],
        [-90, -82],
        [-40, -96],
      ],
    },
  ]
  const ground = field(world)
  world.strokes.push(
    ...sculpt(
      world,
      ground,
      'flatten',
      [
        [-110, 60],
        [-96, 66],
      ],
      11,
    ),
  )
  for (const [kind, x, z] of [
    ['pine', -130, 90],
    ['birch', -120, 95],
    ['chalet', -104, 70],
    ['bench', 60, -64],
    ['fence', -140, 60],
  ] as const)
    placePiece(world, field(world), new rail.RailGraph(world.network), { kind, x, z })
  // Run it until its consist spans a joint, so the saved route matters on reopening.
  const moving = new rail.RailGraph(world.network)
  const spans = () => (train.route?.behind.length ?? 0) + (train.route?.ahead.length ?? 0)
  for (let i = 0; i < 400 && !(train.speed > 5 && spans()); i++)
    rail.stepTrains(moving, world.trains, 0.25)
  if (!spans() || train.speed <= 5) throw new Error('The train did not move onto a saved route.')
  // Then turn every switch the train is not standing on to its other route.
  if (!moving.isJunction(spur.start)) throw new Error('The spur did not leave the loop at a switch.')
  const turned = world.network.nodes.filter(
    (n: { id: string }) =>
      moving.branches(n.id).length > 1 &&
      rail.setSwitch(moving, world.trains, n.id, moving.branches(n.id)[1]),
  )
  if (!turned.length) throw new Error('No switch could be set.')
  // A diamond is a four-track node with two through routes and nothing to switch.
  const diamonds = world.network.nodes.filter(
    (n: { id: string }) => moving.isJunction(n.id) && !moving.branches(n.id).length,
  )
  if (diamonds.length < 2) throw new Error('The cross line did not make two diamonds.')
  return world
}

const files: Record<string, string> = {
  'lichtensee.json': written(opened(lichtensee())),
  'wintertal.json': written(opened(wintertal())),
  'blank.json': written(emptyLayout()),
  'built.json': written(built()),
}
for (const [name, text] of Object.entries(files)) await writeFile(out(name), text)

// One shelf record exactly as 1.1.2 stores it: a header line, then the layout.
const records = new Map<string, string>()
const storage = {
  get length() {
    return records.size
  },
  key: (i: number) => [...records.keys()][i] ?? null,
  getItem: (key: string) => records.get(key) ?? null,
  setItem: (key: string, value: string) => void records.set(key, String(value)),
  removeItem: (key: string) => void records.delete(key),
  clear: () => records.clear(),
}
const shelf = new library.Shelf(storage)
const id = shelf.save(library.parseLayout(files['built.json']))
await writeFile(out('shelf-record.txt'), records.get(library.PREFIX + id) as string)
console.log(`Wrote ${Object.keys(files).join(', ')} and shelf-record.txt (${id}) from ${root}`)
