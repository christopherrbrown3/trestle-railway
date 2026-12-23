// Read a shipped stock file in Node, as the browser decodes it. The packed files carry
// meshopt geometry and KTX2 maps; only the mesh data is read, so the loader's texture hook
// stands in for the transcoder a browser provides. Each stand-in map carries the name of the
// map it stands in for, as the browser's would.

import { readFile } from 'node:fs/promises'
import { type Group, Texture } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bundle } from '../../src/stock/bundle.ts'

const cache = new Map<string, Promise<Group>>()

/** The scene of `public/stock/<file>`, parsed once and shared. Clone it before posing. */
export function stockFile(file: string): Promise<Group> {
  let scene = cache.get(file)
  if (!scene) {
    scene = readStock(file)
    cache.set(file, scene)
  }
  return scene
}

const bundled = new Map<string, Promise<Group>>()

/** The same scene as the game draws American stock: each finish of a level merged into one draw. */
export function bundledFile(file: string): Promise<Group> {
  let scene = bundled.get(file)
  if (!scene) {
    scene = readStock(file).then(bundle)
    bundled.set(file, scene)
  }
  return scene
}

/** A scene of `public/stock/<file>` of its own, for a test that changes the source itself. */
export async function readStock(file: string): Promise<Group> {
  const bytes = await readFile(new URL(`../../public/stock/${file}`, import.meta.url))
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register((parser) => ({
    name: 'KHR_texture_basisu',
    loadTexture: async (index: number) => {
      const texture = new Texture()
      const { source, extensions } = parser.json.textures[index]
      const image = parser.json.images[extensions?.KHR_texture_basisu?.source ?? source]
      texture.name = image?.name ?? ''
      return texture
    },
  }))
  return (await loader.parseAsync(data, '')).scene
}
