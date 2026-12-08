// In-page demo wallet: a keypair generated in the browser, so a stranger can buy
// without an extension. Devnet only. The key lives in localStorage on the visitor's
// own machine and never reaches the server; the server only ever sees the public key.
import { useEffect, useState } from "react";
import { Keypair, PublicKey, Transaction, Connection } from "@solana/web3.js";
import bs58 from "bs58";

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
  dripUsdc: () => Promise<boolean>;
};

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

  const signAndSend = async (tx: Transaction, conn: Connection) => {
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.feePayer = keypair.publicKey;
    tx.sign(keypair);
    const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
    return sig;
  };

  // mUSDC can only be sent once the visitor's token account exists, which the app's own
  // prep transaction creates, so this is called after prep rather than on load.
  const dripUsdc = async () => {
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
    // Both halves land here, at purchase time: the SOL pays the fees for the steps
    // that follow, and the mUSDC buys the ticket. Nothing is spent on page load.
    await post("sol");
    return post("usdc");
  };

  return { publicKey: keypair.publicKey, funded, dripError, signAndSend, dripUsdc };
}
