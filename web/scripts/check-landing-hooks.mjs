// Fails when the landing carries a live date, clock or four-decimal price outside a hook.
//
// A number on that page is one of two kinds. A live value comes from the ladder read and sits
// in a data-jb-* node, blanking back to a dash when the read fails. A record of a past event
// stays authored, because a record rewritten by a live read stops being evidence. Anything else
// is a number that will go stale in silence, which is the defect this exists to catch.
//
// TWO NUMBERS, TWO STATES. Run against the authored file it reports one candidate per width -
// the dated record - because every hook holds a dash and a dash is not a candidate. Run against
// the filled page, twelve live strings sit inside hooks and twelve are excepted. A 1 and a 12
// are the same verdict about different states, not a broken check; if you see one without the
// other, you are looking at the wrong state.
//
// No dependencies: it walks tags with a stack, so a text node is judged by the element it is
// actually inside. A dated record is excepted only when the markup says so: data-jb-record on
// the element, or the settled-record section. Nothing else is excepted, because a silent
// allowlist is how a stale number gets through.
import { readFileSync } from 'node:fs';

const FILES = ['public/landing/hero-1440.html', 'public/landing/hero-390.html'];
const VOID = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr','path','circle','rect','line','polygon','polyline','ellipse','stop','use']);
const LIVE = /(\b\d{1,3}\.\d{4}\b|\b\d{2}:\d{2} UTC\b|\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b)/;
const RECORD_SECTION = /class="[^"]*\bsettled\b/;

function scan(file) {
  const html = readFileSync(file, 'utf8');
  const stack = [];
  const hits = [];
  let candidates = 0, excepted = 0;
  let i = 0;
  const tag = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  let m;
  while ((m = tag.exec(html))) {
    const text = html.slice(i, m.index);
    if (text.trim() && stack.length) {
      const top = stack[stack.length - 1];
      const found = text.match(LIVE);
      if (found) {
        candidates++;
        if (!top.hooked && !top.record && !top.raw) {
          hits.push({ at: found[0], in: top.tag + (top.cls ? '.' + top.cls : ''), text: text.trim().slice(0, 90) });
        } else excepted++;
      }
    }
    i = tag.lastIndex;
    const closing = m[0].startsWith('</');
    const name = m[1].toLowerCase();
    const attrs = m[2] || '';
    if (closing) {
      for (let k = stack.length - 1; k >= 0; k--) { if (stack[k].tag === name) { stack.length = k; break; } }
      continue;
    }
    const cls = (attrs.match(/class="([^"]*)"/) || [])[1] || '';
    const parent = stack[stack.length - 1];
    const entry = {
      tag: name,
      cls: cls.split(/\s+/)[0],
      hooked: /data-jb-[a-z]/.test(attrs) || Boolean(parent && parent.hooked),
      record: /data-jb-record/.test(attrs) || RECORD_SECTION.test(attrs) || Boolean(parent && parent.record),
      raw: name === 'script' || name === 'style' || Boolean(parent && parent.raw),
    };
    const selfClosing = /\/>$/.test(m[0]) || VOID.has(name);
    if (!selfClosing) stack.push(entry);
    else if (!entry.hooked && !entry.record && !entry.raw && name !== 'script' && name !== 'style') {
      // attributes of a void element are not page text; nothing to check
    }
  }
  return { hits, candidates, excepted };
}

let failed = false;
for (const f of FILES) {
  const { hits, candidates, excepted } = scan(f);
  console.log(`check-landing-hooks: ${f} - ${candidates} candidates, ${excepted} excepted, ${hits.length} flagged`);
  if (hits.length) {
    failed = true;
    for (const h of hits) console.log(`  stale-able "${h.at}" in <${h.in}>: ${h.text}`);
  }
}
console.log(failed
  ? 'check-landing-hooks: FAILED - a live date, clock or price is authored text outside a hook'
  : 'check-landing-hooks: ok - no live date, clock or price outside a hook');
process.exit(failed ? 1 : 0);
