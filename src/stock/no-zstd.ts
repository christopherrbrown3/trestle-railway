/**
 * Stands in for three's zstddec in the build (vite.config.ts). KTX2Loader calls it only for a
 * KTX2 file that is not a Basis map, and the app ships none: the BasisU transcoder unpacks the
 * Zstandard inside its own maps. test/decoders.test.ts holds every shipped map to that.
 */
export class ZSTDDecoder {
  async init(): Promise<void> {}

  decode(): Uint8Array {
    throw new Error('This build reads Zstandard only inside Basis maps')
  }
}
