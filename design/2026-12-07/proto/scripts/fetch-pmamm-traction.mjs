// Fetch REAL on-chain pm-AMM traction for the Payday Ticket prototype.
// Devnet only, read-only. No keys, no signing.
// Sources: create_round txs from TICKET-EVIDENCE.md §5 (each rung creates its
// pm-AMM market by CPI) + the composer market 8eD7wm98... (FACTS.md, G:3347).
// For each market: parse the Market account (layout verified live 2026-12-07:
// vault @144, end_ts @184, resolved @312, winning_side @313 — endTs and
// winning side reconciled against the recorded run), count signatures, sum USDC-in volume from vault deltas,
// collect distinct signers (team vs independent split).
// Fees are COMPUTED at the official 2% USDC-leg rate, labelled as such.
// Output: public/pmamm-traction.json (committed, with capture timestamp).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RPC = 'https://api.devnet.solana.com';
const PM_AMM = 'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y';
const MUSDC = '3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ';

// create_round txs, TICKET-EVIDENCE.md §5 (rungs 1-4, in order).
const CREATE_ROUND_TXS = [
  '5KjVAyWApDhbykwc1Q9oWhWdUi2Azz7qTs1NrapGb2mcJxHkDwBGLXDv5CpYi7EbMzmuxqwXjdPv7525SUAKw8CV',
  '3tFBgKJvSWpNDAZDJ8eKmUS98RYV7NuSTNNoWoHmSFnuhV3swFRsoetyVAxv2BwzUCoN7vbv5428zWN7MrDCecgJ',
  '2nCuFs9LG8E7YVaDEqfDfJnSyyqNwve5BhXJ1uxkGbowpbxxyZGZKwi4UMYPQCLtnvuBXtYNJSVyPaTeoVcKWGiX',
  '24E47joRssK5FjJfJDniAwg9aTUUWhkCx84VVPK1kuH8UCLEkx9U1qhRyKPVpSYW3Ybro1cMYtMt1xbDADrQaBbp',
];
const COMPOSER_MARKET = '8eD7wm98bNgG7e3omdD3tDa1Gg81VW4kTW7gP89LG5bt';

async function rpc(method, params, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: i + 1, method, params }),
    });
    const j = await r.json();
    if (!j.error && j.result !== undefined && j.result !== null) return j.result;
    await new Promise((s) => setTimeout(s, 800 * (i + 1)));
  }
  throw new Error(`RPC ${method} failed`);
}

function b64(b64s) {
  return Buffer.from(b64s, 'base64');
}
function i64LE(buf, off) {
  return buf.readBigInt64LE(off);
}
function pubkeyAt(buf, off) {
  // base58 encode 32 bytes
  const ALPH = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let x = 0n;
  for (let i = 0; i < 32; i++) x = (x << 8n) | BigInt(buf[off + i]);
  let s = '';
  while (x > 0n) { s = ALPH[Number(x % 58n)] + s; x /= 58n; }
  let zeros = 0;
  while (zeros < 32 && buf[off + zeros] === 0) zeros++;
  return '1'.repeat(zeros) + (s || '');
}

async function marketFromCreateTx(sig) {
  const tx = await rpc('getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
  if (!tx) throw new Error(`tx not found: ${sig}`);
  const keys = (tx.transaction.message.accountKeys || []).map((k) => (typeof k === 'string' ? k : k.pubkey));
  // The market account is owned by the pm-AMM program after creation.
  const infos = await rpc('getMultipleAccounts', [keys, { encoding: 'base64' }]);
  for (let i = 0; i < keys.length; i++) {
    const v = infos.value[i];
    if (v && v.owner === PM_AMM) {
      const data = b64(v.data[0]);
      return { address: keys[i], dataLen: data.length };
    }
  }
  throw new Error(`no pm-AMM-owned account in ${sig}`);
}

async function readMarket(address) {
  const acc = await rpc('getAccountInfo', [address, { encoding: 'base64' }]);
  if (!acc?.value) throw new Error(`market account missing: ${address}`);
  const data = b64(acc.value.data[0]);
  const vault = pubkeyAt(data, 144);
  const yesMint = pubkeyAt(data, 80);
  const noMint = pubkeyAt(data, 112);
  const endTs = Number(i64LE(data, 184));
  const resolved = data[312] === 1;
  const winningSide = data[313]; // 1 = YES, 2 = NO (rungs 1-2 YES -> 1, rungs 3-4 NO -> 2, verified live)
  const vaultBal = await rpc('getTokenAccountBalance', [vault]);
  const yesSupply = await rpc('getTokenSupply', [yesMint]);
  const noSupply = await rpc('getTokenSupply', [noMint]);
  return {
    address, dataLen: data.length, vault,
    vaultMusdc: Number(vaultBal.value.amount) / 1e6,
    yesMint, noMint,
    yesSupplyMusdc: Number(yesSupply.value.amount) / 1e6,
    noSupplyMusdc: Number(noSupply.value.amount) / 1e6,
    endTs, resolved, winningSide,
  };
}

const SWAP_DISC = 'f8c69e91e17587c8';
const DEPOSIT_DISC = 'f5633b199747e9f9';
const CLAIM_DISC = 'a1d7183b0eecf2dd';
const RESOLVE_DISC = '9b1750ad2e4a17ef';
// Anchor discriminators, first 8 bytes of the instruction data, decoded live
// 2026-12-07 from a known seed tx, buy tx, claim tx and resolve tx.

function b58dec(s) {
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(A.indexOf(c));
  let h = n.toString(16);
  if (h.length % 2) h = '0' + h;
  return Buffer.from(h, 'hex');
}
function pmKind(tx) {
  const ixs = [...(tx.transaction.message.instructions || []), ...((tx.meta.innerInstructions || []).flatMap((g) => g.instructions))];
  const discs = new Set();
  for (const ix of ixs) {
    if (ix.programId === PM_AMM && typeof ix.data === 'string') discs.add(b58dec(ix.data).subarray(0, 8).toString('hex'));
  }
  if (discs.has(SWAP_DISC)) return 'swap';
  if (discs.has(DEPOSIT_DISC)) return 'deposit';
  if (discs.has(CLAIM_DISC)) return 'claim';
  if (discs.has(RESOLVE_DISC)) return 'resolve';
  return 'other';
}

async function marketTrades(market) {
  const sigs = await rpc('getSignaturesForAddress', [market.address, { limit: 100 }]);
  const trades = [];
  const signers = new Set();
  for (const s of sigs) {
    const tx = await rpc('getTransaction', [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
    if (!tx?.meta) continue;
    signers.add(tx.transaction.message.accountKeys[0]?.pubkey ?? tx.transaction.message.accountKeys[0]);
    // Vault delta: USDC moved into/out of the market vault in this tx.
    const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === 'string' ? k : k.pubkey));
    const vaultIdx = keys.indexOf(market.vault);
    const preV = vaultIdx >= 0 ? (tx.meta.preTokenBalances || []).find((b) => b.accountIndex === vaultIdx) : null;
    const postV = vaultIdx >= 0 ? (tx.meta.postTokenBalances || []).find((b) => b.accountIndex === vaultIdx) : null;
    const delta = preV && postV ? (BigInt(postV.uiTokenAmount.amount) - BigInt(preV.uiTokenAmount.amount)) : 0n;
    const touchesPm = JSON.stringify(tx.transaction.message.instructions).includes(PM_AMM)
      || (tx.meta.innerInstructions || []).some((g) => JSON.stringify(g).includes(PM_AMM));
    trades.push({
      sig: s.signature, slot: s.slot, err: s.err ? JSON.stringify(s.err) : null,
      touchesPm, kind: touchesPm ? pmKind(tx) : 'other',
      vaultDeltaMusdc: Number(delta) / 1e6,
    });
  }
  return { trades, signers: [...signers] };
}

const slot = (await rpc('getSlot', []));

const markets = [];
for (let i = 0; i < CREATE_ROUND_TXS.length; i++) {
  const m = await marketFromCreateTx(CREATE_ROUND_TXS[i]);
  const info = await readMarket(m.address);
  const { trades, signers } = await marketTrades(info);
  // Volume counts SWAPS only. Seed deposits (deposit_liquidity) and claims
  // move the vault too but are not trades — counting them as volume would
  // inflate traction. Split is by Anchor discriminator, decoded live.
  const swaps = trades.filter((t) => t.kind === 'swap');
  const deposits = trades.filter((t) => t.kind === 'deposit');
  const claims = trades.filter((t) => t.kind === 'claim');
  const volumeMusdc = swaps.reduce((a, t) => a + t.vaultDeltaMusdc, 0);
  const seedMusdc = deposits.reduce((a, t) => a + t.vaultDeltaMusdc, 0);
  const claimedMusdc = claims.reduce((a, t) => a + t.vaultDeltaMusdc, 0); // negative: out of vault
  markets.push({
    rung: i + 1, kind: 'payday-ticket-rung', createRoundTx: CREATE_ROUND_TXS[i],
    ...info, tradeCount: trades.length, swapCount: swaps.length,
    volumeMusdc, seedMusdc, claimedMusdc, feeMusdcAt2pct: volumeMusdc * 0.02,
    signers, trades: trades.map((t) => ({ sig: t.sig, slot: t.slot, kind: t.kind, vaultDeltaMusdc: t.vaultDeltaMusdc, err: t.err })),
  });
  console.log(`rung ${i + 1}: market ${m.address} endTs=${info.endTs} resolved=${info.resolved} win=${info.winningSide} trades=${trades.length} swaps=${swaps.length} volume=${volumeMusdc.toFixed(6)} seed=${seedMusdc.toFixed(6)} claimed=${claimedMusdc.toFixed(6)} signers=${signers.length}`);
}

// Composer market (Weekback, FACTS.md / guide G:3347) — same program, separate product line.
const composer = await readMarket(COMPOSER_MARKET);
const cTrades = await marketTrades(composer);
const cSwaps = cTrades.trades.filter((t) => t.kind === 'swap');
const cDeposits = cTrades.trades.filter((t) => t.kind === 'deposit');
const cVol = cSwaps.reduce((a, t) => a + t.vaultDeltaMusdc, 0);
const cSeed = cDeposits.reduce((a, t) => a + t.vaultDeltaMusdc, 0);
const composerEntry = {
  rung: null, kind: 'composer-weekback-market', createRoundTx: null,
  ...composer, tradeCount: cTrades.trades.length, swapCount: cSwaps.length,
  volumeMusdc: cVol, seedMusdc: cSeed, claimedMusdc: 0, feeMusdcAt2pct: cVol * 0.02,
  signers: cTrades.signers,
  trades: cTrades.trades.map((t) => ({ sig: t.sig, slot: t.slot, kind: t.kind, vaultDeltaMusdc: t.vaultDeltaMusdc, err: t.err })),
};
console.log(`composer: trades=${cTrades.trades.length} swaps=${cSwaps.length} volume=${cVol.toFixed(6)} seed=${cSeed.toFixed(6)} signers=${cTrades.signers.length}`);

const ticketMarkets = markets;
const allSigners = new Set([...ticketMarkets.flatMap((m) => m.signers), ...cTrades.signers]);
const ticketVolume = ticketMarkets.reduce((a, m) => a + m.volumeMusdc, 0);
const ticketTrades = ticketMarkets.reduce((a, m) => a + m.tradeCount, 0);
const ticketSwaps = ticketMarkets.reduce((a, m) => a + m.swapCount, 0);
const ticketSeed = ticketMarkets.reduce((a, m) => a + m.seedMusdc, 0);

const out = {
  capturedAt: new Date().toISOString(),
  network: 'devnet',
  rpcSlot: slot,
  pmAmm: PM_AMM,
  musdcMint: MUSDC,
  method: 'Market accounts parsed from create_round txs (TICKET-EVIDENCE.md §5); per-tx kind by Anchor discriminator (swap f8c69e91e17587c8, deposit f5633b199747e9f9, claim a1d7183b0eecf2dd, resolve 9b1750ad2e4a17ef — decoded live); volume = sum of vault USDC deltas on SWAP txs only (seed deposits and claims excluded); fees = 2% of swap volume (official USDC-leg rate, computed, not observed). Signers are fee-payers of market txs.',
  sources: [
    'TICKET-EVIDENCE.md §5 create_round txs (rungs 1-4)',
    'FACTS.md composer market 8eD7wm98... (guide G:3347)',
    'pm-AMM Market account layout verified live 2026-12-07 (vault @144, end_ts @184, resolved @312, winning_side @313 — endTs and winning side reconciled against the recorded run)',
  ],
  // Traction split: every signer observed is a team throwaway wallet.
  // Round 11 §10: zero independent users across all candidates — no outside
  // wallet has traded on any of these markets. Independent count is 0 by
  // evidence, not by omission.
  traction: {
    usersTeam: allSigners.size,
    usersIndependent: 0,
    usersTotal: allSigners.size,
    tradesTicketMarkets: ticketTrades,
    swapsTicketMarkets: ticketSwaps,
    volumeTicketMusdc: ticketVolume,
    seedTicketMusdc: ticketSeed,
    feesTicketMusdcAt2pct: ticketVolume * 0.02,
    tradesAllMarkets: ticketTrades + cTrades.trades.length,
    swapsAllMarkets: ticketSwaps + cSwaps.length,
    volumeAllMusdc: ticketVolume + cVol,
    feesAllMusdcAt2pct: (ticketVolume + cVol) * 0.02,
  },
  ticketMarkets,
  composerMarket: composerEntry,
};
writeFileSync(join(__dirname, '..', 'public', 'pmamm-traction.json'), JSON.stringify(out, null, 2));
console.log('wrote public/pmamm-traction.json');
console.log(JSON.stringify(out.traction, null, 2));
