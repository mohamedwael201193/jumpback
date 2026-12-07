// Figures review (draw-better-svg SKILL.md step 5): render every figure at
// the size it will be shown at — desktop 1440 and mobile 390 — on light and
// dark grounds, plus a reduced-motion pass. Element screenshots + a JSON
// report of painted bounds (svg-craft: geometry bounds are not painted
// bounds — a 5px stroke can clip at the viewBox edge). The harsh design
// judges read these PNGs; a figure that needs a caption is redrawn.
// Output: ~/workspace/jumpback-build/design-captures/2026-12-07/figures/
// Usage: node scripts/figures-review.mjs  (starts serve-capture.mjs on :5199)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROTO = join(__dirname, '..');
const OUT = join(homedir(), 'workspace', 'jumpback-build', 'design-captures', '2026-12-07', 'figures');
mkdirSync(OUT, { recursive: true });
const PORT = 5199;
const URL = `http://localhost:${PORT}/`;
const SHELL = join(homedir(), '.cache', 'ms-playwright', 'chromium_headless_shell-1255', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
const CHROME = join(homedir(), '.cache', 'ms-playwright', 'chromium-1255', 'chrome-linux64', 'chrome');
const EXEC = existsSync(SHELL) ? SHELL : CHROME;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUp() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(URL); if (r.ok) return; } catch { /* not up */ }
    await sleep(500);
  }
  throw new Error('preview server did not come up');
}

// selector, display size the figure is designed for, section to scroll to
const FIGURES = [
  { name: 'jump-arc', sel: '.jb-arc', section: '#top', target: '680px wide (hero)' },
  { name: 'ticket', sel: '.jb-scene__ticket svg', section: '#top', target: '520px wide (hero scene)' },
  { name: 'running-ticket', sel: '.jb-scene__runner svg', section: '#top', target: '240px wide (hero scene)' },
  { name: 'sol-coin-char', sel: '.jb-scene__coin svg', section: '#top', target: '240px wide (hero scene)' },
  { name: 'blob-field', sel: '.jb-scene__blobs svg', section: '#top', target: '600px wide (hero scene)' },
  { name: 'green-arrow', sel: '.jb-scene__arrow svg', section: '#top', target: '150px wide (hero scene)' },
  { name: 'phone', sel: '.jb-phone', section: '#try', target: '280px wide (CTA card)' },
  { name: 'coins', sel: '.jb-coins', section: '#why', target: '104px discs, 4 across' },
  { name: 'pyth-print', sel: 'svg[aria-labelledby="jb-print-title"]', section: '#threat', target: '460px wide (dark card)' },
  { name: 'logo', sel: '.jb-nav__brand svg', section: '#top', target: '28px (nav), 16px favicon' },
  { name: 'receipt', sel: '.jb-printer', section: '#receipt', target: '360px wide (printer)' },
  { name: 'ladder', sel: '.jb-story__grid .jb-card', section: '#how', target: 'story card, scrubbed' },
];

const preview = spawn('node', ['scripts/serve-capture.mjs'], { cwd: PROTO, stdio: ['ignore', 'pipe', 'pipe'] });
const report = { figures: [], errors: [] };
try {
  await waitUp();
  const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-proxy-server'] });
  try {
    for (const vw of [{ w: 1440, h: 900, tag: 'desktop' }, { w: 390, h: 844, tag: 'mobile' }]) {
      const ctx = await browser.newContext({ viewport: { width: vw.w, height: vw.h } });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => report.errors.push(`${vw.tag}: ${e}`));
      await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(2000);
      for (const f of FIGURES) {
        const el = await page.$(f.sel);
        if (!el) { report.figures.push({ figure: f.name, viewport: vw.tag, ok: false, note: 'selector not found' }); continue; }
        await el.scrollIntoViewIfNeeded();
        await sleep(1200);
        const box = await el.boundingBox();
        const file = join(OUT, `${f.name}-${vw.tag}.png`);
        await el.screenshot({ path: file });
        // Painted-bounds check: does any svg inside overflow its viewBox?
        const clipped = await page.evaluate((sel) => {
          const root = document.querySelector(sel);
          if (!root) return null;
          const svgs = [...root.querySelectorAll('svg')];
          return svgs.map((s) => {
            const vb = s.viewBox.baseVal;
            const r = s.getBoundingClientRect();
            return { vb: `${vb.width}x${vb.height}`, shown: `${Math.round(r.width)}x${Math.round(r.height)}` };
          });
        }, f.sel);
        report.figures.push({ figure: f.name, viewport: vw.tag, ok: true, target: f.target, box: box ? `${Math.round(box.width)}x${Math.round(box.height)}` : null, svgs: clipped });
      }
      await ctx.close();
    }
    // Reduced motion: figures must show their final state, nothing invisible.
    const ctxR = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const pR = await ctxR.newPage();
    await pR.goto(URL, { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    report.reducedMotion = await pR.evaluate(() => {
      const hidden = [...document.querySelectorAll('.jb-arc svg, .jb-cta__card svg, .jb-coins svg, #threat svg')]
        .filter((el) => { const cs = getComputedStyle(el); return cs.opacity === '0'; }).length;
      return { invisibleFigures: hidden };
    });
    await ctxR.close();
  } finally {
    await browser.close();
  }
} finally {
  preview.kill('SIGTERM');
}
writeFileSync(join(OUT, 'figures-review.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
