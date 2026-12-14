import { RailGraph } from '../rail/index.ts'
import type { Network, Point, RailNode, Structure, Track } from '../rail/types.ts'
import { elevation } from './elevation.ts'
import { PI, random } from './math.ts'
import type { Kind, Layout } from './types.ts'

const LOW = 8.51
const HIGH = 25.51

/** A continuous figure eight with independent tracks through the central pass. */
function railway(): Network {
  const nodes: RailNode[] = []
  const tracks: Track[] = []
  // Author a single horizontal bearing and grade at each joint. Both adjoining
  // control handles inherit that direction, including on the rising bends.
  const directions = new Map<RailNode, Point>()
  function joint(id: string, x: number, z: number, y: number, dx: number, dz: number, grade = 0) {
    const node = { id, x, y, z }
    nodes.push(node)
    const length = Math.hypot(dx, dz)
    directions.set(node, { x: dx / length, y: grade, z: dz / length })
    return node
  }
  function handle(node: RailNode, reach: number): Point | undefined {
    const d = directions.get(node)
    if (!reach || !d) return
    return { x: node.x + d.x * reach, y: node.y + d.y * reach, z: node.z + d.z * reach }
  }
  function span(
    id: string,
    a: RailNode,
    b: RailNode,
    start = 0,
    end = start,
    structure: Structure = 'ground',
  ) {
    const c1 = handle(a, start),
      c2 = handle(b, -end)
    tracks.push({ id, a: a.id, b: b.id, structure, ...(c1 && c2 ? { c1, c2 } : {}) })
  }

  const west = joint('market', -173, 84, LOW, 1, 0)
  const east = joint('quay', -99, 84, LOW, 1, 0)
  const sluice = joint('sluice', -81, 80, LOW, 1, -0.58)
  const under = joint('south-cut', -33, 33, LOW, 1, -1)
  const rise = joint('north-cut', 33, -33, LOW, 1, -1)
  const ice = joint('ice', 94, -95, 11.51, 1, -0.55, 0.049)
  const cove = joint('cove', 165, -108, 14.81, 1, 0.34, 0.044)
  const spruce = joint('spruce', 219, -47, 18.31, 0.11, 1, 0.042)
  const bench = joint('bench', 218, 31, 21.81, -0.12, 1, 0.052)
  const home = joint('firn-home', 169, 90, HIGH, -1, 0)
  const goods = joint('firn-goods', 154, 90, HIGH, -1, 0)
  const starter = joint('firn-starter', 83, 90, HIGH, -1, 0)
  // Five 16.5 m arches. The very centre of the middle opening sits above
  // the lower track, which crosses at right angles on the shelf below.
  const half = 41.25 * Math.SQRT1_2
  const cliff = joint('east-crag', half, half, HIGH, -1, -1)
  const ledge = joint('west-crag', -half, -half, HIGH, -1, -1)
  const chapel = joint('chapel', -95, -96, 22.51, -1, -0.54, -0.046)
  const ridge = joint('ridge', -161, -108, 19.51, -1, 0.23, -0.044)
  const entrance = joint('north-portal', -214, -58, 16.51, -0.16, 1, -0.043)
  const exit = joint('south-portal', -218, 22, 12.51, 0.12, 1, -0.055)

  span('wintertal', west, east)
  span('harbour', east, sluice, 3, 9)
  span('mill-race', sluice, under, 24, 22, 'bridge')
  span('underpass', under, rise)
  span('north-bank', rise, ice, 32, 27)
  span('ice-inlet', ice, cove, 26, 26, 'bridge')
  span('rim', cove, spruce, 32, 31)
  span('spruce-bank', spruce, bench, 27)
  span('upper-meadow', bench, home, 32, 28)
  span('firn-east', home, goods)
  span('firn-west', goods, starter)
  span('summit', starter, cliff, 37, 25)
  span('sky-arches', cliff, ledge, 0, 0, 'bridge')
  span('ridgeway', ledge, chapel, 31, 33)
  span('chapel-bank', chapel, ridge, 24)
  span('west-face', ridge, entrance, 27, 28)
  span('black-fell', entrance, exit, 27, 27, 'tunnel')
  span('station-bend', exit, west, 31, 28)

  const near = joint('firn-near', 143, 84.5, HIGH, -1, 0)
  const far = joint('firn-far', 109, 84.5, HIGH, -1, 0)
  span('loop-in', home, near, 10.5)
  span('refuge', near, far)
  span('loop-out', far, starter, 10.5)
  const yard = joint('yard', 121, 100, HIGH, -1, 0)
  const stop = joint('firn-stop', 55, 100, HIGH, -1, 0)
  const loading = joint('loading', 78, 111, HIGH, -1, 0)
  const buffer = joint('mill-stop', 53, 111, HIGH, -1, 0)
  span('yard-lead', goods, yard, 13.5)
  span('shuttle-bay', yard, stop)
  span('mill-lead', yard, loading, 17.5, 16)
  span('timber-bay', loading, buffer)
  return {
    nodes,
    tracks,
    switches: {
      'firn-home': 'firn-east',
      'firn-goods': 'firn-west',
      'firn-starter': 'firn-west',
      yard: 'shuttle-bay',
    },
  }
}

export function wintertal(): Layout {
  const layout: Layout = {
    version: 1,
    land: 'winter',
    name: 'Wintertal',
    seed: 1901,
    width: 492,
    depth: 340,
    network: railway(),
    pieces: [],
    strokes: [],
    trains: [
      {
        id: 'winter-freight',
        name: 'Wintertal Local',
        vehicles: ['diesel', 'boxcar', 'flatbed', 'coach'],
        color: '#19466a',
        cursor: { track: 'wintertal', s: 51, dir: 1 },
        speed: 5,
        throttle: 5 / 16,
        direction: 1,
        brake: false,
        lights: true,
      },
      {
        id: 'winter-shuttle',
        name: 'Firn Shuttle',
        vehicles: ['diesel', 'coach', 'coach'],
        color: '#aa3922',
        cursor: { track: 'shuttle-bay', s: 27, dir: -1 },
        speed: 0,
        throttle: 0,
        direction: 1,
        brake: true,
        lights: false,
      },
    ],
  }
  dress(layout)
  return layout
}

type Place = (kind: Kind, x: number, z: number, yaw?: number, scale?: number, lift?: number) => void

function dress(layout: Layout) {
  const rng = random(layout.seed)
  const place: Place = (kind, x, z, yaw = 0, scale = 1, lift = 0) => {
    layout.pieces.push({
      id: `winter-${layout.pieces.length}`,
      kind,
      x,
      z,
      yaw,
      scale,
      lift,
      seed: Math.floor(1e6 * rng()),
    })
  }

  // Wintertal's forecourt opens through the market to the waterside promenade.
  for (const x of [-166, -154, -142, -130, -118, -106]) place('platform', x, 79.3, 0, 1, 0.51)
  place('station', -142, 72.9, 0, 1, 0.91)
  place('shed', -164, 72.3, 0.04, 1.1)
  for (const x of [-170, -157, -131, -115, -102]) place('lamp', x, 78, 0, 1, 0.91)
  place('bench', -127, 78.3, 0, 1, 0.91)
  place('bench', -159, 78.4, 0, 1, 0.91)
  place('luggage', -155, 79, -0.27, 1, 0.91)
  place('luggage', -121, 78.6, 0.47, 0.85, 0.91)
  for (const [x, z, yaw] of [
    [-152, 80, 0.42],
    [-133, 80.3, -0.91],
    [-124, 79.9, 0.13],
    [-108, 79.4, 1.7],
  ])
    place('traveler', x, z, yaw, 1, 0.91)
  place('inn', -115, 67.3, -0.06, 1)
  place('van', -127, 62.7, 0.19)
  place('church', -158, 48, 0.17, 0.64)
  place('chalet', -176, 51, 0.32, 0.94)
  place('chalet', -178, 67, 0.98, 1.03)
  place('chalet', -137, 49, -0.13, 1.06)
  place('chalet', -117, 47, -0.3, 0.92)
  place('chalet', -100, 50, 0.23, 1.05)
  place('chalet', -94, 66, -0.41, 0.82)
  place('shed', -86, 52, -0.55, 0.91)
  place('shed', -190, 46, 0.49)
  place('bench', -143, 39, PI)
  place('bench', -109, 38.7, PI)
  place('traveler', -129, 60.1, -0.92)
  place('traveler', -125.5, 41.3, 2.6)
  for (const [x, z] of [
    [-172, 57.3],
    [-151, 61],
    [-144, 57.8],
    [-126, 57],
    [-107, 60.4],
    [-96, 58],
    [-126, 39],
    [-99, 37],
  ])
    place('lamp', x, z)
  for (let i = 0; i < 6; i++) place('fence', -173 + i * 4, 39, -0.02)
  for (let i = 0; i < 7; i++) place('fence', -157 + i * 4, 95.4)
  for (let i = 0; i < 5; i++) place('fence', -119 + i * 4, 95.4)

  // Firn: a little island platform, two storage sheds and the forestry yard.
  for (const x of [67, 79, 91, 103]) place('platform', x, 95, 0, 1, 0.51)
  for (const x of [62.5, 86.5, 106.5]) place('lamp', x, 95, 0, 1, 0.91)
  place('bench', 75, 95, 0, 1, 0.91)
  place('traveler', 82, 96.4, -1.04, 1, 0.91)
  place('luggage', 90, 95.4, -0.3, 1, 0.91)
  place('shed', 46, 96, PI / 2, 1.08)
  place('shed', 62, 120, PI, 1.17)
  place('shed', 74, 120, PI, 1.03)
  place('van', 87, 119, 0.04)
  place('chalet', 107, 121, -0.14, 0.92)
  place('chalet', 132, 117, 0.1)
  place('shed', 146, 117, -0.01)
  place('chalet', 156, 70, 0.22, 0.94)
  place('chalet', 173, 63, -0.13, 1.08)
  place('lamp', 82, 122.5)
  place('lamp', 108, 110)
  for (let i = 0; i < 7; i++) place('fence', 53 + i * 4, 127)
  for (let i = 0; i < 5; i++) place('fence', 126 + i * 4, 109.5)

  // Scattered outposts make the far shore legible from the station.
  place('chalet', -145, -71, 0.1, 0.97)
  place('shed', -128, -68, -0.16, 0.86)
  place('chalet', -98, -61, -0.46, 0.79)
  place('chalet', 86, -58, 0.71, 0.83)
  place('shed', 158, -80, -0.36, 0.9)
  layout.lanes = [
    {
      width: 4.2,
      points: [
        [-189, 59],
        [-177, 59],
        [-161, 61],
        [-147, 60],
        [-129, 59],
        [-113, 58],
        [-100, 61],
        [-88, 59],
        [-84, 52],
      ],
    },
    {
      width: 2.9,
      points: [
        [-170, 59],
        [-169, 47],
        [-168, 41],
        [-157, 37],
        [-141, 37],
        [-122, 38],
        [-102, 35],
        [-93, 39],
        [-94, 57],
        [-100, 61],
      ],
    },
    {
      width: 2.5,
      points: [
        [-144, 37],
        [-146, 45],
        [-146, 55],
        [-144, 60],
        [-142, 68],
      ],
    },
    {
      width: 2.4,
      points: [
        [-127, 38],
        [-128, 46],
        [-126, 56],
        [-128, 68],
        [-129, 77],
      ],
    },
    {
      width: 2.7,
      points: [
        [-163, 60],
        [-158, 70],
        [-158, 76],
      ],
    },
    {
      width: 2.1,
      points: [
        [-105, 61],
        [-104, 68],
        [-109, 75],
        [-117, 77],
      ],
    },
    {
      width: 3.6,
      points: [
        [46, 102],
        [42, 112],
        [44, 120],
        [52, 124],
        [77, 124],
        [91, 122],
        [95, 116],
        [110, 113],
        [128, 109],
        [149, 110],
        [162, 114],
      ],
    },
    {
      width: 2.7,
      points: [
        [148, 73],
        [161, 76],
        [177, 73],
        [180, 64],
      ],
    },
    {
      width: 2.4,
      points: [
        [-151, -65],
        [-137, -63],
        [-125, -61],
        [-112, -64],
        [-97, -56],
      ],
    },
  ]
  for (const [x, z, scale] of [
    [-182, 73, 0.97],
    [-172, 70, 0.71],
    [-155.6, 68, 0.93],
    [-153, 64, 0.52],
    [-130, 70, 0.89],
    [-104, 72, 0.71],
    [-101, 71, 0.89],
    [-96, 74, 0.53],
    [-185, 54, 0.85],
    [-165, 52, 0.72],
    [-149, 43, 0.92],
    [-132, 42, 0.72],
    [-109, 44, 0.97],
    [-107, 53, 0.57],
    [-90, 44, 0.83],
    [-165, 97, 1.12],
    [-126, 106, 0.61],
    [-129, 104, 0.37],
    [-100, 102, 0.57],
    [-170, 95, 0.74],
    [-84, 98, 0.64],
    [-82, 104, 0.97],
    [39, 94, 0.87],
    [42, 91, 1.03],
    [99, 119, 0.8],
    [120, 118, 0.9],
    [141, 70, 0.75],
  ])
    place('pine', x, z, rng() * PI, scale)
  woods(layout, place)
}

function woods(layout: Layout, place: Place) {
  // Plan stands on the same one-metre grid as the field. Keep roads, buildings
  // and the approach to each bridge free of branches, even on steep banks.
  const { width, depth } = layout
  const mask = new Uint8Array(width * depth)
  const cell = (x: number, z: number) => Math.round(x + width / 2) + Math.round(z + depth / 2) * width
  function reserve(x: number, z: number, r: number) {
    for (let i = Math.floor(x - r); i <= x + r; i++) {
      for (let j = Math.floor(z - r); j <= z + r; j++) {
        if (
          (i - x) ** 2 + (j - z) ** 2 <= r * r &&
          Math.abs(i) < width / 2 &&
          Math.abs(j) < depth / 2
        )
          mask[cell(i, j)] = 1
      }
    }
  }
  const graph = new RailGraph(layout.network)
  for (const { id } of layout.network.tracks) {
    const n = Math.ceil(graph.length(id) / 1.8)
    for (let i = 0; i <= n; i++) {
      const p = graph.sample({ track: id, s: (graph.length(id) * i) / n, dir: 1 }).position
      reserve(p.x, p.z, 6)
    }
  }
  for (const { kind, x, z, scale } of layout.pieces) {
    const radius =
      kind === 'church' || kind === 'station'
        ? 14
        : kind === 'inn'
          ? 11
          : kind === 'chalet'
            ? 9
            : kind === 'shed'
              ? 7
              : 4
    reserve(x, z, radius * scale)
  }
  for (const { points, width } of layout.lanes ?? []) {
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        [dx, dz] = [points[i][0] - x, points[i][1] - z]
      const n = Math.ceil(Math.hypot(dx, dz))
      for (let j = 0; j < n; j++) reserve(x + (dx * j) / n, z + (dz * j) / n, width / 2 + 2.5)
    }
  }
  const rng = random(605)
  // The northern moraine has a dense windbreak. Below it, small stands trace
  // the contour of each lake and stop short of the first lens and sky arches.
  for (const [x, z, w, d, angle, count] of [
    [-141, -129, 114, 37, -0.03, 500],
    [-59, -81, 55, 21, 0.99, 221],
    [-205, -14, 28, 100, -0.04, 405],
    [-220, 94, 30, 62, 0.44, 220],
    [-145, -65, 67, 14, -0.02, 130],
    [-190, 24, 20, 19, 0.48, 65],
    [-67, -7, 19, 36, 0.26, 82],
    [-85, 29, 19, 11, -0.06, 54],
    [-159, 136, 77, 19, 0.25, 150],
    [-50, 120, 16, 49, 0.27, 98],
    [31, -95, 98, 37, -0.93, 470],
    [110, -142, 26, 24, 0.17, 83],
    [187, -116, 50, 66, -0.94, 381],
    [213, -25, 24, 88, -0.07, 351],
    [186, 87, 46, 75, 0.08, 457],
    [100, 63, 62, 17, 0.03, 160],
    [58, -7, 19, 43, 0.2, 110],
    [23, 101, 26, 63, 0.42, 187],
    [113, 145, 88, 18, -0.04, 141],
  ]) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    for (let j = 0; j < count; j++) {
      const r = Math.sqrt(rng()),
        a = rng() * PI * 2
      const u = Math.cos(a) * w * r,
        v = Math.sin(a) * d * r
      const px = x + u * cos - v * sin,
        pz = z + u * sin + v * cos
      if (Math.abs(px) > width / 2 - 4 || Math.abs(pz) > depth / 2 - 4 || mask[cell(px, pz)]) continue
      if (px > -168 && px < -60 && pz > 86 && pz < 132) continue
      if (px > 49 && px < 162 && pz > 79 && pz < 135) continue
      if (Math.abs(px + pz) < 62 && Math.abs(px - pz) < 50) continue
      const y = elevation(px, pz, 'winter')
      if (y < 0.4 || y > 74) continue
      const slope = Math.hypot(
        elevation(px + 1, pz, 'winter') - y,
        elevation(px, pz + 1, 'winter') - y,
      )
      if (slope > 2.15) continue
      const kind =
        y < 2.5 || slope > 1.22 ? 'boulder' : rng() < 0.11 ? 'larch' : rng() < 0.1 ? 'shrub' : 'pine'
      const scale = (0.55 + rng() * 0.7) * (y > 45 ? 0.72 : 1)
      place(kind, px, pz, rng() * 2 * PI, scale)
      reserve(px, pz, (kind === 'boulder' ? 2.1 : 3.7) * scale)
    }
  }
}
