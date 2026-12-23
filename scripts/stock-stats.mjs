// Reports every stock file against the section 2.7 budgets of the expansion plan, so
// the Blender lane and the producer read the same numbers: triangles, draw calls,
// materials, maps and file bytes per level, plus the silhouette check of 2.7.1. The
// budgets come from the rig tables in test/fixtures/rig.ts, the same tables the rig
// test reads. Exits non-zero when a file is over any budget. Run it from the
// repository root:
//
//   node scripts/stock-stats.mjs

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { RIG } from '../test/fixtures/rig.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const shelf = join(root, 'public', 'stock')
const KiB = 1024
const MiB = KiB * 1024

/** Read a glTF 2.0 binary: header, aligned chunk walk and the JSON document. */
function glbJson(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a glb file')
  if (bytes.readUInt32LE(4) !== 2) throw new Error('the glb is not version 2')
  if (bytes.readUInt32LE(8) !== bytes.length)
    throw new Error('the glb header length does not match the file size')
  if (bytes.toString('ascii', 16, 20) !== 'JSON') throw new Error('the first glb chunk is not JSON')
  const jsonLength = bytes.readUInt32LE(12)
  if (20 + jsonLength > bytes.length) throw new Error('the JSON chunk runs past the file end')
  return JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength))
}

function levelOf(name) {
  if (name.endsWith('_Mid')) return 'middle'
  if (name.endsWith('_Far')) return 'far'
  return 'full'
}

/** The material cap of section 2.5: 12 for the Northern, 8 for the hopper, else 11. */
function materialCap(kind) {
  if (kind === 'northern') return 12
  if (kind === 'hopper' || kind === 'emptyhopper') return 8
  return 11
}

/** What one file carries: rows per level, the materials, the maps and the bounds. */
function read(path, name) {
  const bytes = readFileSync(path)
  const json = glbJson(bytes)
  const levels = new Map()
  const bounds = new Map()
  const places = new Map()
  for (const node of json.nodes ?? []) {
    if (node.mesh === undefined) {
      places.set(node.name, node.translation ?? [0, 0, 0])
      continue
    }
    const level = levelOf(node.name)
    const row = levels.get(level) ?? { triangles: 0, drawCalls: 0 }
    row.drawCalls++
    levels.set(level, row)
    const mesh = json.meshes[node.mesh]
    for (const primitive of mesh.primitives) {
      row.triangles += (json.accessors[primitive.indices]?.count ?? 0) / 3
      // The packing of section 2.7.5 leaves every mesh node without a transform, so
      // the POSITION accessor bounds read as vehicle coordinates.
      const accessor = json.accessors[primitive.attributes.POSITION]
      if (!accessor?.min) continue
      const part = node.name.split('_')[0]
      const box = bounds.get(`${part}/${level}`) ?? {
        min: [Infinity, Infinity, Infinity],
        max: [-Infinity, -Infinity, -Infinity],
      }
      for (let axis = 0; axis < 3; axis++) {
        box.min[axis] = Math.min(box.min[axis], accessor.min[axis])
        box.max[axis] = Math.max(box.max[axis], accessor.max[axis])
      }
      bounds.set(`${part}/${level}`, box)
    }
  }
  const maps = (json.images ?? []).reduce(
    (sum, image) => sum + (json.bufferViews?.[image.bufferView]?.byteLength ?? 0),
    0,
  )
  return {
    name,
    bytes: bytes.length,
    levels,
    materials: (json.materials ?? []).length,
    mapCount: (json.images ?? []).length,
    maps,
    bounds,
    places,
  }
}

/**
 * The full level's bounds of a part, to hold a coarser level against. Where that level has
 * no mesh on a truck's axles, its wheelsets ride on the truck, so the full truck is measured
 * together with its wheelsets.
 */
function fullBounds(full, base, part, level, axles) {
  const own = full.bounds.get(`${part}/full`)
  if (!own) return undefined
  const box = { min: [...own.min], max: [...own.max] }
  for (const { name, under } of axles) {
    const wheels = full.bounds.get(`${name}/full`)
    if (under !== part || !wheels || base.bounds.has(`${name}/${level}`)) continue
    const at = base.places.get(name) ?? [0, 0, 0]
    for (let axis = 0; axis < 3; axis++) {
      box.min[axis] = Math.min(box.min[axis], wheels.min[axis] + at[axis])
      box.max[axis] = Math.max(box.max[axis], wheels.max[axis] + at[axis])
    }
  }
  return box
}

const mib = (bytes) => (bytes / MiB).toFixed(2)
const num = (value) => value.toLocaleString('en-US')

let over = 0
const lines = ['stock-stats: public/stock against the section 2.7 budgets']
const files = readdirSync(shelf).sort()
for (const name of files) {
  if (!name.endsWith('.glb')) continue
  // The split-file convention of section 2.7.1: <id>.glb and <id>-detail.glb both
  // map to <id>.
  const kind = name.replace(/\.glb$/, '').replace(/-detail$/, '')
  const rig = RIG[kind]
  if (!rig) {
    lines.push(`${name}: not a vehicle the rig tables know`)
    over++
    continue
  }
  const detail = name.endsWith('-detail.glb')
  const file = read(join(shelf, name), name)
  // A base file whose meshes carry no level suffix and that has no detail file is
  // one level used at every distance, section 2.7.1.
  const single = !detail && [...file.levels.keys()].every((level) => level === 'full')
  lines.push(`${kind}${detail ? ' (detail)' : ''}`)
  for (const [level, row] of file.levels) {
    const budget = rig.budgets?.[level]
    const head = `  ${file.name.padEnd(26)} ${level.padEnd(7)}`
    if (single || !budget) {
      lines.push(`${head} ${num(row.triangles)} triangles, ${num(row.drawCalls)} draw calls`)
      continue
    }
    const ok = row.triangles <= budget.triangles && row.drawCalls <= budget.drawCalls
    if (!ok) over++
    lines.push(
      `${head} ${num(row.triangles)}/${num(budget.triangles)} triangles, ` +
        `${num(row.drawCalls)}/${num(budget.drawCalls)} draw calls ${ok ? 'ok' : 'OVER'}`,
    )
  }
  const cap = materialCap(kind)
  const materials = file.materials <= cap
  if (!materials) over++
  lines.push(
    `  ${file.materials}/${cap} materials, ${file.mapCount} maps (${mib(file.maps)} MiB), ` +
      `${mib(file.bytes)} MiB${materials ? '' : ' OVER'}`,
  )
  const bytes = rig.bytes
  if (bytes) {
    const capMiB = detail ? bytes.detail : bytes.base
    const ok = file.bytes <= capMiB * MiB
    if (!ok) over++
    lines.push(
      `  ${detail ? 'detail' : 'base'} ${mib(file.bytes)}/${capMiB.toFixed(2)} MiB${ok ? '' : ' OVER'}`,
    )
  }
  if (file.bytes > 6 * MiB) {
    lines.push(`  ${file.name} is over the 6 MiB single-file cap OVER`)
    over++
  }
  // The silhouette check of section 2.7.1: the middle level stays within 2 cm of
  // the full level's silhouette and the far level within 10 cm, per pivot.
  const detailPath = join(shelf, `${kind}-detail.glb`)
  const basePath = join(shelf, `${kind}.glb`)
  if (existsSync(detailPath) || detail) {
    if (!existsSync(basePath)) {
      lines.push(`  ${name} has no base file to repeat`)
      over++
      continue
    }
    const base = read(basePath, `${kind}.glb`)
    const full = detail ? file : read(detailPath, `${kind}-detail.glb`)
    for (const [level, tolerance] of [
      ['middle', 0.02],
      ['far', 0.1],
    ]) {
      let worst = 0
      let worstPart = ''
      for (const [key, box] of base.bounds) {
        const [part, baseLevel] = key.split('/')
        if (baseLevel !== level) continue
        const reference = fullBounds(full, base, part, level, rig.axles)
        if (!reference) continue
        for (let axis = 0; axis < 3; axis++) {
          const deviation = Math.max(
            Math.abs(box.min[axis] - reference.min[axis]),
            Math.abs(box.max[axis] - reference.max[axis]),
          )
          if (deviation > worst) {
            worst = deviation
            worstPart = part
          }
        }
      }
      if (worst > tolerance) over++
      lines.push(
        `  silhouette ${level}: worst ${worst.toFixed(3)} m at ${worstPart || 'nothing'} ` +
          `(cap ${tolerance.toFixed(3)} m)${worst > tolerance ? ' OVER' : ''}`,
      )
    }
  }
}
console.log(lines.join('\n'))
process.exit(over ? 1 : 0)
