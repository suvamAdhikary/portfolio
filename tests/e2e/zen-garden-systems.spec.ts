import { test, expect, type Page } from '@playwright/test';

/** Scroll the garden into view, wait until it is live, and record every live-region message. */
async function openGarden(page: Page, path: string) {
  await page.goto(path);
  await page.locator('#garden').scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    document.querySelector('#garden')!.scrollIntoView({ block: 'center', behavior: 'auto' })
  );
  await expect(page.locator('#garden')).toHaveAttribute('data-ready', 'true', {
    timeout: 30_000,
  });
  await page.evaluate(() => {
    const el = document.querySelector('#garden-status')!;
    const w = window as unknown as { said: string[] };
    w.said = [];
    new MutationObserver(() => w.said.push(el.textContent ?? '')).observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
}

/** Wait until the live region has announced a message matching `re`. */
async function announced(page: Page, re: RegExp, timeout = 12_000) {
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { said: string[] }).said), { timeout })
    .toContainEqual(expect.stringMatching(re));
}

interface Sim {
  stored: number;
  unique: number;
  dupes: number;
  fedN: number;
  fedLegs: number[];
  reads: number[][];
  queued: number[];
}
/** Read-only snapshot of the garden's simulation (counts from the simulation only). */
const sim = (page: Page) =>
  page.evaluate(() =>
    (document.querySelector('[data-garden-root]') as unknown as { zgSim: () => Sim }).zgSim()
  );

const chip = (page: Page, i: number) => page.locator('#garden .zg-label').nth(i).locator('.zg-st');
const label = (page: Page, i: number) => page.locator('#garden .zg-label').nth(i);

async function breakStone(page: Page, name: string) {
  await page.getByRole('button', { name }).focus();
  await page.keyboard.press('f');
}

async function noLabelOverlap(page: Page) {
  const boxes = await page
    .locator('#garden .zg-label')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      expect(overlap, `labels ${i} and ${j} overlap`).toBe(false);
    }
}

test.describe('zen garden systems', () => {
  test.describe.configure({ timeout: 60_000 });
  test('Kafka partitions keep order, and a consumer group shares them', async ({ page }) => {
    await openGarden(page, '/');
    for (const name of ['Payments: add load', 'GraphQL gateway: add load'])
      for (let i = 0; i < 2; i++) await page.getByRole('button', { name }).press('Enter');
    await expect
      .poll(async () => new Set((await sim(page)).reads.map((r) => r[0])).size, { timeout: 30_000 })
      .toBe(3);
    const { reads } = await sim(page);
    for (let p = 0; p < 3; p++) {
      const offs = reads.filter((r) => r[0] === p).map((r) => r[1]);
      // order is kept inside each partition: offsets are read strictly in sequence
      expect(offs.length).toBeGreaterThan(0);
      offs.forEach((o, i) => expect(o).toBe(offs[0] + i));
    }
    // consumer 0 owns partitions 0 and 1, consumer 1 owns partition 2
    for (const [p, , c] of reads) expect(c).toBe(p < 2 ? 0 : 1);
    expect(new Set(reads.map((r) => r[2])).size).toBe(2);
  });

  test('GraphQL federation joins its subgraphs before an event leaves', async ({ page }) => {
    await openGarden(page, '/');
    const before = (await sim(page)).fedN;
    await page.getByRole('button', { name: 'GraphQL gateway: add load' }).press('Enter');
    await expect.poll(async () => (await sim(page)).fedLegs, { timeout: 10_000 }).toContainEqual(3);
    await expect
      .poll(async () => (await sim(page)).fedN, { timeout: 15_000 })
      .toBeGreaterThan(before + 2);
    await expect(page.locator('#garden-hint-note-gql')).toHaveText(
      /^Federation: asks 3 subgraphs and joins their answers\. In this garden: \d+ joined\.$/
    );
  });

  test('MongoDB writes are idempotent: a retried event is saved once', async ({ page }) => {
    // a full outage, replay and redelivery takes a while on software GL
    test.setTimeout(120_000);
    await openGarden(page, '/');
    for (let i = 0; i < 3; i++)
      await page.getByRole('button', { name: 'Payments: add load' }).press('Enter');
    // break MongoDB while writes are in flight, so some acks are lost and retried
    await expect.poll(async () => (await sim(page)).stored, { timeout: 45_000 }).toBeGreaterThan(0);
    await breakStone(page, 'MongoDB: add load');
    await announced(page, /^MongoDB is back\. Replaying \d+ parked events/, 30_000);
    await announced(
      page,
      /^A retried event reached MongoDB again\. Writes are idempotent, so it was saved only once\.$/,
      60_000
    );
    // the snapshot refreshes the note first, so both are read at the same instant
    const { s, note } = await page.evaluate(() => {
      const r = document.querySelector('[data-garden-root]') as unknown as { zgSim: () => Sim };
      const s = r.zgSim();
      return { s, note: document.querySelector('#garden-hint-note-mongo')!.textContent };
    });
    expect(s.dupes).toBeGreaterThan(0);
    // every saved count is a distinct event
    expect(s.stored).toBe(s.unique);
    // the tooltip and the simulation agree
    expect(note).toBe(
      `Idempotent writes. In this garden: ${s.stored} saved, duplicates ignored: ${s.dupes}.`
    );
  });

  test('Japanese: MongoDB says a retried write was saved once', async ({ page }) => {
    // a full outage, replay and redelivery takes a while on software GL
    test.setTimeout(120_000);
    await openGarden(page, '/ja/');
    for (let i = 0; i < 3; i++)
      await page.getByRole('button', { name: '決済：負荷を追加' }).press('Enter');
    await expect.poll(async () => (await sim(page)).stored, { timeout: 45_000 }).toBeGreaterThan(0);
    await breakStone(page, 'MongoDB：負荷を追加');
    await announced(
      page,
      /^再送されたイベントが MongoDB にもう一度届きました。書き込みは冪等なので、保存は一度だけです。$/,
      60_000
    );
  });

  test('English: producers retry with backoff while Kafka is down', async ({ page }) => {
    await openGarden(page, '/');
    await breakStone(page, 'Event pipeline (Kafka): add load');
    await expect(page.locator('#garden-status')).toContainText('retry with backoff');
    await expect(chip(page, 0)).toHaveText(/^retry \d+$/);
    await expect(chip(page, 1)).toHaveText(/^retry \d+$/);
    await expect(label(page, 0)).toHaveClass(/zg-warn/);
    await expect(chip(page, 2)).toHaveText('down');
    // Kafka comes back: retries stop and the chips clear
    await announced(page, /^Kafka is back\b|Kafka back/i);
    await expect(chip(page, 0)).toHaveText('', { timeout: 10_000 });
  });

  test('English: consumer lag builds and backpressure slows the producers', async ({ page }) => {
    await openGarden(page, '/');
    for (const name of ['Payments: add load', 'GraphQL gateway: add load', 'Payments: add load'])
      for (let i = 0; i < 3; i++) {
        await page.getByRole('button', { name }).focus();
        await page.keyboard.press('Enter');
      }
    await breakStone(page, 'Consumers: add load');
    await announced(page, /^Consumer lag is building\./);
    await announced(page, /Backpressure: Payments and GraphQL slow down\.$/);
    await expect(chip(page, 0)).toHaveText('throttled');
    await expect(chip(page, 1)).toHaveText('throttled');
    await expect(label(page, 2)).toHaveClass(/zg-warn/);
    await noLabelOverlap(page);
    // After the consumers recover they show the lag they are working through, then catch up
    await announced(page, /^The buffer has room again\./, 30_000);
    await announced(page, /^Consumers caught up\./, 30_000);
    await expect(chip(page, 0)).toHaveText('');
  });

  test('Japanese: events go to the dead-letter queue and are replayed', async ({ page }) => {
    await openGarden(page, '/ja/');
    const dlq = page.getByRole('button', { name: 'デッドレターキュー：退避したイベントを再処理' });
    const bb = (await dlq.boundingBox())!;
    expect(bb.width).toBeGreaterThanOrEqual(44);
    expect(bb.height).toBeGreaterThanOrEqual(44);
    await expect(label(page, 5).locator('b')).toHaveText('DLQ');

    // Nothing parked yet
    await dlq.press('Enter');
    await expect(page.locator('#garden-status')).toHaveText('デッドレターキューは空です。');

    await breakStone(page, 'MongoDB：負荷を追加');
    // Replay is refused while MongoDB is still down
    await dlq.press('Enter');
    await expect(page.locator('#garden-status')).toHaveText(
      'MongoDB の障害が続いているため、退避したイベントはデッドレターキューで待機しています。'
    );
    await expect(chip(page, 3)).toHaveText('再試行中');
    await announced(page, /デッドレターキューに退避されます。$/);
    await expect(chip(page, 5)).toHaveText(/^(退避 \d+件|再処理中)$/, { timeout: 8_000 });
    // MongoDB recovers: parked events are replayed and the basin empties
    await announced(page, /^MongoDB が復旧しました。デッドレターキューから\d+件/, 15_000);
    await expect(chip(page, 5)).toHaveText('', { timeout: 15_000 });
  });

  test('reduced motion: the still frame shows the dead-letter queue', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGarden(page, '/');
    await breakStone(page, 'MongoDB: add load');
    await expect(page.locator('#garden-status')).toHaveText(
      'MongoDB is still unavailable. After several retries, events are parked in the dead-letter queue.'
    );
    await expect(chip(page, 5)).toHaveText(/^\d+ parked$/);
    await expect(chip(page, 3)).toHaveText('retrying');
    // Recovery replays the parked events without animation
    await expect(page.locator('#garden-status')).toHaveText(
      /^MongoDB is back\. Replaying \d+ parked events from the dead-letter queue\.$/,
      { timeout: 8_000 }
    );
    await expect(chip(page, 5)).toHaveText('', { timeout: 8_000 });
  });

  test('mobile Japanese: system labels stay clear of each other', async ({ browser }, info) => {
    // builds its own phone context, so one project is enough
    test.skip(info.project.name !== 'desktop-1440-light');
    const ctx = await browser.newContext({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    await openGarden(page, '/ja/');
    await breakStone(page, 'MongoDB：負荷を追加');
    await expect(chip(page, 5)).toHaveText(/^(退避 \d+件|再処理中)$/, { timeout: 30_000 });
    await noLabelOverlap(page);
    const bb = (await page
      .getByRole('button', { name: 'デッドレターキュー：退避したイベントを再処理' })
      .boundingBox())!;
    expect(Math.min(bb.width, bb.height)).toBeGreaterThanOrEqual(44);
    await ctx.close();
  });

  test('English: a down consumer parks events in the dead-letter queue, then replays', async ({
    page,
  }) => {
    await openGarden(page, '/');
    const dlq = page.getByRole('button', { name: 'Dead-letter queue: replay parked events' });
    await breakStone(page, 'Consumers: add load');
    await expect(page.locator('#garden-status')).toContainText('Kafka buffers events');
    await expect(chip(page, 3)).toHaveText('down');
    // Replay is refused while the consumer is still down (same pattern as MongoDB)
    await dlq.press('Enter');
    // read from the recorded announcements: the next status can land before a slow poll
    await announced(
      page,
      /^The consumers are still down, so parked events stay in the dead-letter queue\.$/
    );
    await announced(
      page,
      /^The consumers are still down\. After several retries, events that cannot be consumed are parked in the dead-letter queue\.$/
    );
    await expect(chip(page, 5)).toHaveText(/^\d+ parked$/, { timeout: 8_000 });
    await expect(label(page, 5)).toHaveClass(/zg-warn/);
    // Consumer recovers: parked events are replayed and the basin empties
    await announced(
      page,
      /^The consumers are back\. Replaying \d+ parked events from the dead-letter queue\.$/,
      15_000
    );
    await expect(chip(page, 5)).toHaveText('', { timeout: 15_000 });
  });

  test('Japanese: a down consumer parks events, and the basin explains why', async ({ page }) => {
    await openGarden(page, '/ja/');
    const dlq = page.getByRole('button', { name: 'デッドレターキュー：退避したイベントを再処理' });
    await breakStone(page, 'コンシューマー：負荷を追加');
    await dlq.press('Enter');
    await announced(
      page,
      /^コンシューマーの障害が続いているため、退避したイベントはデッドレターキューで待機しています。$/
    );
    await announced(page, /受け取れないイベントは、デッドレターキューに退避されます。$/);
    await expect(chip(page, 5)).toHaveText(/^(退避 \d+件|再処理中)$/, { timeout: 8_000 });
    await announced(page, /^コンシューマーが復旧しました。デッドレターキューから\d+件/, 15_000);
    await expect(chip(page, 5)).toHaveText('', { timeout: 15_000 });
  });

  test('reduced motion: a down consumer still shows parked events', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGarden(page, '/');
    await breakStone(page, 'Consumers: add load');
    await expect(page.locator('#garden-status')).toHaveText(
      'The consumers are still down. After several retries, events that cannot be consumed are parked in the dead-letter queue.'
    );
    await expect(chip(page, 5)).toHaveText(/^\d+ parked$/);
    await expect(chip(page, 3)).toHaveText('down');
    await expect(page.locator('#garden-status')).toHaveText(
      /^The consumers are back\. Replaying \d+ parked events from the dead-letter queue\.$/,
      { timeout: 8_000 }
    );
    await expect(chip(page, 5)).toHaveText('', { timeout: 8_000 });
  });
});
