import assert from 'node:assert/strict'
import test from 'node:test'
import type { Plugin } from 'vite'
import config from '../vite.config.ts'

type Transform = (code: string, id: string) => string | undefined

test('the build drops the notes and indentation inside shaders and nothing else', () => {
  const { plugins } = (config as unknown as () => { plugins: Plugin[] })()
  const notes = plugins.find(({ name }) => name === 'trestle-notes')
  assert.equal(notes?.apply, 'build', 'the notes stay while developing')
  const tidy = notes?.transform as unknown as Transform
  const source = [
    '// Why the light bends.',
    'const shader = `',
    '  #include <common>',
    '  // A leaf lets the sun through.',
    '  float a=b/2.; // half',
    '`',
    "const home = 'https://example.org'",
  ]
  const kept = source.map((line) => (line.trim().startsWith('//') ? '' : line.trimStart()))
  assert.equal(tidy(source.join('\n'), '/app/src/view/leaf.ts'), kept.join('\n'))
  assert.equal(
    tidy(source.join('\n'), '/app/node_modules/three/build/three.core.js'),
    kept.join('\n'),
  )
  assert.equal(
    tidy(
      'var fog = "#ifdef FOG\\n\\tfloat a;\\n\\n\\t\\ta=1.;\\n#endif";',
      '/app/node_modules/three/build/three.module.js',
    ),
    'var fog = "#ifdef FOG\\nfloat a;\\na=1.;\\n#endif";',
  )
  assert.equal(tidy(source.join('\n'), '/app/node_modules/other/other.js'), undefined)
})

test('the build stands in for the Zstandard decoder that KTX2Loader would bring', () => {
  const { plugins } = (config as unknown as () => { plugins: Plugin[] })()
  const zstd = plugins.find(({ name }) => name === 'trestle-zstd')
  assert.equal(zstd?.apply, 'build')
  const swap = zstd?.transform as unknown as Transform
  const loader = '/app/node_modules/three/examples/jsm/loaders/KTX2Loader.js'
  const source = "import { ZSTDDecoder } from '../libs/zstddec.module.js';"
  assert.match(swap(source, loader) ?? '', /^import \{ ZSTDDecoder \} from ".*no-zstd\.ts";$/)
  assert.equal(swap(source, '/app/src/view/leaf.ts'), undefined)
  assert.throws(() => swap('', loader), /no longer imports zstddec/)
})
