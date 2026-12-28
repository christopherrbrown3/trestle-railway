import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DataTexture,
  DynamicDrawUsage,
  FloatType,
  Frustum,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InstancedMesh,
  InterleavedBufferAttribute as Interleaved,
  LOD,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  RGBAFormat,
  Sphere,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { ALLOWANCES, type Allowance } from '../stock/levels.ts'
import type { Field } from '../world/field.ts'
import { max, min } from '../world/math.ts'
import type { Placement } from '../world/types.ts'
import { type Eye, eye, GRID, pictures, SHELF } from './foliage.ts'
import { buffers, fetchDetail, fetchKit, type Kit, type Shelf, share, type View } from './kit.ts'
import { type Plant, planting, SHRUBS, SPREAD } from './planting.ts'
import { type Grain, type Rock, rockery, rocks } from './stones.ts'

// The Appalachian woods, drawn from the trees modelled in Blender (tools/woodland). Every plant
// stands on the table as one picture that knows its own depth. The ones near the camera are
// drawn instead as whole trees: boughs that turn to the viewer at the middle distance, and limbs
// with modelled sprays of leaves close by. How far each level reaches depends on the setting.

/**
 * What the woods may draw in one pass, and how far off a tree may keep each level, in metres
 * through a lens of 40 degrees. A longer lens moves them out as far as it brings the trees near.
 * `stone` is where a ledge changes to its lighter mesh, and `shade` how far one bough of a tree
 * still shades the next, whatever the lens.
 */
export type Woods = {
  triangles: number
  near: number
  middle: number
  stone: number
  shade: number
}
/** The woods' share of plan 2.7.2's three rows. */
export const WOODS = {
  studio: { triangles: 600_000, near: 90, middle: 145, stone: 90, shade: 190 },
  laptop: { triangles: 380_000, near: 90, middle: 145, stone: 65, shade: 150 },
  phone: { triangles: 65_000, near: 0, middle: 145, stone: 22, shade: 60 },
} as const satisfies Record<string, Woods>
export const woodsFor = (row: Allowance): Woods =>
  row === ALLOWANCES.studio ? WOODS.studio : row === ALLOWANCES.phone ? WOODS.phone : WOODS.laptop

/**
 * Floats of one plant: site, build and two hues. The last is the share a level draws of it, and
 * in the records that pictures read, its model.
 */
const STRIDE = 16
function record(plant: Plant, { box }: View, to: Float32Array, at: number) {
  const { hue, grade } = plant
  to.set(
    [
      plant.x,
      plant.y,
      plant.z,
      plant.yaw,
      (plant.radius * SPREAD) / box.y,
      plant.height / (box.x + box.z),
      ...grade,
      hue[0].r,
      hue[0].g,
      hue[0].b,
      plant.crowd,
      hue[1].r,
      hue[1].g,
      hue[1].b,
      1,
    ],
    at,
  )
}
const FIELDS = ['site', 'build', 'hueA', 'hueB'] as const

/**
 * A wood hides most of the ground it stands on, so it is drawn before everything else and the
 * near trees before the far ones. The graphics card then skips whatever they cover.
 */
const FIRST = { trunks: -4, leaves: -3, boughs: -2, pictures: -1 }
function placed(
  name: string,
  geometry: InstancedBufferGeometry,
  material: Material,
  turn: keyof typeof FIRST,
) {
  geometry.instanceCount = 0
  const mesh = new Mesh(geometry, material)
  mesh.visible = false
  mesh.name = name
  mesh.renderOrder = FIRST[turn]
  mesh.receiveShadow = true
  // The plants stand all over the table and are chosen one by one.
  mesh.frustumCulled = false
  return mesh
}

/** The plants of one model that a level draws for this picture, and the meshes it takes. */
class Stand {
  count = 0
  readonly first: number
  readonly meshes: Mesh<InstancedBufferGeometry>[]
  /** What one plant costs. */
  readonly triangles: number
  constructor(first: number, meshes: Mesh<InstancedBufferGeometry>[]) {
    this.first = first
    this.meshes = meshes
    this.triangles = meshes.reduce((n, m) => n + m.geometry.drawRange.count / 3, 0)
  }
}
/** A mesh of a level: what it is called, which shelf it comes from and how it is drawn. */
type Part = { shelf: Shelf; suffix: string; material: Material; turn: keyof typeof FIRST }

/** One level of the trees near the camera. All its models and all its plants share buffers. */
class Level {
  readonly stands: (Stand | undefined)[]
  private readonly data: Float32Array
  private readonly buffer: InstancedInterleavedBuffer
  /** `counts` is how many plants the table has of each model. */
  constructor(names: readonly string[], counts: readonly number[], parts: readonly Part[]) {
    this.data = new Float32Array(counts.reduce((a, b) => a + b, 0) * STRIDE)
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE, 1)
    this.buffer.setUsage(DynamicDrawUsage)
    const shared = parts.map(({ shelf }) => buffers(shelf))
    let first = 0
    this.stands = names.map((name, k) => {
      if (!counts[k]) return undefined
      const meshes = parts.map(({ shelf, suffix, material, turn }, i) => {
        const g = share(new InstancedBufferGeometry(), shared[i], shelf.cuts.get(name))
        for (const [n, field] of FIELDS.entries())
          g.setAttribute(field, new Interleaved(this.buffer, 4, first * STRIDE + n * 4))
        return placed(`${name}${suffix}`, g, material, turn)
      })
      first += counts[k]
      return new Stand(first - counts[k], meshes)
    })
  }
  /** Triangles of one plant of a model the table has. */
  cost(model: number) {
    return (this.stands[model] as Stand).triangles
  }
  clear() {
    for (const stand of this.stands) if (stand) stand.count = 0
  }
  /** Draw a plant, or while it changes its level a share of its pixels. */
  put(model: number, records: Float32Array, at: number, share: number) {
    const stand = this.stands[model] as Stand
    const to = (stand.first + stand.count++) * STRIDE
    this.data.set(records.subarray(at, at + STRIDE), to)
    this.data[to + STRIDE - 1] = share
  }
  commit() {
    this.buffer.clearUpdateRanges()
    for (const stand of this.stands) {
      if (!stand) continue
      const { first, count } = stand
      for (const mesh of stand.meshes) {
        mesh.visible = count > 0
        mesh.geometry.instanceCount = count
      }
      if (!count) continue
      this.buffer.addUpdateRange(first * STRIDE, count * STRIDE)
      this.buffer.needsUpdate = true
    }
  }
}

/** Plants drawn as pictures, each a square and a number in the records of all, near ones first. */
class Row {
  readonly mesh: Mesh<InstancedBufferGeometry>
  private readonly data: Float32Array
  private readonly buffer: InstancedBufferAttribute
  private count = 0
  constructor(name: string, square: BufferGeometry, material: Material, capacity: number) {
    const geometry = share(new InstancedBufferGeometry(), square)
    this.data = new Float32Array(capacity * 2)
    this.buffer = new InstancedBufferAttribute(this.data, 2)
    this.buffer.setUsage(DynamicDrawUsage)
    geometry.setAttribute('listed', this.buffer)
    this.mesh = placed(name, geometry, material, 'pictures')
  }
  clear() {
    this.count = 0
  }
  put(plant: number, share: number) {
    this.data[this.count * 2] = plant
    this.data[this.count++ * 2 + 1] = share
  }
  commit() {
    this.mesh.visible = this.count > 0
    this.mesh.geometry.instanceCount = this.count
    if (!this.count) return
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0, this.count * 2)
    this.buffer.needsUpdate = true
  }
  /** Throw shadows and never be seen. */
  shade(depth: Material) {
    const { mesh } = this
    mesh.castShadow = true
    mesh.customDepthMaterial = depth
    mesh.onBeforeRender = () => {
      mesh.geometry.instanceCount = 0
    }
    mesh.onAfterRender = () => {
      mesh.geometry.instanceCount = this.count
    }
    return this
  }
}

/** Put numbers in order of their distance, near to far, by the metre. That is all it takes to
 * draw most crowns before the ones they hide, from the camera or from the sun. */
function ranked(distance: Float32Array, order: Uint32Array, starts: Uint32Array) {
  starts.fill(0)
  const slot = (d: number) => max(0, min(1024, Math.floor(d)))
  for (let i = 0; i < distance.length; i++) starts[slot(distance[i]) + 1]++
  for (let i = 1; i < starts.length; i++) starts[i] += starts[i - 1]
  for (let i = 0; i < distance.length; i++) order[starts[slot(distance[i])]++] = i
}

/** The camera something was chosen for, and how many metres and how far round it may move. */
class Choice {
  private readonly place = new Vector3(Infinity)
  private readonly look = new Vector4()
  private lens = new Vector2()
  private key: unknown[] = []
  private readonly metres: number
  private readonly turn: number
  constructor(metres: number, degrees: number) {
    this.metres = metres
    this.turn = Math.cos((degrees * Math.PI) / 180)
  }
  /** Whether the camera has moved enough, or anything else changed, to choose again. */
  due(position: Vector3, direction: Vector3, p: readonly number[], ...key: unknown[]) {
    const moved = this.place.distanceTo(position)
    const turned = this.look.x * direction.x + this.look.y * direction.y + this.look.z * direction.z
    const same =
      key.every((k, i) => k === this.key[i]) &&
      Math.abs(this.lens.x - p[0]) + Math.abs(this.lens.y - p[5]) < 0.02
    if (same && moved < this.metres && turned > this.turn) return
    const cut = !(moved < 10) || !same
    this.place.copy(position)
    this.look.set(direction.x, direction.y, direction.z, 0)
    this.lens.set(p[0], p[5])
    this.key = key
    return { cut }
  }
}

/** Seconds a tree takes from one level to the next. */
const CROSSING = 0.35
const PICTURE = 0
const BOUGHS = 1
const WHOLE = 2
/** How much nearer a plant counts once it is drawn at each level. */
const STAY = [1, 0.96, 0.92]

/**
 * The level each plant is drawn at. A plant that comes into view finds its level at once, and so
 * does every plant when the camera jumps. One that changes in view crosses over in a third of a
 * second, so a picture at rest never shows a tree between two levels.
 */
class Levels {
  readonly now: Uint8Array
  readonly past: Uint8Array
  /** How far each plant has come from its past level to the one it has now, 0 to 1. */
  readonly come: Float32Array
  private seen: Uint8Array
  private spare: Uint8Array
  private readonly crossing = new Set<number>()
  constructor(count: number) {
    this.now = new Uint8Array(count)
    this.past = new Uint8Array(count)
    this.come = new Float32Array(count).fill(1)
    this.seen = new Uint8Array(count)
    this.spare = new Uint8Array(count)
  }
  get busy() {
    return this.crossing.size > 0
  }
  /** Give the plants in view their levels, one after another. The others go back to pictures. */
  set(inView: readonly number[], level: (plant: number) => number, cut: boolean) {
    const { now, past, come, crossing, seen: before } = this
    this.seen = this.spare.fill(0)
    this.spare = before
    for (const i of inView) {
      this.seen[i] = 1
      const next = level(i)
      if (next !== now[i]) {
        // On its way back it starts from where it has got to.
        come[i] = come[i] < 1 && next === past[i] ? 1 - come[i] : 0
        past[i] = now[i]
        now[i] = next
        crossing.add(i)
      }
      if (cut || !before[i]) this.arrive(i)
    }
    for (let i = 0; i < before.length; i++) {
      if (!before[i] || this.seen[i]) continue
      now[i] = PICTURE
      this.arrive(i)
    }
  }
  private arrive(i: number) {
    this.come[i] = 1
    this.crossing.delete(i)
  }
  step(seconds: number) {
    for (const i of this.crossing) {
      this.come[i] += seconds / CROSSING
      if (this.come[i] >= 1) this.arrive(i)
    }
  }
}

/**
 * How many pixels the picture of a full-grown tree has for each metre of it. All pictures of a
 * kind have the same size, so a young tree has more and lets go of its boughs sooner, when its
 * picture is just as sharp. No tree keeps them further out than `WOODS` says: from there on a
 * picture has more light and shade.
 */
const SHARP = 9
/** Boughs of fewer triangles than this, a shrub's or a sapling's, are kept twice as far. */
const CHEAP = 200
/** What a lens of 40 degrees makes of a height at its own distance. */
const LENS = 1 / Math.tan((20 * Math.PI) / 180)

/** Milliseconds a board waits for its woods. After that it opens, and they follow. */
export const GRACE = 20_000

type Frame = { row: Allowance; lamplit: boolean }

/** The woods of one table. Its `root` fills up by the time it is `ready`. */
export function woodland(
  field: Field,
  pieces: readonly Placement[],
  loader: GLTFLoader,
  grain: Grain,
  grace = GRACE,
) {
  const root = new LOD()
  root.name = 'Woods'
  root.autoUpdate = true
  const frame: Frame = { row: ALLOWANCES.laptop, lamplit: false }
  let gone = false
  let whole = () => !plants.length
  const plants = planting(field, pieces)
  const stones = rocks(field, pieces)
  const woods = {
    root,
    plants,
    stones,
    ready: Promise.resolve(),
    /** Settles when the woods stand, however late, for what lies under them to look again. */
    mounted: Promise.resolve(),
    /** The detail budget and whether this frame reads stars from the film. */
    allow(row: Allowance, lamplit = false) {
      frame.row = row
      frame.lamplit = lamplit
    },
    /** Whether trees near the camera can be drawn at the finest level this row allows. */
    whole: () => whole(),
    /** The table is being cleared away. A kit that comes late has nowhere to go. */
    dispose() {
      gone = true
    },
  }
  if (!plants.length && !stones.length) return woods
  const source = fetchKit(loader)
  woods.mounted = source.base.then(
    (kit) => {
      if (gone) return
      whole = mount(root, plants, stones, kit, grain, frame, () => fetchDetail(loader, source, kit))
    },
    // A board without its trees is still a railway.
    (error) => console.warn('The woods did not load.', error),
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  const patience = new Promise<void>((done) => {
    timer = setTimeout(done, grace)
  })
  woods.ready = Promise.race([woods.mounted, patience]).finally(() => clearTimeout(timer))
  return woods
}

function mount(
  root: LOD,
  plants: Plant[],
  stones: Rock[],
  kit: Kit,
  grain: Grain,
  frame: Frame,
  more: () => Promise<void>,
) {
  const gaze: Eye = eye(kit.glsl)
  const names = [...kit.views.keys()]
  const views = [...kit.views.values()]
  const stock = plants.filter((plant) => kit.views.has(plant.model))

  // The record of every plant, for the stands to copy from and for the pictures to look up.
  const shelves = max(1, Math.ceil(stock.length / SHELF))
  const listed = new Float32Array(shelves * SHELF * STRIDE)
  const records = new Float32Array(stock.length * STRIDE)
  const kinds = new Uint8Array(stock.length)
  const counts = names.map(() => 0)
  /** How many times further off each plant counts than it is, and how far it keeps its boughs. */
  const pace = new Float32Array(stock.length)
  const reach = new Float32Array(stock.length)
  const sheet = kit.pictures.map.image as { width: number; height: number }
  for (const [i, plant] of stock.entries()) {
    kinds[i] = names.indexOf(plant.model)
    counts[kinds[i]]++
    const { z: across, w: up } = views[kinds[i]].frame
    const pixels = min(
      (across * sheet.width) / (2 * plant.radius),
      (up * sheet.height) / plant.height,
    )
    pace[i] = max(1, pixels / GRID / SHARP)
    reach[i] = (kit.middle.cuts.get(plant.model)?.count ?? 0) / 3 < CHEAP ? 2 : 1
    record(plant, views[kinds[i]], records, i * STRIDE)
  }
  listed.set(records)
  for (const [i, kind] of kinds.entries()) {
    const at = i * STRIDE
    listed[at + STRIDE - 1] = kind
    // From afar a tree stands upright. Only close to it can you see its roots follow the slope.
    if (!SHRUBS.has(stock[i].species)) listed.fill(0, at + 6, at + 8)
  }
  const library = new DataTexture(listed, SHELF * 4, shelves, RGBAFormat, FloatType)
  library.needsUpdate = true
  const paints = pictures(kit.pictures, views, library, gaze)
  const square = new BufferGeometry()
  const corners = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0])
  square.setAttribute('position', new BufferAttribute(corners, 3))
  square.setIndex([0, 1, 2, 0, 2, 3])
  // A square with normals shares the same Lambert variant as the modelled trees.
  square.computeVertexNormals()
  const lineup = (name: string) => new Row(name, square, paints.colour, stock.length)
  const distant = lineup('woods-far')
  distant.mesh.onBeforeRender = (renderer) => {
    // Without coverage samples an edge is all or nothing. The canvas itself always has some.
    gaze.soft.value = (renderer.getRenderTarget()?.samples ?? 4) > 0 ? 1 : 0
  }
  // Pictures cast the shadows of every plant, whatever level it is drawn at.
  const boards = lineup('woods-shade-flat').shade(paints.flat)
  const crowns = lineup('woods-shade-round').shade(paints.round)
  root.add(distant.mesh, boards.mesh, crowns.mesh)
  const bins = new Uint32Array(1026)
  let turned = 0
  // The way to the sun, and the plants in the order in which its light meets them.
  const sun = new Vector3()
  const sunlit = new Uint32Array(stock.length)
  boards.mesh.onBeforeShadow = (_renderer, _object, _camera, { matrixWorld }) => {
    const [x, y, z] = matrixWorld.elements.slice(8, 11)
    if (sun.x * x + sun.y * y + sun.z * z > 0.9995) return
    sun.set(x, y, z)
    // The middle of the table lies 512 m into the range that `ranked` tells apart.
    const depth = stock.map((p) => 512 - p.x * x - (p.y + p.height / 2) * y - p.z * z)
    ranked(Float32Array.from(depth), sunlit, bins)
    turned++
  }
  paints.colour.addEventListener('dispose', () => {
    library.dispose()
    paints.flat.dispose()
    paints.round.dispose()
  })

  const canopy: Material[] = [paints.colour]
  const level = (...parts: Part[]) => {
    for (const { material } of parts) if (material.alphaToCoverage) canopy.push(material)
    const made = new Level(names, counts, parts)
    for (const stand of made.stands) if (stand) root.add(...stand.meshes)
    return made
  }
  const middle = level({
    shelf: kit.middle,
    suffix: '-middle',
    material: paints.leaves(kit.pictures, 'boughs', 1.5, 1.25),
    turn: 'boughs',
  })
  let near: Level | undefined
  function detail({ leaves: sprays, wood, sheet }: NonNullable<Kit['detail']>) {
    near = level(
      {
        shelf: sprays,
        suffix: '-near',
        material: paints.leaves(sheet, 'sprays', 1.75, 1),
        turn: 'leaves',
      },
      { shelf: wood, suffix: '-wood-near', material: paints.leaves(sheet, 'bark'), turn: 'trunks' },
    )
  }

  // The ground strews leaves under every crown it finds among the instanced meshes. This one
  // holds each crown once, whatever the levels draw, and is itself never drawn.
  const census = new InstancedMesh(
    new BufferGeometry(),
    new MeshBasicMaterial({ alphaTest: 0.5 }),
    stock.length,
  )
  census.name = 'woods-crowns'
  census.visible = false
  census.geometry.boundingBox = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 1, 1))
  const matrix = new Matrix4()
  for (const [i, { x, y, z, radius, height }] of stock.entries())
    census.setMatrixAt(i, matrix.makeScale(radius, height, radius).setPosition(x, y, z))
  root.add(census)
  const setStones = rockery(root, stones, kit.stone, grain)

  kit.users++
  distant.mesh.geometry.addEventListener('dispose', () => {
    if (--kit.users) return
    for (const sheet of [kit.pictures, kit.stone.sheet, kit.detail?.sheet]) sheet?.map.dispose()
  })

  const choice = new Choice(0.7, 1.1)
  const shading = new Choice(5, 6)
  const eyeAt = new Vector3()
  const forward = new Vector3()
  const frustum = new Frustum()
  const clip = new Matrix4()
  const bounds = new Sphere()
  const away = new Float32Array(stock.length)
  const gaps = new Float32Array(stock.length)
  const sorted = new Uint32Array(stock.length)
  let order = sorted
  // Even a picture costs two triangles. On very large boards leave at least 5,000
  // for nearby boughs. Keep all placed trees (at most 20,000), then sample only
  // the generated growth evenly in planting order so it stays put as the eye moves.
  const firstYoung = stock.findIndex((plant) => !plant.placed)
  const young = stock.length - firstYoung
  const slots = (WOODS.phone.triangles - 5_000) / 2 - firstYoung
  const light =
    young > slots
      ? stock.map((_, i) => i < firstYoung || ((i - firstYoung) * slots) % young < slots)
      : undefined
  const seen: number[] = []
  const levels = new Levels(stock.length)
  let attempts = 0
  let retry = 0
  let waiting = false
  let last = 0
  /** Whether the camera sees a plant, or could after moving and turning a little. */
  function inView(i: number, metres: number, turn: number) {
    const { x, y, z, height, radius } = stock[i]
    bounds.center.set(x, y + height / 2, z)
    bounds.radius = max(height / 2, radius * SPREAD) + metres + away[i] * turn
    return frustum.intersectsSphere(bounds)
  }
  /** Spend the triangles on the plants in view, the nearest first. `lens` makes them look nearer. */
  function choose(limit: Woods, cut: boolean, lens: number) {
    const keep = limit === WOODS.phone ? light : undefined
    seen.length = 0
    // This walk touches thousands of trees on a moving frame. Avoid a temporary
    // pair per tree and use ordinary Euclidean distance within the layout bounds.
    for (let i = 0; i < stock.length; i++) {
      if (keep && !keep[i]) continue
      const { x, y, z, height } = stock[i]
      const dx = x - eyeAt.x,
        dy = y + height / 2 - eyeAt.y,
        dz = z - eyeAt.z
      away[i] = Math.sqrt(dx * dx + dy * dy + dz * dz)
      // A plant keeps the level it has a little longer, or it would flicker at the border.
      gaps[i] = (away[i] / lens) * pace[i] * (cut ? 1 : STAY[levels.now[i]])
      if (gaps[i] < limit.middle * reach[i] * 1.1 && inView(i, 1, 0.03)) seen.push(i)
    }
    seen.sort((a, b) => gaps[a] - gaps[b])
    ranked(away, sorted, bins)
    order = keep ? sorted.filter((i) => keep[i]) : sorted
    // The far squares are always there. What is left of the budget goes to the nearest first, up
    // to half of it for whole trees and the rest for boughs.
    let left = limit.triangles - 2 * order.length
    let whole = left / 2
    const wanted = (i: number) => {
      const full = near && gaps[i] < limit.near ? near.cost(kinds[i]) : Infinity
      if (full <= min(whole, left)) {
        whole -= full
        left -= full
        return WHOLE
      }
      const boughs = gaps[i] < limit.middle * reach[i] ? middle.cost(kinds[i]) : Infinity
      if (boughs > left) return PICTURE
      left -= boughs
      return BOUGHS
    }
    // Both meshes draw during a fade. Reserve every level still on screen before spending
    // anything on new ones. Pictures are already paid for above, even under a whole tree.
    const cost = (i: number, level: number) =>
      level === WHOLE && near ? near.cost(kinds[i]) : level === BOUGHS ? middle.cost(kinds[i]) : 0
    let spare = left
    const { now, past, come } = levels
    if (!cut)
      for (const i of seen) {
        spare -= cost(i, now[i])
        if (come[i] < 1) spare -= cost(i, past[i])
      }
    waiting = false
    levels.set(
      seen,
      (i) => {
        const next = wanted(i)
        if (cut || next === now[i] || (come[i] < 1 && next === past[i])) return next
        const extra = cost(i, next)
        if (extra <= spare) {
          spare -= extra
          return next
        }
        // Let the outgoing boughs finish before bringing up the next ones, even if the
        // camera comes to rest here. No jump and no tree missing from the picture.
        waiting = true
        return PICTURE
      },
      cut,
    )
  }
  /** Choose which crowns shade themselves. Those the camera cannot see only throw shadows. */
  function shadow(limit: Woods) {
    paints.reach.value = limit.shade
    boards.clear()
    crowns.clear()
    const keep = limit === WOODS.phone ? light : undefined
    for (const i of turned ? sunlit : order) {
      if (keep && !keep[i]) continue
      ;(away[i] < limit.shade + 6 && inView(i, 6, 0.12) ? crowns : boards).put(i, 1)
    }
    boards.commit()
    crowns.commit()
  }
  /** Hand every plant to the level that draws it, or to both while it crosses. */
  function fill() {
    for (const level of [distant, middle, near]) level?.clear()
    const draw = (i: number, level: number, share: number) => {
      if (level === PICTURE) distant.put(i, share)
      else (level === WHOLE && near ? near : middle).put(kinds[i], records, i * STRIDE, share)
    }
    for (let k = 0; k < order.length; k++) {
      const i = order[k]
      const share = max(levels.come[i], 1 / 64)
      draw(i, levels.now[i], share)
      if (share < 1) draw(i, levels.past[i], -share)
    }
    for (const level of [distant, middle, near]) level?.commit()
  }
  root.update = (camera) => {
    const { elements: p } = (camera as { projectionMatrix?: Matrix4 }).projectionMatrix ?? clip
    // The river's reflection borrows the levels of the picture it lies in.
    if (p[2] || p[6]) return
    eyeAt.setFromMatrixPosition(camera.matrixWorld)
    gaze.viewer.value.copy(eyeAt)
    const time = performance.now()
    const passed = min((time - last) / 1000, 0.1)
    last = time
    const limit = woodsFor(frame.row)
    // Keep the boughs if detail fails. Retry after one and four seconds, then wait
    // for a new table. Neither a pending download nor a bare rock needs another request.
    if (stock.length && !near) {
      if (kit.detail) detail(kit.detail)
      else if (limit.near && time >= retry && attempts < 3) {
        attempts++
        retry = Infinity
        more().catch(() => {
          retry = performance.now() + (attempts === 1 ? 1000 : 4000)
        })
      }
    }
    // Only a lamplit print needs to keep the alpha channel. Leave blending off by day.
    for (const m of canopy) m.blending = frame.lamplit ? CustomBlending : NormalBlending
    camera.getWorldDirection(forward)
    const due = choice.due(eyeAt, forward, p, limit, near)
    if (!due && !levels.busy && !waiting) return
    levels.step(passed)
    if (due || (waiting && !levels.busy)) {
      frustum.setFromProjectionMatrix(
        clip.multiplyMatrices(
          (camera as { projectionMatrix: Matrix4 }).projectionMatrix,
          camera.matrixWorldInverse,
        ),
      )
      const lens = p[5] / LENS
      setStones(eyeAt, frustum, limit.stone * lens)
      choose(limit, !!due?.cut, lens)
      if (shading.due(eyeAt, forward, p, limit, turned)) shadow(limit)
    }
    fill()
  }
  return () => !stock.length || !!near || woodsFor(frame.row).near === 0
}
