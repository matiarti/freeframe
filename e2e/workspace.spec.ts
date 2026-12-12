import { test, expect } from '@playwright/test'
import { signInWithMock } from './helpers'

test.describe('workspace', () => {
  test.beforeEach(async ({ page }) => {
    await signInWithMock(page, 'alice')
  })

  test('bootstraps a project and shows save status', async ({ page }) => {
    await expect(page.getByTestId('save-status')).toBeVisible({ timeout: 60_000 })
  })

  test('projects flyout lists the active project', async ({ page }) => {
    await page.getByTestId('projects-flyout-trigger').click()
    await expect(page.getByTestId('project-tab-active')).toBeVisible()
  })
})