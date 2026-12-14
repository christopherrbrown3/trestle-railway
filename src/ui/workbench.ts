import { Aperture, Camera, CircleHelp, EyeOff, RotateCcw, Settings2 } from 'lucide'
import { type Quality, qualityLevels } from '../view/camera-film.ts'
import { gestures, views } from '../view/cameras.ts'
import type { Railway } from '../view/railway.ts'
import { initializeLayout } from '../view/railway.ts'
import { lichtensee } from '../world/lichtensee.ts'
import { control, el, icon, Panels, safe, saveBlob } from './common.ts'
import { Desk, mount } from './desk.ts'

const keys: Record<string, string> = {
  ' ': 'pause',
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'reverse',
  arrowright: 'forward',
  h: 'hide',
  l: 'lights',
  b: 'brake',
  w: 'horn',
  p: 'photo',
  m: 'sound',
  '?': 'help',
  c: 'cycle',
}
const help = [
  ['Drag', 'Orbit or look around the cab'],
  ['Pinch or scroll', 'Zoom the lens'],
  ['Two fingers or Shift + drag', 'Pan in overview or close-up'],
  ['1 – 5', 'Choose a camera'],
  ['↑ ↓', 'Adjust throttle'],
  ['← →', 'Reverse or forward'],
  ['Space', 'Pause or resume'],
  ['B', 'Apply or release brakes'],
  ['W · L · M', 'Horn, headlights, sound'],
  ['P', 'Save a clean photograph'],
  ['H · Esc', 'Hide or restore controls'],
]
const presets = { auto: 'Auto', economy: 'Economy', fine: 'Fine', studio: 'Studio' }
const notes = {
  auto: 'Adapts to the current frame rate.',
  economy: 'Lower resolution and direct rendering for slower devices.',
  fine: 'Full lens effects at up to 2.9 megapixels.',
  studio: 'Sharper shadows and up to 5.1 megapixels. Best for photographs.',
}

export class Workbench {
  readonly game: Railway
  readonly desk: Desk
  readonly panels: Panels
  constructor(game: Railway, canvas: HTMLCanvasElement) {
    this.game = game
    mount()
    this.panels = new Panels()
    this.desk = new Desk(game, this.panels)
    el('#app').addEventListener('click', (e) => {
      const target =
        e.target instanceof Element ? e.target.closest<HTMLElement>('[data-action]') : undefined
      if (!target?.dataset.action) return
      void this.action(target.dataset.action, target).catch((err) => this.panels.report(err))
    })
    window.addEventListener('keydown', (e) => this.shortcut(e))
    gestures(canvas, game.rig, {
      panMode: () => game.building,
      tap: (x, y) => {
        if (this.desk.reveal()) return
        if (game.rig.free) {
          const p = game.ground(x, y)
          if (p) game.rig.center(p)
        }
      },
      move: () => {},
    })
  }
  frame() {
    this.desk.frame()
  }
  private shortcut(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (this.panels.dialog.open) return
    if (e.key === 'Escape') {
      if (!this.panels.pop.hidden) this.panels.dismiss(true)
      else this.desk.reveal()
      return
    }
    if (e.target instanceof HTMLInputElement && e.key.startsWith('Arrow')) return
    if (e.key === ' ' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))
      return
    const cmd =
      keys[e.key.toLowerCase()] ?? (/^[1-5]$/.test(e.key) ? `view-${Number(e.key) - 1}` : '')
    if (!cmd) return
    e.preventDefault()
    if (!e.repeat || cmd === 'up' || cmd === 'down')
      void this.action(cmd).catch((e) => this.panels.report(e))
  }
  private settings() {
    const { game, panels } = this
    const value = game.film.quality
    panels.open(
      'Picture settings',
      `<h3>Graphics quality</h3><div class="choices">${qualityLevels.map((q) => `<button type="button" data-action="level-${q}" aria-pressed="${q === value}">${presets[q]}</button>`).join('')}</div>
 <p id="quality-info">${notes[value]}</p>
 <div class="split"><h3>${icon(Aperture, 16)} Depth of field</h3><output id="blur-label"></output></div>
 <input aria-label="Depth of field" id="blur" type="range" step=".2" min="0" max="10" value="${game.rig.aperture}">
 <p>The driver’s cab keeps the track in focus. Economy mode skips lens effects.</p>
 <div class="split"><h3>Light</h3><span>Day to night</span></div><input id="hour" aria-label="Day to night" type="range" min="0" max="2" step=".01" value="${game.time}">
 <footer><button type="button" class="primary" data-action="close">Done</button></footer>`,
    )
    const blur = el<HTMLInputElement>('#blur')
    const onchange = () => {
      game.rig.aperture = Number(blur.value)
      el('#blur-label').textContent = game.rig.aperture ? game.rig.aperture.toFixed(1) : 'Off'
    }
    onchange()
    blur.oninput = onchange
    el<HTMLInputElement>('#hour').oninput = (e) => {
      game.time = Number((e.target as HTMLInputElement).value)
      this.desk.sync()
    }
  }
  private async action(cmd: string, trigger?: HTMLElement) {
    const { game, panels, desk } = this
    switch (cmd) {
      case 'dismiss':
        return panels.dismiss(true)
      case 'close':
        return panels.close()
      case 'menu':
        if (trigger)
          panels.show(
            trigger,
            'Trestle',
            [
              control('photo', 'Save photograph', Camera, 'Save photograph'),
              control('hide', 'Hide controls', EyeOff, 'Hide controls'),
              control('settings', 'Picture settings', Settings2, 'Picture settings'),
              control('help', 'Controls', CircleHelp, 'Controls'),
            ].join(''),
          )
        return
      case 'settings':
        return this.settings()
      case 'help':
        return panels.open(
          'Controls',
          `<dl>${help.map(([k, v]) => `<div><dt>${safe(k)}</dt><dd>${safe(v)}</dd></div>`).join('')}</dl><p>Sound starts when you turn it on or use the horn. Tap the scene to bring hidden controls back.</p>`,
        )
      case 'layouts':
        return panels.open(
          'Railway layouts',
          `<div class="album"><div><img src="./routes/lichtensee.jpg" alt="Trestle No. 614 on the arched river crossing"><h3>Lichtensee</h3><p>Follow the Alpen Express through a mountain village, across two stone viaducts and into the pines.</p>${control('restart', 'Restart Lichtensee', RotateCcw, 'Restart Lichtensee', 'class="primary"')}</div></div>`,
        )
      case 'restart':
        panels.close()
        await game.replace(initializeLayout(lichtensee()), true)
        game.paused = false
        desk.sync()
        return
      case 'photo': {
        panels.close()
        const photo = await game.photo()
        saveBlob(photo, `${game.layout.name} - ${game.view}.png`)
        panels.toast('Photograph saved')
        return
      }
      case 'cycle':
        return desk.choose(views[(views.indexOf(game.view) + 1) % views.length])
      case 'drive':
        return desk.choose('follow')
      case 'build':
        return desk.choose('overview')
    }
    if (cmd.startsWith('level-')) {
      const value = cmd.slice(6) as Quality
      game.setQuality(value)
      for (const button of document.querySelectorAll<HTMLElement>('.choices button'))
        button.setAttribute('aria-pressed', String(button.dataset.action === cmd))
      el('#quality-info').textContent = notes[value]
      return
    }
    return desk.action(cmd, trigger)
  }
}
