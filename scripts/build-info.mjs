// Reads the identity a build stamps into the app, version.json and the trestle-version meta tag.
// Plain JavaScript so vite.config.ts, the tests and the release workflow can all load it.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')

function git(cwd, ...args) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null
  }
}

/**
 * The build's identity. Only the Publish Trestle workflow sets TRESTLE_RELEASE, so every other
 * build, including a local production build, carries -dev after its version. `modified` is true
 * when tracked files differ from the commit, or when git status cannot be read in a checkout.
 *
 * @param {{ cwd?: string, env?: Record<string, string | undefined>, now?: Date }} [options]
 * @returns {{ version: string, commit: string, builtAt: string, modified: boolean }}
 */
export function readBuildInfo({ cwd = repo, env = process.env, now = new Date() } = {}) {
  const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'))
  const commit = git(cwd, 'rev-parse', 'HEAD')
  const status = commit ? git(cwd, 'status', '--porcelain', '--untracked-files=no') : ''
  const release = env.TRESTLE_RELEASE === 'true'
  const epoch = Number(env.SOURCE_DATE_EPOCH)
  return {
    version: release ? pkg.version : `${pkg.version}-dev`,
    commit: commit && /^[0-9a-f]{40}$/.test(commit) ? commit : 'unknown',
    builtAt: (epoch > 0 ? new Date(epoch * 1000) : now).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    modified: status === null || status !== '',
  }
}

/** The machine-readable file at the site root. */
export function versionFile(info) {
  return `${JSON.stringify(info, null, 2)}\n`
}
