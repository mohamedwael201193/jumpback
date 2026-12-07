// Vitest runs ONLY the unit regression tests in src/.
// The Playwright E2E spec in e2e/ is run by `playwright test` (npm run
// test:e2e) against the built prototype — vitest must never collect it:
// its `test.describe()` calls are Playwright's, not vitest's, and collecting
// the file fails the suite before the E2E step ever runs.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
