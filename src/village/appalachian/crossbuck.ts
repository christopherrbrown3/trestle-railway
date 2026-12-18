import type { Workshop } from '../workshop.ts'

/** A plain block for the crossing sign that fills its footprint until K4 models it. */
export function crossbuck(b: Workshop) {
  b.box('matt', 0xe8e2d4, 0, 1.9, 0, 1.5, 3.8, 0.3)
}
