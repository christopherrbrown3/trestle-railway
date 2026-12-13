import type { Network, Point, RailNode, Structure, Track } from '../rail/types.ts'
import { PI, random } from './math.ts'
import type { Kind, Layout, Placement } from './types.ts'

function point(x: number, y: number, z: number): Point {
  return { x, y, z }
}
export function alpineNetwork(): Network {
  const nodes: RailNode[] = []
  const tracks: Track[] = []
  function node(id: string, x: number, y: number, z: number) {
    nodes.push({ id, x, y, z })
  }
  function span(
    id: string,
    a: string,
    b: string,
    c1?: Point,
    c2?: Point,
    structure: Structure = 'ground',
  ) {
    tracks.push({ id, a, b, c1, c2, structure })
  }

  // Running clockwise on screen with the nose facing east on the viaduct.
  node('west', -76, 26, 51)
  node('bluff', -49, 26, 63)
  node('meadow', 51, 26, 70)
  node('home', 84, 26, 64)
  node('starter', 160, 26, 64)
  node('east', 215, 25, 9)
  node('mill', 185, 22, -63)
  node('orchard', 122, 19, -95)
  node('falls', 54, 16, -85)
  node('shore', -29, 16, -77)
  node('bend', -108, 18, -87)
  node('summit', -188, 21, -56)
  node('quarry', -205, 23, 5)
  node('pines', -150, 25, 43)
  const p = point
  span('approach', 'west', 'bluff', p(-67, 26, 54), p(-58, 26, 58.8))
  span('viaduct', 'bluff', 'meadow', p(-18, 26, 77.5), p(17, 26, 80), 'bridge')
  span('embankment', 'meadow', 'home', p(62, 26, 66.76), p(72, 26, 64))
  span('platform-road', 'home', 'starter')
  span('orchard-bend', 'starter', 'east', p(190, 26, 64), p(215, 25.6, 39))
  span('mill-road', 'east', 'mill', p(215, 24.4, -20), p(205, 23, -42))
  span('pasture', 'mill', 'orchard', p(165, 21, -84), p(144, 20, -95))
  span('cataract', 'orchard', 'falls', p(96, 17.8, -95), p(74, 16, -88))
  span('lake', 'falls', 'shore', p(27, 16, -80.95), p(-1, 16, -76), 'bridge')
  span('shoreline', 'shore', 'bend', p(-57, 16, -78), p(-82, 17, -87))
  span('ridge', 'bend', 'summit', p(-142, 19.3, -87), p(-171, 20, -77))
  span('quarry-road', 'summit', 'quarry', p(-203, 21.9, -37.5), p(-212, 22, -17))
  span('woodland', 'quarry', 'pines', p(-198, 24, 27), p(-177, 24.8, 43))
  span('bore', 'pines', 'west', p(-121, 25.2, 43), p(-98, 26, 43.67), 'tunnel')

  // The outer passing road leaves the straight deck clear for a station platform.
  node('loop-west', 106, 26, 69)
  node('loop-east', 138, 26, 69)
  span('entry', 'home', 'loop-west', p(93, 26, 64), p(97, 26, 69))
  span('refuge', 'loop-west', 'loop-east')
  span('exit', 'loop-east', 'starter', p(147, 26, 69), p(151, 26, 64))
  return { nodes, tracks, switches: { home: 'platform-road', starter: 'platform-road' } }
}
export function lichtensee(): Layout {
  const pieces: Placement[] = []
  const rng = random(870)
  function place(kind: Kind, x: number, z: number, yaw = 0, scale = 1, lift = 0) {
    pieces.push({
      id: `scene-${pieces.length}`,
      kind,
      x,
      z,
      yaw,
      scale,
      lift,
      seed: Math.floor(rng() * 1e6),
    })
  }
  // The south-facing station and goods shed back onto a gently rising village.
  for (let x = 92; x <= 152; x += 12) place('platform', x, 59.3)
  place('station', 120, 52.9, 0, 1, 0.4)
  place('shed', 95, 53, 0.04)
  place('bench', 136, 59.3, 0, 1, 0.4)
  place('luggage', 104, 59, 0, 1, 0.4)
  place('traveler', 106, 60, 0.85, 1, 0.4)
  place('traveler', 133, 60, -0.55, 1, 0.4)
  for (const x of [89, 104, 136, 153]) place('lamp', x, 57.6, 0, 1, 0.4)
  place('van', 103, 46, -0.24)
  place('inn', 125, 32, 0.04)
  place('chalet', 102, 33, 0.16)
  place('church', 88, 6, 0.46)
  place('chalet', 73, 24, 0.41, 0.98)
  place('chalet', 148, 31, -0.25)
  place('chalet', 136, 12, 0.13, 0.88)
  place('chalet', 166, 10, -0.1)
  place('chalet', 106, 4, -0.65, 0.91)
  place('chalet', 153, -14, 0.48, 1.06)
  place('chalet', 78, 98, PI - 0.5)
  place('shed', 97, 104, -2.8, 1.2)
  place('chalet', 157, 103, PI + 0.23)
  place('shed', -170, 65, PI + 0.42)
  place('chalet', -147, 81, PI + 0.15, 0.84)
  place('chalet', -74, -41, 2.48, 0.93)
  place('shed', -51, -36, 2.66)
  place('chalet', -119, -66, 2.8, 0.84)
  place('shed', 67, -57, 1.1)
  for (let i = 0; i < 5; i++) place('fence', 96 + 4 * i, 87, 0.025)
  return {
    version: 1,
    land: 'alpine',
    seed: 319,
    width: 480,
    depth: 320,
    name: 'Lichtensee',
    network: alpineNetwork(),
    pieces,
    strokes: [],
    trains: [
      {
        id: 'r1',
        name: 'Alpen Express',
        vehicles: ['electric', 'coach', 'coach', 'coach'],
        color: '#b72724',
        cursor: { track: 'viaduct', s: 60, dir: 1 },
        speed: 5.2,
        throttle: 0.26,
        direction: 1,
        brake: false,
        lights: true,
      },
    ],
  }
}
export function emptyLayout(name = 'My railway'): Layout {
  return {
    version: 1,
    land: 'plain',
    seed: 73,
    width: 320,
    depth: 224,
    name,
    network: { nodes: [], tracks: [], switches: {} },
    pieces: [],
    strokes: [],
    trains: [],
  }
}
