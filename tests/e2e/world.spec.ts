import { test, expect, type Page } from '@playwright/test';

/**
 * The portfolio world (`/world/`, `/ja/world/`): the Shinkansen line = Kafka simulation.
 * Crawlable text first (works without JS), a lazy Canvas 2D chunk, keyboard-friendly decision
 * moments, and the home page never loads the world chunk.
 */
const SITE = 'https://suvamadhikary.vercel.app';
const PAGES = [
  {
    path: '/world/',
    lang: 'en',
    h1: 'The Shinkansen line: how a Kafka pipeline behaves',
    title: 'Shinkansen = Kafka: an interactive event-streaming simulation | Suvam Adhikary',
    choice: '1 partition: now running in the simulation.',
    home: '/',
  },
  {
    path: '/ja/world/',
    lang: 'ja',
    h1: '新幹線で見る、Kafka パイプラインのふるまい',
    title: '新幹線で見る Kafka：イベント基盤のインタラクティブなシミュレーション | Suvam Adhikary',
    choice: '「1パーティション」でシミュレーションを実行中です。',
    home: '/ja/',
  },
] as const;

const root = (page: Page) => page.locator('[data-world-root]');

async function openWorld(page: Page, path: string) {
  await page.goto(path);
  await expect(root(page)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
}

/** Distinct colours in a sample of the canvas: a blank or single-colour canvas has very few. */
async function canvasColours(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-world-root] canvas')!;
    const g = c.getContext('2d')!;
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 53)
      seen.add((d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3));
    return seen.size;
  });
}

for (const p of PAGES) {
  test.describe(`world ${p.lang}: without JavaScript`, () => {
    test.use({ javaScriptEnabled: false });

    test(`${p.path} renders every system and decision as text`, async ({ page }) => {
      await page.goto(p.path);
      await expect(page.locator('html')).toHaveAttribute('lang', p.lang);
      await expect(page.locator('h1')).toHaveText(p.h1);
      await expect(page.locator('h1')).toHaveCount(1);
      // 6 systems + 3 decision moments, each with a basis badge
      await expect(page.locator('#how article h3')).toHaveCount(6);
      await expect(page.locator('#decisions article h3')).toHaveCount(3);
      await expect(page.locator('#how .wr-badge, #decisions .wr-badge')).toHaveCount(9);
      // confirmed badges have no draft suffix; pick notes stay marked as drafts
      const partly = [
        '#system-partitions',
        '#system-consumers',
        '#system-backpressure',
        '#moment-partitions',
      ];
      const experience = [
        '#system-lag',
        '#system-retries',
        '#system-dlq',
        '#moment-retries',
        '#moment-delivery',
      ];
      const partlyText = p.lang === 'en' ? 'Partly mine' : '一部が実務経験';
      const expText = p.lang === 'en' ? 'From my work' : '実務経験';
      for (const sel of partly)
        await expect(page.locator(`${sel} .wr-badge`)).toHaveText(partlyText);
      for (const sel of experience)
        await expect(page.locator(`${sel} .wr-badge`)).toHaveText(expText);
      const badgeTexts = await page
        .locator('#how .wr-badge, #decisions .wr-badge')
        .allTextContents();
      for (const t of badgeTexts) {
        expect(t).not.toMatch(/draft|確認中|下書き/i);
      }
      await expect(page.locator('.wr-pick strong').first()).toHaveText(
        p.lang === 'en' ? /When I'd pick \(draft\):/ : /私ならこう選ぶ（下書き）:/
      );
      // both options, with both horizons, are readable without JS
      await expect(page.locator('#decisions .wr-option')).toHaveCount(6);
      for (const sel of ['.wr-now', '.wr-later']) {
        const n = await page.locator(`#decisions ${sel}`).count();
        expect(n).toBe(6);
        for (let i = 0; i < n; i++)
          await expect(page.locator(`#decisions ${sel}`).nth(i)).toBeVisible();
      }
      await expect(page.locator('.wr-pick')).toHaveCount(3);
      // static picture stands in; controls that need JS stay hidden
      await expect(page.locator('.wr-static')).toBeVisible();
      await expect(page.locator('[data-world-hud]')).toBeHidden();
      await expect(page.locator('.wr-noscript')).toBeVisible();
    });
  });

  test(`${p.path} has a unique title, description, canonical and hreflang`, async ({ request }) => {
    const html = await (await request.get(p.path)).text();
    expect(html).toContain(`<title>${p.title}</title>`);
    expect(html).toMatch(/<meta name="description" content="[^"]{80,}"/);
    expect(html).toContain(`<link rel="canonical" href="${SITE}${p.path}"`);
    expect(html).toContain(`hreflang="en" href="${SITE}/world/"`);
    expect(html).toContain(`hreflang="ja" href="${SITE}/ja/world/"`);
    expect(html).toContain(`hreflang="x-default" href="${SITE}/world/"`);
    // never claims these as experience
    expect(html).not.toMatch(/PostgreSQL|LangGraph|AI agent|AIエージェント/);
  });

  test(`${p.path} mounts the canvas and runs the simulation`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await openWorld(page, p.path);
    await expect(page.locator('[data-world-hud]')).toBeVisible();
    await expect(page.locator('.wr-static')).toBeHidden();
    expect(await canvasColours(page)).toBeGreaterThan(12);
    await expect
      .poll(async () => Number(await page.locator('[data-world-stat="produced"]').textContent()), {
        timeout: 10_000,
      })
      .toBeGreaterThan(3);
    const vp = page.viewportSize()!;
    await expect(root(page)).toHaveAttribute(
      'data-layout',
      vp.width < 560 ? 'portrait' : 'landscape'
    );
    // simulation counts only: order within a key is never broken
    await expect(page.locator('[data-world-stat="order"]')).toHaveText('0');
    expect(errors).toEqual([]);
  });

  test(`${p.path} decision moments work from the keyboard`, async ({ page }) => {
    await openWorld(page, p.path);
    const three = page.locator('input[name="wr-partitions"][value="3"]');
    await expect(three).toBeChecked();
    await three.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('input[name="wr-partitions"][value="1"]')).toBeChecked();
    await expect(root(page)).toHaveAttribute('data-partitions', '1');
    await expect(page.locator('#world-status')).toHaveText(p.choice);
    // a year later: only the later consequences show
    const now = page.locator('input[name="wr-horizon"][value="now"]');
    await now.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-world-decisions]')).toHaveAttribute('data-horizon', 'later');
    await expect(root(page)).toHaveAttribute('data-horizon', 'later');
    await expect(page.locator('#moment-partitions .wr-later').first()).toBeVisible();
    await expect(page.locator('#moment-partitions .wr-now').first()).toBeHidden();
    // skippable: the skip link moves on to the next moment
    await page.locator('#moment-partitions .wr-skip').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#moment-retries$/);
  });
}

test('home pages link to the world and never load its chunk', async ({ page }) => {
  for (const [home, href] of [
    ['/', '/world/'],
    ['/ja/', '/ja/world/'],
  ] as const) {
    const scripts: string[] = [];
    page.on('request', (r) => scripts.push(r.url()));
    await page.goto(home);
    await page.locator('#garden').scrollIntoViewIfNeeded();
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    await expect(page.locator('[data-world-link]')).toHaveAttribute('href', href);
    expect(scripts.filter((u) => /world-rail/.test(u))).toEqual([]);
    page.removeAllListeners('request');
  }
});

test('world page loads the simulation as its own lazy chunk', async ({ page }) => {
  const chunks: string[] = [];
  page.on(
    'request',
    (r) => /\/_astro\/world-rail\.[\w-]+\.js$/.test(r.url()) && chunks.push(r.url())
  );
  await openWorld(page, '/world/');
  expect(chunks).toHaveLength(1);
});

test('a broken message retries, lands in the post office, and replays', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('desktop-1440'), 'one viewport is enough for timing');
  await openWorld(page, '/world/');
  await page.click('[data-world-action="poison"]');
  await expect
    .poll(async () => Number(await page.locator('[data-world-stat="retries"]').textContent()), {
      timeout: 15_000,
    })
    .toBeGreaterThanOrEqual(1);
  await expect(root(page)).not.toHaveAttribute('data-dlq', '0', { timeout: 20_000 });
  await page.click('[data-world-action="replay"]');
  await expect(root(page)).toHaveAttribute('data-dlq', '0');
  await expect(page.locator('[data-world-stat="replayed"]')).not.toHaveText('0');
  await expect(page.locator('#world-status')).toContainText('Replayed');
});

test('stopping a station rebalances the group', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('desktop-1440'), 'one viewport is enough');
  await openWorld(page, '/world/');
  await page.click('[data-world-action="station"]');
  await expect(root(page)).toHaveAttribute('data-station-b', 'down');
  await expect(page.locator('#world-status')).toContainText('rebalancing');
  await expect(page.locator('[data-world-action="station"]')).toHaveText('Restart station B');
  await page.click('[data-world-action="station"]');
  await expect(root(page)).toHaveAttribute('data-station-b', 'up');
});

test.describe('world: reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('shows a still frame that only moves on request', async ({ page }) => {
    await openWorld(page, '/world/');
    await expect(page.locator('[data-world-action="step"]')).toBeVisible();
    await expect(page.locator('[data-world-action="play"]')).toHaveText('Play');
    const a = await page
      .locator('[data-world-root] canvas')
      .evaluate((c: HTMLCanvasElement) => c.toDataURL());
    await page.waitForTimeout(700);
    const b = await page
      .locator('[data-world-root] canvas')
      .evaluate((c: HTMLCanvasElement) => c.toDataURL());
    expect(a).toBe(b);
    await page.click('[data-world-action="step"]');
    const c = await page
      .locator('[data-world-root] canvas')
      .evaluate((c: HTMLCanvasElement) => c.toDataURL());
    expect(c).not.toBe(b);
  });
});

test('full screen opens over the viewport and Escape closes it', async ({ page }) => {
  // behave like iPhone Safari (no element fullscreen): the fixed overlay is the baseline
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
  });
  await openWorld(page, '/world/');
  const btn = page.locator('[data-world-action="fullscreen"]');
  await expect(btn).toHaveAttribute('aria-label', 'Open the line full screen');
  await btn.click();
  await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
  await expect(root(page)).toHaveAttribute('role', 'dialog');
  await expect(btn).toHaveAttribute('aria-label', 'Close full screen');
  const vp = page.viewportSize()!;
  await expect
    .poll(
      async () =>
        root(page).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [Math.round(r.width), Math.round(r.height)];
        }),
      { timeout: 15_000 }
    )
    .toEqual([vp.width, vp.height]);
  await expect(page.locator('[data-world-hud]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(root(page)).not.toHaveAttribute('data-fullscreen', 'true');
  await expect(btn).toBeFocused();
});
