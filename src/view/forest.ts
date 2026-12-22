import {
  type BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Frustum,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LOD,
  type Material,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Sphere,
  SRGBColorSpace,
  type Texture,
  Vector2,
  type Vector3,
} from 'three'
import { type Field, surfaceY } from '../world/field.ts'
import { clamp, cos, max, min, mix, noise, PI, random, sin, smooth } from '../world/math.ts'
import type { Placement } from '../world/types.ts'
import type { Maps } from './materials.ts'
import { Batch, material, Surface, v, Y } from './parts.ts'

/** Grow a bough, a spray of broad leaves and a verge tuft into alpha coverage maps.
 * Each shape is then distributed in 3D along the skeleton of a tree or the terrain. */
function sprig(type: 'fir' | 'leaf' | 'grass', seed: number) {
  const rand = random(seed)
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const p = canvas.getContext('2d')
  if (!p) throw new Error('Canvas is unavailable')
  p.lineCap = 'round'
  function stroke(x: number, y: number, a: number, b: number, width: number, c: string) {
    if (!p) return
    p.beginPath()
    p.lineWidth = width
    p.strokeStyle = c
    p.moveTo(x, y)
    p.lineTo(a, b)
    p.stroke()
  }
  function dot(x: number, y: number, r: number, d: number, color: string) {
    if (!p) return
    p.fillStyle = color
    p.beginPath()
    p.ellipse(x, y, r, d, rand() * PI, 0, PI * 2)
    p.fill()
  }
  if (type === 'grass') {
    for (let j = 0; j < 300; j++) {
      const x = rand() * 512,
        h = 14 + 190 * rand() ** 2
      const tip = x + 57 * (rand() - 0.5)
      p.fillStyle = `hsl(75 27% ${27 + rand() * 65}%)`
      p.beginPath()
      p.moveTo(x - 3, 256)
      p.quadraticCurveTo(x - 6, 258 - h * 0.57, tip, 256 - h)
      p.lineTo(x + 4, 256)
      p.fill()
      if (rand() < 0.07) dot(tip, 256 - h, 4, 6, rand() < 0.4 ? '#fff3ac' : '#fffde4')
    }
  } else {
    stroke(2, 130, 479, 124, 7, '#645642')
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 30; j++) {
        const f = (j + rand() * 0.7) / 30
        const x = 12 + 440 * f,
          y = 128 + rand() * 15 - 7
        const len = (0.55 + rand() * 0.54) * (1 - f * 0.68)
        const end = x + 89 * len,
          d = y + sign * (110 * len)
        stroke(x, y, end, d, 3.8, '#806e4c')
        for (let k = 0; k < 12; k++) {
          const t = k / 12
          const a = x + (end - x) * t,
            b = y + (d - y) * t
          const u = a + (rand() - 0.12) * 44,
            w = b + sign * (rand() * 23 - 1)
          stroke(a, b, u, w, 3, '#776e48')
          const light = 40 + t * 31 + rand() * 22 + f * 9
          for (let l = 0; l < 9; l++) {
            const shade = clamp(light + rand() * 22 - 11, 30, 100)
            const tint = `hsl(${65 + rand() * 23} 17% ${shade}%)`
            if (type === 'fir') {
              const t = l / 9
              const ax = a + (u - a) * t,
                ay = b + (w - b) * t
              stroke(ax, ay, ax + rand() * 20 + 2, ay + (rand() - 0.5) * 24, 1.3 + rand() * 2.1, tint)
            } else
              dot(
                u + (rand() - 0.45) * 58,
                w + (rand() - 0.5) * 54,
                4 + rand() * 6,
                3 + rand() * 4,
                tint,
              )
          }
        }
      }
    }
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 2
  return tex
}
let sprites: ReturnType<typeof canopyTextures> | undefined
function canopyTextures() {
  return { fir: sprig('fir', 4), leaf: sprig('leaf', 10), grass: sprig('grass', 15) }
}
export function clusterGeometry(index: number, broad: boolean, bush = false) {
  const s = new Surface()
  const rng = random(index * 1023 + 165)
  const count = broad ? 55 : 76
  const ratio = 0.84 + rng() * 0.19
  // A tree holds its lowest boughs above a bare trunk, but a bush is the leaf
  // mass itself: start it at the foot of the instance so the shrub sits down.
  const low = bush ? 0.02 : broad ? 0.35 : 0.17
  const span = bush ? 0.91 : broad ? 0.58 : 0.83
  for (let i = 0; i < count; i++) {
    const progress = (i + rng()) / count
    const h = low + progress * span
    const yaw = i * 2.4 + rng() * 0.78
    const reach = broad
      ? (0.9 + 2.75 * sin(progress * PI) ** 0.54) * (0.76 + rng() * 0.39)
      : (1.25 + 1.6 * rng()) * (1.03 - progress) ** 0.72 * ratio + 0.135
    const rise = (broad ? 0.28 : progress * 0.42 - 0.37) * reach + rng() * 0.25
    const axis = v(cos(yaw), 0, sin(yaw))
    const cross = v(-sin(yaw), 0, cos(yaw))
    const inner = v(0.14 * h, 10.4 * h, 0.09 * sin(h * 4))
    const tip = inner.clone().addScaledVector(axis, reach).addScaledVector(Y, rise)
    const width = reach * (broad ? 0.43 : 0.32) + 0.1
    const light = new Color().setScalar(0.32 + 0.55 * progress + rng() * 0.42)
    function bough(a: Vector3, b: Vector3) {
      s.face(
        inner.clone().sub(a),
        tip.clone().sub(b),
        tip.clone().add(b),
        inner.clone().add(a),
        0,
        1,
        0,
        1,
        light,
      )
    }
    bough(
      cross.clone().multiplyScalar(width),
      cross
        .clone()
        .multiplyScalar(width * 0.84)
        .addScaledVector(Y, -0.22 * width),
    )
    const skew = v(0, 1, 0).addScaledVector(cross, (rng() - 0.5) * 1.6)
    bough(skew.clone().multiplyScalar(width * 0.73), skew.clone().multiplyScalar(width * 0.92))
  }
  const g = s.geometry()
  // A rounded shading normal across the fine needle cards prevents dark horizontal bands.
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal')
  const normal = v()
  for (let i = 0; i < p.count; i++) {
    normal.set(p.getX(i), 0.48 + Math.max(0, p.getY(i) - 7) * 0.48, p.getZ(i)).normalize()
    n.setXYZ(i, normal.x, normal.y, normal.z)
  }
  return g
}
function rockGeometry(index: number) {
  const g = new IcosahedronGeometry(1, index ? 1 : 2)
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      y = p.getY(i)
    const r = 1 + 0.29 * noise(x * 2 + index * 10 + z, y * 1.85)
    p.setXYZ(i, x * r + y * 0.35, Math.min(0.71, y) * r + x * 0.12, z * r)
    uv.setXY(i, x * 0.51 + z * 0.28, y * 0.53 - z * 0.12)
  }
  g.computeVertexNormals()
  return g
}

function foliage(maps: ReturnType<typeof canopyTextures>, kind: keyof typeof maps) {
  const m = new MeshLambertMaterial({
    map: maps[kind],
    side: DoubleSide,
    vertexColors: true,
    alphaTest: kind === 'grass' ? 0.45 : 0.34,
  })
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `
     float faceDirection = 1.0;
     vec3 normal = normalize(vNormal);
   `,
    )
  }
  return m
}

export function forest(field: Field, maps: Maps) {
  const root = new Group()
  const winter = field.layout.land === 'winter'
  sprites ??= canopyTextures()
  const bark = new Batch(),
    green = [new Batch(), new Batch(), new Batch(), new Batch(), new Batch(), new Batch()],
    shrubs = [new Batch(), new Batch(), new Batch()]
  const stones = [new Batch(), new Batch(), new Batch()]
  const woodlot: Placement[] = []
  let alpinePieces = false
  for (const piece of field.layout.pieces) {
    const { x, z, seed, yaw, scale, kind } = piece
    if (woodlandKind(kind, field.layout.land === 'appalachian')) {
      woodlot.push(piece)
      continue
    }
    if (!['pine', 'larch', 'birch', 'shrub', 'boulder'].includes(kind)) continue
    alpinePieces = true
    const rng = random(seed)
    const y = surfaceY(field, piece)
    const turn = new Quaternion().setFromAxisAngle(Y, yaw)
    if (kind === 'boulder') {
      const f = new Color(0xfbefe0).multiplyScalar(1.24 + rng() * 0.93)
      const r = scale * (0.68 + 2.05 * rng())
      // Embed the outcrop along the hillside normal. Dropping straight down
      // would leave a shelf protruding from every steep bank.
      const normal = v(
        field.at(x - r, z) - field.at(x + r, z),
        2 * r,
        field.at(x, z - r) - field.at(x, z + r),
      ).normalize()
      turn.premultiply(new Quaternion().setFromUnitVectors(Y, normal))
      const center = v(x, y, z).addScaledVector(normal, -r * (0.41 + 0.11 * (1 - normal.y)))
      stones[seed % 3].put(center, r * (1 + rng() * 0.75), r * (0.78 + rng() * 0.47), r, f, turn)
      // A few smaller fractures belong to the same editable piece.
      if (r > 0.98 && piece.lift === 0) {
        for (let chip = 0; chip < 3; chip++) {
          const a = yaw + chip * 2.4 + rng() * 0.8
          const u = x + r * cos(a),
            w = z + r * sin(a)
          if (field.at(u, w, field.rail) < 2.6 || field.at(u, w, field.site) > 0.1) continue
          const s = r * (0.19 + 0.31 * rng())
          stones[1 + (chip % 2)].put(
            v(u, field.at(u, w), w).addScaledVector(normal, -s * 0.35),
            s * 1.31,
            s * 0.9,
            s,
            f,
            turn,
          )
        }
      }
      continue
    }
    const bush = kind === 'shrub'
    const broad = kind === 'birch'
    const f = bush ? 0.21 : 1
    const h = f * (0.8 + rng() * 0.44) * scale
    const w = (bush ? 0.47 : 0.77 + rng() * 0.51) * scale
    const col =
      kind === 'pine'
        ? 0x688156
        : kind === 'larch'
          ? 0x9a9e3c
          : kind === 'birch'
            ? 0x93a644
            : 0x758939
    const tint = new Color(col)
    tint.offsetHSL((rng() - 0.5) * 0.041, (rng() - 0.5) * 0.18, (rng() - 0.5) * 0.12)
    if (winter) tint.lerp(new Color(0xe4eff1), 0.22 + 0.73 * rng())
    // Trees sink deep to hide the cut of their trunks. A bush starts its leaf
    // mass at the foot of the instance, so it is planted straight on the grade.
    if (bush) shrubs[seed % 3].put(v(x, y, z), w, h, w, tint, turn)
    else green[(broad ? 3 : 0) + (seed % 3)].put(v(x, y - 0.17, z), w, h, w, tint, turn)
    if (!bush) {
      bark.put(
        v(x, y + 4.14 * h, z),
        0.225 * w,
        10.16 * h,
        0.225 * w,
        kind === 'birch' ? 0xb9ae94 : 0x655343,
        turn,
      )
    }
  }
  if (woodlot.length) {
    atlas ??= leafAtlas()
    root.add(woodland(field, woodlot, maps, atlas))
    if (!alpinePieces) return root
  }
  const branches = foliage(sprites, 'fir'),
    leaves = foliage(sprites, 'leaf')
  for (let i = 0; i < green.length; i++)
    green[i].mount(root, i < 3 ? branches : leaves, true, clusterGeometry(i, i >= 3))
  for (let i = 0; i < shrubs.length; i++)
    shrubs[i].mount(root, leaves, true, clusterGeometry(3 + i, true, true))
  bark.mount(root, material({ map: maps.oak }), true, new CylinderGeometry(0.19, 1, 1, 7))
  const rocky = material({
    map: maps.rock,
    normalMap: maps['rock-n'],
    normalScale: new Vector2(0.84, 0.84),
  })
  for (let i = 0; i < stones.length; i++) stones[i].mount(root, rocky, true, rockGeometry(i))
  return root
}
/** Verge plantings follow the grade. Scenery edits leave their buffers intact. */
export function grass(field: Field, root: Group) {
  if (field.layout.land === 'plain') return
  sprites ??= canopyTextures()
  const maps = sprites
  const rng = random(717)
  const grass = new Batch()
  const blade = new Surface()
  for (let i = 0; i < 3; i++) {
    const a = (i * PI) / 3
    const x = cos(a) * 0.6,
      z = sin(a) * 0.6
    blade.face(v(-x, 0, -z), v(x, 0, z), v(x, 0.7, z), v(-x, 0.7, -z))
  }
  const { width, depth, land } = field.layout
  for (let i = 0; i < 28000; i++) {
    const x = (rng() - 0.5) * (width - 2),
      z = (rng() - 0.5) * (depth - 2)
    const y = field.at(x, z)
    const d = field.at(x, z, field.rail)
    if (
      d < 1.9 ||
      y < 0.22 ||
      y > 52 ||
      field.at(x, z, field.lane) > 0.08 ||
      field.at(x, z, field.site) > 0.12 ||
      field.slope(x, z) > 0.78
    )
      continue
    const track = smooth(7, 1.9, d)
    const verge = track > 0.2 || y < 3.5
    if (!verge && noise(x * 0.1, z * 0.1) < 0.21) continue
    const tint = new Color(land === 'winter' ? 0xc2bdb1 : rng() < 0.23 ? 0xe3c578 : 0x9ca855)
    const f = verge ? 0.46 : 0.82
    const s = max(0.56, rng()) * f
    grass.put(
      v(x, y - 0.095, z),
      s,
      s * (0.85 + rng()),
      s,
      tint,
      new Quaternion().setFromAxisAngle(Y, rng() * 3),
    )
  }
  grass.mount(root, foliage(maps, 'grass'), false, blade.geometry())
}

/** The Appalachian forest. A single neutral atlas covers the wood and foliage
 * of every species, so each level can draw a whole tree in one instance. */
const trees = {
  oak: { tile: 0, height: 18, radius: 6.6, fork: 4.2, girth: 0.45 },
  maple: { tile: 1, height: 15, radius: 5.3, fork: 3.1, girth: 0.32 },
  poplar: { tile: 2, height: 24, radius: 4.3, fork: 10.5, girth: 0.38 },
  hemlock: { tile: 3, height: 16, radius: 3.4, fork: 1.9, girth: 0.29 },
}
type Tree = keyof typeof trees
type Plant = Tree | 'laurel' | 'rhododendron'
type Specimen = Plant | 'outcrop' | 'coalpile'
type Detail = 'near' | 'middle' | 'far'
const radial = (angle: number) => v(cos(angle), 0, sin(angle))

function woodlandKind(kind: Placement['kind'], autumn: boolean) {
  switch (kind) {
    case 'oak':
    case 'maple':
    case 'poplar':
    case 'laurel':
    case 'outcrop':
    case 'coalpile':
      return kind
    // The layout uses pine for eastern hemlock and birch for green holdouts.
    case 'pine':
    case 'larch':
      return autumn ? 'hemlock' : undefined
    case 'birch':
      return autumn ? 'maple' : undefined
  }
}

let atlas: Texture | undefined

/** Paint forked twigs from bottom to top. Leaves cluster on the last growth.
 * The seventh tile collects several sprays into a distant mass of foliage. */
function leafAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable')
  const rng = random(1941)
  const grey = (light: number) => `hsl(0 0% ${light}%)`
  const silhouettes = [
    'M0 0 Q-8 -2 -4 -6 Q-11 -11 -5 -11 Q-10 -18 -3 -16 Q0 -25 3 -16 Q10 -18 5 -11 Q11 -11 4 -6 Q8 -2 0 0',
    'M0 0 L-9 1 -7 -3 -13 -10 -7 -9 -6 -14 -4 -11 0 -21 4 -11 7 -14 8 -9 13 -10 7 -3 9 1 Z',
    'M0 0 Q-9 -1 -11 -10 L-6 -8 -9 -18 0 -15 9 -18 6 -8 11 -10 Q8 -1 0 0',
    'M0 0 Q-2 -5 0 -13 Q2 -5 0 0',
    'M0 0 Q-17 -19 0 -35 Q16 -18 0 0',
    'M0 0 C-9 -14 -18 -52 0 -64 C16 -52 9 -14 0 0',
  ].map((d) => new Path2D(d))
  ctx.lineCap = 'round'
  for (let tile = 0; tile < 6; tile++) {
    const shrub = tile >= 4
    const needles = tile === 3
    ctx.save()
    ctx.translate((tile % 4) * 512, tile >= 4 ? 512 : 0)
    ctx.beginPath()
    ctx.rect(1, 1, 510, 510)
    ctx.clip()
    const twig = (x: number, y: number, a: number, b: number, width: number) => {
      ctx.strokeStyle = grey(30 + rng() * 18)
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo((x + a) / 2 + rng() * 22 - 11, (y + b) / 2 + 9, a, b)
      ctx.stroke()
    }
    twig(256, 512, 241, 68, shrub ? 5 : 4)
    const count = shrub ? 11 : needles ? 27 : 15
    for (let i = 0; i < count; i++) {
      const t = (i + rng()) / count
      const x = 256 - 15 * t
      const y = 473 - 395 * t
      const endX = x + (i % 2 ? 1 : -1) * (93 + 108 * rng()) * (1 - t ** 3)
      const endY = y - (0.3 + rng() * 0.7) * min(y - 66, 134)
      twig(x, y, endX, endY, shrub ? 4 : 2.8)
      for (let j = 0; j < (shrub ? 3 : 9); j++) {
        const f = (j + 1) / (shrub ? 3 : 9)
        const a = mix(x, endX, f)
        const b = mix(y, endY, f)
        const tipX = a + (rng() - 0.5) * 74
        const tipY = b - rng() * min(59, b - 37)
        twig(a, b, tipX, tipY, shrub ? 2.8 : 1.4)
        const whorl = shrub ? 4 : needles ? 27 : 10
        const light = 54 + 15 * t + 12 * f + 15 * rng()
        for (let k = 0; k < whorl; k++) {
          ctx.save()
          const u = needles ? k / whorl : 1
          const jitter = shrub || needles ? 2 : 20
          ctx.translate(
            mix(a, tipX, u) + (rng() - 0.5) * jitter,
            mix(b, tipY, u) + (rng() - 0.5) * jitter,
          )
          ctx.rotate(shrub ? k * 1.37 + rng() * 1.12 : (rng() - 0.5) * 4.8)
          const size = (0.62 + 0.67 * rng()) * (tile === 5 ? 0.86 : tile < 3 ? 0.8 : 1)
          ctx.scale(size * (0.45 + rng() * 0.65), size)
          ctx.fillStyle = grey(light + rng() * 25 - 10)
          ctx.fill(silhouettes[tile])
          if (shrub) {
            ctx.strokeStyle = grey(light + 15)
            ctx.lineWidth = 0.9
            ctx.beginPath()
            ctx.moveTo(0, 0)
            ctx.lineTo(0, tile === 4 ? -31 : -57)
            ctx.stroke()
          }
          ctx.restore()
        }
      }
    }
    ctx.restore()
  }
  // Reduce the same branches into two silhouettes for the distant woods.
  // Keep a pointed leader and hanging tiers on the evergreen.
  for (const pine of [false, true]) {
    ctx.save()
    ctx.translate(pine ? 1408 : 1152, 512)
    ctx.beginPath()
    ctx.rect(-127, 1, 254, 510)
    ctx.clip()
    for (let i = 0; i < 34; i++) {
      const t = i / 34
      ctx.save()
      ctx.translate(0, (pine ? 54 : 144) + t * (pine ? 350 : 225))
      const width = pine ? 23 + 92 * t : 58 + 48 * sin(t * PI)
      const angle = pine ? 1.97 : 0.62 + t * 1.92
      ctx.rotate((i % 2 ? 1 : -1) * (angle + 0.48 * rng() - 0.24))
      const length = width * (pine ? 0.67 + 0.52 * rng() : 0.72 + 0.58 * rng())
      ctx.drawImage(canvas, pine ? 1536 : 512, 0, 512, 512, -35, -length, 70, length)
      ctx.restore()
    }
    ctx.drawImage(canvas, pine ? 1536 : 512, 0, 512, 512, pine ? -24 : -62, 4, pine ? 48 : 124, 158)
    ctx.restore()
  }

  // Long, broken furrows with short cross-checks. Keeping this in
  // the atlas lets the alpha-tested shadow pass see both trunk and twigs.
  const bark = ctx.createImageData(512, 512)
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const u = x + 15 * noise(x / 80, y / 85) + 4 * noise(x / 22, y / 20) + rng() * 1.4
      const groove = Math.abs(noise(u / 7, y / 69) + 0.21 * noise(u / 2, y / 14))
      const flake = noise(u / 3, y / 9)
      const value =
        106 + 68 * smooth(0, 0.28, groove) + 57 * flake + 25 * noise(x / 29, y / 30) + 56 * rng()
      const i = (512 * y + x) * 4
      bark.data.fill(value, i, i + 3)
      bark.data[i + 3] = 255
    }
  }
  ctx.putImageData(bark, 1536, 512)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 2
  return map
}

function leafMaterial(map: Texture) {
  const mat = new MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.32, side: DoubleSide })
  mat.onBeforeCompile = (shader) => {
    // The lower right tile is wood. For foliage the vertex stores exposure
    // and how much green remains, independently of the instance's autumn hue.
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `
      #include <color_vertex>
      if (uv.x > 0.75 && uv.y < 0.5) vColor.rgb = color;
      else vColor.rgb = color.r * mix(instanceColor.rgb, vec3(.116,.128,.038), color.g);
    `,
    )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <alphatest_fragment>',
        `
        // Thin the coverage of a spray seen nearly edge on.
        vec3 plane = cross(dFdx(vViewPosition),dFdy(vViewPosition));
        float view = abs(dot(normalize(plane),normalize(vViewPosition)));
        if (vMapUv.y > .5 && vMapUv.x < .75)
          diffuseColor.a *= smoothstep(.08,.57,view + .15 * (sampledDiffuseColor.r - .5));
        else if (vMapUv.x < .75 || vMapUv.y > .5)
          diffuseColor.a *= smoothstep(.04,.31,view);
        #include <alphatest_fragment>
      `,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `
        float faceDirection = 1.;
        vec3 normal = normalize(vNormal);
      `,
      )
      .replace(
        '#include <lights_fragment_end>',
        `
        #include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          if (vMapUv.x < .75 || vMapUv.y > .5) {
            vec3 eye = normalize(vViewPosition);
            float through = max(0., -dot(eye, directionalLights[0].direction));
            float rim = 1. - abs(dot(eye, normal));
            reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color
              * (.025 + .39 * through * through * (.25 + rim));
          }
        #endif
      `,
      )
  }
  return mat
}

/** Smooth tapered wood and folded sprays share one set of indexed buffers. */
class Growth {
  private skin = new Surface()
  private normals: number[] = []
  private colors: number[] = []
  private rng: () => number
  constructor(seed: number) {
    this.rng = random(seed)
  }
  stem(points: Vector3[], radii: number[], sides: number, color: number, roots = false) {
    const axis = points[points.length - 1].clone().sub(points[0]).normalize()
    const x = v(0, 0, 1).cross(axis).normalize()
    const z = x.clone().cross(axis)
    const bark = new Color(color)
    // Run the furrows continuously through the root flare up to the first
    // fork. Turn the map back down at each joint further up the leader.
    const run = Math.max(3, points[0].distanceTo(points[roots ? 3 : points.length - 1]))
    const barkV = (i: number) =>
      roots && i > 3
        ? i % 2
          ? 0.49
          : 0.01
        : 0.01 + 0.48 * min(1, points[i].distanceTo(points[0]) / run)
    let last: Vector3[] = []
    for (const [i, p] of points.entries()) {
      const ring: Vector3[] = []
      for (let j = 0; j < sides; j++) {
        const a = (2 * PI * j) / sides
        const r = radii[i] * (roots && i < 2 && j % 2 ? 1.68 : 0.92 + this.rng() * 0.16)
        ring.push(
          p
            .clone()
            .addScaledVector(x, r * cos(a))
            .addScaledVector(z, r * sin(a)),
        )
      }
      if (i) {
        for (let j = 0; j < sides; j++) {
          const k = (j + 1) % sides
          const u = (n: number) => 0.754 + (0.242 * n) / sides
          this.skin.face(last[j], last[k], ring[k], ring[j], u(j), u(j + 1), barkV(i - 1), barkV(i))
          for (const q of [last[j], last[k], ring[k], ring[j]]) {
            const center = q === last[j] || q === last[k] ? points[i - 1] : p
            const n = q.clone().sub(center).normalize()
            this.normals.push(n.x, n.y, n.z)
            const shade = 0.36 + 0.64 * smooth(-0.08, 0.72, q.y)
            this.colors.push(bark.r * shade, bark.g * shade, bark.b * shade)
          }
        }
      }
      last = ring
    }
  }
  spray(
    start: Vector3,
    end: Vector3,
    width: number,
    tile: number,
    light: number,
    green: number,
    side?: Vector3,
  ) {
    const direction = end.clone().sub(start).normalize()
    const edge =
      side ??
      direction
        .clone()
        .cross(Y)
        .normalize()
        .applyAxisAngle(direction, (this.rng() - 0.5) * PI)
    const twist = edge.clone().applyAxisAngle(direction, (this.rng() - 0.5) * (side ? 0.33 : 1))
    const points = [
      start.clone().addScaledVector(edge, -width * (side ? 1 : 0.72)),
      start.clone().addScaledVector(edge, width * (side ? 1 : 0.72)),
      end.clone().addScaledVector(twist, width),
      end.clone().addScaledVector(twist, -width),
    ] as const
    const u = tile === 7 ? 0.625 : (tile % 4) / 4
    const w = tile < 4 ? 0.5 : 0
    this.skin.face(...points, u + 0.001, u + (tile >= 6 ? 0.124 : 0.249), w + 0.002, w + 0.498)
    for (const [i, p] of points.entries()) {
      const n = v(p.x, 0.7 + p.y * 0.13, p.z).normalize()
      n.addScaledVector(
        p
          .clone()
          .sub(i < 2 ? start : end)
          .normalize(),
        0.53,
      ).normalize()
      this.normals.push(n.x, n.y, n.z)
      this.colors.push(light * (i < 2 ? 0.46 : 1.19), clamp(green + (i < 2 ? 0.39 : 0)), 0)
    }
  }
  finish(radius: number, height: number) {
    const g = this.skin.geometry()
    const p = g.getAttribute('position')
    let top = 0
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i))
      if (r > radius) {
        p.setX(i, (p.getX(i) * radius) / r)
        p.setZ(i, (p.getZ(i) * radius) / r)
      }
      top = max(top, p.getY(i))
    }
    g.scale(1, height / top, 1)
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    return g
  }
}

function crown(kind: Tree, seed: number, detail: Detail) {
  const { height, radius, girth, fork, tile } = trees[kind]
  const rng = random(seed + tile * 951)
  const tree = new Growth(seed + tile * 951)
  const oak = kind === 'oak'
  const evergreen = kind === 'hemlock'
  const straight = kind === 'poplar'
  const bark = straight ? 0xb3b2a5 : 0xa39b90
  const sway = straight || evergreen ? 0 : oak ? 0.59 : 0.27
  const joint = (y: number) => v(sway * sin(y * 0.53), y, sway * sin(y * 0.36))
  const first = joint(fork)
  const leader = joint(height * (evergreen ? 0.94 : 0.79))
  const full = detail === 'near'
  const far = detail === 'far'
  const middle = joint((fork + leader.y) / 2)
  const trunk = full
    ? [v(0, -1), v(0, 0.03), v(0, 0.98), first, middle, leader]
    : [v(0, -0.65), leader]
  tree.stem(
    trunk,
    (full ? [1.69, 1.24, 1, 0.79, 0.44, 0.08] : [1.16, 0.19]).map((s) => s * girth),
    full ? 10 : far ? 3 : 5,
    bark,
    full,
  )
  if (!full) {
    const base = evergreen ? 0.78 : fork * 0.9
    // Fold the sides of the distant crown over the leader. The pitched
    // shoulders remain visible as the camera goes from cab to overview.
    for (let i = 0; i < 6; i++) {
      const yaw = i * 2.4
      const up = i >= 4
      const side = radial(yaw + PI / 2)
      const edge = radial(yaw)
      const rise = height - base
      const foot = edge.clone().multiplyScalar(radius * (up ? -0.81 : 0.62))
      foot.y = base + rise * (up ? 0.43 + 0.12 * rng() : 0.08 * rng())
      const top = edge.clone().multiplyScalar(radius * (up ? 0.85 : evergreen ? 0.04 : 0.27))
      top.y = height - rise * (up ? 0.03 : rng() * 0.14)
      const width = radius * (up ? 0.84 : 0.98)
      tree.spray(foot, top, width, evergreen && !up ? 7 : 6, 1.13 + 0.31 * rng(), 0, side)
    }
    if (far) return tree.finish(radius, height)
  }
  const count = 12
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1)
    const yaw = 2.4 * i + 0.65 * rng()
    const out = radial(yaw)
    const origin =
      f < 0.5 ? first.clone().lerp(middle, 2 * f) : middle.clone().lerp(leader, 2 * f - 1)
    if (evergreen) {
      const span = radius * (1.06 - f) ** 0.68
      for (let k = 0; k < (full ? 14 : 3); k++) {
        const azimuth = yaw + k * 2.4
        const reach = span * (0.78 + 0.33 * rng())
        const root = origin.clone().addScaledVector(Y, 0.63 * rng())
        const end = root
          .clone()
          .addScaledVector(radial(azimuth), reach)
          .addScaledVector(Y, reach * (0.13 - rng() * 0.56))
        const side = radial(azimuth + PI / 2).applyAxisAngle(radial(azimuth), rng() * 1.8 - 0.9)
        tree.spray(root, end, reach * 0.59, 3, 1.4 + 0.72 * f + rng() * 0.48, 0, side)
      }
      continue
    }
    const shape = sin(PI * (0.19 + 0.78 * f)) ** (oak ? 0.34 : 0.71)
    const spread = radius * (0.83 + 0.22 * rng()) * shape
    const lift = (oak ? 0.15 : 0.31) * spread + 0.91 * rng() + f * 1.2
    const elbow = origin
      .clone()
      .addScaledVector(radial(yaw + rng() - 0.5), spread * 0.36)
      .addScaledVector(Y, lift * (oak ? 0.21 : 0.56))
    const tip = origin
      .clone()
      .addScaledVector(out, spread * 0.61)
      .addScaledVector(Y, lift)
    if (full) {
      const r = girth * (oak ? 0.5 : 0.39) * (1 - f * 0.72)
      if (f < 0.5) tree.stem([origin, elbow, tip], [r, r * 0.66, 0.023], 3, bark)
      else {
        tree.stem([origin, tip], [r, 0.023], 3, bark)
        elbow.lerpVectors(origin, tip, 0.43)
      }
    }
    const sprays = full ? 10 : 3
    const turn = rng() < 0.22 ? 0.39 : 0
    for (let k = 0; k < sprays; k++) {
      const angle = yaw + 2.4 * k + rng()
      const start = full ? elbow.clone().lerp(tip, rng()) : origin
      const size = (full ? 0.67 : 0.71) * radius * (0.78 + rng() * 0.4)
      const rise = f * 0.38 + rng() * 1.25 - 0.36
      const end = (full ? start : tip)
        .clone()
        .addScaledVector(radial(angle), size * (full ? 0.84 : 0.52))
        .addScaledVector(Y, rise * size)
      if (full) end.addScaledVector(out, size * 0.29)
      if (straight) end.y += 1.03
      const width = size * (kind === 'maple' ? 0.58 : 0.48)
      const light = 0.89 + f * 0.53 + 0.58 * rng()
      tree.spray(start, end, width, tile, light, turn + 0.15 * (1 - f))
    }
  }
  return tree.finish(radius, height)
}

function thicket(seed: number, long: boolean, far: boolean) {
  const rng = random(seed)
  const plant = new Growth(seed)
  // A low skirt grows out from the same root as the twisting uprights.
  const count = far ? 6 : 7
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + rng() * 0.54
    const axis = radial(angle)
    const height = (i < 2 ? 0.56 : i < 5 ? 1.13 : 1.66) * (0.87 + rng() * 0.21)
    const knee = radial(angle + 0.73)
      .multiplyScalar(0.43)
      .addScaledVector(Y, height * 0.29)
    const elbow = radial(angle - 0.26)
      .multiplyScalar(0.56)
      .addScaledVector(Y, height * 0.61)
    const tip = axis
      .clone()
      .multiplyScalar(1.09 - height * 0.37)
      .addScaledVector(Y, height)
    if (!far)
      plant.stem(
        [axis.clone().multiplyScalar(0.18).addScaledVector(Y, -0.43), knee, elbow, tip],
        [0.056, 0.039, 0.029, 0.014],
        3,
        0x806049,
      )
    for (let j = 0; j < (far ? 1 : 12); j++) {
      const start = far ? v(0, -0.12) : elbow.clone().lerp(tip, rng())
      const end = tip.clone().addScaledVector(radial(angle + 2.4 * j), 0.41 + 0.35 * rng())
      end.y += i < 2 && j % 2 === 0 ? -height - 0.065 : 0.72 * rng()
      if (far) end.y = height + 0.6
      plant.spray(
        start,
        end,
        far ? 1.22 : 0.4 + rng() * 0.21,
        far ? 6 : long ? 5 : 4,
        (0.92 + rng() * 0.7) * (0.6 + height * 0.39),
        0,
      )
    }
  }
  return plant.finish(1.4, 2.2)
}

/** The same ring construction gives square-edged beds with worn bevels,
 * and a loose pile with a much longer, irregular toe. UVs are in metres. */
function stoneGeometry(kind: 'coalpile' | 'outcrop', seed: number, far: boolean) {
  const rng = random(seed)
  const faces = new Surface()
  const coal = kind === 'coalpile'
  const partings: number[] = []
  const ring = (lower: Vector3[], upper: Vector3[], tint: Color) => {
    for (let j = 0; j < lower.length; j++) {
      const k = (j + 1) % lower.length
      const shade = tint.clone().multiplyScalar(0.86 + rng() * 0.26)
      faces.face(lower[k], lower[j], upper[j], upper[k], 0, 1, 0, 1, shade)
    }
  }
  const cap = (points: Vector3[], color: Color) => {
    for (let j = 1; j < points.length / 2; j++) {
      const end = points.length - j
      faces.face(points[j - 1], points[end], points[end - 1], points[j], 0, 1, 0, 1, color)
    }
  }
  if (coal) {
    const n = far ? 6 : 20
    const profile = far
      ? [
          [1, -0.3],
          [0.22, 1.45],
        ]
      : [
          [1, -0.26],
          [0.99, 0.032],
          [0.83, 0.09],
          [0.71, 0.36],
          [0.54, 0.65],
          [0.37, 1.03],
          [0.22, 1.35],
          [0.09, 1.5],
        ]
    let last: Vector3[] = []
    const offset = (rng() - 0.5) * 1.4
    for (const [radius, y] of profile) {
      const rim = Array.from({ length: n }, (_, j) => {
        const a = (2 * PI * j) / n
        const r = radius * (0.82 + 0.18 * rng())
        return v(
          2.5 * r * cos(a) + offset * (1 - radius),
          y + min(0.2, Math.abs(y) * 0.47) * (rng() - 0.5),
          2 * r * sin(a),
        )
      })
      if (last.length) ring(last, rim, new Color(y < 0.1 ? 0x68615c : 0x383c45))
      last = rim
    }
    cap(last, new Color(0x363943))
  } else {
    // Two shale partings support three hard beds. The basal face continues
    // below the ditch so even the downhill edge meets a steep bank.
    function slab(
      x: number,
      z: number,
      w: number,
      d: number,
      y: number,
      h: number,
      tint: number,
      bed?: 'capped' | 'exposed',
    ) {
      const bevel = bed !== undefined
      const color = new Color(tint)
      const cut = () => 0.06 + rng() * 0.54
      const outline =
        far || w < 0.4
          ? [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ]
          : [
              [-1 + cut(), -1],
              [1 - cut(), -1],
              [1, -1 + cut()],
              [1, 1 - cut()],
              [1 - cut(), 1],
              [-1 + cut(), 1],
              [-1, 1 - cut()],
              [-1, -1 + cut()],
            ]
      const layer = (level: number, inset: number) =>
        outline.map(([a, b]) => {
          const u = x + a * (w - inset) * (0.89 + 0.11 * rng())
          const weathering = bevel && level === h ? 0.17 : 0.084
          return v(
            u,
            level - u * 0.04 + (rng() - 0.5) * weathering,
            z + b * (d - inset) * (0.85 + 0.15 * rng()),
          )
        })
      let base = layer(y, bevel ? 0.043 : 0)
      const top = layer(h, bevel ? 0.05 + 0.14 * Math.abs(sin(x * 4 + h)) : 0)
      if (far) {
        const shoulder = layer(h - 0.78, 0)
        ring(base, shoulder, color)
        base = shoulder
        for (const point of top) {
          point.x *= 0.73
          point.z *= 0.7
        }
      } else if (bevel) {
        if (y > 0) cap([...base].reverse(), color.clone().multiplyScalar(0.31))
        const foot = layer(y + 0.075, 0)
        const lip = layer(h - 0.13 - 0.065 * sin(5 * x + h), 0)
        ring(base, foot, color.clone().multiplyScalar(0.42))
        ring(foot, lip, color)
        base = lip
      }
      ring(base, top, color)
      cap(top, color)
      // Only the hard beds directly under shale get seep stains.
      while (partings.length < faces.count) partings.push(bed === 'capped' ? h : 0)
    }
    const buff = 0xc2a57a
    const tan = 0xa88760
    const shale = 0x6f655a
    if (far) slab(0, 0, 1.95, 1.34, -3.4, 2.25, tan)
    else {
      const first = 0.39 + rng() * 0.36
      const second = 1.18 + rng() * 0.35
      const joint = (rng() - 0.5) * 1.62
      const split = (rng() - 0.5) * 1.8
      slab(0, 0, 2.17, 1.53, -3.4, first, tan, 'capped')
      slab(0, -0.05, 1.96, 1.28, first - 0.1, first + 0.16, shale)
      slab((split - 2.05) / 2, 0.015, (2.05 + split) / 2, 1.46, first + 0.1, second, buff, 'capped')
      slab(
        (split + 2.04) / 2,
        -0.14,
        (2.04 - split) / 2,
        1.37,
        first + 0.09,
        second - 0.04,
        buff,
        'capped',
      )
      slab(-0.08, -0.15, 1.58, 1.03, second - 0.16, second + 0.14, shale)
      slab((joint - 1.81) / 2, -0.2, (1.86 + joint) / 2, 1.29, second + 0.05, 2.26, buff, 'exposed')
      slab((joint + 1.63) / 2, -0.14, (1.67 - joint) / 2, 1.15, second + 0.03, 2.05, tan, 'exposed')
      for (const side of [-1, 1]) {
        slab(side * 1.52, 1.24, 0.48, 0.36, -3.4, 0.21 + rng() * 0.22, tan)
      }
      slab(0.46, 1.38, 0.39, 0.22, -3.4, 0.16 + rng() * 0.26, buff)
    }
  }
  const geometry = faces.geometry()
  const p = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const normal = geometry.getAttribute('normal')
  if (coal) {
    for (let i = 0; i < p.count; i++) {
      uv.setXY(i, p.getX(i) * 0.39, p.getZ(i) * 0.39)
      const n = v(p.getX(i) * 0.36, 0.86 + p.getY(i) * 0.25, p.getZ(i) * 0.5).normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
  } else {
    // Give each joint face a planar projection in metres. The horizontal
    // axis follows the bed around the block and V follows its 4% dip.
    // Project ledge tops from above so the scan retains its scale.
    const depths = new Float32Array(p.count)
    for (let i = 0; i < p.count; i += 4) {
      const n = v().fromBufferAttribute(normal, i)
      const along = v(n.z, 0, -n.x).normalize()
      const roof = partings[i / 4]
      for (let j = i; j < i + 4; j++) {
        const q = v().fromBufferAttribute(p, j)
        const band = q.y + q.x * 0.04
        depths[j] = roof ? roof - band : 1
        if (Math.abs(n.y) > 0.72) uv.setXY(j, q.x * 0.18, q.z * 0.18)
        else uv.setXY(j, along.dot(q) * 0.13 + seed * 0.13 + roof * 0.37, band * 0.21)
      }
    }
    geometry.setAttribute('bedDepth', new Float32BufferAttribute(depths, 1))
  }
  return geometry
}

function stoneMaterial(maps: Maps, coal: boolean) {
  const mat = material({
    vertexColors: true,
    map: coal ? maps.ballast : maps.rock,
    normalMap: coal ? maps['ballast-n'] : maps['rock-n'],
    roughness: coal ? 0.56 : 0.94,
    normalScale: new Vector2(1, 1).multiplyScalar(coal ? 1.84 : 0.56),
  })
  mat.customProgramCacheKey = () => (coal ? 'coalheap' : 'sandstone')
  mat.onBeforeCompile = (s) => {
    const varyings = coal
      ? 'varying vec3 local;\n'
      : 'varying vec3 local; varying float slope, depthBelowShale;\n'
    s.vertexShader =
      (coal ? '' : 'attribute float bedDepth;\n') +
      varyings +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n local = position;' +
          (coal ? '' : 'slope = normal.y; depthBelowShale = bedDepth;'),
      )
    s.fragmentShader = varyings + s.fragmentShader
    if (coal) {
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
          vec3 texel = texture2D(map,vMapUv).rgb;
          float grain = dot(texel,vec3(.3,.5,.2));
          diffuseColor.rgb *= .32 + 3.25 * grain;
          float chip = texture2D(map, vMapUv * 2.73).r;
          diffuseColor.rgb *= (.74 + 1.85 * smoothstep(.08,.32,grain)) * (.72 + 1.9 * chip);
          diffuseColor.rgb *= .46 + .54*smoothstep(-.14,.38,local.y);
        `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(.82, .21, smoothstep(.07,.24,grain)*smoothstep(.05,.34,local.y));
        `,
        )
      return
    }

    // Apply the mineral and litter colours after the vertex tint, so a
    // weathered patch replaces the underlying stone instead of tinting it twice.
    const rgb = (hex: number) => `vec3(${new Color(hex).toArray().join(',')})`
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '').replace(
      '#include <color_fragment>',
      `
        #include <color_fragment>
        // Rock028 in the same linear luminance range as the terrain.
        const vec3 luma = vec3(.2126,.7152,.0722);
        float detail = dot(texture2D(map,vMapUv).rgb,luma)/.073;
        float grit = texture2D(map,vMapUv*4.17).g/.073;
        vec3 sand = mix(vec3(dot(diffuseColor.rgb,luma)),diffuseColor.rgb,.45);
        float ledge = smoothstep(.4,.8,slope);
        // Thin iron-rich laminations follow bedding. Only a short seep
        // directly below a shale parting interrupts the horizontal grain.
        vec2 bed = vMapUv * vec2(.91,6.2) + vec2(0.,.007*detail);
        float iron = smoothstep(.085,.16,texture2D(map,bed).r);
        sand = mix(sand,${rgb(0x9a6a45)},.56*iron*(1.-ledge));
        float wet = smoothstep(.09,.16,texture2D(map,vMapUv*vec2(2.3,.76)).g);
        float drip = wet * (1.-smoothstep(.04,.25+.19*wet,depthBelowShale));
        sand = mix(sand,${rgb(0x3a3226)},drip*.57*(1.-ledge));
        vec3 debris = mix(${rgb(0x4f5a32)},${rgb(0x7a5230)},smoothstep(1.15,1.68,grit));
        sand = mix(sand,debris,ledge*.93*smoothstep(.22,.74,detail));
        // Keep buff stone and olive moss distinct under the warm key light.
        diffuseColor.rgb = sand * vec3(.95,1.13,1.16) * (.36+.41*detail+.17*grit);
        diffuseColor.rgb *= .81+.19*smoothstep(-.14,.38,local.y);
      `,
    )
  }
  return mat
}

function planting(field: Field, piece: Placement, kind: Specimen) {
  const { seed, x, z, yaw, scale } = piece
  const rng = random(seed)
  const y = surfaceY(field, piece)
  const stone = kind === 'outcrop' || kind === 'coalpile'
  const shrub = kind === 'laurel' || kind === 'rhododendron'
  const autumn = field.layout.land === 'appalachian' && piece.kind !== 'birch'
  // Drifts of sugar maple on the drier ground, with red maple near water.
  const sugar = noise(x / 48 + 4, z / 48 - 7) + (y - 9) * 0.011 + (rng() - 0.5) * 0.53 > 0
  let hue = 0x899442
  if (stone) hue = 0xffffff
  else if (shrub) hue = 0x466244
  else if (kind === 'hemlock') hue = 0x53704b
  else if (autumn) {
    if (kind === 'maple') hue = sugar ? 0xef9023 : 0xc44c29
    else hue = kind === 'oak' ? 0xaf6a39 : 0xefd352
  }
  const tint = new Color(hue).multiplyScalar(0.92 + rng() * 0.28)
  if (!stone) tint.offsetHSL(0.044 * (rng() - 0.5), 0.12 * (rng() - 0.5), 0.08 * (rng() - 0.5))
  const height = scale * (0.88 + 0.12 * rng())
  const width = scale * (0.89 + 0.11 * rng())
  const depth = scale * (0.85 + 0.15 * rng())
  const turn = new Quaternion().setFromAxisAngle(Y, stone ? yaw : yaw + rng() * PI * 2)
  const matrix = new Matrix4().compose(v(x, y, z), turn, v(width, height, depth))
  if ((shrub || kind === 'coalpile') && !piece.lift) {
    // Shear the skirt along the local grade without leaning the stems.
    const grade = (a: number, b: number) =>
      (field.at(x + a, z + b) - field.at(x - a, z - b)) / (2 * scale)
    const dx = grade(scale, 0),
      dz = grade(0, scale)
    const m = matrix.elements
    m[1] = dx * m[0] + dz * m[2]
    m[9] = dx * m[8] + dz * m[10]
  }
  const size = (stone || shrub ? 2.4 : trees[kind].height) * height
  return { matrix, tint, size, center: v(x, y + size * 0.5, z) }
}

/** One batch per species and level, independent of planting count. A LOD
 * updates before Three queues either shadow casters or the colour pass.
 * At 65k triangles per pass, one draw and a shadow fit the 150k phone
 * ceiling with headroom. Fine and Studio can also reflect the same meshes. */
export function woodland(field: Field, pieces: Placement[], maps: Maps, leaves: Texture) {
  const lod = new LOD()
  lod.name = 'Appalachian forest'
  const foliage = leafMaterial(leaves)
  const groups = new Map<Specimen, Placement[]>()
  for (const piece of pieces) {
    const species = woodlandKind(piece.kind, field.layout.land === 'appalachian')
    if (!species) continue
    const kind = species === 'laurel' && piece.seed % 2 ? 'rhododendron' : species
    const group = groups.get(kind) ?? []
    group.push(piece)
    groups.set(kind, group)
  }
  function batch(
    kind: Specimen,
    detail: Detail,
    count: number,
    geometry: BufferGeometry,
    mat: Material,
  ) {
    const mesh = new InstancedMesh(geometry, mat, count)
    mesh.name = `${kind}-${detail}`
    mesh.castShadow = mesh.receiveShadow = true
    mesh.visible = false
    mesh.count = 0
    lod.add(mesh)
    return { mesh, triangles: (geometry.index?.count ?? 0) / 3 }
  }
  type Level = ReturnType<typeof batch>
  type Item = ReturnType<typeof planting> & {
    near: Level
    middle: Level
    far: Level
    current: Level
    priority: number
  }
  const items: Item[] = []
  const levels: Level[] = []
  let floor = 0
  for (const [kind, group] of groups) {
    const stone = kind === 'outcrop' || kind === 'coalpile'
    const shrub = kind === 'laurel' || kind === 'rhododendron'
    const mat = stone ? stoneMaterial(maps, kind === 'coalpile') : foliage
    const make = (detail: Detail, seed: number) => {
      const geometry = stone
        ? stoneGeometry(kind, seed, detail === 'far')
        : shrub
          ? thicket(seed, kind === 'rhododendron', detail === 'far')
          : crown(kind, seed, detail)
      const level = batch(kind, detail, group.length, geometry, mat)
      levels.push(level)
      return level
    }
    const far = make('far', 17)
    const middle = stone || shrub ? far : make('middle', 17)
    const variants = new Map<number, Level>()
    for (const piece of group) {
      const seed = piece.seed % 2 ? 17 : 73
      const near = variants.get(seed) ?? make('near', seed)
      variants.set(seed, near)
      floor += far.triangles
      items.push({ ...planting(field, piece, kind), near, middle, far, current: far, priority: 0 })
    }
  }
  const last = v(Infinity)
  const lastTurn = new Quaternion()
  const frustum = new Frustum()
  const clip = new Matrix4()
  const bounds = new Sphere()
  let projection = 0
  let aspect = 0
  const candidates: Item[] = []
  lod.update = (camera) => {
    // The lake's reflected camera reuses the primary camera's instances.
    const p = camera.projectionMatrix.elements
    const focal = p[5]
    if ((p[2] || p[6]) && projection) return
    if (
      last.distanceToSquared(camera.position) < 1 &&
      lastTurn.angleTo(camera.quaternion) < 0.025 &&
      Math.abs(focal - projection) < 0.02 &&
      p[0] === aspect
    )
      return
    let dirty = projection === 0
    last.copy(camera.position)
    lastTurn.copy(camera.quaternion)
    projection = focal
    aspect = p[0]
    frustum.setFromProjectionMatrix(
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    candidates.length = 0
    for (const item of items) {
      const span = item.size * focal * 0.5
      const area = (span * span) / max(0.01, item.center.distanceToSquared(last))
      // Only spend extra triangles in view. A generous margin keeps the
      // nearest shadow casters and objects entering the picture detailed.
      bounds.set(item.center, item.size * 0.92)
      item.priority = area * (item.current === item.far ? 1 : 1.15)
      if (item.priority > 0.003 && frustum.intersectsSphere(bounds)) candidates.push(item)
      else if (item.current !== item.far) {
        item.current = item.far
        dirty = true
      }
    }
    // The foreground in the picture claims its detail first, nearest first, so a close outcrop
    // or thicket never falls back to its far block while trees beside the frame or larger trees
    // further off take the budget.
    const front = new Map<Item, number>()
    for (const item of candidates) {
      const gap = item.center.distanceTo(last) - item.size * 0.5
      if (gap < 40 && frustum.intersectsSphere(bounds.set(item.center, item.size * 0.55)))
        front.set(item, gap)
    }
    candidates.sort((a, b) => {
      const ga = front.get(a),
        gb = front.get(b)
      if (ga === undefined || gb === undefined)
        return ga !== undefined ? -1 : gb !== undefined ? 1 : b.priority - a.priority
      return ga - gb
    })
    let remaining = 65000 - floor
    for (const item of candidates) {
      const { near, middle, far, current } = item
      const threshold = middle === far ? 0.003 : 0.072
      const detail =
        item.priority > threshold * (current === near ? 0.84 : 1) &&
        near.triangles - far.triangles <= remaining
          ? near
          : middle
      const next = detail.triangles - far.triangles <= remaining ? detail : far
      remaining -= next.triangles - far.triangles
      if (current !== next) {
        item.current = next
        dirty = true
      }
    }
    if (!dirty) return
    for (const { mesh } of levels) mesh.count = 0
    for (const item of items) {
      const mesh = item.current.mesh
      mesh.setMatrixAt(mesh.count, item.matrix)
      mesh.setColorAt(mesh.count++, item.tint)
    }
    for (const { mesh } of levels) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.boundingSphere = null
    }
  }
  return lod
}
