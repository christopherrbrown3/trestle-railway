/** What a build knows about itself, stamped by vite.config.ts from package.json and git. */
export type BuildInfo = {
  /** SemVer from package.json, with -dev on every build except Publish Trestle's. */
  version: string
  /** Full 40-character commit SHA, or unknown outside a git checkout. */
  commit: string
  /** ISO 8601 time of the build, to the second. */
  builtAt: string
  /** Tracked files differed from the commit when this was built. */
  modified: boolean
}

declare const __TRESTLE_BUILD__: BuildInfo

/** The stamped build, or a plain placeholder where nothing stamped it (Node tests). */
export const build: BuildInfo =
  typeof __TRESTLE_BUILD__ === 'undefined'
    ? { version: '0.0.0-dev', commit: 'unknown', builtAt: '', modified: false }
    : __TRESTLE_BUILD__

export function shortCommit(commit: string) {
  return /^[0-9a-f]{40}$/.test(commit) ? commit.slice(0, 7) : 'unknown'
}

/** `0.4.0 (ff38ab6)`, or `0.4.0-dev (ff38ab6, modified)` for a build from changed files. */
export function versionLabel(info: BuildInfo) {
  return `${info.version} (${shortCommit(info.commit)}${info.modified ? ', modified' : ''})`
}

/** `2026-12-28 16:17 UTC`, the same instant version.json records, to the minute. */
export function builtLabel(builtAt: string) {
  return builtAt ? builtAt.replace('T', ' ').replace(/:\d\dZ$/, ' UTC') : 'Unknown'
}

/** Browser and version from a user agent string, most specific engine first. */
export function browserName(ua: string) {
  const found = (name: string, pattern: RegExp) => {
    const m = ua.match(pattern)
    return m ? `${name} ${m[1]}` : undefined
  }
  return (
    found('Edge', /\bEdg(?:e|A|iOS)?\/([\d.]+)/) ??
    found('Opera', /\bOPR\/([\d.]+)/) ??
    found('Samsung Internet', /\bSamsungBrowser\/([\d.]+)/) ??
    found('Firefox', /\b(?:Firefox|FxiOS)\/([\d.]+)/) ??
    found('Headless Chrome', /\bHeadlessChrome\/([\d.]+)/) ??
    found('Chrome', /\b(?:Chrome|CriOS)\/([\d.]+)/) ??
    found('Safari', /\bVersion\/([\d.]+).*\bSafari\//) ??
    (/AppleWebKit/.test(ua) ? 'WebKit' : 'Unknown browser')
  )
}

/**
 * The operating system from a user agent. iPadOS asks for desktop pages as a Mac, so a Mac
 * with a multi-touch screen is named iPadOS. Browsers freeze the macOS version at 10.15.7,
 * so no macOS version is claimed.
 */
export function systemName(ua: string, touchPoints = 0) {
  const ios = ua.match(/\b(?:iPhone|CPU) OS (\d+)[_.](\d+)/)
  if (ios) return `${/iPad/.test(ua) ? 'iPadOS' : 'iOS'} ${ios[1]}.${ios[2]}`
  if (/Macintosh/.test(ua)) return touchPoints > 1 ? 'iPadOS' : 'macOS'
  const android = ua.match(/\bAndroid ([\d.]+)/)
  if (android) return `Android ${android[1]}`
  // Windows 11 still reports NT 10.0.
  if (/Windows NT 10/.test(ua)) return 'Windows 10 or 11'
  if (/Windows/.test(ua)) return 'Windows'
  if (/CrOS/.test(ua)) return 'ChromeOS'
  if (/Linux/.test(ua)) return 'Linux'
  return 'Unknown system'
}

/** What the page can see about the device and the railway when a report is copied. */
export type Surroundings = {
  url: string
  userAgent: string
  touchPoints: number
  screen: { width: number; height: number }
  viewport: { width: number; height: number }
  pixelRatio: number
  quality: string
  renderer: string
  layout: string
  camera: string
  building: boolean
}

const px = (box: { width: number; height: number }) =>
  `${Math.round(box.width)} × ${Math.round(box.height)}`

/** The plain text a player pastes into a bug report. */
export function reportText(info: BuildInfo, at: Surroundings) {
  const ratio = Math.round(at.pixelRatio * 100) / 100
  const shape = at.viewport.height > at.viewport.width ? 'portrait' : 'landscape'
  return [
    `Trestle ${versionLabel(info)}`,
    `Commit: ${info.commit}`,
    `Built: ${info.builtAt || 'unknown'}`,
    `Page: ${at.url}`,
    `Browser: ${browserName(at.userAgent)}`,
    `System: ${systemName(at.userAgent, at.touchPoints)}`,
    `Screen: ${px(at.screen)}, window ${px(at.viewport)} ${shape}, pixel ratio ${ratio}`,
    `Touch: ${at.touchPoints > 0 ? `yes, ${at.touchPoints} ${at.touchPoints === 1 ? 'point' : 'points'}` : 'no'}`,
    `Quality: ${at.quality}`,
    `WebGL: ${at.renderer || 'unknown'}`,
    `Layout: ${at.layout}, ${at.building ? 'Build' : `Operate, ${at.camera} camera`}`,
    `User agent: ${at.userAgent}`,
  ].join('\n')
}
