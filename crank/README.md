# crank/ — settlement crank (devnet only)

`record_print` is permissionless, but somebody has to call it: the program accepts a
print only when `end_ts <= publish_time <= end_ts + 600`, so a round nobody records
inside that window can never settle. This service is that somebody.

Every `POLL_MS` (default 60 s) it lists open rounds past their end whose window is
still open, groups them by ladder, and records all four rungs of a ladder in ONE
transaction, so the rungs share a single print. It settles a round only after that
window has closed (`end_ts + 600`): the program refuses a settle while the window is
still open, and an earlier in-window print can still replace the stored one until then. It serves its own state, including
the last successful settle and its signature, at `GET /` (JSON), which is what the
site's proof section reads.

## Run

```
npm install --prefix crank
CRANK_KEYPAIR_JSON='[ ...devnet secret key array... ]' \
SOLANA_RPC_URL=https://api.devnet.solana.com \
npm start --prefix crank
```

Refuses to start unless the RPC URL contains `devnet`. The keypair is a devnet burner
only; never commit it, and never point this at mainnet.

## What it cannot do

It cannot settle a round whose window has closed: the program refuses a print past
`end + 600`. It cannot settle on a print it cannot verify: only a Full PriceUpdateV2
for the SOL/USD feed with confidence <= 1% is accepted. And it will not settle a round
the moment it records the print: the resolve call waits for `end_ts + 600`, so a round
it has just recorded is settled on a later tick, once its window is closed. If it is
down for a whole
window, that round stays open, and there is no void path in this build.
