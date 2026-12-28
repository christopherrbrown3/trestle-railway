import { type Material, Matrix4, type Object3D, Quaternion, Vector3 } from 'three'
import type { Alignment, Field } from '../world/field.ts'
import { Bedrock, rockface } from './bedrock.ts'
import type { Mouths } from './engineering.ts'
import type { topography } from './landscape.ts'
import type { Maps } from './materials.ts'
import { release } from './parts.ts'
import { Riverbed, standing } from './riverbed.ts'
import { type Kit, loadKit, Scatter } from './scatter.ts'
import { type Air, undergrowth } from './undergrowth.ts'
import { Ways } from './ways.ts'

/** Sandstone portals at the mouths of the tunnels, facing out of the hill. */
function portals({ frames }: Mouths, kit: Kit, material: Material) {
  const still = new Vector3(),
    one = new Vector3(1, 1, 1),
    turn = new Quaternion(),
    basis = new Matrix4()
  return new Scatter('Portals', {
    kit,
    material,
    cell: 128,
    reach: 900,
    near: [38, 130],
    room: [2, 2, 2],
    shadows: 2,
    order: 1,
    lay(x, z, size, heap) {
      for (const { origin, side, up, ahead } of frames) {
        if (origin.x < x || origin.x >= x + size || origin.z < z || origin.z >= z + size) continue
        turn.setFromRotationMatrix(basis.makeBasis(side, up, ahead.clone().negate()))
        heap.put(0, origin, turn, one, 900, still, 11)
      }
    },
  })
}

/**
 * What Blender models add to the bare ground of Appalachian land: sandstone on the steep faces,
 * stone at their feet and in the river, a portal at each tunnel mouth, and everything that grows
 * below the shrubs. It belongs to the earth it lies on and is built with it. The kits load beside the
 * table's other models. Should one fail to arrive, the land stands without it, and the tunnels
 * keep their coded masonry.
 */
export class Dressing {
  /** Settles once the kits are laid, or have failed. It never rejects. */
  readonly ready: Promise<void>
  private readonly laid: Scatter[] = []
  private readonly air: Air = { seconds: { value: 0 }, lines: { value: 1000 } }
  private field: Field
  /** Where the ledges of this ground are cut. The cameras look round the same blocks. */
  readonly ledges?: Bedrock
  constructor(
    field: Field,
    graph: Alignment,
    earth: ReturnType<typeof topography>,
    built: Object3D,
    maps: Maps,
  ) {
    this.field = field
    const { group, laid } = earth
    const add = (scatter: Scatter) => {
      this.laid.push(scatter)
      group.add(scatter)
    }
    const kits: Promise<void>[] = []
    if (laid) {
      const ways = new Ways(field, graph)
      const rock = new Bedrock(field, ways)
      this.ledges = rock
      const bed = new Riverbed(field, ways)
      kits.push(
        loadKit('rock').then((kit) => {
          add(rockface(rock, bed, kit, laid))
          earth.strew(standing(bed, kit))
        }),
        loadKit('undergrowth').then((kit) =>
          add(undergrowth(() => this.field, earth, rock, ways, kit, maps, this.air)),
        ),
      )
      const mouths = built.userData.mouths as Mouths | undefined
      if (mouths)
        kits.push(
          loadKit('portal').then((kit) => {
            add(portals(mouths, kit, laid))
            release(mouths.masonry)
          }),
        )
    }
    this.ready = Promise.allSettled(kits).then((all) => {
      for (const kit of all)
        if (kit.status === 'rejected') console.warn('Scenery kit missing:', kit.reason)
    })
  }
  /** The planting, lanes or buildings have changed on the same ground. */
  follow(field: Field) {
    this.field = field
  }
  /**
   * The time that sways the grass and the height of the picture in pixels. A lower `detail`
   * draws smaller circles round the camera, for phones.
   */
  frame(seconds: number, lines: number, detail: number) {
    this.air.seconds.value = seconds
    this.air.lines.value = lines
    for (const scatter of this.laid) scatter.detail = detail
  }
}
