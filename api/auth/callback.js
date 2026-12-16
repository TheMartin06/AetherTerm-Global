import { timingSafeEqual } from "node:crypto";
import {
  getAuthConfig, parseCookies, verifySignedPayload, verifyAuth0IdToken,
  createSessionToken, makeCookie, clearCookie, SESSION_COOKIE,
  TRANSACTION_COOKIE, AUTH_TTLS
} from "../../lib/auth.js";

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }

  const config = getAuthConfig();
  if (!config) return res.status(503).json({ error: "Autenticación no configurada en el servidor." });

  const cookies = parseCookies(req.headers.cookie || "");
  const transaction = verifySignedPayload(cookies[TRANSACTION_COOKIE], config.sessionSecret);
  const code = typeof req.query?.code === "string" ? req.query.code : "";
  const state = typeof req.query?.state === "string" ? req.query.state : "";

  if (!transaction || !code || code.length > 4096 ||
      !safeEqual(state, transaction.state) || typeof transaction.verifier !== "string") {
    res.setHeader("Set-Cookie", clearCookie(TRANSACTION_COOKIE));
    return res.status(400).json({ error: "La respuesta de autenticación ha caducado o no es válida. Vuelve a iniciar sesión." });
  }

  try {
    const tokenResponse = await fetch("https://" + config.domain + "/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: config.callbackUrl,
        code_verifier: transaction.verifier
      }),
      signal: AbortSignal.timeout(10000),
      cache: "no-store"
    });
    if (!tokenResponse.ok) throw new Error("Token exchange failed");
    const tokens = await tokenResponse.json();
    const identity = await verifyAuth0IdToken(tokens.id_token, config, transaction.nonce);
    const sessionToken = createSessionToken(identity, config.sessionSecret);
    res.setHeader("Set-Cookie", [
      makeCookie(SESSION_COOKIE, sessionToken, AUTH_TTLS.sessionSeconds),
      clearCookie(TRANSACTION_COOKIE)
    ]);
    return res.redirect(302, config.baseUrl + "/");
  } catch {
    res.setHeader("Set-Cookie", clearCookie(TRANSACTION_COOKIE));
    return res.status(401).json({ error: "No se pudo verificar el acceso. Comprueba que la cuenta esté autorizada e inténtalo de nuevo." });
  }
}
