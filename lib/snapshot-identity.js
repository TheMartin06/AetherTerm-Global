import { createHash } from "node:crypto";

const LEGACY_FALLBACK_SECRET = "aetherterm_canonical_v111";

function clean(value) {
  return String(value ?? "").trim();
}

function hashIdentity(secret, scope) {
  return createHash("sha256")
    .update(`${secret || LEGACY_FALLBACK_SECRET}::${scope}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Resolves the canonical snapshots identity.
 *
 * Stable mode is deliberately opt-in: both SNAPSHOTS_ACCOUNT_ID and
 * SNAPSHOTS_ACCOUNT_SALT must be configured. Until then, the exact legacy
 * key-derived identity remains active so existing installations keep working.
 */
export function resolveSnapshotIdentity(env = process.env) {
  const apiKey = clean(env.T212_API_KEY);
  const envMode = clean(env.T212_ENV || "live").toLowerCase();
  if (!apiKey) return { ok: false, reason: "missing_t212_key" };
  if (!["live", "demo"].includes(envMode)) return { ok: false, reason: "invalid_t212_environment" };

  const stableAccountId = clean(env.SNAPSHOTS_ACCOUNT_ID);
  const stableSalt = clean(env.SNAPSHOTS_ACCOUNT_SALT);
  const stableRequested = Boolean(stableAccountId || stableSalt);

  if (stableRequested) {
    if (stableAccountId.length < 16 || stableAccountId.length > 128 ||
        !/^[A-Za-z0-9_-]+$/.test(stableAccountId) || stableSalt.length < 32) {
      return { ok: false, reason: "invalid_stable_identity_config" };
    }

    const canonicalAccountId = hashIdentity(
      stableSalt,
      `aetherterm_snapshots_owner_v1:${envMode}:${stableAccountId}`
    );

    // The old implementation could have used any of these secrets depending
    // on which variables existed when the original rows were written.
    const legacySecrets = [
      env.SNAPSHOTS_ACCOUNT_SALT,
      env.APP_TOKEN,
      env.CRON_SECRET,
      ""
    ].map(clean);
    const legacyAccountIds = [...new Set(legacySecrets.map((secret) =>
      hashIdentity(secret, `${envMode}:${apiKey}`)
    ))].filter((id) => id !== canonicalAccountId);

    return {
      ok: true,
      mode: "stable",
      canonicalAccountId,
      legacyAccountIds,
      envMode
    };
  }

  // Backward-compatible mode, byte-for-byte equivalent to the old resolver.
  const legacySecret = clean(env.SNAPSHOTS_ACCOUNT_SALT || env.APP_TOKEN || env.CRON_SECRET || "");
  const legacyAccountId = hashIdentity(legacySecret, `${envMode}:${apiKey}`);
  return {
    ok: true,
    mode: "legacy_credential",
    canonicalAccountId: legacyAccountId,
    legacyAccountIds: [],
    envMode
  };
}

/**
 * Stores old account IDs as aliases instead of moving/deleting snapshot rows.
 * Conflicting aliases fail closed: an old ID must never be reassigned to a
 * different canonical account.
 */
export async function ensureSnapshotAccountAliases(queryNeonHttp, dbUrl, identity) {
  if (!identity || identity.mode !== "stable" || identity.legacyAccountIds.length === 0) {
    return [identity.canonicalAccountId];
  }

  await queryNeonHttp(dbUrl, `
    CREATE TABLE IF NOT EXISTS portfolio_snapshot_account_aliases (
      legacy_account_id TEXT PRIMARY KEY,
      canonical_account_id TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const aliasRowsSql = identity.legacyAccountIds
    .map((_, index) =>
      `SELECT $${index + 1}::text AS legacy_account_id, $${identity.legacyAccountIds.length + 1}::text AS canonical_account_id`
    )
    .join(" UNION ALL ");
  const aliasParams = [...identity.legacyAccountIds, identity.canonicalAccountId];

  await queryNeonHttp(
    dbUrl,
    `INSERT INTO portfolio_snapshot_account_aliases (legacy_account_id, canonical_account_id)
     ${aliasRowsSql}
     ON CONFLICT (legacy_account_id) DO NOTHING`,
    aliasParams
  );

  const aliasPlaceholders = identity.legacyAccountIds
    .map((_, index) => `$${index + 1}`)
    .join(", ");
  const existing = await queryNeonHttp(
    dbUrl,
    `SELECT legacy_account_id, canonical_account_id
     FROM portfolio_snapshot_account_aliases
     WHERE legacy_account_id IN (${aliasPlaceholders})`,
    identity.legacyAccountIds
  );

  if (existing.length !== identity.legacyAccountIds.length ||
      existing.some((row) => row.canonical_account_id !== identity.canonicalAccountId)) {
    throw new Error("La identidad histórica ya está asociada a otra cuenta. Se bloqueó la lectura/escritura para evitar mezclar carteras.");
  }

  return [identity.canonicalAccountId, ...identity.legacyAccountIds];
}
