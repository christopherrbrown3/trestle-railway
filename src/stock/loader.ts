import { CompressedTexture, Mesh, Texture, type WebGLRenderer } from 'three'
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// One GLTF loader for the whole app, stock and scenery alike (plan 2.7.5). Today's GLBs parse
// as they always have. A packed file, with meshopt geometry or KTX2 maps, first brings in the
// decoders: a separate script, fetched from the site's own origin the first time a layout
// shows one, so a layout of today's trains never downloads or compiles them.

/** The extensions whose data needs a decoder before three can read it. */
const PACKED = ['EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu']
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

/** Maps by their name and the bytes their file holds, for as long as something draws them. */
const maps = new Map<string, WeakRef<CompressedTexture>>()

/** A fingerprint of an image as its file packs it. */
function fingerprint(bytes: Uint8Array) {
  let hash = 0x811c9dc5
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193)
  return `${bytes.length}:${hash >>> 0}`
}

/**
 * Let a map that another file has already brought share that file's pixels, so the GPU holds it
 * once: the two coaches carry the same three maps, and the Northern and its tender one. Each
 * texture stays its own to set and to dispose of, and three.js frees the pixels with the last.
 */
export function shareMaps(data: ArrayBuffer, { scene, parser }: GLTF) {
  const { images = [], textures = [], bufferViews = [] } = parser.json
  const start = 28 + new DataView(data).getUint32(12, true)
  const same = new Map<Texture['source'], CompressedTexture>()
  for (const [texture, association] of parser.associations as Map<
    unknown,
    { textures?: number } | undefined
  >) {
    // An association can hold no value, so read each defensively; a file without KTX2
    // maps, such as a scenery kit, has nothing here to share.
    const at = association?.textures
    if (!(texture instanceof CompressedTexture) || at === undefined) continue
    const image = images[textures[at].extensions?.KHR_texture_basisu?.source ?? textures[at].source]
    const { byteOffset = 0, byteLength } = bufferViews[image.bufferView]
    const bytes = new Uint8Array(data, start + byteOffset, byteLength)
    const key = `${image.name}:${texture.format}:${fingerprint(bytes)}`
    const twin = maps.get(key)?.deref()
    if (twin && twin.source !== texture.source) same.set(texture.source, twin)
    else maps.set(key, new WeakRef(texture))
  }
  if (!same.size) return
  scene.traverse((item) => {
    if (!(item instanceof Mesh)) return
    for (const value of Object.values(item.material)) {
      const twin = value instanceof Texture && same.get(value.source)
      if (!twin) continue
      value.source = twin.source
      value.mipmaps = twin.mipmaps
    }
  })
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
      () =>
        super.parse(
          data,
          path,
          (file) => {
            if (typeof data !== 'string') shareMaps(data, file)
            onLoad(file)
          },
          onError,
        ),
      (error) => onError?.(error),
    )
  }
}

/**
 * The decoder-ready loader every model shares: stock, and scenery such as the coal tipple.
 * It reads meshopt geometry and KTX2 maps with decoders served from the site's own origin.
 */
export const gltf: GLTFLoader = new SiteLoader()
