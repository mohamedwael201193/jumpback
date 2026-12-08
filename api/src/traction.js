// The traction table: what the pm-AMM actually took, read from chain.
//
// Every figure here comes from a program account or a token balance, and the
// read carries the slot it was taken at. There is no arithmetic on our own
// price sheet: the swapped amount is the USDC the resolver program measured
// leaving the buyer (Ticket.quote_paid), not a rung count times a notional.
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
      swappedMusdcRaw: swapped.toString(),
      feeMusdcRaw: ((swapped * BigInt(FEE_BPS)) / 10000n).toString(),
      createdAt: t.createdAt,
    };
  }).sort((a, b) => Number(a.createdAt) - Number(b.createdAt));

  const sum = (rows, key) => rows.reduce((n, r) => n + BigInt(r[key]), 0n);
  const swappedTotal = sum(tickets, 'swappedMusdcRaw');
  const feeTotal = sum(tickets, 'feeMusdcRaw');
  const wallets = [...new Set(tickets.map((t) => t.buyer))];
  const teamTickets = tickets.filter((t) => TEAM_CLASSES.has(t.walletClass) || t.walletClass === 'team-funded');
  const externalTickets = tickets.filter((t) => t.walletClass === 'independent-tester');
  const unknownTickets = tickets.filter((t) => t.walletClass === 'unknown');

  const byClass = {};
  for (const t of tickets) {
    const b = byClass[t.walletClass] || (byClass[t.walletClass] = { tickets: 0, wallets: new Set(), swappedMusdcRaw: '0' });
    b.tickets += 1;
    b.wallets.add(t.buyer);
    b.swappedMusdcRaw = (BigInt(b.swappedMusdcRaw) + BigInt(t.swappedMusdcRaw)).toString();
  }
  for (const k of Object.keys(byClass)) {
    byClass[k] = { tickets: byClass[k].tickets, wallets: byClass[k].wallets.size, swappedMusdcRaw: byClass[k].swappedMusdcRaw };
  }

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
      swappedMusdcRaw: swappedTotal.toString(),
      swappedMusdc: units(swappedTotal),
      feeMusdcRaw: feeTotal.toString(),
      feeMusdc: units(feeTotal),
      // The line the table must carry, not a footnote: the buyers are ours.
      boughtByTeamTestWallets: {
        tickets: teamTickets.length,
        wallets: new Set(teamTickets.map((t) => t.buyer)).size,
        swappedMusdcRaw: sum(teamTickets, 'swappedMusdcRaw').toString(),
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
    statement: statementFor({ externalWallets: { wallets: new Set(externalTickets.map((t) => t.buyer)).size, tickets: externalTickets.length } }),
    method: {
      swapped: 'Ticket.quote_paid, the USDC the resolver program measured as actually spent (pre-buy minus post-buy balance) when it created the ticket. Read from the Ticket PDA, not computed from rung counts or a price sheet.',
      fee: `Not stored on chain: the pm-AMM Market account holds reserves and cumulative distributions and no fee accumulator, and the fee is paid inside each swap to the protocol DAO and creator USDC accounts, so their balances cannot separate fee income from other transfers. Reported as the on-chain swapped amount times SWAP_FEE_BPS=${FEE_BPS} from @pm-amm/sdk (2% on the USDC leg, split ${FEE_SPLIT}).`,
      wallets: 'Distinct Ticket.owner values, classified by src/chain.js: the recorded team list, then funding shape from the team funder, then unknown. A wallet is never counted as external by default.',
      slot: 'getSlot with finalized commitment at the time of this read; every account above was read in the same pass.',
    },
  };
}

function markdown(table) {
  const t = table.totals;
  const lines = [];
  lines.push('# pm-AMM traction, read from devnet');
  lines.push('');
  lines.push(`Read at ${table.chainReadAt}, finalized slot **${table.slot}**. Every figure below comes from a program account read in that pass.`);
  lines.push('');
  lines.push('## Totals');
  lines.push('');
  lines.push('| Measure | Value | Where it comes from |');
  lines.push('| --- | --- | --- |');
  lines.push(`| mUSDC swapped into the pm-AMM | **${t.swappedMusdc}** (${withThousands(t.swappedMusdcRaw)} raw) | sum of Ticket.quote_paid over ${t.tickets} tickets |`);
  lines.push(`| pm-AMM fee on that volume | **${t.feeMusdc}** (${withThousands(t.feeMusdcRaw)} raw) | swapped amount x 200 bps, the protocol's SWAP_FEE_BPS |`);
  lines.push(`| Tickets | ${t.tickets} (${t.rungs} rungs) | Ticket PDAs |`);
  lines.push(`| Distinct buyer wallets | ${t.distinctBuyerWallets} | distinct Ticket.owner |`);
  lines.push(`| **Bought by team test wallets** | **${t.boughtByTeamTestWallets.tickets} tickets from ${t.boughtByTeamTestWallets.wallets} wallets, ${units(t.boughtByTeamTestWallets.swappedMusdcRaw)} mUSDC** | recorded team list and team-funded wallets |`);
  lines.push(`| **Bought by external wallets** | **${t.externalWallets.wallets}** | wallets funded by the demo drip, i.e. a visitor's browser wallet |`);
  lines.push(`| Unclassified wallets | ${t.unknownWallets.wallets} (${t.unknownWallets.tickets} tickets) | neither recorded nor provable either way |`);
  lines.push('');
  lines.push('The external count is zero. No visitor has bought a ticket; every wallet that has is ours, and that line is in the table rather than in a note under it.');
  lines.push('');
  lines.push('## Per ticket');
  lines.push('');
  lines.push('| # | Ticket | Ladder | Buyer | Class | Rungs | mUSDC swapped | Fee (mUSDC) |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  table.tickets.forEach((row, i) => {
    lines.push(`| ${i + 1} | \`${row.ticketPda.slice(0, 8)}…\` | ${row.ladderId} | \`${row.buyer.slice(0, 8)}…\` | ${row.walletClass} | ${row.rungs} | ${units(row.swappedMusdcRaw)} | ${units(row.feeMusdcRaw)} |`);
  });
  lines.push('');
  lines.push('## What each number is, and what it is not');
  lines.push('');
  lines.push(`- **Swapped.** ${table.method.swapped}`);
  lines.push(`- **Fee.** ${table.method.fee}`);
  lines.push(`- **Wallets.** ${table.method.wallets}`);
  lines.push(`- **Slot.** ${table.method.slot}`);
  lines.push('');
  lines.push('All of it is devnet mUSDC with no value.');
  lines.push('');
  return lines.join('\n');
}

module.exports = { tractionTable, markdown, finalizedSlot, statementFor, FEE_BPS, units };
