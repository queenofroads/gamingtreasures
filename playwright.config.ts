import { defineConfig } from '@playwright/test';
import { FAKE_COFFEE_SETUP, HARNESS, PLAIN, WITH_COFFEE } from './tests/e2e/servers';

// The built site, so Astro's dev toolbar never takes part. --ignore-lock keeps the
// server in the foreground, where Playwright can stop it, even when an agent runs it.
function serve(url: string, build: string, options: string, env: Record<string, string> = {}) {
  return {
    command: `${build} ${options} && npx astro preview ${options} --port ${new URL(url).port} --ignore-lock`,
    url,
    timeout: 120_000,
    env: { ASTRO_TELEMETRY_DISABLED: '1', ...env },
  };
}

// The coffee-test mode takes the coffee setup from TEST_COFFEE_SETUP, so the tests do
// not depend on the real one. Its builds stay out of dist/, the folder that goes online.
const site = (url: string, folder: string, setup: string) =>
  serve(url, 'npm run build -- --mode coffee-test', `--outDir node_modules/.e2e/${folder}`, {
    TEST_COFFEE_SETUP: setup,
  });

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: PLAIN, browserName: 'chromium', trace: 'off' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } },
  ],
  webServer: [
    site(PLAIN, 'plain', ''),
    site(WITH_COFFEE, 'coffee', JSON.stringify(FAKE_COFFEE_SETUP)),
    // Shared table parts that no finished game uses yet: see tests/harness.
    serve(HARNESS, 'npx astro build', '--config tests/harness/astro.config.mjs'),
  ],
});
