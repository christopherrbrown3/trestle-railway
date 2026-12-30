import { Aperture, Camera, CircleHelp, ClipboardCopy, EyeOff, Info, Save, Settings2 } from 'lucide'
import { Vector3 } from 'three'
import { trainAt } from '../editor/pick.ts'
import type { Point } from '../rail/index.ts'
import { build, builtLabel, reportText, shortCommit, versionLabel } from '../version.ts'
import { type Quality, qualityLevels } from '../view/camera-film.ts'
import { gestures, type View, viewNames, views } from '../view/cameras.ts'
import type { Railway } from '../view/railway.ts'
import { Collection } from './collection.ts'
import { control, el, icon, lightName, Panels, safe, saveBlob } from './common.ts'
import { Desk, mount } from './desk.ts'
import { buildHelp, Editor } from './editor.ts'

const keys: Record<string, string> = {
  ' ': 'pause',
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'reverse',
  arrowright: 'forward',
  w: 'up',
  s: 'down',
  a: 'reverse',
  d: 'forward',
  h: 'hide',
  l: 'lights',
  b: 'brake',
  q: 'horn',
  n: 'bell',
  p: 'photo',
  m: 'sound',
  '?': 'help',
  c: 'cycle',
}
const cameraNotes: Record<View, string> = {
  follow: 'Chase the train from behind',
  cab: 'Ride along in the cab',
  trackside: 'Watch the train go by',
  overview: 'Look down on the whole layout',
  macro: 'Study the details up close',
}
const help = [
  ['Drag', 'Orbit or look around the cab'],
  ['Pinch or scroll', 'Zoom the lens'],
  ['Two fingers or Shift + drag', 'Pan in overview or close-up'],
  ...views.map((view, i) => [`${i + 1} ${viewNames[view]}`, cameraNotes[view]]),
  ['C', 'Cycle through the cameras'],
  ['W S · ↑ ↓', 'Adjust throttle'],
  ['A D · ← →', 'Reverse or forward'],
  ['Space', 'Pause or resume'],
  ['B', 'Apply or release brakes'],
  ['Q', 'Sound the horn or whistle'],
  ['N', 'Ring the bell, on engines that carry one'],
  ['L', 'Headlights on or off'],
  ['M', 'Sound on or off'],
  ['P', 'Save a clean photograph'],
  ['H · Esc', 'Hide or restore controls'],
]
const presets = { auto: 'Auto', economy: 'Economy', fine: 'Fine', studio: 'Studio' }
const notes = {
  auto: 'Adapts to the current frame rate, with simpler water.',
  economy: 'Lower resolution, direct rendering and simpler water for slower devices.',
  fine: 'Full lens effects at up to 2.9 megapixels. Water reflects the railway where supported.',
  studio:
    'Sharper shadows and up to 5.1 megapixels, with live water reflections where supported. Best for photographs.',
}

/** Whether the key goes into a text field, where letters belong to the text. */
function typing(e: KeyboardEvent) {
  const t = e.target
  return (
    t instanceof HTMLTextAreaElement ||
    (t instanceof HTMLElement && t.isContentEditable) ||
    (t instanceof HTMLInputElement && !['range', 'checkbox', 'radio'].includes(t.type))
  )
}

/** The quiet build line at the foot of the Controls guide, with the way to the details. */
function versionFooter() {
  return `<footer class="build"><span data-version>Trestle ${safe(versionLabel(build))}</span><button type="button" data-action="about">${icon(Info, 18)}<span>About and bug report</span></button></footer>`
}

export class Workbench {
  readonly game: Railway
  readonly desk: Desk
  readonly panels: Panels
  readonly editor: Editor
  readonly collection: Collection
  constructor(game: Railway, canvas: HTMLCanvasElement) {
    this.game = game
    mount()
    el('.modes').hidden = false
    this.panels = new Panels()
    this.desk = new Desk(game, this.panels)
    this.editor = new Editor(game, this.panels, this.desk)
    this.collection = new Collection(game, this.panels, this.editor.session, (build) => {
      this.editor.loaded(build)
      this.desk.sync()
    })
    el('#app').addEventListener('click', (e) => {
      const target =
        e.target instanceof Element ? e.target.closest<HTMLElement>('[data-action]') : undefined
      if (!target?.dataset.action) return
      void this.action(target.dataset.action, target).catch((err) => this.panels.report(err))
    })
    window.addEventListener('keydown', (e) => this.shortcut(e))
    const editor = this.editor
    gestures(canvas, game.rig, {
      panMode: () => game.building,
      // While the controls are hidden, a press on the scene is a tap that brings them back,
      // rather than a stroke for an editor nobody can see.
      begin: (x, y) => game.building && !this.desk.concealed && editor.begin(x, y),
      end: () => editor.end(),
      tap: (x, y) => {
        if (this.desk.reveal()) return
        if (game.building) editor.tap(x, y)
        else if (this.drive(x, y)) return
        else if (game.rig.free) {
          const p = game.ground(x, y)
          if (p) game.rig.center(p)
        }
      },
      move: (x, y) => editor.move(x, y),
    })
    // Only the browser-test build (vite --mode e2e) exposes the railway; production compiles it out.
    if (import.meta.env.MODE === 'e2e')
      Object.assign(window, { trestle: { game, editor: this.editor } })
  }
  frame() {
    this.desk.frame()
    this.editor.frame()
  }
  /** A tap on a train in the running scene puts that train on the controller. */
  private drive(x: number, y: number) {
    const { game } = this
    const project = (p: Point) => game.project(new Vector3(p.x, p.y, p.z))
    const id = trainAt(game.layout, game.graph, project, x, y)
    const train = game.layout.trains.find((t) => t.id === id)
    if (!train) return false
    game.active = train.id
    this.panels.dismiss()
    this.desk.sync()
    this.panels.toast(`Driving ${train.name}`)
    return true
  }
  private shortcut(e: KeyboardEvent) {
    const plain = !(e.metaKey || e.ctrlKey || e.altKey)
    if (this.panels.dialog.open) {
      // Picture settings hides the controls beside the live picture, so H brings them back
      // there too, as it does everywhere else. Esc closes any dialog by itself.
      if (plain && e.key.toLowerCase() === 'h' && this.panels.dialog.matches('.live') && !typing(e)) {
        e.preventDefault()
        this.panels.close()
      }
      return
    }
    // Esc brings hidden controls back before the editor sees it, so a selection or the
    // crosshair cannot keep them away.
    if (plain && e.key === 'Escape' && this.panels.pop.hidden && this.desk.reveal()) return
    if (this.game.building && this.editor.key(e)) return
    if (!plain) return
    if (e.key === 'Escape') {
      if (!this.panels.pop.hidden) this.panels.dismiss(true)
      else this.desk.reveal()
      return
    }
    if (e.target instanceof HTMLInputElement && e.key.startsWith('Arrow')) return
    // Letters typed into a text field stay there.
    if (typing(e)) return
    if (e.key === ' ' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))
      return
    const cmd =
      keys[e.key.toLowerCase()] ?? (/^[1-5]$/.test(e.key) ? `view-${Number(e.key) - 1}` : '')
    if (!cmd) return
    // While building, the train controls and cameras stay with the editor.
    if (this.game.building && !['hide', 'photo', 'sound', 'help'].includes(cmd)) return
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
 <div class="split"><h3>Light</h3><output id="hour-label" for="hour"></output></div><input id="hour" aria-label="Light, day to night" type="range" min="0" max="2" step=".01" value="${game.time}">
 <footer><button type="button" class="primary" data-action="close">Done</button></footer>`,
      false,
      true,
    )
    const blur = el<HTMLInputElement>('#blur')
    const onchange = () => {
      game.rig.aperture = Number(blur.value)
      el('#blur-label').textContent = game.rig.aperture ? game.rig.aperture.toFixed(1) : 'Off'
    }
    onchange()
    blur.oninput = onchange
    const hour = el<HTMLInputElement>('#hour')
    const showHour = () => {
      const name = lightName(game.time)
      el('#hour-label').textContent = name
      hour.setAttribute('aria-valuetext', name)
    }
    showHour()
    hour.oninput = () => {
      game.time = Number(hour.value)
      showHour()
      this.desk.sync()
    }
  }
  /** The build line, the details a bug report needs and a button that copies them. */
  private about() {
    const report = this.report()
    const built = builtLabel(build.builtAt)
    this.panels.open(
      'About Trestle',
      `<p class="build" data-version>Trestle ${safe(versionLabel(build))}</p>
 <dl><div><dt>Version</dt><dd>${safe(build.version)}</dd></div><div><dt>Commit</dt><dd>${safe(shortCommit(build.commit))}${build.modified ? ' with changes' : ''}</dd></div><div><dt>Built</dt><dd>${safe(built)}</dd></div></dl>
 <h3>Bug report details</h3>
 <p>Paste these at the top of a defect report. They name this build, the browser, the screen and the graphics card. They contain no layouts or personal files.</p>
 <textarea id="report" readonly rows="${report.split('\n').length + 3}" aria-label="Bug report details" spellcheck="false">${safe(report)}</textarea>
 <footer><p id="copied" role="status"></p><button type="button" class="primary" data-action="copy-report">${icon(ClipboardCopy, 18)}<span>Copy details for a bug report</span></button></footer>`,
    )
  }
  /** Everything a developer asks for first, as plain text. */
  report() {
    const { game } = this
    const gl = game.film.renderer.getContext()
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    return reportText(build, {
      url: `${location.origin}${location.pathname}`,
      userAgent: navigator.userAgent,
      touchPoints: navigator.maxTouchPoints,
      screen: { width: screen.width, height: screen.height },
      viewport: { width: innerWidth, height: innerHeight },
      pixelRatio: devicePixelRatio,
      quality: presets[game.film.quality],
      renderer,
      layout: game.layout.name,
      camera: viewNames[game.view],
      building: game.building,
    })
  }
  /**
   * Copies through the clipboard API, or by selecting the text where that is refused, and
   * says which happened. The text stays selectable in the dialog either way.
   */
  private async copyReport() {
    const area = el<HTMLTextAreaElement>('#report')
    const status = el('#copied')
    area.value = this.report()
    let copied = false
    try {
      await navigator.clipboard.writeText(area.value)
      copied = true
    } catch {
      area.focus()
      area.select()
      copied = document.execCommand('copy')
    }
    status.textContent = copied
      ? 'Copied. Paste the details into your report.'
      : 'Copying was refused. Select the details above and copy them.'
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
              control('save', 'Save layout', Save, 'Save layout'),
              control('photo', 'Save photograph', Camera, 'Save photograph'),
              control('hide', 'Hide controls', EyeOff, 'Hide controls'),
              control('settings', 'Picture settings', Settings2, 'Picture settings'),
              control('help', 'Controls', CircleHelp, 'Controls'),
              control('about', 'About and bug report', Info, 'About and bug report'),
              `<p class="build" data-version>Trestle ${safe(versionLabel(build))}</p>`,
            ].join(''),
          )
        return
      case 'settings':
        return this.settings()
      case 'help': {
        const rows = game.building ? buildHelp : help
        const tail = game.building
          ? 'Every change can be undone. Run returns to the trains where you left them.'
          : 'Sound starts when you turn it on or use the horn or whistle. Tap a train to drive it, or choose one with Trains and switches at the bottom right, which names the train you drive. In Overview and Close-up, tapping the ground recentres the view. Close this dialog and tap the scene: hidden controls return and the keys answer.'
        return panels.open(
          game.building ? 'Building' : 'Controls',
          `<dl class="keys" style="--rows: ${Math.ceil(rows.length / 2)}">${rows.map(([k, v]) => `<div><dt>${safe(k)}</dt><dd>${safe(v)}</dd></div>`).join('')}</dl><p>${tail}</p>${versionFooter()}`,
          true,
        )
      }
      case 'about':
        return this.about()
      case 'copy-report':
        return this.copyReport()
      case 'layouts':
        panels.dismiss()
        return this.collection.browse()
      case 'save':
        panels.dismiss()
        return this.collection.save()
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
        return this.editor.leave()
      case 'build':
        return this.editor.enter()
    }
    if (cmd.startsWith('ed-')) return this.editor.action(cmd, trigger)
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
