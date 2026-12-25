import { defineConfig } from '@playwright/test';

// The app is a phone app. Every test runs at the width it ships at.
const VIEWPORT = { width: 390, height: 844 };

const use = {
  baseURL: 'http://127.0.0.1:8811',
  viewport: VIEWPORT,
  screenshot: 'only-on-failure',
  trace: 'retain-on-failure',
  actionTimeout: 15000,
};

// Local runs use the machine's Chrome; CI installs Playwright's own Chromium.
if (process.env.PW_CHANNEL) use.channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.js',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['./reporters/atlas-reporter.js'],
  ],
  use,
  webServer: {
    command: 'node tools/serve.mjs',
    url: 'http://127.0.0.1:8811/index.html',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
