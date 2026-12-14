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
const fail = (err: unknown) => {
  console.error(err)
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

async function start() {
  const film = new Film(canvas)
  canvas.dataset.renderer = 'webgl2'
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    fail(new Error('Graphics context lost'))
    status.textContent = 'The browser lost its graphics connection. Reload to restore the railway.'
  })
  const maps = await loadMaps((n, total) => {
    progress.value = (n / total) * 0.65
  })
  const game = new Railway(film, maps)
  game.onError = fail
  game.time = 0.15
  // Browser tests run on software WebGL, so their build draws economy frames from the first load.
  if (import.meta.env.MODE === 'e2e') game.setQuality('economy')
  status.textContent = 'Preparing Lichtensee…'
  progress.value = 0.78
  await new Promise(requestAnimationFrame)
  await game.replace(initializeLayout(lichtensee()), true)
  const ui = new Workbench(game, canvas)
  game.onFrame = () => ui.frame()
  progress.value = 1
  canvas.dataset.ready = 'true'
  game.start()
  requestAnimationFrame(() => {
    sheet.classList.add('complete')
    window.setTimeout(() => {
      if (sheet.classList.contains('complete')) sheet.hidden = true
    }, 480)
  })
}
start().catch(fail)
