import { createElement, type IconNode, X } from 'lucide'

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
export class Panels {
  readonly pop = el('#popover')
  readonly dialog = el<HTMLDialogElement>('#modal')
  private opener?: HTMLElement
  private timer = 0
  private notify = el('#notice')
  private previous?: HTMLElement
  constructor() {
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
    this.dialog.addEventListener('close', () => {
      this.previous?.focus({ preventScroll: true })
      this.previous = undefined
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
  dismiss(focus = false) {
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
    this.pop.style.maxHeight = `${Math.max(120, (up ? r.top : innerHeight - r.bottom) - 28)}px`
    if (trigger.matches(':focus-visible')) this.pop.querySelector('button')?.focus()
  }
  open(title: string, body: string, wide = false) {
    this.dismiss()
    this.notify.hidden = true
    if (!this.dialog.open && document.activeElement instanceof HTMLElement)
      this.previous = document.activeElement
    this.dialog.className = wide ? 'wide' : ''
    this.dialog.innerHTML = `<div class="split cap"><h2 id="dialog-title">${safe(title)}</h2>${control('close', 'Close', X)}</div>${body}<p class="error" role="alert" hidden></p>`
    this.dialog.showModal()
    this.dialog.scrollTop = 0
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
