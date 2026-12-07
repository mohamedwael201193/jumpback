// Capture the prototype: desktop 1440x900 + mobile 390x844 scroll videos
// (Playwright recordVideo -> ffmpeg mp4, crf 18, yuv420p, +faststart) and key
// section stills. Adapted from the design skill checklists.md §4; every path
// is under the workspace — never /tmp.
// Output: ~/workspace/jumpback-build/design-captures/2026-12-07/
// Usage: node scripts/capture.mjs  (starts vite preview on :5199 itself)
import { chromium } from 'playwright-core';
import { spawn, execFile } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROTO = join(__dirname, '..');
const OUT = process.env.CAPTURE_OUT || join(homedir(), 'workspace', 'jumpback-build', 'design-captures', '2026-12-07');
mkdirSync(OUT, { recursive: true });
const PORT = 5199;
const URL = `http://localhost:${PORT}/`;
// CI: the Playwright chromium revision differs per playwright-core version —
// resolve the executable dynamically from the install cache (local 1255
// paths stay as fallback).
function resolveChromium() {
  const cache = join(homedir(), '.cache', 'ms-playwright');
  let entries = [];
  try { entries = readdirSync(cache); } catch { /* no cache */ }
  const shell = entries.filter((d) => d.startsWith('chromium_headless_shell-')).sort().at(-1);
  if (shell) {
    const p = join(cache, shell, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
    if (existsSync(p)) return p;
  }
  const chrome = entries.filter((d) => d.startsWith('chromium-')).sort().at(-1);
  if (chrome) {
    const p = join(cache, chrome, 'chrome-linux64', 'chrome');
    if (existsSync(p)) return p;
  }
  const SHELL = join(cache, 'chromium_headless_shell-1255', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  const CHROME = join(cache, 'chromium-1255', 'chrome-linux64', 'chrome');
  return existsSync(SHELL) ? SHELL : CHROME;
}
const EXEC = resolveChromium();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUp() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  throw new Error('preview server did not come up');
}

function ffmpegWebmToMp4(webm, mp4) {
  return new Promise((resolve, reject) => {
    execFile('ffmpeg', ['-y', '-i', webm, '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4],
      (err, _stdout, stderr) => (err ? reject(new Error(`ffmpeg failed: ${err.message || err} :: ${String(stderr).slice(-500)}`)) : resolve()));
  });
}

// Fullpage capture (P0-7, B3 fix round 2) — sliced + stitched, static mode.
//
// Root cause, measured on the round-3 artifacts (not guessed): both the
// desktop and the mobile fullpage PNGs end content at exactly device row
// 16,383 — Chromium's 16,384px single-shot texture limit. The desktop
// fullpage (22,733px tall) is blank from y16,383; the mobile fullpage
// (81,904px) shows content only to device row 16,383, i.e. CSS y≈8,192.
// The page ground is paper (#f7f2e9), so the pure-white tail is unrendered
// surface, not empty page. The honesty judge's Reveal theory was wrong on
// its own terms (Reveal has a 2.5 s mount fallback — every Reveal is opaque
// long before the stitch), but static mode is still the right belt-and-
// braces: it settles every Reveal, the story, and the typewriter hashes
// before any slice is taken.
//
// Method: a FRESH context at the same viewport but deviceScaleFactor 1 and
// isMobile false (the mobile fullpage was 81,904px = 2x the 40,952px body
// height because DSF 2 doubles PNG pixels; DSF 1 makes the stitched PNG
// height EQUAL the CSS body height). Load ?static=1, hide the sticky nav
// (it would otherwise repeat in the document record — the section stills
// already prove it), slow-scroll once so everything has painted, scroll
// back to 0, then take one CDP captureBeyondViewport clip per viewport
// (each ≤900px tall, far under the texture limit) and vstack them with
// ffmpeg. Slices are document rects at scroll 0, so each piece of content
// appears exactly once at its flow position — the pinned story's sticky
// card renders once at the top of its pin track (its settled state in
// static mode), and the track's remaining scroll-room stays honest empty
// paper. Slice byte sizes are recorded: a ~5KB slice is blank white, a
// content slice is 50KB+ — the numbers, plus viewing the stitched tail,
// are the verification.
async function captureFullpage(browser, name, viewport) {
  const checks = {};
  const errors = [];
  const sliceDir = join(OUT, `${name}-fullpage-slices`);
  mkdirSync(sliceDir, { recursive: true });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(`${URL}?static=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('h1', { timeout: 15000 });
    await sleep(1500);
    await page.addStyleTag({ content: '.jb-nav{display:none!important} html{scroll-behavior:auto!important}' });
    const bodyH = await page.evaluate(() => document.documentElement.scrollHeight);
    const vh = await page.evaluate(() => window.innerHeight);
    for (let y = 0; y <= bodyH; y += 300) {
      await page.evaluate((yy) => window.scrollTo(0, yy), y);
      await sleep(120);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(400);
    const bodyH2 = await page.evaluate(() => document.documentElement.scrollHeight);
    checks.bodyScrollHeightStatic = bodyH2;
    checks.viewportHeight = vh;
    const cdp = await ctx.newCDPSession(page);
    const slices = [];
    const sliceBytes = [];
    let y0 = 0;
    let idx = 0;
    while (y0 < bodyH2) {
      const h = Math.min(vh, bodyH2 - y0);
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true,
        clip: { x: 0, y: y0, width: viewport.width, height: h, scale: 1 },
      });
      const buf = Buffer.from(shot.data, 'base64');
      const f = join(sliceDir, `slice-${String(idx).padStart(2, '0')}.png`);
      writeFileSync(f, buf);
      slices.push(f);
      sliceBytes.push(buf.length);
      y0 += h;
      idx += 1;
    }
    checks.sliceCount = slices.length;
    checks.minSliceBytes = Math.min(...sliceBytes);
    checks.sparseSlicesUnder10KB = sliceBytes.filter((b) => b < 10 * 1024).length;
    checks.sliceBytes = sliceBytes;
    const stitched = join(OUT, `${name}-fullpage.png`);
    await new Promise((resolve, reject) => {
      const args = [];
      for (const f of slices) args.push('-i', f);
      args.push('-filter_complex', `vstack=inputs=${slices.length}`, '-y', stitched);
      execFile('ffmpeg', args, (err, _stdout, stderr) => (err ? reject(new Error(`fullpage stitch failed: ${err.message || err} :: ${String(stderr).slice(-500)}`)) : resolve()));
    });
    const png = readFileSync(stitched);
    checks.fullpagePngWidth = png.readUInt32BE(16);
    checks.fullpagePngHeight = png.readUInt32BE(20);
    checks.fullpageMatchesBody = checks.fullpagePngHeight === bodyH2 && checks.fullpagePngWidth === viewport.width;
    rmSync(sliceDir, { recursive: true, force: true });
  } catch (e) {
    errors.push(`fullpage capture failed: ${e.message || e}`);
  } finally {
    await ctx.close();
  }
  return { checks, errors };
}

async function runOne(browser, name, viewport, mobile) {
  const videoDir = join(OUT, `${name}-video-tmp`);
  mkdirSync(videoDir, { recursive: true });
  const ctx = await browser.newContext({
    viewport, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    recordVideo: { dir: videoDir, size: viewport },
  });
  const page = await ctx.newPage();
  const errors = [];
  const failedReqs = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => failedReqs.push(`${r.url()} :: ${r.failure()?.errorText}`));

  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('h1', { timeout: 15000 });
  await sleep(1800); // first-paint shell gone, split-text rise done
  // The page polls the live price every 5 s, so networkidle never fires —
  // wait for the LIVE upgrade explicitly instead. NOTE: `.jb-tag--live`
  // alone is always present (6 static tags), so wait for the DATA-DRIVEN
  // one: the hero live SOL card's tag, which is RECORDED until the /rpc
  // read lands. Best effort (20 s); RECORDED fallback is valid and the
  // checks record whichever tag is present.
  await page.waitForFunction(() => document.querySelector('.jb-proofcard--live .jb-tag--live'), { timeout: 20000 }).catch(() => {});

  const report = { name, viewport, errors, failedReqs, checks: {} };
  // First-screen: exactly one h1, H1 + lead + CTAs inside the viewport, no h-overflow.
  report.checks = await page.evaluate(() => {
    const h1s = document.querySelectorAll('h1').length;
    const h1 = document.querySelector('h1')?.getBoundingClientRect();
    const ctas = document.querySelector('.jb-hero__ctas')?.getBoundingClientRect();
    const lead = document.querySelector('.jb-hero__lead')?.getBoundingClientRect();
    const vh = window.innerHeight;
    return {
      h1Count: h1s,
      h1VisibleFirstScreen: !!h1 && h1.top >= 0 && h1.bottom <= vh,
      leadVisibleFirstScreen: !!lead && lead.top >= 0 && lead.bottom <= vh,
      ctasVisibleFirstScreen: !!ctas && ctas.top >= 0 && ctas.bottom <= vh,
      horizontalOverflowPx: document.documentElement.scrollWidth - window.innerWidth,
      firstPaintGone: !document.getElementById('first-paint'),
      liveTagPresent: document.querySelectorAll('.jb-tag--live').length,
      bodyScrollHeight: document.documentElement.scrollHeight,
    };
  });
  await page.screenshot({ path: join(OUT, `${name}-hero.png`) });

  // Step-scroll the whole page (drives the pinned story scrub + reveals).
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= total; y += 500) {
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await sleep(280);
  }
  await sleep(600);

  // Section stills.
  for (const [sel, file] of [
    ['#how', `${name}-story.png`],
    ['#threat', `${name}-shatter.png`],
    ['#proof', `${name}-proof.png`],
    ['#receipt', `${name}-receipt.png`],
    ['#try', `${name}-cta.png`],
  ]) {
    const el = await page.$(sel);
    if (el) {
      await el.scrollIntoViewIfNeeded();
      await sleep(900);
      await page.screenshot({ path: join(OUT, file) });
    } else {
      report.errors.push(`missing section ${sel}`);
    }
  }

  // JumpArc still (B4 §4 — P1-6): the arc rendered in ZERO round-2 stills.
  // Target: #live .jb-arc ("The week, at a glance"). Scroll it into view,
  // wait >=1.5 s (ribbon outline draws 1.1 s, notches spring in 0.35–0.77 s,
  // settlement stamp at 0.9 s), then shoot the element itself.
  const arc = await page.$('#live .jb-arc');
  if (arc) {
    await arc.scrollIntoViewIfNeeded();
    await sleep(1600);
    await arc.screenshot({ path: join(OUT, `${name}-arc.png`) });
    report.checks.arcShot = true;
    report.checks.arcBox = await arc.boundingBox();
  } else {
    report.errors.push('missing #live .jb-arc (JumpArc still not shot)');
    report.checks.arcShot = false;
  }

  // Full-size story still (B4 §5 — P0-3 ladder lanes): the viewport
  // `${name}-story.png` above crops the section; the lane check needs the
  // whole #how element at full size, not a downscaled fullpage. Element
  // screenshots capture the full element height regardless of viewport.
  const how = await page.$('#how');
  if (how) {
    await how.screenshot({ path: join(OUT, `${name}-story-full.png`) });
    report.checks.storyFullShot = true;
  } else {
    report.errors.push('missing section #how (full-size story still not shot)');
    report.checks.storyFullShot = false;
  }

  // Rules Locked element still (B3 fix round 2 — P1-10): the mobile Rules
  // table's stacked cards with their inline labels ("Recomputed strike" /
  // "On-chain strike") sit below the proof section's fold, so no viewport
  // still ever showed them. Shoot the .jb-rules element itself at every
  // size — this still is the proof the stacked table renders with labels.
  const rules = await page.$('.jb-rules');
  if (rules) {
    await rules.scrollIntoViewIfNeeded();
    await sleep(900);
    await rules.screenshot({ path: join(OUT, `${name}-rules.png`) });
    report.checks.rulesShot = true;
  } else {
    report.errors.push('missing .jb-rules (Rules still not shot)');
    report.checks.rulesShot = false;
  }

  // Fullpage (P0-7, B3 fix round 2): sliced + stitched in ?static=1 mode —
  // see captureFullpage below. The old single-shot fullPage stitch went
  // blank past device row 16,383 at every size (Chromium's 16,384px
  // single-shot texture limit), and the mobile PNG was 81,904px tall, 2x
  // the 40,952px body height (deviceScaleFactor 2).
  const fp = await captureFullpage(browser, name, viewport);
  report.checks.bodyScrollHeightAfter = fp.checks.bodyScrollHeightStatic ?? null;
  Object.assign(report.checks, fp.checks);
  report.errors.push(...fp.errors);
  await ctx.close();
  const webm = readdirSync(videoDir).find((f) => f.endsWith('.webm'));
  if (webm) {
    const mp4 = join(OUT, `${name}-scroll.mp4`);
    await ffmpegWebmToMp4(join(videoDir, webm), mp4);
    rmSync(videoDir, { recursive: true, force: true });
    report.video = mp4;
  } else {
    report.errors.push('no video file recorded');
  }
  return report;
}

// Anchor-jump stills (Threat H2 — B5 scroll-margin fix): navigate to #threat
// via a real anchor jump at all three sizes and prove the H2
// ("One hole decides whether the ticket is fair.") is FULLY visible —
// inside the viewport and below the 64px sticky nav — not covered by it.
// scroll-margin-top (144px desktop / 160px mobile, tokens.css) does the
// offsetting; these stills are the proof it works.
async function captureAnchorJumps(browser) {
  const out = [];
  for (const [name, viewport, mobile] of [
    ['anchor-threat-desktop', { width: 1440, height: 900 }, false],
    ['anchor-threat-tablet', { width: 820, height: 900 }, false],
    ['anchor-threat-mobile', { width: 390, height: 844 }, true],
  ]) {
    const ctx = await browser.newContext({
      viewport, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${URL}#threat`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('#threat h2', { timeout: 15000 });
    await sleep(1200); // smooth-scroll + Reveal settle
    // N-15 (B3 fix round 2): the old stills caught #threat mid-reveal —
    // orange callout + "Depth:" line washed out. App.tsx now renders the
    // anchor target's Reveals opaque immediately, but the still must still
    // WAIT for settled opacity (every div under #threat computed opacity 1)
    // before shooting, and record it — never shoot on a bare timeout again.
    await page.waitForFunction(
      () => [...document.querySelectorAll('#threat div')].every((el) => getComputedStyle(el).opacity === '1'),
      { timeout: 5000 },
    ).catch(() => {});
    const checks = await page.evaluate(() => {
      const h2 = document.querySelector('#threat h2')?.getBoundingClientRect();
      const nav = document.querySelector('.jb-nav')?.getBoundingClientRect();
      const vh = window.innerHeight;
      const navBottom = nav ? nav.bottom : 64;
      const reveal = document.querySelector('#threat h2')?.closest('div');
      return {
        h2Text: document.querySelector('#threat h2')?.textContent?.trim() ?? null,
        h2Top: h2?.top ?? null,
        h2Bottom: h2?.bottom ?? null,
        viewportHeight: vh,
        navBottom,
        h2FullyVisible: !!h2 && h2.top >= navBottom && h2.bottom <= vh,
        threatRevealOpacity: reveal ? getComputedStyle(reveal).opacity : null,
        threatAllOpaque: [...document.querySelectorAll('#threat div')].every((el) => getComputedStyle(el).opacity === '1'),
      };
    });
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    await ctx.close();
    out.push({ name, checks, errors });
  }
  return out;
}

// Hero layout A (centred giant wordmark) is the alternate to test — capture
// its hero stills at both sizes so the judges can compare A vs B.
async function captureHeroA(browser) {
  const out = [];
  for (const [name, viewport, mobile] of [
    ['hero-a-desktop', { width: 1440, height: 900 }, false],
    ['hero-a-mobile', { width: 390, height: 844 }, true],
  ]) {
    const ctx = await browser.newContext({
      viewport, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${URL}?hero=a`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('h1', { timeout: 15000 });
    await sleep(1800);
    const checks = await page.evaluate(() => {
      const h1 = document.querySelector('h1')?.getBoundingClientRect();
      const ctas = document.querySelector('.jb-hero__ctas')?.getBoundingClientRect();
      const lead = document.querySelector('.jb-hero__lead')?.getBoundingClientRect();
      const vh = window.innerHeight;
      return {
        h1VisibleFirstScreen: !!h1 && h1.top >= 0 && h1.bottom <= vh,
        leadVisibleFirstScreen: !!lead && lead.top >= 0 && lead.bottom <= vh,
        ctasVisibleFirstScreen: !!ctas && ctas.top >= 0 && ctas.bottom <= vh,
        horizontalOverflowPx: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    await ctx.close();
    out.push({ name, checks, errors });
  }
  return out;
}

// Route stills (compliance F-01): /app, /ticket/demo, /verify, /how at
// desktop width — the routes must render real content, not a blank shell.
// /app is shot at mobile 390 too (route-app-mobile.png): the app shell,
// chart hero and buy panel are judged at both sizes.
async function captureRoutes(browser) {
  const out = [];
  for (const [name, path, viewport, mobile] of [
    ['route-app', '/app', { width: 1440, height: 900 }, false],
    ['route-app-mobile', '/app', { width: 390, height: 844 }, true],
    ['route-ticket', '/ticket/demo', { width: 1440, height: 900 }, false],
    ['route-verify', '/verify', { width: 1440, height: 900 }, false],
    ['route-how', '/how', { width: 1440, height: 900 }, false],
  ]) {
    const ctx = await browser.newContext({
      viewport, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${URL}${path.slice(1)}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('h1', { timeout: 15000 });
    await sleep(1800);
    const checks = await page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent?.trim() ?? null,
      horizontalOverflowPx: document.documentElement.scrollWidth - window.innerWidth,
      bodyScrollHeight: document.documentElement.scrollHeight,
    }));
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    await ctx.close();
    out.push({ name, path, checks, errors });
  }
  return out;
}

// Blob-variant hero stills (image brief §0c): the design judges pick the
// field from captures. The DEFAULT hero (diagonal-open, shot by runOne on
// desktop + mobile + tablet) is the user-picked open field; shoot only 'c'
// (calm sparse wave) as the alternate. USER REJECTION 2026-12-07 09:17 EET:
// dense tangled tube fields are banned — blob-field-b-dense was rejected and
// blob-field-a is the same dense family, so no 'a'/'b' variant is shot.
async function captureBlobVariants(browser) {
  const out = [];
  for (const blob of ['c']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${URL}?blob=${blob}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('h1', { timeout: 15000 });
    await sleep(1800);
    await page.screenshot({ path: join(OUT, `hero-blob-${blob}-desktop.png`) });
    await ctx.close();
    out.push({ name: `hero-blob-${blob}`, errors });
  }
  return out;
}

const preview = spawn('node', ['scripts/serve-capture.mjs'], {
  cwd: PROTO, stdio: ['ignore', 'pipe', 'pipe'],
});
let previewLog = '';
preview.stdout.on('data', (d) => { previewLog += d; });
preview.stderr.on('data', (d) => { previewLog += d; });

const results = [];
try {
  await waitUp();
  const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-proxy-server'] });
  try {
    results.push(await runOne(browser, 'desktop', { width: 1440, height: 900 }, false));
    results.push(await runOne(browser, 'mobile', { width: 390, height: 844 }, true));
    // 820px (compliance F-11 — no 820px capture existed).
    results.push(await runOne(browser, 'tablet', { width: 820, height: 900 }, false));
    results.push(...await captureAnchorJumps(browser));
    results.push(...await captureHeroA(browser));
    results.push(...await captureRoutes(browser));
    results.push(...await captureBlobVariants(browser));
  } finally {
    await browser.close();
  }
} finally {
  preview.kill('SIGTERM');
}
writeFileSync(join(OUT, 'capture-report.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results.map((r) => ({
  name: r.name, video: r.video ?? null, checks: r.checks,
  errors: r.errors, failedReqs: r.failedReqs,
})), null, 2));
