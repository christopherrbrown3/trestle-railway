import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
const workbench = readFileSync(new URL('../src/ui/workbench.ts', import.meta.url), 'utf8')
const desk = readFileSync(new URL('../src/ui/desk.ts', import.meta.url), 'utf8')

/** The declarations of the first top-level rule with exactly this selector. */
function rule(selector: string) {
  const at = css.indexOf(`\n${selector} {`)
  assert.ok(at >= 0, `style.css has no rule for ${selector}`)
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('\n}', at))
}

test('the nearly opaque casings draw without a backdrop blur', () => {
  assert.doesNotMatch(rule('.casing'), /backdrop-filter/)
  assert.doesNotMatch(css, /blur\(17px\)/)
})

test('the throttle handle is a plain vermilion block with one soft shadow', () => {
  const power = rule('#power')
  const grip = power.match(/--grip:\s*([^;]+);/)?.[1].trim()
  const lift = power.match(/--lift:\s*([^;]+);/)?.[1].trim()
  assert.match(grip ?? '', /^#[0-9a-f]{6}$/i, 'the handle is one solid colour')
  assert.ok(lift && !lift.replace(/\([^)]*\)/g, '').includes(','), 'the handle casts one shadow')
  assert.doesNotMatch(lift, /inset/)
  for (const thumb of ['#power::-webkit-slider-thumb', '#power::-moz-range-thumb']) {
    assert.match(rule(thumb), /background: var\(--grip\);/)
    assert.match(rule(thumb), /box-shadow: var\(--lift\);/)
  }
})

test('Picture settings leaves the picture clear while other dialogs keep their veil', () => {
  assert.match(rule('#modal::backdrop'), /backdrop-filter: blur/)
  const live = rule('#modal.live::backdrop')
  assert.match(live, /background: none;/)
  assert.match(live, /backdrop-filter: none;/)
  const settings = workbench.slice(workbench.indexOf('private settings()'))
  assert.match(settings.slice(0, settings.indexOf('const blur')), /false,\s*true,\s*\)/)
})

test('Hide controls stays on the desktop strip and in the menu a phone can reach', () => {
  assert.match(desk, /control\('hide', 'Hide controls'/)
  const menu = workbench.slice(
    workbench.indexOf("case 'menu':"),
    workbench.indexOf("case 'settings':"),
  )
  assert.match(menu, /control\('hide', 'Hide controls'/)
})
