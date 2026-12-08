// Tests for the resolver program (program/src/lib.rs), run against the binary
// deployed at 9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa on devnet and the
// pm-AMM it CPIs into. Each test builds a fresh LiteSVM, so they are independent
// and can run in any order.
//
// Run:  npm test        (in program/tests; fetches the binaries first)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEnv, makeLadder, ladderPda, decodeLadder, decodeMarket,
  ataOf, T0, MIN_DURATION, MAX_SETTLE_LAG, ERR, USDC_MINT, PMAMM, DAO,
} from './harness.mjs';

const BASE = 6_000_000_000n; // S0 = $60.00000000 at expo -8
const PRINT = 6_500_000_000n; // $65.00000000

// ---------------------------------------------------------------- create_ladder
test('create_ladder refuses an expiry shorter than MIN_DURATION', async () => {
  const env = await makeEnv();
  await env.expectError(ERR.BadParams,
    () => env.createLadder({ endTs: T0 + MIN_DURATION - 1n }),
    'end_ts = now + 302');
  assert.equal(env.account(await ladderPda(1n)), null, 'a refused create_ladder must not leave a Ladder PDA');
});

test('create_ladder accepts exactly MIN_DURATION and records S0 from the Pyth account', async () => {
  const env = await makeEnv();
  const { ladder } = await env.createLadder({ endTs: T0 + MIN_DURATION });
  const acc = env.account(ladder);
  assert.ok(acc, 'ladder PDA exists');
  assert.equal(acc.programAddress, '9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
  assert.equal(acc.data.length, 70);
  const l = decodeLadder(acc.data);
  assert.equal(l.tag, 9);
  assert.equal(l.endTs, T0 + MIN_DURATION);
  assert.equal(l.baseSol, BASE);
  assert.equal(l.basePub, T0);
  assert.equal(l.expo, -8);
  assert.equal(l.creator, env.payer.address);
});

// ---------------------------------------------------------------- create_round
test('create_round opens the pm-AMM market by CPI and stores the on-chain strike', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env, { offsets: [300] });
  const rung = rungs[0];

  const market = env.account(rung.market);
  assert.ok(market, 'the market account exists: the pm-AMM CPI created it');
  assert.equal(market.programAddress, PMAMM, 'owned by the pm-AMM, not by the resolver');
  assert.equal(market.data.length, 443, 'the live devnet market account size');
  const m = decodeMarket(market.data);
  assert.equal(m.authority, rung.auth, 'market authority is the resolver auth PDA');
  assert.equal(m.marketId, rung.roundId);
  assert.equal(m.endTs, ladder.endTs);
  assert.equal(m.collateralMint, USDC_MINT);
  assert.equal(m.yesMint, rung.yesMint);
  assert.equal(m.noMint, rung.noMint);
  assert.equal(m.vault, rung.vault);
  assert.equal(m.resolved, false);

  const r = env.round(rung);
  assert.equal(r.tag, 8);
  assert.equal(r.market, rung.market);
  assert.equal(r.endTs, ladder.endTs);
  assert.equal(r.offsetBps, 300);
  assert.equal(r.strike, 6_180_000_000n, 'S0 * 10300 / 10000');
  assert.equal(r.state, 0);
  assert.equal(r.hasPrint, 0);
});

// ---------------------------------------------------------------------- buy
test('buy takes the buyer\'s mUSDC and the ticket records what was paid', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env, { offsets: [300, 600, 900, 1200] });
  const rung = rungs[0];
  const buyerUsdc = await ataOf(USDC_MINT, env.buyer.address);

  const buy = await env.buyYes(rung, { amountIn: 1_000_000n });
  assert.equal(buy.spent, 1_000_000n, 'exactly 1 mUSDC left the buyer');
  assert.equal(env.tokenAmount(buyerUsdc), buy.usdcBefore - 1_000_000n);
  assert.ok(buy.yesBalance > 0n, 'the buyer holds YES');

  await env.prepAtas(rungs); // the app's prep tx: one ATA per rung the ticket names

  const { ticket } = await env.createTicket({
    ladderId: ladder.ladderId, rounds: rungs, plannedAmount: 1_000_000n,
    tokensPerRung: [buy.yesBalance, 0n, 0n, 0n], preUsdc: buy.usdcBefore, maxCost: 1_050_000n,
  });
  const t = env.ticket(ticket);
  assert.equal(t.tag, 10);
  assert.equal(t.owner, env.buyer.address);
  assert.equal(t.ladderId, ladder.ladderId);
  assert.equal(t.quotePaid, 1_000_000n, 'quote_paid is the measured spend');
  assert.equal(t.maxCost, 1_050_000n);
  assert.equal(t.tokensPerRung[0], buy.yesBalance);
  assert.equal(t.markets[0], rung.market);
});

// --------------------------------------------------------------- record_print
test('record_print accepts a print published exactly at end', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env);
  const rung = rungs[0];
  await env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs });
  const r = env.round(rung);
  assert.equal(r.hasPrint, 1);
  assert.equal(r.printPub, ladder.endTs);
  assert.equal(r.printPrice, PRINT);
});

test('record_print accepts a print published at end + 600', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env);
  const rung = rungs[0];
  await env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs + MAX_SETTLE_LAG });
  assert.equal(env.round(rung).printPub, ladder.endTs + MAX_SETTLE_LAG);
});

test('record_print refuses a print published before end with PriceBeforeEnd', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env);
  const rung = rungs[0];
  await env.expectError(ERR.PriceBeforeEnd,
    () => env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs - 1n }),
    'publish_time = end - 1');
  assert.equal(env.round(rung).hasPrint, 0, 'nothing stored');
});

test('record_print refuses a print past end + 600 with PrintTooLate', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env);
  const rung = rungs[0];
  await env.expectError(ERR.PrintTooLate,
    () => env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs + MAX_SETTLE_LAG + 1n }),
    'publish_time = end + 601');
  assert.equal(env.round(rung).hasPrint, 0, 'nothing stored');
});

test('record_print refuses a print that is not strictly earlier, and an earlier one replaces it', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env);
  const rung = rungs[0];
  const end = ladder.endTs;

  await env.recordPrint(rung, { price: 6_400_000_000n, publishTime: end + 300n });
  assert.equal(env.round(rung).printPub, end + 300n);

  await env.expectError(ERR.PrintNotEarlier,
    () => env.recordPrint(rung, { price: 6_450_000_000n, publishTime: end + 300n }),
    'same publish_time');
  await env.expectError(ERR.PrintNotEarlier,
    () => env.recordPrint(rung, { price: 6_450_000_000n, publishTime: end + 301n }),
    'later publish_time');
  let r = env.round(rung);
  assert.equal(r.printPrice, 6_400_000_000n, 'a refused print must not overwrite the stored one');
  assert.equal(r.printPub, end + 300n);

  await env.recordPrint(rung, { price: 6_350_000_000n, publishTime: end + 100n });
  r = env.round(rung);
  assert.equal(r.printPub, end + 100n, 'the earlier print replaced the stored one');
  assert.equal(r.printPrice, 6_350_000_000n);
});

// -------------------------------------------------------------------- resolve
test('resolve is permissionless, sets YES above the strike, and refuses a second resolve', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env, { offsets: [300] }); // strike 6.18
  const rung = rungs[0];
  await env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs });

  await env.expectError(ERR.TooEarly, () => env.resolve(rung), 'resolve before end');
  // One second before the window closes an earlier in-window print could still be recorded and
  // would decide the outcome, so settling here would lock in whichever print happened to be stored.
  env.setClock(ladder.endTs + MAX_SETTLE_LAG - 1n);
  await env.expectError(ERR.TooEarly, () => env.resolve(rung), 'resolve with the window still open');
  env.setClock(ladder.endTs + MAX_SETTLE_LAG);

  await env.resolve(rung, { caller: env.cranker }); // a key with no role in the ladder
  const r = env.round(rung);
  assert.equal(r.state, 1);
  assert.equal(r.outcome, 1, 'print 6.50 > strike 6.18 is YES');
  assert.equal(r.printPrice, PRINT);
  assert.equal(r.resolver, env.cranker.address);
  assert.equal(r.resolvedAt, ladder.endTs + MAX_SETTLE_LAG);

  const m = env.market(rung);
  assert.equal(m.resolved, true, 'the outcome reached the pm-AMM');
  assert.equal(m.winningSide, 1, 'the pm-AMM stores the winning side as 1 = YES');

  await env.expectError(ERR.NotOpen, () => env.resolve(rung), 'resolve after settlement');
});

test('resolve with a print exactly on the strike sets NO and claim pays nothing', async () => {
  const env = await makeEnv();
  const ladder = await env.createLadder({ price: PRINT });
  const rung = await env.createRound({ ladder, roundId: 11n, offsetBps: 0 }); // strike == print
  await env.depositLiquidity(rung);
  const buy = await env.buyYes(rung, { amountIn: 1_000_000n });
  assert.ok(buy.yesBalance > 0n, 'the buyer does hold YES tokens');

  await env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs });
  env.setClock(ladder.endTs + MAX_SETTLE_LAG);
  await env.resolve(rung);

  const r = env.round(rung);
  assert.equal(r.strike, PRINT, 'strike equals the print exactly');
  assert.equal(r.outcome, 2, 'a tie is NO');
  assert.equal(env.market(rung).winningSide, 2, 'the pm-AMM stores NO as 2');

  const claim = await env.claim(rung, buy.yesBalance);
  assert.equal(claim.paid, 0n, 'a losing YES redeems nothing');
});

test('claim pays exactly the tokens_per_rung on a winning rung and zero on a losing one', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env, { offsets: [300, 600, 900, 1200] });
  // strikes: 6.18, 6.36, 6.54, 6.72 against a 6.50 print -> YES, YES, NO, NO
  const buyerUsdc = await ataOf(USDC_MINT, env.buyer.address);
  const preUsdc = env.tokenAmount(buyerUsdc);

  const buys = [];
  for (const rung of rungs) buys.push(await env.buyYes(rung, { amountIn: 1_000_000n }));
  const spent = buys.reduce((a, b) => a + b.spent, 0n);
  assert.equal(spent, 4_000_000n, 'four rungs, 1 mUSDC each');

  const { ticket } = await env.createTicket({
    ladderId: ladder.ladderId, rounds: rungs, plannedAmount: 4_000_000n,
    tokensPerRung: buys.map((b) => b.yesBalance), preUsdc, maxCost: 4_050_000n,
  });
  const t = env.ticket(ticket);
  assert.equal(t.quotePaid, 4_000_000n);
  assert.deepEqual(t.tokensPerRung, buys.map((b) => b.yesBalance));

  for (const rung of rungs) await env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs + 20n });
  env.setClock(ladder.endTs + 20n + MAX_SETTLE_LAG);
  for (const rung of rungs) await env.resolve(rung);

  assert.deepEqual(rungs.map((r) => env.round(r).outcome), [1, 1, 2, 2]);
  assert.deepEqual(rungs.map((r) => env.market(r).winningSide), [1, 1, 2, 2]);

  const paid = [];
  for (let i = 0; i < rungs.length; i++) paid.push((await env.claim(rungs[i], t.tokensPerRung[i])).paid);
  assert.equal(paid[0], t.tokensPerRung[0], 'winning rung pays exactly its recorded tokens');
  assert.equal(paid[1], t.tokensPerRung[1], 'winning rung pays exactly its recorded tokens');
  assert.equal(paid[2], 0n, 'losing rung pays nothing');
  assert.equal(paid[3], 0n, 'losing rung pays nothing');
  assert.ok(paid[0] > 0n && paid[1] > 0n);
});

// --------------------------------------------------------------------- guards
test('buy above max_cost is refused with MaxCostExceeded', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env, { offsets: [300, 600, 900, 1200] });
  const buy = await env.buyYes(rungs[0], { amountIn: 1_000_000n });
  assert.equal(buy.spent, 1_000_000n);
  await env.prepAtas(rungs);

  await env.expectError(ERR.MaxCostExceeded, () => env.createTicket({
    ladderId: ladder.ladderId, rounds: rungs, plannedAmount: 1_000_000n,
    tokensPerRung: [buy.yesBalance, 0n, 0n, 0n], preUsdc: buy.usdcBefore, maxCost: buy.spent - 1n,
  }), 'max_cost one unit below the measured spend');

  const { ticket } = await env.createTicket({
    ladderId: ladder.ladderId, rounds: rungs, plannedAmount: 1_000_000n,
    tokensPerRung: [buy.yesBalance, 0n, 0n, 0n], preUsdc: buy.usdcBefore, maxCost: buy.spent,
  });
  assert.equal(env.ticket(ticket).quotePaid, buy.spent, 'spend == max_cost is inside the guard');
});

test('the ticket refuses a rung whose YES balance is below tokens_per_rung', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env, { offsets: [300, 600, 900, 1200] });
  const buy = await env.buyYes(rungs[0], { amountIn: 1_000_000n });
  await env.expectError(ERR.TicketTokensMissing, () => env.createTicket({
    ladderId: ladder.ladderId, rounds: rungs, plannedAmount: 1_000_000n,
    tokensPerRung: [buy.yesBalance + 1n, 0n, 0n, 0n], preUsdc: buy.usdcBefore, maxCost: 4_050_000n,
  }), 'tokens_per_rung one above the balance held');
});

test('record_print is refused with NotOpen once the round is resolved', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env);
  const rung = rungs[0];
  await env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs });
  env.setClock(ladder.endTs + MAX_SETTLE_LAG);
  await env.resolve(rung);
  await env.expectError(ERR.NotOpen,
    () => env.recordPrint(rung, { price: 6_600_000_000n, publishTime: ladder.endTs + 1n }),
    'record_print after settlement');
  assert.equal(env.round(rung).printPrice, PRINT, 'the stored print is unchanged');
});

// ------------------------------------------------ settlement guards and the fee
test('resolve is refused with TooEarly until the recording window has closed', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env);
  const rung = rungs[0];
  await env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs + 10n });
  env.setClock(ladder.endTs + MAX_SETTLE_LAG - 1n);
  await env.expectError(ERR.TooEarly,
    () => env.resolve(rung), 'resolve one second before end + MAX_SETTLE_LAG');
  assert.equal(env.round(rung).state, 0, 'the round is still open');
  env.setClock(ladder.endTs + MAX_SETTLE_LAG);
  await env.resolve(rung);
  assert.equal(env.round(rung).state, 1, 'the same call lands one second later');
});

test('a claim closes the position, so the same winnings cannot be claimed twice', async () => {
  const env = await makeEnv();
  const { ladder, rungs } = await makeLadder(env, { offsets: [300, 600, 900, 1200] });
  const buyerUsdc = await ataOf(USDC_MINT, env.buyer.address);
  const preUsdc = env.tokenAmount(buyerUsdc);
  const buys = [];
  for (const rung of rungs) buys.push(await env.buyYes(rung, { amountIn: 1_000_000n }));
  const { ticket } = await env.createTicket({
    ladderId: ladder.ladderId, rounds: rungs, plannedAmount: 4_000_000n,
    tokensPerRung: buys.map((b) => b.yesBalance), preUsdc, maxCost: 4_050_000n,
  });
  const t = env.ticket(ticket);
  for (const rung of rungs) await env.recordPrint(rung, { price: PRINT, publishTime: ladder.endTs + 20n });
  env.setClock(ladder.endTs + 20n + MAX_SETTLE_LAG);
  for (const rung of rungs) await env.resolve(rung);

  const first = await env.claim(rungs[0], t.tokensPerRung[0]);
  assert.equal(first.paid, t.tokensPerRung[0], 'the winning position pays its tokens');
  const yesAta = await ataOf(rungs[0].yesMint, env.buyer.address);
  const noAta = await ataOf(rungs[0].noMint, env.buyer.address);
  assert.equal(env.tokenAmount(yesAta), 0n, 'the YES position is closed by the claim');
  assert.equal(env.tokenAmount(noAta), 0n, 'the NO position is closed by the claim');
  await assert.rejects(() => env.claim(rungs[0], t.tokensPerRung[0]),
    'a second claim on the same closed position is refused');
});

test('the pm-AMM takes its 2% fee out of the buy and splits it DAO, creator, pool', async () => {
  const env = await makeEnv();
  const { rungs } = await makeLadder(env);
  const rung = rungs[0];
  const daoAta = await ataOf(USDC_MINT, DAO);
  const authAta = await ataOf(USDC_MINT, rung.auth);
  const userAta = await ataOf(USDC_MINT, env.buyer.address);
  const read = () => ({
    dao: env.tokenAmount(daoAta), auth: env.tokenAmount(authAta),
    vault: env.tokenAmount(rung.vault), user: env.tokenAmount(userAta),
  });
  const before = read();
  const buy = await env.buyYes(rung, { amountIn: 1_000_000n });
  const after = read();

  // SWAP_FEE_BPS = 200 in the pm-AMM program: 2% of the USDC leg. This test pins the
  // split, which is the part a reader would otherwise have to trust: 1% to the DAO, 1%
  // to the round's creator account (the balance sweep_creator_fee later moves), and the
  // remaining 98% into the pool. Measured against the deployed pm-AMM.
  const fee = 1_000_000n * 200n / 10_000n;
  const daoShare = after.dao - before.dao;
  const creatorShare = after.auth - before.auth;
  const poolShare = after.vault - before.vault;
  assert.equal(before.user - after.user, 1_000_000n, 'the buyer pays the full amount');
  assert.equal(buy.spent, 1_000_000n);
  assert.equal(daoShare, fee / 2n, 'the DAO takes half the fee');
  assert.equal(creatorShare, fee / 2n, 'the creator account takes the other half');
  assert.equal(poolShare, 1_000_000n - fee, 'the pool keeps the input less the fee');
  assert.equal(daoShare + creatorShare + poolShare, 1_000_000n, 'the three legs are exactly what the buyer paid');
});
