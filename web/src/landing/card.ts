// THE RULE, and it decides what gets a writer and what does not. A number on this page is one
// of two kinds. A live value - a price, a strike, a base print, a print date, a print clock -
// comes from the ladder read and is written here, blanking back to the authored dash when the
// read fails. A record of a past event - "ten one-dollar swaps between 14:39 and 20:12 UTC on 7
// December", the settled demo print, the replay counters - stays authored, because a record
// rewritten by a live read stops being evidence. Never give a dated record a hook.
//
// The landing is a document of its own, so the live card is a plain script: it reads the same
// four markets through the same /rpc proxy the app uses and writes every live number on the
// page from that one read. One read, one truth, one time.
//
// What this file writes, and nothing else:
//   data-jb-base        the ladder's base print, four decimals, no unit (the "$" is authored)
//   data-jb-strikes     the four strikes, four decimals, space separated
//   data-jb-strike="i"  one strike, four decimals
//   data-jb-pay="i"     what rung i pays if it clears, as money ("$1.00")
//   data-jb-offset="i"  the rung's offset label ("+3%"), only where the markup has that node
//   data-jb-print       the print date ("Fri 11 Dec")
//   data-jb-time        the print's clock ("20:00 UTC")
//   data-jb-printline   the base-print line, moved only if the offsets stop being 3/6/9/12%
//   .prow .v            the card's four payout cells
// The card's four strike cells are data-jb-strike nodes too, so one selector fills the plate,
// the stair list and the card, and they cannot disagree.
// A failed read puts every one of them back to the dash the page was authored with.

const TICKET_USD = 4;

export const px = (n: number) => n.toFixed(4);
export const usd = (n: number) => `$${n.toFixed(2)}`;
/** cells carry one more decimal than the total, so four cells cannot round to a different total */
export const usdCell = (n: number) => `$${n.toFixed(3)}`;

export const offsetLabel = (bps: number) => {
  const pct = bps / 100;
  return `+${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
};

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const printLabel = (endTs: number) => {
  const d = new Date(endTs * 1000);
  if (Number.isNaN(d.getTime())) return null;
  return `${DAY[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
};

export const hhmm = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
};

export interface HookInput {
  baseUsd: number;
  endTs: number;
  strikesUsd: number[];
  offsetsBps: number[];
  payoutsUsd: number[];
}

const qsa = (sel: string) => Array.from(document.querySelectorAll(sel)) as HTMLElement[];

/** Remember what the page was authored with, so a failed read can put it back. */
function authored(el: HTMLElement): string {
  if (el.dataset.jbAuthored === undefined) el.dataset.jbAuthored = el.textContent ?? '';
  return el.dataset.jbAuthored;
}

function setText(sel: string, value: string) {
  for (const el of qsa(sel)) { authored(el); el.textContent = value; }
}

/**
 * A payout node holds the amount only when the markup also carries the offset node beside it.
 * Older markup held the whole label ("+3% · PAYS —"); writing an amount into that would delete
 * the word PAYS, so there we replace just the dash at the end and leave the label alone.
 */
function setPay(i: number, amount: string, offset: string) {
  const offNodes = qsa(`[data-jb-offset="${i}"]`);
  for (const el of qsa(`[data-jb-pay="${i}"]`)) {
    const was = authored(el);
    el.textContent = offNodes.length > 0 ? amount : was.replace(/[\s\u2014-]+$/, ' ').replace(/\s+$/, '') + ' ' + amount;
  }
  for (const el of offNodes) { authored(el); el.textContent = offset; }
}

function card(): HTMLElement | null {
  return document.querySelector('.panel .in') as HTMLElement | null;
}

export function blank() {
  for (const el of qsa('[data-jb-authored]')) el.textContent = el.dataset.jbAuthored ?? '';
  restoreCta();
  const el = card();
  if (el) {
    el.querySelectorAll('.prow .v').forEach((v) => { (v as HTMLElement).textContent = '—'; });
    const stamp = el.querySelector('.pquote');
    if (stamp) stamp.textContent = 'Reading the four markets…';
    // The empty state is an attribute the page can be read from, not just a look: it goes back
    // on when the read fails and comes off when one lands, so nothing can claim unread values.
    el.setAttribute('data-blank', '1');
  }
  guard(el, null);
}

/** The button the page was authored with, kept so a failed read can put it back. */
function snapshotCta(cta: HTMLAnchorElement) {
  if (cta.dataset.jbAuthoredHtml !== undefined) return;
  cta.dataset.jbAuthoredHtml = cta.innerHTML;
  cta.dataset.jbAuthoredBlocked = cta.hasAttribute('data-jb-blocked') ? '1' : '0';
}

/**
 * A card with no quote offers no purchase: back to exactly the state the page was authored in.
 * Unknown is not a licence to buy, and the authored empty state is a blocked control.
 */
function restoreCta() {
  const el = card();
  const cta = el && (el.querySelector('a.btn') as HTMLAnchorElement | null);
  if (!cta || cta.dataset.jbAuthoredHtml === undefined) return;
  cta.innerHTML = cta.dataset.jbAuthoredHtml;
  if (cta.dataset.jbAuthoredBlocked === '1') {
    cta.dataset.jbBlocked = '1';
    cta.classList.add('is-off');
    cta.setAttribute('aria-disabled', 'true');
  } else {
    delete cta.dataset.jbBlocked;
    cta.classList.remove('is-off');
    cta.removeAttribute('aria-disabled');
  }
  delete cta.dataset.jbLabel;
}

function guard(el: HTMLElement | null, bad: boolean | null) {
  if (!el) return;
  const cta = el.querySelector('a.btn') as HTMLAnchorElement | null;
  if (cta) snapshotCta(cta);
  const note = el.querySelector('.pnote') as HTMLElement | null;
  if (note) {
    if (note.dataset.jbNote === undefined) note.dataset.jbNote = note.textContent || '';
    note.textContent = bad === true
      ? 'Even if all four clear, this quote does not repay the ticket.'
      : note.dataset.jbNote;
    note.classList.toggle('warn', bad === true);
  }
  if (bad === true && cta) {
    if (!cta.dataset.jbLabel) cta.dataset.jbLabel = cta.innerHTML;
    cta.dataset.jbBlocked = '1';
    cta.classList.add('is-off');
    cta.setAttribute('aria-disabled', 'true');
    cta.textContent = 'Not at this quote';
  } else if (cta && bad === false) {
    delete cta.dataset.jbBlocked;
    cta.classList.remove('is-off');
    cta.removeAttribute('aria-disabled');
    if (cta.dataset.jbLabel) { cta.innerHTML = cta.dataset.jbLabel; delete cta.dataset.jbLabel; }
  }
}

/** The base-print line sits one rung below the lowest strike while the offsets are 3/6/9/12%. */
function printLine(input: HookInput) {
  const path = document.querySelector('[data-jb-printline]') as SVGPathElement | null;
  if (!path) return;
  const [s0, s1] = input.strikesUsd;
  if (!(s0 > input.baseUsd) || !(s1 > s0)) return;
  const y0 = 206; // authored: y = y0 + 52 at the 3% step the page was drawn with
  const y = y0 + 52 * ((s0 - input.baseUsd) / (s1 - s0));
  const d = path.getAttribute('d') || '';
  const m = d.match(/^M(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)H(\d+(?:\.\d+)?)$/);
  if (!m) return;
  // Leave the authored attribute alone when the line does not actually move: an identical
  // path rewritten to a different string is noise in the diff and in the DOM.
  if (Math.abs(Number(m[2]) - y) < 0.05) return;
  path.setAttribute('d', `M${m[1]} ${y.toFixed(1)}H${m[3]}`);
}

export function apply(input: HookInput, at: string) {
  const strikes = input.strikesUsd;
  if (strikes.length !== 4 || input.payoutsUsd.length !== 4) return;
  if (!strikes.every((n) => Number.isFinite(n) && n > 0)) return;

  setText('[data-jb-base]', px(input.baseUsd));
  setText('[data-jb-strikes]', strikes.map(px).join(' '));
  const label = printLabel(input.endTs);
  if (label) setText('[data-jb-print]', label);
  // The print's clock, on all three nodes that carry it (strip, ladder, card). A "20:00 UTC"
  // written as text is the same class of number as a strike written as text: right until the
  // ladder changes, and silent when it does.
  const clock = hhmm(new Date(input.endTs * 1000).toISOString());
  if (clock) setText('[data-jb-time]', clock);
  strikes.forEach((s, i) => setText(`[data-jb-strike="${i}"]`, px(s)));
  input.payoutsUsd.forEach((p, i) => setPay(i, usdCell(p), offsetLabel(input.offsetsBps[i] ?? 0)));
  printLine(input);

  const el = card();
  if (el) {
    const vals = Array.from(el.querySelectorAll('.prow .v')) as HTMLElement[];
    vals.forEach((v, i) => { if (input.payoutsUsd[i] !== undefined) v.textContent = usdCell(input.payoutsUsd[i]); });
    const stamp = el.querySelector('.pquote');
    const t = hhmm(at);
    if (stamp && t) stamp.textContent = `Quoted ${t}`;
    el.removeAttribute('data-blank');
    const sum = input.payoutsUsd.reduce((a, b) => a + b, 0);
    guard(el, sum < TICKET_USD - 0.005);
  }
}

// A blocked button must not navigate, whoever wrote the anchor.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement | null)?.closest?.('a[data-jb-blocked]');
  if (a) e.preventDefault();
}, true);
