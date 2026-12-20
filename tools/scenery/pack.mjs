// As for stock, publish only a fully packed pair. Keep the raw scene local.
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pack } from '../stock/pack.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const workshop = join(root, 'output/scenery')
const temp = await mkdtemp(join(workshop, 'packed-'))
try {
  const hashes = await pack('tipple', join(workshop, 'tipple.glb'), temp)
  const names = ['tipple.glb', 'tipple-detail.glb']
  const sizes = await Promise.all(names.map(async (name) => (await stat(join(temp, name))).size))
  assert.ok(sizes[0] + sizes[1] <= 0.7 * 1024 * 1024, 'Tipple pair exceeds 0.7 MiB')
  for (const [i, name] of names.entries()) {
    await copyFile(join(temp, name), join(root, 'public/village', name))
    console.log(name, sizes[i], hashes[i])
  }
} finally {
  await rm(temp, { recursive: true, force: true })
}
