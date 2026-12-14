#!/usr/bin/env node
// Trestle local launcher. Serves the bundled static build from ./app on a numeric loopback
// origin. Single file, Node.js 24+ standard library only, no network calls beyond loopback.
import { execFile } from 'node:child_process'
import { constants, realpathSync } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HOST = '127.0.0.1'
export const DEFAULT_PORT = 4272
const MIN_NODE = 24

export const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ktx2': 'image/ktx2',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
}

/** Maps a request target to safe path segments, or null when it must be refused. */
export function safeSegments(target) {
  if (typeof target !== 'string' || !target.startsWith('/') || target.startsWith('//')) return null
  const pathname = target.split(/[?#]/, 1)[0]
  if (pathname === '/') return ['index.html']
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  for (const char of decoded) {
    const code = char.charCodeAt(0)
    if (code < 0x20 || code === 0x7f || char === '\\' || char === ':') return null
  }
  const segments = decoded.slice(1).split('/')
  for (const segment of segments) {
    // Empty segments (// or a trailing slash) would name directories; dot segments cover
    // ".", "..", dotfiles and hidden directories.
    if (segment === '' || segment.startsWith('.')) return null
  }
  return segments
}

function refuse(res, status, message) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(`${message}\n`)
}

/** Creates the static file server. It is not listening until listen() is called. */
export async function createTrestleServer(root) {
  const realRoot = await realpath(root)
  const index = await lstat(join(realRoot, 'index.html')).catch(() => null)
  if (!index?.isFile()) throw new Error(`No index.html in ${root}`)
  const server = createServer(async (req, res) => {
    try {
      const address = server.address()
      const origin = `http://${HOST}:${address.port}`
      if (req.headers.host !== `${HOST}:${address.port}`) return refuse(res, 421, 'Unexpected host')
      if (req.headers.origin !== undefined && req.headers.origin !== origin)
        return refuse(res, 403, 'Unexpected origin')
      const site = req.headers['sec-fetch-site']
      if (site !== undefined && site !== 'same-origin' && site !== 'none')
        return refuse(res, 403, 'Unexpected origin')
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD')
        return refuse(res, 405, 'Method not allowed')
      }
      const segments = safeSegments(req.url)
      if (!segments) return refuse(res, 404, 'Not found')
      const type = TYPES[extname(segments.at(-1)).toLowerCase()]
      if (!type) return refuse(res, 404, 'Not found')
      const candidate = join(realRoot, ...segments)
      // Refuse symbolic links anywhere along the way and anything that is not a regular file.
      const real = await realpath(candidate).catch(() => null)
      if (real !== candidate || !real.startsWith(realRoot + sep)) return refuse(res, 404, 'Not found')
      const handle = await open(real, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)).catch(
        () => null,
      )
      if (!handle) return refuse(res, 404, 'Not found')
      const stats = await handle.stat()
      if (!stats.isFile()) {
        await handle.close()
        return refuse(res, 404, 'Not found')
      }
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': type,
        'Content-Length': stats.size,
        'Cache-Control':
          segments[0] === 'assets' ? 'public, max-age=31536000, immutable' : 'no-cache',
        'X-Trestle': 'launcher',
      })
      if (req.method === 'HEAD') {
        await handle.close()
        return res.end()
      }
      const stream = handle.createReadStream()
      stream.on('error', () => res.destroy())
      stream.pipe(res)
    } catch {
      if (!res.headersSent) refuse(res, 500, 'Server error')
      else res.destroy()
    }
  })
  server.on('clientError', (_error, socket) => socket.destroy())
  return server
}

/** Resolves true when something already accepts connections on the loopback port. */
export function portOccupied(port) {
  return new Promise((resolve) => {
    const socket = connect({ host: HOST, port })
    socket.setTimeout(800)
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('timeout', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

export function parseArgs(argv) {
  const options = { port: DEFAULT_PORT, open: true }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--no-open') options.open = false
    else if (arg === '--help' || arg === '-h') options.help = true
    else if (arg === '--port' || arg.startsWith('--port=')) {
      const value = arg === '--port' ? argv[++i] : arg.slice('--port='.length)
      if (!/^\d{1,5}$/.test(value ?? ''))
        throw new Error(`--port needs a number, got "${value ?? ''}"`)
      const port = Number(value)
      if (port !== 0 && (port < 1024 || port > 65535))
        throw new Error('--port must be 0 (any free port) or between 1024 and 65535')
      options.port = port
    } else throw new Error(`Unknown option ${arg}`)
  }
  return options
}

function openBrowser(url) {
  const done = (error) => {
    if (error) console.log(`Open ${url} in your browser.`)
  }
  if (process.platform === 'darwin') {
    execFile('/usr/bin/open', ['-a', 'Safari', url], (error) => {
      if (error) execFile('/usr/bin/open', [url], done)
    })
  } else if (process.platform === 'win32') {
    execFile('rundll32', ['url.dll,FileProtocolHandler', url], done)
  } else execFile('xdg-open', [url], done)
}

const HELP = `Usage: node launcher.mjs [--port <number>] [--no-open]

Serves Trestle at http://${HOST}:${DEFAULT_PORT}/ from the app folder beside this file.
  --port <number>  Use another port (1024-65535, or 0 for any free port). Saved layouts
                   belong to the exact address, so a different port starts with an empty shelf.
  --no-open        Do not open a browser.
Press Control-C to stop.`

/** The friendly stop for an engine older than the launcher, or null when it is new enough. */
export function nodeGuard(version = process.versions.node) {
  const [major] = version.split('.').map(Number)
  return major < MIN_NODE
    ? `Trestle needs Node.js ${MIN_NODE} or later. This is Node.js ${version}.`
    : null
}

/** True when this module is the entry point. import.meta.main arrives too late for Node 20
 *  and early Node 22, so the standard library compares the resolved module path with the
 *  resolved argument, which also survives symlinks and paths holding spaces. */
export function mainModule(moduleUrl = import.meta.url, argv1 = process.argv[1]) {
  if (typeof argv1 !== 'string' || argv1 === '') return false
  try {
    return realpathSync(fileURLToPath(moduleUrl)) === realpathSync(argv1)
  } catch {
    return false
  }
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`${error.message}\n\n${HELP}`)
    return 2
  }
  if (options.help) {
    console.log(HELP)
    return 0
  }
  const root = join(import.meta.dirname, 'app')
  let server
  try {
    server = await createTrestleServer(root)
  } catch {
    console.error(`Trestle could not find its app folder at ${root}. Unzip the whole package again.`)
    return 1
  }
  const busy = () => {
    console.error(
      `Port ${options.port} on ${HOST} is already in use. Trestle may already be running: ` +
        `look for its Terminal window or open http://${HOST}:${options.port}/ in Safari.\n` +
        'Nothing was stopped. Close the other program, or press Control-C in its window, then try again.',
    )
    return 1
  }
  if (options.port !== 0 && (await portOccupied(options.port))) return busy()
  const listening = await new Promise((resolve) => {
    server.once('error', (error) => resolve(error))
    server.listen({ host: HOST, port: options.port, exclusive: true }, () => resolve(null))
  })
  if (listening) {
    if (listening.code === 'EADDRINUSE') return busy()
    console.error(`Trestle could not start: ${listening.message}`)
    return 1
  }
  const url = `http://${HOST}:${server.address().port}/`
  console.log(`Trestle is running at ${url}`)
  if (server.address().port !== DEFAULT_PORT)
    console.log(
      `Layouts saved here stay with this address; the usual address is port ${DEFAULT_PORT}.`,
    )
  console.log('Keep this window open while you play. Press Control-C to stop Trestle.')
  // Open a browser only for a person at a terminal, never for scripts or tests.
  if (options.open && process.stdin.isTTY && process.stdout.isTTY) openBrowser(url)

  return new Promise((resolve) => {
    let stopping = false
    const stop = () => {
      if (stopping) return
      stopping = true
      server.close(() => {
        console.log('\nTrestle stopped. You can close this window.')
        resolve(0)
      })
      server.closeAllConnections()
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
    process.once('SIGHUP', stop)
  })
}

// The guard runs on every engine, so an old Node speaks instead of closing silently.
const guard = nodeGuard()
if (guard) {
  console.error(guard)
  process.exitCode = 1
} else if (mainModule()) process.exitCode = await main()
