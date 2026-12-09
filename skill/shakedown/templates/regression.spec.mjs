import { test, expect } from '@playwright/test';

// Example requirement: the account page must expose its heading.
test('account page has its required heading', async ({ page }) => {
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible();
});
