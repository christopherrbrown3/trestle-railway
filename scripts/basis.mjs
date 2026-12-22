// Copy the BasisU transcoder that three's KTX2Loader uses into public/basis/, and write the
// same-origin worker that runs it (plan 2.7.5, D9). Three builds this worker from a blob: URL,
// which the Content-Security-Policy refuses, so the app ships it as a file instead: the
// transcoder's JavaScript, its WebAssembly and the worker body, all from the pinned three.
//
//   node scripts/basis.mjs
//
// test/decoders.test.ts checks that public/basis/ matches what this writes. LICENSE.txt and
// NOTICE.txt beside them are Basis Universal's own, recorded in docs/assets.md.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'

const repo = join(import.meta.dirname, '..')
const three = join(repo, 'node_modules', 'three')
export const BASIS_DIR = join(repo, 'public', 'basis')

/** The worker KTX2Loader would build, with the transcoder loaded from beside it. */
async function worker() {
  const { version } = JSON.parse(await readFile(join(three, 'package.json'), 'utf8'))
  const body = KTX2Loader.BasisWorker.toString()
  return [
    `// The Basis Universal transcoder worker of KTX2Loader in three ${version}, served as a`,
    '// same-origin file instead of a blob: URL. Written by scripts/basis.mjs from',
    '// KTX2Loader.BasisWorker. three.js is MIT licensed (../notices/three.txt), and the',
    '// transcoder it loads is Apache-2.0 (LICENSE.txt and NOTICE.txt).',
    "importScripts('basis_transcoder.js')",
    `let _EngineFormat = ${JSON.stringify(KTX2Loader.EngineFormat)}`,
    `let _EngineType = ${JSON.stringify(KTX2Loader.EngineType)}`,
    `let _TranscoderFormat = ${JSON.stringify(KTX2Loader.TranscoderFormat)}`,
    `let _BasisFormat = ${JSON.stringify(KTX2Loader.BasisFormat)}`,
    body.substring(body.indexOf('{') + 1, body.lastIndexOf('}')),
  ].join('\n')
}

/** Every generated file in public/basis/, by name, as it should read. */
export async function basisFiles() {
  const libs = join(three, 'examples', 'jsm', 'libs', 'basis')
  return new Map([
    ['basis_transcoder.js', await readFile(join(libs, 'basis_transcoder.js'))],
    ['basis_transcoder.wasm', await readFile(join(libs, 'basis_transcoder.wasm'))],
    ['basis_worker.js', Buffer.from(await worker())],
  ])
}

if (import.meta.main) {
  for (const [name, bytes] of await basisFiles()) {
    await writeFile(join(BASIS_DIR, name), bytes)
    console.log(`public/basis/${name}: ${bytes.length} bytes`)
  }
}
