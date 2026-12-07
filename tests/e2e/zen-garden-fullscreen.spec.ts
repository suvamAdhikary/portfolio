import { test, expect, type Page } from '@playwright/test';

/**
 * Full screen: an expand button (and a tap on empty gravel) opens the garden over the viewport.
 * The Fullscreen API is used where it exists; the fixed overlay is what iPhone Safari gets, so
 * most checks run on that path (the Fullscreen API is switched off) and one on the native path.
 */
async function openGarden(page: Page, path = '/') {
  await page.goto(path);
  await page.locator('#garden').scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    document.querySelector('#garden')!.scrollIntoView({ block: 'center', behavior: 'auto' })
  );
  await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
    timeout: 30_000,
  });
}

/**
 * Behave like iPhone Safari: no element fullscreen at all. Chromium ships both the standard and the
 * webkit-prefixed API, so switch off both flags and both request methods. Stubbing only
 * `fullscreenEnabled` (as before) left `webkitFullscreenEnabled` true: the page really went
 * fullscreen in headless Chromium, and then `setViewportSize` threw "To resize minimized/maximized/
 * fullscreen window, restore it to normal state first", and key presses stalled until the 60 s
 * test timeout.
 */
async function noNativeFullscreen(page: Page) {
  await page.addInitScript(() => {
    for (const k of ['fullscreenEnabled', 'webkitFullscreenEnabled']) {
      Object.defineProperty(document, k, { value: false, configurable: true });
    }
    for (const k of ['requestFullscreen', 'webkitRequestFullscreen']) {
      Object.defineProperty(Element.prototype, k, { value: undefined, configurable: true });
    }
  });
}

const root = (page: Page) => page.locator('[data-garden-root]');
const trigger = (page: Page) => page.locator('[data-garden-root] .zg-fs');

const rect = (page: Page) =>
  root(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });

test.describe('zen garden full screen', () => {
  test('the expand button opens over the whole viewport and Escape closes it', async ({ page }) => {
    await noNativeFullscreen(page);
    await openGarden(page);
    const before = await rect(page);
    const capY = () =>
      page.evaluate(() => document.querySelector('#garden .zg-caption')!.getBoundingClientRect().y);
    const cap0 = await capY();
    const y0 = await page.evaluate(() => window.scrollY);

    await expect(trigger(page)).toHaveAttribute('aria-label', 'Open the garden full screen');
    const tb = await trigger(page).boundingBox();
    expect(tb!.width).toBeGreaterThanOrEqual(44);
    expect(tb!.height).toBeGreaterThanOrEqual(44);
    await trigger(page).click();

    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    await expect(root(page)).toHaveAttribute('role', 'dialog');
    await expect(root(page)).toHaveAttribute('aria-modal', 'true');
    await expect(trigger(page)).toHaveAttribute('aria-label', 'Close full screen');
    await expect(page.locator('html')).toHaveClass(/zg-lock/);
    await expect(trigger(page)).toBeFocused();
    await expect(page.locator('#garden-status')).toContainText('Full screen');
    const vp = page.viewportSize()!;
    await expect
      .poll(
        async () => {
          const r = await rect(page);
          return [r.x, r.y, Math.round(r.w), Math.round(r.h)];
        },
        { timeout: 15_000 }
      )
      .toEqual([0, 0, vp.width, vp.height]);
    // the page does not move under it: the inline box is held by a spacer
    expect(await capY()).toBe(cap0);
    await expect(page.locator('.zg-spacer')).toHaveCount(1);
    // the page behind cannot be scrolled
    await page.mouse.wheel(0, 600);
    expect(await page.evaluate(() => window.scrollY)).toBe(y0);

    await page.keyboard.press('Escape');
    await expect(root(page)).not.toHaveAttribute('data-fullscreen', 'true');
    await expect(page.locator('html')).not.toHaveClass(/zg-lock/);
    await expect(page.locator('.zg-spacer')).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    await expect(trigger(page)).toHaveAttribute('aria-label', 'Open the garden full screen');
    const after = await rect(page);
    expect(Math.round(after.h)).toBe(Math.round(before.h));
    expect(Math.round(after.w)).toBe(Math.round(before.w));
    expect(await page.evaluate(() => window.scrollY)).toBe(y0);
  });

  test('keyboard: focus moves in, stays inside, and returns to the button on close', async ({
    page,
  }) => {
    await noNativeFullscreen(page);
    await openGarden(page);
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    await expect(trigger(page)).toBeFocused();
    // the rest of the page is inert (nothing outside can be reached by keyboard or screen reader),
    // but the live status region stays available so "Full screen" is still announced
    expect(await page.locator('body [inert]').count()).toBeGreaterThan(0);
    expect(await page.locator('body [inert]:is(#garden-status, :has([aria-live]))').count()).toBe(
      0
    );
    expect(await root(page).evaluate((el) => !!el.closest('[inert]'))).toBe(false);
    // Tab around the whole ring: focus never leaves the garden
    const n = await root(page).locator('button').count();
    for (let i = 0; i < n + 2; i++) {
      await page.keyboard.press('Tab');
      expect(
        await page.evaluate(() => !!document.activeElement?.closest('[data-garden-root]'))
      ).toBe(true);
    }
    for (let i = 0; i < n + 2; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(
        await page.evaluate(() => !!document.activeElement?.closest('[data-garden-root]'))
      ).toBe(true);
    }
    // the close button works from the keyboard too
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(root(page)).not.toHaveAttribute('data-fullscreen', 'true');
    await expect(trigger(page)).toBeFocused();
    expect(await page.locator('body [inert]').count()).toBe(0);
  });

  test('a tap on empty gravel opens it, and the browser back gesture closes it', async ({
    page,
  }) => {
    await noNativeFullscreen(page);
    await openGarden(page);
    const url = page.url();
    const b = (await root(page).boundingBox())!;
    // stones, the pond and the tree do their own thing, so try gravel spots until one opens it
    const spots: [number, number][] = [
      [0.5, 0.08],
      [0.3, 0.2],
      [0.55, 0.3],
      [0.15, 0.5],
      [0.62, 0.85],
      [0.5, 0.5],
      [0.2, 0.9],
    ];
    for (const [fx, fy] of spots) {
      await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
      const open = await root(page).getAttribute('data-fullscreen');
      if (open) break;
    }
    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    await page.goBack();
    await expect(root(page)).not.toHaveAttribute('data-fullscreen', 'true');
    await expect(trigger(page)).toBeFocused();
    expect(page.url()).toBe(url);
    // closing with the button leaves no stray history entry behind
    const len = await page.evaluate(() => history.length);
    await trigger(page).click();
    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    await trigger(page).click();
    await expect(root(page)).not.toHaveAttribute('data-fullscreen', 'true');
    await expect.poll(() => page.evaluate(() => history.length)).toBeLessThanOrEqual(len + 1);
    expect(page.url()).toBe(url);
  });

  test('landscape fills the screen; portrait recomposes instead of squishing', async ({ page }) => {
    await noNativeFullscreen(page);
    await page.setViewportSize({ width: 1000, height: 640 });
    await openGarden(page);
    await trigger(page).click();
    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    await expect(root(page)).toHaveAttribute('data-layout', 'landscape');
    const canvases = await root(page).locator('canvas').count();

    const inside = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-garden-root]')!.getBoundingClientRect();
        const out: string[] = [];
        document
          .querySelectorAll('[data-garden-root] .zg-stone, [data-garden-root] .zg-label')
          .forEach((el) => {
            const b = el.getBoundingClientRect();
            if (
              b.left < r.left - 1 ||
              b.right > r.right + 1 ||
              b.top < r.top - 1 ||
              b.bottom > r.bottom + 1
            )
              out.push((el as HTMLElement).className + ' ' + (el.textContent ?? ''));
          });
        const gl = document.querySelector(
          '[data-garden-root] canvas.zg-gl, [data-garden-root] canvas.zg-cpu'
        );
        return { out, w: gl?.getBoundingClientRect().width, h: gl?.getBoundingClientRect().height };
      });

    // rotate to portrait, as a phone does
    await page.setViewportSize({ width: 400, height: 860 });
    await expect(root(page)).toHaveAttribute('data-layout', 'portrait', { timeout: 10_000 });
    await expect.poll(async () => Math.round((await inside()).h ?? 0)).toBe(860);
    let st = await inside();
    expect(Math.round(st.w!)).toBe(400);
    expect(st.out, 'stones and names stay on screen in portrait').toEqual([]);
    // the stones really moved top to bottom: Kafka sits lower than Payments
    const ys = await page.evaluate(() => {
      const pos = (id: string) =>
        document
          .querySelector(`[data-garden-root] button[aria-describedby$="-note-${id}"]`)!
          .getBoundingClientRect().y;
      return { pay: pos('pay'), kafka: pos('kafka'), mongo: pos('mongo') };
    });
    expect(ys.kafka).toBeGreaterThan(ys.pay + 100);
    expect(ys.mongo).toBeGreaterThan(ys.kafka + 100);

    // and back to landscape
    await page.setViewportSize({ width: 860, height: 400 });
    await expect(root(page)).toHaveAttribute('data-layout', 'landscape', { timeout: 10_000 });
    await expect.poll(async () => Math.round((await inside()).h ?? 0)).toBe(400);
    st = await inside();
    expect(st.out, 'stones and names stay on screen in landscape').toEqual([]);
    // no canvases pile up across layouts
    expect(await root(page).locator('canvas').count()).toBe(canvases);

    await page.keyboard.press('Escape');
    await expect(root(page)).not.toHaveAttribute('data-fullscreen', 'true');
    expect(await root(page).locator('canvas').count()).toBe(canvases);
  });

  test('the native Fullscreen API is used where it exists, and Escape leaves both', async ({
    page,
  }) => {
    await openGarden(page);
    const hasApi = await page.evaluate(() => !!document.fullscreenEnabled);
    await trigger(page).click();
    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    if (hasApi) {
      await expect
        .poll(() =>
          page.evaluate(() => document.fullscreenElement?.matches('[data-garden-root]') ?? false)
        )
        .toBe(true);
    }
    // leave the way a user does: the browser's own exit, then ours follows
    if (hasApi) await page.evaluate(() => document.exitFullscreen());
    else await page.keyboard.press('Escape');
    await expect(root(page)).not.toHaveAttribute('data-fullscreen', 'true');
    await expect(page.locator('html')).not.toHaveClass(/zg-lock/);
    await expect(trigger(page)).toBeFocused();
  });

  test('the full-screen and CPU-terrain code load only on demand', async ({ page }) => {
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    // software GL (CI) would take the CPU path; this test is about the GL path
    await page.addInitScript(() => {
      (window as unknown as { __ZG_FORCE_GL__: boolean }).__ZG_FORCE_GL__ = true;
    });
    await openGarden(page);
    await expect(root(page)).toHaveAttribute('data-terrain', 'webgl2');
    const has = (re: RegExp) => urls.some((u) => re.test(u));
    // the garden itself is lazy; its full-screen controller and the no-WebGL2 terrain are not
    // fetched until they are needed
    expect(has(/zen-garden(?!-fullscreen)[^/]*\.js/)).toBe(true);
    expect(has(/zen-garden-fullscreen/)).toBe(false);
    expect(has(/zen-terrain-cpu/)).toBe(false);
    await trigger(page).click();
    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    expect(has(/zen-garden-fullscreen/)).toBe(true);
    expect(has(/zen-terrain-cpu/)).toBe(false);
  });

  test('old browsers: no Fullscreen API and no WebGL2 still work, without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => {
      for (const k of ['requestFullscreen', 'webkitRequestFullscreen'])
        Object.defineProperty(Element.prototype, k, { value: undefined, configurable: true });
      for (const k of ['fullscreenEnabled', 'webkitFullscreenEnabled'])
        Object.defineProperty(document, k, { value: false, configurable: true });
      const get = HTMLCanvasElement.prototype.getContext;
      // @ts-expect-error narrowing the overloads is not needed for this stub
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        if (type === 'webgl2') return null;
        return get.call(this, type, ...rest);
      };
    });
    await openGarden(page);
    await expect(root(page)).toHaveAttribute('data-terrain', '2d');
    await expect(page.locator('[data-garden-root] canvas.zg-cpu')).toHaveCount(1);
    await trigger(page).click();
    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    await expect.poll(async () => (await rect(page)).h).toBe(page.viewportSize()!.height);
    await page.keyboard.press('Escape');
    await expect(root(page)).not.toHaveAttribute('data-fullscreen', 'true');
    await expect(trigger(page)).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('reduced motion: full screen still draws a still frame, in Japanese too', async ({
    page,
  }) => {
    await noNativeFullscreen(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGarden(page, '/ja/');
    await expect(trigger(page)).toHaveAttribute('aria-label', '庭を全画面で開きます');
    await trigger(page).click();
    await expect(root(page)).toHaveAttribute('data-fullscreen', 'true');
    await expect(trigger(page)).toHaveAttribute('aria-label', '全画面を閉じます');
    await expect(page.locator('#garden-status')).toContainText('全画面');
    const vp = page.viewportSize()!;
    // painted at the new size: the layers are as large as the screen
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const c = document.querySelector<HTMLCanvasElement>(
            '[data-garden-root] canvas.zg-gl, [data-garden-root] canvas.zg-cpu'
          );
          return c ? Math.round(c.getBoundingClientRect().height) : 0;
        })
      )
      .toBe(vp.height);
    await page.keyboard.press('Escape');
    await expect(trigger(page)).toBeFocused();
    await expect(trigger(page)).toHaveAttribute('aria-label', '庭を全画面で開きます');
  });
});
