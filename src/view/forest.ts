import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  MeshLambertMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector2,
  type Vector3,
} from 'three'
import { type Field, surfaceY } from '../world/field.ts'
import { clamp, cos, max, noise, PI, random, sin, smooth } from '../world/math.ts'
import type { Maps } from './materials.ts'
import { Batch, material, Surface, v, Y } from './parts.ts'
import { woodlandKind } from './planting.ts'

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

// An edit can put a new forest on the table before releasing the old one. Keep the
// canvas for reuse but free its GPU copy as soon as the last material goes away.
const users = { fir: 0, leaf: 0, grass: 0 }
function foliage(maps: ReturnType<typeof canopyTextures>, kind: keyof typeof maps) {
  const m = new MeshLambertMaterial({
    map: maps[kind],
    side: DoubleSide,
    vertexColors: true,
    alphaTest: kind === 'grass' ? 0.45 : 0.34,
  })
  users[kind]++
  const release = () => {
    m.removeEventListener('dispose', release)
    if (!--users[kind]) maps[kind].dispose()
  }
  m.addEventListener('dispose', release)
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
  let alpinePieces = false
  for (const piece of field.layout.pieces) {
    const { x, z, seed, yaw, scale, kind } = piece
    // The Appalachian woods are modelled trees, which woodland.ts stands on the table.
    if (woodlandKind(kind, field.layout.land === 'appalachian')) continue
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
  if (!alpinePieces) return root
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
