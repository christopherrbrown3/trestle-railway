import type { Workshop } from '../workshop.ts'

/** A plain block for the brick station that fills its footprint until K3 models it. */
export function depot(b: Workshop) {
  b.box('matt', 0x8a4a36, 0, 3.2, 0, 36, 6.4, 11)
  b.box('matt', 0x3e3a36, 0, 7.2, 0, 36, 1.6, 11)
}
