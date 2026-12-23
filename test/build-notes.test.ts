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
  assert.equal(tidy(source.join('\n'), '/app/node_modules/three/three.js'), undefined)
})
