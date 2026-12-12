import { expect, type Page } from '@playwright/test'

export async function signInWithMock(page: Page, who: 'alice' | 'bob' = 'alice') {
  await page.goto('/')
  await page.getByRole('button', { name: /Mock IdP/i }).click()
  await page.getByRole('link', { name: new RegExp(`Sign in as ${who}`, 'i') }).click()
  await page.waitForURL('/')
  await expect(page.getByTestId('project-bar')).toBeVisible({ timeout: 60_000 })
}