/**
 * Whether this build shows expansion work that is not ready yet. Every registry row for a new id
 * carries `ready`. Production builds hide the rows that are not ready and refuse layouts that use
 * them. Dev builds, `vite --mode e2e` builds and Node tests show everything. Opening an expansion
 * flips its flags. This rule does not change.
 */
export const preview: boolean = import.meta.env?.MODE !== 'production'

/** The ids this build offers, in their registry order: all of them in preview, else the ready ones. */
export function offered<T>(ids: readonly T[], ready: (id: T) => boolean, all = preview): T[] {
  return ids.filter((id) => all || ready(id))
}
