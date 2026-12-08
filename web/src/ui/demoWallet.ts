// In-page demo wallet: a keypair generated in the browser, so a stranger can buy
// without an extension. Devnet only. The key lives in localStorage on the visitor's
// own machine and never reaches the server; the server only ever sees the public key.
import { useEffect, useState } from "react";
import { Keypair, PublicKey, Transaction, Connection } from "@solana/web3.js";
import bs58 from "bs58";
import { confirmSig } from "./purchase";
import { USDC_MINT, ata } from "../chain/friday";

const STORE_KEY = "jb.demo.wallet.v1";

export function loadDemoKeypair(): Keypair {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved) return Keypair.fromSecretKey(bs58.decode(saved));
  } catch {
    /* fall through and make a new one */
  }
  const kp = Keypair.generate();
  try {
    localStorage.setItem(STORE_KEY, bs58.encode(kp.secretKey));
  } catch {
    /* private mode: the key lasts for the page, which is enough to buy */
  }
  return kp;
}

export type DemoWallet = {
  publicKey: PublicKey;
  funded: boolean | null;
  dripError: string | null;
  signAndSend: (tx: Transaction, conn: Connection) => Promise<string>;
  /** SOL for fees and for the rent on eight token accounts. Called before the first step. */
  dripSol: (conn: Connection) => Promise<boolean>;
  /** mUSDC for the ticket. Called after the setup step, once the visitor's accounts exist. */
  dripUsdc: (conn: Connection) => Promise<boolean>;
};

// Eight token accounts (four YES, four NO) at 0.00203928 SOL of rent each is 0.0163 SOL,
// plus eight fees. A 0.01 SOL drip left the setup transaction short of rent, which is a
// purchase that stops on its first step with nothing spent and nothing bought.
const SOL_FOR_FEES = 20_000_000;
// Four rungs at 1 mUSDC each: the least the wallet has to hold before the first swap.
const TICKET_RAW = 4_000_000;

export function useDemoWallet(): DemoWallet {
  const [keypair] = useState<Keypair>(() => loadDemoKeypair());
  const [funded, setFunded] = useState<boolean | null>(null);
  const [dripError, setDripError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        // Read only: a page load must not spend the funder's SOL. The drip itself
        // happens at purchase time, in dripUsdc below.
        const r = await fetch("/api/drip");
        const j = await r.json();
        if (!live) return;
        const visits = Number(j?.visits ?? 0);
        if (r.ok && visits > 0) setFunded(true);
        else {
          setFunded(false);
          setDripError(String(j?.error || "the demo wallet has no budget left"));
        }
      } catch (e: any) {
        if (live) {
          setFunded(false);
          setDripError(String(e?.message || e).slice(0, 120));
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [keypair]);

  // One attempt: a fresh blockhash, a fresh signature, one send.
  const sendOnce = async (tx: Transaction, conn: Connection) => {
    // "finalized", not "confirmed". The app sends through a proxy in front of the public devnet
    // endpoint, which is a load balancer over nodes that do not all have the same head: a
    // blockhash one node has just produced can be unknown to the node that simulates the send,
    // and that is exactly what "Blockhash not found" means. A finalized blockhash is older than
    // every node's head, so any node can validate it, and it is still good for a minute.
    const { blockhash } = await conn.getLatestBlockhash("finalized");
    tx.recentBlockhash = blockhash;
    tx.feePayer = keypair.publicKey;
    // A retry re-signs the same instructions, so the earlier signature has to go first:
    // signing a transaction twice leaves two signatures on it and the cluster rejects it.
    tx.signatures = [];
    tx.sign(keypair);
    return conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  };

  // A purchase is five or six sends in a row, and the blockhash of a transaction that was
  // signed a minute ago is gone by the time it is submitted. Observed live at 09:21 UTC on
  // 2026-12-08: setup confirmed, swap 1 confirmed, swap 2 refused with "Blockhash not found",
  // which reached the visitor as "Simulation failed" with one rung bought and no ticket.
  // The fix is to re-sign the same instructions against a fresh blockhash and send again,
  // and only for that class of error: a refusal by the program is not retried.
  //
  // The first version of this retried three times, 400 ms apart, and still failed on the same
  // swap: the proxy caches getLatestBlockhash for a second, so a retry that quick asks again for
  // the blockhash that just failed and the loop is three identical attempts. The wait now clears
  // that cache and backs off further each time, and the blockhash is fetched finalized, so a
  // node that is behind can still validate it.
  const STALE = /blockhash not found|block height exceeded|blockhash.*expired|transaction expired/i;
  const signAndSend = async (tx: Transaction, conn: Connection) => {
    let sig = "";
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        sig = await sendOnce(tx, conn);
        break;
      } catch (e: any) {
        const raw = `${e?.message ?? e} ${Array.isArray(e?.logs) ? e.logs.join(" ") : ""}`;
        if (attempt === 3 || !STALE.test(raw)) throw e;
        await new Promise((r) => setTimeout(r, 1300 * (attempt + 1)));
      }
    }
    // Not conn.confirmTransaction: it subscribes over a websocket the proxy does not serve.
    await confirmSig(conn, sig);
    return sig;
  };

  const post = async (mode: "sol" | "usdc") => {
    try {
      const r = await fetch("/api/drip", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pubkey: keypair.publicKey.toBase58(), mode }),
      });
      return r.ok;
    } catch {
      return false;
    }
  };

  // Both halves land at purchase time, never on page load. The SOL half has to arrive
  // before the setup transaction, which pays rent for eight token accounts, so it waits
  // for the balance to actually move: the drip endpoint answers when it has sent, not
  // when the cluster has confirmed.
  const dripSol = async (conn: Connection) => {
    const have = async () => {
      try {
        return await conn.getBalance(keypair.publicKey);
      } catch {
        return 0;
      }
    };
    if ((await have()) >= SOL_FOR_FEES) return true;
    await post("sol");
    const deadline = Date.now() + 40_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      if ((await have()) >= SOL_FOR_FEES) return true;
    }
    return false;
  };

  // mUSDC can only be sent once the visitor's token accounts exist, which the app's own
  // setup transaction creates, so this is called after that step rather than before it.
  // Like the SOL half it waits for the money to be spendable: the drip answers when it has
  // sent, and a swap that starts a second later finds an empty account and is refused.
  const dripUsdc = async (conn: Connection) => {
    const held = async () => {
      try {
        const b = await conn.getTokenAccountBalance(ata(USDC_MINT, keypair.publicKey));
        return Number(b.value.amount);
      } catch {
        return 0;
      }
    };
    if ((await held()) >= TICKET_RAW) return true;
    await post("usdc");
    const deadline = Date.now() + 40_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      if ((await held()) >= TICKET_RAW) return true;
    }
    return false;
  };

  return { publicKey: keypair.publicKey, funded, dripError, signAndSend, dripSol, dripUsdc };
}
