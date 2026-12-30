import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Page, test as plain } from '@playwright/test'
import { expect, test } from './fixture.ts'

// Software graphics can need minutes of wall clock; the fixture's load counts against this.
test.setTimeout(180_000)

const repo = join(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')) as { version: string }

type Stamp = { version: string; commit: string; builtAt: string; modified: boolean }

/** The build's own record of itself and the line its meta tag gives. */
async function stamp(page: Page, origin: string) {
  const response = await page.request.get(`${origin}/version.json`)
  expect(response.ok()).toBe(true)
  const json = (await response.json()) as Stamp
  await page.goto(origin)
  const line = await page.locator('meta[name=trestle-version]').getAttribute('content')
  const commit = await page.locator('meta[name=trestle-commit]').getAttribute('content')
  return { json, line, commit }
}

plain(
  'the production build publishes version.json that matches its meta tags and commit',
  { tag: '@smoke' },
  async ({ page }) => {
    const { json, line, commit } = await stamp(page, '')
    expect(Object.keys(json)).toEqual(['version', 'commit', 'builtAt', 'modified'])
    // Only Publish Trestle drops -dev, so a test build always carries it.
    expect(json.version).toBe(`${pkg.version}-dev`)
    expect(json.commit).toMatch(/^[0-9a-f]{40}$/)
    expect(Number.isNaN(Date.parse(json.builtAt))).toBe(false)
    expect(commit).toBe(json.commit)
    expect(line).toBe(
      `${json.version} (${json.commit.slice(0, 7)}${json.modified ? ', modified' : ''})`,
    )
    // npm run verify builds dist from this checkout before the browser tests.
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
    expect(json.commit, 'rebuild dist with npm run verify before npm run e2e').toBe(head)
  },
)

test.describe('on a phone held upright', () => {
  // A zone away from UTC, so a time shown in the device's own zone would fail here, and a locale
  // that counts in the Buddhist calendar, so a date formatted for the device would too.
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    timezoneId: 'America/New_York',
    locale: 'th-TH',
  })

  test('the menu names the build and the About dialog copies the bug report details', {
    tag: '@smoke',
  }, async ({ page, probe, errors, browserName }) => {
    const { line, json } = await stamp(page, probe)
    await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90000 })
    await expect(page.locator('#loading')).toBeHidden()
    if (browserName === 'chromium')
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: probe })

    await page.getByRole('button', { name: 'Menu' }).tap()
    await expect(page.locator('#popover [data-version]')).toHaveText(`Trestle ${line}`)
    await page.locator('#popover').getByRole('button', { name: 'About and bug report' }).tap()
    const dialog = page.locator('#modal')
    await expect(dialog.locator('h2')).toHaveText('About Trestle')
    await expect(dialog.locator('[data-version]')).toHaveText(`Trestle ${line}`)
    // The same instant as version.json, to the minute, in UTC, whatever zone the device is in.
    await expect(dialog.locator('dt:text-is("Built") + dd')).toHaveText(
      `${json.builtAt.slice(0, 10)} ${json.builtAt.slice(11, 16)} UTC`,
    )

    const details = dialog.getByRole('textbox', { name: 'Bug report details' })
    const text = await details.inputValue()
    const lines = text.split('\n')
    expect(lines[0]).toBe(`Trestle ${line}`)
    expect(lines[1]).toBe(`Commit: ${json.commit}`)
    expect(lines[2]).toBe(`Built: ${json.builtAt}`)
    expect(lines.map((l) => l.split(':')[0])).toEqual([
      `Trestle ${line}`.split(':')[0],
      'Commit',
      'Built',
      'Page',
      'Browser',
      'System',
      'Screen',
      'Touch',
      'Quality',
      'WebGL',
      'Layout',
      'User agent',
    ])
    expect(text).toContain('window 390 × 844 portrait')
    // The report states what the browser reports. Playwright's WebKit emulates touch without
    // setting maxTouchPoints, which real Safari on an iPhone or iPad does (5 points).
    const points = await page.evaluate(() => navigator.maxTouchPoints)
    if (browserName !== 'webkit') expect(points).toBeGreaterThan(0)
    expect(text).toContain(points > 0 ? `Touch: yes, ${points} point` : 'Touch: no')
    // The browser-test build draws on economy.
    expect(text).toContain('Quality: Economy')
    expect(text).toMatch(/WebGL: (?!unknown).+/)
    expect(text).toContain('Layout: Lichtensee, Operate,')

    const copy = dialog.getByRole('button', { name: 'Copy details for a bug report' })
    await copy.tap()
    await expect(dialog.getByRole('status')).toHaveText(
      /^(Copied\. Paste the details into your report\.|Copying was refused\. Select the details above and copy them\.)$/,
    )
    if (browserName === 'chromium') {
      await expect(dialog.getByRole('status')).toHaveText(/^Copied/)
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text)
    }
    // Everything fits the narrow screen: no sideways scroll, and the button is fully on screen.
    const fit = await dialog.evaluate((d) => ({
      clipped: d.scrollWidth > d.clientWidth + 1,
      right: d.getBoundingClientRect().right,
    }))
    expect(fit.clipped).toBe(false)
    expect(fit.right).toBeLessThanOrEqual(390)
    await expect(copy).toBeInViewport()
    const box = await copy.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(41)
    expect(errors).toEqual([])
  })
})

test('the Controls guide ends with the build line and reaches the bug report by keyboard', {
  tag: '@smoke',
}, async ({ page, errors }) => {
  await expect(page.locator('#loading')).toBeHidden()
  const line = await page.locator('meta[name=trestle-version]').getAttribute('content')
  await page.keyboard.press('?')
  const dialog = page.locator('#modal')
  await expect(dialog.locator('h2')).toHaveText('Controls')
  await expect(dialog.locator('footer [data-version]')).toHaveText(`Trestle ${line}`)
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-action'))
  for (let i = 0; i < 6 && (await focused()) !== 'about'; i++) await page.keyboard.press('Tab')
  expect(await focused()).toBe('about')
  await page.keyboard.press('Enter')
  await expect(dialog.locator('h2')).toHaveText('About Trestle')
  for (let i = 0; i < 6 && (await focused()) !== 'copy-report'; i++) await page.keyboard.press('Tab')
  expect(await focused()).toBe('copy-report')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('status')).not.toBeEmpty()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  expect(errors).toEqual([])
})
