import { type Group, SCENERY } from '../editor/scenery.ts'
import { offered } from '../preview.ts'
import { BRIDGE_STYLES, type BridgeStyle } from '../rail/types.ts'
import { type Kind, LANDS, type Landscape, objects, type Theme } from '../world/types.ts'

/** A theme the scenery tray can show. Shared kinds belong to every one of them. */
export type TrayTheme = Exclude<Theme, 'shared'>
/** Tray themes and their labels, in the order the theme control lists them. */
export const THEMES: Readonly<Record<TrayTheme, string>> = {
  alpine: 'Alpine',
  appalachian: 'Appalachian',
  oldwest: 'Old West',
  city: 'City',
}
/** The shelf's groups, in order. */
export const GROUPS: readonly Group[] = ['trees', 'buildings', 'details']

/** The themes with at least one kind of their own in the palette. Shared kinds alone make no theme. */
export function trayThemes(palette: readonly Kind[]): TrayTheme[] {
  return (Object.keys(THEMES) as TrayTheme[]).filter((theme) =>
    palette.some((kind) => SCENERY[kind].theme === theme),
  )
}

/** One group of a theme's shelf: the theme's own kinds, then the shared ones, each in registry order. */
export function themeKinds(palette: readonly Kind[], theme: TrayTheme, group: Group): Kind[] {
  const of = (t: Theme) => palette.filter((k) => SCENERY[k].group === group && SCENERY[k].theme === t)
  return [...of(theme), ...of('shared')]
}

/** The theme the tray opens on for a land: the land's own, or the first one offered. */
export function landTheme(land: Landscape, themes: readonly TrayTheme[]): TrayTheme {
  const own = LANDS[land].theme
  return themes.find((t) => t === own) ?? themes[0] ?? 'alpine'
}

/** How many 4 : 3 plates a loaded strip of this size holds. */
export function plateCount(width: number, height: number): number {
  return height > 0 ? Math.floor((width * 3) / (height * 4) + 1e-6) : 0
}

/** Whether a kind has a plate in a strip of `count` plates. Plates follow `objects` order. */
export function plated(kind: Kind, count: number): boolean {
  return objects.indexOf(kind) < count
}

/** The bridge styles this build offers. The picker appears only when there is more than one. */
export function bridgeStyles(all?: boolean): BridgeStyle[] {
  return offered(Object.keys(BRIDGE_STYLES) as BridgeStyle[], (s) => BRIDGE_STYLES[s].ready, all)
}
