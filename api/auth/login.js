import {
  getAuthConfig, randomOpaqueValue, createPkcePair, createTransaction,
  makeCookie, TRANSACTION_COOKIE, AUTH_TTLS
} from "../../lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }
  const config = getAuthConfig();
  if (!config) return res.status(503).json({ error: "Autenticación no configurada en el servidor." });

  const state = randomOpaqueValue();
  const nonce = randomOpaqueValue();
  const { verifier, challenge } = createPkcePair();
  const transaction = createTransaction(state, nonce, verifier, config.sessionSecret);
  const authorizeUrl = new URL("/authorize", config.issuer);
  for (const [key, value] of Object.entries({
    response_type: "code",
    response_mode: "query",
    client_id: config.clientId,
    redirect_uri: config.callbackUrl,
    scope: "openid profile email",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256"
  })) authorizeUrl.searchParams.set(key, value);

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", makeCookie(TRANSACTION_COOKIE, transaction, AUTH_TTLS.transactionSeconds));
  return res.redirect(302, authorizeUrl.toString());
}
