import type { WebGLRenderer } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// One GLTF loader for the whole app, stock and scenery alike (plan 2.7.5). Today's GLBs parse
// as they always have. A packed file, with meshopt geometry or KTX2 maps, first brings in the
// decoders: a separate script, fetched from the site's own origin the first time a layout
// shows one, so a layout of today's trains never downloads or compiles them.

/** The extensions whose data needs a decoder before three can read it. */
const PACKED = ['EXT_meshopt_compression', 'KHR_texture_basisu']
const GLB_MAGIC = 0x46546c67
const JSON_CHUNK = 0x4e4f534a

/** Whether a glTF file uses meshopt compression or KTX2 maps, read from its JSON alone. */
export function packed(data: ArrayBuffer | string): boolean {
  let text = typeof data === 'string' ? data : ''
  if (typeof data !== 'string') {
    const view = new DataView(data)
    if (data.byteLength < 20 || view.getUint32(0, true) !== GLB_MAGIC) {
      text = new TextDecoder().decode(data)
    } else {
      if (view.getUint32(16, true) !== JSON_CHUNK) return false
      text = new TextDecoder().decode(new Uint8Array(data, 20, view.getUint32(12, true)))
    }
  }
  try {
    const used: unknown = JSON.parse(text).extensionsUsed
    return Array.isArray(used) && used.some((name) => PACKED.includes(name))
  } catch {
    return false
  }
}

let renderer: WebGLRenderer | undefined
let drawn: () => void = () => {}
const ready = new Promise<void>((resolve) => {
  drawn = resolve
})

/**
 * The renderer whose compressed texture formats the KTX2 maps transcode to. The railway
 * names it once at start; a packed file loaded before then waits for it.
 */
export function useRenderer(next: WebGLRenderer) {
  renderer = next
  drawn()
}

let decoders: Promise<void> | undefined

/** Attach the meshopt decoder and the KTX2 loader to this loader, once. */
function attach(loader: GLTFLoader) {
  decoders ??= Promise.all([import('./decoders.ts'), ready]).then(async ([module]) => {
    const { meshopt, ktx2 } = await module.decoders(renderer as WebGLRenderer)
    loader.setMeshoptDecoder(meshopt)
    loader.setKTX2Loader(ktx2)
  })
  // A failed start, such as a missing decoder file, is tried again by the next packed file.
  decoders.catch(() => {
    decoders = undefined
  })
  return decoders
}

class SiteLoader extends GLTFLoader {
  override parse(
    data: ArrayBuffer | string,
    path: string,
    onLoad: Parameters<GLTFLoader['parse']>[2],
    onError?: Parameters<GLTFLoader['parse']>[3],
  ) {
    if (!packed(data)) return super.parse(data, path, onLoad, onError)
    attach(this).then(
      () => super.parse(data, path, onLoad, onError),
      (error) => onError?.(error),
    )
  }
}

/**
 * The decoder-ready loader every model shares: stock, and scenery such as the coal tipple.
 * It reads meshopt geometry and KTX2 maps with decoders served from the site's own origin.
 */
export const gltf: GLTFLoader = new SiteLoader()
