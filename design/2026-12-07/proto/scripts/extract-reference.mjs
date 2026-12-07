// Extract the REAL design of the reference site — computed styles, fonts,
// images, stylesheets, motion hooks, screenshots at 7 widths.
// Runs ONLY in GitHub Actions CI (workflow reference-extract.yml): local heavy
// runs are banned (shared-VM RAM). Output: reference-extract/ artifacts.
// REFERENCE ONLY: downloaded reference assets/fonts never go into the proto's
// public/ dir — Jumpback copies the DESIGN (layout, colors, type,
// components, motion), never the reference's brand, copy, stickers or product
// screenshots. See the clone-website skill workflow (map -> observe ->
// build -> compare) in ~/workspace/jumpback-build/clone-tool/
// .agents/skills/clone-website/SKILL.md.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.EXTRACT_OUT || join(homedir(), 'workspace', 'jumpback-build', 'design-references', 'reference-extract');
mkdirSync(join(OUT, 'css'), { recursive: true });
mkdirSync(join(OUT, 'fonts'), { recursive: true });
// Target URL comes from REFERENCE_URL (supplied at trigger time, never
// stored in the repo).
const URL = process.env.REFERENCE_URL || '';
if (!URL) { console.error('REFERENCE_URL is required (supplied at trigger time, never stored in the repo).'); process.exit(1); }
const WIDTHS = [
  { w: 390, h: 844 }, { w: 640, h: 844 }, { w: 820, h: 900 },
  { w: 1024, h: 900 }, { w: 1280, h: 900 }, { w: 1440, h: 900 },
  { w: 1920, h: 1080 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const PROPS = ['background-color', 'color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'border-radius', 'border-top-width', 'border-top-style', 'border-top-color', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'gap', 'max-width', 'display', 'position', 'box-shadow', 'text-align', 'overflow'];

// Runs in the page: section census + fonts + images + motion hooks.
async function census(page) {
  return page.evaluate((PROPS) => {
    const cs = (el) => {
      const c = getComputedStyle(el);
      const o = {};
      for (const p of PROPS) o[p] = c.getPropertyValue(p);
      o['animation-name'] = c.getPropertyValue('animation-name');
      o['animation-duration'] = c.getPropertyValue('animation-duration');
      o['transition-duration'] = c.getPropertyValue('transition-duration');
      return o;
    };
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const short = (el) => ({
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      cls: (el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className || '')).slice(0, 200),
      framer: el.getAttribute('data-framer-name') || '',
      rect: rect(el),
      style: cs(el),
    });
    const sections = [...document.querySelectorAll('section, footer, header, nav, [data-framer-name]')].slice(0, 150).map(short);
    const headings = [...document.querySelectorAll('h1, h2, h3')].slice(0, 80).map((el) => ({
      ...short(el), text: (el.textContent || '').trim().slice(0, 120),
    }));
    const controls = [...document.querySelectorAll('a, button')].slice(0, 80).map((el) => ({
      ...short(el), text: (el.textContent || '').trim().slice(0, 60), href: el.getAttribute('href') || '',
    }));
    const images = [...document.querySelectorAll('img')].map((el) => ({
      src: el.currentSrc || el.src, natural: [el.naturalWidth, el.naturalHeight],
      rect: rect(el), alt: el.alt || '', objectFit: getComputedStyle(el).getPropertyValue('object-fit'),
    }));
    const bgs = [];
    document.querySelectorAll('body *').forEach((el) => {
      if (bgs.length >= 80) return;
      const bg = getComputedStyle(el).getPropertyValue('background-image');
      if (bg && bg !== 'none') bgs.push({ ...short(el), bg, bgSize: getComputedStyle(el).getPropertyValue('background-size') });
    });
    const videos = [...document.querySelectorAll('video')].map((el) => ({
      src: el.currentSrc || el.src, poster: el.poster, autoplay: el.autoplay,
      loop: el.loop, muted: el.muted, playsInline: el.playsInline, rect: rect(el),
    }));
    const fonts = [...document.fonts].map((f) => ({ family: f.family, weight: f.weight, style: f.style, status: f.status }));
    const sheets = [...document.styleSheets].map((s) => {
      let keyframes = [];
      let readable = true;
      try {
        for (const r of s.cssRules) {
          if (r.type === 7) keyframes.push(r.name); // KEYFRAMES_RULE
          if (r.type === 4) { /* MEDIA_RULE — skip inner walk, keep count */ }
        }
      } catch { readable = false; }
      return { href: s.href, readable, keyframes };
    });
    const marquee = [...document.querySelectorAll('body *')].filter((el) => {
      const a = getComputedStyle(el).getPropertyValue('animation-name');
      return /marquee|scroll|slide|loop/i.test(a) || /marquee/i.test(String(el.className || ''));
    }).slice(0, 20).map(short);
    return {
      url: location.href,
      title: document.title,
      htmlClasses: document.documentElement.className,
      bodyClasses: document.body.className,
      lenis: typeof window.lenis !== 'undefined' ? 'window.lenis present' : (document.documentElement.className.includes('lenis') ? 'lenis class' : 'absent'),
      scripts: [...document.scripts].map((s) => s.src).filter(Boolean),
      fonts, sheets, sections, headings, controls, images, bgs, videos, marquee,
      bodyScrollHeight: document.body.scrollHeight,
      bodyScrollWidth: document.body.scrollWidth,
    };
  }, PROPS);
}

async function autoScroll(page) {
  await page.evaluate(async () => {
    const h = document.body.scrollHeight;
    for (let y = 0; y <= h; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await sleep(1500);
}

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-proxy-server'] });
const summary = { url: URL, widths: [] };
try {
  for (const { w, h } of WIDTHS) {
    try {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      await page.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
      await sleep(2500);
      await autoScroll(page);
      await page.screenshot({ path: join(OUT, `${w}-top.png`) });
      await page.screenshot({ path: join(OUT, `${w}-full.png`), fullPage: true });
      if (w === 1440 || w === 390) {
        const data = await census(page);
        writeFileSync(join(OUT, `computed-${w}.json`), JSON.stringify(data, null, 2));
        if (w === 1440) writeFileSync(join(OUT, 'reference.html'), await page.content());
        summary.widths.push({ w, h, sections: data.sections.length, images: data.images.length, fonts: data.fonts.length, height: data.bodyScrollHeight });
      } else {
        summary.widths.push({ w, h });
      }
      console.log(`done ${w}x${h}`);
      await ctx.close();
    } catch (e) {
      console.log(`FAILED ${w}: ${String(e).slice(0, 300)}`);
      summary.widths.push({ w, h, error: String(e).slice(0, 300) });
    }
  }
  // Download the real stylesheets (node fetch — no CORS in node) so the
  // exact values come from the real stylesheet, not from screenshots.
  const census1440 = JSON.parse(readFileSync(join(OUT, 'computed-1440.json'), 'utf8'));
  const cssUrls = [...new Set(census1440.sheets.map((s) => s.href).filter(Boolean))];
  const fontUrls = new Set();
  for (let i = 0; i < cssUrls.length; i++) {
    try {
      const res = await fetch(cssUrls[i], { signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      writeFileSync(join(OUT, 'css', `${String(i).padStart(2, '0')}.css`), text);
      console.log(`css ${i}: ${cssUrls[i]} (${text.length} chars)`);
      for (const m of text.matchAll(/url\(([^)]+\.(?:woff2|woff|ttf|otf))\)/gi)) {
        fontUrls.add(new URL(m[1].replace(/['"]/g, ''), cssUrls[i]).href);
      }
    } catch (e) { console.log(`css fetch failed ${cssUrls[i]}: ${String(e).slice(0, 200)}`); }
  }
  // Download the font files the real CSS references (reference only —
  // the proto uses them only if the licence is open/free, else the
  // closest open equivalent, noted in the page brief).
  let n = 0;
  for (const u of fontUrls) {
    if (n >= 20) break;
    try {
      const res = await fetch(u, { signal: AbortSignal.timeout(30000) });
      const buf = Buffer.from(await res.arrayBuffer());
      const name = `${String(n).padStart(2, '0')}-${basename(new URL(u).pathname)}`;
      writeFileSync(join(OUT, 'fonts', name), buf);
      console.log(`font ${n}: ${u} (${buf.length} B)`);
      n++;
    } catch (e) { console.log(`font fetch failed ${u}: ${String(e).slice(0, 200)}`); }
  }
  summary.cssFiles = cssUrls.length;
  summary.fontFiles = n;
} finally {
  await browser.close();
}
writeFileSync(join(OUT, 'extract-summary.json'), JSON.stringify(summary, null, 2));
console.log('EXTRACT DONE', JSON.stringify(summary));
