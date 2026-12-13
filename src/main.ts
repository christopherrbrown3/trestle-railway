import { WebGLRenderer } from 'three'

const canvas = document.querySelector<HTMLCanvasElement>('#railway')
const status = document.querySelector('#loading p')
if (!canvas || !status) throw new Error('Missing workbench')
try {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  renderer.setClearColor(0x152822)
  renderer.clear()
  canvas.dataset.renderer = 'webgl2'
  status.textContent = 'Graphics ready'
} catch {
  status.textContent =
    'Trestle needs WebGL 2. Enable graphics acceleration or try a different browser, then reload.'
}
