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

export default defineConfig(() => {
  const info = readBuildInfo()
  return {
    base: './',
    define: { __TRESTLE_BUILD__: JSON.stringify(info) },
    plugins: [stamp(info)],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 800,
      // A change to the controls need not invalidate the renderer on a return visit.
      rolldownOptions: {
        output: {
          codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] },
        },
      },
    },
    server: { host: '127.0.0.1' },
  }
})
