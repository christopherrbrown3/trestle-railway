import type { Workshop } from '../workshop.ts'

/** A plain block for the coal tipple that fills its footprint until K3 models it. */
export function tipple(b: Workshop) {
  b.box('matt', 0x4a3f36, 0, 7.2, 0, 14, 14.4, 12)
  b.box('matt', 0x2b2826, 0, 16.2, 0, 14, 3.6, 12)
}
