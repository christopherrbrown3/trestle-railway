import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { BufferAttribute, BufferGeometry, Mesh } from 'three'
import { type Kit, pack } from '../../src/view/scatter.ts'
import { legible } from '../../tools/squeeze.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
export const kitFile = (name: string) => readFileSync(join(root, 'public/scenery', `${name}.glb`))

/** Read a land kit as it ships. */
export async function kitDocument(name: string): Promise<Document> {
  await MeshoptDecoder.ready
  return new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
    .readBinary(legible(kitFile(name)))
}

/** The kit as the game packs it, from the shipped file and without a browser. */
export async function kitOf(name: string): Promise<Kit> {
  const doc = await kitDocument(name)
  const meshes = doc
    .getRoot()
    .listNodes()
    .map((node) => {
      const primitive = node.getMesh()?.listPrimitives()[0]
      if (!primitive) throw new Error(`${name}: ${node.getName()} has no mesh`)
      const geometry = new BufferGeometry()
      for (const [from, to] of [
        ['POSITION', 'position'],
        ['NORMAL', 'normal'],
        ['COLOR_0', 'color'],
      ]) {
        const a = primitive.getAttribute(from)
        const array = a?.getArray() as Float32Array | undefined
        if (!a || !array) throw new Error(`${name}: ${node.getName()} has no ${from}`)
        geometry.setAttribute(to, new BufferAttribute(array, a.getElementSize(), a.getNormalized()))
      }
      const index = primitive.getIndices()?.getArray() as Uint16Array | undefined
      if (!index) throw new Error(`${name}: ${node.getName()} is not indexed`)
      geometry.setIndex(new BufferAttribute(index, 1))
      const mesh = new Mesh(geometry)
      mesh.name = node.getName()
      mesh.userData = node.getExtras()
      return mesh
    })
  return pack(meshes)
}
