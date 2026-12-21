-- AetherTerm GLOBAL v1.12 — historical position snapshots.
-- MANUAL MIGRATION ONLY: do not run against Neon until explicitly approved.
-- The application cron checks for these tables and skips detailed capture
-- when they are absent; it never executes this file or creates these tables.

BEGIN;

CREATE TABLE IF NOT EXISTS portfolio_position_snapshots (
  id BIGSERIAL PRIMARY KEY,
  account_id TEXT NOT NULL,
  snapshot_date DATE NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL,
  base_currency TEXT,
  reported_invested_value NUMERIC(18, 4),
  positions_value_sum NUMERIC(18, 4),
  position_count INTEGER NOT NULL DEFAULT 0,
  data_status TEXT NOT NULL DEFAULT 'partial'
    CHECK (data_status IN ('complete', 'partial', 'error')),
  reconciliation_status TEXT NOT NULL DEFAULT 'not_comparable'
    CHECK (reconciliation_status IN ('matched', 'difference', 'not_comparable')),
  reconciliation_difference NUMERIC(18, 4),
  source TEXT NOT NULL DEFAULT 'trading212_positions',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, snapshot_date)
);

CREATE TABLE IF NOT EXISTS portfolio_position_snapshot_items (
  id BIGSERIAL PRIMARY KEY,
  snapshot_id BIGINT NOT NULL
    REFERENCES portfolio_position_snapshots(id) ON DELETE CASCADE,
  t212_ticker TEXT NOT NULL,
  isin TEXT,
  instrument_type TEXT,
  instrument_name TEXT,
  quantity NUMERIC(28, 12),
  average_price_paid NUMERIC(24, 10),
  current_price NUMERIC(24, 10),
  instrument_currency TEXT,
  wallet_currency TEXT,
  position_value_account NUMERIC(18, 4),
  total_cost_account NUMERIC(18, 4),
  unrealized_pnl_account NUMERIC(18, 4),
  fx_impact_account NUMERIC(18, 4),
  quantity_available_for_trading NUMERIC(28, 12),
  quantity_in_pies NUMERIC(28, 12),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (snapshot_id, t212_ticker)
);

CREATE INDEX IF NOT EXISTS idx_position_snapshots_account_date
  ON portfolio_position_snapshots (account_id, snapshot_date DESC);

COMMIT;
