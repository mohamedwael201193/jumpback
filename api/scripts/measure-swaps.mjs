#!/usr/bin/env node
// Measures what each ticket's swaps actually moved, from transaction token
// balances rather than from Ticket.quote_paid.
//
// quote_paid is the program's record of a caller-supplied pre-balance minus the
// post-balance it read; the swap transactions are separate, and their mUSDC
// deltas are the measurement. For each ticket: list the buyer's signatures in
// the window before the ticket was created, keep the transactions that invoked
// the pm-AMM, and sum the buyer's negative mUSDC delta. That sum is what left
// the buyer's account in the swaps, read from the transactions themselves.
//
//   cd api && npm run traction:measure           # writes /downloads/measured-swaps.json
//
// Slow by nature: one signature listing plus one transaction read per candidate.
import { writeFileSync, readFileSync } from 'node:fs';
import chainModule from '../src/chain.js';
import lifeModule from '../src/lifecycle.js';
import tractionModule from '../src/traction.js';
import cfgModule from '../src/config.js';

const chain = chainModule.default || chainModule;
const { rpc } = lifeModule.default || lifeModule;
const { finalizedSlot, units } = tractionModule.default || tractionModule;
const cfg = cfgModule.default || cfgModule;

const MUSDC = cfg.MUSDC_MINT;
const PMAMM = cfg.PMAMM_PROGRAM_ID;
const WINDOW_SECONDS = 900;
const MAX_CANDIDATES = 8;

// A wallet that buys two tickets on the same ladder creates them minutes apart,
// and every swap of both falls inside a naive window, so the window has to start
// after the previous ticket that same wallet created. Otherwise one ticket is
// credited with the other's swaps: the first run of this script measured 8
// swaps and 8,000,000 mUSDC for a ticket whose quote_paid was 4,000,000.
const sigCache = new Map();
async function sigsOf(owner) {
  if (!sigCache.has(owner)) sigCache.set(owner, await rpc('getSignaturesForAddress', [owner, { limit: 200 }]) || []);
  return sigCache.get(owner);
}

async function measureTicket(ticket, previousCreatedAt) {
  const sigs = await sigsOf(ticket.owner);
  const lower = previousCreatedAt || (ticket.createdAt - WINDOW_SECONDS);
  const candidates = sigs
    .filter((s) => !s.err && s.blockTime && s.blockTime > lower && s.blockTime <= ticket.createdAt + 5)
    .sort((a, b) => b.blockTime - a.blockTime)
    .slice(0, MAX_CANDIDATES);
  let measured = 0n;
  const swaps = [];
  for (const s of candidates) {
    const tx = await rpc('getTransaction', [s.signature, { maxSupportedTransactionVersion: 0, encoding: 'jsonParsed' }]);
    if (!tx) continue;
    const logs = (tx.meta.logMessages || []).join('\n');
    if (!logs.includes(PMAMM)) continue;
    // The wallet may buy another ladder's rungs in the same window, so a swap
    // only counts for this ticket when the transaction names one of this
    // ticket's four pm-AMM markets.
    const msg = tx.transaction.message;
    const keys = (msg.staticAccountKeys || msg.accountKeys || []).map((k) => (typeof k === 'string' ? k : k.pubkey));
    if (!ticket.markets.some((m) => keys.includes(m))) continue;
    const pre = tx.meta.preTokenBalances || [];
    const post = tx.meta.postTokenBalances || [];
    let delta = 0n;
    for (const b of post) if (b.mint === MUSDC && b.owner === ticket.owner) delta += BigInt(b.uiTokenAmount.amount);
    for (const b of pre) if (b.mint === MUSDC && b.owner === ticket.owner) delta -= BigInt(b.uiTokenAmount.amount);
    if (delta < 0n) {
      measured += -delta;
      swaps.push({ signature: s.signature, slot: s.slot, blockTime: s.blockTime, mUsdcOutRaw: (-delta).toString() });
    }
  }
  return { measuredRaw: measured.toString(), swaps };
}

const idx = await chain.index();
const slot = await finalizedSlot();
const LIMIT = Number(process.env.MEASURE_LIMIT || 0);
const FROM = Number(process.env.MEASURE_FROM || 0);

// Tickets in the order each wallet created them, so each one's swaps are the
// ones between the previous ticket and itself.
const byBuyer = new Map();
for (const t of [...idx.tickets].sort((a, b) => a.createdAt - b.createdAt)) {
  if (!byBuyer.has(t.owner)) byBuyer.set(t.owner, []);
  byBuyer.get(t.owner).push(t);
}
const previousOf = new Map();
for (const list of byBuyer.values()) {
  list.forEach((t, i) => previousOf.set(t.pda, i === 0 ? null : list[i - 1].createdAt));
}

const dest = process.argv[2] || '/downloads/measured-swaps.json';
const out = [];
// Written after every ticket: a run that is cut short still leaves the tickets
// it finished, with `complete: false` saying so, rather than nothing.
function flush(complete) {
  const sum = (k) => out.reduce((n, r) => n + BigInt(r[k]), 0n).toString();
  writeFileSync(dest, JSON.stringify({
    readAt: new Date().toISOString(),
    slot,
    complete,
    method: 'For each ticket: the buyer\'s signatures in the window after the previous ticket that wallet created and up to this one, keeping transactions that invoked the pm-AMM program and name one of this ticket\'s four markets, summing the buyer\'s negative mUSDC token delta inside each. A balance measurement from the swap transactions, not Ticket.quote_paid.',
    tickets: out,
    totals: { reportedSpendRaw: sum('reportedSpendRaw'), measuredSwapOutRaw: sum('measuredSwapOutRaw'), tickets: out.length, matching: out.filter((r) => r.matches).length },
  }, null, 2));
}
const ordered = [...idx.tickets].sort((a, b) => a.createdAt - b.createdAt);
const queue = ordered.slice(FROM, LIMIT ? FROM + LIMIT : undefined);
for (const t of queue) {
  const m = await measureTicket(t, previousOf.get(t.pda));
  out.push({
    ticketPda: t.pda,
    ticketId: t.ticketId,
    ladderId: t.ladderId,
    buyer: t.owner,
    reportedSpendRaw: t.quotePaid,
    measuredSwapOutRaw: m.measuredRaw,
    matches: m.measuredRaw === t.quotePaid,
    swaps: m.swaps,
  });
  console.log(`${t.pda.slice(0, 8)} reported ${t.quotePaid} measured ${m.measuredRaw} ${m.measuredRaw === t.quotePaid ? 'MATCH' : 'DIFFERS'} (${m.swaps.length} swaps)`);
  flush(false);
}
flush(true);
const result = JSON.parse(readFileSync(dest, 'utf8'));
console.log(`\ntotals: reported ${units(result.totals.reportedSpendRaw)} mUSDC, measured ${units(result.totals.measuredSwapOutRaw)} mUSDC, ${result.totals.matching}/${result.totals.tickets} tickets match exactly`);
console.log(`wrote ${dest} (slot ${slot})`);
