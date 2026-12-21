import type { WebGLRenderer } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'

// The decoders for packed stock and scenery (plan 2.7.5, D9), loaded only when a layout first
// shows a packed file. Everything comes from the site's own origin:
//
// - The meshopt decoder carries its WebAssembly inside this script and decodes on the main
//   thread, with no worker.
// - The BasisU transcoder is copied from three into public/basis/ by scripts/basis.mjs and runs
//   in public/basis/basis_worker.js, a same-origin worker file. Three's own KTX2Loader would
//   build its worker from a blob: URL, which the Content-Security-Policy does not allow.

const BASIS = `${import.meta.env.BASE_URL}basis/`

/** Transcoding a map takes tens of milliseconds; two workers keep a base file's maps moving. */
const WORKERS = 2

class SiteKTX2Loader extends KTX2Loader {
  override init() {
    this.transcoderPending ??= (async () => {
      const response = await fetch(new URL(`${BASIS}basis_transcoder.wasm`, document.baseURI))
      if (!response.ok) throw new Error(`Basis transcoder unavailable (${response.status})`)
      const binary = await response.arrayBuffer()
      // The pool waits for an answer that a worker which failed to load never sends, so a
      // worker error rejects every transcode still pending instead.
      let fail: (error: Error) => void = () => {}
      const failed = new Promise<never>((_, reject) => {
        fail = reject
      })
      failed.catch(() => {})
      const pool = this.workerPool
      const post = pool.postMessage.bind(pool)
      pool.postMessage = (message, transfer) => Promise.race([post(message, transfer), failed])
      pool.setWorkerCreator(() => {
        const worker = new Worker(new URL(`${BASIS}basis_worker.js`, document.baseURI))
        worker.addEventListener('error', (event) => {
          fail(new Error(`Basis transcoder worker failed: ${event.message ?? 'not loaded'}`))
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
}

/** The decoders, ready to attach to a GLTF loader. */
export async function decoders(renderer: WebGLRenderer) {
  await MeshoptDecoder.ready
  const ktx2 = new SiteKTX2Loader().setWorkerLimit(WORKERS).detectSupport(renderer)
  return { meshopt: MeshoptDecoder, ktx2 }
}
