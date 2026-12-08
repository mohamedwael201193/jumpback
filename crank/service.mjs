// Settlement crank for the Payday Ticket resolver. Devnet only.
//
// record_print is a permissionless instruction (tag 2, no args, accounts:
// 0 caller (signer), 1 round PDA (writable), 2 Pyth SOL/USD push account).
// The program accepts a print only when end_ts <= publish_time <= end_ts + 600,
// so a round that nobody records inside that window can never settle. This
// service is the "somebody": every POLL_MS it finds open rounds past their end
// with the window still open and records them, all rungs of a ladder in ONE
// transaction so the four rungs share one print. It does not settle in that same
// pass: resolve is called only once end_ts + MAX_SETTLE_LAG has passed, because the
// program refuses a settle while the recording window is still open, and because an
// earlier in-window print can still replace the stored one until then.
//
// It refuses to run against anything but devnet.
import fs from "node:fs";
import http from "node:http";
import bs58 from "bs58";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, ComputeBudgetProgram } from "@solana/web3.js";

const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
if (!/devnet/.test(RPC)) {
  console.error("refusing to run: SOLANA_RPC_URL is not a devnet endpoint");
  process.exit(1);
}
const PROGRAM_ID = new PublicKey(process.env.PROGRAM_ID || "9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa");
const SOL_FEED = new PublicKey(process.env.SOL_FEED || "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
const PMAMM_PROGRAM = new PublicKey(process.env.PMAMM_PROGRAM || "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const POLL_MS = Number(process.env.POLL_MS || 60000);
const MAX_SETTLE_LAG = Number(process.env.MAX_SETTLE_LAG || 600);
const STATE_PATH = process.env.STATE_PATH || "./state.json";
const PORT = Number(process.env.PORT || 8787);

const raw = process.env.CRANK_KEYPAIR_JSON || "";
if (!raw) { console.error("CRANK_KEYPAIR_JSON is required (devnet burner, never committed)"); process.exit(1); }
const secret = JSON.parse(raw.startsWith("[") ? raw : fs.readFileSync(raw, "utf8"));
const crank = Keypair.fromSecretKey(Uint8Array.from(secret));
const conn = new Connection(RPC, "confirmed");

const ROUND_TAG = 8;
// Round layout, 174 bytes: tag 0, bump 1, auth_bump 2, round_id 3, ladder_id 11,
// market 19, creator 51, end_ts 83, expo 91, base_sol 95, offset_bps 103,
// strike 107, state 115, outcome 116, print_price 117, print_pub 125,
// has_print 133, resolver 134, resolved_at 166.
function parseRound(buf) {
  if (buf.length < 174) return null;
  const u64 = (o) => Number(buf.readBigUInt64LE(o));
  const i64 = (o) => Number(buf.readBigInt64LE(o));
  if (buf[0] !== ROUND_TAG) return null;
  return {
    roundId: u64(3), ladderId: u64(11), endTs: i64(83), expo: buf.readInt32LE(91),
    strike: i64(107), state: buf[115], outcome: buf[116], hasPrint: buf[133],
    market: new PublicKey(buf.subarray(19, 51)),
  };
}

function state() {
  try { return JSON.parse(fs.readFileSync(STATE_PATH, "utf8")); } catch { return { lastSettle: null, lastAttemptAt: null, attempts: 0, settled: 0 }; }
}
function saveState(s) { try { fs.writeFileSync(STATE_PATH, JSON.stringify(s, null, 2)); } catch (e) { console.error("state write failed", e.message); } }

let st = state();
let running = false;

async function resolveRound(r, ladderId) {
  const rid = Buffer.alloc(8); rid.writeBigUInt64LE(BigInt(r.roundId));
  const [auth] = PublicKey.findProgramAddressSync([Buffer.from("auth"), rid], PROGRAM_ID);
  const rix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: crank.publicKey, isSigner: true, isWritable: false },
      { pubkey: r.pubkey, isSigner: false, isWritable: true },
      { pubkey: auth, isSigner: false, isWritable: false },
      { pubkey: r.market, isSigner: false, isWritable: true },
      { pubkey: PMAMM_PROGRAM, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]),
  });
  try {
    const rtx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200000 })).add(rix);
    const rsig = await conn.sendTransaction(rtx, [crank], { commitment: "confirmed" });
    await conn.confirmTransaction(rsig, "confirmed");
    st.resolved = (st.resolved || 0) + 1;
    st.lastResolve = { sig: rsig, ladderId, roundId: r.roundId, at: new Date().toISOString() };
    console.log("resolved", { ladderId, roundId: r.roundId, sig: rsig });
  } catch (e) {
    console.error("resolve failed", ladderId, r.roundId, e.message);
  }
}

async function tick() {
  if (running) return;
  running = true;
  try {
    const now = Math.floor(Date.now() / 1000);
    // memcmp bytes are base58, not decimal: the tag byte 8 encodes to "9".
    // ("8" is the string for byte 7, which matches the single non-round account
    // and silently returns nothing to settle.)
    const accs = await conn.getProgramAccounts(PROGRAM_ID, {
      filters: [{ memcmp: { offset: 0, bytes: bs58.encode(Buffer.from([ROUND_TAG])) } }],
      dataSlice: { offset: 0, length: 174 },
    });
    const due = [];      // window open, no print yet: record now
    const ready = [];    // print stored, window closed: settle now
    for (const { pubkey, account } of accs) {
      const r = parseRound(account.data);
      if (!r || r.state !== 0) continue;
      if (r.hasPrint !== 0) {
        // The program refuses to settle a round until end_ts + MAX_SETTLE_LAG, so a stored print
        // is resolved only once the recording window has closed. Before that an earlier in-window
        // print can still replace the stored one, which is what the window is for.
        if (now >= r.endTs + MAX_SETTLE_LAG) ready.push({ pubkey, ...r });
        continue;
      }
      if (r.endTs > now) continue;                      // window has not opened
      if (now > r.endTs + MAX_SETTLE_LAG) continue;      // window closed; program would refuse
      due.push({ pubkey, ...r });
    }
    st.lastAttemptAt = new Date().toISOString();
    st.attempts += 1;
    if (!due.length && !ready.length) { saveState(st); return; }

    const byLadder = new Map();
    for (const r of due) {
      if (!byLadder.has(r.ladderId)) byLadder.set(r.ladderId, []);
      byLadder.get(r.ladderId).push(r);
    }
    for (const [ladderId, rounds] of byLadder) {
      const batch = rounds.slice(0, 4);
      const tx = new Transaction();
      for (const r of batch) {
        tx.add(new TransactionInstruction({
          programId: PROGRAM_ID,
          keys: [
            { pubkey: crank.publicKey, isSigner: true, isWritable: false },
            { pubkey: r.pubkey, isSigner: false, isWritable: true },
            { pubkey: SOL_FEED, isSigner: false, isWritable: false },
          ],
          data: Buffer.from([2]),
        }));
      }
      let sig = null;
      try {
        sig = await conn.sendTransaction(tx, [crank], { commitment: "confirmed" });
        await conn.confirmTransaction(sig, "confirmed");
        st.settled += 1;
        st.lastSettle = { sig, ladderId, rounds: batch.map((r) => r.roundId), at: new Date().toISOString() };
        console.log("recorded", { ladderId, rounds: st.lastSettle.rounds, sig });
      } catch (e) {
        console.error("record_print failed", ladderId, e.message);
      }
      // Recording the print is not settling. Every round that holds a print is resolved in the
      // second pass below, and only once its recording window has closed.
    }
    // Second pass: rounds that hold a print and whose window has closed. Resolve is
    // permissionless, and the program accepts it only from end_ts + MAX_SETTLE_LAG onwards.
    for (const r of ready) await resolveRound(r, r.ladderId);
    saveState(st);
  } catch (e) {
    console.error("tick failed", e.message);
  } finally {
    running = false;
  }
}

http.createServer((req, res) => {
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify({ ...state(), pollMs: POLL_MS, maxSettleLag: MAX_SETTLE_LAG, crank: crank.publicKey.toBase58() }));
}).listen(PORT, () => console.log("crank listening", PORT));

console.log("crank", crank.publicKey.toBase58(), "program", PROGRAM_ID.toBase58(), "poll", POLL_MS, "ms");
tick();
setInterval(tick, POLL_MS);
