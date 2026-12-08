#!/usr/bin/env node
// Every wallet the demo drip funded, read from the funder's own transactions, and
// what each of them did afterwards.
//
//   cd api && npm run drip:visits            # prints, writes /downloads/drip-visits.md
//
// A visit is a transfer of the drip amount in lamports from the drip funder to a
// wallet that is not a program account. The drip amount and funder come from
// src/team-wallets.json (read from chain and from web/api/drip.ts), never typed
// here. For each visited wallet the table says whether it owns a ticket, how
// many, and how the address is classified: the recorded allowlist first, then
// nothing else. A visitor who bought stays a visitor.
import { writeFileSync } from 'node:fs';
import chainModule from '../src/chain.js';
import lifeModule from '../src/lifecycle.js';
import tractionModule from '../src/traction.js';
import teamFile from '../src/team-wallets.json' with { type: 'json' };

const chain = chainModule.default || chainModule;
const { rpc } = lifeModule.default || lifeModule;
const { finalizedSlot } = tractionModule.default || tractionModule;

const DRIP = teamFile.drip || {};
const FUNDER = DRIP.funder;
const LAMPORTS = Number(DRIP.solLamports || 0);
const dest = process.argv[2] || '/downloads/drip-visits.md';

if (!FUNDER || !LAMPORTS) throw new Error('team-wallets.json has no drip funder or amount');

const slot = await finalizedSlot();
const sigs = await rpc('getSignaturesForAddress', [FUNDER, { limit: 1000 }]);
const visits = new Map(); // destination -> { sig, slot, blockTime, lamports }
for (const s of sigs) {
  if (s.err) continue;
  const tx = await rpc('getTransaction', [s.signature, { maxSupportedTransactionVersion: 0, encoding: 'jsonParsed' }]);
  if (!tx || !tx.meta) continue;
  const keys = (tx.transaction.message.accountKeys || []).map((k) => (typeof k === 'string' ? k : k.pubkey));
  const i = keys.indexOf(FUNDER);
  if (i < 0) continue;
  const instructions = [
    ...(tx.transaction.message.instructions || []),
    ...((tx.meta.innerInstructions || []).flatMap((x) => x.instructions || [])),
  ];
  for (const ix of instructions) {
    const info = ix.parsed && ix.parsed.info;
    if (ix.program !== 'system' || !info || info.source !== FUNDER || !info.destination) continue;
    if (Number(info.lamports) !== LAMPORTS) continue;
    if (!visits.has(info.destination)) {
      visits.set(info.destination, { wallet: info.destination, sig: s.signature, slot: s.slot, blockTime: s.blockTime, lamports: Number(info.lamports) });
    }
  }
}

const idx = await chain.index();
const rows = [];
for (const v of visits.values()) {
  const mine = idx.tickets.filter((t) => t.owner === v.wallet);
  const cls = await chain.classify(v.wallet);
  rows.push({
    ...v,
    tickets: mine.length,
    ticketPdas: mine.map((t) => t.pda),
    ladderIds: [...new Set(mine.map((t) => t.ladderId))],
    walletClass: cls.walletClass,
    basis: cls.basis,
  });
}
rows.sort((a, b) => (a.blockTime || 0) - (b.blockTime || 0));

const bought = rows.filter((r) => r.tickets > 0);
const lines = [];
lines.push('# Demo drip visits, read from chain');
lines.push('');
lines.push(`Funder \`${FUNDER}\`, ${LAMPORTS} lamports per visit. Read at finalized slot **${slot}**. Each row is a transfer the funder made to a wallet; the ticket count comes from the Ticket PDAs.`);
lines.push('');
lines.push(`**${rows.length} wallets funded, ${bought.length} bought a ticket, ${rows.length - bought.length} never did.**`);
lines.push('');
lines.push('| # | Wallet | Funding tx | Slot | Tickets | Class |');
lines.push('| --- | --- | --- | --- | --- | --- |');
rows.forEach((r, i) => {
  lines.push(`| ${i + 1} | \`${r.wallet}\` | \`${r.sig.slice(0, 16)}…\` | ${r.slot} | ${r.tickets} | ${r.walletClass} |`);
});
lines.push('');
const never = rows.filter((r) => !r.tickets);
if (never.length) {
  lines.push(`The ${never.length} that never bought: ${never.map((r) => `\`${r.wallet.slice(0, 8)}…\``).join(', ')}. A funded wallet that never buys is a visit, not a user.`);
  lines.push('');
}
writeFileSync(dest, lines.join('\n'), 'utf8');
console.log(lines.join('\n'));
console.log(`\nwrote ${dest} (slot ${slot})`);
