import fs from 'node:fs';
import crypto from 'node:crypto';
import { Connection, PublicKey } from '@solana/web3.js';
const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
const pid = new PublicKey('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
const prog = await conn.getAccountInfo(pid, 'confirmed');
const pdAddr = new PublicKey(prog.data.subarray(4, 36));
const pd = await conn.getAccountInfo(pdAddr, 'confirmed');
const elf = pd.data.subarray(45);
console.log('programdata', pdAddr.toBase58(), 'bytes', pd.data.length, 'elf', elf.length);
console.log('sha256', crypto.createHash('sha256').update(elf).digest('hex'));
const meta = pd.data.subarray(0, 45);
console.log('slot(meta 4..12)', Number(meta.readBigUInt64LE(4)));
console.log('upgrade authority', new PublicKey(meta.subarray(13, 45)).toBase58());
// Friday ladder vaults
const F = JSON.parse(fs.readFileSync('src/public/friday-ladder.json', 'utf8'));
for (const r of F.rungs) {
  const m = await conn.getAccountInfo(new PublicKey(r.market), 'confirmed');
  const d = m.data;
  const g = (o) => Number(BigInt('0x' + Buffer.from(d.slice(o, o + 16)).reverse().toString('hex'))) / 2 ** 48;
  console.log(`+${r.offsetBps / 100}% vault_usdc-ish x=${g(208).toFixed(4)} y=${g(224).toFixed(4)}`);
}
