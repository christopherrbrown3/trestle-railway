import type { Layout } from '../world/types.ts'
import { encodeLayout, LayoutError, parseLayout } from './layout.ts'

/** Each saved layout lives under its own key as `header + "\n" + layout JSON`. */
export const PREFIX = 'trestle.layout.'
const RECORD = 'trestle-shelf'
const ID = /^[A-Za-z0-9_-]{1,64}$/

export type ShelfEntry = {
  id: string
  name: string
  updated: number
  /** Present when the stored record cannot be read. It can still be removed. */
  damaged?: true
}

/** A storage problem, with a message written for people. Nothing partial was written. */
export class ShelfError extends Error {
  override name = 'ShelfError'
}

/** `size` is the layout's length in characters, so a cut-short record shows without parsing it.
 * Records saved before it was added omit it. */
type Header = {
  format: typeof RECORD
  version: 1
  id: string
  name: string
  updated: number
  size?: number
}

const UNREADABLE = 'This saved layout is damaged and cannot be opened. You can remove it.'
const incomplete = (name: string) =>
  `"${name}" is damaged and cannot be opened. Its copy in this browser is incomplete, so it was probably cut short while saving. You can remove it.`
const invalid = (name: string) =>
  `"${name}" is damaged and cannot be opened. Part of the railway in its saved copy is not valid. You can remove it.`

function quota(error: unknown) {
  if (typeof error !== 'object' || error === null) return false
  const { name, code } = error as { name?: unknown; code?: unknown }
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  )
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function checkId(id: unknown): string {
  if (typeof id !== 'string' || !ID.test(id))
    throw new ShelfError(
      'A saved layout ID uses only letters, digits, "-" and "_", up to 64 characters.',
    )
  return id
}

function newId(taken: (id: string) => boolean) {
  for (;;) {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
    if (!taken(id)) return id
  }
}

function readHeader(id: string, value: string): Header {
  const end = value.indexOf('\n')
  if (end < 0) throw new Error('the record has no header')
  const header = JSON.parse(value.slice(0, end)) as Partial<Header> | null
  if (
    !header ||
    header.format !== RECORD ||
    header.version !== 1 ||
    header.id !== id ||
    typeof header.name !== 'string' ||
    typeof header.updated !== 'number' ||
    !Number.isFinite(header.updated) ||
    (header.size !== undefined && !(Number.isSafeInteger(header.size) && header.size >= 0))
  )
    throw new Error('the record header is not recognised')
  return header as Header
}

/**
 * Layouts saved in this browser. Every save writes exactly one storage key, so
 * a full quota leaves the previous copy, and every other layout, untouched.
 */
export class Shelf {
  private readonly injected?: Storage
  /** Older records checked once per session, keyed by ID, time and length. */
  private readonly checked = new Map<string, boolean>()
  /** Records that failed to open in this session. Saving or removing one forgets it. */
  private readonly failed = new Set<string>()

  constructor(storage?: Storage) {
    this.injected = storage
  }

  private get storage(): Storage {
    if (this.injected) return this.injected
    try {
      const storage = window.localStorage
      if (storage) return storage
    } catch {}
    throw new ShelfError(
      'This browser is not allowing local storage, so layouts cannot be saved here. Export the layout to a file instead.',
    )
  }

  private read(key: string): string | null {
    try {
      return this.storage.getItem(key)
    } catch (error) {
      if (error instanceof ShelfError) throw error
      throw new ShelfError(`Saved layouts could not be read (${reason(error)}).`)
    }
  }

  private keys(): string[] {
    const storage = this.storage
    try {
      const keys: string[] = []
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)
        if (key?.startsWith(PREFIX)) keys.push(key)
      }
      return keys
    } catch (error) {
      throw new ShelfError(`Saved layouts could not be listed (${reason(error)}).`)
    }
  }

  /** Newest first. Damaged records are listed so they can be removed. */
  list(): ShelfEntry[] {
    const entries: ShelfEntry[] = []
    for (const key of this.keys()) {
      const id = key.slice(PREFIX.length)
      if (!ID.test(id)) continue
      const value = this.read(key)
      if (value === null) continue
      let header: Header
      try {
        header = readHeader(id, value)
      } catch {
        entries.push({ id, name: 'Damaged layout', updated: 0, damaged: true })
        continue
      }
      const { name, updated } = header
      entries.push(
        this.intact(id, header, value) ? { id, name, updated } : { id, name, updated, damaged: true },
      )
    }
    return entries.sort((a, b) => b.updated - a.updated || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  }

  /** Create a layout, or replace the one with this ID. Returns the ID. */
  save(layout: Layout, id?: string): string {
    const body = encodeLayout(layout)
    const target =
      id === undefined ? newId((candidate) => this.read(PREFIX + candidate) !== null) : checkId(id)
    const header: Header = {
      format: RECORD,
      version: 1,
      id: target,
      name: layout.name,
      updated: Date.now(),
      size: body.length,
    }
    const value = `${JSON.stringify(header)}\n${body}`
    const key = PREFIX + target
    const existed = this.read(key) !== null
    try {
      this.storage.setItem(key, value)
    } catch (error) {
      const kept = existed ? 'The previously saved copy is unchanged.' : 'Nothing was saved.'
      if (quota(error))
        throw new ShelfError(
          `There is not enough browser storage to save "${layout.name}". ${kept} Export it to a file or remove another saved layout, then try again.`,
        )
      throw new ShelfError(`"${layout.name}" could not be saved (${reason(error)}). ${kept}`)
    }
    if (this.read(key) !== value)
      throw new ShelfError(
        `"${layout.name}" was not stored correctly. Export it to a file to keep a copy.`,
      )
    this.failed.delete(target)
    return target
  }

  open(id: string): Layout {
    const value = this.read(PREFIX + checkId(id))
    if (value === null) throw new ShelfError('That saved layout no longer exists.')
    let header: Header
    try {
      header = readHeader(id, value)
    } catch (error) {
      this.failed.add(id)
      throw new ShelfError(UNREADABLE, { cause: error })
    }
    const body = value.slice(value.indexOf('\n') + 1)
    if (header.size !== undefined && body.length !== header.size) {
      this.failed.add(id)
      throw new ShelfError(incomplete(header.name))
    }
    try {
      return parseLayout(body)
    } catch (error) {
      this.failed.add(id)
      // An empty or unparsable copy was cut short. Anything else is a railway that no longer checks out.
      const unread = error instanceof LayoutError && error.path === ''
      throw new ShelfError((unread ? incomplete : invalid)(header.name), { cause: error })
    }
  }

  /** Whether a record looks openable, without validating the railway. New records compare their
   * length. Older ones are parsed once and remembered until they change. */
  private intact(id: string, header: Header, value: string) {
    if (this.failed.has(id)) return false
    const length = value.length - value.indexOf('\n') - 1
    if (header.size !== undefined) return length === header.size
    const key = `${id}:${header.updated}:${value.length}`
    let ok = this.checked.get(key)
    if (ok === undefined) {
      try {
        JSON.parse(value.slice(value.length - length))
        ok = true
      } catch {
        ok = false
      }
      this.checked.set(key, ok)
    }
    return ok
  }

  /** Removing a layout that is already gone does nothing. */
  remove(id: string): void {
    const key = PREFIX + checkId(id)
    this.failed.delete(id)
    try {
      this.storage.removeItem(key)
    } catch (error) {
      if (error instanceof ShelfError) throw error
      throw new ShelfError(`The saved layout could not be removed (${reason(error)}).`)
    }
  }
}
