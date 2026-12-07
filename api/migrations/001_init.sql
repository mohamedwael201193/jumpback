-- Jumpback API schema. Devnet only.
-- 001_init.sql — receipts / ladders / rounds / team wallets.
-- wallet_class: 'team' | 'independent-tester'. A wallet is 'team' iff its
-- pubkey is in team_wallets (disclosed team test wallets, derived live from
-- the evidence transactions). Anything else is 'independent-tester'.
-- Traction is counted on independent-tester activity ONLY; team activity is
-- reported separately and never mixed in. All amounts are devnet mUSDC raw
-- (6 decimals) unless labelled otherwise. No mainnet usage exists.

CREATE TABLE IF NOT EXISTS team_wallets (
  pubkey      TEXT PRIMARY KEY,
  role        TEXT NOT NULL,
  source      TEXT NOT NULL,          -- e.g. 'tx:<sig>' the pubkey was derived from, or 'handoff'
  derived_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ladders (
  ladder_id   BIGINT PRIMARY KEY,
  ladder_pda  TEXT NOT NULL,
  end_ts      BIGINT NOT NULL,        -- unix seconds (shared round end)
  s0_raw      BIGINT NOT NULL,        -- Pyth SOL/USD raw price, expo -8
  expo        INT NOT NULL DEFAULT -8,
  base_pub    BIGINT,                 -- publish_time of the S0 print
  creator     TEXT NOT NULL,          -- creator wallet pubkey
  wallet_class TEXT NOT NULL DEFAULT 'team'
    CHECK (wallet_class IN ('team', 'independent-tester')),
  state       TEXT NOT NULL DEFAULT 'open'
    CHECK (state IN ('open', 'ended', 'resolved')),
  create_tx   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rounds (
  round_id    BIGINT PRIMARY KEY,
  ladder_id   BIGINT NOT NULL REFERENCES ladders(ladder_id),
  round_pda   TEXT NOT NULL,
  auth_pda    TEXT NOT NULL,
  market      TEXT NOT NULL,          -- pm-AMM market account
  yes_mint    TEXT,
  no_mint     TEXT,
  offset_bps  INT NOT NULL,
  strike_raw  BIGINT NOT NULL,
  end_ts      BIGINT NOT NULL,
  expo        INT NOT NULL DEFAULT -8,
  base_sol_raw BIGINT NOT NULL,
  state       INT NOT NULL DEFAULT 0, -- 0 open, 1 resolved (on-chain)
  outcome     INT NOT NULL DEFAULT 0, -- 0 none, 1 YES, 2 NO (on-chain)
  print_price_raw BIGINT,
  print_pub   BIGINT,
  has_print   INT NOT NULL DEFAULT 0,
  resolver    TEXT,                   -- wallet that called resolve
  resolved_at BIGINT,
  create_tx   TEXT,
  resolve_tx  TEXT,
  record_print_tx TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rounds_ladder_idx ON rounds(ladder_id);

CREATE TABLE IF NOT EXISTS receipts (
  id          SERIAL PRIMARY KEY,
  round_id    BIGINT NOT NULL REFERENCES rounds(round_id),
  ladder_id   BIGINT NOT NULL REFERENCES ladders(ladder_id),
  rung        INT NOT NULL,           -- 1..4 within the ladder
  offset_bps  INT NOT NULL,
  strike_raw  BIGINT NOT NULL,
  print_price_raw BIGINT,
  print_pub   BIGINT,                 -- publish_time of the settlement print
  print_prev_publish_time BIGINT,     -- NULL until the archiver keeper records it;
                                      -- the strict unique-print rule needs it
  rule_used   TEXT NOT NULL,          -- e.g. 'legacy-write-once-earliest' (pre-fix)
                                      -- or 'strict-unique-print' (post-fix, keeper-fed)
  outcome     TEXT CHECK (outcome IN ('YES', 'NO', 'unresolved')),
  buyer       TEXT NOT NULL,          -- wallet that bought the rung
  wallet_class TEXT NOT NULL
    CHECK (wallet_class IN ('team', 'independent-tester')),
  buy_tx      TEXT,                   -- tx that bought YES on this rung
  buy_usdc_raw BIGINT,               -- mUSDC raw spent on this rung (buy leg)
  buy_yes_raw BIGINT,                -- YES tokens quoted/received (raw)
  claim_tx    TEXT,                   -- claim_winnings tx (NULL if not claimed / 0)
  claim_amount_raw BIGINT NOT NULL DEFAULT 0, -- mUSDC raw actually received
  claim_slot  BIGINT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (round_id, buyer)
);
CREATE INDEX IF NOT EXISTS receipts_ladder_idx ON receipts(ladder_id);
CREATE INDEX IF NOT EXISTS receipts_wallet_class_idx ON receipts(wallet_class);
CREATE INDEX IF NOT EXISTS receipts_created_idx ON receipts(created_at DESC);
