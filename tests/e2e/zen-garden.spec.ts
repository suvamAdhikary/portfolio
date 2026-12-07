import { test, expect, type Page } from '@playwright/test';

const CAPTION =
  'Each stone is a kind of system I build. Events flow from producers through Kafka to consumers, staying calm under load and recovering from failure. Break a stone to see consumer lag, retries, backpressure and the dead-letter queue at work. Watch the design choices too: Kafka keeps order within each partition, a consumer group splits the partitions, the GraphQL gateway joins answers from its subgraphs, and MongoDB writes are idempotent, so a retried event is saved once.';

/** Scroll the garden into view without smooth scrolling. */
async function scrollToGarden(page: Page) {
  await page.locator('#garden').scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    document.querySelector('#garden')!.scrollIntoView({ block: 'center', behavior: 'auto' })
  );
}

/**
 * The garden as the visitor sees it: the WebGL2 terrain (when present) under the 2D canvas,
 * flattened into one image. Returns a data URL, or pixel data when `px` is given.
 */
async function composite(page: Page, px?: [number, number]) {
  return page.evaluate((px) => {
    const cs = Array.from(
      document.querySelectorAll<HTMLCanvasElement>('[data-garden-root] canvas')
    );
    const top = cs[0];
    const o = document.createElement('canvas');
    o.width = top.width;
    o.height = top.height;
    const g = o.getContext('2d')!;
    // the GL canvas comes after the 2D one in the DOM but sits underneath it
    for (const c of cs.slice().reverse()) g.drawImage(c, 0, 0, o.width, o.height);
    if (!px) return o.toDataURL();
    const d = g.getImageData(Math.floor(o.width * px[0]), Math.floor(px[1]), 1, 1).data;
    return String(d[0] + d[1] + d[2]);
  }, px);
}

/** Fraction of sampled pixels that are painted (non-transparent), GL and 2D layers together. */
async function paintedRatio(page: Page) {
  return page.evaluate(() => {
    const cs = Array.from(
      document.querySelectorAll<HTMLCanvasElement>('[data-garden-root] canvas')
    );
    const c = cs[0];
    if (!c.width || !c.height) return 0;
    const o = document.createElement('canvas');
    o.width = c.width;
    o.height = c.height;
    const g = o.getContext('2d')!;
    for (const k of cs.slice().reverse()) g.drawImage(k, 0, 0, o.width, o.height);
    const d = g.getImageData(0, 0, o.width, o.height).data;
    let painted = 0;
    let n = 0;
    for (let i = 3; i < d.length; i += 4 * 97) {
      n++;
      if (d[i] > 0) painted++;
    }
    return painted / n;
  });
}

test.describe('zen garden', () => {
  test('section sits after the hero with real, crawlable text', async ({ page, request }) => {
    const html = await (await request.get('/')).text();
    expect(html).toContain('A quiet garden of busy systems');
    expect(html).toContain('Each stone is a kind of system I build.');
    expect(html).not.toMatch(/upGrad[^<]*garden|garden[^<]*upGrad/i);

    await page.goto('/');
    const order = await page.evaluate(() =>
      Array.from(document.querySelectorAll('main > section')).map((s) => s.id)
    );
    expect(order.slice(0, 3)).toEqual(['hero', 'garden', 'highlights']);
    await expect(page.locator('#garden h2')).toHaveText('A quiet garden of busy systems');
    await expect(page.locator('#garden figcaption, #garden .zg-caption p')).toHaveText(CAPTION);
    await expect(page.locator('#garden canvas')).toHaveAttribute('role', 'img');
    await expect(page.locator('#garden canvas')).toHaveAttribute(
      'aria-label',
      /Japanese rock garden that changes with the seasons/
    );
    await expect(page.locator('#garden-status')).toHaveAttribute('aria-live', 'polite');
  });

  test('canvas initialises only after scrolling near it', async ({ page }) => {
    const chunks: string[] = [];
    page.on('request', (r) => {
      if (/zen-garden\.[\w-]+\.js$/.test(r.url())) chunks.push(r.url());
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    // Nothing loaded or drawn yet: the hero fills the first screen
    expect(chunks).toHaveLength(0);
    await expect(page.locator('#garden')).not.toHaveAttribute('data-ready', /.*/);
    await expect(page.locator('#garden .zg-stone')).toHaveCount(0);

    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    expect(chunks).toHaveLength(1);
    await expect(page.locator('#garden .zg-stone')).toHaveCount(5);
    // five stones plus the dead-letter basin
    await expect(page.locator('#garden .zg-label')).toHaveCount(6);
    await expect(page.locator('#garden-status')).toHaveText('All systems steady.');
    // the CPU-lit terrain paints a moment after the section is ready (the static picture holds)
    await expect.poll(() => paintedRatio(page), { timeout: 15_000 }).toBeGreaterThan(0.95);

    // The canvas box was reserved up front: initialising did not change the layout
    const box = await page.locator('[data-garden-root]').boundingBox();
    const canvas = await page.locator('[data-garden-root] canvas').first().boundingBox();
    expect(Math.round(canvas!.width)).toBe(Math.round(box!.width));
    expect(Math.round(canvas!.height)).toBe(Math.round(box!.height));

    // Stones are real buttons: tapping one adds load and is announced
    const kafka = page.getByRole('button', { name: 'Event pipeline (Kafka): add load' });
    await kafka.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#garden-status')).toContainText(
      'Traffic spike toward Event pipeline (Kafka)'
    );
    await page.keyboard.press('f');
    await expect(page.locator('#garden-status')).toContainText('Kafka broker down.');
    await expect(page.locator('#garden .zg-label.zg-down')).toHaveCount(1);

    // The pond, tree and lantern are reachable by keyboard too
    await page.getByRole('button', { name: 'Koi pond: feed the koi' }).press('Enter');
    await expect(page.locator('#garden-status')).toHaveText(
      'The koi come to see what you dropped.'
    );
    await page.getByRole('button', { name: 'Stone lantern: light or put out' }).press('Enter');
    await expect(page.locator('#garden-status')).toHaveText('Lantern out. The garden sleeps.');
  });

  test('season switcher repaints the garden', async ({ page }) => {
    await page.goto('/');
    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    const group = page.getByRole('group', { name: 'Season' });
    await expect(group.getByRole('button')).toHaveCount(4);
    await expect(group.locator('[aria-pressed="true"]')).toHaveCount(1);
    const current = await group.locator('[aria-pressed="true"]').getAttribute('data-garden-season');
    const next = current === 'winter' ? 'spring' : 'winter';
    const shot = () => composite(page);
    const before = await shot();
    await group.locator(`[data-garden-season="${next}"]`).click();
    await expect(group.locator(`[data-garden-season="${next}"]`)).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('#garden-status')).toContainText('in the garden.');
    await expect.poll(shot).not.toBe(before);
  });

  test('follows the site theme toggle live', async ({ page }) => {
    await page.goto('/');
    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    const sample = () => composite(page, [0.5, 40]);
    const before = await sample();
    await page.evaluate(() => {
      const root = document.documentElement;
      root.classList.toggle('dark');
    });
    await expect.poll(sample).not.toBe(before);
  });
});

/**
 * CI runners (and VMs, remote desktops, blocklisted GPUs) only have software GL (SwiftShader), which
 * the garden deliberately treats as "no WebGL2" and answers with the light CPU-lit 2D terrain. The
 * tests that exercise the real GL path opt in with this switch.
 */
async function forceGl(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __ZG_FORCE_GL__: boolean }).__ZG_FORCE_GL__ = true;
  });
}

test.describe('zen garden terrain', () => {
  test('lights the gravel in WebGL2 under the 2D layer', async ({ page }) => {
    await forceGl(page);
    await page.goto('/');
    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    await expect(page.locator('[data-garden-root]')).toHaveAttribute('data-terrain', 'webgl2');
    // the accessible picture is still the first canvas; the GL one is decoration
    await expect(page.locator('[data-garden-root] canvas').first()).toHaveAttribute('role', 'img');
    const gl = page.locator('[data-garden-root] canvas.zg-gl');
    await expect(gl).toHaveCount(1);
    await expect(gl).toHaveAttribute('aria-hidden', 'true');
    const box = await page.locator('[data-garden-root]').boundingBox();
    const glBox = await gl.boundingBox();
    expect(Math.round(glBox!.width)).toBe(Math.round(box!.width));
    expect(Math.round(glBox!.height)).toBe(Math.round(box!.height));
    expect(await paintedRatio(page)).toBeGreaterThan(0.95);
  });

  test('software WebGL is treated as no WebGL2: the light CPU-lit terrain is used', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype as unknown as Record<string, unknown>;
      const getExt = WebGL2RenderingContext.prototype.getExtension;
      const getParam = WebGL2RenderingContext.prototype.getParameter;
      proto.getExtension = function (this: WebGL2RenderingContext, name: string) {
        return name === 'WEBGL_debug_renderer_info'
          ? { UNMASKED_RENDERER_WEBGL: 37446 }
          : (getExt as (n: string) => unknown).call(this, name);
      };
      proto.getParameter = function (this: WebGL2RenderingContext, p: number) {
        return p === 37446
          ? 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'
          : getParam.call(this, p);
      };
    });
    await page.goto('/');
    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    await expect(page.locator('[data-garden-root]')).toHaveAttribute('data-terrain', '2d');
    await expect(page.locator('[data-garden-root] canvas.zg-cpu')).toHaveCount(1);
    await expect(page.locator('[data-garden-root] canvas.zg-gl:not(.zg-cpu)')).toHaveCount(0);
  });

  test('falls back to the 2D garden without WebGL2', async ({ page }) => {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      // @ts-expect-error narrowing the overloads is not needed for this stub
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        if (type === 'webgl2') return null;
        return get.call(this, type, ...rest);
      };
    });
    await page.goto('/');
    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    await expect(page.locator('[data-garden-root]')).toHaveAttribute('data-terrain', '2d');
    // the same height field, lit on the CPU into a 2D canvas under the overlay
    const cpu = page.locator('[data-garden-root] canvas.zg-cpu');
    await expect(cpu).toHaveCount(1);
    await expect(cpu).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('[data-garden-root] canvas').first()).toHaveAttribute('role', 'img');
    // the CPU bake runs in slices after the garden starts
    await expect.poll(() => paintedRatio(page), { timeout: 30_000 }).toBeGreaterThan(0.95);
    await expect(page.locator('#garden .zg-label')).toHaveCount(6);
  });

  test('keeps the static picture until the first CPU-lit frame is ready', async ({ page }) => {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      // @ts-expect-error narrowing the overloads is not needed for this stub
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        if (type === 'webgl2') return null;
        return get.call(this, type, ...rest);
      };
    });
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    await page.route(/zen-terrain-cpu/, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto('/');
    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    // the garden has started, but the CPU chunk is still held back
    await expect(page.locator('[data-garden-root]')).toHaveClass(/zg-await-terrain/);
    // light and dark each have a picture; only the one for the current theme is shown
    await expect(
      page.locator('[data-garden-root] .zg-fallback').locator('visible=true')
    ).toHaveCount(1);
    const opacity = await page
      .locator('[data-garden-root] canvas')
      .first()
      .evaluate((c) => getComputedStyle(c).opacity);
    expect(Number(opacity)).toBe(0);
    await expect(page.locator('[data-garden-root] canvas.zg-cpu')).toHaveCount(0);
    release();
    await expect(page.locator('[data-garden-root] canvas.zg-cpu')).toHaveCount(1, {
      timeout: 30_000,
    });
    await expect.poll(() => paintedRatio(page), { timeout: 30_000 }).toBeGreaterThan(0.95);
    await expect(page.locator('[data-garden-root]')).not.toHaveClass(/zg-await-terrain/);
    // canvases fade in over 0.4s once the hold class is removed
    await expect
      .poll(
        () =>
          page
            .locator('[data-garden-root] canvas')
            .first()
            .evaluate((c) => Number(getComputedStyle(c).opacity)),
        { timeout: 10_000 }
      )
      .toBeGreaterThan(0.9);
  });
});

test.describe('zen garden with reduced motion', () => {
  test('shows a still frame and redraws only on interaction', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    // the CPU-lit terrain paints a moment after the section is ready (the static picture holds)
    await expect.poll(() => paintedRatio(page), { timeout: 15_000 }).toBeGreaterThan(0.95);
    const frame = () => composite(page);
    const a = await frame();
    await page.waitForTimeout(800);
    expect(await frame()).toBe(a);

    await page.getByRole('button', { name: 'Payments: add load' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#garden-status')).toContainText('Payments: +5 events');
    expect(await frame()).not.toBe(a);
  });

  test('dragging rakes the sand', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await scrollToGarden(page);
    await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    });
    const fig = page.locator('[data-garden-root]');
    const frame = () => composite(page);
    await page.waitForTimeout(300);
    const a = await frame();
    const b = (await fig.boundingBox())!;
    const y = b.y + b.height * 0.55;
    await page.mouse.move(b.x + b.width * 0.05, y);
    await page.mouse.down();
    for (let i = 1; i <= 15; i++)
      await page.mouse.move(b.x + b.width * (0.05 + i * 0.02), y + (i % 3) * 4);
    await page.mouse.up();
    await expect(fig).toHaveClass(/played/);
    expect(await frame()).not.toBe(a);
  });
});
