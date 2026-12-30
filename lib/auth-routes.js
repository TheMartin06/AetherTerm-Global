import { timingSafeEqual } from "node:crypto";
import {
  getAuthConfig,
  randomOpaqueValue,
  createPkcePair,
  createTransaction,
  makeCookie,
  clearCookie,
  parseCookies,
  verifySignedPayload,
  verifyAuth0IdToken,
  createSessionToken,
  getSessionFromRequest,
  TRANSACTION_COOKIE,
  SESSION_COOKIE,
  AUTH_TTLS
} from "./auth.js";

function getRequestOrigin(req, fallbackOrigin) {
  const headers = req?.headers || {};
  const firstHeader = (name) => {
    const raw = headers[name];
    const value = Array.isArray(raw) ? raw[0] : raw;
    return typeof value === "string" ? value.split(",")[0].trim() : "";
  };

  const host = firstHeader("x-forwarded-host") || firstHeader("host");
  if (!host) return fallbackOrigin;

  const protocol = (firstHeader("x-forwarded-proto") || "https").toLowerCase();
  if (protocol !== "https" && protocol !== "http") return null;

  try {
    return new URL(protocol + "://" + host).origin;
  } catch {
    return null;
  }
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

export function loginHandler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }
  const config = getAuthConfig();
  if (!config) return res.status(503).json({ error: "Autenticación no configurada en el servidor." });

  // La transacción PKCE se firma en el host que inicia el login. Canonicalizamos
  // antes de crear la cookie para que el callback reciba esa misma cookie host-only.
  const requestOrigin = getRequestOrigin(req, config.baseUrl);
  if (requestOrigin !== config.baseUrl) {
    return res.redirect(302, config.baseUrl + "/api/auth/login");
  }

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

export async function callbackHandler(req, res) {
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

export function logoutHandler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método no permitido." });
  }
  const config = getAuthConfig();
  if (!config) {
    return res.status(503).json({ error: "Autenticación no configurada en el servidor." });
  }
  const rawOrigin = req.headers?.origin;
  const origin = typeof rawOrigin === "string" ? rawOrigin.trim() : "";
  if (!origin || origin !== config.baseUrl) {
    return res.status(403).json({ error: "Origen no autorizado." });
  }
  const logoutUrl = new URL("/v2/logout", config.issuer);
  logoutUrl.searchParams.set("client_id", config.clientId);
  logoutUrl.searchParams.set("returnTo", config.baseUrl + "/logged-out.html");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", [clearCookie(SESSION_COOKIE), clearCookie(TRANSACTION_COOKIE)]);
  const accept = String(req.headers?.accept || "");
  if (accept.includes("application/json")) {
    return res.status(200).json({ ok: true, logoutUrl: logoutUrl.toString() });
  }
  return res.redirect(302, logoutUrl.toString());
}

export function sessionHandler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ authenticated: false, error: "Método no permitido." });
  }
  if (!getAuthConfig()) {
    return res.status(503).json({ authenticated: false, error: "Autenticación no configurada." });
  }
  const session = getSessionFromRequest(req);
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  return res.status(200).json(session
    ? { authenticated: true, email: session.email, expiresAt: session.expiresAt }
    : { authenticated: false });
}
