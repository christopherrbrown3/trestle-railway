// Read a shipped stock file in Node, as the browser decodes it. The packed files carry
// meshopt geometry and KTX2 maps; only the mesh data is read, so the loader's texture hook
// stands in for the transcoder a browser provides.

import { readFile } from 'node:fs/promises'
import { type Group, Texture } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const cache = new Map<string, Promise<Group>>()

/** The scene of `public/stock/<file>`, parsed once and shared. Clone it before posing. */
export function stockFile(file: string): Promise<Group> {
  let scene = cache.get(file)
  if (!scene) {
    scene = (async () => {
      const bytes = await readFile(new URL(`../../public/stock/${file}`, import.meta.url))
      const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      const loader = new GLTFLoader()
      loader.setMeshoptDecoder(MeshoptDecoder)
      loader.register(() => ({ name: 'KHR_texture_basisu', loadTexture: async () => new Texture() }))
      return (await loader.parseAsync(data, '')).scene
    })()
    cache.set(file, scene)
  }
  return scene
}
