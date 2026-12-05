import { test, expect, type Page } from '@playwright/test';

/** Scroll the garden into view and wait until the canvas and its overlay are live. */
async function openGarden(page: Page, path: string) {
  await page.goto(path);
  // scrollIntoView is more reliable than a one-shot offset (layout can still be settling)
  await page.locator('#garden').scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    document.querySelector('#garden')!.scrollIntoView({ block: 'center', behavior: 'auto' })
  );
  await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
    timeout: 30_000,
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

/**
 * The status line is quiet text under the name: hidden until the stone is hovered or focused
 * (the live region announces every change), and then stacked under the name, never run into it.
 * A status only lasts a few seconds, so all of this is measured inside one page step.
 */
async function statusSitsBelowName(
  page: Page,
  index: number,
  name: string,
  status: RegExp,
  stone: string,
  other: string
) {
  await expect(page.locator('#garden .zg-label').nth(index).locator('b')).toHaveText(name);
  const r = await page.evaluate(
    async ({ index, src, stone, other }) => {
      const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
      const label = document.querySelectorAll<HTMLElement>('#garden .zg-label')[index];
      const st = label.querySelector<HTMLElement>('.zg-st')!;
      const btn = (id: string) =>
        document.querySelector<HTMLElement>(`#garden button[aria-describedby$="-note-${id}"]`)!;
      btn(stone).focus();
      const re = new RegExp(src);
      const t0 = performance.now();
      while (!re.test(st.textContent ?? '') && performance.now() - t0 < 25_000) await wait(40);
      await wait(600); // the status fades in
      const lit = label.classList.contains('zg-on') ? getComputedStyle(st).opacity : '0';
      const nb = label.querySelector('b')!.getBoundingClientRect();
      const sb = st.getBoundingClientRect();
      const text = st.textContent;
      btn(other).focus();
      await wait(600);
      const unlit = label.classList.contains('zg-on') ? '1' : getComputedStyle(st).opacity;
      return { text, lit, unlit, below: sb.top >= nb.bottom - 0.5 && sb.height > 0 };
    },
    { index, src: status.source, stone, other }
  );
  expect(r.text).toMatch(status);
  expect(Number(r.lit)).toBeGreaterThan(0.5);
  expect(r.below).toBe(true);
  expect(Number(r.unlit)).toBeLessThan(0.5);
}

async function noHorizontalOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(sw).toBeLessThanOrEqual(cw);
}

test.describe('zen garden labels', () => {
  test('Japanese: native eyebrow, short stone names, status only on focus', async ({ page }) => {
    await openGarden(page, '/ja/');
    // nothing is always on: every status line starts hidden
    for (const st of await page.locator('#garden .zg-label .zg-st').all())
      await expect(st).toHaveCSS('opacity', '0');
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

    // Consumers down: Kafka buffers; the status line under the name appears only on focus
    await page.getByRole('button', { name: 'コンシューマー：負荷を追加' }).focus();
    await page.keyboard.press('f');
    await expect(page.locator('#garden-status')).toContainText('コンシューマーが停止');
    await statusSitsBelowName(page, 3, 'コンシューマー', /^停止中$/, 'cons', 'pay');
    await statusSitsBelowName(page, 2, 'Kafka', /^バッファ \d+件$/, 'kafka', 'pay');
    await expect(page.locator('#garden .zg-label').nth(2)).not.toContainText('イベント基盤');
    await labelsFitAndDontCollide(page);

    // MongoDB unavailable
    await page.getByRole('button', { name: 'MongoDB：負荷を追加' }).focus();
    await page.keyboard.press('f');
    await statusSitsBelowName(page, 4, 'MongoDB', /^利用不可$/, 'mongo', 'pay');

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

  test('English: short stone names, and buffer status only on focus', async ({ page }) => {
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
    await statusSitsBelowName(page, 3, 'Consumers', /^down$/, 'cons', 'pay');
    await statusSitsBelowName(page, 2, 'Kafka', /^buffer \d+$/, 'kafka', 'pay');
    await expect(page.locator('#garden .zg-label').nth(2)).not.toContainText('Event pipeline');
    await labelsFitAndDontCollide(page);
    await noHorizontalOverflow(page);
  });

  test('names are quiet text; status and design notes appear on focus', async ({ page }) => {
    await openGarden(page, '/');
    const label = page.locator('#garden .zg-label').nth(2);
    // no pill backgrounds: the name is plain text set into the garden
    expect(await label.locator('b').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
      'rgba(0, 0, 0, 0)'
    );
    const note = page.locator('#garden-hint-note-kafka');
    await expect(note).toHaveCSS('opacity', '0');
    const kafka = page.getByRole('button', { name: 'Event pipeline (Kafka): add load' });
    await expect(kafka).toHaveAttribute('aria-describedby', 'garden-hint garden-hint-note-kafka');
    await expect(note).toHaveText(
      '3 partitions. Order is kept within each one, and they flow in parallel.'
    );
    await kafka.focus();
    await expect
      .poll(async () => Number(await note.evaluate((e) => getComputedStyle(e).opacity)), {
        timeout: 5_000,
      })
      .toBeGreaterThan(0.9);
    await expect(label).toHaveClass(/zg-on/);
    await page.getByRole('button', { name: 'Consumers: add load' }).focus();
    await expect(page.locator('#garden-hint-note-cons')).toHaveText(
      'Consumer group: A reads partitions 0 and 1, B reads partition 2.'
    );
    await expect
      .poll(async () => Number(await note.evaluate((e) => getComputedStyle(e).opacity)), {
        timeout: 5_000,
      })
      .toBeLessThan(0.1);
  });

  test('Japanese design notes use です/ます', async ({ page }) => {
    await openGarden(page, '/ja/');
    await expect(page.locator('#garden-hint-note-kafka')).toHaveText(
      'パーティションは3つ。各パーティションの中で順序を保ち、並行して流れます。'
    );
    await expect(page.locator('#garden-hint-note-cons')).toHaveText(
      'コンシューマーグループ：A がパーティション 0 と 1、B がパーティション 2 を担当します。'
    );
    await expect(page.locator('#garden-hint-note-gql')).toHaveText(
      /^フェデレーション：3つのサブグラフに問い合わせ、結果をまとめて返します。この庭では\d+件を結合しました。$/
    );
    await expect(page.locator('#garden-hint-note-mongo')).toHaveText(
      /^冪等な書き込みです。この庭では\d+件を保存し、重複した\d+件は無視しました。$/
    );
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

  test('stone names keep WCAG AA contrast on light gravel, including Japanese portrait', async ({
    page,
  }) => {
    await openGarden(page, '/ja/');
    const ratios = await page.evaluate(() => {
      const lin = (c: number) => {
        const s = c / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      const lum = (r: number, g: number, b: number) =>
        0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      const contrast = (a: number[], b: number[]) => {
        const L1 = lum(a[0], a[1], a[2]),
          L2 = lum(b[0], b[1], b[2]);
        return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      };
      const parse = (c: string) => {
        const m = c.match(/rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/);
        return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
      };
      // the paper halo is the immediate background of the glyphs
      const paper = [250, 246, 236];
      const darkPaper = [12, 12, 22];
      const dark = document.documentElement.classList.contains('dark');
      const bg = dark ? darkPaper : paper;
      return [...document.querySelectorAll<HTMLElement>('#garden .zg-label b')].map((el) =>
        contrast(parse(getComputedStyle(el).color), bg)
      );
    });
    expect(ratios.length).toBeGreaterThan(0);
    for (const r of ratios) expect(r).toBeGreaterThanOrEqual(4.5);
  });
});
