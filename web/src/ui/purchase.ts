// A purchase has to survive a reload, a refused signature and a closed tab.
//
// The rule here: the record is written before the first signature, every confirmed
// transaction is written into it, and what actually landed is read back from the chain
// rather than trusted from the record. A record that says "two swaps confirmed" is not
// evidence; a balance that is four dollars lighter is.
import type { Connection, PublicKey } from '@solana/web3.js';
import { FRIDAY, ticketPda, ata, USDC_MINT } from '../chain/friday';

export type Step = 'prep' | 'swap1' | 'swap2' | 'ticket';
export const STEP_ORDER: Step[] = ['prep', 'swap1', 'swap2', 'ticket'];

const KEY = 'jb.purchase.v1';

export interface PurchaseRecord {
  v: 1;
  wallet: string;
  ladder: number;
  startedAt: number;
  updatedAt: number;
  status: 'running' | 'stopped' | 'done';
  note?: string;
  /** mUSDC balance in raw units, read before the first signature. */
  preUsdc: number;
  /** YES balance per rung, in raw units, read before the first signature. */
  yesBefore: number[];
  prepSigs: string[];
  swapSigs: string[];
  ticketSig?: string;
  ticketId?: number;
}

export function newPurchase(wallet: string, preUsdc: number, yesBefore: number[]): PurchaseRecord {
  const now = Date.now();
  return {
    v: 1, wallet, ladder: FRIDAY.ladderId, startedAt: now, updatedAt: now,
    status: 'running', preUsdc, yesBefore, prepSigs: [], swapSigs: [],
  };
}

export function readPurchase(wallet: string): PurchaseRecord | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as PurchaseRecord;
    if (r.v !== 1 || r.wallet !== wallet || r.ladder !== FRIDAY.ladderId) return null;
    return r;
  } catch {
    return null;
  }
}

export function writePurchase(r: PurchaseRecord): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...r, updatedAt: Date.now() }));
  } catch { /* private mode: the purchase still runs, it just cannot be resumed */ }
}

export function clearPurchase(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}

export interface Landed {
  /** mUSDC spent since the record was opened, raw units. */
  spentUsdc: number;
  /** How many of the two swap transactions the chain says landed. */
  swaps: 0 | 1 | 2;
  ticket: string | null;
  ticketId: number | null;
  /** The step that still has to run, or 'done'. */
  next: Step | 'done';
}

const CREATED_AT_OFFSET = 234;
function createdAt(data: Uint8Array): number {
  const view = new DataView(data.buffer, data.byteOffset);
  return Number(view.getBigInt64(CREATED_AT_OFFSET, true));
}

/**
 * Read what actually happened. Ticket first: a ticket written after this record opened
 * means the purchase is complete, whatever the record believes.
 */
export async function reconcile(connection: Connection, wallet: PublicKey, rec: PurchaseRecord): Promise<Landed> {
  let spentUsdc = 0;
  try {
    const bal = await connection.getTokenAccountBalance(ata(USDC_MINT, wallet));
    spentUsdc = Math.max(0, rec.preUsdc - Number(bal.value.amount));
  } catch { /* balance unknown: fall back to the ticket check below */ }

  let ticket: string | null = null;
  let ticketId: number | null = null;
  for (const id of [1, 2, 3]) {
    const pda = ticketPda(wallet, FRIDAY.ladderId, id);
    try {
      const info = await connection.getAccountInfo(pda);
      if (!info || info.data.length < 242) continue;
      // A ticket that predates this purchase belongs to an earlier one.
      if (createdAt(info.data) * 1000 < rec.startedAt - 60_000) continue;
      ticket = pda.toBase58();
      ticketId = id;
    } catch { /* try the next id */ }
  }

  const swaps: 0 | 1 | 2 = spentUsdc >= 3_900_000 ? 2 : spentUsdc >= 1_900_000 ? 1 : 0;
  const next: Step | 'done' = ticket ? 'done' : swaps === 2 ? 'ticket' : swaps === 1 ? 'swap2' : 'swap1';
  return { spentUsdc, swaps, ticket, ticketId, next };
}

/** sendTransaction and confirmTransaction can both hang forever; this makes them end. */
export function withTimeout<T>(p: Promise<T>, ms = 90_000, what = 'The wallet did not answer'): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error(`${what} within ${Math.round(ms / 1000)} seconds.`)), ms);
    }),
  ]);
}
