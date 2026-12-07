// FridayBuy — the live quoter + real buy for the Friday ladder
// (1797019200, end Fri 11 Dec 2026 20:00 UTC). Devnet only.
//
// Flow (auth decision §3.2, review-before-sign): live quote (no wallet
// needed) → review → four wallet approvals, one tx at a time:
//   1. Prepare accounts (ATA creates — no money moves)
//   2. Buy rungs 1+2 (2 swaps, 1 mUSDC each)
//   3. Buy rungs 3+4 (2 swaps, 1 mUSDC each)
//   4. Create the ticket (tokens_per_rung = actual YES balances)
// Never batch approvals; never send the next tx if the previous fails or
// is rejected. A rejection is a normal outcome: "nothing was bought,
// nothing was charged", draft intact. Every send is followed by
// confirmation polling; on timeout the signature is shown with "check the
// explorer" instead of a claimed success or failure.
//
// The buy button is disabled with a plain reason until: wallet connected
// + quote LIVE and fresh (< 60 s) + 4 mUSDC + 0.05 SOL + a free ticket
// slot + no YES already held on this ladder.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Transaction, type Connection, type PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import {
  BUY_RAW_PER_RUNG, CU_BUY, CU_PREP, CU_TICKET, FRIDAY, MAX_COST_RAW,
  MIN_OUT_BPS, NEED_SOL_LAMPORTS, NEED_USDC_RAW, buildPrepIx, buildSwapIx,
  buildTicketIx, cuIx, fetchFridayQuote, findFreeTicketId, getFridayHoldings,
  type FridayHoldings, type FridayQuote, type FridayQuoteResult,
} from '../friday';
import { fmtUsd, go, txUrl } from '../live';
import { CopyHash } from './CopyHash';
import { ConnectWalletButton, NoWalletPanel } from './ConnectWalletButton';

const POLL_MS = 30_000;
const FRESH_MS = 60_000;

type FlowStep = 'idle' | 'prepping' | 'buy1' | 'buy2' | 'ticket' | 'done';

function isRejection(e: unknown): boolean {
  const m = (e as Error)?.message ?? String(e ?? '');
  return /rejected|declined|denied|user cancelled|cancelled/i.test(m);
}

/** Sign + send + confirm one legacy tx, keeping the signature throughout. */
async function sendTx(
  connection: Connection,
  signTransaction: (tx: Transaction) => Promise<Transaction>,
  feePayer: PublicKey,
  ixs: TransactionInstruction[],
): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction();
  tx.add(...ixs);
  tx.feePayer = feePayer;
  tx.recentBlockhash = blockhash;
  const signed = await signTransaction(tx);
  const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false, maxRetries: 3 });
  try {
    const conf = await connection.confirmTransaction(
      { signature: sig, blockhash, lastValidBlockHeight }, 'confirmed',
    );
    if (conf.value.err) {
      const err = new Error(`Transaction failed on chain: ${JSON.stringify(conf.value.err)}`) as Error & { sig?: string };
      err.sig = sig;
      throw err;
    }
  } catch (e) {
    if ((e as Error & { sig?: string }).sig) throw e;
    const err = new Error(
      `Confirmation timed out — the transaction may still confirm. Check the explorer for ${sig}.`,
    ) as Error & { sig?: string };
    err.sig = sig;
    throw err;
  }
  return sig;
}

export function FridayBuy() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { publicKey, connected, signTransaction } = wallet;
  const [quoteRes, setQuoteRes] = useState<FridayQuoteResult | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [holdings, setHoldings] = useState<FridayHoldings | null>(null);
  const [step, setStep] = useState<FlowStep>('idle');
  const [sigs, setSigs] = useState<{ prep?: string; buy1?: string; buy2?: string; ticket?: string }>({});
  const [ticketId, setTicketId] = useState<number | null>(null);
  const [ticketYes, setTicketYes] = useState<number[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const pollQuote = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetchFridayQuote(ctrl.signal);
      setQuoteRes(res);
      setQuoteErr(null);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setQuoteErr('Live quote read failed — retrying.');
    }
  }, []);
  useEffect(() => {
    void pollQuote();
    const id = window.setInterval(() => void pollQuote(), POLL_MS);
    return () => { window.clearInterval(id); abortRef.current?.abort(); };
  }, [pollQuote]);

  // Escape closes the review panel (review-before-act, dashboard.md §4).
  useEffect(() => {
    if (!reviewOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setReviewOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reviewOpen]);

  const refreshHoldings = useCallback(async () => {
    if (!publicKey) { setHoldings(null); return; }
    try { setHoldings(await getFridayHoldings(connection, publicKey)); } catch { /* stays null */ }
  }, [connection, publicKey]);
  useEffect(() => { void refreshHoldings(); }, [refreshHoldings]);

  const quote: FridayQuote | null = quoteRes?.tag === 'LIVE' ? quoteRes.quote : null;
  const quoteFresh = !!quote && Date.now() - new Date(quote.fetchedAt).getTime() < FRESH_MS;
  const reasons: string[] = quoteRes?.tag === 'UNAVAILABLE' ? quoteRes.reasons : [];
  const heldYes = holdings ? holdings.yesRaw.reduce((a, b) => a + b, 0) : 0;
  const hasUsdc = !!holdings && holdings.usdcRaw >= NEED_USDC_RAW;
  const hasSol = !!holdings && holdings.solLamports >= NEED_SOL_LAMPORTS;
  const busy = step !== 'idle' && step !== 'done';

  let disabledReason: string | null = null;
  if (!connected || !publicKey) disabledReason = 'Connect a wallet to buy.';
  else if (!quote) disabledReason = 'No live quote — the Friday ladder cannot be priced right now.';
  else if (!quoteFresh) disabledReason = 'The quote is stale — wait for the next live refresh.';
  else if (heldYes > 0) disabledReason = 'You already hold YES on this ladder — this panel only buys a first ticket.';
  else if (!hasUsdc) disabledReason = `Need 4 mUSDC — you have ${holdings ? fmtUsd(holdings.usdcRaw / 1e6) : '$0'}.`;
  else if (!hasSol) disabledReason = 'Need at least 0.05 SOL for fees and account rent.';
  else if (!signTransaction) disabledReason = 'This wallet cannot sign transactions.';

  const runBuy = useCallback(async () => {
    if (!publicKey || !signTransaction || !quote) return;
    setError(null);
    setSigs({});
    setTicketYes(null);
    // Local progress for the rejection message — the setSigs state is not
    // current inside this same invocation.
    let bought = false;
    try {
      // Ticket slot + pre-buy balances, read BEFORE buy 1 (the ticket ix
      // verifies actual spend against preUsdc).
      const freeId = await findFreeTicketId(connection, publicKey);
      if (freeId === null) {
        setError('No free ticket slot on this ladder for your wallet.');
        return;
      }
      setTicketId(freeId);
      const before = await getFridayHoldings(connection, publicKey);
      const preUsdc = before.usdcRaw;
      if (before.yesRaw.reduce((a, b) => a + b, 0) > 0) {
        setError('You already hold YES on this ladder — this panel only buys a first ticket.');
        return;
      }
      if (before.usdcRaw < NEED_USDC_RAW) {
        setError(`Need 4 mUSDC — you have ${fmtUsd(before.usdcRaw / 1e6)}.`);
        return;
      }
      // Fresh quote right before signing: minOuts from the live pools.
      const fresh = await fetchFridayQuote(new AbortController().signal);
      if (fresh.tag !== 'LIVE') {
        setError('The live quote went away before signing — nothing was sent. Refresh the quote and try again.');
        return;
      }
      const minOuts = fresh.quote.rungs.map((r) => Math.floor((r.yesOutRaw * MIN_OUT_BPS) / 10000));

      setStep('prepping');
      const prepSig = await sendTx(connection, signTransaction, publicKey,
        [cuIx(CU_PREP), ...buildPrepIx(publicKey)]);
      setSigs((s) => ({ ...s, prep: prepSig }));

      setStep('buy1');
      const buy1Sig = await sendTx(connection, signTransaction, publicKey, [
        cuIx(CU_BUY),
        buildSwapIx(publicKey, 1, BUY_RAW_PER_RUNG, minOuts[0]),
        buildSwapIx(publicKey, 2, BUY_RAW_PER_RUNG, minOuts[1]),
      ]);
      setSigs((s) => ({ ...s, buy1: buy1Sig }));
      bought = true;

      setStep('buy2');
      const buy2Sig = await sendTx(connection, signTransaction, publicKey, [
        cuIx(CU_BUY),
        buildSwapIx(publicKey, 3, BUY_RAW_PER_RUNG, minOuts[2]),
        buildSwapIx(publicKey, 4, BUY_RAW_PER_RUNG, minOuts[3]),
      ]);
      setSigs((s) => ({ ...s, buy2: buy2Sig }));

      // Actual YES balances after the buys — the ticket records what the
      // wallet really holds (r6 standalone fallback).
      const after = await getFridayHoldings(connection, publicKey);
      setTicketYes(after.yesRaw);
      setStep('ticket');
      const ticketSig = await sendTx(connection, signTransaction, publicKey, [
        cuIx(CU_TICKET),
        buildTicketIx(publicKey, freeId, after.yesRaw, preUsdc),
      ]);
      setSigs((s) => ({ ...s, ticket: ticketSig }));
      setStep('done');
      void refreshHoldings();
    } catch (e) {
      const sig = (e as Error & { sig?: string }).sig;
      if (isRejection(e)) {
        setError(
          `Signature rejected in wallet — nothing was bought, nothing was charged.${bought ? ' The buys already confirmed stay in your wallet.' : ''}`,
        );
      } else {
        setError(`${(e as Error).message || 'The transaction failed.'}${sig ? ` Signature: ${sig} — check the explorer.` : ''}`);
      }
      setStep('idle');
    }
  }, [connection, publicKey, quote, refreshHoldings, signTransaction]);

  const stepLabel: Record<FlowStep, string> = {
    idle: '', prepping: 'Preparing accounts…', buy1: 'Buying rungs 1–2…',
    buy2: 'Buying rungs 3–4…', ticket: 'Creating the ticket…', done: '',
  };

  return (
    <div className="jb-app-buy" aria-label="Buy the Friday ladder">
      <div className="jb-app-buy__head">
        <div>
          <h3>Buy the Friday ladder</h3>
          <p>
            Ladder {FRIDAY.ladderId} · ends Fri 11 Dec 2026 20:00 UTC · S0 ${FRIDAY.baseSolUsd.toFixed(4)} ·
            strikes ${FRIDAY.rungs.map((r) => r.strikeUsd.toFixed(4)).join(' / ')}
          </p>
        </div>
        <span className={`jb-tag ${quote && quoteFresh ? 'jb-tag--live' : 'jb-tag--recorded'}`}>
          {quote && quoteFresh ? `LIVE · slot ${quote.slot}` : quote ? 'STALE QUOTE' : 'NO QUOTE'}
        </span>
      </div>

      {quoteErr && <p className="jb-app-buy__err" role="alert">{quoteErr}</p>}
      {quoteRes?.tag === 'UNAVAILABLE' && (
        <div className="jb-app-buy__err" role="alert">
          <b>The Friday ladder cannot be quoted live.</b>
          <ul>{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}

      {quote && (
        <table className="jb-app-buy__table">
          <thead>
            <tr><th>Rung</th><th>Jump</th><th>Strike</th><th>YES you get</th><th>Cost</th><th>YES price</th></tr>
          </thead>
          <tbody>
            {quote.rungs.map((r) => (
              <tr key={r.rung}>
                <td><b>R{r.rung}</b></td>
                <td className="jb-mono">+{r.offsetBps / 100}%</td>
                <td className="jb-mono">${r.strikeUsd.toFixed(4)}</td>
                <td className="jb-mono"><b>{r.yesOut.toFixed(4)} YES</b></td>
                <td className="jb-mono">$1.00</td>
                <td className="jb-mono">${r.priceYes.toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={6}>
              <span>Total <b>{fmtUsd(quote.totalGrossUsd)}</b> · fee 2% <b>{fmtUsd(quote.totalFeeUsd)}</b> · max you pay <b>{fmtUsd(quote.maxPayUsd)}</b> · worst case <b>{fmtUsd(quote.worstCaseUsd)}</b> · max payout if all four land <b>{fmtUsd(quote.maxPayoutUsd)}</b></span>
            </td></tr>
          </tfoot>
        </table>
      )}
      {quote && (
        <p className="jb-app-buy__fresh">
          Quote read {new Date(quote.fetchedAt).toISOString().slice(0, 19).replace('T', ' ')} UTC · slot {quote.slot} ·
          refreshes every 30 s · each landed rung pays its YES balance (${quote.payoutPerRungUsd.map((p) => p.toFixed(2)).join(' / ')}) ·
          no jump pays $0. Devnet only — test money, never mainnet.
        </p>
      )}

      {connected && publicKey && holdings && (
        <p className="jb-app-buy__balance">
          Your wallet: <b>{fmtUsd(holdings.usdcRaw / 1e6)} mUSDC</b> · <b>{(holdings.solLamports / 1e9).toFixed(4)} SOL</b>
          {heldYes > 0 && <> · YES held: <b>{(heldYes / 1e6).toFixed(4)}</b></>}
          {(!hasUsdc || !hasSol) && (
            <> — test mUSDC comes from the team&rsquo;s working wallet; test SOL from the{' '}
              <a href="https://faucet.solana.com/" target="_blank" rel="noreferrer">official devnet faucet ↗</a>.
              See <a href="/how" onClick={(e) => { e.preventDefault(); go('/how'); }}>the faucets on /how</a>.</>
          )}
        </p>
      )}
      {connected && !publicKey && <p className="jb-app-buy__balance">Wallet connected.</p>}
      {!connected && (
        <NoWalletPanel />
      )}

      {error && <p className="jb-app-buy__err" role="alert">{error}</p>}
      {busy && <p className="jb-app-buy__progress" role="status">{stepLabel[step]} Approve in your wallet — one transaction at a time.</p>}
      {(sigs.prep || sigs.buy1 || sigs.buy2 || sigs.ticket) && (
        <div className="jb-app-buy__sigs">
          {sigs.prep && <div><span>Prepare accounts</span><CopyHash sig={sigs.prep} /></div>}
          {sigs.buy1 && <div><span>Buy rungs 1–2</span><CopyHash sig={sigs.buy1} /></div>}
          {sigs.buy2 && <div><span>Buy rungs 3–4</span><CopyHash sig={sigs.buy2} /></div>}
          {sigs.ticket && <div><span>Create ticket</span><CopyHash sig={sigs.ticket} /></div>}
        </div>
      )}

      {step === 'done' && ticketId !== null && ticketYes && (
        <div className="jb-app-buy__receipt" role="status">
          <b>Ticket {ticketId} created on ladder {FRIDAY.ladderId}.</b>
          <span>Planned $100 · YES per rung {ticketYes.map((y) => (y / 1e6).toFixed(4)).join(' / ')} ·
            quote paid $4.00 · max cost $4.05 · your YES is in your wallet.</span>
          <span><a href={txUrl(sigs.ticket!)} target="_blank" rel="noreferrer">Ticket transaction ↗</a></span>
        </div>
      )}

      <div className="jb-app-buy__actions">
        {!reviewOpen && step !== 'done' && (
          <button
            type="button"
            className="jb-btn jb-btn--secondary"
            disabled={!quote || !quoteFresh}
            onClick={() => setReviewOpen(true)}
          >
            Review before you buy
          </button>
        )}
        {reviewOpen && (
          <div className="jb-app-buy__review" aria-label="Review before you buy">
            <h4>Review — read this before your wallet opens</h4>
            <dl>
              <div><dt>Planned buy</dt><dd>$100</dd></div>
              <div><dt>Ticket price</dt><dd>$4.00 (1 mUSDC per rung)</dd></div>
              <div><dt>Fee (2% on the USDC leg)</dt><dd>{quote ? fmtUsd(quote.totalFeeUsd) : '—'}</dd></div>
              <div><dt>Max you pay</dt><dd>{quote ? fmtUsd(quote.maxPayUsd) : '—'} — the on-chain max_cost guard; a worse quote is refused, nothing is spent</dd></div>
              <div><dt>Worst case</dt><dd>{quote ? fmtUsd(quote.worstCaseUsd) : '—'} — the ticket price is the most you can lose</dd></div>
              <div><dt>Max payout</dt><dd>{quote ? fmtUsd(quote.maxPayoutUsd) : '—'} if all four rungs land</dd></div>
              <div><dt>Settlement</dt><dd>Pyth SOL/USD print at Fri 11 Dec 2026 20:00 UTC · strict rule (prev &lt; end ≤ print)</dd></div>
              <div><dt>Signatures</dt><dd>4 — prepare accounts, buy rungs 1–2, buy rungs 3–4, create ticket. Each asks separately.</dd></div>
              <div><dt>Network</dt><dd>Solana devnet only — never mainnet</dd></div>
            </dl>
            <div className="jb-app-buy__reviewbtns">
              <button
                type="button"
                className="jb-btn jb-btn--primary"
                disabled={!!disabledReason || busy}
                onClick={() => { setReviewOpen(false); void runBuy(); }}
              >
                {busy ? stepLabel[step] || 'Working…' : 'Buy the ticket — 4 signatures'}
              </button>
              <button type="button" className="jb-btn jb-btn--ghost" disabled={busy} onClick={() => setReviewOpen(false)}>
                Cancel
              </button>
            </div>
            {disabledReason && <p className="jb-app-buy__why">{disabledReason}</p>}
          </div>
        )}
        {!reviewOpen && (
          <>
            <button
              type="button"
              className="jb-btn jb-btn--primary"
              disabled={!!disabledReason || busy}
              onClick={() => setReviewOpen(true)}
            >
              Buy the ticket
            </button>
            {disabledReason && <p className="jb-app-buy__why">{disabledReason}</p>}
          </>
        )}
        <button type="button" className="jb-btn jb-btn--ghost" onClick={() => void pollQuote()}>
          Refresh quote
        </button>
        {!connected && <ConnectWalletButton />}
      </div>
      <p className="jb-app-buy__note">
        Quote from the live pm-AMM pools (float64 display estimate, not a simulated transaction).
        The wallet shows each transaction before you approve it — check the amounts there; the wallet is the last word.
      </p>
      <p className="jb-app-buy__note">Max cost guard: {fmtUsd(MAX_COST_RAW / 1e6)}.</p>
    </div>
  );
}
