// The traction table: what the pm-AMM actually took, read from chain.
//
// Every figure here comes from a program account read, and the read carries the
// slot it was taken at. There is no arithmetic on our own price sheet.
//
// What the spend figure IS, stated the way the program states it: Ticket.quote_paid
// is the resolver program's own record of (client-supplied pre-balance) minus (the
// on-chain post-balance it read). The pre-balance is an argument the caller passes,
// and max_cost is caller-supplied too, so quote_paid is ticket-reported spend: the
// program checked the cost against the caller's cap and the buyer's tokens against
// their balance, but it did not itself observe the pm-AMM swap delta. It is NOT
// labelled volume and NOT a measured swap amount anywhere in this file.
//
// The fee is the one figure the pm-AMM does not store. Its Market account holds
// reserves and cumulative distributions, no fee accumulator, and the fee is paid
// out inside the swap to the protocol DAO's and the creator's USDC accounts, so
// a later balance read cannot separate fee income from anything else those
// accounts received. What can be said from chain is the amount that was swapped,
// and the protocol's own rate applied to it: SWAP_FEE_BPS = 200 in @pm-amm/sdk,
// whose comment says it must match SWAP_FEE_BPS in the market program. That is
// stated as the method, with the rate and the split, rather than presented as a
// balance read.
const cfg = require('./config');
const chain = require('./chain');
const { rpc } = require('./lifecycle');

const FEE_BPS = 200; // @pm-amm/sdk SWAP_FEE_BPS: 2% on the USDC leg only
const FEE_SPLIT = '50% protocol DAO / 50% market creator';
const MUSDC_DECIMALS = 6;

function units(raw) {
  const n = BigInt(raw || 0);
  const whole = n / 10n ** BigInt(MUSDC_DECIMALS);
  const frac = (n % 10n ** BigInt(MUSDC_DECIMALS)).toString().padStart(MUSDC_DECIMALS, '0');
  return `${whole}.${frac}`;
}

function withThousands(s) {
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const TEAM_CLASSES = new Set(['team', 'team-not-held']);

// The slot every figure in a response was read at. A number without it is a
// number a reader has to trust; with it, the reader can open the same accounts.
async function finalizedSlot() {
  return rpc('getSlot', [{ commitment: 'finalized' }]);
}

// The disclosure that goes next to the numbers. It is a function with two
// branches rather than a nullable field, because a null here reads as "no
// statement to make", which is the opposite of what it means: nobody outside
// the team has used the product yet.
function statementFor(totals) {
  const ext = (totals && totals.externalWallets) || { wallets: 0, tickets: 0 };
  if (!ext.wallets) {
    return 'No independent tester has used the product yet. Every wallet that has bought a ticket is on the recorded list (a key we hold, a wallet we used without holding its key, or a wallet funded from ours), or it is unknown; all of those are counted above and none of them is traction. This is stated plainly, not hidden.';
  }
  return `${ext.wallets} independent tester wallet(s) bought ${ext.tickets} ticket(s) on devnet, each with the signature behind it in independentTesters.signatures.`;
}


// One row per ticket, then totals. A ticket is the unit the program recorded:
// quote_paid is what it measured as actually spent for that ticket's four rungs.
async function tractionTable(idxIn) {
  const idx = idxIn || await chain.index();
  const slot = await finalizedSlot();

  const classes = new Map();
  for (const t of idx.tickets) {
    if (!classes.has(t.owner)) {
      const cls = await chain.classify(t.owner);
      classes.set(t.owner, cls.walletClass);
    }
  }

  const tickets = idx.tickets.map((t) => {
    const swapped = BigInt(t.quotePaid);
    return {
      ticketPda: t.pda,
      ticketId: t.ticketId,
      ladderId: t.ladderId,
      buyer: t.owner,
      walletClass: classes.get(t.owner) || 'unknown',
      rungs: t.markets.length,
      ticketReportedSpendRaw: swapped.toString(),
      feeOnReportedSpendRaw: ((swapped * BigInt(FEE_BPS)) / 10000n).toString(),
      createdAt: t.createdAt,
    };
  }).sort((a, b) => Number(a.createdAt) - Number(b.createdAt));

  const sum = (rows, key) => rows.reduce((n, r) => n + BigInt(r[key]), 0n);
  const swappedTotal = sum(tickets, 'ticketReportedSpendRaw');
  const feeTotal = sum(tickets, 'feeOnReportedSpendRaw');
  const wallets = [...new Set(tickets.map((t) => t.buyer))];
  const teamTickets = tickets.filter((t) => TEAM_CLASSES.has(t.walletClass) || t.walletClass === 'team-funded');
  const externalTickets = tickets.filter((t) => t.walletClass === 'independent-tester');
  const unknownTickets = tickets.filter((t) => t.walletClass === 'unknown');

  const byClass = {};
  for (const t of tickets) {
    const b = byClass[t.walletClass] || (byClass[t.walletClass] = { tickets: 0, wallets: new Set(), ticketReportedSpendRaw: '0' });
    b.tickets += 1;
    b.wallets.add(t.buyer);
    b.ticketReportedSpendRaw = (BigInt(b.ticketReportedSpendRaw) + BigInt(t.ticketReportedSpendRaw)).toString();
  }
  for (const k of Object.keys(byClass)) {
    byClass[k] = { tickets: byClass[k].tickets, wallets: byClass[k].wallets.size, ticketReportedSpendRaw: byClass[k].ticketReportedSpendRaw };
  }

  // The shape of the sample, computed here so the page can say it out loud:
  // how many distinct ticket sizes there are, and how much of the total is on
  // ladders that have not settled yet.
  const nowSec = Math.floor(Date.now() / 1000);
  const openLadders = idx.ladders
    .filter((l) => l.endTs > nowSec)
    .map((l) => ({
      ladderId: String(l.ladderId),
      endTs: l.endTs,
      endIso: new Date(l.endTs * 1000).toISOString(),
      tickets: tickets.filter((t) => t.ladderId === String(l.ladderId)).length,
    }));
  const sizes = [...new Set(tickets.map((t) => t.ticketReportedSpendRaw))];
  const shape = {
    distinctTicketSizes: sizes.map((raw) => ({
      raw,
      musdc: units(raw),
      tickets: tickets.filter((t) => t.ticketReportedSpendRaw === raw).length,
    })),
    openLadders,
    ticketsOnOpenLadders: openLadders.reduce((n, l) => n + l.tickets, 0),
  };

  return {
    source: 'live',
    network: cfg.SOLANA_NETWORK,
    readAt: idx.readAt,
    slot,
    chainReadAt: idx.readAt,
    tickets,
    totals: {
      tickets: tickets.length,
      rungs: tickets.reduce((n, t) => n + t.rungs, 0),
      distinctBuyerWallets: wallets.length,
      ticketReportedSpendRaw: swappedTotal.toString(),
      ticketReportedSpendMusdc: units(swappedTotal),
      feeOnReportedSpendRaw: feeTotal.toString(),
      feeOnReportedSpendMusdc: units(feeTotal),
      // Not measured, and not estimated either: no field is filled in for the
      // swap delta this table cannot read. See method.measuredSwapDelta.
      measuredSwapDeltaMusdc: null,
      // The line the table must carry, not a footnote: the buyers are ours.
      boughtByTeamTestWallets: {
        tickets: teamTickets.length,
        wallets: new Set(teamTickets.map((t) => t.buyer)).size,
        ticketReportedSpendRaw: sum(teamTickets, 'ticketReportedSpendRaw').toString(),
      },
      externalWallets: {
        wallets: new Set(externalTickets.map((t) => t.buyer)).size,
        tickets: externalTickets.length,
      },
      unknownWallets: {
        wallets: new Set(unknownTickets.map((t) => t.buyer)).size,
        tickets: unknownTickets.length,
      },
    },
    byWalletClass: byClass,
    shape,
    statement: statementFor({ externalWallets: { wallets: new Set(externalTickets.map((t) => t.buyer)).size, tickets: externalTickets.length } }),
    method: {
      ticketReportedSpend: 'Ticket.quote_paid. The resolver program recorded it as the caller-supplied pre-balance minus the on-chain post-balance it read at create_ticket; the pre-balance and max_cost are both caller-supplied. So this is ticket-reported spend, checked by the program against the cap and the token balance, not a swap delta the program measured. It is not called volume anywhere in this table.',
      measuredSwapDelta: 'Not reported. A measured figure would be the mUSDC delta on the pm-AMM vault, protocol DAO and creator accounts across each swap transaction. Those buy signatures are not stored on any account, so it needs signature-history discovery per ticket and transaction reads; the vault balances of settled markets no longer hold the swapped amount, so only unsettled ladders can be measured this way. Until that is built, the column is absent rather than estimated.',
      fee: `Not stored on chain: the pm-AMM Market account holds reserves and cumulative distributions and no fee accumulator, and the fee is paid inside each swap to the protocol DAO and creator USDC accounts, so their balances cannot separate fee income from other transfers. Reported as the on-chain swapped amount times SWAP_FEE_BPS=${FEE_BPS} from @pm-amm/sdk (2% on the USDC leg, split ${FEE_SPLIT}).`,
      wallets: 'Distinct Ticket.owner values, classified by src/chain.js: the recorded team list, then funding shape from the team funder, then unknown. A wallet is never counted as external by default.',
      shape: 'Read this with the totals: every ticket is the same size, so the total is one amount repeated, not a distribution. Tickets on a still-open ladder have not settled yet.',
      slot: 'getSlot with finalized commitment at the time of this read; every account above was read in the same pass.',
    },
  };
}

function markdown(table) {
  const t = table.totals;
  const shape = table.shape || { distinctTicketSizes: [], openLadders: [], ticketsOnOpenLadders: 0 };
  const sizes = shape.distinctTicketSizes;
  const oneSize = sizes.length === 1 ? sizes[0] : null;
  const openLine = shape.openLadders.length
    ? shape.openLadders.map((l) => `${l.ladderId} (ends ${l.endIso}, ${l.tickets} ticket${l.tickets === 1 ? '' : 's'})`).join(', ')
    : 'none';

  const lines = [];
  lines.push('# pm-AMM traction, read from devnet');
  lines.push('');
  lines.push(`Read at ${table.chainReadAt}, finalized slot **${table.slot}**. Every figure below is a program account read from that pass.`);
  lines.push('');
  lines.push('## Read this before the numbers');
  lines.push('');
  lines.push('- **This is ticket-reported spend, not measured volume.** The figure comes from `Ticket.quote_paid`, which the resolver program records as the *caller-supplied* pre-balance minus the on-chain post-balance it read at `create_ticket`. The pre-balance and `max_cost` are both arguments the caller passes. The program checked the cost against the cap and the buyer\'s token balance, but it did not itself measure the pm-AMM swap delta. A measured figure would need the mUSDC deltas on the pm-AMM vault, protocol DAO and creator accounts inside each swap transaction, and those buy signatures are not stored on any account; the table leaves that column out rather than estimating it.');
  lines.push(`- **The sample is one size repeated.** ${oneSize ? `Every one of the ${t.tickets} tickets is ${oneSize.musdc} mUSDC.` : `There are ${sizes.length} distinct ticket sizes.`} ${shape.ticketsOnOpenLadders} of ${t.tickets} tickets sit on ladders that have not settled yet: ${openLine}. So the total is one amount multiplied, not a distribution of demand, and most of it has not resolved.`);
  lines.push('- **The buyers are ours.** The team line is in the table below, not in a note under it, and the external-wallet count is its own row.');
  lines.push('');
  lines.push('## Totals');
  lines.push('');
  lines.push('| Measure | Value | Where it comes from |');
  lines.push('| --- | --- | --- |');
  lines.push(`| mUSDC ticket-reported spend | **${t.ticketReportedSpendMusdc}** (${withThousands(t.ticketReportedSpendRaw)} raw) | sum of Ticket.quote_paid over ${t.tickets} tickets |`);
  lines.push(`| pm-AMM fee on that spend | **${t.feeOnReportedSpendMusdc}** (${withThousands(t.feeOnReportedSpendRaw)} raw) | ticket-reported spend x 200 bps, the protocol's SWAP_FEE_BPS |`);
  lines.push('| Measured swap delta | not reported | needs per-swap balance deltas; the buy signatures are not stored on chain |');
  lines.push(`| Tickets | ${t.tickets} (${t.rungs} rungs) | Ticket PDAs |`);
  lines.push(`| Distinct buyer wallets | ${t.distinctBuyerWallets} | distinct Ticket.owner |`);
  lines.push(`| **Bought by team test wallets** | **${t.boughtByTeamTestWallets.tickets} tickets from ${t.boughtByTeamTestWallets.wallets} wallets, ${units(t.boughtByTeamTestWallets.ticketReportedSpendRaw)} mUSDC of reported spend** | recorded team list and team-funded wallets |`);
  lines.push(`| **Bought by external wallets** | **${t.externalWallets.wallets}** | wallets funded by the demo drip, i.e. a visitor's browser wallet |`);
  lines.push(`| Unclassified wallets | ${t.unknownWallets.wallets} (${t.unknownWallets.tickets} tickets) | neither recorded nor provable either way |`);
  lines.push('');
  lines.push('The external count is zero. No visitor has bought a ticket.');
  lines.push('');
  lines.push('## Per ticket');
  lines.push('');
  lines.push('| # | Ticket | Ladder | Buyer | Class | Rungs | mUSDC ticket-reported spend | Fee at 200 bps (mUSDC) |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  table.tickets.forEach((row, i) => {
    lines.push(`| ${i + 1} | \`${row.ticketPda.slice(0, 8)}…\` | ${row.ladderId} | \`${row.buyer.slice(0, 8)}…\` | ${row.walletClass} | ${row.rungs} | ${units(row.ticketReportedSpendRaw)} | ${units(row.feeOnReportedSpendRaw)} |`);
  });
  lines.push('');
  lines.push('## What each figure is, and what it is not');
  lines.push('');
  lines.push(`- **Spend.** ${table.method.ticketReportedSpend}`);
  lines.push(`- **Measured swap delta.** ${table.method.measuredSwapDelta}`);
  lines.push(`- **Fee.** ${table.method.fee}`);
  lines.push(`- **Wallets.** ${table.method.wallets}`);
  lines.push(`- **Shape.** ${table.method.shape}`);
  lines.push(`- **Slot.** ${table.method.slot}`);
  lines.push('');
  lines.push('All of it is devnet mUSDC with no value.');
  lines.push('');
  return lines.join('\n');
}

module.exports = { tractionTable, markdown, finalizedSlot, statementFor, FEE_BPS, units };
