import assert from 'node:assert/strict'
import test from 'node:test'
import { SCENERY } from '../src/editor/scenery.ts'
import { FORMAT_1 } from '../src/library/layout.ts'
import { offered } from '../src/preview.ts'
import { BRIDGE_STYLES } from '../src/rail/types.ts'
import {
  bridgeStyles,
  GROUPS,
  groupAt,
  landTheme,
  plateCount,
  plated,
  SUMMER,
  summerPlate,
  THEMES,
  type TrayTheme,
  themeKinds,
  trayThemes,
} from '../src/ui/tray-model.ts'
import { type Kind, LANDS, type Landscape, objects } from '../src/world/types.ts'

// The scenery tray groups kinds by theme. `everything` is what dev builds, e2e builds and these
// tests offer, and `production` what a player gets. `swiss` stands in for a palette of one theme.

const everything: Kind[] = offered([...objects], (k) => SCENERY[k].ready, true)
const production: Kind[] = offered([...objects], (k) => SCENERY[k].ready, false)
const swiss: Kind[] = [...FORMAT_1.kinds]
const shelf = (palette: readonly Kind[], theme: TrayTheme) =>
  GROUPS.flatMap((group) => themeKinds(palette, theme, group))

test('the tray lists only the themes that have kinds of their own', () => {
  assert.deepEqual(trayThemes(everything), ['alpine', 'appalachian'])
  assert.deepEqual(trayThemes(production), ['alpine', 'appalachian'])
  assert.deepEqual(trayThemes(swiss), ['alpine'])
  // Shared kinds alone make no theme.
  assert.deepEqual(trayThemes(everything.filter((k) => SCENERY[k].theme === 'shared')), [])
  // Old West and City have no kinds yet.
  for (const theme of ['oldwest', 'city'] as const)
    assert.deepEqual(
      shelf(everything, theme).filter((k) => SCENERY[k].theme !== 'shared'),
      [],
    )
  assert.deepEqual(Object.keys(THEMES), ['alpine', 'appalachian', 'oldwest', 'city'])
})

test('each theme shows its own kinds and the shared ones, never another theme’s', () => {
  for (const theme of trayThemes(everything)) {
    const kinds = shelf(everything, theme)
    for (const k of kinds) assert.ok([theme, 'shared'].includes(SCENERY[k].theme), `${theme}: ${k}`)
    const expected = everything.filter((k) => [theme, 'shared'].includes(SCENERY[k].theme))
    assert.deepEqual(new Set(kinds), new Set(expected), theme)
    assert.equal(kinds.length, expected.length, `${theme} lists each kind once`)
  }
  assert.ok(shelf(everything, 'appalachian').includes('oak'))
  assert.ok(!shelf(everything, 'appalachian').includes('pine'))
  assert.ok(!shelf(everything, 'alpine').includes('oak'))
  assert.ok(shelf(production, 'appalachian').includes('oak'))
})

test('shared kinds come at the end of their group in every theme', () => {
  for (const theme of trayThemes(everything)) {
    for (const group of GROUPS) {
      const kinds = themeKinds(everything, theme, group)
      for (const k of kinds) assert.equal(SCENERY[k].group, group)
      const first = kinds.findIndex((k) => SCENERY[k].theme === 'shared')
      if (first < 0) continue
      assert.ok(
        kinds.slice(first).every((k) => SCENERY[k].theme === 'shared'),
        `${theme} ${group}: ${kinds.join(', ')}`,
      )
      // Within each part the registry order stands.
      const order = (list: Kind[]) => list.map((k) => objects.indexOf(k))
      const sorted = (list: number[]) => [...list].sort((a, b) => a - b)
      assert.deepEqual(order(kinds.slice(0, first)), sorted(order(kinds.slice(0, first))))
      assert.deepEqual(order(kinds.slice(first)), sorted(order(kinds.slice(first))))
    }
  }
  assert.deepEqual(themeKinds(everything, 'alpine', 'trees'), [
    'pine',
    'larch',
    'birch',
    'boulder',
    'shrub',
  ])
  assert.deepEqual(themeKinds(everything, 'appalachian', 'details').slice(-4), [
    'bench',
    'traveler',
    'luggage',
    'fence',
  ])
})

test('the tray opens on the layout’s own theme', () => {
  const opens = (land: Landscape, themes: TrayTheme[]) => landTheme(land, themes)
  const both = trayThemes(everything)
  assert.equal(opens('alpine', both), 'alpine')
  assert.equal(opens('plain', both), 'alpine')
  assert.equal(opens('winter', both), 'alpine')
  assert.equal(opens('appalachian', both), 'appalachian')
  // A build that does not offer the land's theme opens on the first one it does offer.
  assert.equal(opens('appalachian', trayThemes(swiss)), 'alpine')
  for (const land of Object.keys(LANDS) as Landscape[])
    assert.ok(both.includes(opens(land, both)), land)
})

test('a plate beyond the loaded strip falls back to its drawn mark', () => {
  // A cached 1.1.2 strip must still line up with the first seventeen registry entries.
  const cached = plateCount(2720, 120)
  assert.equal(cached, FORMAT_1.kinds.length)
  assert.deepEqual(objects.slice(0, cached), FORMAT_1.kinds)
  assert.equal(plateCount(160, 120), 1)
  assert.equal(plateCount(159, 120), 0)
  assert.equal(plateCount(0, 0), 0)
  // The complete strip covers every kind.
  assert.equal(plateCount(160 * objects.length, 120), objects.length)
  for (const kind of objects) {
    assert.equal(plated(kind, cached), FORMAT_1.kinds.includes(kind), kind)
    assert.equal(plated(kind, 0), false, kind)
    assert.equal(plated(kind, objects.length), true, kind)
  }
})

test('the trees that turn show green plates off Appalachian land', () => {
  assert.deepEqual(SUMMER, ['oak', 'maple', 'poplar'])
  for (const land of Object.keys(LANDS) as Landscape[])
    for (const kind of objects)
      assert.equal(
        summerPlate(kind, land),
        land === 'appalachian' || !SUMMER.includes(kind) ? undefined : SUMMER.indexOf(kind),
        `${kind} on ${land}`,
      )
})

test('the bridge style picker offers only ready styles', () => {
  assert.deepEqual(bridgeStyles(true), ['arch', 'steel', 'timber'])
  assert.deepEqual(
    bridgeStyles(false),
    (Object.keys(BRIDGE_STYLES) as (keyof typeof BRIDGE_STYLES)[]).filter(
      (s) => BRIDGE_STYLES[s].ready,
    ),
  )
  assert.ok(bridgeStyles(false).includes('arch'))
  // Node tests see everything, as dev builds do.
  assert.deepEqual(bridgeStyles(), bridgeStyles(true))
})

test('the lit group follows the shelf from its first group to its last', () => {
  const spans = [
    { group: 'trees', start: 0, end: 400 },
    { group: 'buildings', start: 420, end: 900 },
    { group: 'details', start: 920, end: 1000 },
  ] as const
  const at = (offset: number) => groupAt(spans, offset, 300, 700)
  assert.equal(at(0), 'trees')
  assert.equal(at(400), 'buildings')
  // Details is too short to reach the left edge, yet the end of the shelf shows it.
  assert.equal(at(700), 'details')
  assert.equal(at(-30), 'trees', 'a rubber-banded start stays on the first group')
  assert.equal(at(760), 'details', 'and a rubber-banded end on the last')
  assert.equal(groupAt(spans, 0, 1000, 0), 'trees', 'a shelf that fits starts at its start')
  assert.equal(groupAt([], 0, 300, 0), undefined)
})
