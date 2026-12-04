import { test, expect, type Page } from '@playwright/test';

/** Scroll the garden into view and wait until the canvas and its overlay are live. */
async function openGarden(page: Page, path: string) {
  await page.goto(path);
  await page.evaluate(() => {
    const r = document.querySelector('[data-garden-root]')!.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + r.top - 80, behavior: 'instant' });
  });
  await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
    timeout: 15_000,
  });
}

/** Stone labels must stay inside the garden and never overlap one another. */
async function labelsFitAndDontCollide(page: Page) {
  const fig = (await page.locator('[data-garden-root]').boundingBox())!;
  const boxes = await page
    .locator('#garden .zg-label')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  const sy = await page.evaluate(() => window.scrollY);
  for (const b of boxes) {
    expect(b.left).toBeGreaterThanOrEqual(fig.x - 1);
    expect(b.right).toBeLessThanOrEqual(fig.x + fig.width + 1);
    expect(b.bottom + sy).toBeLessThanOrEqual(fig.y + sy + fig.height + 1);
  }
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      expect(overlap, `labels ${i} and ${j} overlap`).toBe(false);
    }
}

/** The status chip is its own element, stacked under the name, never run into it. */
async function statusSitsBelowName(page: Page, index: number, name: string, status: RegExp) {
  const label = page.locator('#garden .zg-label').nth(index);
  await expect(label.locator('b')).toHaveText(name);
  await expect(label.locator('.zg-st')).toHaveText(status, { timeout: 10_000 });
  const nb = (await label.locator('b').boundingBox())!;
  const sb = (await label.locator('.zg-st').boundingBox())!;
  expect(sb.y).toBeGreaterThanOrEqual(nb.y + nb.height - 0.5);
}

async function noHorizontalOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(sw).toBeLessThanOrEqual(cw);
}

test.describe('zen garden labels', () => {
  test('Japanese: native eyebrow, short stone names, separate status chips', async ({ page }) => {
    await openGarden(page, '/ja/');
    // Eyebrow is Japanese, pairs with 流れ, and has no stray English or spaces
    await expect(page.locator('#garden .zg-eyebrow')).toHaveText('システム');
    const eyebrow = await page
      .locator('#garden .zg-eyebrow')
      .evaluate((e) => e.parentElement!.textContent!.replace(/\s+/g, ' ').trim());
    expect(eyebrow).toBe('システム・流れ');
    expect(eyebrow).not.toMatch(/systems/i);

    await expect(page.locator('#garden .zg-label b')).toHaveText([
      '決済',
      'GraphQL',
      'Kafka',
      'コンシューマー',
      'MongoDB',
      'DLQ',
    ]);
    // Full names stay in the accessible labels
    await expect(
      page.getByRole('button', { name: 'GraphQL ゲートウェイ：負荷を追加' })
    ).toBeVisible();
    await labelsFitAndDontCollide(page);

    // Consumers down: Kafka buffers, shown as its own chip under the name
    await page.getByRole('button', { name: 'コンシューマー：負荷を追加' }).focus();
    await page.keyboard.press('f');
    await expect(page.locator('#garden-status')).toContainText('コンシューマーが停止');
    await statusSitsBelowName(page, 3, 'コンシューマー', /^停止中$/);
    await statusSitsBelowName(page, 2, 'Kafka', /^バッファ \d+件$/);
    await expect(page.locator('#garden .zg-label').nth(2)).not.toContainText('イベント基盤');
    await labelsFitAndDontCollide(page);

    // MongoDB unavailable
    await page.getByRole('button', { name: 'MongoDB：負荷を追加' }).focus();
    await page.keyboard.press('f');
    await statusSitsBelowName(page, 4, 'MongoDB', /^利用不可$/);

    // Season buttons: kanji names, one pressed, comfortable touch targets
    const seasons = page.getByRole('group', { name: '季節' });
    await seasons.getByRole('button', { name: '秋' }).click();
    await expect(seasons.getByRole('button', { name: '秋' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(seasons.locator('[aria-pressed="true"]')).toHaveCount(1);
    for (const b of await seasons.getByRole('button').all()) {
      const bb = (await b.boundingBox())!;
      expect(bb.height).toBeGreaterThanOrEqual(44);
      expect(bb.width).toBeGreaterThanOrEqual(44);
    }
    await noHorizontalOverflow(page);
  });

  test('English: short stone names and a separate buffer chip', async ({ page }) => {
    await openGarden(page, '/');
    await expect(page.locator('#garden .zg-eyebrow')).toHaveText('Systems');
    await expect(page.locator('#garden .zg-label b')).toHaveText([
      'Payments',
      'GraphQL',
      'Kafka',
      'Consumers',
      'MongoDB',
      'DLQ',
    ]);
    await labelsFitAndDontCollide(page);
    await page.getByRole('button', { name: 'Consumers: add load' }).focus();
    await page.keyboard.press('f');
    await statusSitsBelowName(page, 3, 'Consumers', /^down$/);
    await statusSitsBelowName(page, 2, 'Kafka', /^buffer \d+$/);
    await expect(page.locator('#garden .zg-label').nth(2)).not.toContainText('Event pipeline');
    await labelsFitAndDontCollide(page);
    await noHorizontalOverflow(page);
  });

  test('recovers after a failure and the label clears', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGarden(page, '/ja/');
    await page.getByRole('button', { name: '決済：負荷を追加' }).focus();
    await page.keyboard.press('f');
    await expect(page.locator('#garden .zg-label.zg-down')).toHaveCount(1);
    await expect(page.locator('#garden-status')).toHaveText('決済が復旧しました。', {
      timeout: 8_000,
    });
    await expect(page.locator('#garden .zg-label.zg-down')).toHaveCount(0);
  });
});
