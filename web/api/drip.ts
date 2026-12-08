// Devnet drip for the in-page demo wallet. Not wired into the buy path yet.
//
// POST { pubkey: string } -> { sol: sig, usdc: sig }
// Sends DripSol to the visitor's freshly generated in-page keypair and DripUsdc
// worth of mUSDC from the site's demo funder, so a stranger can buy without an
// extension, a faucet or a hand transfer. Devnet only, and the funder is the demo
// burner, not a treasury: it is labelled on screen as a wallet the site controls.
//
// Guards: refuses a non-devnet RPC, refuses a missing funder, one drip per pubkey
// per instance, a per-instance total cap, and a lamport floor left on the funder.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAssociatedTokenAddressSync,
} from "@solana/spl-token";

const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
const USDC_MINT = new PublicKey(process.env.USDC_MINT || "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const DRIP_SOL = Number(process.env.DRIP_SOL || 0.01);
const DRIP_USDC = Number(process.env.DRIP_USDC || 5);
const CAP_USDC = Number(process.env.DRIP_CAP_USDC || 200);
const CAP_SOL = Number(process.env.DRIP_CAP_SOL || 2);

let spentUsdc = 0;
let spentSol = 0;
const seen = new Set<string>();

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!/devnet/.test(RPC)) return res.status(500).json({ error: "not a devnet RPC" });
  const raw = process.env.DEMO_FUNDER_KEYPAIR || "";
  if (!raw) return res.status(503).json({ error: "demo funder not configured" });

  let pubkey: PublicKey;
  try { pubkey = new PublicKey(String((req.body || {}).pubkey || "")); }
  catch { return res.status(400).json({ error: "bad pubkey" }); }
  if (seen.has(pubkey.toBase58())) return res.status(429).json({ error: "already dripped" });
  if (spentUsdc + DRIP_USDC > CAP_USDC || spentSol + DRIP_SOL > CAP_SOL) {
    return res.status(429).json({ error: "drip budget for this instance is spent" });
  }

  const funder = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  const conn = new Connection(RPC, "confirmed");
  try {
    const solBal = await conn.getBalance(funder.publicKey);
    if (solBal < 50_000_000) return res.status(503).json({ error: "funder is low" });

    const solTx = new Transaction().add(SystemProgram.transfer({
      fromPubkey: funder.publicKey, toPubkey: pubkey, lamports: Math.round(DRIP_SOL * 1e9),
    }));
    const solSig = await conn.sendTransaction(solTx, [funder]);
    await conn.confirmTransaction(solSig, "confirmed");
    spentSol += DRIP_SOL;

    // The funder's mUSDC may sit in a token account that is not the canonical ATA, so
    // look it up rather than deriving it. The visitor's ATA is created idempotently in
    // the same transaction: a transfer to an account that does not exist fails, and a
    // second drip to the same visitor must not fail on an account that does.
    const owned = await conn.getTokenAccountsByOwner(funder.publicKey, { mint: USDC_MINT });
    if (!owned.value.length) return res.status(503).json({ error: "funder holds no mUSDC account" });
    const from = owned.value[0].pubkey;
    const to = getAssociatedTokenAddressSync(USDC_MINT, pubkey);
    const usdcTx = new Transaction()
      .add(createAssociatedTokenAccountIdempotentInstruction(funder.publicKey, to, pubkey, USDC_MINT))
      .add(createTransferInstruction(from, to, funder.publicKey, Math.round(DRIP_USDC * 1e6)));
    const usdcSig = await conn.sendTransaction(usdcTx, [funder]);
    await conn.confirmTransaction(usdcSig, "confirmed");
    spentUsdc += DRIP_USDC;

    seen.add(pubkey.toBase58());
    return res.status(200).json({ sol: solSig, usdc: usdcSig, amount: { sol: DRIP_SOL, usdc: DRIP_USDC } });
  } catch (e: any) {
    return res.status(502).json({ error: String(e?.message || e).slice(0, 200) });
  }
}
