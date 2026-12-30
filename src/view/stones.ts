import {
  BufferGeometry,
  DynamicDrawUsage,
  type Frustum,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  type MeshDepthMaterial,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  Sphere,
  type Texture,
  Vector3,
} from 'three'
import { RailGraph } from '../rail/graph.ts'
import { type Field, surfaceY } from '../world/field.ts'
import { hypot, max, min, mix, random, smooth } from '../world/math.ts'
import type { Placement } from '../world/types.ts'
import { beside, buffers, patch, type Quarry, type Sheet, share } from './kit.ts'

// Ledges of sandstone and heaps of coal. Blender sculpts them and bakes them onto light meshes
// (tools/woodland/stone.py). This sets each one into the ground, so that a ledge grows out of
// its bank and a heap follows the yard it was tipped on.

export type Rock = {
  model: string
  /** The foot of the sculpture and its turn. A ledge looks along +Z before it turns. */
  x: number
  y: number
  z: number
  yaw: number
  scale: [number, number, number]
  /**
   * The ground round it: metres up for a metre along x and z, how far it lies above the foot,
   * and how high the ground cover lies against the stone. Negative means coal fines, positive soil.
   */
  bank: [number, number, number, number]
}

const LEDGES = ['outcrop1', 'outcrop2', 'outcrop3']
/** Height of a ledge over its foot, and how far behind the middle its top ends, at scale 1. */
const CREST = 2.3
const BACK = 1.35
/** The largest horizontal radius across all six packed ledges, including the buried foot. */
export const LEDGE_RADIUS = 3.18

/** How the layout's ledges and heaps stand in their ground. */
export function rocks(field: Field, pieces: readonly Placement[]): Rock[] {
  const found: Rock[] = []
  let track: RailGraph | undefined
  for (const piece of pieces) {
    if (piece.kind !== 'outcrop' && piece.kind !== 'coalpile') continue
    const { x, z, seed, scale } = piece
    const rng = random(seed)
    const reach = 1.5 * scale
    const grade = (a: number, b: number) =>
      piece.lift ? 0 : (field.at(x + a, z + b) - field.at(x - a, z - b)) / (2 * reach)
    const gx = grade(reach, 0)
    const gz = grade(0, reach)
    const slope = hypot(gx, gz)
    const ground = surfaceY(field, piece)
    if (piece.kind === 'coalpile') {
      const size = scale * (0.92 + 0.08 * rng())
      const tall = scale * (0.74 + 0.26 * rng())
      found.push({
        model: 'coalpile1',
        x,
        y: ground,
        z,
        // Tip the next load from either end of the same yard footprint.
        yaw: piece.yaw + (rng() < 0.5 ? Math.PI : 0),
        scale: [size, tall, size],
        bank: [gx, gz, 0, -0.15 * tall],
      })
      continue
    }
    // In a steep bank only the edge of the beds comes out: a long, low shelf.
    const steep = piece.lift ? 0 : smooth(0.5, 1.3, slope)
    const width = scale * (0.92 + 0.3 * rng()) * mix(1, 1.4, steep)
    const height = scale * (0.88 + 0.2 * rng()) * mix(1, 0.8, steep)
    const thickness = scale * (0.9 + 0.15 * rng()) * mix(1, 0.52, steep)
    // The editor allows overhang in the tree tray. Stone cannot overhang. Both meshes fit
    // inside the same radius, whatever turn the slope gives them. Use the actual curve
    // where it could matter, including large pieces beyond the 14 m sampled rail strip.
    const radius = LEDGE_RADIUS * max(width, thickness)
    let fit = 1
    if (radius > 10 || field.at(x, z, field.rail) < radius + 3.6) {
      track ??= new RailGraph(field.layout.network)
      const gap = track.nearest({ x, y: ground, z }, true)?.distance ?? Infinity
      if (gap <= 2.6) continue
      fit = min(1, (gap - 2.6) / radius)
    }
    const wide = width * fit
    const tall = height * fit
    const deep = thickness * fit
    // Beds come to light where a bank is steep, so on a slope a ledge looks downhill. It lies
    // deep enough that the hill closes over its back, however gentle the slope.
    const downhill = Math.atan2(-gx, -gz) + (rng() - 0.5) * 0.5
    const sunk = piece.lift ? 0 : max(0, (CREST - 0.35) * tall - slope * BACK * deep)
    const depth = min(sunk, 1.05 * tall)
    found.push({
      model: LEDGES[Math.floor(rng() * LEDGES.length)],
      x,
      y: ground - depth,
      z,
      yaw: slope > 0.16 ? downhill : piece.yaw,
      scale: [wide, tall, deep],
      bank: [gx, gz, depth, mix(0.28, 0.05, steep) * tall],
    })
  }
  return found
}

/** The rock the board's own cliffs show, and its relief. It lends the baked stone its grain. */
export type Grain = { rock: Texture; 'rock-n': Texture }

/** Baked stone. Leaves and soil lie against it where it leaves the ground. */
function rockface(sheet: Sheet, grain: Grain) {
  const { map } = sheet
  // The relief lies on the same sheet as the colour. As a normal map it brings its frame along.
  const mat = new MeshStandardMaterial({ map, normalMap: map, roughness: 1 })
  mat.name = 'rock'
  mat.customProgramCacheKey = () => 'woods-rock'
  mat.onBeforeCompile = (s) => {
    s.uniforms.grain = { value: grain.rock }
    s.uniforms.grainRelief = { value: grain['rock-n'] }
    s.uniforms.toRelief = { value: beside(sheet, 'stone', 'stoneRelief') }
    s.vertexShader = patch(
      `attribute vec4 bank;
      varying vec2 vBank;
      varying vec3 vSpot, vLie;
      varying vec2 vTurn;
      varying float vLevel;
      ${s.vertexShader}`,
      {
        begin_vertex: `vec3 transformed = position;
       vec3 spot = mat3(instanceMatrix) * position;
       vSpot = position; vLie = normal; vTurn = normalize(instanceMatrix[0].xz);
       vLevel = (modelMatrix * instanceMatrix * vec4(position, 1.)).y;
       vBank = vec2(spot.y - dot(bank.xy, spot.xz) - bank.z, bank.w);`,
      },
    )
    s.fragmentShader = patch(
      `varying vec2 vBank;
      varying vec3 vSpot, vLie;
      varying vec2 vTurn;
      varying float vLevel;
      uniform sampler2D grain, grainRelief;
      uniform vec4 toRelief;
      ${s.fragmentShader}`,
      {
        // The relief holds the lie of the stone across and up the sheet, and how rough it is.
        map_fragment: `vec4 rock = texture2D(map, vMapUv);
       vec3 lie = texture2D(map, vMapUv * toRelief.xy + toRelief.zw).xyz;
       // The finest grain comes from three sides, stretched a little along the bedding.
       vec3 side = pow(abs(normalize(vLie)), vec3(4.));
       side /= side.x + side.y + side.z;
       vec2 fromX = vSpot.zy * vec2(.19, .3), fromY = vSpot.xz * .23, fromZ = vSpot.xy * vec2(.19, .3);
       float fine = dot(texture2D(grain, fromX).rgb * side.x + texture2D(grain, fromY).rgb * side.y
         + texture2D(grain, fromZ).rgb * side.z, vec3(.2126, .7152, .0722)) / .073;
       float drift = 1. - smoothstep(.1, 1., vBank.x / abs(vBank.y) + (rock.r - .6) * 1.1 + (fine - .9) * .5);
       vec3 dust = vBank.y < 0. ? vec3(.012, .012, .014) : vec3(.15, .083, .037);
       // Iron stains the sandstone of these hills. Coal is too dark to show it.
       vec3 stain = mix(vec3(1.), vec3(.88, .74, .6), smoothstep(.2, .45, rock.r));
       diffuseColor.rgb = mix(rock.rgb * rock.rgb * stain * mix(.45, 1.55, saturate(fine * .5)),
         dust * (.35 + .65 * fine), drift * .85);
       // The river keeps the foot of a stone dark and a little glossy, up to a ragged line.
       float wet = 1. - smoothstep(.12, .45, vLevel + (rock.r - .6) * .4 + (fine - .9) * .12);
       diffuseColor.rgb *= 1. - .55 * wet;
       float sky = rock.a * mix(1., .5, 1. - smoothstep(0., .5, vBank.x));`,
        roughnessmap_fragment: 'float roughnessFactor = mix(lie.z, .95, drift) * (1. - .45 * wet);',
        normal_fragment_maps: `vec2 lean = lie.xy * 2. - 1.;
       vec3 rough = (texture2D(grainRelief, fromX).zyx * 2. - 1.) * vec3(0., 1., 1.) * side.x
         + (texture2D(grainRelief, fromY).xzy * 2. - 1.) * vec3(1., 0., 1.) * side.y
         + (texture2D(grainRelief, fromZ).xyz * 2. - 1.) * vec3(1., 1., 0.) * side.z;
       rough.xz = vec2(vTurn.x * rough.x - vTurn.y * rough.z, vTurn.y * rough.x + vTurn.x * rough.z);
       normal = normalize(tbn * vec3(lean, sqrt(max(.05, 1. - dot(lean, lean))))
         + mat3(viewMatrix) * rough * .55 * (1. - drift));`,
        aomap_fragment: `reflectedLight.indirectDiffuse *= sky;
       reflectedLight.indirectSpecular *= sky * sky;
       reflectedLight.directDiffuse *= mix(.55, 1., smoothstep(.05, .4, sky));`,
      },
    )
  }
  return mat
}

class Heap {
  readonly mesh: InstancedMesh
  private readonly bank: InstancedBufferAttribute
  constructor(name: string, geometry: BufferGeometry, material: MeshStandardMaterial, count: number) {
    this.bank = new InstancedBufferAttribute(new Float32Array(count * 4), 4)
    this.bank.setUsage(DynamicDrawUsage)
    geometry.setAttribute('bank', this.bank)
    this.mesh = new InstancedMesh(geometry, material, count)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.name = name
    this.mesh.castShadow = this.mesh.receiveShadow = true
    // A solid ledge casts the same shadow as other solid instances. Three copies its
    // colour map to the depth pass for alpha testing, but no part of the stone is cut out.
    this.mesh.onBeforeShadow = (_renderer, _object, _eye, _sun, _geometry, depth) => {
      const shadow = depth as MeshDepthMaterial
      shadow.map = null
    }
    // The stones stand all over the table and are chosen one by one.
    this.mesh.frustumCulled = false
    this.mesh.userData.chosen = true
    this.mesh.count = 0
  }
  put(matrix: Matrix4, { bank }: Rock) {
    const n = this.mesh.count++
    this.mesh.setMatrixAt(n, matrix)
    this.bank.setXYZW(n, ...bank)
  }
  commit() {
    this.mesh.visible = this.mesh.count > 0
    this.mesh.instanceMatrix.needsUpdate = this.bank.needsUpdate = this.mesh.visible
  }
}

/** Put the stones on the table. Call the result whenever the camera has moved. */
export function rockery(root: Object3D, stock: readonly Rock[], quarry: Quarry, grain: Grain) {
  const material = rockface(quarry.sheet, grain)
  const known = stock.filter((rock) => quarry.near.cuts.has(rock.model))
  const heaps = new Map<string, Record<'near' | 'far', Heap>>()
  const placed = new Map<string, InstancedMesh>()
  const shared = { near: buffers(quarry.near), far: buffers(quarry.far) }
  for (const name of quarry.near.cuts.keys()) {
    const count = known.filter((rock) => rock.model === name).length
    if (!count) continue
    const heap = (level: 'near' | 'far') => {
      const cut = share(new BufferGeometry(), shared[level], quarry[level].cuts.get(name))
      const made = new Heap(`${name}-${level}`, cut, material, count)
      root.add(made.mesh)
      return made
    }
    const near = heap('near')
    heaps.set(name, { near, far: heap('far') })
    // The river looks for the stones that stand in it. This holds each one once, wherever the
    // camera is, and is itself never drawn.
    const census = new InstancedMesh(near.mesh.geometry, material, count)
    census.name = `${name}-placed`
    census.visible = false
    census.userData.wets = true
    census.count = 0
    near.mesh.add(census)
    placed.set(name, census)
  }
  const up = new Vector3(0, 1, 0)
  const places = known.map((rock) =>
    new Matrix4().compose(
      new Vector3(rock.x, rock.y, rock.z),
      new Quaternion().setFromAxisAngle(up, rock.yaw),
      new Vector3(...rock.scale),
    ),
  )
  for (const [i, { model }] of known.entries()) {
    const census = placed.get(model) as InstancedMesh
    census.setMatrixAt(census.count++, places[i])
  }
  const near = new Uint8Array(known.length)
  const bounds = new Sphere()
  function choose(eye?: Vector3, frustum?: Frustum, reach = 0) {
    for (const { near, far } of heaps.values()) near.mesh.count = far.mesh.count = 0
    for (const [i, rock] of known.entries()) {
      const { near: close, far } = heaps.get(rock.model) as Record<'near' | 'far', Heap>
      // Room for its shadow and for the camera to move before the next choice.
      bounds.center.set(rock.x, rock.y + 1, rock.z)
      bounds.radius = 3.4 * rock.scale[0] + 7
      if (frustum && !frustum.intersectsSphere(bounds)) continue
      const gap = eye ? bounds.center.distanceTo(eye) / rock.scale[0] : Infinity
      // A stone near the border keeps the level it has.
      near[i] = gap < reach * (near[i] ? 1.08 : 1) ? 1 : 0
      ;(near[i] ? close : far).put(places[i], rock)
    }
    for (const { near, far } of heaps.values()) {
      near.commit()
      far.commit()
    }
  }
  choose()
  return choose
}
