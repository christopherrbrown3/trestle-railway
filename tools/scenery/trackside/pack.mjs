// Split the raw trackside scene into its base and detail files, as the stock and tipple do.
//
//   node tools/scenery/trackside/pack.mjs            full build into public/village
//   node tools/scenery/trackside/pack.mjs --draft    the draft, into the same place for a look
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pack } from '../../stock/pack.mjs'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const workshop = join(root, 'output/scenery', process.argv.includes('--draft') ? 'draft' : '')
const temp = await mkdtemp(join(workshop, 'packed-'))
try {
  const hashes = await pack('trackside', join(workshop, 'trackside.glb'), temp)
  const names = ['trackside.glb', 'trackside-detail.glb']
  const sizes = await Promise.all(names.map(async (name) => (await stat(join(temp, name))).size))
  assert.ok(sizes[0] + sizes[1] <= 3.75 * 1024 * 1024, 'The trackside pair exceeds 3.75 MiB')
  for (const [i, name] of names.entries()) {
    await copyFile(join(temp, name), join(root, 'public/village', name))
    console.log(name, sizes[i], hashes[i])
  }
} finally {
  await rm(temp, { recursive: true, force: true })
}
