import { test, expect } from '@playwright/test'
import { signInWithMock } from './helpers'

test.describe('sign-in', () => {
  test('shows mock provider when logged out', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: /Mock IdP/i })).toBeVisible()
  })

  test('mock OAuth completes and opens the workspace chrome', async ({ page }) => {
    await signInWithMock(page, 'alice')
    await expect(page.getByTestId('design-sidebar')).toBeVisible()
    await expect(page.getByTestId('chat-panel')).toBeVisible()
    await expect(page.getByTestId('shell-top-rail')).toBeVisible()
  })
})