import { requireOwnerSession } from "../../lib/auth.js";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }
  if (!requireOwnerSession(req, res)) return;

  const geminiConfigured = Boolean(String(process.env.GEMINI_API_KEY || "").trim());
  const t212KeyConfigured = Boolean(String(process.env.T212_API_KEY || "").trim());
  const t212SecretConfigured = Boolean(String(process.env.T212_API_SECRET || "").trim());
  const rawEnv = String(process.env.T212_ENV || "").trim().toLowerCase();
  const t212EnvValid = ["live", "demo"].includes(rawEnv);
  const stableSnapshotIdentityConfigured =
    String(process.env.SNAPSHOTS_ACCOUNT_ID || "").trim().length >= 16 &&
    String(process.env.SNAPSHOTS_ACCOUNT_ID || "").trim().length <= 128 &&
    /^[A-Za-z0-9_-]+$/.test(String(process.env.SNAPSHOTS_ACCOUNT_ID || "").trim()) &&
    String(process.env.SNAPSHOTS_ACCOUNT_SALT || "").trim().length >= 32;
  const stableSnapshotIdentityRequested = Boolean(
    String(process.env.SNAPSHOTS_ACCOUNT_ID || "").trim() ||
    String(process.env.SNAPSHOTS_ACCOUNT_SALT || "").trim()
  );
  const snapshotIdentityMode = stableSnapshotIdentityConfigured
    ? "stable"
    : (stableSnapshotIdentityRequested ? "misconfigured" : "legacy_credential");
  const databaseConfigured = Boolean(String(
    process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL || ""
  ).trim());
  const rawVercelEnv = String(process.env.VERCEL_ENV || "").trim().toLowerCase();
  const deploymentEnvironment = ["production", "preview", "development"].includes(rawVercelEnv)
    ? rawVercelEnv
    : "unknown";
  const isPreview = deploymentEnvironment === "preview";
  const t212ExportsEnabled = !isPreview || process.env.ALLOW_PREVIEW_T212_EXPORTS === "true";

  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  return res.status(200).json({
    deployment: {
      environment: deploymentEnvironment,
      isPreview
    },
    gemini: { configured: geminiConfigured },
    snapshots: {
      databaseConfigured,
      configured: databaseConfigured && t212KeyConfigured && t212EnvValid &&
        (!stableSnapshotIdentityRequested || stableSnapshotIdentityConfigured),
      stableIdentityConfigured: stableSnapshotIdentityConfigured,
      identityMode: snapshotIdentityMode
    },
    trading212: {
      configured: t212KeyConfigured && t212EnvValid,
      credentialMode: t212SecretConfigured ? "key_pair" : (t212KeyConfigured ? "legacy_key" : "missing"),
      environment: t212EnvValid ? rawEnv : null,
      environmentValid: t212EnvValid,
      exportsEnabled: t212ExportsEnabled
    }
  });
}
