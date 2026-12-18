const DATA_STATUSES = new Set(["complete", "partial", "error"]);
const RECONCILIATION_STATUSES = new Set(["matched", "difference", "not_comparable"]);
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

function optionalNumber(value, fieldName) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") {
    throw new TypeError(`${fieldName} debe ser numérico o null.`);
  }
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) throw new TypeError(`${fieldName} no es un número finito.`);
  return number;
}

function optionalText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizePosition(position, index, seenTickers) {
  if (!position || typeof position !== "object" || Array.isArray(position)) {
    throw new TypeError(`La posición ${index} no es un objeto válido.`);
  }

  const ticker = optionalText(position.t212Ticker)?.toUpperCase();
  if (!ticker) throw new TypeError(`La posición ${index} no contiene t212Ticker.`);
  if (seenTickers.has(ticker)) throw new TypeError(`Ticker duplicado en snapshot: ${ticker}.`);
  seenTickers.add(ticker);

  return {
    t212_ticker: ticker,
    isin: optionalText(position.isin)?.toUpperCase() ?? null,
    instrument_type: optionalText(position.instrumentType)?.toUpperCase() ?? null,
    instrument_name: optionalText(position.instrumentName),
    quantity: optionalNumber(position.quantity, `${ticker}.quantity`),
    average_price_paid: optionalNumber(position.averagePricePaid, `${ticker}.averagePricePaid`),
    current_price: optionalNumber(position.currentPrice, `${ticker}.currentPrice`),
    instrument_currency: optionalText(position.instrumentCurrency)?.toUpperCase() ?? null,
    wallet_currency: optionalText(position.walletCurrency)?.toUpperCase() ?? null,
    position_value_account: optionalNumber(position.positionValueAccount, `${ticker}.positionValueAccount`),
    total_cost_account: optionalNumber(position.totalCostAccount, `${ticker}.totalCostAccount`),
    unrealized_pnl_account: optionalNumber(position.unrealizedPnlAccount, `${ticker}.unrealizedPnlAccount`),
    fx_impact_account: optionalNumber(position.fxImpactAccount, `${ticker}.fxImpactAccount`),
    quantity_available_for_trading: optionalNumber(position.quantityAvailable, `${ticker}.quantityAvailable`),
    quantity_in_pies: optionalNumber(position.quantityInPies, `${ticker}.quantityInPies`)
  };
}

function getMadridDateTimeParts(date) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  const parts = formatter.formatToParts(date);
  const read = (type) => parts.find((part) => part.type === type)?.value;
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    weekday: read("weekday"),
    hour: Number(read("hour")),
    minute: Number(read("minute"))
  };
}

export function getMadridSnapshotDate(date = new Date()) {
  const parsed = date instanceof Date ? date : new Date(date);
  if (!Number.isFinite(parsed.getTime())) throw new TypeError("Fecha de captura no válida.");
  const parts = getMadridDateTimeParts(parsed);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

/**
 * The existing Vercel schedule ends at 23:45 Madrid time on weekdays and
 * 22:00 Madrid time on weekends. This predicate allows one EOD capture per
 * day without adding another cron schedule.
 */
export function isDailyPositionSnapshotSlot(date = new Date(), cadenceMode = "weekday_15m") {
  const parsed = date instanceof Date ? date : new Date(date);
  if (!Number.isFinite(parsed.getTime())) return false;
  const parts = getMadridDateTimeParts(parsed);
  const isWeekend = parts.weekday === "Sat" || parts.weekday === "Sun";
  if (isWeekend) return parts.hour === 22 && parts.minute === 0;

  // In 30-minute mode, the existing last allowed weekday invocation is 23:30.
  // In the default 15-minute mode, it is 23:45.
  const finalWeekdayMinute = cadenceMode === "intraday_30m" ? 30 : 45;
  return parts.hour === 23 && parts.minute === finalWeekdayMinute;
}

export async function ensurePositionSnapshotTables(queryNeonHttp, dbUrl) {
  if (typeof queryNeonHttp !== "function") throw new TypeError("queryNeonHttp debe ser una función.");
  if (!optionalText(dbUrl)) throw new TypeError("DATABASE_URL es obligatorio.");

  await queryNeonHttp(dbUrl, `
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
  `);

  await queryNeonHttp(dbUrl, `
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
  `);

  await queryNeonHttp(dbUrl, `
    CREATE INDEX IF NOT EXISTS idx_position_snapshots_account_date
      ON portfolio_position_snapshots (account_id, snapshot_date DESC);
  `);
}

/**
 * Atomically upserts one daily snapshot and its position rows.
 *
 * Quality priority is complete > partial > error. A lower-quality retry
 * cannot replace a better snapshot already stored for the same account/day.
 * Header + detail replacement happen in one SQL statement.
 */
export async function upsertDailyPositionSnapshot(queryNeonHttp, dbUrl, input = {}) {
  if (typeof queryNeonHttp !== "function") throw new TypeError("queryNeonHttp debe ser una función.");
  if (!optionalText(dbUrl)) throw new TypeError("DATABASE_URL es obligatorio.");

  const accountId = optionalText(input.accountId);
  if (!accountId) throw new TypeError("accountId es obligatorio.");

  const snapshotDate = optionalText(input.snapshotDate);
  if (!snapshotDate || !/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) {
    throw new TypeError("snapshotDate debe tener formato YYYY-MM-DD.");
  }
  const parsedDay = new Date(`${snapshotDate}T00:00:00.000Z`);
  if (!Number.isFinite(parsedDay.getTime()) || parsedDay.toISOString().slice(0, 10) !== snapshotDate) {
    throw new TypeError("snapshotDate no es una fecha válida.");
  }

  const capturedAt = input.capturedAt instanceof Date
    ? input.capturedAt
    : new Date(input.capturedAt);
  if (!Number.isFinite(capturedAt.getTime())) throw new TypeError("capturedAt no es una fecha válida.");

  const dataStatus = input.dataStatus || "partial";
  if (!DATA_STATUSES.has(dataStatus)) throw new TypeError("dataStatus no válido.");
  const reconciliationStatus = input.reconciliationStatus || "not_comparable";
  if (!RECONCILIATION_STATUSES.has(reconciliationStatus)) {
    throw new TypeError("reconciliationStatus no válido.");
  }

  const rawCurrency = optionalText(input.baseCurrency)?.toUpperCase() ?? null;
  const baseCurrency = rawCurrency && CURRENCY_PATTERN.test(rawCurrency) ? rawCurrency : null;
  const reportedInvestedValue = optionalNumber(input.reportedInvestedValue, "reportedInvestedValue");
  const positionsValueSum = optionalNumber(input.positionsValueSum, "positionsValueSum");
  const reconciliationDifference = optionalNumber(
    input.reconciliationDifference, "reconciliationDifference"
  );
  const rawPositions = input.positions ?? [];
  if (!Array.isArray(rawPositions)) throw new TypeError("positions debe ser una lista.");
  if (dataStatus === "error" && rawPositions.length > 0) {
    throw new TypeError("Un snapshot con dataStatus=error no puede contener posiciones.");
  }

  const seenTickers = new Set();
  const positions = rawPositions.map((position, index) =>
    normalizePosition(position, index, seenTickers)
  );
  const source = optionalText(input.source) || "trading212_positions";
  const errorMessage = optionalText(input.errorMessage)?.slice(0, 500) ?? null;

  const sql = `
    WITH upserted AS (
      INSERT INTO portfolio_position_snapshots (
        account_id, snapshot_date, captured_at, base_currency,
        reported_invested_value, positions_value_sum, position_count,
        data_status, reconciliation_status, reconciliation_difference,
        source, error_message
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
      )
      ON CONFLICT (account_id, snapshot_date) DO UPDATE SET
        captured_at = EXCLUDED.captured_at,
        base_currency = EXCLUDED.base_currency,
        reported_invested_value = EXCLUDED.reported_invested_value,
        positions_value_sum = EXCLUDED.positions_value_sum,
        position_count = EXCLUDED.position_count,
        data_status = EXCLUDED.data_status,
        reconciliation_status = EXCLUDED.reconciliation_status,
        reconciliation_difference = EXCLUDED.reconciliation_difference,
        source = EXCLUDED.source,
        error_message = EXCLUDED.error_message
      WHERE
        CASE portfolio_position_snapshots.data_status
          WHEN 'complete' THEN 3
          WHEN 'partial' THEN 2
          ELSE 1
        END
        <
        CASE EXCLUDED.data_status
          WHEN 'complete' THEN 3
          WHEN 'partial' THEN 2
          ELSE 1
        END
        OR (
          CASE portfolio_position_snapshots.data_status
            WHEN 'complete' THEN 3
            WHEN 'partial' THEN 2
            ELSE 1
          END
          =
          CASE EXCLUDED.data_status
            WHEN 'complete' THEN 3
            WHEN 'partial' THEN 2
            ELSE 1
          END
          AND EXCLUDED.captured_at >= portfolio_position_snapshots.captured_at
        )
      RETURNING id
    ),
    deleted AS (
      DELETE FROM portfolio_position_snapshot_items AS items
      USING upserted
      WHERE items.snapshot_id = upserted.id
      RETURNING items.snapshot_id
    ),
    inserted AS (
      INSERT INTO portfolio_position_snapshot_items (
        snapshot_id, t212_ticker, isin, instrument_type, instrument_name,
        quantity, average_price_paid, current_price, instrument_currency,
        wallet_currency, position_value_account, total_cost_account,
        unrealized_pnl_account, fx_impact_account,
        quantity_available_for_trading, quantity_in_pies
      )
      SELECT
        upserted.id,
        position.t212_ticker,
        position.isin,
        position.instrument_type,
        position.instrument_name,
        position.quantity,
        position.average_price_paid,
        position.current_price,
        position.instrument_currency,
        position.wallet_currency,
        position.position_value_account,
        position.total_cost_account,
        position.unrealized_pnl_account,
        position.fx_impact_account,
        position.quantity_available_for_trading,
        position.quantity_in_pies
      FROM upserted
      CROSS JOIN LATERAL jsonb_to_recordset($13::jsonb) AS position(
        t212_ticker TEXT,
        isin TEXT,
        instrument_type TEXT,
        instrument_name TEXT,
        quantity NUMERIC,
        average_price_paid NUMERIC,
        current_price NUMERIC,
        instrument_currency TEXT,
        wallet_currency TEXT,
        position_value_account NUMERIC,
        total_cost_account NUMERIC,
        unrealized_pnl_account NUMERIC,
        fx_impact_account NUMERIC,
        quantity_available_for_trading NUMERIC,
        quantity_in_pies NUMERIC
      )
      WHERE (SELECT COUNT(*) FROM deleted) >= 0
      RETURNING id
    )
    SELECT
      upserted.id AS snapshot_id,
      (SELECT COUNT(*) FROM inserted)::INTEGER AS item_count
    FROM upserted;
  `;

  const rows = await queryNeonHttp(dbUrl, sql, [
    accountId,
    snapshotDate,
    capturedAt.toISOString(),
    baseCurrency,
    reportedInvestedValue,
    positionsValueSum,
    positions.length,
    dataStatus,
    reconciliationStatus,
    reconciliationDifference,
    source,
    errorMessage,
    JSON.stringify(positions)
  ]);

  if (!rows.length) {
    return {
      stored: false,
      reason: "higher_quality_snapshot_exists",
      snapshotDate,
      itemCount: 0
    };
  }

  return {
    stored: true,
    snapshotId: rows[0].snapshot_id,
    snapshotDate,
    itemCount: Number(rows[0].item_count ?? positions.length)
  };
}
