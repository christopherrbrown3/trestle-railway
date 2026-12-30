import {
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  LOD,
  Mesh,
  type MeshStandardMaterial,
  type Texture,
} from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { VillagePlacement } from '../index.ts'
import { halfTurn, Paints, rightAngle, sides, Workshop } from '../workshop.ts'

// Keep B6's two rooflines, window bands and lighted headhouse in silhouette.
function screenRoom(
  b: Workshop,
  width: number,
  depth: number,
  eave: number,
  rise: number,
  tower: boolean,
) {
  const w = width / 2,
    d = depth / 2
  const sheet = tower ? 0xb78063 : 0xb7ad98
  const frame = 0x503c31
  const windows = (y: number, span: number) => {
    b.trim('metal', frame, 0, y, 0.04, span + 0.18, 1.36, 0.11)
    b.trim('matt', 0x2c3230, 0, y, 0.1, span, 1.15, 0.02)
    b.trim('metal', frame, 0, y, 0.13, span, 0.065, 0.06)
  }
  b.box('metal', sheet, 0, (eave + 8.9) / 2, 0, width, eave - 8.9, depth)
  for (const s of sides) {
    b.beam(
      'metal',
      0x484039,
      [0, eave + rise, 0],
      [s * (w + 0.3), eave - (0.3 * rise) / w, 0],
      0.18,
      depth + 0.5,
    )
    b.at(0, 0, s * d, s < 0 ? halfTurn : 0, () => {
      b.face('metal', sheet, [-w, eave, 0], [w, eave, 0], [0, eave + rise, 0])
      if (!tower && s < 0) return
      windows(10.76, width - 1.14)
      if (tower) {
        windows(13.42, width - 1.14)
        b.trim('metal', frame, 0, 15.06, 0.06, 4.76, 1, 0.14)
      }
    })
    b.at(s * w, 0, 0, s * rightAngle, () => {
      windows(tower ? 14.5 : 10.74, depth - 2)
      if (tower && s < 0) windows(10.76, depth - 2)
    })
  }
}

// Same rail-top origin as B6. Keep both discharge gates above the loading
// road during a cold load and on a failed request.
export function tipple(b: Workshop) {
  for (const s of sides) {
    const z = 3.61 * s
    for (const x of [-5.55, 0, 5.55]) {
      b.box('lime', 0xcbb99f, x, -0.1, z, 1.18, 1.4, 1.22)
      b.box('metal', 0x3d332a, x, 0.69, z, 0.91, 0.2, 0.82)
      b.box('metal', 0x423833, x, 4.83, z, 0.16, 8.2, 0.44)
      for (const t of sides) b.box('metal', 0x7c5944, x, 4.83, z + t * 0.226, 0.51, 8.2, 0.076)
      for (const y of [1.05, 5.82, 8.51]) {
        b.box('metal', 0x986c50, x, y, z + s * 0.28, 0.81, 0.5, 0.08)
        for (const t of sides)
          b.box('metal', 0x6b4b39, x + t * 0.29, y, z + s * 0.339, 0.096, 0.096, 0.066)
      }
    }
    // Gate controller on the centre bent, with a hooded work light.
    b.box('metal', 0x514339, 0, 1.94, z + s * 0.4, 0.62, 0.86, 0.31)
    b.box('metal', 0xa78c6e, 0, 1.94, z + s * 0.56, 0.53, 0.75, 0.05)
    b.box('metal', 0x352e2b, 0, 2.4, z + s * 0.48, 0.8, 0.07, 0.55)
    b.box('metal', 0x3c3734, 0, 4.52, z + s * 0.51, 0.44, 0.1, 0.52)
    b.box('bulb', 0xffda9e, 0, 4.39, z + s * 0.6, 0.18, 0.21, 0.18)
    for (const y of [6.16, 8.75]) b.box('metal', 0x514137, 0, y, z, 11.9, 0.46, 0.38)
    for (const x of [-2.775, 2.775]) {
      for (const t of sides) {
        b.beam(
          'metal',
          0x85644d,
          [x - 2.68 * t, 1.05, z + t * 0.1],
          [x + 2.68 * t, 5.85, z + t * 0.1],
          0.21,
          0.13,
        )
        b.beam('metal', 0x704731, [x, 6.35, z], [x + 2.7 * t, 8.57, z], 0.18)
      }
      b.at(x, 3.45, z, 0, () => b.box('metal', 0x85634d, 0, 0, 0, 0.55, 0.55, 0.38), 0, Math.PI / 4)
    }
    b.box('metal', 0x413229, 5.55 * s, 8.75, 0, 0.38, 0.46, 7.36)
    b.box('bulb', 0xffda9e, 5.55 * s, 8.43, 0, 0.22, 0.26, 0.22)
    b.at(2.78 * s, 0, 0, 0, () => {
      b.box('matt', 0x38312b, 0, 6.13, 0, 1.72, 0.6, 1.48)
      for (const t of sides) {
        b.at(0, 0, 0, t < 0 ? halfTurn : 0, () => {
          b.face(
            'metal',
            0x776456,
            [-0.84, 6.4, 0.7],
            [0.84, 6.4, 0.7],
            [2.51, 8.92, 3.31],
            [-2.51, 8.92, 3.31],
          )
          b.face(
            'metal',
            0x776456,
            [0.84, 6.4, 0.7],
            [0.84, 6.4, -0.7],
            [2.51, 8.92, -3.31],
            [2.51, 8.92, 3.31],
          )
        })
      }
    })
  }
  b.at(-3.08, 0, 0.94, 0, () => screenRoom(b, 5.58, 8.8, 16.07, 1.56, true))
  b.at(2.76, 0, 0, rightAngle, () => screenRoom(b, 6.8, 6.24, 12.08, 1.21, false))
  b.box('metal', 0x756655, 2.56, 13.43, 0, 3.72, 0.94, 1.21)
  b.box('metal', 0x413934, 2.56, 13.97, 0, 4.11, 0.174, 1.58)
  b.beam('metal', 0x433832, [-0.4, 13, 4.54], [6.5, 9.2, 4.54], 0.28, 1.46)
  b.beam('metal', 0x655343, [-0.4, 14.6, 4.54], [6.6, 10.75, 4.54], 0.16, 2.15)
  for (let i = 0; i < 6; i++) {
    const x = i * 1.1,
      y = 12.78 - x * 0.55
    b.beam('metal', 0x805337, [x, y, 5.19], [x + 1.1, y + 1, 5.19], 0.16)
    b.box('metal', 0x684531, x + 1.1, y + 0.2, 5.19, 0.15, 1.6, 0.15)
  }
}

function release(root: Group) {
  const meshes = new Set<Mesh['geometry']>()
  const paints = new Set<MeshStandardMaterial>()
  const maps = new Set<Texture>()
  root.traverse((m) => {
    if (!(m instanceof Mesh)) return
    meshes.add(m.geometry)
    paints.add(m.material)
    if (m.material.map) maps.add(m.material.map)
    if (m.material.emissiveMap) maps.add(m.material.emissiveMap)
  })
  for (const g of meshes) g.dispose()
  for (const m of paints) m.dispose()
  for (const t of maps) {
    t.dispose()
    if (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) t.image.close()
  }
}

// One promise across overlapping table edits. Clones share all buffers and
// the embedded atlas. Only the Glow finish depends on a village's clock.
type Source = { ready: Promise<Group>; users: number }
const sources = new WeakMap<GLTFLoader, Source>()

/**
 * A black glow leaves the painted finish as it was, and gives it the same shader program as
 * the lamps.
 */
function unlit(scene: Group) {
  scene.traverse((item) => {
    if (!(item instanceof Mesh)) return
    const paint = item.material as MeshStandardMaterial
    if (paint.name === 'Satin') paint.emissiveMap = paint.map
  })
  return scene
}

/**
 * The file pads its vertex colours with an alpha that is always one. Reading only the colour
 * lets the tipple draw with the village's own shader programs.
 */
function opaque(scene: Group) {
  scene.traverse((item) => {
    if (!(item instanceof Mesh)) return
    const { color } = item.geometry.attributes
    if (color?.itemSize !== 4 || color instanceof InterleavedBufferAttribute) return
    const rows = new InterleavedBuffer(color.array, 4)
    item.geometry.setAttribute('color', new InterleavedBufferAttribute(rows, 3, 0, color.normalized))
  })
  return scene
}

function loadTipple(loader: GLTFLoader) {
  let source = sources.get(loader)
  if (!source) {
    const url = `${import.meta.env?.BASE_URL ?? './'}village/tipple.glb`
    const ready = loader.loadAsync(url).then(({ scene }) => unlit(opaque(scene)))
    source = { ready, users: 0 }
    sources.set(loader, source)
    ready.catch(() => sources.delete(loader))
  }
  source.users++
  return source
}

export function mountTipples(root: Group, pieces: VillagePlacement[], loader: GLTFLoader) {
  const temporary = new Group()
  const b = new Workshop(false)
  const paints = new Paints()
  for (const { x, y, z, yaw = 0, scale = 1, seed = 1 } of pieces) {
    b.reseed(seed)
    b.at(x, y, z, yaw, () => tipple(b), 0, 0, scale)
  }
  const batch = b.finish()
  b.mount(temporary, paints, batch)
  root.add(temporary)
  const clear = () => {
    temporary.removeFromParent()
    temporary.clear()
    for (const g of batch.values()) g.dispose()
    batch.clear()
    paints.dispose()
  }
  const source = loadTipple(loader)
  let disposed = false
  let lamp: MeshStandardMaterial | undefined
  let light = 0
  const models = new Group()
  const ready = source.ready
    .then((scene) => {
      if (disposed) return
      for (const { x, y, z, yaw = 0, scale = 1 } of pieces) {
        const model = new LOD()
        model.name = 'Tipple'
        model.position.set(x, y, z)
        model.rotation.y = yaw
        model.scale.setScalar(scale)
        for (const level of ['Mid', 'Far']) {
          const group = new Group()
          for (const finish of ['Satin', 'Glow']) {
            const mesh = scene.getObjectByName(`Tipple_${finish}_${level}`) as Mesh
            const part = mesh.clone()
            part.castShadow = part.receiveShadow = true
            if (finish === 'Glow') {
              lamp ??= (part.material as MeshStandardMaterial).clone()
              lamp.emissiveIntensity = light
              part.material = lamp
            }
            group.add(part)
          }
          model.addLevel(group, level === 'Mid' ? 0 : 160 * scale, 0.1)
        }
        models.add(model)
      }
      clear()
      root.add(models)
    })
    .catch(async (error) => {
      if (!disposed) console.warn('Coal tipple unavailable', error)
      await Promise.all(paints.pending)
    })
  return {
    ready,
    setNight(blend: number) {
      paints.setNight(blend)
      light = Math.max(0, Math.min(1, (blend - 0.25) / 0.75)) * 27
      if (lamp) lamp.emissiveIntensity = light
    },
    dispose() {
      if (disposed) return
      disposed = true
      clear()
      models.removeFromParent()
      models.clear()
      lamp?.dispose()
      if (--source.users === 0) {
        source.ready.then(
          (scene) => {
            if (source.users || sources.get(loader) !== source) return
            sources.delete(loader)
            release(scene)
          },
          () => {},
        )
      }
    },
  }
}
