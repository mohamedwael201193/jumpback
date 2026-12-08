#!/usr/bin/env node
// Print the chain index the API serves, from devnet, so any number in a commit
// message, a doc or a slide can be reproduced:
//
//   cd api && npm run chain:index            # summary + every ladder
//   cd api && npm run chain:index -- --json  # the whole decoded index
//
// Reads the resolver program's own accounts (Ladder 70/tag 9, Round 174/tag 8,
// Ticket 242/tag 10) and classifies each buyer wallet by funding evidence. No
// database, no key, no wallet. Mainnet is refused.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const chain = require('../src/chain.js');

if (/mainnet/i.test(process.env.SOLANA_RPC_URL || '')) {
  console.error('refusing to run against mainnet: this repo is devnet only');
  process.exit(2);
}

const idx = await chain.index();
const nowSec = Math.floor(Date.now() / 1000);
const counts = chain.counts(idx, nowSec);
const rows = chain.rungRows(idx);
const buyers = [...new Set(idx.tickets.map((t) => t.owner))];

const wallets = [];
for (const w of buyers) {
  const cls = await chain.classify(w);
  const mine = idx.tickets.filter((t) => t.owner === w);
  wallets.push({
    pubkey: w,
    walletClass: cls.walletClass,
    basis: cls.basis,
    evidence: cls.evidence,
    tickets: mine.length,
    buyMusdcRaw: mine.reduce((n, t) => n + BigInt(t.quotePaid), 0n).toString(),
    claimableMusdcRaw: rows.filter((r) => r.buyer === w).reduce((n, r) => n + BigInt(r.claimableMusdcRaw || 0), 0n).toString(),
  });
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ readAt: idx.readAt, counts, wallets, ladders: idx.ladders, rounds: idx.rounds, tickets: idx.tickets, rows }, null, 2));
} else {
  console.log(`chain read at ${idx.readAt} (${idx.ms} ms, ${idx.accountsRead} accounts)`);
  console.log(JSON.stringify(counts, null, 2));
  console.log('\nladders:');
  for (const l of idx.ladders.sort((a, b) => Number(a.endTs) - Number(b.endTs))) {
    const rs = idx.rounds.filter((r) => r.ladderId === l.ladderId);
    const ts = idx.tickets.filter((t) => t.ladderId === l.ladderId);
    console.log(`  ${l.ladderId}  end ${new Date(l.endTs * 1000).toISOString()}  ${l.endTs > nowSec ? 'open  ' : 'ended '}  rounds ${rs.length} (${rs.filter((r) => r.state === 1).length} resolved)  tickets ${ts.length}  creator ${l.creator}`);
  }
  console.log('\nbuyer wallets:');
  for (const w of wallets) {
    console.log(`  ${w.pubkey}  ${w.walletClass.padEnd(18)} ${w.tickets} tickets  ${w.buyMusdcRaw} raw  ${w.basis}`);
  }
}
