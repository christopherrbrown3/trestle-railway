import { ArrowDown, ArrowUp, Palette, Plus, Trash2 } from 'lucide'
import { LIMITS } from '../library/layout.ts'
import type { Train, Vehicle } from '../rail/types.ts'
import './collection.css'
import { AT_TOP, icon, type Panels, safe, seen } from './common.ts'
import {
  append,
  blankDraft,
  COLOR,
  consistSvg,
  copyDraft,
  type Draft,
  entry,
  finish,
  hasTightCurveOverhang,
  KINDS,
  LIVERIES,
  LOCOMOTIVES,
  label,
  lead,
  move,
  problem,
  removeAt,
  summary,
  vehicleSvg,
} from './consist-model.ts'

/**
 * Assemble a new train or change an existing one. Resolves with the name,
 * vehicles and colour on confirm, or undefined when the dialog is dismissed.
 * A new train starts from `train` when given, such as the design the trains
 * tool places next. The caller places the train on the layout. The dialog
 * works on a copy, so nothing outside changes until the caller applies it.
 */
export function configureTrain(
  panels: Panels,
  train?: Draft,
  editing = train !== undefined,
  gauge: import('../rail/types.ts').Gauge = 'metre',
): Promise<Pick<Train, 'name' | 'vehicles' | 'color'> | undefined> {
  return new Promise((resolve) => {
    const draft: Draft = train ? copyDraft(train) : blankDraft()
    panels.open(
      editing ? 'Edit train' : 'New train',
      `<form class="consist" data-consist novalidate>
  <div class="consist-stage" aria-hidden="true"><div class="consist-rail"></div></div>
  <p class="consist-summary" aria-live="polite"></p>
  <p class="ed-hint" data-overhang hidden>Long cars overhang on this layout's tightest curves.</p>
  <label class="field"><span>Name</span><input name="name" autocomplete="off" spellcheck="false" maxlength="${LIMITS.name}" required></label>
  <fieldset class="consist-leads"><legend>Locomotive</legend><div class="tiles" role="radiogroup" aria-label="Locomotive"></div></fieldset>
  <fieldset><legend>Cars behind the locomotive</legend><ol class="cars"></ol>
   <div class="adders" role="group" aria-label="Add a vehicle">${KINDS.filter(
     (kind) => kind !== 'northerntender',
   )
     .map(
       (kind) =>
         `<button type="button" data-choice="add" data-kind="${safe(kind)}" aria-label="Add ${safe(label(kind))}">${icon(Plus, 15)}<span>${safe(entry(kind).noun)}</span></button>`,
     )
     .join('')}</div>
  </fieldset>
  <fieldset><legend>Livery</legend><div class="swatches" role="radiogroup" aria-label="Livery">${LIVERIES.map((l) => `<button type="button" role="radio" data-choice="color" data-color="${l.color}" aria-label="${safe(l.name)}" title="${safe(l.name)}" style="--swatch:${l.color}"></button>`).join('')}<label class="swatch-custom" title="Custom colour">${icon(Palette, 16)}<span>Custom</span><input type="color" name="color"></label></div></fieldset>
  <footer><button type="button" data-choice="cancel">Cancel</button><button type="submit" class="primary">${editing ? 'Save train' : 'Add train'}</button></footer>
</form>`,
      true,
    )
    const dialog = panels.dialog
    const form = dialog.querySelector<HTMLFormElement>('[data-consist]')
    if (!form) return resolve(undefined)
    const name = form.elements.namedItem('name') as HTMLInputElement
    const picker = form.elements.namedItem('color') as HTMLInputElement
    const rail = form.querySelector('.consist-rail') as HTMLElement
    const cars = form.querySelector('.cars') as HTMLOListElement
    const leads = form.querySelector('.tiles') as HTMLElement
    const status = form.querySelector('.consist-summary') as HTMLElement
    const overhang = form.querySelector<HTMLElement>('[data-overhang]')
    if (!overhang) return resolve(undefined)
    const error = dialog.querySelector<HTMLElement>('.error')
    name.value = draft.name
    let settled = false

    const render = (focus?: string) => {
      rail.innerHTML = consistSvg(draft.vehicles, draft.color, 58)
      status.textContent = summary(draft.vehicles)
      if (overhang) overhang.hidden = !hasTightCurveOverhang(draft.vehicles, gauge)
      leads.innerHTML = LOCOMOTIVES.map((kind) => {
        const on = draft.vehicles[0] === kind
        return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-choice="lead" data-kind="${safe(kind)}" class="tile">${vehicleSvg(kind, draft.color, 30)}<span><strong>${safe(entry(kind).noun)}</strong><small>${safe(entry(kind).number)}</small></span></button>`
      }).join('')
      const last = draft.vehicles.length - 1
      cars.innerHTML =
        draft.vehicles
          .slice(1)
          .map((kind, i) => {
            const at = i + 1
            const name = safe(label(kind))
            return `<li data-index="${at}"><span class="car-art">${vehicleSvg(kind, draft.color, 24)}</span><span class="car-name"><b>${at + 1}</b>${name}</span>
<button type="button" data-choice="up" data-index="${at}" aria-label="Move ${name}, position ${at + 1}, forward" title="Move forward" ${at === 1 ? 'disabled' : ''}>${icon(ArrowUp, 17)}</button>
<button type="button" data-choice="down" data-index="${at}" aria-label="Move ${name}, position ${at + 1}, back" title="Move back" ${at === last ? 'disabled' : ''}>${icon(ArrowDown, 17)}</button>
<button type="button" data-choice="remove" data-index="${at}" aria-label="Remove ${name}, position ${at + 1}" title="Remove">${icon(Trash2, 17)}</button></li>`
          })
          .join('') || '<li class="empty">Just the locomotive. Add coaches or wagons below.</li>'
      const full = draft.vehicles.length >= LIMITS.vehicles
      for (const button of form.querySelectorAll<HTMLButtonElement>('[data-choice=add]'))
        button.disabled = full
      const preset = LIVERIES.some((l) => l.color === draft.color.toLowerCase())
      for (const swatch of form.querySelectorAll<HTMLElement>('[data-choice=color]')) {
        const on = swatch.dataset.color === draft.color.toLowerCase()
        swatch.setAttribute('aria-checked', String(on))
        swatch.tabIndex =
          on || (!preset && swatch === swatch.parentElement?.firstElementChild) ? 0 : -1
      }
      picker.value = COLOR.test(draft.color) ? draft.color : '#b72724'
      picker.closest('label')?.classList.toggle('on', !preset)
      if (focus) form.querySelector<HTMLElement>(focus)?.focus()
    }

    const done = (value: Draft | undefined) => {
      if (settled) return
      settled = true
      dialog.removeEventListener('click', click)
      dialog.removeEventListener('keydown', keys)
      dialog.removeEventListener('close', closed)
      form.removeEventListener('submit', submit)
      observer.disconnect()
      resolve(value)
    }
    const fail = (message: string) => {
      if (!error) return
      error.hidden = false
      error.textContent = message
    }
    const click = (e: Event) => {
      const target =
        e.target instanceof Element ? e.target.closest<HTMLElement>('[data-choice]') : null
      if (!target || !form.contains(target)) return
      const index = Number(target.dataset.index)
      const kind = target.dataset.kind as Vehicle
      if (error) error.hidden = true
      switch (target.dataset.choice) {
        case 'cancel':
          return panels.close()
        case 'lead':
          draft.vehicles = lead(draft.vehicles, kind)
          return render(`[data-choice=lead][data-kind="${kind}"]`)
        case 'add': {
          draft.vehicles = append(draft.vehicles, kind)
          render()
          const next = form.querySelector<HTMLElement>(`[data-choice=add][data-kind="${kind}"]`)
          if (next && !(next as HTMLButtonElement).disabled) next.focus()
          cars.lastElementChild?.scrollIntoView({ block: 'nearest' })
          return
        }
        case 'up':
        case 'down': {
          const delta = target.dataset.choice === 'up' ? -1 : 1
          draft.vehicles = move(draft.vehicles, index, delta)
          const to = index + delta
          const focus = form.querySelector(
            `[data-choice=${target.dataset.choice}][data-index="${to}"]:not(:disabled)`,
          )
            ? `[data-choice=${target.dataset.choice}][data-index="${to}"]`
            : `[data-index="${to}"] button:not(:disabled)`
          return render(focus)
        }
        case 'remove': {
          draft.vehicles = removeAt(draft.vehicles, index)
          const left = draft.vehicles.length - 1
          return render(
            left >= 1
              ? `[data-choice=remove][data-index="${Math.min(index, left)}"]`
              : '[data-choice=add]',
          )
        }
        case 'color':
          draft.color = target.dataset.color ?? draft.color
          return render(`[data-choice=color][data-color="${draft.color}"]`)
      }
    }
    /** Arrow keys move within radio groups; Alt with arrows reorders cars. */
    const keys = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null
      if (!target || !form.contains(target)) return
      const group = target.closest('[role=radiogroup]')
      if (group && target.getAttribute('role') === 'radio' && e.key.startsWith('Arrow')) {
        const radios = [...group.querySelectorAll<HTMLElement>('[role=radio]')]
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
        const next = radios[(radios.indexOf(target) + step + radios.length) % radios.length]
        e.preventDefault()
        next.click()
        return
      }
      const row = target.closest<HTMLElement>('.cars li[data-index]')
      if (row && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        row
          .querySelector<HTMLButtonElement>(
            `[data-choice=${e.key === 'ArrowUp' ? 'up' : 'down'}]:not(:disabled)`,
          )
          ?.click()
      }
    }
    const submit = (e: SubmitEvent) => {
      e.preventDefault()
      draft.name = name.value
      const issue = problem(draft)
      if (issue) {
        fail(issue)
        if (!name.value.trim()) name.focus()
        return
      }
      const value = finish(draft)
      done(value)
      panels.close()
    }
    // A close event is dispatched later; one left over from an earlier dialog must not cancel this one.
    const closed = () => {
      if (!dialog.open || !form.isConnected) done(undefined)
    }
    form.addEventListener('submit', submit)
    dialog.addEventListener('click', click)
    dialog.addEventListener('keydown', keys)
    dialog.addEventListener('close', closed)
    picker.addEventListener('input', () => {
      draft.color = picker.value
      render()
    })
    name.addEventListener('input', () => {
      if (error) error.hidden = true
    })
    // Another dialog replacing this one counts as cancelling.
    const observer = new MutationObserver(() => {
      if (!form.isConnected) done(undefined)
    })
    observer.observe(dialog, { childList: true })
    render()
    if (seen(dialog, name)) {
      name.focus(AT_TOP)
      if (!editing) name.select()
    }
  })
}
