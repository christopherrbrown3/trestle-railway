import { History } from '../library/history.ts'
import { validateLayout } from '../library/layout.ts'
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
  /** A detached copy of the live layout for previews. Changing it changes nothing. */
  draft(): Layout {
    return structuredClone(this.host.layout)
  }
  edit<T>(change: (draft: Layout) => T): Promise<T> {
    return this.run(async () => {
      const before = this.host.layout
      const draft = this.draft()
      const result = change(draft)
      await this.host.apply(validateLayout(draft))
      // The previous layout object is no longer live, so it is still the exact prior state.
      this.history.push(before)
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
    this.history.clear()
    this.onChange()
  }
  private step(way: 'undo' | 'redo') {
    return this.run(async () => {
      const current = this.host.layout
      const target = this.history[way](current)
      if (!target) return false
      try {
        await this.host.apply(target)
      } catch (error) {
        // Restore the stacks so the step can be tried again.
        this.history[way === 'undo' ? 'redo' : 'undo'](target)
        throw error
      }
      return true
    })
  }
  private run<T>(task: () => Promise<T>): Promise<T> {
    this.waiting++
    const next = this.queue.then(task).finally(() => {
      this.waiting--
      this.onChange()
    })
    this.queue = next.catch(() => {})
    this.onChange()
    return next
  }
}
