import type { BuildInfo } from '../src/version.ts'
export function readBuildInfo(options?: {
  cwd?: string
  env?: Record<string, string | undefined>
  now?: Date
}): BuildInfo
export function versionFile(info: BuildInfo): string
