import type { WebGLRenderer } from 'three'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'

// The texture decoder for packed stock and scenery (plan 2.7.5, D9), loaded only when a
// layout first shows a Basis map. Everything comes from the site's own origin.
//
// The BasisU transcoder is copied from three into public/basis/ by scripts/basis.mjs and runs
// in public/basis/basis_worker.js, a same-origin worker file. Three's own KTX2Loader would
// build its worker from a blob: URL, which the Content-Security-Policy does not allow.

const BASIS = `${import.meta.env?.BASE_URL ?? './'}basis/`

/** Transcoding a map takes tens of milliseconds; two workers keep a base file's maps moving. */
const WORKERS = 2

type Failure = { promise: Promise<never>; reject: (error: Error) => void }
function failure(): Failure {
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<never>((_, fail) => {
    reject = fail
  })
  promise.catch(() => {})
  return { promise, reject }
}

export class SiteKTX2Loader extends KTX2Loader {
  private binary?: Promise<ArrayBuffer>
  /** Rejects when a worker of the current set fails; a fresh one replaces it each time. */
  private failed = failure()

  constructor() {
    super()
    // The pool waits for an answer that a broken worker never sends, so every transcode also
    // races the failure of the workers it was given to.
    const pool = this.workerPool
    const post = pool.postMessage.bind(pool)
    pool.postMessage = (message, transfer) =>
      Promise.race([post(message, transfer), this.failed.promise])
  }

  override init() {
    this.transcoderPending ??= (async () => {
      this.binary ??= (async () => {
        const response = await fetch(new URL(`${BASIS}basis_transcoder.wasm`, document.baseURI))
        if (!response.ok) throw new Error(`Basis transcoder unavailable (${response.status})`)
        return response.arrayBuffer()
      })().catch((error: unknown) => {
        this.binary = undefined
        throw error
      })
      const binary = await this.binary
      const set = this.failed
      this.workerPool.setWorkerCreator(() => {
        const worker = new Worker(new URL(`${BASIS}basis_worker.js`, document.baseURI))
        worker.addEventListener('error', (event) => {
          const message = (event as ErrorEvent).message || 'not loaded'
          if (set === this.failed)
            this.broken(new Error(`Basis transcoder worker failed: ${message}`))
        })
        const copy = binary.slice(0)
        worker.postMessage({ type: 'init', config: this.workerConfig, transcoderBinary: copy }, [
          copy,
        ])
        return worker
      })
    })().catch((error: unknown) => {
      // The next map tries again rather than failing for the rest of the session.
      this.transcoderPending = null
      throw error
    })
    return this.transcoderPending
  }

  /**
   * A worker failed. Reject every map its set still holds, drop the set, and let the next map
   * start fresh workers, so one bad start does not fail the rest of the session.
   */
  private broken(error: Error) {
    const set = this.failed
    this.failed = failure()
    this.workerPool.dispose()
    this.transcoderPending = null
    set.reject(error)
  }
}

/** The texture decoder, ready to attach to a GLTF loader. */
export function textureLoader(renderer: WebGLRenderer) {
  return new SiteKTX2Loader().setWorkerLimit(WORKERS).detectSupport(renderer)
}
