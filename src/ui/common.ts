import { ChevronDown, createElement, type IconNode, X } from 'lucide'

export function el<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  const node = root.querySelector<T>(selector)
  if (!node) throw new Error(`Missing control ${selector}`)
  return node
}
export function safe(value: unknown) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
export function icon(shape: IconNode, size = 20) {
  const svg = createElement(shape)
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('stroke-width', '1.85')
  return svg.outerHTML
}
export function control(action: string, label: string, shape: IconNode, visible = '', extra = '') {
  return `<button type="button" data-action="${safe(action)}" aria-label="${safe(label)}" title="${safe(label)}" ${extra}>${icon(shape)}${visible ? `<span>${safe(visible)}</span>` : ''}</button>`
}
export function pressed(action: string, value: boolean) {
  const button = document.querySelector(`[data-action="${action}"]`)
  button?.setAttribute('aria-pressed', String(value))
}
export function errorText(e: unknown) {
  return e instanceof Error ? e.message : 'Unable to complete the action.'
}
export function saveBlob(data: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(data)
  a.download = name.replaceAll(/[\\/:*?"<>|]/g, '-')
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
/**
 * For the focus a dialog takes as it opens, so a long one still shows its title and Close first.
 * Focus moved later by the keys scrolls as usual.
 */
export const AT_TOP: FocusOptions = { preventScroll: true }
/**
 * Whether a control shows clear of an opening dialog's foot, its scroll padding. Only such a
 * control takes the opening focus: WebKit scrolls to any other, despite being asked not to,
 * and the title and Close leave the screen. Focus otherwise stays on Close.
 */
export function seen(dialog: HTMLElement, control: Element) {
  const clear = parseFloat(getComputedStyle(dialog).scrollPaddingBottom) || 0
  return control.getBoundingClientRect().bottom <= dialog.getBoundingClientRect().bottom - clear
}
type Span = { top: number; bottom: number }
/**
 * The tallest a popover may grow from its trigger. It stays clear of the upper strip (opening
 * upwards) or the lower controls (opening downwards) when that still leaves 180 px to scroll a
 * list. On a shorter screen it may cover them, as it always could.
 */
export function popoverHeight(up: boolean, trigger: Span, edges: readonly Span[], height: number) {
  const room = up
    ? trigger.top - 14 - Math.max(0, ...edges.map((box) => box.bottom + 8))
    : Math.min(height, ...edges.map((box) => box.top - 8)) - trigger.bottom - 14
  const fallback = (up ? trigger.top : height - trigger.bottom) - 28
  return Math.max(120, room >= 180 ? Math.min(room, fallback) : fallback)
}
/** The same names as the time-of-day control on the upper strip. */
export function lightName(time: number) {
  return ['Daylight', 'Golden hour', 'Night'][Math.min(2, Math.max(0, Math.round(time)))]
}
/** Controls a person can reach with Tab inside a container, in document order. */
const REACHABLE =
  'button:not(:disabled), input:not(:disabled, [type=hidden]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]'
export function reachable(root: ParentNode) {
  return [...root.querySelectorAll<HTMLElement>(REACHABLE)].filter(
    (node) => node.tabIndex >= 0 && node.getClientRects().length > 0 && !node.closest('[inert]'),
  )
}
/**
 * The control Tab moves to inside a modal, wrapping at either end. Focus that has left the
 * modal comes back to its first control, or its last going backwards. The modal moves focus
 * itself, because Safari's Tab otherwise skips buttons and would leave a gallery of them.
 */
export function nextFocus(controls: readonly HTMLElement[], current: Element | null, back: boolean) {
  if (!controls.length) return undefined
  const at = current ? controls.indexOf(current as HTMLElement) : -1
  if (at < 0) return back ? controls[controls.length - 1] : controls[0]
  return controls[(at + (back ? -1 : 1) + controls.length) % controls.length]
}
export class Panels {
  readonly pop = el('#popover')
  readonly dialog = el<HTMLDialogElement>('#modal')
  private opener?: HTMLElement
  private timer = 0
  private notify = el('#notice')
  private previous?: HTMLElement
  /** The opener's action, to find it again if it was redrawn while the dialog was up. */
  private previousAction?: string
  /** Watches the open dialog and its content, to know whether there is more to scroll to. */
  private sizes = new ResizeObserver(() => this.cue())
  constructor() {
    this.dialog.addEventListener('scroll', () => this.cue(), { passive: true })
    this.dialog.addEventListener('click', (e) => {
      if (
        e.target === this.dialog &&
        !(
          e.clientX > this.dialog.offsetLeft &&
          e.clientX < this.dialog.offsetLeft + this.dialog.offsetWidth &&
          e.clientY > this.dialog.offsetTop &&
          e.clientY < this.dialog.offsetTop + this.dialog.offsetHeight
        )
      )
        this.close()
    })
    // A modal keeps Tab inside itself, and focus that escapes anyway is brought back.
    this.dialog.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return
      const next = nextFocus(reachable(this.dialog), document.activeElement, e.shiftKey)
      if (!next) return
      e.preventDefault()
      next.focus()
    })
    document.addEventListener('focusin', (e) => {
      if (!this.dialog.open || !(e.target instanceof Node) || this.dialog.contains(e.target)) return
      reachable(this.dialog)[0]?.focus()
    })
    this.dialog.addEventListener('close', () => {
      if (this.dialog.open) return
      this.restoreFocus()
    })
    document.addEventListener('pointerdown', (e) => {
      if (
        !this.pop.hidden &&
        e.target instanceof Node &&
        !this.pop.contains(e.target) &&
        !this.opener?.contains(e.target)
      )
        this.dismiss()
    })
    window.addEventListener('resize', () => this.dismiss())
  }
  toast(message: string, duration = 2800) {
    this.notify.textContent = message
    this.notify.hidden = false
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => {
      this.notify.hidden = true
    }, duration)
  }
  /** Hide the notice early, only if it still shows this message. */
  clear(message: string) {
    if (this.notify.textContent !== message) return
    window.clearTimeout(this.timer)
    this.notify.hidden = true
  }
  /**
   * Return focus to whatever opened the dialog, or to the same control if it was redrawn. The
   * close event arrives a task after the dialog shuts, so focus that has already moved to a
   * control (by the browser's own restore, or by a person moving on) stays where it is.
   */
  private restoreFocus() {
    const action = this.previousAction
    let target = this.previous
    this.previous = undefined
    this.previousAction = undefined
    const now = document.activeElement
    if (now instanceof HTMLElement && now !== document.body && !this.dialog.contains(now)) return
    if (!target?.isConnected || !target.getClientRects().length)
      target = action
        ? (reachable(document).find((node) => node.dataset.action === action) ?? undefined)
        : undefined
    target?.focus({ preventScroll: true })
  }
  /** Close the popover. Focus inside it goes back to its opener rather than to the page. */
  dismiss(focus = false) {
    if (document.activeElement && this.pop.contains(document.activeElement)) focus = true
    this.pop.hidden = true
    this.pop.replaceChildren()
    this.opener?.setAttribute('aria-expanded', 'false')
    if (focus) this.opener?.focus()
    this.opener = undefined
  }
  show(trigger: HTMLElement, title: string, body: string) {
    const same = this.opener === trigger
    this.dismiss()
    if (same) return
    this.opener = trigger
    trigger.setAttribute('aria-expanded', 'true')
    this.pop.innerHTML = `<div class="split cap"><h2>${safe(title)}</h2>${control('dismiss', 'Close', X)}</div>${body}`
    this.pop.hidden = false
    this.pop.scrollTop = 0
    const r = trigger.getBoundingClientRect()
    const center = r.left + r.width / 2
    const x = Math.min(
      innerWidth - this.pop.offsetWidth - 12,
      Math.max(12, center - this.pop.offsetWidth / 2),
    )
    this.pop.style.left = `${x}px`
    const up = r.y > innerHeight / 2
    this.pop.style.bottom = up ? `${innerHeight - r.top + 14}px` : 'auto'
    this.pop.style.top = up ? 'auto' : `${r.bottom + 14}px`
    const edges = [...document.querySelectorAll(up ? '#top' : '#desk, .ed-bar, #ride .corner')]
      .map((e) => e.getBoundingClientRect())
      .filter((box) => box.height > 0)
    this.pop.style.maxHeight = `${popoverHeight(up, r, edges, innerHeight)}px`
    if (trigger.matches(':focus-visible')) this.pop.querySelector('button')?.focus()
  }
  /**
   * A live dialog adjusts the picture itself, so it sits at the side (or low on a phone)
   * without dimming or blurring the scene. It stays modal for focus and Escape.
   */
  open(title: string, body: string, wide = false, live = false) {
    this.dismiss()
    this.notify.hidden = true
    if (
      !this.dialog.open &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      this.previous = document.activeElement
      this.previousAction = document.activeElement.dataset.action
    }
    // Toggle only the width and placement. The dialog keeps its spruce casing.
    this.dialog.classList.toggle('wide', wide)
    this.dialog.classList.toggle('live', live)
    this.dialog.innerHTML = `<div class="split cap"><h2 id="dialog-title">${safe(title)}</h2>${control('close', 'Close', X)}</div>${body}<p class="error" role="alert" hidden></p><div class="more" aria-hidden="true">${icon(ChevronDown, 18)}</div>`
    this.dialog.showModal()
    this.dialog.scrollTop = 0
    this.sizes.disconnect()
    for (const node of [this.dialog, ...this.dialog.children]) this.sizes.observe(node)
    this.cue()
  }
  /**
   * A dialog taller than the window scrolls, and overlay scrollbars show nothing until then.
   * Mark it while content remains below, above any action row pinned to its foot.
   */
  private cue() {
    const { dialog } = this
    const foot = dialog.querySelector<HTMLElement>('.collection footer, .consist footer')
    dialog.style.setProperty('--foot', `${foot?.offsetHeight ?? 0}px`)
    const below = dialog.scrollHeight - dialog.clientHeight - dialog.scrollTop
    dialog.toggleAttribute('data-more', below > 4)
  }
  close() {
    this.dismiss()
    this.dialog.close()
  }
  report(e: unknown) {
    const msg = errorText(e)
    if (this.dialog.open) {
      const area = el('.error', this.dialog)
      area.hidden = false
      area.textContent = msg
      area.scrollIntoView({ block: 'nearest' })
    } else this.toast(msg, 4400)
  }
}
