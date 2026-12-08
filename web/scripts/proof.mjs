// Generates src/public/proof.json from devnet. Nothing is typed by hand: every
// field is read from the round accounts, the record_print log or a claim tx.
//   node scripts/proof.mjs [ladderId]
import fs from 'node:fs';
import { Connection, PublicKey } from '@solana/web3.js';

const RPC = 'https://api.devnet.solana.com';
const PID = new PublicKey('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
const USDC_MINT = '3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const wantId = process.argv[2] ? Number(process.argv[2]) : null;
const src = JSON.parse(fs.readFileSync('src/public/settled-ladder.json', 'utf8'));
if (wantId && src.ladderId !== wantId) {
  console.error(`settled-ladder.json holds ladder ${src.ladderId}, not ${wantId}. Point the file at the ladder you mean.`);
  process.exit(1);
}

const c = new Connection(RPC, 'confirmed');
const rpc = async (fn) => { for (let i = 0; i < 6; i++) { try { return await fn(); } catch (e) { await sleep(700 * (i + 1)); } } throw new Error('rpc gave up'); };

const out = { ladderId: src.ladderId, endTs: src.endTs, generatedAt: new Date().toISOString(), source: 'devnet rpc', rounds: [] };

for (const r of src.rounds) {
  const idBuf = Buffer.alloc(8); idBuf.writeBigUInt64LE(BigInt(r.roundId));
  const [roundPda] = PublicKey.findProgramAddressSync([Buffer.from('round'), idBuf], PID);
  const round = { roundId: r.roundId, offsetBps: r.offsetBps, strikeRaw: r.strikeRaw, strikeUsd: r.strikeUsd, market: r.market, printRaw: r.printRaw ?? null, printUsd: r.printUsd ?? null, printPub: r.printPub ?? null, prevPub: null, printSig: null, resolveSig: null, resolvedAt: r.resolvedAt ?? null, outcome: r.outcome ?? 0, claim: null };

  const sigs = (await rpc(() => c.getSignaturesForAddress(roundPda, { limit: 25 }))).slice().reverse();
  for (const s of sigs) {
    if (s.err) continue;
    const tx = await rpc(() => c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }));
    for (const l of (tx?.meta?.logMessages ?? [])) {
      if (l.includes('print recorded') && !round.printSig) {
        round.printSig = s.signature;
        const m = l.match(/prev_publish_time=(\d+)/);
        if (m) round.prevPub = Number(m[1]);
      }
      if (l.includes('resolved round=') && !round.resolveSig) round.resolveSig = s.signature;
    }
    await sleep(120);
  }

  const msigs = await rpc(() => c.getSignaturesForAddress(new PublicKey(r.market), { limit: 40 }));
  for (const s of msigs) {
    if (s.err) continue;
    const tx = await rpc(() => c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }));
    const logs = tx?.meta?.logMessages ?? [];
    if (!logs.some((l) => l.includes('Instruction: ClaimWinnings'))) continue;
    let amount = 0;
    const pre = tx.meta.preTokenBalances ?? [], post = tx.meta.postTokenBalances ?? [];
    for (const p of post) {
      if (p.mint !== USDC_MINT) continue;
      const before = pre.find((q) => q.accountIndex === p.accountIndex)?.uiTokenAmount?.amount ?? '0';
      const d = BigInt(p.uiTokenAmount.amount) - BigInt(before);
      if (d > 0n) amount += Number(d);
    }
    round.claim = { sig: s.signature, amountRaw: amount };
    break;
  }
  console.log(`round ${r.roundId}: print ${round.printSig ? 'yes' : 'no'} prev ${round.prevPub ?? 'not logged'} resolve ${round.resolveSig ? 'yes' : 'no'} claim ${round.claim ? (round.claim.amountRaw / 1e6).toFixed(6) : 'unclaimed'}`);
  out.rounds.push(round);
  await sleep(200);
}

fs.writeFileSync('src/public/proof.json', JSON.stringify(out, null, 2));
console.log('wrote src/public/proof.json');
