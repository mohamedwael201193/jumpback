import fs from 'node:fs';
import { Connection, PublicKey } from '@solana/web3.js';

const F = JSON.parse(fs.readFileSync('src/public/friday-ladder.json', 'utf8'));
const team = JSON.parse(fs.readFileSync('../api/src/team-wallets.json', 'utf8'));
const audit = JSON.parse(fs.readFileSync('../api/src/audit-purchases.json', 'utf8'));
const cls = {};
for (const w of team.wallets || []) cls[w.pubkey] = w.class || 'unknown';
const audited = new Set((audit.purchases || []).map((p) => p.wallet));
const conn = new Connection('https://api.devnet.solana.com', 'confirmed');

for (const r of F.rungs) {
  const mint = new PublicKey(r.no);
  const sup = await conn.getTokenSupply(mint).then((s) => Number(s.value.uiAmountString)).catch(() => null);
  const accs = await conn.getProgramAccounts(new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'), {
    filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: r.no } }],
  }).catch((e) => { console.log('gpa failed', r.no, e.message); return []; });
  const holders = accs.map(({ account }) => {
    const d = account.data;
    const amount = Number(d.readBigUInt64LE(64));
    const owner = new PublicKey(d.subarray(32, 64)).toBase58();
    return { owner, amount: amount / 1e6 };
  }).filter((h) => h.amount > 0).sort((a, b) => b.amount - a.amount);
  console.log(`\n+${r.offsetBps / 100}% NO mint ${r.no} supply ${sup}`);
  for (const h of holders) {
    const k = cls[h.owner] || (audited.has(h.owner) ? 'audit-purchase' : 'UNCLASSIFIED');
    console.log(`   ${h.amount.toFixed(6)}  ${h.owner}  ${k}`);
  }
  if (holders.length === 0) console.log('   no holders');
}
