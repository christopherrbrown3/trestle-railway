import {
  type BufferGeometry,
  type Camera,
  Color,
  Frustum,
  Group,
  InstancedMesh,
  LOD,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Quaternion,
  Sphere,
  type Texture,
  Vector3,
} from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { VillagePlacement } from '../index.ts'
import { traveler } from '../props.ts'
import { Paints, Workshop } from '../workshop.ts'
import { type Folk, folkOf } from './folk.ts'

// Six townspeople modelled in Blender (tools/scenery/people) stand wherever an Appalachian
// layout has a traveller. They share one file, one sheet and one material, and everyone drawn
// as the same person at the same level is one draw.

const LEVELS = ['Full', 'Mid', 'Far'] as const
type Level = (typeof LEVELS)[number]
/** Device pixels per metre from which a person shows each level. Below the last nobody does. */
export const DENSITY = { Full: 40, Mid: 10, Far: 1.6 } as const
/** Someone moves finer at this many times a threshold, and coarser at the threshold over it. */
const HYSTERESIS = 1.1

const nameOf = (who: Folk, level: Level) => `${who[0].toUpperCase()}${who.slice(1)}_${level}`

// Tables that overlap during an edit share the file, and the last one to leave frees it.
type Source = { file: Promise<Group>; users: number }
const sources = new WeakMap<GLTFLoader, Source>()

function acquire(loader: GLTFLoader) {
  let source = sources.get(loader)
  if (!source) {
    const url = `${import.meta.env?.BASE_URL ?? './'}village/people.glb`
    source = { file: loader.loadAsync(url).then(({ scene }) => scene), users: 0 }
    sources.set(loader, source)
    source.file.catch(() => sources.delete(loader))
  }
  source.users++
  return source
}

function leave(loader: GLTFLoader, source: Source) {
  if (--source.users > 0) return
  source.file.then(
    (scene) => {
      if (source.users) return
      if (sources.get(loader) === source) sources.delete(loader)
      const maps = new Set<Texture>()
      scene.traverse((m) => {
        if (!(m instanceof Mesh)) return
        m.geometry.dispose()
        if (m.material.map) maps.add(m.material.map)
        m.material.dispose()
      })
      for (const map of maps) {
        map.dispose()
        if (typeof ImageBitmap !== 'undefined' && map.image instanceof ImageBitmap) map.image.close()
      }
    },
    () => {},
  )
}

type Person = {
  who: Folk
  matrix: Matrix4
  center: Vector3
  radius: number
  tone: Color
  level?: Level
}

export function mountPeople(
  root: Group,
  places: VillagePlacement[],
  loader: GLTFLoader,
  paints: Paints,
) {
  // Soft contact on the ground stays for good. The plain figures of the Alpine layouts stand in
  // until the models arrive, or for good if they never do.
  const ground = new Group()
  const temporary = new Group()
  const plain = new Paints()
  const decals = new Workshop(false)
  const standIns = new Workshop(false)
  for (const { x, y, z, yaw = 0, scale = 1, seed = 1 } of places) {
    decals.at(x, y, z, yaw, () => decals.spot(0, 0.02, 0.95, 0.8), 0, 0, scale)
    standIns.reseed(seed)
    standIns.at(x, y, z, yaw, () => traveler(standIns), 0, 0, scale)
  }
  const marks = decals.finish()
  const blocks = standIns.finish()
  decals.mount(ground, paints, marks)
  standIns.mount(temporary, plain, blocks)
  root.add(ground, temporary)
  const clear = () => {
    temporary.removeFromParent()
    temporary.clear()
    for (const g of blocks.values()) g.dispose()
    blocks.clear()
    plain.dispose()
  }

  const source = acquire(loader)
  const lod = new LOD()
  lod.name = 'People'
  const batches = new Map<string, InstancedMesh>()
  const people: Person[] = []
  let disposed = false
  let pixels = 0
  let allowed = false

  const place = () => {
    for (const mesh of batches.values()) mesh.count = 0
    for (const { who, level, matrix, tone } of people) {
      const mesh = level && batches.get(nameOf(who, level))
      if (!mesh) continue
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.setColorAt(mesh.count++, tone)
    }
    for (const mesh of batches.values()) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.boundingSphere = null
    }
  }

  const frustum = new Frustum()
  const clip = new Matrix4()
  const bounds = new Sphere()
  // Three asks a level-of-detail group to choose before each picture and its shadows.
  lod.update = (camera: Camera) => {
    const p = camera.projectionMatrix.elements
    // The mirrored camera of the water keeps the picks of the picture it belongs to.
    if (p[2] || p[6]) return
    frustum.setFromProjectionMatrix(
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const scale = (p[5] * (pixels || 1000)) / 2
    let moved = false
    for (const person of people) {
      const { center, radius, level } = person
      const near = scale / Math.max(0.5, camera.position.distanceTo(center))
      // Someone just out of the picture may still throw a shadow into it.
      const seen = frustum.intersectsSphere(bounds.set(center, radius + 4))
      const rank = level ? LEVELS.indexOf(level) : LEVELS.length
      const next = LEVELS.find(
        (each, i) =>
          seen &&
          (each !== 'Full' || allowed) &&
          near >= (rank <= i ? DENSITY[each] / HYSTERESIS : DENSITY[each] * HYSTERESIS),
      )
      if (next === level) continue
      person.level = next
      moved = true
    }
    if (moved) place()
  }

  const ready = source.file
    .then((scene) => {
      if (disposed) return
      scene.updateMatrixWorld(true)
      const at = new Vector3()
      const turn = new Quaternion()
      const up = new Vector3(0, 1, 0)
      for (const { x, y, z, yaw = 0, scale = 1, seed = 1 } of places) {
        const who = folkOf(seed)
        const mesh = scene.getObjectByName(nameOf(who, 'Mid'))
        if (!(mesh instanceof Mesh)) throw new Error(`The people file has no ${who}`)
        // Nobody is quite as tall as the next, or lit by quite the same washing.
        const vary = Math.floor(Math.abs(seed) / 6)
        const height = scale * (0.97 + 0.012 * (vary % 6))
        const matrix = new Matrix4()
          .compose(
            at.set(x, y, z),
            turn.setFromAxisAngle(up, yaw),
            new Vector3(height, height, height),
          )
          // The file keeps its positions as whole numbers, and the node says how large they are.
          .multiply(mesh.matrixWorld)
        const { geometry } = mesh as Mesh<BufferGeometry>
        if (!geometry.boundingSphere) geometry.computeBoundingSphere()
        const sphere = (geometry.boundingSphere as Sphere).clone().applyMatrix4(matrix)
        const light = 0.93 + 0.035 * ((vary * 5) % 5)
        people.push({
          who,
          matrix,
          center: sphere.center,
          radius: sphere.radius,
          tone: new Color(light, light, light),
        })
      }
      for (const who of new Set(people.map((person) => person.who)))
        for (const level of LEVELS) {
          const name = nameOf(who, level)
          const mesh = scene.getObjectByName(name)
          if (!(mesh instanceof Mesh)) throw new Error(`The people file has no ${name}`)
          const { geometry, material } = mesh as Mesh<BufferGeometry, MeshStandardMaterial>
          const copies = new InstancedMesh(
            geometry,
            material,
            people.filter((person) => person.who === who).length,
          )
          copies.name = name
          copies.castShadow = level !== 'Far'
          copies.receiveShadow = true
          copies.count = 0
          copies.visible = false
          batches.set(name, copies)
        }
      for (const mesh of batches.values()) lod.add(mesh)
      clear()
      root.add(lod)
    })
    .catch(async (error) => {
      if (!disposed) console.warn('Townspeople unavailable', error)
      await Promise.all(plain.pending)
    })

  return {
    ready,
    /** Once a picture: the height of the drawing buffer, and whether close detail is allowed. */
    setDetail(height: number, full: boolean) {
      pixels = height
      allowed = full
    },
    dispose() {
      if (disposed) return
      disposed = true
      clear()
      for (const g of marks.values()) g.dispose()
      ground.removeFromParent()
      ground.clear()
      lod.removeFromParent()
      for (const mesh of batches.values()) mesh.dispose()
      lod.clear()
      batches.clear()
      leave(loader, source)
    },
  }
}
