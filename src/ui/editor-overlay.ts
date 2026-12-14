import type { Point } from '../rail/index.ts'
import type { Screen } from '../editor/pick.ts'

export type Tone = 'ok' | 'bad' | 'select' | 'ghost' | 'raise' | 'lower' | 'flatten'
export type Mark =
  /** A ribbon of real width in metres, such as a track bed. */
  | { kind: 'band'; points: Point[]; width: number; tone: Tone }
  | { kind: 'line'; points: Point[]; tone: Tone; dashed?: boolean; closed?: boolean }
  | { kind: 'area'; points: Point[]; tone: Tone }
  | { kind: 'dot'; at: Point; tone: Tone; size?: number; shape?: 'ring' | 'diamond' | 'pulse' }

export type Projection = {
  project: (p: Point) => Screen
  /** Screen pixels per metre at a world point. */
  scale: (p: Point) => number
}

const fmt = (n: number) => n.toFixed(1)

/** A plan drawn over the canvas through the live camera, so previews stay on the model. */
export class Overlay {
  readonly svg: SVGSVGElement
  readonly chip: HTMLElement
  marks: Mark[] = []
  label?: { at: Point; text: string; tone: Tone }
  private drawn = ''
  constructor(parent: HTMLElement) {
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.svg.id = 'editor-overlay'
    this.svg.setAttribute('aria-hidden', 'true')
    this.chip = document.createElement('div')
    this.chip.id = 'editor-chip'
    this.chip.hidden = true
    this.chip.setAttribute('role', 'status')
    parent.prepend(this.svg, this.chip)
  }
  clear() {
    this.marks = []
    this.label = undefined
  }
  render(view: Projection, visible: boolean) {
    const html = visible ? this.marks.map((m) => this.mark(m, view)).join('') : ''
    if (html !== this.drawn) {
      this.svg.innerHTML = html
      this.drawn = html
    }
    const label = visible ? this.label : undefined
    const at = label && view.project(label.at)
    this.chip.hidden = !at?.visible
    if (label && at?.visible) {
      if (this.chip.textContent !== label.text) this.chip.textContent = label.text
      this.chip.dataset.tone = label.tone
      this.chip.style.transform = `translate(${fmt(at.x)}px, ${fmt(at.y)}px)`
    }
  }
  private runs(points: Point[], view: Projection, closed = false) {
    const out: string[] = []
    let run: string[] = []
    for (const p of closed ? [...points, points[0]] : points) {
      const s = view.project(p)
      if (s.visible) run.push(`${fmt(s.x)},${fmt(s.y)}`)
      else if (run.length) {
        out.push(run.join(' '))
        run = []
      }
    }
    if (run.length) out.push(run.join(' '))
    return out
  }
  private mark(m: Mark, view: Projection) {
    if (m.kind === 'dot') {
      const p = view.project(m.at)
      if (!p.visible) return ''
      const r = m.size ?? 7
      const x = fmt(p.x),
        y = fmt(p.y)
      if (m.shape === 'diamond')
        return `<path class="dot ${m.tone}" d="M${x} ${fmt(p.y - r)}l${r} ${r}l${-r} ${r}l${-r} ${-r}Z"/>`
      return `<circle class="dot ${m.tone} ${m.shape ?? ''}" cx="${x}" cy="${y}" r="${r}"/>`
    }
    if (m.kind === 'area') {
      return this.runs(m.points, view, true)
        .map((pts) => `<polygon class="area ${m.tone}" points="${pts}"/>`)
        .join('')
    }
    if (m.kind === 'band') {
      const mid = m.points[Math.floor(m.points.length / 2)]
      const width = Math.max(3, Math.min(60, view.scale(mid) * m.width))
      return this.runs(m.points, view)
        .map(
          (pts) =>
            `<polyline class="band ${m.tone}" stroke-width="${fmt(width)}" points="${pts}"/><polyline class="rail ${m.tone}" points="${pts}"/>`,
        )
        .join('')
    }
    return this.runs(m.points, view, m.closed)
      .map((pts) => `<polyline class="line ${m.tone}${m.dashed ? ' dashed' : ''}" points="${pts}"/>`)
      .join('')
  }
}
