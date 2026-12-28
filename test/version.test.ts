import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { readBuildInfo, versionFile } from '../scripts/build-info.mjs'
import { compareTags, decide, previousTag } from '../scripts/release-tag.mjs'
import {
  type BuildInfo,
  browserName,
  builtLabel,
  reportText,
  shortCommit,
  systemName,
  versionLabel,
} from '../src/version.ts'

const repo = join(import.meta.dirname, '..')
mkdirSync(join(repo, 'output'), { recursive: true })
const scratch = mkdtempSync(join(repo, 'output', 'test-version-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

const sha = 'ff38ab66fff593b1c671a137ddbc41470f9b9686'
const release: BuildInfo = {
  version: '1.1.0',
  commit: sha,
  builtAt: '2026-12-16T20:37:26Z',
  modified: false,
}

const agents = {
  chromeMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15',
  safariPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
  chromePhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.7000.12 Mobile/15E148 Safari/604.1',
  firefoxWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0',
  edgeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.3000.5',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0',
}

test('a build names itself by version and short commit', () => {
  assert.equal(versionLabel(release), '1.1.0 (ff38ab6)')
  assert.equal(versionLabel({ ...release, version: '1.1.0-dev' }), '1.1.0-dev (ff38ab6)')
  assert.equal(
    versionLabel({ ...release, version: '1.1.0-dev', modified: true }),
    '1.1.0-dev (ff38ab6, modified)',
  )
  // Outside a git checkout there is no commit to shorten.
  assert.equal(shortCommit('unknown'), 'unknown')
  assert.equal(versionLabel({ ...release, commit: 'unknown' }), '1.1.0 (unknown)')
})

test('browsers and systems are named from their user agents', () => {
  assert.equal(browserName(agents.chromeMac), 'Chrome 159.0.0.0')
  assert.equal(browserName(agents.safariMac), 'Safari 27.2')
  assert.equal(browserName(agents.safariPhone), 'Safari 27.2')
  assert.equal(browserName(agents.chromePhone), 'Chrome 159.0.7000.12')
  assert.equal(browserName(agents.firefoxWindows), 'Firefox 150.0')
  assert.equal(browserName(agents.edgeWindows), 'Edge 159.0.3000.5')
  // Automated playtesters often run headless Chrome.
  assert.equal(
    browserName(agents.chromeMac.replace('Chrome/', 'HeadlessChrome/')),
    'Headless Chrome 159.0.0.0',
  )
  assert.equal(browserName('curl/8'), 'Unknown browser')
  assert.equal(systemName(agents.chromeMac), 'macOS')
  // An iPad asks for the desktop page as a Mac, but has a multi-touch screen.
  assert.equal(systemName(agents.safariMac, 5), 'iPadOS')
  assert.equal(systemName(agents.safariPhone, 5), 'iOS 27.2')
  assert.equal(systemName(agents.firefoxWindows), 'Windows 10 or 11')
  assert.equal(systemName(agents.chromeAndroid, 5), 'Android 16')
  assert.equal(systemName(agents.firefoxLinux), 'Linux')
})

test('the copied details name the build, browser, screen, quality and graphics card', () => {
  const text = reportText(release, {
    url: 'https://trestle.christopherbrown.ai/',
    userAgent: agents.safariPhone,
    touchPoints: 5,
    screen: { width: 393, height: 852 },
    viewport: { width: 393, height: 659.5 },
    pixelRatio: 3,
    quality: 'Auto',
    renderer: 'Apple GPU',
    layout: 'Lichtensee',
    camera: 'Follow',
    building: false,
  })
  assert.equal(
    text,
    [
      'Trestle 1.1.0 (ff38ab6)',
      `Commit: ${sha}`,
      'Built: 2026-12-16T20:37:26Z',
      'Page: https://trestle.christopherbrown.ai/',
      'Browser: Safari 27.2',
      'System: iOS 27.2',
      'Screen: 393 × 852, window 393 × 660 portrait, pixel ratio 3',
      'Touch: yes, 5 points',
      'Quality: Auto',
      'WebGL: Apple GPU',
      'Layout: Lichtensee, Operate, Follow camera',
      `User agent: ${agents.safariPhone}`,
    ].join('\n'),
  )
  const building = reportText(
    { ...release, version: '1.1.0-dev', modified: true, builtAt: '' },
    {
      url: 'http://127.0.0.1:4272/',
      userAgent: agents.chromeMac,
      touchPoints: 0,
      screen: { width: 1680, height: 1050 },
      viewport: { width: 1680, height: 871 },
      pixelRatio: 1.7999999,
      quality: 'Studio',
      renderer: '',
      layout: 'Wintertal',
      camera: 'Overview',
      building: true,
    },
  ).split('\n')
  assert.equal(building[0], 'Trestle 1.1.0-dev (ff38ab6, modified)')
  assert.equal(building[2], 'Built: unknown')
  assert.equal(building[6], 'Screen: 1680 × 1050, window 1680 × 871 landscape, pixel ratio 1.8')
  assert.equal(building[7], 'Touch: no')
  const one = reportText(release, {
    url: '',
    userAgent: agents.chromePhone,
    touchPoints: 1,
    screen: { width: 1, height: 1 },
    viewport: { width: 1, height: 1 },
    pixelRatio: 1,
    quality: 'Auto',
    renderer: '',
    layout: '',
    camera: '',
    building: false,
  })
  assert.match(one, /^Touch: yes, 1 point$/m)
  assert.equal(building[9], 'WebGL: unknown')
  assert.equal(building[10], 'Layout: Wintertal, Build')
})

function git(cwd: string, ...args: string[]) {
  const run = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
    },
  })
  assert.equal(run.status, 0, run.stderr)
  return run.stdout.trim()
}

/** A throwaway repository whose package.json says the given version. */
function project(name: string, version: string) {
  const dir = join(scratch, name)
  mkdirSync(dir)
  git(dir, 'init', '-q', '-b', 'main')
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'trestle-railway', version }))
  git(dir, 'add', 'package.json')
  git(dir, 'commit', '-q', '-m', version)
  return dir
}

test('the build stamp reads package.json and git, and only a release drops -dev', () => {
  const dir = project('stamp', '1.1.0')
  const head = git(dir, 'rev-parse', 'HEAD')
  const now = new Date('2026-12-16T20:37:26.512Z')
  assert.deepEqual(readBuildInfo({ cwd: dir, env: {}, now }), {
    version: '1.1.0-dev',
    commit: head,
    builtAt: '2026-12-16T20:37:26Z',
    modified: false,
  })
  const published = readBuildInfo({ cwd: dir, env: { TRESTLE_RELEASE: 'true' }, now })
  assert.equal(published.version, '1.1.0')
  assert.equal(
    versionFile(published),
    `{\n  "version": "1.1.0",\n  "commit": "${head}",\n  "builtAt": "2026-12-16T20:37:26Z",\n  "modified": false\n}\n`,
  )
  // SOURCE_DATE_EPOCH fixes the time for a reproducible build.
  assert.equal(
    readBuildInfo({ cwd: dir, env: { SOURCE_DATE_EPOCH: '1797451200' }, now }).builtAt,
    '2026-12-16T20:00:00Z',
  )
  // A changed tracked file marks the build modified; an untracked one does not.
  writeFileSync(join(dir, 'notes.txt'), 'scratch')
  assert.equal(readBuildInfo({ cwd: dir, env: {}, now }).modified, false)
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '1.1.0', edited: true }))
  assert.equal(readBuildInfo({ cwd: dir, env: {}, now }).modified, true)
})

test('a folder without git still builds, with an unknown commit', () => {
  // Outside this repository, so git finds no checkout above it either.
  const dir = mkdtempSync(join(tmpdir(), 'trestle-plain-'))
  after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '1.1.0' }))
  const info = readBuildInfo({ cwd: dir, env: {} })
  assert.equal(info.commit, 'unknown')
  assert.equal(info.version, '1.1.0-dev')
})

test('one version names one commit: a new tag, a republish and a conflict', () => {
  const a = 'a'.repeat(40)
  const b = 'b'.repeat(40)
  assert.deepEqual(decide({ version: '1.1.0', revision: a, tagged: null }), {
    tag: 'v1.1.0',
    action: 'create',
  })
  assert.deepEqual(decide({ version: '1.1.0', revision: a, tagged: a }), {
    tag: 'v1.1.0',
    action: 'exists',
  })
  assert.throws(
    () => decide({ version: '1.1.0', revision: b, tagged: a }),
    /v1\.1\.0 already names a{40}, not b{40}\. Bump the version/,
  )
  assert.throws(() => decide({ version: '1.1.0-dev', revision: a, tagged: null }), /not plain/)
  assert.throws(() => decide({ version: '1.1', revision: a, tagged: null }), /not plain/)
})

test('release notes start from the newest earlier release tag', () => {
  assert.ok(compareTags('v1.10.0', 'v1.9.3') > 0)
  assert.equal(
    previousTag(['v1.0.0', 'v1.10.0', 'v1.9.0', 'v1.11.0', 'other', ''], 'v1.11.0'),
    'v1.10.0',
  )
  assert.equal(previousTag([''], 'v1.0.0'), '')
})

test('the tag check refuses to publish when the version is already tagged elsewhere', () => {
  const script = join(repo, 'scripts', 'release-tag.mjs')
  const dir = project('tags', '1.0.0')
  const launch = git(dir, 'rev-parse', 'HEAD')
  const check = (revision: string) => {
    const output = join(dir, '.output')
    writeFileSync(output, '')
    const run = spawnSync(process.execPath, [script, revision], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_OUTPUT: output },
    })
    return { status: run.status, stdout: run.stdout, stderr: run.stderr }
  }
  // The launch is published for the first time.
  assert.deepEqual(check(launch), {
    status: 0,
    stdout: 'tag=v1.0.0\naction=create\nprevious=\n',
    stderr: '',
  })
  git(dir, 'tag', 'v1.0.0', launch)
  // Publishing the same commit again keeps its tag.
  assert.equal(check(launch).stdout, 'tag=v1.0.0\naction=exists\nprevious=\n')
  // A later commit that forgot to bump the version is refused before anything builds.
  writeFileSync(join(dir, 'README'), 'fix')
  git(dir, 'add', 'README')
  git(dir, 'commit', '-q', '-m', 'fix')
  const unbumped = git(dir, 'rev-parse', 'HEAD')
  const refused = check(unbumped)
  assert.equal(refused.status, 1)
  assert.match(refused.stderr, new RegExp(`::error::v1.0.0 already names ${launch}, not ${unbumped}`))
  assert.equal(refused.stdout, '')
  // Bumping the version gives a new tag whose notes start from the launch. An annotated tag counts too.
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '1.1.0' }))
  git(dir, 'commit', '-q', '-am', '1.1.0')
  const next = git(dir, 'rev-parse', 'HEAD')
  assert.equal(check(next).stdout, 'tag=v1.1.0\naction=create\nprevious=v1.0.0\n')
  git(dir, 'tag', '-a', '-m', 'Trestle 1.1.0', 'v1.1.0', next)
  assert.equal(check(next).stdout, 'tag=v1.1.0\naction=exists\nprevious=v1.0.0\n')
  assert.equal(check(unbumped).status, 1)
  assert.equal(check('main').status, 1)
})

test('About shows the instant version.json records, in UTC and with nothing added', () => {
  const info = readBuildInfo({ env: { SOURCE_DATE_EPOCH: '1798474638' } })
  const { builtAt } = JSON.parse(versionFile(info)) as BuildInfo
  assert.equal(builtAt, '2026-12-28T16:17:18Z')
  assert.equal(builtLabel(builtAt), '2026-12-28 16:17 UTC')
  assert.equal(builtLabel(''), 'Unknown')
})
