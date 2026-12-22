import assert from 'node:assert/strict'
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { inflateRawSync } from 'node:zlib'

// The launcher ships as plain JavaScript, so load it without a declaration file.
const launcherModule: string = '../scripts/launcher.mjs'
const { mainModule, nodeGuard, parseArgs, safeSegments } = (await import(launcherModule)) as {
  mainModule: (moduleUrl?: string, argv1?: string) => boolean
  nodeGuard: (version?: string) => string | null
  parseArgs: (argv: string[]) => { port: number; open: boolean }
  safeSegments: (target: string) => string[] | null
}

const repo = join(import.meta.dirname, '..')
mkdirSync(join(repo, 'output'), { recursive: true })
const scratch = mkdtempSync(join(repo, 'output', 'test-package-'))
const children: ChildProcess[] = []
after(() => {
  for (const child of children)
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  rmSync(scratch, { recursive: true, force: true })
})

interface Entry {
  name: string
  mode: number
  data: Buffer
}

/** Reads a ZIP's central directory independently of the writer under test. */
function readZip(archive: Buffer): Entry[] {
  const end = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  const count = archive.readUInt16LE(end + 10)
  let at = archive.readUInt32LE(end + 16)
  const entries: Entry[] = []
  for (let i = 0; i < count; i++) {
    assert.equal(archive.readUInt32LE(at), 0x02014b50)
    assert.equal(archive.readUInt16LE(at + 4) >> 8, 3, 'entries are stored with Unix attributes')
    const method = archive.readUInt16LE(at + 10)
    const size = archive.readUInt32LE(at + 20)
    const nameLength = archive.readUInt16LE(at + 28)
    const extra = archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32)
    const mode = archive.readUInt32LE(at + 38) >>> 16
    const local = archive.readUInt32LE(at + 42)
    const name = archive.toString('utf8', at + 46, at + 46 + nameLength)
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28)
    const body = archive.subarray(start, start + size)
    entries.push({ name, mode, data: method === 8 ? inflateRawSync(body) : Buffer.from(body) })
    at += 46 + nameLength + extra
  }
  return entries
}

function extract(entries: Entry[], into: string) {
  for (const entry of entries) {
    const path = join(into, entry.name)
    if (entry.name.endsWith('/')) mkdirSync(path, { recursive: true })
    else {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, entry.data, { mode: entry.mode & 0o777 })
    }
  }
}

function fixtureDist(name: string) {
  const dist = join(scratch, name)
  mkdirSync(join(dist, 'assets'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Fixture</title>')
  writeFileSync(join(dist, 'assets', 'app.js'), 'console.log("railway")\n'.repeat(50))
  writeFileSync(join(dist, 'trestle.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
  cpSync(join(repo, 'public', 'notices'), join(dist, 'notices'), { recursive: true })
  return dist
}

function release(dist: string, out: string) {
  return spawnSync(process.execPath, ['scripts/release.mjs', '--dist', dist, '--out', out], {
    cwd: repo,
    encoding: 'utf8',
  })
}

let packageDir = ''
let archive = Buffer.alloc(0)
before(() => {
  const out = join(scratch, 'artifacts')
  const result = release(fixtureDist('dist'), out)
  assert.equal(result.status, 0, result.stderr)
  const zips = readdirSync(out).filter((file) => file.endsWith('.zip'))
  assert.equal(zips.length, 1)
  archive = readFileSync(join(out, zips[0]))
  const sum = readFileSync(join(out, `${zips[0]}.sha256`), 'utf8')
  assert.match(sum, new RegExp(`^[0-9a-f]{64}  ${zips[0].replace(/\./g, '\\.')}\n$`))
  extract(readZip(archive), join(scratch, 'extract'))
  packageDir = join(scratch, 'extract', readdirSync(join(scratch, 'extract'))[0])
})

function launch(args: string[], command: string[]) {
  const child = spawn(command[0], [...command.slice(1), ...args], {
    cwd: scratch,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH}` },
  })
  children.push(child)
  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  let output = ''
  child.stdout?.on('data', (chunk) => {
    output += chunk
  })
  child.stderr?.on('data', (chunk) => {
    output += chunk
  })
  const exited = new Promise<number | null>((resolve) => child.once('exit', resolve))
  const ready = new Promise<number>((resolve, reject) => {
    child.stdout?.on('data', () => {
      const match = output.match(/running at http:\/\/127\.0\.0\.1:(\d+)\//)
      if (match && output.includes('Control-C')) resolve(Number(match[1]))
    })
    exited.then((code) => reject(new Error(`launcher exited ${code}: ${output}`)))
  })
  ready.catch(() => {})
  return { child, ready, exited, output: () => output }
}

function get(port: number, path: string, headers: Record<string, string> = {}, method = 'GET') {
  return new Promise<{ status: number; body: string; headers: Record<string, unknown> }>(
    (resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port, path, method, headers: { Connection: 'close', ...headers } },
        (res) => {
          let body = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            body += chunk
          })
          res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }))
        },
      )
      req.on('error', reject)
      req.end()
    },
  )
}

async function stop(child: ChildProcess, exited: Promise<number | null>) {
  child.kill('SIGINT')
  return exited
}

test('safe paths accept build files and refuse traversal, dotfiles and directories', () => {
  assert.deepEqual(safeSegments('/'), ['index.html'])
  assert.deepEqual(safeSegments('/assets/app.js?v=1'), ['assets', 'app.js'])
  for (const target of [
    '/../package.json',
    '/%2e%2e/launcher.mjs',
    '/assets/..%2f..%2flauncher.mjs',
    '/.env',
    '/assets/.hidden/app.js',
    '/assets/',
    '//etc/passwd',
    '/a\\b',
    '/%5c..%5cpackage.json',
    '/%00',
    '/C:/Windows',
    '/%E0%A4%A',
    'http://evil.test/',
    '*',
  ])
    assert.equal(safeSegments(target), null, target)
})

test('launcher options default to the stable port and accept only safe explicit ports', () => {
  assert.deepEqual(parseArgs([]), { port: 4272, open: true })
  assert.deepEqual(parseArgs(['--port', '4291', '--no-open']), { port: 4291, open: false })
  assert.equal(parseArgs(['--port=0']).port, 0)
  for (const args of [
    ['--port', '80'],
    ['--port', '70000'],
    ['--port', '42x'],
    ['--port'],
    ['--host'],
  ])
    assert.throws(() => parseArgs(args), args.join(' '))
})

test('the package holds only the launcher, readme and static build, with execute bits', () => {
  const entries = readZip(archive)
  const top = entries[0].name
  assert.match(top, /^Trestle-\d+\.\d+\.\d+\/$/)
  const names = entries.map((entry) => entry.name.slice(top.length)).filter(Boolean)
  const notices = readdirSync(join(repo, 'public', 'notices')).map((file) => `app/notices/${file}`)
  assert.deepEqual(
    names.sort(),
    [
      'README.txt',
      'Start Trestle.command',
      'app.sha256',
      'launcher.mjs',
      'app/',
      'app/assets/',
      'app/assets/app.js',
      'app/index.html',
      'app/notices/',
      ...notices,
      'app/trestle.svg',
    ].sort(),
  )
  const mode = (name: string) => entries.find((entry) => entry.name === top + name)?.mode
  assert.equal(mode('Start Trestle.command'), 0o100755)
  assert.equal(mode('launcher.mjs'), 0o100755)
  assert.equal(mode('app/index.html'), 0o100644)
  assert.equal(mode('app.sha256'), 0o100644)
  assert.equal(statSync(join(packageDir, 'Start Trestle.command')).mode & 0o111, 0o111)
  const readme = readFileSync(join(packageDir, 'README.txt'), 'utf8')
  assert.match(readme, /127\.0\.0\.1:4272/)
  assert.match(readme, /Control-C/)
  assert.ok(readme.split('\n').length < 40, 'the readme stays short')
  assert.deepEqual(
    readFileSync(join(packageDir, 'launcher.mjs')),
    readFileSync(join(repo, 'scripts', 'launcher.mjs')),
  )
})

test('the package lists a SHA-256 for every app file', () => {
  const lines = readFileSync(join(packageDir, 'app.sha256'), 'utf8').trimEnd().split('\n')
  const app = readZip(archive)
    .filter((entry) => /^[^/]+\/app\/.+[^/]$/.test(entry.name))
    .map((entry) => ({ path: entry.name.replace(/^[^/]+\//, ''), data: entry.data }))
    .sort((a, b) => (a.path < b.path ? -1 : 1))
  assert.deepEqual(
    lines,
    app.map(({ path, data }) => `${createHash('sha256').update(data).digest('hex')}  ${path}`),
  )
  const check = spawnSync('shasum', ['-a', '256', '-c', 'app.sha256'], {
    cwd: packageDir,
    encoding: 'utf8',
  })
  if (check.error) return
  assert.equal(check.status, 0, check.stdout + check.stderr)
})

test('the same build and head produce identical package bytes', () => {
  const out = join(scratch, 'again')
  const result = release(join(scratch, 'dist'), out)
  assert.equal(result.status, 0, result.stderr)
  const zip = readdirSync(out).find((file) => file.endsWith('.zip')) ?? ''
  assert.ok(readFileSync(join(out, zip)).equals(archive))
})

test('runtime notices are verbatim copies of the installed licenses', () => {
  const modules = join(repo, 'node_modules')
  const notices = join(repo, 'public', 'notices')
  const copies: [string, string][] = [
    ['three.txt', 'three/LICENSE'],
    ['lucide.txt', 'lucide/LICENSE'],
    ['manrope.txt', '@fontsource-variable/manrope/LICENSE'],
    ['oswald.txt', '@fontsource-variable/oswald/LICENSE'],
    // The decoders three vendors, whose headers the build strips (plan 2.7.5).
    ['meshoptimizer.txt', 'meshoptimizer/LICENSE.md'],
    ['ktx-parse.txt', 'ktx-parse/LICENSE'],
  ]
  for (const [notice, license] of copies)
    assert.ok(
      readFileSync(join(notices, notice)).equals(readFileSync(join(modules, license))),
      notice,
    )
  // The build includes Vite's module preload helper, covered by the core section of its license.
  const vite = readFileSync(join(modules, 'vite', 'LICENSE.md'), 'utf8')
  const core = vite.slice(0, vite.indexOf('\n# Licenses of bundled dependencies'))
  assert.match(core, /^# Vite core license\n[\s\S]*MIT License[\s\S]*SOFTWARE\.\n$/)
  assert.equal(readFileSync(join(notices, 'vite.txt'), 'utf8'), core)
  // zstddec ships only inside three, so its notice is the upstream LICENSE recorded in
  // docs/assets.md, which carries the Zstandard BSD licence of the WebAssembly it embeds.
  const zstd = readFileSync(join(notices, 'zstddec.txt'), 'utf8')
  assert.match(zstd, /^The MIT License \(MIT\)\n\nCopyright \(c\) 2020 Don McCurdy\n/)
  assert.match(zstd, /BSD License\n\nFor Zstandard software/)
  assert.deepEqual(
    readdirSync(notices).sort(),
    [...copies.map(([notice]) => notice), 'vite.txt', 'zstddec.txt'].sort(),
  )
})

test('system unzip tools keep the execute bit', { skip: process.platform !== 'darwin' }, () => {
  const zip = join(scratch, 'check.zip')
  writeFileSync(zip, archive)
  for (const [tool, args] of [
    ['ditto', ['-x', '-k', zip, join(scratch, 'ditto')]],
    ['unzip', ['-q', zip, '-d', join(scratch, 'unzip')]],
  ] as const) {
    assert.equal(spawnSync(tool, args).status, 0, tool)
    const dir = join(scratch, tool, readdirSync(join(scratch, tool))[0])
    assert.equal(statSync(join(dir, 'Start Trestle.command')).mode & 0o777, 0o755, tool)
  }
})

test('release refuses hidden, linked, unexpected or incomplete builds', () => {
  const cases: [string, (dist: string) => void, RegExp][] = [
    ['dotfile', (dist) => writeFileSync(join(dist, '.env'), 'SECRET=1'), /hidden or unsafe/],
    ['hidden', (dist) => mkdirSync(join(dist, 'assets', '.cache')), /hidden or unsafe/],
    ['map', (dist) => writeFileSync(join(dist, 'assets', 'app.js.map'), '{}'), /unexpected file/],
    ['link', (dist) => symlinkSync(join(repo, 'package.json'), join(dist, 'p.json')), /symbolic/],
    ['index', (dist) => rmSync(join(dist, 'index.html')), /no index\.html/],
    ['notice', (dist) => writeFileSync(join(dist, 'notices', 'three.txt'), 'x'), /differs/],
  ]
  for (const [name, spoil, message] of cases) {
    const dist = fixtureDist(`bad-${name}`)
    spoil(dist)
    const out = join(scratch, `bad-out-${name}`)
    const result = release(dist, out)
    assert.equal(result.status, 1, name)
    assert.match(result.stderr, message, name)
    assert.throws(() => readdirSync(out), name)
  }
})

test('the extracted launcher serves only the static build to its own origin', async () => {
  const { child, ready, exited } = launch(
    ['--port', '0', '--no-open'],
    [process.execPath, join(packageDir, 'launcher.mjs')],
  )
  const port = await ready
  try {
    const host = { Host: `127.0.0.1:${port}` }
    const index = await get(port, '/', host)
    assert.equal(index.status, 200)
    assert.match(index.body, /Fixture/)
    assert.equal(index.headers['x-content-type-options'], 'nosniff')
    assert.equal(
      (await get(port, '/assets/app.js', host)).headers['content-type'],
      'text/javascript; charset=utf-8',
    )
    assert.equal((await get(port, '/notices/three.txt', host)).status, 200)
    for (const path of [
      '/assets/',
      '/assets',
      '/../launcher.mjs',
      '/%2e%2e/launcher.mjs',
      '/..%2fREADME.txt',
      '/launcher.mjs',
      '/README.txt',
      '/app/index.html',
      '/.DS_Store',
      '/missing.js',
    ]) {
      const response = await get(port, path, host)
      assert.equal(response.status, 404, path)
      assert.doesNotMatch(response.body, /<a |Index of|launcher|Trestle-/, path)
    }
    assert.equal((await get(port, '/', { Host: `localhost:${port}` })).status, 421)
    assert.equal((await get(port, '/', { ...host, Origin: 'http://evil.test' })).status, 403)
    assert.equal((await get(port, '/', { ...host, Origin: `http://localhost:${port}` })).status, 403)
    assert.equal((await get(port, '/', { ...host, 'Sec-Fetch-Site': 'cross-site' })).status, 403)
    assert.equal(
      (
        await get(port, '/', {
          ...host,
          Origin: `http://127.0.0.1:${port}`,
          'Sec-Fetch-Site': 'same-origin',
        })
      ).status,
      200,
    )
    assert.equal((await get(port, '/', host, 'POST')).status, 405)
    assert.equal((await get(port, '/', host, 'HEAD')).status, 200)
  } finally {
    assert.equal(await stop(child, exited), 0)
  }
})

test('an occupied port gives a clear error and leaves the other listener running', async () => {
  const other = createServer((socket) => {
    socket.on('error', () => {})
    socket.end('other\n')
  })
  await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve))
  const address = other.address()
  assert.ok(address && typeof address === 'object')
  try {
    const { exited, output } = launch(
      ['--port', String(address.port), '--no-open'],
      [process.execPath, join(packageDir, 'launcher.mjs')],
    )
    assert.equal(await exited, 1)
    assert.match(output(), new RegExp(`Port ${address.port} on 127\\.0\\.0\\.1 is already in use`))
    assert.match(output(), /Nothing was stopped/)
    assert.ok(other.listening)
  } finally {
    await new Promise((resolve) => other.close(resolve))
  }
})

test('Start Trestle.command runs the bundled launcher and stops cleanly on Control-C', {
  skip: process.platform === 'win32',
}, async () => {
  const { child, ready, exited, output } = launch(
    ['--port', '0', '--no-open'],
    [join(packageDir, 'Start Trestle.command')],
  )
  const port = await ready
  assert.match(output(), /Press Control-C to stop Trestle/)
  assert.equal((await get(port, '/', { Host: `127.0.0.1:${port}` })).status, 200)
  assert.equal(await stop(child, exited), 0)
  assert.match(output(), /Trestle stopped/)
})

test('the launcher serves from a folder with spaces and non-ASCII text', async () => {
  const placed = join(scratch, 'Café Päcké 日本')
  mkdirSync(placed, { recursive: true })
  extract(readZip(archive), placed)
  const dir = join(placed, readdirSync(placed)[0])
  const { child, ready, exited } = launch(
    ['--port', '0', '--no-open'],
    [process.execPath, join(dir, 'launcher.mjs')],
  )
  const port = await ready
  try {
    assert.equal((await get(port, '/', { Host: `127.0.0.1:${port}` })).status, 200)
  } finally {
    assert.equal(await stop(child, exited), 0)
  }
})

test('an old engine is stopped friendly and a symlinked entry still counts', () => {
  assert.match(nodeGuard('20.11.0') ?? 'silent', /needs Node\.js 24 or later/)
  assert.match(nodeGuard('22.17.0') ?? 'silent', /This is Node\.js 22\.17\.0/)
  assert.equal(nodeGuard('24.13.0'), null)
  const link = join(scratch, 'Café 日本 entry.mjs')
  symlinkSync(join(packageDir, 'launcher.mjs'), link)
  const url = pathToFileURL(join(packageDir, 'launcher.mjs')).href
  assert.equal(mainModule(url, link), true)
  assert.equal(mainModule(url, join(packageDir, 'README.txt')), false)
  assert.equal(mainModule(url, ''), false)
})

test('a faked old engine prints the stop and never serves', () => {
  const url = pathToFileURL(join(packageDir, 'launcher.mjs')).href
  const result = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `Object.defineProperty(process.versions, 'node', { value: '20.11.0' })
await import(${JSON.stringify(url)})`,
    ],
    { cwd: repo, encoding: 'utf8' },
  )
  assert.equal(result.status, 1)
  assert.match(result.stderr, /needs Node\.js 24 or later/)
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /running at/)
})
