/**
 * Runs one shard of the browser tests, balanced by how long each test takes rather than by how
 * many tests it holds, which is all `playwright --shard` does (#186).
 *
 *   node scripts/e2e-shard.ts <shard>/<total> --project=<name> [other playwright options]
 *
 * Every job lists the same tests and splits them the same way, so each test lands in exactly one
 * shard. A test missing from e2e/timings.json still runs: it counts as DEFAULT_SECONDS.
 *
 * Playwright's test list splits each line at "›" and trims the parts, so a title with that sign
 * or a space at its end selects nothing, or another test, without an error. The shard is listed
 * again from its test list, and runs only if that selects exactly its own tests.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const DEFAULT_SECONDS = 40

export type Listed = { line: string; key: string }

/** The tests in the output of `playwright test --list`, as test-list lines and timing keys. */
export function parseList(output: string): Listed[] {
  const tests: Listed[] = []
  for (const line of output.split('\n')) {
    const match = line.match(/^\s+\[([^\]]+)\] › (.+?):\d+:\d+ › (.+)$/)
    if (!match) continue
    const [, project, file, title] = match
    tests.push({ line: `[${project}] › ${file} › ${title}`, key: `${file} › ${title}` })
  }
  return tests
}

/** Longest first, each to the shard with the least time so far. */
export function split(tests: Listed[], total: number, seconds: Record<string, number> = {}) {
  const weigh = (test: Listed) => seconds[test.key] ?? DEFAULT_SECONDS
  const shards = Array.from({ length: total }, () => ({ seconds: 0, tests: [] as Listed[] }))
  const order = [...tests].sort((a, b) => weigh(b) - weigh(a) || (a.line < b.line ? -1 : 1))
  for (const test of order) {
    const shard = shards.reduce((least, next) => (next.seconds < least.seconds ? next : least))
    shard.seconds += weigh(test)
    shard.tests.push(test)
  }
  return shards
}

function main([spec = '', ...options]: string[]) {
  const [current = 0, total = 0] =
    spec
      .match(/^(\d+)\/(\d+)$/)
      ?.slice(1)
      .map(Number) ?? []
  const project = options.find((o) => o.startsWith('--project='))?.slice('--project='.length)
  if (!(current >= 1 && current <= total) || !project)
    throw new Error('Usage: node scripts/e2e-shard.ts <shard>/<total> --project=<name> [options]')

  const command = ['--no-install', 'playwright', 'test', ...options]
  const list = spawnSync('npx', [...command, '--list', '--reporter=list'], { encoding: 'utf8' })
  const tests = parseList(list.stdout ?? '')
  const count = Number(list.stdout?.match(/^Total: (\d+) tests?/m)?.[1])
  // Running fewer tests than Playwright lists would drop coverage without a failure.
  if (list.status !== 0 || !tests.length || tests.length !== count)
    throw new Error(`Could not list the tests:\n${list.stdout}${list.stderr}`)

  const timings = JSON.parse(readFileSync(new URL('../e2e/timings.json', import.meta.url), 'utf8'))
  const shard = split(tests, total, timings[project])[current - 1]
  if (!shard) throw new Error(`No shard ${spec}`)
  mkdirSync('output', { recursive: true })
  const file = `output/e2e-shard-${project}-${current}-of-${total}.txt`
  writeFileSync(file, `${shard.tests.map((t) => t.line).join('\n')}\n`)
  console.log(
    `Shard ${current}/${total}: ${shard.tests.length} of ${tests.length} tests, about ${Math.round(shard.seconds)} s`,
  )
  const picked = spawnSync('npx', [...command, `--test-list=${file}`, '--list', '--reporter=list'], {
    encoding: 'utf8',
  })
  const lines = (list: Listed[]) => JSON.stringify(list.map((t) => t.line).sort())
  if (picked.status !== 0 || lines(parseList(picked.stdout ?? '')) !== lines(shard.tests))
    throw new Error(
      `The test list does not select its ${shard.tests.length} tests. A title may not hold "›" or end in a space.\n${picked.stdout}${picked.stderr}`,
    )
  const run = spawnSync('npx', [...command, `--test-list=${file}`], { stdio: 'inherit' })
  process.exit(run.status ?? 1)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2))
