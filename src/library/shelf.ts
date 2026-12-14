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

type Header = { format: typeof RECORD; version: 1; id: string; name: string; updated: number }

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
    !Number.isFinite(header.updated)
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
      try {
        const { name, updated } = readHeader(id, value)
        entries.push({ id, name, updated })
      } catch {
        entries.push({ id, name: 'Damaged layout', updated: 0, damaged: true })
      }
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
    return target
  }

  open(id: string): Layout {
    const value = this.read(PREFIX + checkId(id))
    if (value === null) throw new ShelfError('That saved layout no longer exists.')
    let header: Header
    try {
      header = readHeader(id, value)
    } catch (error) {
      throw new ShelfError(
        `This saved layout is damaged and cannot be opened (${reason(error)}). You can remove it.`,
      )
    }
    try {
      return parseLayout(value.slice(value.indexOf('\n') + 1))
    } catch (error) {
      const detail =
        error instanceof LayoutError || error instanceof RangeError ? error.message : reason(error)
      throw new ShelfError(
        `"${header.name}" is damaged and cannot be opened: ${detail} You can remove it.`,
      )
    }
  }

  /** Removing a layout that is already gone does nothing. */
  remove(id: string): void {
    const key = PREFIX + checkId(id)
    try {
      this.storage.removeItem(key)
    } catch (error) {
      if (error instanceof ShelfError) throw error
      throw new ShelfError(`The saved layout could not be removed (${reason(error)}).`)
    }
  }
}
