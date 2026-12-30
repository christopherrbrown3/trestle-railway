import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { test } from 'node:test'
import { DEFAULT_SECONDS, parseList, split } from '../scripts/e2e-shard.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const listing = `Listing tests:
  [webkit] › a.spec.ts:3:1 › long
  [webkit] › a.spec.ts:9:5 › by touch › short
  [webkit] › b.spec.ts:1:1 › new (#1, #2)
Total: 3 tests in 2 files
`

test('a listing gives one test-list line for each test, without its position', () => {
  assert.deepEqual(
    parseList(listing).map((t) => t.line),
    [
      '[webkit] › a.spec.ts › long',
      '[webkit] › a.spec.ts › by touch › short',
      '[webkit] › b.spec.ts › new (#1, #2)',
    ],
  )
})

test('shards hold every test once, by time, and an untimed test still runs', () => {
  const tests = parseList(listing)
  const seconds = { 'a.spec.ts › long': DEFAULT_SECONDS * 3, 'a.spec.ts › by touch › short': 1 }
  const shards = split(tests, 2, seconds)
  assert.deepEqual(
    shards.map((s) => s.tests.map((t) => t.key)),
    [['a.spec.ts › long'], ['b.spec.ts › new (#1, #2)', 'a.spec.ts › by touch › short']],
  )
  assert.deepEqual(split(tests, 2, seconds), shards)
})

/** Run the shard script, as CI does, on a throwaway spec that needs no browser. */
function runShard(spec: string) {
  mkdirSync('output', { recursive: true })
  const dir = mkdtempSync('output/shard-test-')
  try {
    writeFileSync(`${dir}/playwright.config.mjs`, "export default { projects: [{ name: 'x' }] }\n")
    writeFileSync(`${dir}/a.spec.mjs`, `import { test } from '@playwright/test'\n${spec}`)
    const args = ['1/1', '--project=x', `--config=${dir}/playwright.config.mjs`, '--reporter=list']
    return spawnSync(process.execPath, ['scripts/e2e-shard.ts', ...args], { encoding: 'utf8' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync('output/e2e-shard-x-1-of-1.txt', { force: true })
  }
}

test('a shard runs its tests, and fails when one of them fails', () => {
  assert.equal(runShard("test('passes', () => {})").status, 0)
  const failing = runShard("test('fails', () => { throw new Error('ran') })")
  assert.equal(failing.status, 1)
  assert.match(failing.stdout, /1 failed/)
})

test('a shard refuses to run when its test list would skip a test', () => {
  const fail = "() => { throw new Error('skipped') }"
  for (const spec of [
    `test('menu › item', ${fail})`,
    `test('menu › item', ${fail})\ntest('passes', () => {})`,
    `test('ends in space ', ${fail})\ntest('passes', () => {})`,
    `test('x ', ${fail})\ntest.describe('x', () => { test('y', () => {}) })`,
  ]) {
    const run = runShard(spec)
    assert.notEqual(run.status, 0, spec)
    assert.match(run.stderr, /test list/, spec)
  }
})

test('every timing names a spec file that exists', () => {
  const files = readdirSync(new URL('../e2e', import.meta.url))
  const timings: Record<string, Record<string, number>> = JSON.parse(read('e2e/timings.json'))
  for (const key of Object.values(timings).flatMap(Object.keys))
    assert.ok(files.includes(key.split(' › ')[0] ?? ''), key)
})

test('CI runs WebKit in the image of the installed Playwright version', () => {
  const { devDependencies } = JSON.parse(read('package.json'))
  assert.match(
    read('.github/workflows/verify.yml'),
    new RegExp(
      `mcr\\.microsoft\\.com/playwright:v${devDependencies['@playwright/test'].replaceAll('.', '\\.')}-resolute@sha256:[0-9a-f]{64}`,
    ),
  )
})
