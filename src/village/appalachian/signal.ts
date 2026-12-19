import type { Workshop } from '../workshop.ts'

/** A plain block for the signal that fills its footprint until K4 models it. */
export function signal(b: Workshop) {
  b.box('matt', 0x2f3133, 0, 3, 0, 0.8, 6, 0.8)
}
