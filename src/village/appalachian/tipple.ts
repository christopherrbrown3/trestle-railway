import { Group, LOD, Mesh, type MeshStandardMaterial, type Texture } from 'three'
import type { VillagePlacement } from '../index.ts'
import { Paints, sides, Workshop } from '../workshop.ts'

// Same rail-top origin as B6. Keep the loading road open during a cold
// load and on a failed request, including the two concrete sill beams.
export function tipple(b: Workshop) {
  for (const s of sides) {
    const z = 3.61 * s
    for (const x of [-5.55, 0, 5.55]) {
      b.box('matt', 0x9e968b, x, -0.1, z, 1.18, 1.4, 1.22)
      b.box('metal', 0x584a41, x, 4.72, z, 0.48, 8.24, 0.51)
    }
    for (const x of [-2.775, 2.775]) {
      b.beam('metal', 0x634d3e, [x - 2.72, 0.82, z], [x + 2.72, 8.21, z], 0.23)
      b.beam('metal', 0x634d3e, [x + 2.72, 0.82, z], [x - 2.72, 8.21, z], 0.23)
    }
    b.box('matt', 0x403a35, 2.8 * s, 7.36, 0, 3.2, 3.06, 3.64)
  }
  b.box('matt', 0x675a50, 0, 10.58, 0, 12.63, 4.21, 9.34)
  b.box('metal', 0x383431, 0, 12.805, 0, 13.01, 0.267, 9.62)
  b.box('matt', 0x635347, -1.693, 15.04, -0.21, 6.88, 4.42, 5.59)
  b.box('metal', 0x393636, -1.693, 17.314, -0.21, 7.28, 0.214, 5.91)
  b.beam('matt', 0x584e43, [-4.4, 15.2, 4.9], [6.26, 9.52, 4.9], 1.38, 1.24)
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
  for (const t of maps) t.dispose()
}

// One promise across overlapping table edits. Clones share all buffers and
// the embedded atlas. Only the Glow finish depends on a village's clock.
type Load = () => Promise<Group>
type Source = { ready: Promise<Group>; users: number }
const sources = new Map<Load, Source>()

export function mountTipples(root: Group, pieces: VillagePlacement[], load: Load) {
  const temporary = new Group()
  const b = new Workshop(false)
  const paints = new Paints()
  for (const { x, y, z, yaw = 0, scale = 1 } of pieces)
    b.at(x, y, z, yaw, () => tipple(b), 0, 0, scale)
  const batch = b.finish()
  b.mount(temporary, paints, batch)
  root.add(temporary)
  const clear = () => {
    temporary.removeFromParent()
    for (const g of batch.values()) g.dispose()
    batch.clear()
    paints.dispose()
  }
  let source = sources.get(load)
  if (!source) {
    source = { ready: load(), users: 0 }
    sources.set(load, source)
  }
  source.users++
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
    .catch((error) => {
      if (!disposed) console.warn('Coal tipple unavailable', error)
    })
  return {
    ready,
    setNight(blend: number) {
      light = Math.max(0, Math.min(1, (blend - 0.25) / 0.75)) * 27
      if (lamp) lamp.emissiveIntensity = light
    },
    dispose() {
      if (disposed) return
      disposed = true
      clear()
      models.removeFromParent()
      lamp?.dispose()
      if (--source.users === 0) {
        sources.delete(load)
        source.ready.then(release, () => {})
      }
    },
  }
}
