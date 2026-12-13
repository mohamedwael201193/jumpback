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

/** The print's own six decimals, the way the app and the ticket page print it. */
export const usdPrint = (n: number) => `$${n.toFixed(6)}`;

const hhmmss = (unix: number) => {
  const d = new Date(unix * 1000);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} UTC`;
};

/**
 * The ladder's own numbers: the print its four strikes were struck from, the strikes, and the
 * print date and clock. These are not a quote. They come from the config the buy path signs
 * against, and they are the same for every read of this ladder, so they are written even when
 * the quote read fails. A dash in their place says the page does not know its own strikes,
 * which is worse than saying nothing.
 */
export interface LadderFacts {
  baseUsd: number;
  /** The second the opening print was stamped: what the four strikes were struck from. */
  basePub: number;
  endTs: number;
  strikesUsd: number[];
  offsetsBps: number[];
  /** The ticket's own costs: the 2% fee inside the four one-dollar rungs, and the on-chain
   *  max_cost guard. Constants of the program and the config, not a quote, so they read the
   *  same in every state and do not wait on a live pool. */
  feeUsd?: number;
  capUsd?: number;
}

export function applyFacts(input: LadderFacts) {
  const strikes = input.strikesUsd;
  if (strikes.length !== 4 || !strikes.every((n) => Number.isFinite(n) && n > 0)) return;
  setText('[data-jb-base]', px(input.baseUsd));
  setText('[data-jb-strikes]', strikes.map(px).join(' '));
  const label = printLabel(input.endTs);
  if (label) setText('[data-jb-print]', label);
  const clock = hhmm(new Date(input.endTs * 1000).toISOString());
  if (clock) setText('[data-jb-time]', clock);
  strikes.forEach((s, i) => setText(`[data-jb-strike="${i}"]`, px(s)));
  // The opening print, which is a different moment from the one the ladder settles on: the
  // section that says what the ladder was struck from used to carry the settlement date, and
  // said a Friday print had opened a ladder that was opened on Monday.
  const opened = printLabel(input.basePub);
  if (opened) setText('[data-jb-opened]', opened);
  const openedClock = hhmm(new Date(input.basePub * 1000).toISOString());
  if (openedClock) setText('[data-jb-openedtime]', openedClock);
  if (typeof input.feeUsd === 'number' && Number.isFinite(input.feeUsd)) setText('[data-jb-fee]', usd(input.feeUsd));
  if (typeof input.capUsd === 'number' && Number.isFinite(input.capUsd)) setText('[data-jb-cap]', usd(input.capUsd));
  printLine(input);
}

export interface HookInput {
  baseUsd: number;
  basePub: number;
  endTs: number;
  strikesUsd: number[];
  offsetsBps: number[];
  payoutsUsd: number[];
  /** live pm-AMM YES price per rung, 0..1, from the same read */
  pricesYes?: number[];
  /** YES bought for $1.00 on each rung, from the same read */
  yesPerRung?: number[];
  /** the ticket's own numbers, from the same read */
  feeUsd?: number;
  capUsd?: number;
  maxPayoutUsd?: number;
  slot?: number;
  /** live Pyth spot, needed only for the implied-volatility line */
  spotUsd?: number;
  nowTs?: number;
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
function printLine(input: LadderFacts) {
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

/* ---------------------------------------------------------------- *
 * The fair-value line, and why it is computed rather than quoted.
 *
 * The four rungs are priced by the pm-AMM, not by a model: the pools were
 * seeded at parity and our own buys moved them. So "what these four are
 * worth" is a model question, and the page answers it with the only model
 * the ladder itself supports: one lognormal SOL distribution, one volatility,
 * fitted to the four prices that are on screen. If the four prices agree with
 * a single volatility the fit is tight and the value sits near the ticket
 * price; if they disagree the value is where that disagreement leaves it.
 * Every input is live (spot, strikes, prices, YES counts, time to the print),
 * the fitted volatility is printed beside the value, and anyone can redo the
 * arithmetic. A number nobody can redo does not belong on this page.
 * ---------------------------------------------------------------- */
const normCdf = (z: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
};

/** N(d2) for a cash-or-nothing YES: pays $1 if the print lands above the strike. */
const d2 = (spot: number, strike: number, sigma: number, T: number) =>
  (Math.log(spot / strike) - 0.5 * sigma * sigma * T) / (sigma * Math.sqrt(T));

export interface FairValue { sigma: number; fairUsd: number; }

export function impliedFair(
  spotUsd: number, strikesUsd: number[], pricesYes: number[], yesPerRung: number[],
  endTs: number, nowTs: number,
): FairValue | null {
  const T = (endTs - nowTs) / (365 * 86400);
  if (!(T > 0) || !(spotUsd > 0)) return null;
  if (strikesUsd.length !== 4 || pricesYes.length !== 4 || yesPerRung.length !== 4) return null;
  if (!strikesUsd.every((k) => k > 0) || !pricesYes.every((p) => p > 0 && p < 1)) return null;
  let best: FairValue | null = null;
  let bestErr = Infinity;
  for (let i = 0; i <= 240; i++) {
    const sigma = 0.05 + (i * 4.95) / 240;
    let err = 0;
    let fair = 0;
    for (let k = 0; k < 4; k++) {
      const p = normCdf(d2(spotUsd, strikesUsd[k], sigma, T));
      err += (p - pricesYes[k]) ** 2;
      fair += yesPerRung[k] * p;
    }
    if (err < bestErr) { bestErr = err; best = { sigma, fairUsd: fair }; }
  }
  return best && Number.isFinite(best.fairUsd) ? best : null;
}

export function apply(input: HookInput, at: string) {
  const strikes = input.strikesUsd;
  if (strikes.length !== 4 || input.payoutsUsd.length !== 4) return;
  if (!strikes.every((n) => Number.isFinite(n) && n > 0)) return;

  // The print's clock lands on all three nodes that carry it (strip, ladder, card). A "20:00 UTC"
  // written as text is the same class of number as a strike written as text: right until the
  // ladder changes, and silent when it does.
  applyFacts(input);
  input.payoutsUsd.forEach((p, i) => setPay(i, usdCell(p), offsetLabel(input.offsetsBps[i] ?? 0)));

  // The ticket's own numbers, all from this one read. Each is written only when
  // the read supplied it, so a partial read leaves the authored dash alone.
  const yes = input.yesPerRung;
  const prices = input.pricesYes;
  if (yes && yes.length === 4 && yes.every((n) => Number.isFinite(n) && n > 0)) {
    yes.forEach((n, i) => setText(`[data-jb-yes="${i}"]`, n.toFixed(4)));
    const total = yes.reduce((a, b) => a + b, 0);
    setText('[data-jb-yesall]', total.toFixed(4));
    setText('[data-jb-payout]', usd(total));
    setText('[data-jb-mult]', `${(total / TICKET_USD).toFixed(2)}\u00d7`);
  }
  if (prices && prices.length === 4 && prices.every((p) => p > 0 && p < 1)) {
    prices.forEach((p, i) => setText(`[data-jb-prob="${i}"]`, `${(p * 100).toFixed(1)}%`));
  }
  if (typeof input.feeUsd === 'number' && Number.isFinite(input.feeUsd)) setText('[data-jb-fee]', usd(input.feeUsd));
  if (typeof input.capUsd === 'number' && Number.isFinite(input.capUsd)) setText('[data-jb-cap]', usd(input.capUsd));
  if (typeof input.slot === 'number' && input.slot > 0) setText('[data-jb-slot]', input.slot.toLocaleString('en-US'));
  if (
    typeof input.spotUsd === 'number' && typeof input.nowTs === 'number' &&
    yes && prices && yes.length === 4 && prices.length === 4
  ) {
    const fv = impliedFair(input.spotUsd, strikes, prices, yes, input.endTs, input.nowTs);
    if (fv) {
      setText('[data-jb-fair]', usd(fv.fairUsd));
      setText('[data-jb-vol]', `${(fv.sigma * 100).toFixed(0)}%`);
    }
  }

  const el = card();
  if (el) {
    const vals = Array.from(el.querySelectorAll('.prow .v')) as HTMLElement[];
    vals.forEach((v, i) => { if (input.payoutsUsd[i] !== undefined) v.textContent = usdCell(input.payoutsUsd[i]); });
    const stamp = el.querySelector('.pquote');
    const t = hhmm(at);
    if (stamp && t) stamp.textContent = `Quoted ${t}`;
    // The read's own clock, for the one stamped quote block. It is the same
    // read as every other live number, so it can never disagree with them.
    if (t) setText('[data-jb-at]', t);
    el.removeAttribute('data-blank');
    const sum = input.payoutsUsd.reduce((a, b) => a + b, 0);
    guard(el, sum < TICKET_USD - 0.005);
  }
}

/* ---------------------------------------------------------------- *
 * The settled ladder, stated instead of left blank.
 *
 * This ladder runs once a week, and after the Friday print its four markets are resolved: the
 * pm-AMM zeroes their reserves, so there is no price left to quote and the quote read answers
 * UNAVAILABLE for every visitor until the next ladder exists. Blanking the page there is what
 * it used to do, and a first screen of dashes reads as a broken page, not as a closed one.
 *
 * So when the four ROUND accounts say every rung is resolved, the page states the settlement:
 * the print the program recorded, the moment it was stamped, and which side each rung took,
 * all decoded from those accounts at read time. The ladder's own numbers come from the config.
 * Nothing here is a quote, and nothing here is typed in: a rung with no print or no outcome
 * keeps its dash rather than borrow a figure from a neighbour.
 * ---------------------------------------------------------------- */
export interface SettledInput extends LadderFacts {
  /** 1 YES, 2 NO per rung, from the round accounts. */
  outcomes: number[];
  /** The print the program recorded, and the second it was stamped. */
  printUsd: number;
  printPub: number;
}

const OUTCOME = (o: number) => (o === 1 ? 'YES won' : o === 2 ? 'NO won' : null);

/** The card's button, re-pointed at what the settlement leaves to see. */
function settledCta(el: HTMLElement) {
  const cta = el.querySelector('a.btn') as HTMLAnchorElement | null;
  if (!cta) return;
  snapshotCta(cta);
  if (!cta.dataset.jbLabel) cta.dataset.jbLabel = cta.innerHTML;
  delete cta.dataset.jbBlocked;
  cta.classList.remove('is-off');
  cta.removeAttribute('aria-disabled');
  cta.setAttribute('href', '/app/ticket');
  cta.innerHTML = 'See what the ticket returned<span class="m">&#8594;</span>';
}

export function applySettled(input: SettledInput) {
  const strikes = input.strikesUsd;
  if (strikes.length !== 4 || input.outcomes.length !== 4) return;
  if (!strikes.every((n) => Number.isFinite(n) && n > 0)) return;

  applyFacts(input);

  const label = printLabel(input.endTs);
  const clock = hhmm(new Date(input.endTs * 1000).toISOString());
  const stamp = hhmmss(input.printPub);
  const cleared = input.outcomes.filter((o) => o === 1).length;

  // The eyebrow's word: the date beside it is now the ladder that settled, not one to come.
  setText('[data-jb-word]', 'settled');

  // The stair's four rung labels read "+3% · PAYS —" while a quote exists. With the ladder
  // settled there is no payout to quote, so the word says so and the cell states the side.
  input.outcomes.forEach((o, i) => {
    const word = o === 1 ? 'YES' : o === 2 ? 'NO' : null;
    for (const el of qsa(`[data-jb-payword="${i}"]`)) { authored(el); el.textContent = 'SETTLED'; }
    if (word) for (const el of qsa(`[data-jb-pay="${i}"]`)) { authored(el); el.textContent = word; }
  });

  const el = card();
  if (el) {
    const q = el.querySelector('.pquote') as HTMLElement | null;
    if (q && label) q.textContent = `Settled ${label} \u00b7 print ${usdPrint(input.printUsd)}`;
    const vals = Array.from(el.querySelectorAll('.prow .v')) as HTMLElement[];
    vals.forEach((v, i) => { const w = OUTCOME(input.outcomes[i] ?? 0); if (w) v.textContent = w; });
    const note = el.querySelector('.pnote') as HTMLElement | null;
    if (note) {
      if (note.dataset.jbNote === undefined) note.dataset.jbNote = note.textContent || '';
      note.textContent = stamp
        ? `The print is stamped ${stamp}. Nothing to buy until the next ladder opens; the ladder runs Monday to Friday ${clock || '20:00 UTC'}.`
        : `Nothing to buy until the next ladder opens; the ladder runs Monday to Friday ${clock || '20:00 UTC'}.`;
      note.classList.remove('warn');
    }
    // The empty state was the page admitting it had read nothing. It has read the settlement.
    el.removeAttribute('data-blank');
    settledCta(el);
  }

  // Section 05 keeps a live quote table, and with the ladder settled its two price columns have
  // no quote to hold. The note under it says why they are blank, so a blank there reads as an
  // answer rather than a gap. The live-read note above it goes, and so does the "all four clear"
  // total: both are a quote's own stamp and sum, and with no quote they would print "slot —"
  // and "— YES · —" under a table that has nothing to total.
  // Inline display, not the hidden attribute: the table's total is a flex row and this document's
  // own CSS styles it, and an author display rule beats [hidden], which leaves a "hidden" element
  // on screen with its three dashes still in it.
  const hide = (el: Element | null) => { if (el) (el as HTMLElement).style.display = 'none'; };
  const slotNote = document.querySelector('[data-jb-slot]') as HTMLElement | null;
  hide(slotNote ? slotNote.closest('p') : null);
  hide(document.querySelector('.js-tot'));
  const note = document.querySelector('[data-jb-settlednote]') as HTMLElement | null;
  if (note && label && stamp) {
    note.textContent =
      `This ladder settled on ${label} at print ${usdPrint(input.printUsd)}, stamped ${stamp}: ` +
      `${cleared} of 4 rungs cleared. What $1 bought is a quote that no longer exists, so that ` +
      `column stays blank; the ticket page shows what each rung returned.`;
    note.hidden = false;
  }

  // The loudest control on the page, and the one that follows a reader down a phone, both
  // offered to buy a ladder that has settled. A button that says Buy on a closed ladder is the
  // same false promise as a dash under the word Live, so both follow the state: the hero's
  // primary action and the phone's sticky bar point at what the settlement leaves to see.
  for (const el of qsa('.cta a.btn.red')) {
    const a = el as HTMLAnchorElement;
    a.setAttribute('href', '/app/ticket');
    a.innerHTML = 'See what the ticket returned<span class="m">&#8594;</span>';
  }
  const bar = document.querySelector('a.buybar') as HTMLAnchorElement | null;
  if (bar) {
    bar.setAttribute('href', '/app/ticket');
    const k = bar.querySelector('.buybar-k') as HTMLElement | null;
    const pr = bar.querySelector('.buybar-p') as HTMLElement | null;
    const b = bar.querySelector('.buybar-b') as HTMLElement | null;
    if (k) k.textContent = 'The ladder';
    if (pr) pr.textContent = 'Settled';
    if (b) b.innerHTML = 'See the result<span class="buybar-a">&#8594;</span>';
  }

  // The buy section stamps a live quote and offers to buy. With the ladder settled there is no
  // quote to stamp, and a button that says Buy on a closed ladder is the same false claim as a
  // dash under the word Live. The stamp goes, and the button points at what the settlement
  // leaves to see.
  const stampBox = document.querySelector('.js-stamp') as HTMLElement | null;
  if (stampBox) stampBox.style.display = 'none';
  const buyBtn = document.querySelector('.js-buy a.btn') as HTMLAnchorElement | null;
  if (buyBtn) {
    buyBtn.setAttribute('href', '/app/ticket');
    buyBtn.innerHTML = 'See what the ticket returned<span class="m">&#8594;</span>';
  }
  const buyNote = document.querySelector('#buy .js-note') as HTMLElement | null;
  if (buyNote && label && stamp) {
    buyNote.textContent =
      `Devnet only. The burner holds no real funds. This ladder settled on ${label} at print ` +
      `${usdPrint(input.printUsd)}, stamped ${stamp}, and the next one is not open yet: the ` +
      `ticket page shows what each rung returned.`;
  }

  // Section 06 asks what the four are worth at the volatility their prices imply. Resolved
  // markets have no prices, so the question has no answer, and the sentence says that instead
  // of printing two dashes inside it.
  const fair = document.querySelector('.js-fair') as HTMLElement | null;
  const settledFair = document.querySelector('[data-jb-settledfair]') as HTMLElement | null;
  if (settledFair && label) {
    settledFair.textContent =
      `The four markets are resolved, so there is no live price left to fit a volatility to. ` +
      `The ladder settled on ${label} at print ${usdPrint(input.printUsd)}: ${cleared} of 4 rungs cleared.`;
    settledFair.hidden = false;
    if (fair) fair.style.display = 'none';
  }
}

// A blocked button must not navigate, whoever wrote the anchor.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement | null)?.closest?.('a[data-jb-blocked]');
  if (a) e.preventDefault();
}, true);
