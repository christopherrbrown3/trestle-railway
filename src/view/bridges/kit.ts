import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Int8BufferAttribute,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  type Vector3,
} from 'three'
import type { Maps } from '../materials.ts'
import { material, release, v } from '../parts.ts'
import { type Kit, loadKit, Scatter } from '../scatter.ts'
import { SHADOWS } from '../silhouettes.ts'

// The parts of bridges that are objects in their own right come from Blender: the timbers of a
// trestle (tools/scenery/trestle.py) and the sandstone under a bridge's ends (abutment.py). The
// code that lays out a span fits them to the track and the ground and leaves a list, and they are
// set in place here once their files arrive.

/** One modelled part: where it stands, and how it is turned and stretched. */
export type Piece = {
  model: string
  at: Vector3
  turn: Quaternion
  scale: Vector3
  /** Metres from which it shows. Timber and stone always do. Bolts go long before what they hold. */
  reach: number
}
/** The parts one table's bridges ask for. */
export class Parts {
  readonly trestle: Piece[] = []
  readonly abutment: Piece[] = []
  /** Coded concrete that stands in for sandstone abutments until they come. */
  concrete?: Object3D
  put(
    kit: 'trestle' | 'abutment',
    model: string,
    at: Vector3,
    turn: Quaternion,
    scale = v(1, 1, 1),
    reach = Infinity,
  ) {
    this[kit].push({ model, at, turn, scale, reach })
  }
  /** Draw a timber out from `a` to `b`. Its height lies along `up`, or as near as it can. */
  stick(model: keyof typeof TIMBER, a: Vector3, b: Vector3, up: Vector3, tall = 1) {
    const x = b.clone().sub(a)
    const long = x.length()
    x.divideScalar(long)
    const z = v().crossVectors(x, up).normalize()
    const y = v().crossVectors(z, x)
    this.put(
      'trestle',
      model,
      a.clone().lerp(b, 0.5),
      basis(x, y, z),
      v(long / TIMBER[model], tall, 1),
    )
  }
}
/** How long each timber is as modelled. */
export const TIMBER = { Post: 4.4, Cap: 6.4, Brace: 5.2, Girt: 5 } as const
export const basis = (x: Vector3, y: Vector3, z: Vector3) =>
  new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))

/** Shared by both finishes: where each part lies on the board, and how it is turned there. */
const placed = `
  mat3 lie = mat3(1.);
  vec3 drawn = vec3(1.);
  #ifdef USE_INSTANCING
    lie = mat3(instanceMatrix);
    drawn = vec3(length(lie[0]), length(lie[1]), length(lie[2]));
  #endif`

/**
 * Creosoted timber that has gone brown in the weather and grey where the sky reaches it, the iron
 * that holds it and old whitewash. The vertex colours say which, as trestle.py explains.
 */
export function timberFinish(maps: Maps) {
  const m = material({ roughness: 0.93 })
  m.customProgramCacheKey = () => 'trestle'
  m.onBeforeCompile = (s) => {
    s.uniforms.oak = { value: maps.oak }
    s.uniforms.rock = { value: maps.rock }
    s.vertexShader = `attribute vec4 color; varying vec4 stuff; varying vec3 inside, facing, grainward; varying float dice, sky, high;\n${s.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        ${placed}
        stuff = color; facing = normal;
        // The parts carry no coordinates. Grain runs in metres along each timber, however it is
        // drawn out.
        inside = position * drawn; high = position.x;
        sky = normalize(lie * (normal / (drawn * drawn))).y;
        dice = 0.;
        #ifdef USE_INSTANCING
          dice = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 37.719, 78.233))) * 43758.5453);
        #endif
        vec3 run = color.a > .75 ? vec3(0., 0., 1.) : color.a > .25 ? vec3(0., 1., 0.) : vec3(1., 0., 0.);
        grainward = mat3(modelViewMatrix) * (lie * run);`,
    )}`
    s.fragmentShader = `uniform sampler2D oak, rock; varying vec4 stuff; varying vec3 inside, facing, grainward; varying float dice, sky, high;\n${s.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
        vec3 n = abs(normalize(facing));
        // Turn the timber so its grain runs along x.
        vec3 p = inside, q = n;
        if (stuff.a > .75) { p = inside.zxy; q = n.zxy; } else if (stuff.a > .25) { p = inside.yzx; q = n.yzx; }
        float over = q.y > q.z ? p.z : p.y + .4;
        vec2 at = vec2(p.x / 3.7 + dice, over / .92 + dice * 7.3);
        float grain = texture2D(oak, at).r;
        float beside = texture2D(oak, at + vec2(0., .008)).r;
        float broad = texture2D(oak, at * vec2(.23, .31) + .37).r;
        float pit = texture2D(rock, vec2(p.x + p.z, p.y + p.z * .6) * .8 + dice).g;
        float blotch = texture2D(rock, vec2(p.x * .13 + dice, p.y * .4 + p.z * .4)).g;
        float wooden = step(stuff.b, .4), sawn = step(.75, q.x) * wooden;
        if (wooden < .5) {
          vec3 rust = mix(vec3(.050, .036, .030), vec3(.21, .083, .033), smoothstep(.05, .26, pit + blotch * .5));
          diffuseColor.rgb = mix(rust, vec3(.20, .165, .14), stuff.g * .55) * (.7 + pit * 2.);
        } else {
          float value = clamp(5.4 * grain + 2.4 * broad, .42, 1.7);
          // Creosote bleeds away from the weather side, and worn arrises are the first to go grey.
          float open = smoothstep(.3, .95, sky);
          float grey = clamp((stuff.g - .42) * 1.5 + open * .7 + (blotch - .07) * 3.4 + (dice - .5) * .5, 0., 1.);
          vec3 fresh = mix(vec3(.128, .078, .046), vec3(.2, .116, .062), fract(dice * 5.7));
          vec3 wood = mix(fresh, vec3(.42, .36, .29), grey);
          // The creosote has run and dried in long black tongues, and the sun has silvered the
          // strips between them.
          float tongue = texture2D(oak, vec2(p.x * .06 + dice * 3.1, over / 1.7 + dice)).r;
          wood *= mix(1.25, .42, smoothstep(.118, .162, tongue + blotch * .35) * (1. - open * .7));
          if (sawn > .5) {
            // Sawn ends: rings round the heart, and splits running out from it.
            vec2 d = p.yz + vec2(.03, -.02) * dice;
            float r = length(d) + grain * .07;
            float rings = sin(330. * r) * (1. - smoothstep(.004, .014, fwidth(r)));
            float split = abs(d.x * cos(dice * 6.) + d.y * sin(dice * 6.) + grain * .03);
            wood = mix(wood, vec3(.25, .19, .13), .6) * (1. + .2 * rings) * (.5 + .5 * smoothstep(.001, .007, split));
          }
          if (stuff.b > .1) {
            float flake = smoothstep(.30, .52, grain * 1.7 + pit * .9 + blotch * .6);
            wood = mix(vec3(.60, .57, .50), wood, flake);
          }
          diffuseColor.rgb = wood * value;
        }
        diffuseColor.rgb *= stuff.r;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // The soft wood between the rings has worn away, which the low sun picks out.
        float raised = clamp((beside - grain) * 9., -.8, .8) * wooden * (1. - sawn);
        raised *= 1. - smoothstep(14., 46., length(vViewPosition));
        normal = normalize(normal - normalize(cross(normal, grainward)) * raised);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nif (stuff.b > .75) { metalnessFactor = .3; roughnessFactor = .62; }',
      )}`
  }
  return m
}

/**
 * Rock-faced sandstone from one good bed of the quarry, as the tunnel portals wear it. They take it
 * from the ground's own material, which costs several times as much a pixel, since it also has to
 * know turf, litter and strata. Vertex colours: light, how flat it lies, a half, a tone of its own.
 */
export function sandstone(maps: Maps) {
  const m = material({ roughness: 0.97 })
  m.customProgramCacheKey = () => 'sandstone'
  m.onBeforeCompile = (s) => {
    s.uniforms.rock = { value: maps.rock }
    s.uniforms.rockN = { value: maps['rock-n'] }
    s.vertexShader = `attribute vec4 color; varying vec4 stuff; varying vec3 inside, facing;\n${s.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        ${placed}
        stuff = color;
        facing = normalize(lie * (normal / (drawn * drawn)));
        inside = position;
        #ifdef USE_INSTANCING
          inside = (instanceMatrix * vec4(position, 1.)).xyz;
        #endif`,
    )}`
    s.fragmentShader = `uniform sampler2D rock, rockN; varying vec4 stuff; varying vec3 inside, facing;\n${s.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
        vec3 g = normalize(facing), n = abs(g);
        // One side of the map for each face. Its slopes are taken before the choice, so no seam
        // shows where a stone turns.
        vec3 px = dFdx(inside), py = dFdy(inside);
        vec2 st, sx, sy;
        float lies = step(max(n.x, n.z), n.y), along = step(n.z, n.x);
        if (lies > .5) { st = inside.xz; sx = px.xz; sy = py.xz; }
        else if (along > .5) { st = inside.zy; sx = px.zy; sy = py.zy; }
        else { st = inside.xy; sx = px.xy; sy = py.xy; }
        const vec3 luma = vec3(.2126, .7152, .0722);
        float broad = dot(textureGrad(rock, st * .07, sx * .07, sy * .07).rgb, luma) / .073;
        float grit = dot(textureGrad(rock, st * .37, sx * .37, sy * .37).rgb, luma) / .073;
        float own = stuff.a;
        vec3 stone = mix(vec3(.479, .323, .162), vec3(.275, .195, .107), fract(own * 5.3));
        stone *= mix(1., broad * mix(1., grit, .6), .6) * .98;
        // No two blocks have weathered alike: some have bleached, some rusted, some gone grey.
        stone *= .8 + .42 * fract(own * 7.3);
        stone = mix(stone, vec3(dot(stone, luma)) * vec3(1.02, 1., .95), .55 * smoothstep(.55, .95, fract(own * 3.7)));
        stone = mix(stone, stone * vec3(1.12, .86, .62), .6 * smoothstep(.7, 1., fract(own * 11.9)));
        // Lichen and soot blacken the brows, and dust and moss settle where it lies flat.
        stone *= 1. - .38 * smoothstep(1.1, 1.7, broad + (grit - 1.) * .3) * (1. - .5 * own);
        stone = mix(stone, vec3(.185, .142, .085) * (.5 + .5 * grit), smoothstep(.45, .85, stuff.g + (grit - 1.) * .3) * .6);
        // A dark band where it stands in water.
        stone *= 1. - .48 * (1. - smoothstep(.06, .5, inside.y));
        diffuseColor.rgb = stone * mix(stuff.r, stuff.r * stuff.r, .5);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 rough = textureGrad(rockN, st * .16, sx * .16, sy * .16).xy * 2. - 1.;
        vec3 bent = lies > .5 ? vec3(rough.x, 0., rough.y) : along > .5 ? vec3(0., rough.y, rough.x) : vec3(rough, 0.);
        normal = normalize(normal + mat3(viewMatrix) * bent * .9);`,
      )}`
  }
  return m
}

const CELL = 128
/** Everything one kit shows on this table, in one group that picks its own levels. */
export function set(name: string, kit: Kit, pieces: Piece[], finish: Material, near: number[]) {
  const cells = new Map<string, Piece[]>()
  const counts = new Map<string, number>()
  for (const piece of pieces) {
    const key = `${Math.floor(piece.at.x / CELL)},${Math.floor(piece.at.z / CELL)}`
    const cell = cells.get(key)
    if (cell) cell.push(piece)
    else cells.set(key, [piece])
    counts.set(piece.model, (counts.get(piece.model) ?? 0) + 1)
  }
  const index = new Map(kit.models.map((m, i) => [m.name, i]))
  const spans = kit.models.map(({ levels: [{ start, count }] }) => {
    let r = 0
    for (let i = start; i < start + count; i++)
      r = Math.max(
        r,
        v()
          .fromArray(kit.position, kit.index[i] * 3)
          .length(),
      )
    return r
  })
  const still = v()
  return new Scatter(name, {
    kit,
    material: finish,
    cell: CELL,
    reach: Infinity,
    // They stand in a few places and show from anywhere, however far a tall picture stands back.
    cells: [...cells.keys()].map((key) => key.split(',').map(Number) as [number, number]),
    near,
    room: [0],
    // Room for all of them far off, and for as many close by as a camera can come near to.
    rooms: Object.fromEntries(
      [...counts].map(([model, n]) => [model, [Math.min(n, 120), Math.min(n, 600), n]]),
    ),
    // `shades` casts for all of them.
    shadows: 0,
    compact: true,
    lay(x, z, size, heap) {
      for (const { model, at, turn, scale, reach } of cells.get(
        `${Math.floor(x / size)},${Math.floor(z / size)}`,
      ) ?? []) {
        const i = index.get(model)
        if (i === undefined) throw new Error(`The kit has no ${model}`)
        const long = spans[i] * Math.max(scale.x, scale.y, scale.z)
        heap.put(i, at, turn, scale, reach, still, long)
      }
    },
  })
}

/**
 * Let a model of open sheets cast from both faces while its material stays out of the shadow map.
 * three.js would compile the shadow's program again for a material with two sides, although it is
 * the same program, and a layout may hold few of them (plan 5.2). So a mesh that only the shadow map
 * draws has each face wound both ways.
 */
export function sheets(model: Mesh) {
  const { index, attributes } = model.geometry
  const { position, normal } = attributes
  const faces: number[] = []
  const corner = (i: number) => (index ? index.getX(i) : i)
  for (let i = 0; i < (index ?? position).count; i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
    faces.push(a, b, c, a, c, b)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', position)
  // No shadow reads this, but a mesh without it would need a program to itself.
  geometry.setAttribute('normal', normal)
  geometry.setIndex(faces)
  const shade = new Mesh(geometry, new MeshBasicMaterial())
  shade.name = `${model.name} in shadow`
  shade.castShadow = true
  shade.layers.set(SHADOWS)
  model.castShadow = false
  model.add(shade)
}

/**
 * The shadow of a set. A sun a whole valley away cannot tell a chamfer from a corner, so every part
 * casts its farthest level, in one mesh for each cell that only the shadow map draws. It stays put
 * when the camera turns away, so the shadow of a bridge behind you still lies on the bank ahead.
 */
export function shades(name: string, kit: Kit, pieces: Piece[]) {
  const group = new Group()
  group.name = name
  const cells = new Map<string, Piece[]>()
  for (const piece of pieces) {
    // Bolts are too small to cast one.
    if (piece.reach < Infinity) continue
    const key = `${Math.floor(piece.at.x / CELL)},${Math.floor(piece.at.z / CELL)}`
    const cell = cells.get(key)
    if (cell) cell.push(piece)
    else cells.set(key, [piece])
  }
  const models = new Map(kit.models.map((m) => [m.name, m.levels[m.levels.length - 1]]))
  const place = new Matrix4(),
    p = v()
  for (const cell of cells.values()) {
    const points: number[] = [],
      index: number[] = []
    for (const { model, at, turn, scale } of cell) {
      const level = models.get(model)
      if (!level) throw new Error(`The kit has no ${model}`)
      place.compose(at, turn, scale)
      // A corner that faces three ways is one corner here.
      const known = new Map<string, number>()
      for (let i = level.start; i < level.start + level.count; i++) {
        p.fromArray(kit.position, kit.index[i] * 3)
        const key = `${p.x},${p.y},${p.z}`
        let k = known.get(key)
        if (k === undefined) {
          k = points.length / 3
          known.set(key, k)
          points.push(...p.applyMatrix4(place).toArray())
        }
        index.push(k)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
    // No shadow reads this, but a mesh without it would need a program to itself.
    geometry.setAttribute('normal', new Int8BufferAttribute(new Int8Array(points.length), 3))
    geometry.setIndex(index)
    const mesh = new Mesh(geometry, new MeshBasicMaterial())
    mesh.castShadow = true
    mesh.layers.set(SHADOWS)
    group.add(mesh)
  }
  return group
}

/**
 * Set the modelled parts in the bridges that `structures` laid out. A trestle cannot stand without
 * its timbers, so `ready` rejects if they do not come. Without the sandstone, the ends of steel
 * bridges keep their concrete.
 */
export function fitParts(root: Group, maps: Maps) {
  const parts = root.userData.parts as Parts | undefined
  const sets: Scatter[] = []
  if (!parts) return { ready: Promise.resolve(), sets }
  const { trestle, abutment, concrete } = parts
  const add = (name: string, kit: Kit, pieces: Piece[], finish: Material, near: number[]) => {
    const scatter = set(name, kit, pieces, finish, near)
    sets.push(scatter)
    root.add(scatter, shades(`${name} in shadow`, kit, pieces))
  }
  const jobs: Promise<void>[] = []
  if (trestle.length)
    jobs.push(
      loadKit('trestle').then((kit) =>
        add('Trestle timbers', kit, trestle, timberFinish(maps), [15, 65]),
      ),
    )
  if (abutment.length)
    jobs.push(
      loadKit('abutment').then(
        (kit) => {
          add('Bridge masonry', kit, abutment, sandstone(maps), [18, 70])
          if (concrete) release(concrete)
        },
        (error) => {
          // Footings are part of a trestle. Abutments have their concrete.
          if (trestle.length) throw error
          console.warn('Bridge masonry missing:', error)
        },
      ),
    )
  return { ready: Promise.all(jobs).then(() => {}), sets }
}
