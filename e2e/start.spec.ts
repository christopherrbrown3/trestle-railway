import { expect, test } from '@playwright/test'

test('the production build creates a WebGL 2 surface', { tag: '@smoke' }, async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByLabel('Model railway')).toHaveAttribute('data-renderer', 'webgl2')
  expect(errors).toEqual([])
})
