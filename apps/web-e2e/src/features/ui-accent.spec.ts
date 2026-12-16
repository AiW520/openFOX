import { test, expect } from '../fixtures/test-base';

test('两种画布共享主题色，亮暗模式独立，支持恢复默认外观', async ({ page }) => {
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  const root = page.locator('html');
  await page.goto('/?experience=legacy');
  await page.locator('[data-track="toolbar_click_menu"]').click();
  await page.getByRole('menuitem', { name: '设置' }).click();
  await button('画布显示').click();
  await page.getByText('海湾蓝', { exact: true }).click();
  await page.keyboard.press('ArrowRight');
  await expect(root).toHaveAttribute('data-openfox-accent', 'jade');
  await page.setViewportSize({ width: 375, height: 667 });
  const palette = page.locator('.fox-palette');
  await expect(palette).toBeVisible();
  expect(await palette.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  );
  await page.reload();
  await expect(root).toHaveAttribute('data-openfox-accent', 'jade');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/?experience=new&view=canvas');
  await button('界面主题色').click();
  await page.getByText('鸢尾紫', { exact: true }).click();
  await expect(root).toHaveAttribute('data-openfox-accent', 'iris');
  await page.setViewportSize({ width: 390, height: 780 });
  await page.locator('.workflow-mobile-dock button').last().click();
  const more = page.locator('.workflow-mobile-more');
  await more.getByText('海湾蓝').click();
  await expect(more.getByRole('button', { name: /海湾蓝/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await more.getByRole('switch').first().click();
  const workflow = page.locator('#opentu-workflow-root');
  await expect(workflow).toHaveClass(/dark/);
  expect(
    await workflow.evaluate((el) =>
      getComputedStyle(el).getPropertyValue('--fox-accent').trim()
    )
  ).toBe('#85B9FF');
  await more.getByText('原有外观').click();
  await expect(root).not.toHaveAttribute('data-openfox-accent', /.+/);
});

test('设置分类固定，图片工具网格和正文适应窄屏', async ({ page }) => {
  await page.goto('/?experience=legacy');
  await page.locator('[data-track="toolbar_click_menu"]').click();
  await page.getByRole('menuitem', { name: '设置' }).click();
  const dialog = page.locator('.openfox-settings-dialog');
  const body = dialog.locator('.fox-settings-body');
  const nav = dialog.locator('nav');
  for (const [width, columns] of [
    [1280, 4],
    [640, 3],
    [480, 2],
    [375, 1],
    [320, 1],
  ]) {
    await page.setViewportSize({ width, height: 667 });
    for (const [label, selector] of [
      ['API 与模型', '.openfox-api-settings'],
      ['语音播放', '.project-drawer-tts'],
      ['画布显示', '.settings-dialog__image-tool-grid'],
    ]) {
      await nav.getByRole('button', { name: label }).click();
      const panel = body.locator(selector);
      await expect(panel).toBeVisible();
      expect(
        await body.evaluate(
          (el) => el.scrollWidth <= el.clientWidth && el.scrollTop === 0
        )
      ).toBe(true);
      const before = await nav.boundingBox();
      await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
      expect(await nav.boundingBox()).toEqual(before);
    }
    const panel = body.locator('.settings-dialog__image-tool-grid');
    await expect(panel).toHaveCSS('display', 'grid');
    expect(
      await panel.evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length
      )
    ).toBe(columns);
    await expect(panel.getByRole('checkbox')).toHaveCount(12);
  }
  const row = body.locator('label').filter({ hasText: '显示参考图连线' });
  const checkbox = row.getByRole('checkbox');
  await expect(checkbox).not.toBeChecked();
  await row.click();
  await expect(checkbox).toBeChecked();
  await row.click();
  await expect(checkbox).not.toBeChecked();
  await dialog.getByRole('button', { name: '关闭设置' }).click();
  await expect(dialog).toBeHidden();
});

test('窄屏抽屉覆盖浮动工具栏，工作流操作提示完整可见', async ({ page }) => {
  await page.goto('/?experience=legacy');
  await page.getByRole('button', { name: '打开工具箱', exact: true }).click();
  const drawer = page.locator('.toolbox-drawer.side-drawer--open');
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 640, height: 720 });
  const toggle = page.getByRole('button', { name: '展开工具栏', exact: true });
  await expect(toggle).toBeVisible();
  await expect
    .poll(async () =>
      toggle.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return !!document
          .elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          ?.closest('.toolbox-drawer');
      })
    )
    .toBe(true);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/?experience=new&view=canvas');
  await page.getByRole('button', { name: '操作提示', exact: true }).click();
  const hint = page.locator('.workflow-mobile-touch-help');
  await expect(hint).toBeVisible();
  expect(await hint.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(
    true
  );
  await page.locator('.workflow-mobile-dock button').last().click();
  await expect(hint).toBeHidden();
  const more = page.locator('.workflow-mobile-more');
  await expect(more).toBeVisible();
  expect(await more.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  );
});

test('批量工作台缩窄后仍保留表格和可见关闭键', async ({ page }) => {
  await page.goto('/?experience=legacy');
  await page.getByTestId('workbench-batch').click();
  const panel = page.locator('.winbox-ai-image-generation');
  const grid = panel.locator('.excel-table-container');
  await expect(grid).toBeVisible();
  await page.setViewportSize({ width: 375, height: 740 });
  await expect(panel).toHaveCSS('width', '375px');
  await expect(grid).toBeVisible();
  await expect(panel.locator('.wb-close')).toBeInViewport({ ratio: 0.95 });
  await expect
    .poll(() =>
      panel
        .locator('.wb-body')
        .evaluate((el) => el.scrollWidth - el.clientWidth)
    )
    .toBeLessThanOrEqual(1);
});

for (const [action, selector] of [
  ['AI 图片生成', '.winbox-ai-image-generation'],
  ['AI 视频生成', '.winbox-ai-video-generation'],
]) {
  test(action + '在手机上能关闭', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.goto('/?experience=legacy');
    await page.getByRole('button', { name: action, exact: true }).click();
    const panel = page.locator(selector);
    await expect(panel).toHaveCSS('width', '375px');
    await expect(panel.locator('.wb-close')).toBeInViewport({ ratio: 0.95 });
    await panel.locator('.wb-close').click();
    await expect(panel).toBeHidden();
  });
}

test('工作流缩放控件、创建工具与图片参数互不遮挡', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?experience=new&view=canvas');
  const dock = page.locator('.workflow-canvas-toolbar');
  const zoom = page.locator('.workflow-canvas-zoom');
  await expect(zoom).toBeVisible();
  await dock.getByRole('button', { name: '图片', exact: true }).click();
  const panel = page.locator('[data-node-panel]').first();
  await expect(panel).toBeVisible();
  for (const width of [1280, 1024, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: width === 1024 ? 600 : 800 });
    await expect
      .poll(async () => {
        const d = await dock.boundingBox(),
          z = await zoom.boundingBox(),
          p = await panel.boundingBox();
        return (
          d &&
          z &&
          p &&
          z.x + z.width <= d.x &&
          p.y + p.height <= d.y &&
          p.x + p.width <= width &&
          p.height >= 150
        );
      })
      .toBe(true);
  }
});

test('工作流设置跟随深浅模式和全部配色', async ({ page }) => {
  await page.goto('/?experience=new&view=canvas');
  for (const mode of ['light', 'dark']) {
    await page.getByTestId('workbench-config').click();
    const dialog = page.locator('.openfox-settings-dialog');
    await dialog.getByRole('button', { name: '画布显示', exact: true }).click();
    await expect(dialog).toHaveCSS(
      'background-color',
      mode === 'dark' ? 'rgb(33, 31, 29)' : 'rgb(255, 255, 255)'
    );
    for (const name of [
      '海湾蓝',
      '松石青',
      '鸢尾紫',
      '玫瑰粉',
      '石墨灰',
      '原有外观',
    ]) {
      const option = dialog
        .locator('.fox-palette label')
        .filter({ hasText: name });
      await option.click();
      await expect(option.locator('input')).toBeChecked();
      await page.screenshot({
        path: test.info().outputPath(mode + '-' + name + '.png'),
      });
    }
    await dialog.getByRole('button', { name: '关闭设置' }).click();
    await page
      .getByRole('button', {
        name: mode === 'light' ? '切换到深色主题' : '切换到浅色主题',
      })
      .click();
  }
});

test('手机横竖屏都能从素材库返回生图窗口', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/?experience=legacy');
  await page.getByRole('button', { name: 'AI 图片生成', exact: true }).click();
  const panel = page.locator('.winbox-ai-image-generation');
  const library = page.locator('.winbox-media-library');
  for (const [width, height] of [
    [375, 740],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await panel.getByRole('button', { name: '素材库', exact: true }).click();
    await expect(library).toBeInViewport({ ratio: 0.99 });
    await library.locator('.wb-close').click();
    await expect(library).toBeHidden();
    await expect(panel).toBeVisible();
  }
});

test('平板深色语音设置的搜索框和刷新键跟随弹窗', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/?experience=new&view=canvas');
  await page.getByRole('button', { name: '切换到深色主题' }).click();
  await page.getByTestId('workbench-config').click();
  const dialog = page.locator('.openfox-settings-dialog');
  await dialog.getByRole('button', { name: '语音播放' }).click();
  const toolbar = dialog.locator('.project-drawer-tts__toolbar');
  for (const control of [
    toolbar.locator('.t-input'),
    toolbar.getByRole('button', { name: '刷新' }),
  ]) {
    await expect(control).toHaveCSS('background-color', 'rgb(33, 31, 29)');
    await expect(control).toHaveCSS('color', 'rgb(245, 245, 244)');
  }
  await page.screenshot({ path: test.info().outputPath('voice-tablet.png') });
});

test('素材库单次上传仅展示一条汇总反馈', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/?experience=legacy');
  await page.getByRole('button', { name: 'AI 图片生成', exact: true }).click();
  await page.getByRole('button', { name: '素材库', exact: true }).click();
  const input = page.locator('.winbox-media-library input[type=file]').first();
  for (const count of [1, 2]) {
    const buffer = await page.screenshot({
      clip: { x: 0, y: 0, width: 96, height: 96 },
    });
    await input.setInputFiles(
      Array.from({ length: count }, (_, i) => ({
        name: 'fixture-' + count + '-' + i + '.png',
        mimeType: 'image/png',
        buffer,
      }))
    );
    const feedback = page.getByText('成功上传 ' + count + ' 个文件', {
      exact: true,
    });
    await expect(feedback).toBeVisible();
    await expect(page.getByText('素材添加成功', { exact: true })).toHaveCount(
      0
    );
    await expect(feedback).toBeHidden();
  }
});

for (const mode of ['legacy', 'light', 'dark']) {
  test(
    '切换主题同步更新画布、网格及工具栏并恢复默认外观 ' + mode,
    async ({ page }) => {
      const legacy = mode === 'legacy';
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(
        legacy ? '/?experience=legacy' : '/?experience=new&view=canvas'
      );
      const button = (name: string) =>
        page.getByRole('button', { name, exact: true });
      if (mode === 'dark') {
        await button('切换到深色主题').click();
        await expect(page.locator('#opentu-workflow-root')).toHaveClass(/dark/);
      }
      if (!legacy)
        await page
          .locator('.workflow-canvas-toolbar')
          .getByRole('button', { name: '图片', exact: true })
          .click();
      const surface = page
        .locator(legacy ? '.board-host-svg' : '[data-canvas-surface]')
        .first();
      const grid = legacy ? surface : surface.locator(':scope > div').first();
      const toolbar = page
        .locator(
          legacy
            ? '.unified-toolbar--workbench'
            : '.workflow-canvas-toolbar > .thin-scrollbar'
        )
        .first();
      const node = page
        .locator('.node-element > .rounded-3xl.border-2')
        .first();
      await expect(surface).toBeVisible();
      if (!legacy) await expect(node).toBeVisible();
      const colors = async () => [
        await surface.evaluate((el) => getComputedStyle(el).backgroundColor),
        await grid.evaluate((el) => getComputedStyle(el).backgroundImage),
        await toolbar.evaluate((el) => getComputedStyle(el).backgroundColor),
        ...(legacy
          ? []
          : [
              await node.evaluate((el) => getComputedStyle(el).backgroundColor),
            ]),
      ];
      const original = await colors();
      const seen = original.map((value) => new Set([value]));
      for (const name of [
        '海湾蓝',
        '松石青',
        '鸢尾紫',
        '玫瑰粉',
        '石墨灰',
        '原有外观',
      ]) {
        await page.getByTestId('workbench-config').click();
        const dialog = page.locator('.openfox-settings-dialog');
        await dialog
          .getByRole('button', { name: '画布显示', exact: true })
          .click();
        await dialog
          .locator('.fox-palette label')
          .filter({ hasText: name })
          .click();
        await button('关闭设置').click();
        await expect(dialog).toBeHidden();
        await page.mouse.move(25, 780);
        if (!legacy && !(await node.isVisible())) throw new Error('节点丢失');
        if (name === '原有外观') await expect.poll(colors).toEqual(original);
        else {
          await expect
            .poll(async () =>
              (await colors()).every((value, i) => !seen[i].has(value))
            )
            .toBe(true);
          (await colors()).forEach((value, i) => seen[i].add(value));
        }
        await page.screenshot({
          path: test.info().outputPath(mode + '-canvas-' + name + '.png'),
        });
      }
    }
  );
}
