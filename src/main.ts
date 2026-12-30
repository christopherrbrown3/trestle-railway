import { el } from './ui/common.ts'
import { Workbench } from './ui/workbench.ts'
import { Film } from './view/camera-film.ts'
import { loadMaps } from './view/materials.ts'
import { initializeLayout, Railway } from './view/railway.ts'
import { lichtensee } from './world/lichtensee.ts'

const canvas = el<HTMLCanvasElement>('#railway')
const sheet = el('#loading')
const status = el('#loading p')
const progress = el<HTMLProgressElement>('#loading progress')
const app = el('#app')
/** The controls' shortcuts listen on the window. Hold them while the sheet is up. */
const holdKeys = (e: KeyboardEvent) => {
  if (!(e.target instanceof Node && sheet.contains(e.target))) e.stopImmediatePropagation()
}
/**
 * Keep the controls out of sight, out of the accessibility tree and deaf to keys while the
 * loading sheet covers the table, so nobody reads a speed or pauses a train they cannot see.
 */
function conceal(on: boolean) {
  app.inert = on
  app.style.visibility = on ? 'hidden' : ''
  if (on) window.addEventListener('keydown', holdKeys, true)
  else window.removeEventListener('keydown', holdKeys, true)
}
conceal(true)
const fail = (err: unknown) => {
  console.error(err)
  conceal(true)
  sheet.hidden = false
  sheet.classList.remove('complete')
  progress.hidden = true
  status.textContent = canvas.dataset.renderer
    ? 'The railway could not be drawn. Check that all the project files are present.'
    : 'Trestle needs WebGL 2. Enable graphics acceleration or try another browser.'
  const retry = el('#retry')
  retry.hidden = false
  retry.onclick = () => window.location.reload()
}

/** Set once the sheet first clears, after which a lost graphics context can come back. */
let running = false
let reconnecting = 0
const lostForGood = () => {
  fail(new Error('Graphics context lost'))
  status.textContent = 'The browser lost its graphics connection. Reload to restore the railway.'
}

async function start() {
  const film = new Film(canvas)
  canvas.dataset.renderer = 'webgl2'
  // Asking for the context back lets the browser restore it, for example after a phone
  // reclaims graphics memory from a background tab. Three.js then uploads everything again.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    if (!running) return lostForGood()
    conceal(true)
    sheet.hidden = false
    sheet.classList.remove('complete')
    progress.hidden = true
    status.textContent = 'Reconnecting to the graphics card…'
    reconnecting = window.setTimeout(() => {
      reconnecting = 0
      lostForGood()
    }, 8000)
  })
  canvas.addEventListener('webglcontextrestored', () => {
    if (!running || !reconnecting) return
    window.clearTimeout(reconnecting)
    reconnecting = 0
    sheet.classList.add('complete')
    sheet.hidden = true
    conceal(false)
  })
  const maps = await loadMaps((n, total) => {
    progress.value = (n / total) * 0.65
  })
  const game = new Railway(film, maps)
  game.onError = fail
  // The table draws behind the sheet but nothing moves until the sheet has gone.
  game.waiting = true
  // Only the browser-test build (vite --mode e2e) reaches this; production compiles it out.
  if (import.meta.env.MODE === 'e2e') testBuild(film, game)
  status.textContent = 'Preparing Lichtensee…'
  progress.value = 0.78
  await new Promise(requestAnimationFrame)
  await game.replace(initializeLayout(lichtensee()), true)
  const ui = new Workbench(game, canvas)
  game.onFrame = () => ui.frame()
  progress.value = 1
  canvas.dataset.ready = 'true'
  game.start()
  // Fade the sheet, then start the railway and show its controls. Reduced motion has no
  // fade, so the railway starts at once. A failure meanwhile keeps the sheet and the hold.
  const fade = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 480
  requestAnimationFrame(() => {
    sheet.classList.add('complete')
    window.setTimeout(() => {
      if (!sheet.classList.contains('complete')) return
      sheet.hidden = true
      game.waiting = false
      running = true
      conceal(false)
    }, fade)
  })
}
/**
 * Browser tests run on software WebGL, so their build draws economy frames from the first
 * load. A software renderer takes from most of a second to several seconds to draw each
 * picture, so there the next picture waits until a fence shows the last one finished, plus
 * a short rest, while animation, simulation, input and Playwright's own frame checks keep
 * running every frame. WebKit hides the renderer's name, so pictures that each hold up the
 * next frame count as software drawing too. Without the rest, one click on a large board
 * waits behind a run of pictures and can outlast its timeout.
 * Each submitted picture is counted on the canvas so tests can wait for real drawing.
 */
function testBuild(film: Film, game: Railway) {
  game.setQuality('economy')
  const gl = film.renderer.getContext() as WebGL2RenderingContext
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '')
  let software = /swiftshader|llvmpipe|software/i.test(name)
  const rest = 250
  // Three in a row, so one stall while shaders compile on a graphics card does not count.
  const slow = { after: 500, count: 3 }
  let slowInARow = 0
  let began: number | null = null
  const draw = film.draw.bind(film)
  let drawn = 0
  let fence: WebGLSync | null = null
  let finished = Number.NEGATIVE_INFINITY
  film.draw = (...args) => {
    // The first call after a picture tells how long that picture held up the page.
    if (!software && began !== null) {
      slowInARow = performance.now() - began > slow.after ? slowInARow + 1 : 0
      began = null
      software = slowInARow >= slow.count
      canvas.dataset.software = String(software)
    }
    if (software) {
      if (fence) {
        const state = gl.clientWaitSync(fence, gl.SYNC_FLUSH_COMMANDS_BIT, 0)
        if (state === gl.TIMEOUT_EXPIRED) return
        gl.deleteSync(fence)
        fence = null
        finished = performance.now()
      }
      if (performance.now() - finished < rest) return
    }
    began = performance.now()
    draw(...args)
    if (software) fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    canvas.dataset.drawn = String(++drawn)
  }
  canvas.dataset.software = String(software)
}
start().catch(fail)
