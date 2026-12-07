// E2E: hero, routes, overflow, console errors — all against the built
// prototype (vite preview on :5199, see playwright.config.ts). Devnet data
// only; every assertion reads the real rendered page, nothing is mocked.
import { test, expect, type Page } from '@playwright/test';

// Every route the history-API router serves (App.tsx), with its H1.
const ROUTES = [
  { path: '/', h1: 'Jumpback' },
  { path: '/app', h1: 'Overview' },
  { path: '/ticket/demo', h1: 'Ticket — the recorded demo ticket' },
  { path: '/verify', h1: "Verify — don't take our word for it" },
  { path: '/how', h1: 'How it works — the math, the limits, the failures' },
] as const;

async function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

test.describe('hero', () => {
  for (const { width, height } of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`renders H1 + both CTAs in the first viewport at ${width}x${height}`, async ({
      page,
    }) => {
      const errors = await collectErrors(page);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await page.waitForLoadState('load');
      await page.waitForTimeout(3000); // hero + chart animations settle

      const h1 = page.getByRole('heading', { name: 'Jumpback', level: 1 }).first();
      await expect(h1).toBeVisible();
      const h1Box = await h1.boundingBox();
      expect(h1Box, 'H1 must have a box').not.toBeNull();
      expect(h1Box!.y + h1Box!.height).toBeLessThanOrEqual(height);

      for (const cta of ['Buy a ticket', 'See how it works']) {
        // Scoped to the hero: the nav and the footer carry their own
        // "Buy a ticket" links — only the hero CTAs count here.
        const link = page
          .locator('.jb-hero__ctas')
          .getByRole('link', { name: cta })
          .first();
        await expect(link).toBeVisible();
        const box = await link.boundingBox();
        expect(box, `${cta} must have a box`).not.toBeNull();
        expect(box!.y + box!.height).toBeLessThanOrEqual(height);
      }
      expect(errors, 'no console/page errors on hero load').toEqual([]);
    });
  }
});

test.describe('routes', () => {
  for (const { path, h1 } of ROUTES) {
    test(`${path} navigates and renders its H1`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      await page.waitForLoadState('load');
      await expect(
        page.getByRole('heading', { name: h1, level: 1 }).first(),
      ).toBeVisible();
    });
  }

  test('hero CTA navigates to /app in the SPA (no full reload)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.waitForLoadState('load');
    await page.getByRole('link', { name: 'Buy a ticket' }).first().click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(
      page.getByRole('heading', { name: 'Overview', level: 1 }),
    ).toBeVisible();
  });
});

test.describe('no horizontal overflow', () => {
  for (const width of [390, 820, 1440]) {
    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await page.waitForLoadState('load');
      await page.waitForTimeout(2000);
      const overflow = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(overflow.doc).toBeLessThanOrEqual(overflow.inner + 1);
      expect(overflow.body).toBeLessThanOrEqual(overflow.inner + 1);
    });
  }
});

test.describe('console errors', () => {
  test('no console errors or page errors on load (/, /app)', async ({ page }) => {
    const errors = await collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const path of ['/', '/app']) {
      await page.goto(path);
      await page.waitForLoadState('load');
      await page.waitForTimeout(3000);
    }
    expect(errors).toEqual([]);
  });
});
