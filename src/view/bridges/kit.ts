import { type Group, type Material, Matrix4, type Object3D, Quaternion, type Vector3 } from 'three'
import type { Maps } from '../materials.ts'
import { material, release, v } from '../parts.ts'
import { type Kit, loadKit, Scatter } from '../scatter.ts'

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
  /** Metres from which it shows. Bolts go long before the timber they hold. */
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
    reach = 900,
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

/**
 * Creosoted timber gone grey where the sky reaches it, the iron that holds it and old whitewash.
 * The vertex colours say which, as trestle.py explains. Stone reads the board's own rock.
 */
export function timberFinish(maps: Maps) {
  const m = material({ map: maps.oak, roughness: 0.93 })
  // The parts carry no coordinates. Grain runs in metres along each timber, however it is drawn out.
  m.defines = { ...m.defines, USE_UV: '' }
  m.map = null
  m.customProgramCacheKey = () => 'trestle'
  m.onBeforeCompile = (s) => {
    s.uniforms.oak = { value: maps.oak }
    s.uniforms.rock = { value: maps.rock }
    s.vertexShader = `attribute vec4 color; varying vec4 stuff; varying vec3 inside, facing; varying float dice, sky;\n${s.vertexShader
      .replace('#include <uv_vertex>', '')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        stuff = color; facing = normal;
        inside = position; dice = 0.; sky = normal.y;
        #ifdef USE_INSTANCING
          mat3 lie = mat3(instanceMatrix);
          vec3 drawn = vec3(length(lie[0]), length(lie[1]), length(lie[2]));
          inside *= drawn;
          sky = normalize(lie * (normal / (drawn * drawn))).y;
          dice = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 37.719, 78.233))) * 43758.5453);
        #endif`,
      )}`
    s.fragmentShader = `uniform sampler2D oak, rock; varying vec4 stuff; varying vec3 inside, facing; varying float dice, sky;\n${s.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
        vec3 n = abs(normalize(facing));
        // Turn the timber so its grain runs along x.
        vec3 p = inside, q = n;
        if (stuff.a > .75) { p = inside.zxy; q = n.zxy; } else if (stuff.a > .25) { p = inside.yzx; q = n.yzx; }
        vec2 at = vec2(p.x / 3.7 + dice, (q.y > q.z ? p.z : p.y + .4) / 1.26 + dice * 7.3);
        float grain = texture2D(oak, at).r;
        float broad = texture2D(oak, at * vec2(.23, .31) + .37).r;
        float pit = texture2D(rock, vec2(p.x + p.z, p.y + p.z * .6) * .8 + dice).g;
        float blotch = texture2D(rock, vec2(p.x * .13 + dice, p.y * .4 + p.z * .4)).g;
        float open = smoothstep(.35, .95, sky);
        if (stuff.b > .75) {
          vec3 rust = mix(vec3(.050, .036, .030), vec3(.21, .083, .033), smoothstep(.05, .26, pit + blotch * .5));
          diffuseColor.rgb = mix(rust, vec3(.20, .165, .14), stuff.g * .55) * (.7 + pit * 2.);
        } else if (stuff.b > .4) {
          diffuseColor.rgb = mix(vec3(.30, .235, .16), vec3(.44, .37, .28), stuff.a) * (.5 + pit * 3.2);
        } else {
          float value = clamp(5.2 * grain + 1.9 * broad, .42, 1.6);
          float grey = clamp((stuff.g - .5) * .8 + open * .8 + blotch * 1.1 - .12, 0., 1.);
          vec3 wood = mix(vec3(.082, .054, .035), vec3(.27, .235, .195), grey);
          if (q.x > .75) {
            // Sawn ends: rings round the heart, and splits running out from it.
            vec2 d = p.yz + vec2(.03, -.02) * dice;
            float r = length(d) + grain * .07;
            float rings = sin(330. * r) * (1. - smoothstep(.004, .014, fwidth(r)));
            float split = abs(d.x * cos(dice * 6.) + d.y * sin(dice * 6.) + grain * .03);
            wood = mix(wood, vec3(.20, .155, .11), .5) * (1. + .2 * rings) * (.5 + .5 * smoothstep(.001, .007, split));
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
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nif (stuff.b > .75) { metalnessFactor = .3; roughnessFactor = .62; }',
      )}`
  }
  return m
}

const CELL = 128
/** Everything one kit shows on this table, in one group that picks its own levels. */
function set(name: string, kit: Kit, pieces: Piece[], finish: Material, near: number[]) {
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
    reach: 900,
    near,
    room: [0],
    // Room for all of them far off, and for as many close by as a camera can come near to.
    rooms: Object.fromEntries(
      [...counts].map(([model, n]) => [model, [Math.min(n, 120), Math.min(n, 600), n]]),
    ),
    shadows: 2,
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
 * Set the modelled parts in the bridges that `structures` laid out. `laid` is the ground's own
 * stone on Appalachian land. A trestle cannot stand without its timbers, so `ready` rejects if they
 * do not come. Without the sandstone, the ends of steel bridges keep their concrete.
 */
export function fitParts(root: Group, maps: Maps, laid?: Material) {
  const parts = root.userData.parts as Parts | undefined
  const sets: Scatter[] = []
  if (!parts) return { ready: Promise.resolve(), sets }
  const { trestle, abutment, concrete } = parts
  const finish = trestle.length || (abutment.length && !laid) ? timberFinish(maps) : undefined
  const add = (scatter: Scatter) => {
    sets.push(scatter)
    root.add(scatter)
  }
  const jobs: Promise<void>[] = []
  if (trestle.length && finish)
    jobs.push(
      loadKit('trestle').then((kit) => add(set('Trestle timbers', kit, trestle, finish, [22, 75]))),
    )
  if (abutment.length)
    jobs.push(
      loadKit('abutment').then(
        (kit) => {
          add(set('Bridge masonry', kit, abutment, (laid ?? finish) as Material, [38, 130]))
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
