// Playwright E2E for the Jumpback design prototype (fix round 2, F-11).
// Runs against the BUILT prototype served by the repo's own capture server
// (scripts/serve-capture.mjs — dist/ + SPA fallback + /rpc proxy, the same
// server the capture scripts use in CI) — never against `vite dev`, never
// against a mock: every assertion reads the real built bundle.
// NOTE: `vite preview` was tried first and never answered Playwright's
// readiness probe in CI (120s timeout), so the proven capture server is used.
// Usage: npm run test:e2e   (CI runs it as its own step after the build)
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5199',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node scripts/serve-capture.mjs',
    url: 'http://127.0.0.1:5199/',
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
