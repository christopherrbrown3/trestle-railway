import type { Workshop } from '../workshop.ts'

/** A plain block for the company house that fills its footprint until K2 models it. */
export function camphouse(b: Workshop) {
  b.box('matt', 0xc9b48a, 0, 2.6, 0, 8, 5.2, 7)
  b.box('matt', 0x5d4b3c, 0, 5.85, 0, 8, 1.3, 7)
}
