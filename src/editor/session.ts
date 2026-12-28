import { History } from '../library/history.ts'
import { assertAdditions, formatFor, validateLayout } from '../library/layout.ts'
import type { Layout } from '../world/types.ts'

/** The live world the editor changes. `apply` must show the layout before resolving. */
export type Host = {
  readonly layout: Layout
  apply(layout: Layout): Promise<unknown>
}

/**
 * Draft transactions. Each edit works on a private copy of the live layout. A
 * failed edit throws before anything is shown, so the world never changes
 * halfway. A successful edit is validated like a saved file, becomes one undo
 * step and is applied as a whole. Edits run one at a time in call order.
 */
export class Session {
  readonly history: History
  private readonly host: Host
  private queue: Promise<unknown> = Promise.resolve()
  private waiting = 0
  /** Bumped by clear(), when another layout opens. Older queued work is dropped. */
  private epoch = 0
  private current = 0
  private latest = 0
  /** Called after every change to the layout or to the undo stacks. */
  onChange: () => void = () => {}
  constructor(host: Host, history = new History()) {
    this.host = host
    this.history = history
  }
  get busy() {
    return this.waiting > 0
  }
  get canUndo() {
    return this.history.canUndo
  }
  get canRedo() {
    return this.history.canRedo
  }
  /**
   * Names the state on the table. Every edit makes a new one, and undo and redo bring an
   * earlier one back, so a board returned to how it was saved compares equal.
   */
  get revision() {
    return this.current
  }
  /** A detached copy of the live layout for previews. Changing it changes nothing. */
  draft(): Layout {
    return structuredClone(this.host.layout)
  }
  edit<T>(change: (draft: Layout) => T): Promise<T> {
    return this.run(async () => {
      const before = this.host.layout
      const draft = this.draft()
      const result = change(draft)
      // Checked as the format it would be saved in, so an edit that adds anything new reads as format 2.
      const next = validateLayout({ ...draft, version: formatFor(draft) })
      assertAdditions(before, next)
      await this.show(next, before)
      // The previous layout object is no longer live, so it is still the exact prior state.
      this.history.push(before, this.current)
      this.current = ++this.latest
      return result
    })
  }
  undo() {
    return this.step('undo')
  }
  redo() {
    return this.step('redo')
  }
  clear() {
    this.epoch++
    this.history.clear()
    this.onChange()
  }
  private step(way: 'undo' | 'redo') {
    return this.run(async () => {
      const current = this.host.layout
      const target = this.history[way](current, this.current)
      if (!target) return false
      const revision = this.history.restored
      try {
        await this.show(target, current)
      } catch (error) {
        // Restore the stacks so the step can be tried again.
        this.history[way === 'undo' ? 'redo' : 'undo'](target, revision)
        throw error
      }
      this.current = revision
      return true
    })
  }
  /**
   * The name belongs to the saved file, not to the edit history: Save and Save
   * as copy rename the live layout, and undo, redo or an edit drawn meanwhile
   * must not bring an older name back.
   */
  private async show(layout: Layout, live: Layout) {
    layout.name = live.name
    await this.host.apply(layout)
    // A rename while the layout was being drawn landed on the previous object.
    if (layout.name !== live.name) layout.name = live.name
  }
  private run<T>(task: () => Promise<T>): Promise<T> {
    this.waiting++
    const epoch = this.epoch
    const guarded = () => {
      if (epoch !== this.epoch)
        throw new Error('Another layout opened before this edit was drawn, so it was not applied.')
      return task()
    }
    const next = this.queue.then(guarded).finally(() => {
      this.waiting--
      this.onChange()
    })
    this.queue = next.catch(() => {})
    this.onChange()
    return next
  }
}
