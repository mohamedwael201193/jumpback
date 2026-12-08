// What a purchase actually did.
//
// A token balance is not a receipt. A wallet can hold several token accounts for the
// same mint, and the ticket account stores the balances it saw when it was written,
// which is history across every ticket that wallet ever bought. So a receipt is
// rebuilt from the transactions themselves: the two swaps carry the token deltas, and
// a delta is what the buyer received at that moment.
import { FRIDAY } from './friday';

// One path, no dead first attempt: same-origin /api/rpc in a browser (where
// "/rpc" is rewritten to the SPA and answers with HTML), the public devnet
// endpoint elsewhere.
const PATHS = [typeof window !== 'undefined' ? `${window.location.origin}/api/rpc` : 'https://api.devnet.solana.com'];
const YES_MINTS: string[] = FRIDAY.rungs.map((r) => r.yes);
const USDC: string = FRIDAY.usdcMint;

async function call(path: string, method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const j = (await res.json()) as { error?: { message?: string }; result?: unknown };
  if (j.error) throw new Error(j.error.message || 'RPC read failed');
  return j.result;
}

export interface PurchaseReceipt {
  writeSig: string;
  swapSigs: string[];
  at: number;
  /** YES received per rung, in raw 6-decimal units, ladder order. */
  yesRaw: number[];
  /** mUSDC paid in total, in raw 6-decimal units. */
  usdRaw: number;
  /** true when every rung's delta was found in the swaps. */
  complete: boolean;
}

interface SigRow { signature: string; blockTime?: number | null; err?: unknown }
interface Bal { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } }
interface ParsedTx { meta?: { preTokenBalances?: Bal[]; postTokenBalances?: Bal[] } | null }

/**
 * Rebuild one ticket's purchase from chain. Bounded on purpose: the swaps land within
 * seconds of the ticket write, so only signatures from the five minutes before it are
 * read, and the scan stops as soon as all four rungs have a delta.
 */
export async function fetchPurchase(owner: string, ticket: string): Promise<PurchaseReceipt> {
  let lastErr: unknown = null;
  for (const path of PATHS) {
    try {
      const sigs = (await call(path, 'getSignaturesForAddress', [ticket, { limit: 3 }])) as SigRow[];
      const write = (sigs || []).find((s) => !s.err && s.blockTime);
      if (!write || !write.blockTime) continue;

      const history = (await call(path, 'getSignaturesForAddress', [owner, { limit: 14, before: write.signature }])) as SigRow[];
      const candidates = (history || [])
        .filter((s) => !s.err && s.blockTime && write.blockTime! - s.blockTime <= 300)
        .slice(0, 8);

      const yesRaw = [0, 0, 0, 0];
      let usdRaw = 0;
      const swapSigs: string[] = [];

      for (const c of candidates) {
        if (yesRaw.every((v) => v > 0)) break;
        const tx = (await call(path, 'getTransaction', [
          c.signature,
          { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 },
        ])) as ParsedTx;
        const meta = tx?.meta;
        if (!meta) continue;
        const pre = new Map<number, number>();
        for (const b of meta.preTokenBalances || []) pre.set(b.accountIndex, Number(b.uiTokenAmount.amount));
        let moved = 0;
        let spent = 0;
        for (const b of meta.postTokenBalances || []) {
          const after = Number(b.uiTokenAmount.amount);
          const delta = after - (pre.get(b.accountIndex) ?? 0);
          if (!delta || b.owner !== owner) continue;
          const rung = YES_MINTS.indexOf(b.mint);
          if (rung >= 0 && delta > 0) {
            yesRaw[rung] += delta;
            moved += 1;
          }
          if (b.mint === USDC && delta < 0) spent += -delta;
        }
        if (moved > 0) {
          swapSigs.push(c.signature);
          usdRaw += spent;
        }
      }

      return {
        writeSig: write.signature,
        swapSigs,
        at: write.blockTime,
        yesRaw,
        usdRaw,
        complete: yesRaw.every((v) => v > 0),
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('The devnet RPC did not answer.');
}

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
