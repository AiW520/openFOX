import { test, expect, type Page } from '@playwright/test';

async function insertAndSelectImage(page: Page) {
  await page.waitForFunction(() => Boolean((window as any).__drawnixBoard));
  await page.evaluate(() => {
    const board = (window as any).__drawnixBoard;
    board.apply({
      type: 'insert_node',
      path: [board.children.length],
      node: {
        id: 'viewport-image',
        type: 'image',
        url: '/logo-tuzi.png',
        angle: 0,
        points: [[0, 0], [160, 160]],
        generationPrompt: 'Landscape reference',
      },
    });
    board.onChange();
  });
  const image = page.locator('.foreign-object-image').last();
  await expect(image).toBeVisible();
  await image.click();
}

async function expectComposerWithinViewport(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const shell = document.querySelector(
          '[data-testid="ai-input-composer-shell-canvas"]'
        );
        const send = document.querySelector('[data-testid="ai-send-btn"]');
        const textarea = document.querySelector(
          '[data-testid="ai-input-textarea"]'
        );
        if (!shell || !send || !textarea) return false;
        const viewport = window.visualViewport;
        const top = viewport?.offsetTop ?? 0;
        const left = viewport?.offsetLeft ?? 0;
        const bottom = top + (viewport?.height ?? window.innerHeight);
        const right = left + (viewport?.width ?? window.innerWidth);
        return [shell, send, textarea].every((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.top >= top - 1 &&
            rect.bottom <= bottom + 1 &&
            rect.left >= left - 1 &&
            rect.right <= right + 1
          );
        });
      })
    )
    .toBe(true);
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1194, height: 834 },
  { width: 834, height: 1194 },
  { width: 390, height: 844 },
  { width: 740, height: 360 },
]) {
  test(`AI composer remains visible at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.locator('.board-host-svg')).toBeVisible({ timeout: 60000 });
    await insertAndSelectImage(page);

    const composer = page.getByTestId('ai-input-textarea');
    await expect(composer).toBeVisible();
    await expect(page.getByTestId('ai-input-bar')).toHaveClass(/bound-image/);
    await expectComposerWithinViewport(page);

    await composer.fill('Long prompt\n'.repeat(120));
    await expect(composer).toHaveValue('Long prompt\n'.repeat(120));
    await expectComposerWithinViewport(page);
    await page.getByRole('button', { name: '展开提示词输入框', exact: true }).click();
    await expectComposerWithinViewport(page);
    await page.screenshot({ path: testInfo.outputPath('long-content.png') });
  });
}
