// Harness for the resolver program tests.
//
// What runs here: the REAL deployed binaries, loaded into LiteSVM from the
// devnet accounts they are installed under (see fetch-binaries.mjs for the
// program ids, the ProgramData addresses, the slots and the sha256 of each
// ELF). Nothing in this file re-implements the program or the pm-AMM.
//
//   resolver  9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa   (program under test)
//   pm-AMM    GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y   (the market program the resolver CPIs)
//   metadata  metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s   (used by the pm-AMM's initialize_market)
//   token     the SPL Token program that ships with LiteSVM
//
// What is synthetic: only account *state* that a devnet wallet would otherwise
// have to provide, built in the real on-chain layouts:
//   - the mUSDC mint at the program's USDC_MINT constant (82-byte Mint layout)
//   - SPL token accounts (165-byte Account layout) for the wallets
//   - the Pyth SOL/USD account at the program's SOL_FEED_ACCOUNT constant,
//     written as a 134-byte PriceUpdateV2. The template bytes are the live
//     devnet account (see FEED_TEMPLATE_HEX); only price, confidence, publish
//     time and prev publish time are rewritten so a settlement window can be
//     staged deterministically. The layout is checked against the live account
//     in assertFeedTemplate() below.
import { LiteSVM, FailedTransactionMetadata } from 'litesvm';
import {
  address, createTransactionMessage, appendTransactionMessageInstructions,
  setTransactionMessageFeePayerSigner, signTransactionMessageWithSigners,
  generateKeyPairSigner, lamports, AccountRole, getProgramDerivedAddress,
  getAddressEncoder, pipe,
} from '@solana/kit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BIN_DIR = path.join(HERE, '.binaries');

// ---------------------------------------------------------------- constants
export const RESOLVER = address('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
export const PMAMM = address('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
export const METADATA_PROGRAM = address('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
export const PYTH_OWNER = address('rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ');
export const SOL_FEED = address('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE');
export const USDC_MINT = address('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
export const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
export const SYSTEM_PROGRAM = address('11111111111111111111111111111111');
export const RENT_SYSVAR = address('SysvarRent111111111111111111111111111111111');
export const COMPUTE_BUDGET = address('ComputeBudget111111111111111111111111111111');
/** The pm-AMM's DAO fee recipient, as the live Friday ladder carries it. */
export const DAO = address('4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph');

export const SOL_FEED_ID = Uint8Array.from(Buffer.from(
  'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d', 'hex'));

/** Program error codes the program documents (RErr in program/src/lib.rs). */
export const ERR = {
  BadParams: 13, NotOpen: 20, TooEarly: 21, PriceBeforeEnd: 22, NoPrint: 23,
  PrintNotEarlier: 24, LadderMismatch: 25, LadderStale: 26, PrintNotCrossing: 27,
  MaxCostExceeded: 28, TicketTokensMissing: 29, NoCreatorFee: 30, PrintTooLate: 31,
};

/**
 * The live devnet SOL/USD PriceUpdateV2 account (7UVimff…jLiE), read 2026-12-08
 * at slot 530,717,419: 134 bytes, owner = the Pyth receiver, verification_level
 * Full, feed_id = SOL/USD, price 5,966,517,537 @ expo -8. Only the price and
 * publish-time fields are rewritten when a test stages a print.
 */
export const FEED_TEMPLATE_HEX =
  '22f123639d7ef4cd60314704340deddf371fd42472148f248e9d1a6d1a5eb2ac3acd8b7fd5d6b2' +
  '4301ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d' +
  '21d5a1630100000083d7160000000000f8ffffff5195176b000000005095176b00000000' +
  '88d7c8620100000017e9160000000000b01aa21f0000000000';

// ------------------------------------------------------------------ bytes
const TE = new TextEncoder();
const enc = getAddressEncoder();
const seed = (s) => TE.encode(s);
const u64le = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n), true); return b; };
const i64le = u64le;
const u32le = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
const i32le = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, n, true); return b; };
const u16le = (n) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n, true); return b; };
const cat = (...parts) => {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const bytes = (...n) => Uint8Array.from(n);
const view = (d) => new DataView(d.buffer, d.byteOffset, d.byteLength);
const u64at = (d, off) => view(d).getBigUint64(off, true);
const i64at = (d, off) => view(d).getBigInt64(off, true);
const i32at = (d, off) => view(d).getInt32(off, true);
const b58 = (d) => {
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = BigInt('0x' + (Buffer.from(d).toString('hex') || '0'));
  let s = '';
  while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  for (const byte of d) { if (byte === 0) s = '1' + s; else break; }
  return s || '1';
};

const readonly = (a) => ({ address: a, role: AccountRole.READONLY });
const writable = (a) => ({ address: a, role: AccountRole.WRITABLE });
const signerRO = (s) => ({ address: s.address, role: AccountRole.READONLY_SIGNER, signer: s });
const signerW = (s) => ({ address: s.address, role: AccountRole.WRITABLE_SIGNER, signer: s });

export async function pda(program, seeds) {
  return (await getProgramDerivedAddress({ programAddress: program, seeds }))[0];
}
export const ladderPda = (id) => pda(RESOLVER, [seed('ladder'), u64le(id)]);
export const roundPda = (id) => pda(RESOLVER, [seed('round'), u64le(id)]);
export const authPda = (id) => pda(RESOLVER, [seed('auth'), u64le(id)]);
export const ticketPda = (owner, ladderId, ticketId) =>
  pda(RESOLVER, [seed('ticket'), enc.encode(owner), u64le(ladderId), u64le(ticketId)]);
export const marketPda = (id) => pda(PMAMM, [seed('market'), u64le(id)]);
export const yesMintPda = (market) => pda(PMAMM, [seed('yes_mint'), enc.encode(market)]);
export const noMintPda = (market) => pda(PMAMM, [seed('no_mint'), enc.encode(market)]);
export const vaultPda = (market) => pda(PMAMM, [seed('vault'), enc.encode(market)]);
export const lpPositionPda = (market, owner) => pda(PMAMM, [seed('lp'), enc.encode(market), enc.encode(owner)]);
export const metadataPda = (mint) =>
  pda(METADATA_PROGRAM, [seed('metadata'), enc.encode(METADATA_PROGRAM), enc.encode(mint)]);
export const ataOf = (mint, owner) =>
  pda(ATA_PROGRAM, [enc.encode(owner), enc.encode(TOKEN_PROGRAM), enc.encode(mint)]);

// ------------------------------------------------------------- fixtures
function readBin(name) {
  const p = path.join(BIN_DIR, `${name}.so`);
  if (!fs.existsSync(p)) {
    throw new Error(`missing ${p} — run "node fetch-binaries.mjs" first (npm test does it for you)`);
  }
  return new Uint8Array(fs.readFileSync(p));
}

/** The 134-byte PriceUpdateV2 template, with the print fields rewritten. */
export function feedBytes({ price, conf = 1_500_000n, expo = -8, publish, prev }) {
  const d = Uint8Array.from(Buffer.from(FEED_TEMPLATE_HEX, 'hex'));
  const dv = view(d);
  dv.setBigInt64(73, BigInt(price), true);
  dv.setBigUint64(81, BigInt(conf), true);
  dv.setInt32(89, expo, true);
  dv.setBigInt64(93, BigInt(publish), true);
  dv.setBigInt64(101, BigInt(prev), true);
  return d;
}

/** The fixture must still be the real account: Full verification, SOL/USD, sane price. */
export function assertFeedTemplate() {
  const d = Uint8Array.from(Buffer.from(FEED_TEMPLATE_HEX, 'hex'));
  const ok = d.length === 134
    && Buffer.from(d.slice(0, 8)).toString('hex') === '22f123639d7ef4cd'
    && d[40] === 1
    && Buffer.from(d.slice(41, 73)).toString('hex') === Buffer.from(SOL_FEED_ID).toString('hex')
    && i32at(d, 89) === -8
    && i64at(d, 73) > 0n;
  if (!ok) throw new Error('FEED_TEMPLATE_HEX is no longer a Full SOL/USD PriceUpdateV2');
}

function mintData(mintAuthority, supply, decimals) {
  const d = new Uint8Array(82);
  d[0] = 1;
  d.set(enc.encode(mintAuthority), 1);
  view(d).setBigUint64(36, BigInt(supply), true);
  d[44] = decimals;
  d[45] = 1;
  return d;
}
function tokenAccountData(mint, owner, amount) {
  const d = new Uint8Array(165);
  d.set(enc.encode(mint), 0);
  d.set(enc.encode(owner), 32);
  view(d).setBigUint64(64, BigInt(amount), true);
  d[108] = 1;
  return d;
}

// ---------------------------------------------------------------- decoding
export function decodeLadder(d) {
  return {
    tag: d[0], bump: d[1], ladderId: u64at(d, 2), endTs: i64at(d, 10), expo: i32at(d, 18),
    baseSol: i64at(d, 22), basePub: i64at(d, 30), creator: b58(d.slice(38, 70)),
  };
}
export function decodeRound(d) {
  return {
    tag: d[0], bump: d[1], roundId: u64at(d, 3), ladderId: u64at(d, 11),
    market: b58(d.slice(19, 51)), creator: b58(d.slice(51, 83)), endTs: i64at(d, 83),
    expo: i32at(d, 91), baseSol: i64at(d, 95), offsetBps: i32at(d, 103), strike: i64at(d, 107),
    state: d[115], outcome: d[116], printPrice: i64at(d, 117), printPub: i64at(d, 125),
    hasPrint: d[133], resolver: b58(d.slice(134, 166)), resolvedAt: i64at(d, 166),
  };
}
export function decodeTicket(d) {
  return {
    tag: d[0], bump: d[1], ticketId: u64at(d, 2), owner: b58(d.slice(10, 42)),
    ladderId: u64at(d, 42), plannedAmount: u64at(d, 50),
    tokensPerRung: [u64at(d, 58), u64at(d, 66), u64at(d, 74), u64at(d, 82)],
    markets: [90, 122, 154, 186].map((o) => b58(d.slice(o, o + 32))),
    quotePaid: u64at(d, 218), maxCost: u64at(d, 226), createdAt: i64at(d, 234),
  };
}
/** pm-AMM Market, offsets as the project's live decoder documents them. */
export function decodeMarket(d) {
  return {
    authority: b58(d.slice(8, 40)), marketId: u64at(d, 40),
    collateralMint: b58(d.slice(48, 80)), yesMint: b58(d.slice(80, 112)),
    noMint: b58(d.slice(112, 144)), vault: b58(d.slice(144, 176)),
    endTs: i64at(d, 184), resolved: d[312] !== 0,
    // resolved bool @312, winning_side @313: 1 = YES, 2 = NO. Verified by
    // diffing a YES-resolved and a NO-resolved market on devnet: 313 is the only
    // byte (besides keys and the name) that changes with the outcome.
    winningSide: d[313],
  };
}

// --------------------------------------------------------------- the env
export const T0 = 1_800_000_000n; // fixed wall clock: 2027-01-15T08:00:00Z
export const MIN_DURATION = 303n;
export const MAX_SETTLE_LAG = 600n;

export class Env {
  constructor(svm, keys) {
    this.svm = svm;
    Object.assign(this, keys);
  }

  setClock(unixTimestamp) {
    const c = this.svm.getClock();
    c.unixTimestamp = BigInt(unixTimestamp);
    c.slot = c.slot + 1n;
    this.svm.setClock(c);
  }
  now() { return this.svm.getClock().unixTimestamp; }

  setAccount(addr, data, programAddress) {
    this.svm.setAccount({
      address: addr, data, executable: false,
      lamports: lamports(this.svm.minimumBalanceForRentExemption(BigInt(data.length))),
      programAddress, space: BigInt(data.length),
    });
  }
  account(addr) {
    const a = this.svm.getAccount(addr);
    return a.exists ? a : null;
  }
  tokenAmount(addr) {
    const a = this.account(addr);
    return a ? u64at(a.data, 64) : 0n;
  }

  async send(payer, ixs, label) {
    const message = await pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => this.svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
      (m) => appendTransactionMessageInstructions(
        [{ programAddress: COMPUTE_BUDGET, accounts: [], data: cat(bytes(2), u32le(1_400_000)) }, ...ixs], m),
      (m) => signTransactionMessageWithSigners(m),
    );
    const res = this.svm.sendTransaction(message);
    if (res instanceof FailedTransactionMetadata) {
      const err = res.err();
      const e = new Error(`${label} failed: ${String(err)}\n${res.meta().logs().join('\n')}`);
      e.code = customCode(err);
      e.logs = res.meta().logs();
      throw e;
    }
    return res;
  }

  /** Run `fn` and assert it fails with the given program error code. */
  async expectError(code, fn, label) {
    try {
      await fn();
    } catch (e) {
      if (e.code === undefined) throw e; // not a transaction failure: a real bug
      if (e.code !== code) throw new Error(`${label}: expected error ${code}, got ${e.code}`);
      return e;
    }
    throw new Error(`${label}: expected error ${code}, but the instruction succeeded`);
  }

  // ------------------------------------------------------------- actions
  /** create_ladder: tag 3, accounts [payer, ladder, sol_feed, system]. */
  async createLadder({ ladderId = 1n, endTs = T0 + 3600n, price = 6_000_000_000n, publishTime = null, payer = this.payer } = {}) {
    const ladder = await ladderPda(ladderId);
    const publish = publishTime ?? this.now();
    this.setAccount(SOL_FEED, feedBytes({ price, publish, prev: publish - 1n }), PYTH_OWNER);
    await this.send(payer, [{
      programAddress: RESOLVER,
      accounts: [signerW(payer), writable(ladder), readonly(SOL_FEED), readonly(SYSTEM_PROGRAM)],
      data: cat(bytes(3), u64le(ladderId), i64le(endTs)),
    }], `create_ladder(${ladderId})`);
    return { ladderId, endTs, price, ladder };
  }

  /** create_round: tag 0, the 16 accounts the program documents. */
  async createRound({ ladder, roundId, offsetBps, initPriceBps = 5000, name = 'rung', fund = 50_000_000n, payer = this.payer }) {
    // initPriceBps: a number sends the trailing u16; null sends the old layout with no trailing
    // field at all, which is what a client built before the field existed still sends.
    const tail = initPriceBps === null ? [] : [u16le(initPriceBps)];
    const round = await roundPda(roundId);
    const auth = await authPda(roundId);
    const market = await marketPda(roundId);
    const yesMint = await yesMintPda(market);
    const noMint = await noMintPda(market);
    const vault = await vaultPda(market);
    const nameBytes = TE.encode(name);
    await this.send(payer, [{
      programAddress: RESOLVER,
      accounts: [
        signerW(payer), writable(round), writable(auth), readonly(ladder.ladder), readonly(PMAMM), writable(market),
        readonly(USDC_MINT), writable(yesMint), writable(noMint), writable(vault),
        writable(await metadataPda(yesMint)), writable(await metadataPda(noMint)),
        readonly(METADATA_PROGRAM), readonly(SYSTEM_PROGRAM), readonly(TOKEN_PROGRAM), readonly(RENT_SYSVAR),
      ],
      data: cat(bytes(0), u64le(roundId), u64le(ladder.ladderId), i64le(ladder.endTs), u64le(fund),
        i32le(offsetBps), bytes(nameBytes.length), nameBytes, ...tail),
    }], `create_round(${roundId})`);
    return { roundId, round, auth, market, yesMint, noMint, vault, offsetBps };
  }

  /** pm-AMM deposit_liquidity, so the rung's pool has reserves to sell YES from. */
  async depositLiquidity(rung, amount = 50_000_000n, owner = this.lp) {
    const userCollateral = await ataOf(USDC_MINT, owner.address);
    await this.send(owner, [{
      programAddress: PMAMM,
      accounts: [
        signerW(owner), writable(rung.market), readonly(USDC_MINT), writable(rung.vault),
        writable(userCollateral), writable(await lpPositionPda(rung.market, owner.address)),
        readonly(SYSTEM_PROGRAM), readonly(TOKEN_PROGRAM),
      ],
      data: cat(bytes(245, 99, 59, 25, 151, 71, 233, 249), u64le(amount)),
    }], 'deposit_liquidity');
  }

  /**
   * The buyer's prep tx: every ATA the swap and the ticket touch. On devnet this
   * is a separate transaction of createAssociatedTokenAccountIdempotent calls;
   * here the accounts are written directly, in the same 165-byte layout.
   */
  async prepAtas(rungs, owner = this.buyer) {
    for (const rung of rungs) {
      for (const mint of [rung.yesMint, rung.noMint]) {
        const a = await ataOf(mint, owner.address);
        if (!this.account(a)) this.setAccount(a, tokenAccountData(mint, owner.address, 0n), TOKEN_PROGRAM);
      }
      for (const who of [rung.auth, DAO]) {
        const a = await ataOf(USDC_MINT, who);
        if (!this.account(a)) this.setAccount(a, tokenAccountData(USDC_MINT, who, 0n), TOKEN_PROGRAM);
      }
    }
  }

  /** The buy: pm-AMM swap UsdcToYes. 12 accounts, args direction/amount_in/min_output. */
  async buyYes(rung, { owner = this.buyer, amountIn = 1_000_000n, minOutput = 0n } = {}) {
    const userCollateral = await ataOf(USDC_MINT, owner.address);
    const userYes = await ataOf(rung.yesMint, owner.address);
    const userNo = await ataOf(rung.noMint, owner.address);
    await this.prepAtas([rung], owner);
    const before = this.tokenAmount(userCollateral);
    await this.send(owner, [{
      programAddress: PMAMM,
      accounts: [
        signerW(owner), writable(rung.market), readonly(USDC_MINT), writable(rung.yesMint),
        writable(rung.noMint), writable(rung.vault), writable(userCollateral), writable(userYes),
        writable(userNo), writable(await ataOf(USDC_MINT, DAO)), writable(await ataOf(USDC_MINT, rung.auth)),
        readonly(TOKEN_PROGRAM),
      ],
      data: cat(bytes(248, 198, 158, 145, 225, 117, 135, 200), bytes(0), u64le(amountIn), u64le(minOutput)),
    }], 'swap UsdcToYes');
    const after = this.tokenAmount(userCollateral);
    return { spent: before - after, usdcBefore: before, usdcAfter: after, yesBalance: this.tokenAmount(userYes), userYes, userNo };
  }

  /** create_ticket: tag 4, receipt only. */
  async createTicket({ owner = this.buyer, ladderId, ticketId = 1n, rounds, plannedAmount, tokensPerRung, preUsdc, maxCost }) {
    const ticket = await ticketPda(owner.address, ladderId, ticketId);
    const accounts = [signerW(owner), writable(ticket), readonly(await ladderPda(ladderId))];
    for (const r of rounds) accounts.push(readonly(r.round));
    for (const r of rounds) accounts.push(readonly(await ataOf(r.yesMint, owner.address)));
    accounts.push(readonly(await ataOf(USDC_MINT, owner.address)), readonly(SYSTEM_PROGRAM));
    const parts = [bytes(4), u64le(ticketId), u64le(ladderId)];
    for (const r of rounds) parts.push(u64le(r.roundId));
    parts.push(u64le(plannedAmount));
    for (const t of tokensPerRung) parts.push(u64le(t));
    parts.push(u64le(preUsdc), u64le(maxCost));
    await this.send(owner, [{ programAddress: RESOLVER, accounts, data: cat(...parts) }], 'create_ticket');
    return { ticket };
  }

  /** record_print: tag 2, accounts [caller, round, sol_feed]. */
  async recordPrint(rung, { price, publishTime, prevPublishTime = null, caller = this.cranker } = {}) {
    this.setAccount(SOL_FEED, feedBytes({
      price, publish: publishTime, prev: prevPublishTime ?? publishTime - 1n,
    }), PYTH_OWNER);
    await this.send(caller, [{
      programAddress: RESOLVER,
      accounts: [signerRO(caller), writable(rung.round), readonly(SOL_FEED)],
      data: bytes(2),
    }], 'record_print');
  }

  /** resolve: tag 1, accounts [cranker, round, auth, market, pmamm]. */
  async resolve(rung, { caller = this.cranker } = {}) {
    await this.send(caller, [{
      programAddress: RESOLVER,
      accounts: [signerRO(caller), writable(rung.round), readonly(rung.auth), writable(rung.market), readonly(PMAMM)],
      data: bytes(1),
    }], 'resolve');
  }

  /** claim_winnings on the pm-AMM: burn `amount` YES, pay 1 mUSDC each if YES won. */
  async claim(rung, amount, owner = this.buyer) {
    const userCollateral = await ataOf(USDC_MINT, owner.address);
    const before = this.tokenAmount(userCollateral);
    await this.send(owner, [{
      programAddress: PMAMM,
      accounts: [
        signerW(owner), readonly(rung.market), readonly(USDC_MINT), writable(rung.yesMint),
        writable(rung.noMint), writable(rung.vault), writable(await ataOf(rung.yesMint, owner.address)),
        writable(await ataOf(rung.noMint, owner.address)), writable(userCollateral), readonly(TOKEN_PROGRAM),
      ],
      data: cat(bytes(161, 215, 24, 59, 14, 236, 242, 221), u64le(amount)),
    }], 'claim_winnings');
    return { paid: this.tokenAmount(userCollateral) - before };
  }

  round(rung) { return decodeRound(this.account(rung.round).data); }
  market(rung) { return decodeMarket(this.account(rung.market).data); }
  ticket(addr) { return decodeTicket(this.account(addr).data); }
}

function customCode(err) {
  // litesvm hands back a TransactionErrorInstructionError class: .index plus .err(),
  // whose InstructionErrorCustom carries the program error code.
  if (!err || typeof err !== 'object') return undefined;
  if (typeof err.err !== 'function') return undefined;
  const inner = err.err();
  if (!inner || typeof inner !== 'object') return undefined;
  const c = inner.code;
  return typeof c === 'number' ? c : undefined;
}

/** Fresh LiteSVM with the deployed binaries, the mUSDC mint and funded wallets. */
export async function makeEnv({ usdc = 1_000_000_000n } = {}) {
  assertFeedTemplate();
  // transaction history off: two identical instructions in one run must both run
  // (LiteSVM would otherwise reject the second as AlreadyProcessed).
  const svm = new LiteSVM().withTransactionHistory(0n);
  svm.addProgram(RESOLVER, readBin('resolver'));
  svm.addProgram(PMAMM, readBin('pmamm'));
  svm.addProgram(METADATA_PROGRAM, readBin('metadata'));

  const payer = await generateKeyPairSigner();   // ladder creator / operator
  const buyer = await generateKeyPairSigner();
  const lp = await generateKeyPairSigner();
  const cranker = await generateKeyPairSigner(); // unrelated key: resolve must not need authority

  const env = new Env(svm, { payer, buyer, lp, cranker });
  env.setClock(T0);
  for (const k of [payer, buyer, lp, cranker]) svm.airdrop(k.address, lamports(100_000_000_000n));

  env.setAccount(USDC_MINT, mintData(SYSTEM_PROGRAM, 0n, 6), TOKEN_PROGRAM);
  for (const k of [payer, buyer, lp]) {
    env.setAccount(await ataOf(USDC_MINT, k.address), tokenAccountData(USDC_MINT, k.address, usdc), TOKEN_PROGRAM);
  }
  return env;
}

/** One ladder with N rungs, each with pool liquidity, all sharing one end time. */
export async function makeLadder(env, { ladderId = 1n, endTs = T0 + 3600n, price = 6_000_000_000n, offsets = [300] } = {}) {
  const ladder = await env.createLadder({ ladderId, endTs, price });
  const rungs = [];
  for (let i = 0; i < offsets.length; i++) {
    const rung = await env.createRound({ ladder, roundId: ladderId * 10n + BigInt(i + 1), offsetBps: offsets[i], name: `rung${i + 1}` });
    await env.depositLiquidity(rung);
    rungs.push(rung);
  }
  return { ladder, rungs };
}

