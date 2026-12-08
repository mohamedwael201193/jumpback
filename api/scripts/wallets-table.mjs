#!/usr/bin/env node
// Every wallet that owns a ticket, with its ticket count and its class, generated
// from the Ticket PDAs rather than typed into a table.
//
//   cd api && npm run wallets:table            # prints, and writes /downloads/wallets-table.md
//   npm run wallets:table -- ./somewhere.md
//
// The owner list is the set of distinct Ticket.owner values from
// getProgramAccounts on the resolver program; the class comes from
// src/chain.js (recorded team list first, then funding from a recorded team
// wallet, then the demo drip shape, then unknown). Nothing here is hand-written,
// so a new buyer appears in the table the next time it runs, classified or not.
import { writeFileSync } from 'node:fs';
import chainModule from '../src/chain.js';
import tractionModule from '../src/traction.js';

const chain = chainModule.default || chainModule;
const { finalizedSlot } = tractionModule.default || tractionModule;

const dest = process.argv[2] || '/downloads/wallets-table.md';

// The public devnet RPC rate-limits, and this script makes one call per owner
// plus one per funding history. A 429 is a busy endpoint, not a failed row, so
// it is retried with backoff instead of killing the table.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(fn, tries = 5) {
  for (let i = 0; i < tries; i += 1) {
    try {
      return await fn();
    } catch (e) {
      const busy = /429|Too Many Requests|fetch failed|timed out/i.test(String(e && e.message));
      if (!busy || i === tries - 1) throw e;
      await sleep(800 * 2 ** i);
    }
  }
  return null;
}
const idx = await withRetry(() => chain.index());
const slot = await finalizedSlot();

const owners = [...new Set(idx.tickets.map((t) => t.owner))].sort();
const rows = [];
for (const owner of owners) {
  const cls = await withRetry(() => chain.classify(owner));
  const mine = idx.tickets.filter((t) => t.owner === owner);
  rows.push({
    owner,
    tickets: mine.length,
    rungs: mine.reduce((n, t) => n + t.markets.length, 0),
    ticketReportedSpendRaw: mine.reduce((n, t) => n + BigInt(t.quotePaid), 0n).toString(),
    walletClass: cls.walletClass,
    basis: cls.basis,
    evidence: cls.evidence,
    fundingSig: cls.funding && cls.funding.sig ? cls.funding.sig : null,
    fundingFrom: cls.funding && cls.funding.source ? cls.funding.source : null,
    fundingLamports: cls.funding && cls.funding.lamports ? cls.funding.lamports : null,
    firstPurchase: await withRetry(() => chain.firstPurchase(owner, idx.tickets)),
  });
}

const byClass = {};
for (const r of rows) byClass[r.walletClass] = (byClass[r.walletClass] || 0) + 1;
const unknown = rows.filter((r) => r.walletClass === 'unknown');
const classified = rows.length - unknown.length;

const lines = [];
lines.push('# Ticket owners, generated from chain');
lines.push('');
lines.push(`Read at ${idx.readAt}, finalized slot **${slot}**. Every row is a distinct \`Ticket.owner\` from \`getProgramAccounts\` on the resolver program, classified by src/chain.js. Nothing in this table is typed by hand.`);
lines.push('');
lines.push(`**${rows.length} owners found, ${classified} classified, ${unknown.length} unknown.**`);
lines.push('');
lines.push('| Owner | Tickets | Rungs | Reported spend (mUSDC) | Class | Why | Funding |');
lines.push('| --- | --- | --- | --- | --- | --- | --- |');
for (const r of rows) {
  const funding = r.fundingSig
    ? `${r.fundingLamports ? `${r.fundingLamports} lamports ` : ''}from \`${(r.fundingFrom || '?').slice(0, 8)}…\` tx \`${r.fundingSig.slice(0, 12)}…\``
    : (r.basis && /recorded/i.test(String(r.basis)) ? 'recorded list' : 'none read');
  lines.push(`| \`${r.owner}\` | ${r.tickets} | ${r.rungs} | ${Number(r.ticketReportedSpendRaw) / 1e6} | ${r.walletClass} | ${String(r.basis || '').replace(/\|/g, '/')} | ${funding} |`);
}
lines.push('');
lines.push(`Classes: ${Object.entries(byClass).map(([k, v]) => `${k} ${v}`).join(', ')}.`);
lines.push('');
if (unknown.length) {
  lines.push('Unknown owners, and why:');
  lines.push('');
  for (const r of unknown) lines.push(`- \`${r.owner}\`: ${r.basis}`);
  lines.push('');
}

writeFileSync(dest, lines.join('\n'), 'utf8');
console.log(lines.join('\n'));
console.log(`\n${rows.length} owners found, ${classified} classified, ${unknown.length} unknown. wrote ${dest} (slot ${slot})`);
