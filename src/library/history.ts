import type { Layout } from '../world/types.ts'
import { LayoutError } from './layout.ts'

export type HistoryOptions = {
  /** Most undo steps kept. The redo stack can never exceed the steps undone. */
  limit?: number
  /** Most JSON characters kept across undo and redo together. */
  maxChars?: number
}

function snapshot(layout: Layout): string {
  try {
    const json = JSON.stringify(layout)
    if (typeof json === 'string') return json
  } catch {}
  throw new LayoutError(
    '',
    'This change cannot be recorded for undo because the layout is not plain data.',
  )
}

type Entry = { json: string; mark: number }

/**
 * Bounded undo and redo of whole layouts. Every entry is a private JSON copy,
 * so later changes to a pushed or returned layout never alter history.
 * The newest entry is always kept, even when it alone exceeds maxChars.
 */
export class History {
  readonly limit: number
  readonly maxChars: number
  private past: Entry[] = []
  private future: Entry[] = []
  private chars = 0
  /** The mark recorded with the layout that undo or redo last returned. */
  restored = 0

  constructor({ limit = 100, maxChars = 32 * 2 ** 20 }: HistoryOptions = {}) {
    if (!Number.isInteger(limit) || limit < 1)
      throw new RangeError('History limit must be at least 1')
    if (!(maxChars > 0)) throw new RangeError('History size must be positive')
    this.limit = limit
    this.maxChars = maxChars
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }

  get canRedo(): boolean {
    return this.future.length > 0
  }

  /**
   * Record the layout as it was before an edit. Clears redo. `mark` is any number the caller
   * wants back, in `restored`, when this layout is returned.
   */
  push(previous: Layout, mark = 0): void {
    const json = snapshot(previous)
    for (const old of this.future) this.chars -= old.json.length
    this.future = []
    this.past.push({ json, mark })
    this.chars += json.length
    this.trim()
  }

  undo(current: Layout, mark = 0): Layout | undefined {
    return this.move(this.past, this.future, current, mark)
  }

  redo(current: Layout, mark = 0): Layout | undefined {
    return this.move(this.future, this.past, current, mark)
  }

  clear(): void {
    this.past = []
    this.future = []
    this.chars = 0
  }

  private move(from: Entry[], to: Entry[], current: Layout, mark: number): Layout | undefined {
    if (!from.length) return
    const json = snapshot(current)
    const target = from.pop() as Entry
    this.chars -= target.json.length
    to.push({ json, mark })
    this.chars += json.length
    this.trim()
    this.restored = target.mark
    return JSON.parse(target.json) as Layout
  }

  // Forget the oldest undo steps first, then the furthest redo steps.
  private trim() {
    while (this.past.length > this.limit) this.chars -= (this.past.shift() as Entry).json.length
    while (this.chars > this.maxChars && this.past.length + this.future.length > 1) {
      const dropped = this.past.length ? this.past.shift() : this.future.shift()
      this.chars -= (dropped as Entry).json.length
    }
  }
}
