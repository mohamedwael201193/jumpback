# Resolution backtest

One command, from the repository root:

```
PYTH_API_KEY=<free key from app.pyth.com> node backtest/resolve-backtest.mjs
```

It fetches 52 weeks of real Pyth SOL/USD prices, runs the rule the program runs,
and rewrites `backtest/resolve-backtest.json` with one row per weekly ladder plus
the counts. No dependencies: Node 18 or newer is the whole requirement.

The key is only needed to re-fetch. The committed JSON is the output of this
script and can be checked row by row without one.

## The rule being tested

A ladder ends Friday 20:00 UTC. Its strike is `floor(S0 * (10000 + offset_bps) / 10000)`,
where `S0` is the price at the moment the ladder opened, which this backtest takes
as the moment the previous ladder settled, so each ladder runs exactly one week.
Four rungs per ladder at +3, +6, +9 and +12 percent, the same offsets the product
ships. The settlement print is the first Pyth print whose `publish_time` falls in
`[end, end + 600]`, the same ten-minute window and the same comparison the program
performs: YES when the print is above the strike, NO otherwise.

## Two sources, labelled on every row

- `signed-update`: the exact signed Pyth update the program would consume, fetched
  by publish time. Pyth's historical API only serves these for recent weeks, and
  the boundary is visible in the data.
- `1m-bar`: Pyth's own one-minute bar for the minute containing the instant, using
  its open. Same feed and same publisher, but a bar open is not a signed update and
  could not be passed to `record_print`. Used only where the signed update is gone.

Where both exist the run reports how far the bar sits from the exact print. At the
minute boundaries these ladders use, the two agree exactly.

## What this proves, and what it does not

It proves the rule behaves on a year of real prices: it produces a definite outcome
for every week, and it shows how often a ten-minute window would have had no print
at all. It does not prove that anyone traded any of these rounds. There are no
positions, no payouts and no counterparties here, and it must not be presented as
traction. A backtest is a property test of a rule, not evidence of users.

## Running it

- `node backtest/resolve-backtest.mjs --check` re-derives every row of the committed JSON from the rule, with no network and no key, and exits 0 when the rows and the counts match.
- `PYTH_API_KEY=<free key from app.pyth.com> node backtest/resolve-backtest.mjs` re-fetches the prices and rewrites the JSON.
