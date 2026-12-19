import type { Workshop } from '../workshop.ts'

/** A plain block for the company store that fills its footprint until K2 models it. */
export function store(b: Workshop) {
  b.box('matt', 0x9a8a6a, 0, 3.2, 0, 12, 6.4, 16)
  b.box('matt', 0x4f4a44, 0, 7.2, 0, 12, 1.6, 16)
}
