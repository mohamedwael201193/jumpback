// A purchase has to survive a reload, a refused signature and a closed tab.
//
// The rule here: the record is written before the first signature, every confirmed
// transaction is written into it, and what actually landed is read back from the chain
// rather than trusted from the record. A record that says "two swaps confirmed" is not
// evidence; a balance that is four dollars lighter is.
import { PublicKey, type Connection } from '@solana/web3.js';
import { FRIDAY, ticketPda, ata, USDC_MINT } from '../chain/friday';

export type Step = 'prep' | 'swap1' | 'swap2' | 'swap3' | 'swap4' | 'ticket';
export const STEP_ORDER: Step[] = ['prep', 'swap1', 'swap2', 'swap3', 'swap4', 'ticket'];

const KEY = 'jb.purchase.v1';

export interface PurchaseRecord {
  v: 1;
  /** Identifies this purchase and nothing else. Two purchases by one wallet are two nonces. */
  nonce: string;
  wallet: string;
  ladder: number;
  /** When this purchase began, in the chain's clock when that could be read. */
  startedAt: number;
  /** 'chain' when startedAt came from the cluster, 'local' when it is the browser clock. */
  startedAtSource: 'chain' | 'local';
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

function uid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* fall through */ }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The cluster's clock, not the laptop's. The program stamps a ticket's created_at from the
 * cluster clock, so a purchase's start has to be in that clock too or the comparison drifts by
 * whatever the browser's clock is off by.
 */
export async function chainNow(connection: Connection): Promise<{ ms: number; source: 'chain' | 'local' }> {
  try {
    const slot = await connection.getSlot('confirmed');
    const t = await connection.getBlockTime(slot);
    if (t && t > 0) return { ms: t * 1000, source: 'chain' };
  } catch { /* the purchase still runs on the local clock */ }
  return { ms: Date.now(), source: 'local' };
}

export function newPurchase(
  wallet: string, preUsdc: number, yesBefore: number[], start: { ms: number; source: 'chain' | 'local' },
): PurchaseRecord {
  const now = Date.now();
  return {
    v: 1, nonce: uid(), wallet, ladder: FRIDAY.ladderId,
    startedAt: start.ms, startedAtSource: start.source, updatedAt: now,
    // Empty, always: a purchase inherits no signature, no balance and no start from an earlier one.
    status: 'running', preUsdc, yesBefore, prepSigs: [], swapSigs: [],
  };
}

/** Whether a record can be resumed as the purchase it claims to be. */
export function isResumable(r: PurchaseRecord | null): r is PurchaseRecord {
  if (!r) return false;
  if (r.status === 'done') return false;      // finished: the next purchase is a new one
  if (!r.nonce) return false;                 // written before purchases had an identity
  if (typeof r.startedAt !== 'number' || r.startedAt <= 0) return false;
  return true;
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
  /** Whether the token accounts the prep step creates already exist for this wallet. */
  prepDone: boolean;
  /** How many of the four one-rung swap transactions the chain says landed. */
  swaps: number;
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
      // Only an account created after THIS purchase began can be its ticket. The old allowance
      // of a minute either side let an earlier purchase's ticket be credited to a later one,
      // which writes a ticket claiming a spend that never happened. The only slack left is for a
      // start anchored to the browser clock instead of the cluster's.
      const slack = rec.startedAtSource === 'chain' ? 0 : 3_000;
      if (createdAt(info.data) * 1000 < rec.startedAt - slack) continue;
      ticket = pda.toBase58();
      ticketId = id;
    } catch { /* try the next id */ }
  }

  // One swap per rung, 1 mUSDC each, so the spend counts the rungs that landed. The app's swaps
  // measure 698k-751k CU each (Ticket.tsx), so pairing two exceeds the 1.4M cap and the purchase
  // aborted on the second one; the demo run's lighter two-swap transactions (911,693 CU for two)
  // are a different shape. One per transaction is what fits today.
  const swaps = spentUsdc >= 3_900_000 ? 4 : spentUsdc >= 2_900_000 ? 3 : spentUsdc >= 1_900_000 ? 2 : spentUsdc >= 900_000 ? 1 : 0;

  // Zero spent cannot tell "prep never ran" from "prep ran and no swap landed". The token
  // accounts can: the prep step creates the four YES accounts, so if they exist the setup
  // already happened and resuming at prep would be a wasted prompt (and, before this, a
  // dead end: the swap died on AccountNotInitialized when prep had not run either).
  let prepDone = false;
  if (spentUsdc === 0 && !ticket) {
    try {
      const have = await Promise.all(FRIDAY.rungs.map(async (r) => {
        const info = await connection.getAccountInfo(ata(new PublicKey(r.yes), wallet));
        return !!info;
      }));
      prepDone = have.every(Boolean);
    } catch { prepDone = false; }
  } else if (spentUsdc > 0 || ticket) {
    prepDone = true;
  }

  const next: Step | 'done' = ticket
    ? 'done'
    : swaps >= 4
      ? 'ticket'
      : swaps > 0
        ? (`swap${swaps + 1}` as Step)
        : prepDone ? 'swap1' : 'prep';
  return { spentUsdc, prepDone, swaps, ticket, ticketId, next };
}

/**
 * Confirm a signature by asking the RPC for its status over HTTP.
 *
 * web3's confirmTransaction subscribes over a websocket, and the app's endpoint is the
 * same-origin JSON-RPC proxy, which serves POST and nothing else. So the subscription never
 * connects, the promise never resolves, and it finally throws "block height exceeded" on a
 * transaction that landed seconds earlier: the first purchase died that way with its first
 * transaction already finalised on chain. This asks the same endpoint the reads use.
 */
export async function confirmSig(connection: Connection, sig: string, ms = 90_000): Promise<void> {
  const deadline = Date.now() + ms;
  for (;;) {
    try {
      const st = await connection.getSignatureStatuses([sig], { searchTransactionHistory: true });
      const s = st?.value?.[0];
      if (s) {
        if (s.err) throw new Error(`the transaction failed on chain: ${JSON.stringify(s.err)}`);
        if (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized') return;
      }
    } catch (e) {
      // A chain error is the answer, not a retry; a failed read is not.
      if (e instanceof Error && e.message.startsWith('the transaction failed on chain')) throw e;
    }
    if (Date.now() > deadline) throw new Error('The network did not confirm the transaction within 90 seconds.');
    await new Promise((r) => setTimeout(r, 1200));
  }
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
