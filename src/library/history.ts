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

/**
 * Bounded undo and redo of whole layouts. Every entry is a private JSON copy,
 * so later changes to a pushed or returned layout never alter history.
 * The newest entry is always kept, even when it alone exceeds maxChars.
 */
export class History {
  readonly limit: number
  readonly maxChars: number
  private past: string[] = []
  private future: string[] = []
  private chars = 0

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

  /** Record the layout as it was before an edit. Clears redo. */
  push(previous: Layout): void {
    const entry = snapshot(previous)
    for (const old of this.future) this.chars -= old.length
    this.future = []
    this.past.push(entry)
    this.chars += entry.length
    this.trim()
  }

  undo(current: Layout): Layout | undefined {
    return this.move(this.past, this.future, current)
  }

  redo(current: Layout): Layout | undefined {
    return this.move(this.future, this.past, current)
  }

  clear(): void {
    this.past = []
    this.future = []
    this.chars = 0
  }

  private move(from: string[], to: string[], current: Layout): Layout | undefined {
    if (!from.length) return
    const entry = snapshot(current)
    const target = from.pop() as string
    this.chars -= target.length
    to.push(entry)
    this.chars += entry.length
    this.trim()
    return JSON.parse(target) as Layout
  }

  // Forget the oldest undo steps first, then the furthest redo steps.
  private trim() {
    while (this.past.length > this.limit) this.chars -= (this.past.shift() as string).length
    while (this.chars > this.maxChars && this.past.length + this.future.length > 1) {
      const dropped = this.past.length ? this.past.shift() : this.future.shift()
      this.chars -= (dropped as string).length
    }
  }
}
