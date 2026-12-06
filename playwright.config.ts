import { defineConfig, devices } from '@playwright/test';

const viewports = [
  { name: 'phone-360', width: 360, height: 740, mobile: true },
  { name: 'phone-390', width: 390, height: 844, mobile: true },
  { name: 'tablet-768', width: 768, height: 1024, mobile: true },
  { name: 'tablet-1024', width: 1024, height: 768, mobile: false },
  { name: 'desktop-1440', width: 1440, height: 900, mobile: false },
] as const;

export default defineConfig({
  testDir: './tests/e2e',
  // Per-test budget. The slowest legitimate tests (garden season switcher, long scroll tours) take
  // ~25 s on a 2-worker CI runner, so 45 s leaves headroom but a stuck test fails fast.
  timeout: process.env.CI ? 45_000 : 60_000,
  // Hard ceiling for the whole run on CI (the suite takes ~15-20 min on a hosted runner), so a hang
  // can never again burn over an hour: Playwright stops, reports what it has, and the job fails.
  globalTimeout: process.env.CI ? 35 * 60_000 : undefined,
  // A systemic break (as on 2026-12-05: 23 failures x 2 attempts x 60 s) fails fast instead of
  // grinding through every project.
  maxFailures: process.env.CI ? 10 : undefined,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:4321',
    trace: 'retain-on-failure',
    // A single stuck action (click, key press, evaluate) fails in 30 s instead of waiting out the
    // whole test timeout; generous enough for a starved shared runner.
    actionTimeout: 30_000,
    navigationTimeout: 30_000,
    // Optional: reuse a locally installed Chromium instead of downloading one
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : undefined,
  },
  projects: viewports.flatMap((vp) =>
    (['light', 'dark'] as const).map((colorScheme) => ({
      name: `${vp.name}-${colorScheme}`,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.mobile,
        isMobile: vp.mobile,
        colorScheme,
      },
    }))
  ),
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'npm run preview -- --port 4321',
        url: 'http://localhost:4321',
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
