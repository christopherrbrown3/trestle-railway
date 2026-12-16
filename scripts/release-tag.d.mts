export function compareTags(a: string, b: string): number
export function decide(state: { version: string; revision: string; tagged: string | null }): {
  tag: string
  action: 'create' | 'exists'
}
export function previousTag(names: string[], tag: string): string
