import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleStop,
  Eye,
  EyeOff,
  Focus,
  GitBranch,
  Menu,
  Moon,
  Orbit,
  Pause,
  Play,
  Route,
  Sun,
  Sunset,
  TrainFront,
  TrainFrontTunnel,
  TrainTrack,
  Video,
  Volume2,
  VolumeX,
  Whistle,
} from 'lucide'
import { switchLocked } from '../rail/index.ts'
import { hasBell, hornName, voiceOf } from '../sound.ts'
import { type View, viewNames, views } from '../view/cameras.ts'
import { powerSetting, setBrake, setPower } from '../view/operating.ts'
import type { Railway } from '../view/railway.ts'
import { clamp } from '../world/math.ts'
import { control, el, icon, type Panels, pressed, safe } from './common.ts'

const lens = { follow: Video, cab: TrainFrontTunnel, trackside: Route, overview: Orbit, macro: Focus }
const light = [Sun, Sunset, Moon]
const hours = ['Daylight', 'Golden hour', 'Night']
const soundOn = 'Sound is on. Tap the speaker to mute.'
const restore = 'Controls hidden. Tap the scene, or press H or Esc, to bring them back.'
/** Activity that brings back the Show controls button while the controls are hidden. */
const WAKE = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const
const RESTING = 4000
const ticks = Array.from(
  { length: 31 },
  (_, i) =>
    `<path transform="rotate(${(i - 15) * 8} 40 40)" d="M40 5v${i % 5 === 0 ? 7 : 3}" stroke="${i > 26 ? '#fa7552' : '#e7d9b6'}" stroke-width="${i % 5 === 0 ? 1.65 : 0.85}"/>`,
).join('')
const scale = Array.from(
  { length: 21 },
  (_, i) => `<i style="height:${i % 5 === 0 ? 8 : 4}px"></i>`,
).join('')
const headlight = `<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5c0-2 10-1 10 7s-10 9-10 7c-2-3-2-11 0-14ZM6.5 6H2m4 4H1m5 4H1m5.5 4H2"/></svg>`

export function mount() {
  el('#app').innerHTML = `<div id="instruments">
  <header id="top">
    <button class="casing brand" data-action="layouts" title="Layouts" aria-label="Layouts">
     <img alt="" width="34" height="27" src="./trestle.svg"><strong>Trestle</strong><i class="rule"></i><span id="world"></span>${icon(ChevronDown, 16)}
    </button>
    <div class="casing modes" hidden role="group" aria-label="Mode">
    ${control('drive', 'Operate', TrainFront, 'Operate')}${control('build', 'Build', TrainTrack, 'Build')}</div>
    <div class="casing utils">
     ${control('time', 'Time of day', Sun)}${control('sound', 'Sound', VolumeX)}${control('hide', 'Hide controls', EyeOff)}<i class="rule"></i>${control('menu', 'Menu', Menu)}
    </div>
  </header>
  <div id="ride">
   <button type="button" class="casing corner" data-action="cameras" title="Camera" aria-label="Camera" aria-haspopup="true"></button>
   <section id="desk" class="casing" aria-label="Train controller">
    ${control('pause', 'Pause', Pause, '', 'class="transport"')}
    <div class="dial" title="Speed">
     <svg viewBox="0 0 80 80" aria-hidden="true">${ticks}<path id="needle" fill="#ff764c" d="M38 24 40 5 42 24Z"/></svg>
     <span><output id="speed" aria-label="Speed" aria-live="off">0</output><small>km/h</small></span>
    </div>
    <div class="fader">
     <label for="power">Throttle <span id="setting"></span></label>
     <div class="detents" aria-hidden="true">${scale}</div>
     <input id="power" type="range" min="0" max="100" step="1" value="0">
    </div>
    <div class="reverser" role="group" aria-label="Direction">
     ${control('reverse', 'Reverse', ChevronLeft)}${control('forward', 'Forward', ChevronRight)}
    </div>
    <i class="rule"></i>
    ${control('brake', 'Brake', CircleStop, 'Brake', 'class="pedal"')}
    <button type="button" class="pedal" data-action="lights" title="Headlights" aria-label="Headlights">${headlight}<span>Lights</span></button>
    ${control('horn', 'Horn', Whistle, 'Horn', 'class="pedal"')}
    ${control('bell', 'Bell', Bell, 'Bell', 'class="pedal" aria-pressed="false" hidden')}
   </section>
   <button type="button" class="casing corner" data-action="dispatch" aria-label="Trains and switches" title="Trains and switches">${icon(GitBranch)}<span id="locomotive"></span>${icon(ChevronUp, 16)}</button>
  </div>
  <div id="workshop" hidden></div>
 </div>
 <button type="button" id="restore" class="casing" data-action="hide" aria-label="Show controls" title="Show controls" hidden>${icon(Eye)}</button>
 <div id="popover" class="casing" hidden></div>
 <dialog id="modal" class="casing" aria-labelledby="dialog-title"></dialog>
 <div id="notice" class="casing" role="status" hidden></div>`
}
export class Desk {
  readonly game: Railway
  readonly panels: Panels
  readonly fader = el<HTMLInputElement>('#power')
  private speed = el('#speed')
  private needle = el('#needle')
  private last = -1
  private muted = true
  private lever = el('#setting')
  private cam = el('[data-action=cameras]')
  private hidden = false
  private pointsAt = 0
  private restore = el('#restore')
  private resting = 0
  /** The train whose bell the Bell pedal rings, so choosing another train stops it. */
  private ringing?: string
  private rung = false
  constructor(game: Railway, panels: Panels) {
    this.game = game
    this.panels = panels
    this.fader.oninput = () => this.power(Number(this.fader.value))
    // Respond to rotation, safe areas and hiding the desk without measuring
    // the DOM on every animation frame.
    const desk = el('#desk')
    const fit = new ResizeObserver(() => {
      const rect = desk.getBoundingClientRect()
      game.rig.cabInset = rect.height ? (innerHeight - rect.top + 14) / innerHeight : 0
    })
    fit.observe(desk)
    fit.observe(document.documentElement)
    this.sync()
  }
  sync() {
    const { game } = this
    const { train, view, building } = game
    el('#ride').hidden = building
    el('#workshop').hidden = !building
    el('#instruments').classList.toggle('building', building)
    pressed('drive', !building)
    pressed('build', building)
    const world = el('#world')
    world.textContent = game.layout.name
    world.title = game.layout.name
    el('#locomotive').textContent = train?.name ?? 'No train'
    this.cam.innerHTML = `${icon(lens[view])}<span>${viewNames[view]}</span>${icon(ChevronUp, 16)}`
    el('[data-action=time]').innerHTML = icon(light[Math.round(game.time)])
    const pause = el('[data-action=pause]')
    pause.innerHTML = icon(game.paused ? Play : Pause, 21)
    pause.title = game.paused ? 'Resume' : 'Pause'
    el('#desk').classList.toggle('paused', game.paused)
    pause.setAttribute('aria-label', pause.title)
    this.fader.disabled = !train
    for (const btn of document.querySelectorAll<HTMLButtonElement>('#desk button'))
      btn.disabled = !train
    this.fader.value = String(Math.round((train ? powerSetting(train) : 0) * 100))
    this.throttle()
    pressed('forward', train?.direction === 1)
    pressed('reverse', train?.direction === -1)
    pressed('brake', !!train?.brake)
    pressed('lights', !!train?.lights)
    // The horn reads Whistle on a steam engine, and the Bell pedal shows only on an engine
    // that carries a bell.
    const voice = train ? voiceOf(train.vehicles) : undefined
    const horn = el('[data-action=horn]')
    const name = hornName(voice)
    horn.title = name
    horn.setAttribute('aria-label', name)
    el('span', horn).textContent = name
    el('[data-action=bell]').hidden = !hasBell(voice)
    // A fourth pedal needs its own column on a phone (src/style.css, "belled").
    el('#desk').classList.toggle('belled', hasBell(voice))
    if (game.audio.bell && (!hasBell(voice) || train?.id !== this.ringing))
      void game.audio.ring(false)
    this.syncSound()
    this.frame()
  }
  private throttle() {
    this.lever.textContent = `${this.fader.value}%`
    this.fader.style.setProperty('--amount', `${this.fader.value}%`)
  }
  private syncSound() {
    const enabled = this.game.audio.enabled
    this.muted = !enabled
    pressed('sound', enabled)
    this.rung = this.game.audio.bell
    pressed('bell', this.rung)
    el('[data-action=sound]').innerHTML = icon(enabled ? Volume2 : VolumeX)
  }
  frame() {
    const { game } = this
    if (this.muted === game.audio.enabled || this.rung !== game.audio.bell) this.syncSound()
    if (game.building || this.hidden) return
    const n = Math.abs(game.train?.speed ?? 0) * 3.6
    if (this.last !== Math.round(n * 10)) {
      this.last = Math.round(n * 10)
      this.speed.textContent = String(Math.round(n))
      this.needle.style.transform = `rotate(${clamp(n / 90, 0, 1) * 240 - 120}deg)`
    }
    if (!this.panels.pop.hidden && game.clock > this.pointsAt) {
      this.pointsAt = game.clock + 0.2
      this.points()
    }
  }
  /** Each switch row shows its route, or that a train is holding it. */
  private points() {
    const { graph, layout } = this.game
    for (const row of this.panels.pop.querySelectorAll<HTMLButtonElement>('[data-point]')) {
      const id = layout.network.nodes[Number(row.dataset.point)].id
      const locked = switchLocked(graph, layout.trains, id)
      row.disabled = locked
      el('small', row).textContent = locked ? 'Train on switch' : this.line(id)
    }
  }
  private line(id: string) {
    const graph = this.game.graph
    const index = graph.branches(id).indexOf(graph.selected(id) ?? '')
    return `Route ${String.fromCharCode(65 + index)}`
  }
  /** Set the throttle. Opening it releases the brake; the fader always shows what drives the train. */
  power(percent: number) {
    const train = this.game.train
    if (!train) return
    setPower(train, percent)
    this.fader.value = String(Math.round(powerSetting(train) * 100))
    pressed('brake', train.brake)
    this.throttle()
  }
  hide() {
    this.hidden = !this.hidden
    this.panels.dismiss()
    const instruments = el('#instruments')
    const focused = document.activeElement
    const inside = !!focused && (instruments.contains(focused) || focused === this.restore)
    instruments.hidden = this.hidden
    this.restore.hidden = !this.hidden
    // Say once how to get the controls back, then leave the picture clear. A way back stays
    // in the corner and shows again whenever the mouse, keys or a finger move.
    if (this.hidden) {
      this.panels.toast(restore, 3600)
      for (const type of WAKE) window.addEventListener(type, this.wake, true)
      this.wake()
      if (inside) this.restore.focus({ preventScroll: true })
    } else {
      el('#notice').hidden = true
      for (const type of WAKE) window.removeEventListener(type, this.wake, true)
      window.clearTimeout(this.resting)
      if (inside) {
        const back = [
          ...instruments.querySelectorAll<HTMLElement>('[data-action=hide], [data-action=menu]'),
        ]
        back.find((b) => b.getClientRects().length)?.focus({ preventScroll: true })
      }
    }
  }
  /** Show the way back, then let it fade once nothing has moved for a few seconds. */
  private wake = () => {
    this.restore.classList.remove('resting')
    window.clearTimeout(this.resting)
    this.resting = window.setTimeout(() => this.restore.classList.add('resting'), RESTING)
  }
  /** Whether the controls are hidden, so a press on the scene or Esc should bring them back. */
  get concealed() {
    return this.hidden
  }
  reveal() {
    if (!this.hidden) return false
    this.hide()
    return true
  }
  private list(trigger: HTMLElement) {
    const { trains, network } = this.game.layout
    const trainsList = trains
      .map(
        (t, i) =>
          `<button type="button" class="row" data-action="train-${i}" aria-pressed="${t.id === this.game.active}">${icon(TrainFront)}<span>${safe(t.name)}</span><small>${t.vehicles.length} units</small></button>`,
      )
      .join('')
    const branchList = network.nodes
      .map(({ id }, i) => {
        if (this.game.graph.branches(id).length < 2) return ''
        const name = id.replaceAll('-', ' ')
        return `<button type="button" class="row" data-point="${i}" data-action="point-${i}">${icon(GitBranch)}<span>${safe(name[0].toUpperCase() + name.slice(1))}</span><small>${this.line(id)}</small></button>`
      })
      .join('')
    this.panels.show(
      trigger,
      'Trains',
      `${trainsList || '<p>Add a train in Build to start running.</p>'}${branchList ? `<h3>Switches</h3>${branchList}<p>Tap a switch to change its route. A switch with a train on it stays locked until the last car clears.</p>` : ''}`,
    )
    // Locks show from the first paint. The clock restarts with each layout, so so does the refresh.
    this.points()
    this.pointsAt = this.game.clock + 0.2
  }
  choose(view: View) {
    if (!this.game.train && !['macro', 'overview'].includes(view)) return
    this.game.setView(view)
    this.panels.dismiss()
    this.sync()
  }
  async action(action: string, trigger?: HTMLElement) {
    const { game, panels } = this
    const { train } = game
    const index = Number(action.split('-')[1])
    if (action === 'hide') this.hide()
    else if (action === 'sound') {
      await game.audio.set(!game.audio.enabled)
      this.syncSound()
      if (!game.audio.enabled) panels.clear(soundOn)
    } else if (action === 'time' && trigger) {
      panels.show(
        trigger,
        'Time of day',
        hours
          .map((h, i) =>
            control(
              `hour-${i}`,
              h,
              light[i],
              h,
              `class="row" aria-pressed="${Math.round(game.time) === i}"`,
            ),
          )
          .join(''),
      )
    } else if (action.startsWith('hour-')) {
      game.time = [0.15, 1, 2][index]
      panels.dismiss()
    } else if (action === 'cameras' && trigger) {
      panels.show(
        trigger,
        'Camera',
        views
          .map(
            (v, i) =>
              `<button type="button" class="row" data-action="view-${i}" aria-pressed="${game.view === v}" ${!train && i < 3 ? 'disabled' : ''}>${icon(lens[v])}<span>${viewNames[v]}</span><kbd>${i + 1}</kbd></button>`,
          )
          .join(''),
      )
    } else if (action.startsWith('view-')) return this.choose(views[index])
    else if (action === 'dispatch' && trigger) return this.list(trigger)
    else if (action.startsWith('point-')) {
      if (!game.switch(game.layout.network.nodes[index].id))
        panels.toast('Wait for the train to clear the switch.')
      this.pointsAt = 0
    } else if (action.startsWith('train-')) {
      game.active = game.layout.trains[index].id
      panels.dismiss()
      game.setView('follow')
    } else if (train && !game.building) {
      switch (action) {
        case 'pause':
          game.paused = !game.paused
          break
        case 'reverse':
        case 'forward':
          train.direction = action === 'reverse' ? -1 : 1
          if (train.speed * train.direction < 0) panels.toast('Braking before changing direction.')
          break
        case 'brake':
          // Braking cuts power, and the sync below closes the fader with it.
          setBrake(train, !train.brake)
          break
        case 'lights':
          train.lights = !train.lights
          break
        case 'horn':
        case 'bell': {
          const voice = voiceOf(train.vehicles)
          if (action === 'bell' && !hasBell(voice)) break
          // The horn and bell also turn sound on. Say so, since the speaker is easy to miss.
          const muted = !game.audio.enabled
          if (action === 'horn') {
            // A steam engine's whistle blows steam as well as sound (T8), even with sound off.
            if (voice === 'steam') game.whistle()
            await game.audio.horn(voice)
          } else {
            await game.audio.ring()
            this.ringing = game.audio.bell ? train.id : undefined
          }
          if (muted && game.audio.enabled) {
            this.syncSound()
            panels.toast(soundOn)
          }
          break
        }
        case 'up':
          return this.power(powerSetting(train) * 100 + 5)
        case 'down':
          return this.power(powerSetting(train) * 100 - 5)
      }
    }
    this.sync()
  }
}
