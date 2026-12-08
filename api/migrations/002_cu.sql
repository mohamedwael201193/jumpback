-- 002_cu.sql — compute units per transaction, from the evidence run.
-- Source: TICKET-EVIDENCE.md §5 "Every transaction" table (CU column, re-fetched
-- with getTransaction at generation time) + state.json (createCU per rung).
-- These are measured on-chain CU, not estimates. The buy txs covered TWO rungs
-- each (rungs 1+2 in one tx, 911693 CU; rungs 3+4 in one tx, 912644 CU), so
-- receipts.buy_cu is the CU of the whole buy tx that bought that rung (shared
-- across the two rungs in the tx — see the note on the column). record_print
-- (29658 CU) is likewise one tx for all four rounds.
-- Source of the column list: TICKET-EVIDENCE.md §5, the same table as above.

ALTER TABLE receipts
  ADD COLUMN IF NOT EXISTS buy_cu INTEGER,
  ADD COLUMN IF NOT EXISTS record_print_cu INTEGER,
  ADD COLUMN IF NOT EXISTS resolve_cu INTEGER,
  ADD COLUMN IF NOT EXISTS claim_cu INTEGER;

ALTER TABLE rounds
  ADD COLUMN IF NOT EXISTS create_cu INTEGER,
  ADD COLUMN IF NOT EXISTS deposit_cu INTEGER,
  ADD COLUMN IF NOT EXISTS record_print_cu INTEGER,
  ADD COLUMN IF NOT EXISTS resolve_cu INTEGER;

ALTER TABLE ladders
  ADD COLUMN IF NOT EXISTS create_cu INTEGER; -- create_ladder tx CU (14136, TICKET-EVIDENCE §5)

COMMENT ON COLUMN receipts.buy_cu IS 'CU of the buy tx (TICKET-EVIDENCE §5). One tx bought two rungs, so the same value appears on both rungs of that tx.';
COMMENT ON COLUMN receipts.record_print_cu IS 'CU of the record_print tx (29658, one tx for all four rounds).';
