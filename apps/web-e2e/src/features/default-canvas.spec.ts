import { test, expect } from '@playwright/test';

// A first-time visitor has no saved canvas preference.
test.use({ storageState: { cookies: [], origins: [] } });

for (const width of [390, 768, 769, 900, 1024, 1025, 1440]) {
  test(`OpenFox opens the default canvas directly at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const toolbar = page.getByTestId('workbench-topbar');
    const currentCanvas = toolbar.getByRole('button', { name: '无限画布', exact: true });
    await expect(currentCanvas).toHaveAttribute('aria-pressed', 'true', { timeout: 30000 });
    await expect(currentCanvas).toBeVisible();
    await expect(page).toHaveURL(/\/workflow\/canvas\/[^/?#]+/);

    await page.reload();
    await expect(currentCanvas).toBeVisible({ timeout: 30000 });
  });
}
