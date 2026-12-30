import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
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
