import { Group, type Mesh } from 'three'
import { church } from './church.ts'
import { chalet, inn, shed } from './houses.ts'
import { bench, fence, lamp, luggage, traveler } from './props.ts'
import { platform, station } from './station.ts'
import { van } from './van.ts'
import { Paints, Workshop } from './workshop.ts'

const models = {
  van,
  church,
  chalet,
  inn,
  shed,
  station,
  platform,
  bench,
  fence,
  lamp,
  luggage,
  traveler,
}
export type VillageKind = keyof typeof models
export type VillagePlacement = {
  kind: VillageKind
  x: number
  y: number
  z: number
  yaw?: number
  scale?: number
  seed?: number
}

export const villageFootprints = {
  van: { width: 4.4, depth: 1.9, height: 2.1 },
  church: { width: 11, depth: 16, height: 25 },
  chalet: { width: 10, depth: 8, height: 9.3 },
  inn: { width: 14, depth: 10, height: 12.6 },
  shed: { width: 7, depth: 5, height: 4.6 },
  station: { width: 20.4, depth: 13.8, height: 11 },
  platform: { width: 12, depth: 5, height: 0.4 },
  bench: { width: 2, depth: 0.7, height: 1 },
  traveler: { width: 1, depth: 0.7, height: 1.8 },
  luggage: { width: 1.2, depth: 0.8, height: 0.5 },
  lamp: { width: 0.55, depth: 1.15, height: 3.8 },
  fence: { width: 4, depth: 0.4, height: 1.2 },
} as const satisfies Record<VillageKind, { width: number; depth: number; height: number }>

export function createVillage(placements: readonly VillagePlacement[], winter = false) {
  const root = new Group()
  root.name = winter ? 'Wintertal' : 'Lichtensee'
  const paints = new Paints()
  const b = new Workshop(winter)
  // Spatial batches keep unseen neighbourhoods cullable while sharing materials across the scene.
  const blocks = new Map<string, VillagePlacement[]>()
  for (const p of placements) {
    const key = `${Math.round(p.x / 128)},${Math.round(p.z / 128)}`
    let block = blocks.get(key)
    if (!block) {
      block = []
      blocks.set(key, block)
    }
    block.push(p)
  }
  for (const block of blocks.values()) {
    for (const { kind, x, y, z, yaw = 0, seed = 1, scale = 1 } of block) {
      b.reseed(seed)
      b.at(x, y, z, yaw, () => models[kind](b), 0, 0, scale)
    }
    b.flush(root, paints)
  }
  return {
    root,
    ready: Promise.all(paints.pending).then(() => {}),
    setNight: (blend: number) => paints.setNight(blend),
    dispose() {
      root.removeFromParent()
      for (const mesh of root.children) (mesh as Mesh).geometry.dispose()
      root.clear()
      paints.dispose()
    },
  }
}
