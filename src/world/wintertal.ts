import type { Network, Point, RailNode, Structure, Track } from '../rail/types.ts'
import type { Layout } from './types.ts'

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
    tracks.push({ id, a: a.id, b: b.id, structure, c1: handle(a, start), c2: handle(b, -end) })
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
  return {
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
}
