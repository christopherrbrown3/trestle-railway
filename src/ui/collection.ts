import {
  ArrowLeft,
  Download,
  LayoutGrid,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide'
import type { Session } from '../editor/session.ts'
import { encodeLayout, LIMITS, parseLayout, Shelf, type ShelfEntry } from '../library/index.ts'
import { preview } from '../preview.ts'
import { GAUGES, type Gauge } from '../rail/types.ts'
import { withSound } from '../view/operating.ts'
import type { Railway } from '../view/railway.ts'
import { initializeLayout } from '../view/railway.ts'
import { laurelgap } from '../world/laurelgap.ts'
import { emptyLayout, lichtensee } from '../world/lichtensee.ts'
import type { Layout } from '../world/types.ts'
import { wintertal } from '../world/wintertal.ts'
import './collection.css'
import {
  blankGauges,
  blankText,
  boardSummary,
  copyName,
  fileName,
  nameProblem,
  Previews,
  planSvg,
  saveMakingRoom,
  saveTarget,
  when,
} from './collection-model.ts'
import { AT_TOP, errorText, icon, type Panels, safe, saveBlob, seen } from './common.ts'

/** Layouts that ship with Trestle. Production builds leave out any that is not `ready`. */
const BUILT_IN = [
  {
    id: 'lichtensee',
    ready: true,
    name: 'Lichtensee',
    image: './routes/lichtensee.jpg',
    draw: lichtensee,
    text: 'Follow the Alpen Express through a mountain village, across two stone viaducts and into the pines.',
    make: () => initializeLayout(lichtensee()),
  },
  {
    id: 'wintertal',
    ready: true,
    name: 'Wintertal',
    image: './routes/wintertal.jpg',
    draw: wintertal,
    text: 'A vintage diesel works a figure eight through a snowy village at dusk, past the chestnut market and a second train waiting in the siding.',
    make: () => initializeLayout(wintertal()),
  },
  {
    id: 'laurelgap',
    ready: true,
    name: 'Laurel Gap',
    image: './routes/laurelgap.jpg',
    draw: laurelgap,
    text: 'Run the Ridge & Hollow Railroad through an autumn gorge, past the depot and coal tipple.',
    make: () => initializeLayout(laurelgap()),
  },
].filter((layout) => preview || layout.ready)
const BLANK_ART = `<svg class="plan blank" viewBox="0 0 200 100" aria-hidden="true" focusable="false"><defs><pattern id="blank-grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#f4ecd0" stroke-opacity=".18" stroke-width=".6"/></pattern></defs><rect width="200" height="100" fill="#62774a"/><rect width="200" height="100" fill="url(#blank-grid)"/><path d="M38 70C38 30 80 26 100 40s62 14 62-10" fill="none" stroke="#f6d391" stroke-width="2.4" stroke-dasharray="6 5" stroke-linecap="round"/><circle cx="38" cy="70" r="4" fill="#f6d391"/><circle cx="162" cy="30" r="4" fill="#f6d391"/></svg>`
const MAX_FILE = LIMITS.text * 2
const THUMB = { width: 480, height: 240 }

type Current = { id?: string; name: string }

/**
 * Put a route photograph over its drawing once it can paint. The drawing goes
 * only then, so neither a slow nor a failed photograph leaves an empty frame.
 */
function showPhoto(img: HTMLImageElement) {
  img.decode().then(
    () => {
      if (img.isConnected) img.parentElement?.querySelector(':scope > svg.plan')?.remove()
    },
    () => {
      if (!img.naturalWidth) img.remove()
    },
  )
}

/**
 * The layout gallery, local saving, file import and export, and protection of
 * unsaved work. Every listener for its own dialogs lives here, keyed by
 * `data-choice` so nothing leaks into the workbench's `data-action` handler.
 */
export class Collection {
  private readonly game: Railway
  private readonly panels: Panels
  private readonly loaded: (build: boolean) => void
  private readonly shelf = new Shelf()
  private readonly previews = new Previews()
  private readonly plans = new Map<string, string>()
  private current: Current = { id: undefined, name: '' }
  /** The revision this browser holds, or undefined when it holds none of what is on the table. */
  private saved: number | undefined
  private readonly session: Pick<Session, 'revision' | 'busy'>
  private busy = false
  /** Which of this module's dialogs is showing, if any. */
  private view?: {
    kind: string
    root: HTMLElement
    choose: (choice: string, el: HTMLElement) => unknown
  }
  private snapshot?: { blob: Blob; url: string }
  private readonly input: HTMLInputElement

  constructor(
    game: Railway,
    panels: Panels,
    session: Pick<Session, 'revision' | 'busy'>,
    loaded: (build: boolean) => void,
  ) {
    this.game = game
    this.session = session
    this.saved = session.revision
    this.panels = panels
    this.loaded = loaded
    this.current.name = game.layout.name
    const dialog = panels.dialog
    dialog.addEventListener('click', (e) => {
      const target =
        e.target instanceof Element ? e.target.closest<HTMLElement>('[data-choice]') : null
      const view = this.live()
      if (!target || !view?.root.contains(target)) return
      const choice = target.dataset.choice ?? ''
      void Promise.resolve(view.choose(choice, target)).catch((err) => this.fail(err))
    })
    dialog.addEventListener('submit', (e) => {
      const view = this.live()
      if (!view || !(e.target instanceof Node) || !view.root.contains(e.target)) return
      e.preventDefault()
      void Promise.resolve(view.choose('submit', view.root)).catch((err) => this.fail(err))
    })
    dialog.addEventListener('keydown', (e) => this.keys(e))
    dialog.addEventListener('input', (e) => {
      const view = this.live()
      const error = dialog.querySelector<HTMLElement>('.error')
      if (view && error && e.target instanceof Node && view.root.contains(e.target))
        error.hidden = true
    })
    // A close event is dispatched later, so ignore one that arrives after another dialog opened.
    dialog.addEventListener('close', () => {
      if (dialog.open) return
      this.view = undefined
      this.release()
    })
    for (const type of ['dragover', 'drop'] as const)
      dialog.addEventListener(type, (e) => this.drop(e))
    this.input = document.createElement('input')
    this.input.type = 'file'
    this.input.accept = '.json,application/json'
    this.input.hidden = true
    this.input.addEventListener('change', () => {
      const file = this.input.files?.[0]
      this.input.value = ''
      if (file) void this.importFile(file).catch((err) => this.fail(err))
    })
    document.body.append(this.input)
    window.addEventListener('beforeunload', (e) => {
      if (!this.dirty) return
      e.preventDefault()
      e.returnValue = ''
    })
  }

  private get dirty() {
    return this.saved !== this.session.revision
  }

  /** Whether the open layout has changes that are not saved in this browser. */
  get unsaved() {
    return this.dirty
  }

  /** Open the gallery of built-in and saved layouts, with import and export. */
  browse() {
    let entries: ShelfEntry[] = []
    let trouble = ''
    try {
      entries = this.shelf.list()
      this.previews.prune(entries.map((e) => e.id))
    } catch (err) {
      trouble = errorText(err)
    }
    // The route drawing paints at once and stays if the photograph is slow or missing.
    const builtIn = BUILT_IN.map(
      (
        b,
      ) => `<li class="layout-card"><button type="button" class="frame" data-choice="builtin" data-id="${safe(b.id)}" aria-describedby="about-${safe(b.id)}">${this.routePlan(b)}<img src="${safe(b.image)}" alt="" decoding="async" data-photo><span class="card-title">${safe(b.name)}</span></button>
 <p id="about-${safe(b.id)}">${safe(b.text)}</p></li>`,
    ).join('')
    const gauges = blankGauges()
    // The picker comes only once a second gauge is offered. Until then the card is as it was.
    const gaugePick =
      gauges.length < 2
        ? ''
        : `<div class="gauge-pick"><span id="gauge-label">Track gauge</span><div role="radiogroup" aria-labelledby="gauge-label">${gauges
            .map(
              (g, i) =>
                `<button type="button" role="radio" aria-checked="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-choice="gauge" data-gauge="${g}">${safe(GAUGES[g].label.replace(/ gauge$/, ''))}</button>`,
            )
            .join('')}</div></div>`
    const blank = `<li class="layout-card"><button type="button" class="frame" data-choice="blank" aria-describedby="about-blank">${BLANK_ART}<span class="card-title">${icon(Plus, 16)} Blank board</span></button>${gaugePick}<p id="about-blank">${safe(blankText(gauges, gauges[0]))}</p></li>`
    const saved = entries
      .map((entry) => {
        const here = entry.id === this.current.id
        const photo = entry.damaged ? undefined : this.previews.get(entry.id)
        const art = entry.damaged
          ? `<span class="plan damaged">${icon(TriangleAlert, 26)}</span>`
          : photo
            ? `<img src="${photo}" alt="" decoding="async">`
            : (this.plans.get(`${entry.id}:${entry.updated}`) ??
              `<span class="plan pending" data-plan="${safe(entry.id)}" data-updated="${entry.updated}"></span>`)
        const status = entry.damaged
          ? 'Cannot be opened'
          : `${when(entry.updated)}${here && this.dirty ? ' · unsaved changes' : ''}`
        return `<li class="layout-card${here ? ' current' : ''}${entry.damaged ? ' broken' : ''}">
 <button type="button" class="frame" data-choice="open" data-id="${safe(entry.id)}" ${entry.damaged ? 'disabled' : ''} aria-describedby="when-${safe(entry.id)}">${art}<span class="card-title">${safe(entry.name)}</span>${here ? '<span class="badge">Open now</span>' : ''}</button>
 <div class="card-foot"><p id="when-${safe(entry.id)}">${safe(status)}</p><button type="button" class="quiet" data-choice="remove" data-id="${safe(entry.id)}" aria-label="Remove ${safe(entry.name)}" title="Remove">${icon(Trash2, 17)}</button></div></li>`
      })
      .join('')
    const empty = trouble
      ? `<p class="shelf-note warn">${icon(TriangleAlert, 16)} ${safe(trouble)}</p>`
      : '<p class="shelf-note">Nothing saved yet. Save the railway you are working on and it appears here, with a photograph of the moment you saved it.</p>'
    this.show(
      'browse',
      'Railway layouts',
      `<div class="collection" data-collection="browse">
 <h3>Start from</h3>
 <ul class="gallery" role="list">${builtIn}${blank}</ul>
 <div class="split"><h3>Saved in this browser</h3><span>${entries.length ? `${entries.length} ${entries.length === 1 ? 'layout' : 'layouts'}` : ''}</span></div>
 ${saved ? `<ul class="gallery" role="list">${saved}</ul>` : empty}
 <footer class="collection-foot">
  <button type="button" data-choice="import">${icon(Upload, 18)}<span>Import file</span></button>
  <button type="button" data-choice="export">${icon(Download, 18)}<span>Export current</span></button>
  <button type="button" class="primary" data-choice="save">${icon(Save, 18)}<span>Save current</span></button>
 </footer>
 <p class="drop-hint">You can also drop an exported <b>.json</b> layout here.</p>
</div>`,
      (choice, el) => this.chooseBrowse(choice, el),
    )
    const current = this.view?.root.querySelector<HTMLElement>('.current .frame')
    const first = this.view?.root.querySelector<HTMLElement>('.frame:not(:disabled)')
    // The open layout's card may start under the pinned actions; the first card does not.
    ;[current, first].find((card) => card && seen(this.panels.dialog, card))?.focus(AT_TOP)
    this.drawPlans()
    for (const img of this.view?.root.querySelectorAll<HTMLImageElement>('img[data-photo]') ?? [])
      showPhoto(img)
  }

  /** A drawing of a built-in route from its preset data, made once per visit. */
  private routePlan(route: (typeof BUILT_IN)[number]) {
    const key = `route:${route.id}`
    let art = this.plans.get(key)
    if (!art) {
      art = planSvg(route.draw())
      this.plans.set(key, art)
    }
    return art
  }

  /** Save the open layout, rename it, save a copy or export it. */
  save(then?: () => Promise<void>, typed?: string) {
    const { id } = this.current
    const name = typed ?? this.game.layout.name
    this.show(
      'save',
      id ? 'Save layout' : 'Save to this browser',
      `<form class="collection save-sheet" data-collection="save" novalidate>
 <figure class="snapshot"><span class="plan pending"></span><figcaption>Preview from the current view</figcaption></figure>
 <label class="field"><span>Name</span><input name="name" autocomplete="off" spellcheck="false" maxlength="${LIMITS.name}" value="${safe(name)}" required></label>
 <p class="save-status">${safe(boardSummary(this.game.layout))}<br>${id ? (this.dirty ? 'Unsaved changes since the last save.' : 'All changes saved.') : 'Not saved in this browser yet.'}</p>
 <footer>
  <button type="button" data-choice="export">${icon(Download, 18)}<span>Export file</span></button>
  ${id ? `<button type="button" data-choice="copy">${icon(LayoutGrid, 18)}<span>Save as copy</span></button>` : ''}
  <button type="submit" class="primary">${icon(Save, 18)}<span>${then ? 'Save and continue' : 'Save'}</span></button>
 </footer>
 <p class="drop-hint">Layouts stay in this browser. Export a file to keep a copy elsewhere or move it to another device.</p>
</form>`,
      (choice) => this.chooseSave(choice, then),
    )
    const field = this.view?.root.querySelector<HTMLInputElement>('input[name=name]')
    if (field && seen(this.panels.dialog, field)) {
      field.focus(AT_TOP)
      field.select()
    }
    void this.capture()
  }

  private live() {
    const view = this.view
    if (view?.root.isConnected && this.panels.dialog.open) return view
    this.view = undefined
    return undefined
  }

  private show(
    kind: string,
    title: string,
    body: string,
    choose: (choice: string, el: HTMLElement) => unknown,
  ) {
    // The replace question keeps the save sheet's photograph for the save it confirms.
    if (kind !== 'save' && kind !== 'replace') this.release()
    this.panels.open(title, body, true)
    const root = this.panels.dialog.querySelector<HTMLElement>('[data-collection]')
    this.view = root ? { kind, root, choose } : undefined
  }

  private fail(err: unknown) {
    this.setBusy(false)
    this.panels.report(err)
  }

  private setBusy(on: boolean, button?: HTMLElement) {
    this.busy = on
    const root = this.view?.root
    if (!root) return
    root.toggleAttribute('aria-busy', on)
    for (const b of root.querySelectorAll<HTMLButtonElement>('button')) {
      if (on) {
        b.dataset.was = String(b.disabled)
        b.disabled = true
      } else if (b.dataset.was !== undefined) {
        b.disabled = b.dataset.was === 'true'
        delete b.dataset.was
      }
    }
    button?.classList.toggle('loading', on)
  }

  private async chooseBrowse(choice: string, el: HTMLElement) {
    if (this.busy) return
    const id = el.dataset.id ?? ''
    switch (choice) {
      case 'builtin': {
        const source = BUILT_IN.find((b) => b.id === id)
        if (source)
          return this.guard(`open ${source.name}`, () =>
            this.change(source.make(), undefined, false, el, `${source.name} is ready`),
          )
        return
      }
      case 'gauge':
        return this.pickGauge(el)
      case 'blank': {
        const gauge = this.pickedGauge()
        return this.guard('start a blank board', () =>
          this.change(
            emptyLayout(undefined, gauge),
            undefined,
            true,
            el,
            gauge === 'metre'
              ? 'Blank board ready for track'
              : `Blank ${GAUGES[gauge].label.toLowerCase()} board ready for track`,
          ),
        )
      }
      case 'open':
        if (id === this.current.id && !this.dirty) return this.panels.close()
        return this.guard('open another layout', async () => {
          let layout: Layout
          try {
            layout = this.shelf.open(id)
          } catch (err) {
            // The shelf now lists it as damaged. Show that card before the reason.
            this.browse()
            throw err
          }
          await this.change(layout, id, false, el, `Opened ${layout.name}`)
        })
      case 'remove':
        return this.confirmRemove(id)
      case 'import':
        return this.input.click()
      case 'export':
        return this.exportFile(this.game.layout.name)
      case 'save':
        return this.save()
    }
  }

  /** The gauge picked on the blank board card. Metre when the card offers no choice. */
  private pickedGauge(): Gauge {
    const on = this.view?.root.querySelector<HTMLElement>('[data-choice=gauge][aria-checked=true]')
    const gauge = on?.dataset.gauge
    return blankGauges().find((g) => g === gauge) ?? 'metre'
  }

  /** Mark one gauge on the blank board card and describe it, without redrawing the dialog. */
  private pickGauge(el: HTMLElement) {
    const root = this.view?.root
    if (!root) return
    for (const radio of root.querySelectorAll<HTMLElement>('[data-choice=gauge]')) {
      const on = radio === el
      radio.setAttribute('aria-checked', String(on))
      radio.tabIndex = on ? 0 : -1
    }
    const text = root.querySelector('#about-blank')
    if (text) text.textContent = blankText(blankGauges(), this.pickedGauge())
  }

  private async chooseSave(choice: string, then?: () => Promise<void>) {
    if (this.busy) return
    const field = this.view?.root.querySelector<HTMLInputElement>('input[name=name]')
    const name = (field?.value ?? '').trim()
    const issue = nameProblem(name)
    if (issue) {
      field?.focus()
      throw new Error(issue)
    }
    switch (choice) {
      case 'export':
        return this.exportFile(name)
      case 'copy': {
        let title = name
        if (name === this.current.name) {
          const taken = this.safeList().map((e) => e.name)
          title = copyName(name, taken)
        }
        return this.write(title, undefined, `Saved a copy as ${title}`, then)
      }
      case 'submit': {
        // Saving under the open layout's name updates it in place. Another saved layout with
        // the name is only replaced once the player says so.
        const { id, clash } = saveTarget(this.safeList(), name, this.current.id)
        if (clash) return this.confirmReplace(name, clash, then)
        return this.write(name, id, `Saved ${name}`, then)
      }
    }
  }

  /** One shelf write, then the open layout follows the record it was saved to. */
  private async write(
    title: string,
    target: string | undefined,
    saved: string,
    then?: () => Promise<void>,
  ) {
    const layout: Layout = { ...this.game.layout, name: title }
    const { id, freed } = saveMakingRoom(this.shelf, this.previews, layout, target)
    this.game.layout.name = title
    this.current = { id, name: title }
    // An edit still being drawn may or may not be in what was written, so ask again later.
    this.saved = this.session.busy ? undefined : this.session.revision
    // Never leave the previous photograph on a layout that has changed.
    this.previews.remove(id)
    const shot = await this.thumbnail()
    if (shot) this.previews.set(id, shot)
    const world = document.querySelector('#world')
    if (world) world.textContent = title
    this.panels.close()
    this.panels.toast(
      freed ? `${saved}. Older photographs were cleared to make room.` : saved,
      freed ? 5200 : undefined,
    )
    if (then) await then()
  }

  /** Ask before a save replaces a different layout that already has the name. */
  private confirmReplace(name: string, clash: ShelfEntry, then?: () => Promise<void>) {
    this.show(
      'replace',
      'Replace saved layout?',
      `<div class="collection confirm" data-collection="replace">
 <p>A layout called <b>${safe(clash.name)}</b> is already in this browser. ${safe(when(clash.updated))}. Replace it with the railway on the table?</p>
 <p>Go back to choose another name, or use Save as copy to keep both.</p>
 <footer>
  <button type="button" data-choice="back">${icon(ArrowLeft, 18)}<span>Back</span></button>
  <button type="button" class="danger" data-choice="replace">${icon(Save, 18)}<span>Replace</span></button>
 </footer>
</div>`,
      (choice) => {
        if (choice === 'back') return this.save(then, name)
        if (choice === 'replace') return this.write(name, clash.id, `Replaced ${clash.name}`, then)
      },
    )
    this.view?.root.querySelector<HTMLElement>('[data-choice=back]')?.focus(AT_TOP)
  }

  private safeList() {
    try {
      return this.shelf.list()
    } catch {
      return []
    }
  }

  private confirmRemove(id: string) {
    const entry = this.safeList().find((e) => e.id === id)
    if (!entry) return this.browse()
    const here = id === this.current.id
    this.show(
      'remove',
      'Remove layout?',
      `<div class="collection confirm" data-collection="remove">
 <p><b>${safe(entry.name)}</b> will be removed from this browser. This cannot be undone.${here ? ' The railway on the table stays open, but it will no longer be saved here.' : ''}</p>
 <p>Export it first if you might want it again.</p>
 <footer>
  <button type="button" data-choice="back">${icon(ArrowLeft, 18)}<span>Keep it</span></button>
  ${entry.damaged ? '' : `<button type="button" data-choice="export">${icon(Download, 18)}<span>Export first</span></button>`}
  <button type="button" class="danger" data-choice="remove">${icon(Trash2, 18)}<span>Remove</span></button>
 </footer>
</div>`,
      (choice) => {
        if (choice === 'back') return this.browse()
        if (choice === 'export') {
          const layout = this.shelf.open(id)
          saveBlob(
            new Blob([encodeLayout(layout)], { type: 'application/json' }),
            fileName(layout.name),
          )
          return
        }
        if (choice === 'remove') {
          this.shelf.remove(id)
          this.previews.remove(id)
          if (here) {
            this.current = { id: undefined, name: this.game.layout.name }
            this.saved = undefined
          }
          this.browse()
          this.panels.toast(`Removed ${entry.name}`)
        }
      },
    )
    this.view?.root.querySelector<HTMLElement>('[data-choice=back]')?.focus(AT_TOP)
  }

  /** Ask before replacing a layout with unsaved changes. */
  private async guard(verb: string, next: () => Promise<void>) {
    if (!this.dirty) return next()
    const name = this.game.layout.name
    const back = this.view?.kind === 'browse' ? () => this.browse() : () => this.panels.close()
    this.show(
      'guard',
      'Unsaved changes',
      `<div class="collection confirm" data-collection="guard">
 <p><b>${safe(name)}</b> has changes that are not saved. Save them before you ${safe(verb)}?</p>
 <footer>
  <button type="button" data-choice="back">${icon(ArrowLeft, 18)}<span>Keep editing</span></button>
  <button type="button" class="danger" data-choice="discard">${icon(RotateCcw, 18)}<span>Discard changes</span></button>
  <button type="button" class="primary" data-choice="save">${icon(Save, 18)}<span>Save first</span></button>
 </footer>
</div>`,
      async (choice) => {
        if (choice === 'back') return back()
        if (choice === 'discard') {
          const saved = this.saved
          this.saved = this.session.revision
          try {
            return await next()
          } catch (err) {
            this.saved = saved
            throw err
          }
        }
        if (choice === 'save') return this.save(next)
      },
    )
    this.view?.root.querySelector<HTMLElement>('[data-choice=save]')?.focus(AT_TOP)
  }

  /**
   * Put a layout on the table. Only on success does anything else change: the railway
   * then runs in the layout's own light with its trains as the layout records them, and
   * a failed or superseded open leaves pause, light and the chosen train as they were.
   * Sound is the player's choice and stays as it is, so say whether it is on or off.
   */
  private async change(
    layout: Layout,
    id: string | undefined,
    build: boolean,
    button?: HTMLElement,
    message?: string,
  ) {
    this.setBusy(true, button)
    let ok = false
    try {
      ok = await this.game.replace(layout, true)
    } finally {
      this.setBusy(false, button)
    }
    if (!ok) return
    this.current = { id, name: layout.name }
    this.saved = this.session.revision
    if (this.panels.dialog.open) this.panels.close()
    this.loaded(build)
    const { audio } = this.game
    const sound = audio.enabled ? 'on' : audio.refused ? 'unavailable' : 'off'
    if (message) this.panels.toast(withSound(message, sound), 4400)
  }

  private exportFile(name: string) {
    const layout: Layout = { ...this.game.layout, name }
    const text = encodeLayout(layout)
    saveBlob(new Blob([text], { type: 'application/json' }), fileName(name))
    this.panels.toast(`Exported ${fileName(name)}`)
  }

  private async importFile(file: File) {
    if (file.size > MAX_FILE) throw new Error(`${file.name} is too large to be a Trestle layout.`)
    let layout: Layout
    try {
      layout = parseLayout(await file.text())
    } catch (err) {
      throw new Error(`${file.name} could not be imported. ${errorText(err)}`)
    }
    if (!this.panels.dialog.open || this.view?.kind !== 'browse') this.browse()
    await this.guard(`import ${layout.name}`, () =>
      this.change(
        layout,
        undefined,
        false,
        undefined,
        `Imported ${layout.name}. Save it to keep it in this browser.`,
      ),
    )
  }

  private drop(e: DragEvent) {
    if (this.live()?.kind !== 'browse' || !e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    if (e.type === 'dragover') {
      e.dataTransfer.dropEffect = 'copy'
      return
    }
    const file = e.dataTransfer.files[0]
    if (file) void this.importFile(file).catch((err) => this.fail(err))
  }

  /** Arrow keys move between cards in the gallery. */
  private keys(e: KeyboardEvent) {
    const view = this.live()
    if (view?.kind !== 'browse' || !(e.target instanceof HTMLElement)) return
    if (e.target.matches('[role=radio]') && e.key.startsWith('Arrow')) {
      const radios = [
        ...(e.target.parentElement?.querySelectorAll<HTMLElement>('[role=radio]') ?? []),
      ]
      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
      const next = radios[(radios.indexOf(e.target) + step + radios.length) % radios.length]
      e.preventDefault()
      next?.focus()
      if (next) this.pickGauge(next)
      return
    }
    if (!e.target.matches('.frame') || e.altKey || e.metaKey || e.ctrlKey) return
    const frames = [...view.root.querySelectorAll<HTMLElement>('.frame:not(:disabled)')]
    const at = frames.indexOf(e.target)
    if (at < 0) return
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    let next: HTMLElement | undefined
    if (e.key === 'Home') next = frames[0]
    else if (e.key === 'End') next = frames.at(-1)
    else if (step) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const here = e.target.getBoundingClientRect()
        const below = frames
          .map((f) => ({ f, r: f.getBoundingClientRect() }))
          .filter(({ r }) => (step > 0 ? r.top > here.bottom - 4 : r.bottom < here.top + 4))
          .sort(
            (a, b) =>
              step * (a.r.top - b.r.top) ||
              Math.abs(a.r.left - here.left) - Math.abs(b.r.left - here.left),
          )
        next = below[0]?.f
      } else next = frames[at + step]
    }
    if (!next) return
    e.preventDefault()
    next.focus()
    next.scrollIntoView({ block: 'nearest' })
  }

  /** Fill plan previews for saved layouts without a photograph, one per frame. */
  private drawPlans() {
    const root = this.view?.root
    const pending = root ? [...root.querySelectorAll<HTMLElement>('[data-plan]')] : []
    const next = () => {
      const slot = pending.shift()
      if (!slot) return
      if (slot.isConnected) {
        const id = slot.dataset.plan ?? ''
        const key = `${id}:${slot.dataset.updated}`
        let art = this.plans.get(key)
        if (!art) {
          try {
            art = planSvg(this.shelf.open(id))
          } catch {
            art = `<span class="plan damaged">${icon(TriangleAlert, 26)}</span>`
            // A record can pass the quick check and still fail to open. Say so on its card now.
            const card = slot.closest('.layout-card')
            card?.classList.add('broken')
            card?.querySelector<HTMLButtonElement>('.frame')?.setAttribute('disabled', '')
            const status = card?.querySelector(`#when-${CSS.escape(id)}`)
            if (status) status.textContent = 'Cannot be opened'
          }
          this.plans.set(key, art)
        }
        slot.outerHTML = art
      }
      requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
  }

  /** Photograph the table for the save sheet. The scene keeps running. */
  private async capture() {
    try {
      this.release()
      const blob = await this.thumbBlob()
      const slot = this.view?.kind === 'save' ? this.view.root.querySelector('.snapshot .plan') : null
      if (!blob || !slot) return
      const url = URL.createObjectURL(blob)
      this.snapshot = { blob, url }
      const img = document.createElement('img')
      img.alt = 'The current view of the railway'
      img.src = url
      slot.replaceWith(img)
    } catch {
      const slot = this.view?.root.querySelector('.snapshot .plan')
      if (slot) slot.outerHTML = planSvg(this.game.layout)
    }
  }

  private release() {
    if (this.snapshot) URL.revokeObjectURL(this.snapshot.url)
    this.snapshot = undefined
  }

  private async thumbBlob(): Promise<Blob | undefined> {
    const photo = await this.game.photo()
    const bitmap = await createImageBitmap(photo)
    const canvas = document.createElement('canvas')
    canvas.width = THUMB.width
    canvas.height = THUMB.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    const scale = Math.max(THUMB.width / bitmap.width, THUMB.height / bitmap.height)
    const w = bitmap.width * scale
    const h = bitmap.height * scale
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, (THUMB.width - w) / 2, (THUMB.height - h) / 2, w, h)
    bitmap.close()
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? undefined), 'image/jpeg', 0.8))
  }

  /** The save sheet's photograph as a data URL for storage, or a fresh one. */
  private async thumbnail(): Promise<string | undefined> {
    try {
      const blob = this.snapshot?.blob ?? (await this.thumbBlob())
      if (!blob) return undefined
      return await new Promise((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined)
        reader.onerror = () => resolve(undefined)
        reader.readAsDataURL(blob)
      })
    } catch {
      return undefined
    }
  }
}
