import type { Workshop } from '../workshop.ts'

/** A plain block for the clapboard church that fills its footprint until K2 models it. */
export function chapel(b: Workshop) {
  b.box('matt', 0xe8e2d4, 0, 6.4, 0, 9, 12.8, 15)
  b.box('matt', 0x5d6461, 0, 14.4, 0, 9, 3.2, 15)
}
