// Packages an existing, verified dist/ into a portable private ZIP under artifacts/.
// Usage: npm run verify && node scripts/release.mjs [--dist <dir>] [--out <dir>]
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { safeSegments, TYPES } from './launcher.mjs'

const repo = resolve(import.meta.dirname, '..')

const ALLOWED = new Set(Object.keys(TYPES))

function option(name, fallback) {
  const at = process.argv.indexOf(name)
  if (at === -1) return fallback
  const value = process.argv[at + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} needs a directory`)
  return resolve(value)
}

function git(...args) {
  try {
    return execFileSync('git', args, {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null
  }
}

/** Lists the build's files, refusing anything the launcher would not serve. */
export function collectBuild(dist) {
  if (!lstatSync(join(dist, 'index.html'), { throwIfNoEntry: false })?.isFile())
    throw new Error(`${dist} has no index.html. Run npm run verify first.`)
  const files = []
  for (const name of readdirSync(dist, { recursive: true })) {
    const path = join(dist, name)
    const rel = relative(dist, path).split(/[\\/]/).join('/')
    const stats = lstatSync(path)
    if (stats.isSymbolicLink()) throw new Error(`Refusing symbolic link ${rel}`)
    if (!safeSegments(`/${rel}`)) throw new Error(`Refusing hidden or unsafe path ${rel}`)
    if (stats.isDirectory()) continue
    if (!stats.isFile()) throw new Error(`Refusing special file ${rel}`)
    if (!ALLOWED.has(extname(rel).toLowerCase())) throw new Error(`Refusing unexpected file ${rel}`)
    files.push(rel)
  }
  const notices = files.filter((file) => /^notices\/[^/]+\.txt$/.test(file))
  if (notices.length === 0) throw new Error('The build has no notices/*.txt license texts')
  const source = join(repo, 'public', 'notices')
  if (existsSync(source))
    for (const name of readdirSync(source)) {
      const built = join(dist, 'notices', name)
      if (!existsSync(built) || !readFileSync(built).equals(readFileSync(join(source, name))))
        throw new Error(`notices/${name} in the build differs from public/notices. Rebuild first.`)
    }
  return files.sort()
}

function dosTime(date) {
  const year = Math.max(date.getUTCFullYear(), 1980)
  return {
    time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  }
}

/** Writes a ZIP with Unix permissions so the launcher keeps its execute bit when unzipped. */
export function zip(entries, date) {
  const { time, day } = dosTime(date)
  const locals = []
  const centrals = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const directory = entry.name.endsWith('/')
    const raw = entry.data ?? Buffer.alloc(0)
    const packed = raw.length ? deflateRawSync(raw, { level: 9 }) : raw
    const deflate = packed.length < raw.length
    const body = deflate ? packed : raw
    const crc = crc32(raw)
    const mode = directory ? 0o40755 : entry.executable ? 0o100755 : 0o100644
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(deflate ? 8 : 0, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(day, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE((3 << 8) | 20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(deflate ? 8 : 0, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(day, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(((mode << 16) | (directory ? 0x10 : 0)) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    locals.push(local, name, body)
    centrals.push(central, name)
    offset += local.length + name.length + body.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  if (offset > 0xffffffff || entries.length > 0xffff) throw new Error('Package too large for ZIP32')
  return Buffer.concat([...locals, directory, end])
}

/** Name of the per-file checksum list at the package root. */
export const MANIFEST = 'app.sha256'

/** One "hash  app/path" line per packaged app file, sorted, for shasum -a 256 -c. */
export function manifest(dist, files) {
  return files
    .map(
      (file) =>
        `${createHash('sha256')
          .update(readFileSync(join(dist, file)))
          .digest('hex')}  app/${file}\n`,
    )
    .join('')
}

function readme(version, commit) {
  return `Trestle ${version} · private build ${commit}

A model railway workshop that runs in your browser from this folder. Nothing is installed
and nothing is downloaded.

Mac
  1. Install Node.js 24 or later once (Homebrew: brew install node).
  2. Double-click "Start Trestle.command". The first time, macOS may ask: Control-click it,
     choose Open, then Open again.
  3. Safari opens http://127.0.0.1:4272/. Keep the Terminal window open while you play.
  4. Press Control-C in that window to stop.

Windows or Linux
  With Node.js 24 or later, run from this folder:  node launcher.mjs
  Then open http://127.0.0.1:4272/ if no browser opens.

Saved layouts belong to the browser and the exact address http://127.0.0.1:4272/, so keep
that address and keep this folder anywhere you like. If the port is busy, Trestle stops and
says so without touching the other program. Options: node launcher.mjs --help

To check the app files, run in this folder:  shasum -a 256 -c app.sha256
Windows PowerShell checks the same list:
  Get-Content app.sha256 | ForEach-Object { $want, $path = $_.Split('  ')
    if ((Get-FileHash -Algorithm SHA256 $path).Hash -ne $want.ToUpper()) { "MISMATCH $path" } }
Third-party licenses are in app/notices/. Private: do not redistribute.
`
}

function main() {
  const dist = option('--dist', join(repo, 'dist'))
  const out = option('--out', join(repo, 'artifacts'))
  const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'))
  const files = collectBuild(dist)
  const commit = git('rev-parse', '--short=10', 'HEAD') || 'unknown'
  const status = git('status', '--porcelain', '--untracked-files=no')
  // Only a clean reading claims an unmodified package, so a failing status marks the name
  // modified while a folder with no git metadata keeps the plain unknown label.
  const dirty = status === null ? commit !== 'unknown' : status !== ''
  const label = `${commit}${dirty ? '-modified' : ''}`
  const epoch = Number(process.env.SOURCE_DATE_EPOCH || git('log', '-1', '--format=%ct') || 0)
  const date = epoch ? new Date(epoch * 1000) : new Date()
  const top = `Trestle-${pkg.version}`
  const entries = [
    { name: `${top}/` },
    { name: `${top}/README.txt`, data: Buffer.from(readme(pkg.version, label)) },
    {
      name: `${top}/Start Trestle.command`,
      data: readFileSync(join(repo, 'scripts', 'Start Trestle.command')),
      executable: true,
    },
    {
      name: `${top}/launcher.mjs`,
      data: readFileSync(join(repo, 'scripts', 'launcher.mjs')),
      executable: true,
    },
    { name: `${top}/app/` },
  ]
  const directories = new Set()
  for (const file of files) {
    const parts = file.split('/')
    for (let i = 1; i < parts.length; i++) {
      const dir = `${parts.slice(0, i).join('/')}/`
      if (!directories.has(dir)) {
        directories.add(dir)
        entries.push({ name: `${top}/app/${dir}` })
      }
    }
    entries.push({ name: `${top}/app/${file}`, data: readFileSync(join(dist, file)) })
  }
  entries.push({ name: `${top}/${MANIFEST}`, data: Buffer.from(manifest(dist, files)) })
  const archive = zip(entries, date)
  mkdirSync(out, { recursive: true })
  const target = join(out, `trestle-${pkg.version}-${label}.zip`)
  writeFileSync(target, archive)
  const sha = createHash('sha256').update(archive).digest('hex')
  writeFileSync(`${target}.sha256`, `${sha}  trestle-${pkg.version}-${label}.zip\n`)
  console.log(`${relative(process.cwd(), target)}`)
  console.log(
    `${files.length} app files, ${(archive.length / 1048576).toFixed(2)} MiB, sha256 ${sha}`,
  )
  if (dirty) console.warn('Tracked files have uncommitted changes; the name ends in -modified.')
}

if (import.meta.main) {
  try {
    main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
