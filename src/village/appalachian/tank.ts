import type { Workshop } from '../workshop.ts'

/** A plain block for the water tank that fills its footprint until K4 models it. */
export function tank(b: Workshop) {
  b.box('matt', 0x5d4b3c, 0, 6, 0, 8, 12, 8)
}
