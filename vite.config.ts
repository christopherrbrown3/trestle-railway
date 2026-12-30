import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { readBuildInfo, versionFile } from './scripts/build-info.mjs'
import { type BuildInfo, versionLabel } from './src/version.ts'

/**
 * Stamps the build's version, commit and time into the app, a trestle-version meta tag and
 * version.json at the site root, so a player or an automated playtester can name the build
 * without the network or the interface.
 */
function stamp(info: BuildInfo): Plugin {
  return {
    name: 'trestle-version',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { name: 'trestle-version', content: versionLabel(info) },
        injectTo: 'head',
      },
      { tag: 'meta', attrs: { name: 'trestle-commit', content: info.commit }, injectTo: 'head' },
    ],
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(versionFile(info))
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: versionFile(info) })
    },
  }
}

/**
 * KTX2Loader names three's own copy of the BasisU transcoder with `new URL(…, import.meta.url)`,
 * which the build would bundle a second time. The app runs the copy in public/basis/ instead
 * (src/stock/decoders.ts), so point those two constants there.
 */
function sameOriginBasis(): Plugin {
  const loader = /three[\\/]examples[\\/]jsm[\\/]loaders[\\/]KTX2Loader\.js$/
  const own = /new URL\( '\.\.\/libs\/basis\/(basis_transcoder\.(?:js|wasm))', import\.meta\.url \)/g
  return {
    name: 'trestle-basis',
    enforce: 'pre',
    transform(code, id) {
      if (!loader.test(id)) return
      let found = 0
      const next = code.replace(own, (_, file) => {
        found++
        return `new URL( './basis/${file}', document.baseURI )`
      })
      if (found !== 2) throw new Error('KTX2Loader no longer names its transcoder as expected')
      return next
    },
  }
}

/**
 * KTX2Loader imports a Zstandard decoder, 17 KiB of gzipped script, for raw textures that the
 * app never ships (src/stock/no-zstd.ts). The build gives it a stand-in.
 */
function withoutZstd(): Plugin {
  const loader = /three[\\/]examples[\\/]jsm[\\/]loaders[\\/]KTX2Loader\.js$/
  const own = "'../libs/zstddec.module.js'"
  const stand = fileURLToPath(new URL('./src/stock/no-zstd.ts', import.meta.url))
  return {
    name: 'trestle-zstd',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!loader.test(id)) return
      if (!code.includes(own)) throw new Error('KTX2Loader no longer imports zstddec as expected')
      return code.replace(own, JSON.stringify(stand))
    },
  }
}

/**
 * A shader is a string, so the minifier leaves the notes and the indentation inside it in the
 * download: about 6 KiB of gzipped script, and another in three's own shaders. They go before
 * the build sees them.
 */
function withoutNotes(): Plugin {
  return {
    name: 'trestle-notes',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      const tidy = code.replace(/^[ \t]*(\/\/.*$)?/gm, '')
      // The renderer's own shaders are strings on one line, with their breaks and tabs escaped.
      if (/three[\\/]build[\\/]three\.module\.js$/.test(id))
        return tidy.replace(/\\n(?:\\[nt])+/g, '\\n')
      if (/[\\/]src[\\/][^?]*\.ts$|node_modules[\\/]three[\\/][^?]*\.js$/.test(id)) return tidy
    },
  }
}

/**
 * GLTFLoader registers every optional material and light extension and retains the
 * animation player through its parser. We only open our own static models. Let the
 * bundler drop the unused implementations. test/assets.test.ts checks every GLB.
 */
function staticModels(): Plugin {
  const loader = /three[\\/]examples[\\/]jsm[\\/]loaders[\\/]GLTFLoader\.js$/
  const unused =
    /this\.register\(\s*function \( parser \) \{\s*return new GLTF(?:Materials\w+Extension|LightsExtension|TextureAVIFExtension|MeshGpuInstancing)\( parser \);\s*\} \);/g
  return {
    name: 'trestle-static-models',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!loader.test(id)) return
      const methods = new Set([
        'loadAnimation',
        '_createAnimationTracks',
        '_getArrayFromAccessor',
        '_createCubicSplineTrackInterpolant',
      ])
      const parser = this.parse(code).body.find(
        (node) => node.type === 'ClassDeclaration' && node.id?.name === 'GLTFParser',
      )
      if (parser?.type !== 'ClassDeclaration') throw new Error('Missing GLTFParser')
      for (const member of parser.body.body.slice().reverse()) {
        if (
          member.type === 'MethodDefinition' &&
          member.key.type === 'Identifier' &&
          methods.delete(member.key.name)
        )
          code = code.slice(0, member.start) + code.slice(member.end)
      }
      if (methods.size || code.match(unused)?.length !== 15)
        throw new Error('Check the static model build against this version of GLTFLoader')
      return code.replace(unused, '')
    },
  }
}

/** Only the texture decoder loads on demand. Meshopt rides with the renderer. */
const decoders =
  /three[\\/]examples[\\/]jsm[\\/](?:libs[\\/](?!meshopt)|math|utils[\\/]WorkerPool|loaders[\\/]KTX2Loader)/

export default defineConfig(() => {
  const info = readBuildInfo()
  return {
    base: './',
    define: { __TRESTLE_BUILD__: JSON.stringify(info) },
    plugins: [stamp(info), sameOriginBasis(), withoutZstd(), withoutNotes(), staticModels()],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 800,
      // A change to the controls need not invalidate the renderer on a return visit.
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'three',
                test: (id: string) => /node_modules[\\/]three[\\/]/.test(id) && !decoders.test(id),
              },
            ],
          },
        },
      },
    },
    server: { host: '127.0.0.1' },
  }
})
