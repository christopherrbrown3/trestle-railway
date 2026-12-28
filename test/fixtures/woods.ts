// The shipped woods in Node, as the browser decodes them. Only the mesh data is read. A
// stand-in takes the place of each KTX2 sheet, with its name and its size.

import { readFile } from 'node:fs/promises'
import { type Group, LoadingManager, Texture } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

async function read(file: string): Promise<Group> {
  const bytes = await readFile(new URL(`../../public/woodland/${file}`, import.meta.url))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  loader.register((parser) => ({
    name: 'KHR_texture_basisu',
    loadTexture: async (index: number) => {
      const { source, extensions } = parser.json.textures[index]
      const { name, bufferView } =
        parser.json.images[extensions?.KHR_texture_basisu?.source ?? source]
      const view = new DataView(await parser.getDependency('bufferView', bufferView))
      const texture = new Texture({
        width: view.getUint32(20, true),
        height: view.getUint32(24, true),
      })
      texture.name = name
      return texture
    },
  }))
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  return (await loader.parseAsync(data, '')).scene
}
const files = {
  'woodland.glb': read('woodland.glb'),
  'woodland-detail.glb': read('woodland-detail.glb'),
}
const shader = new URL('../../tools/woodland/foliage.glsl.txt', import.meta.url)
const chunks = `data:text/plain;base64,${await readFile(shader, 'base64')}`

/** A loader that serves the woods from disk, and the files it was asked for. */
export function woodsLoader() {
  const asked: string[] = []
  const loader = new GLTFLoader(
    new LoadingManager().setURLModifier((url) => (url === shader.href ? chunks : url)),
  )
  loader.loadAsync = async (url: string) => {
    const file = url.replace(/^.*\/woodland\//, '')
    asked.push(file)
    const scene = await files[file as keyof typeof files]
    // Sheets are changed when they are put to use, so every loader has its own.
    const own = scene.clone()
    return { scene: own } as Awaited<ReturnType<GLTFLoader['loadAsync']>>
  }
  return { loader, asked }
}
