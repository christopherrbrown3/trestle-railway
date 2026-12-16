// Decides the release tag for a Publish Trestle run before anything is built or deployed.
// Usage: node release-tag.mjs <full sha>   (in a clone with every tag fetched)
// Prints tag, action and previous as key=value lines, and appends them to $GITHUB_OUTPUT.
// Exits 1 when v<version> already names a different commit, so one version is one commit.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

/** Compare two vX.Y.Z tag names numerically. */
export function compareTags(a, b) {
  const pa = a.slice(1).split('.').map(Number)
  const pb = b.slice(1).split('.').map(Number)
  return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2]
}

/**
 * create: the tag is new and the release job makes it on the revision.
 * exists: the tag already names this revision, so a republish keeps it.
 * Throws when the version is not plain SemVer or the tag names another commit.
 *
 * @param {{ version: string, revision: string, tagged: string | null }} state
 */
export function decide({ version, revision, tagged }) {
  if (!SEMVER.test(version))
    throw new Error(`package.json version ${version} is not plain MAJOR.MINOR.PATCH`)
  const tag = `v${version}`
  if (tagged === null) return { tag, action: 'create' }
  if (tagged === revision) return { tag, action: 'exists' }
  throw new Error(
    `${tag} already names ${tagged}, not ${revision}. Bump the version in package.json in a pull request, merge it and publish that commit.`,
  )
}

/** The newest release tag reachable from the revision, other than its own. */
export function previousTag(names, tag) {
  return (
    names
      .filter((name) => name !== tag && SEMVER.test(name.slice(1)) && name.startsWith('v'))
      .sort(compareTags)
      .at(-1) ?? ''
  )
}

function main(revision) {
  if (!/^[0-9a-f]{40}$/.test(revision ?? '')) throw new Error('Give one full lowercase commit SHA')
  const { version } = JSON.parse(git('show', `${revision}:package.json`))
  const tag = `v${version}`
  let tagged = null
  try {
    tagged = git('rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`)
  } catch {
    tagged = null
  }
  const decision = decide({ version, revision, tagged })
  const previous = previousTag(git('tag', '--merged', revision, '--list', 'v*').split('\n'), tag)
  const lines = [`tag=${decision.tag}`, `action=${decision.action}`, `previous=${previous}`]
  console.log(lines.join('\n'))
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`)
}

if (import.meta.main) {
  try {
    main(process.argv[2])
  } catch (error) {
    console.error(`::error::${error.message}`)
    process.exitCode = 1
  }
}
