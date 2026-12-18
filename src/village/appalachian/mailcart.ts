import type { Workshop } from '../workshop.ts'

/** A plain block for the mail cart that fills its footprint until K4 models it. */
export function mailcart(b: Workshop) {
  b.box('matt', 0x6f2a20, 0, 0.65, 0, 2.4, 1.3, 1.2)
}
