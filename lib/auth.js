import {
  createHash,
  createHmac,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify as verifySignature
} from "node:crypto";

export const SESSION_COOKIE = "__Host-aetherterm_session";
export const TRANSACTION_COOKIE = "__Host-aetherterm_auth_txn";
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const TRANSACTION_TTL_SECONDS = 10 * 60;
const MAX_CLOCK_SKEW_SECONDS = 60;
let jwksCache = { domain: "", expiresAt: 0, keys: [] };

function cleanString(value) {
  return String(value || "").trim();
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

export function getAuthConfig(env = process.env) {
  const rawDomain = cleanString(env.AUTH0_DOMAIN);
  const clientId = cleanString(env.AUTH0_CLIENT_ID);
  const clientSecret = cleanString(env.AUTH0_CLIENT_SECRET);
  const sessionSecret = cleanString(env.AUTH_SESSION_SECRET);
  const allowedEmail = cleanString(env.AUTH0_ALLOWED_EMAIL).toLowerCase();
  const rawBaseUrl = cleanString(env.AUTH0_BASE_URL);

  let domain;
  try {
    const parsedDomain = new URL(rawDomain.includes("://") ? rawDomain : "https://" + rawDomain);
    if (parsedDomain.protocol !== "https:" || parsedDomain.username || parsedDomain.password ||
        parsedDomain.pathname !== "/" || parsedDomain.search || parsedDomain.hash) return null;
    domain = parsedDomain.hostname.toLowerCase();
  } catch {
    return null;
  }

  let baseUrl;
  try {
    const parsedBase = new URL(rawBaseUrl);
    if (parsedBase.protocol !== "https:" || parsedBase.username || parsedBase.password ||
        parsedBase.pathname !== "/" || parsedBase.search || parsedBase.hash) return null;
    baseUrl = parsedBase.origin;
  } catch {
    return null;
  }

  if (!domain || !clientId || !clientSecret || sessionSecret.length < 32 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(allowedEmail)) return null;

  return {
    domain,
    issuer: "https://" + domain + "/",
    clientId,
    clientSecret,
    sessionSecret,
    allowedEmail,
    baseUrl,
    callbackUrl: baseUrl + "/api/auth/callback"
  };
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodeJson(value) {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
}

export function signPayload(payload, secret) {
  if (!secret || String(secret).length < 32) throw new Error("AUTH_SESSION_SECRET no está configurado correctamente.");
  const encoded = encodeJson(payload);
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url");
  return encoded + "." + signature;
}

export function verifySignedPayload(token, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!token || !secret || String(token).length > 4096) return null;
  const parts = String(token).split(".");
  if (parts.length !== 2) return null;
  const expected = createHmac("sha256", secret).update(parts[0]).digest();
  let actual;
  try {
    actual = Buffer.from(parts[1], "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    const payload = decodeJson(parts[0]);
    if (!payload || typeof payload !== "object" || !Number.isInteger(payload.exp) ||
        !Number.isInteger(payload.iat) || payload.exp <= nowSeconds ||
        payload.iat > nowSeconds + MAX_CLOCK_SKEW_SECONDS) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(headerValue = "") {
  const cookies = {};
  for (const part of String(headerValue || "").split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name && !Object.prototype.hasOwnProperty.call(cookies, name)) cookies[name] = value;
  }
  return cookies;
}

export function getSessionFromCookie(cookieHeader, env = process.env) {
  const config = getAuthConfig(env);
  if (!config) return null;
  const token = parseCookies(cookieHeader)[SESSION_COOKIE];
  const session = verifySignedPayload(token, config.sessionSecret);
  if (!session || typeof session.sub !== "string" || !session.sub ||
      typeof session.email !== "string" ||
      session.email.toLowerCase() !== config.allowedEmail ||
      session.emailVerified !== true) return null;
  return { sub: session.sub, email: session.email.toLowerCase(), expiresAt: session.exp };
}

export function getSessionFromRequest(req, env = process.env) {
  return getSessionFromCookie(req?.headers?.cookie || "", env);
}

export function requireOwnerSession(req, res, env = process.env) {
  const config = getAuthConfig(env);
  if (!config) {
    res.status(503).json({ error: "Autenticación no configurada en el servidor." });
    return null;
  }

  const session = getSessionFromRequest(req, env);
  if (!session) {
    res.status(401).json({ error: "Sesión no válida o caducada. Inicia sesión de nuevo." });
    return null;
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(String(req.method || "GET").toUpperCase())) {
    const origin = cleanString(req.headers?.origin);
    if (!origin || origin !== config.baseUrl) {
      res.status(403).json({ error: "Origen no autorizado." });
      return null;
    }
  }

  req.authUser = { sub: session.sub, email: session.email };
  return session;
}

export function makeCookie(name, value, maxAgeSeconds) {
  return name + "=" + value +
    "; Path=/; Max-Age=" + Math.max(0, Math.floor(maxAgeSeconds)) +
    "; HttpOnly; Secure; SameSite=Lax";
}

export function clearCookie(name) {
  return makeCookie(name, "", 0);
}

export function createTransaction(state, nonce, verifier, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  return signPayload({
    state,
    nonce,
    verifier,
    iat: nowSeconds,
    exp: nowSeconds + TRANSACTION_TTL_SECONDS
  }, secret);
}

export function createSessionToken(identity, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  return signPayload({
    sub: identity.sub,
    email: identity.email.toLowerCase(),
    emailVerified: true,
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS
  }, secret);
}

async function getJwks(domain, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && jwksCache.domain === domain && jwksCache.expiresAt > now && jwksCache.keys.length) {
    return jwksCache.keys;
  }
  const response = await fetch("https://" + domain + "/.well-known/jwks.json", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error("No se pudo validar la identidad con Auth0.");
  const body = await response.json();
  if (!Array.isArray(body.keys) || body.keys.length === 0) throw new Error("No se pudo validar la identidad con Auth0.");
  jwksCache = { domain, expiresAt: now + 10 * 60 * 1000, keys: body.keys };
  return jwksCache.keys;
}

export async function verifyAuth0IdToken(idToken, config, expectedNonce, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof idToken !== "string" || idToken.length > 16000) throw new Error("Respuesta de autenticación no válida.");
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Respuesta de autenticación no válida.");

  let header;
  let claims;
  let signature;
  try {
    header = decodeJson(parts[0]);
    claims = decodeJson(parts[1]);
    signature = Buffer.from(parts[2], "base64url");
  } catch {
    throw new Error("Respuesta de autenticación no válida.");
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string" ||
      claims.iss !== config.issuer || claims.aud !== config.clientId &&
      !(Array.isArray(claims.aud) && claims.aud.includes(config.clientId))) {
    throw new Error("La identidad recibida no es válida.");
  }
  if ((claims.azp !== undefined && claims.azp !== config.clientId) ||
      (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== config.clientId)) {
    throw new Error("La identidad recibida no es válida.");
  }
  if (!Number.isFinite(claims.exp) || claims.exp <= nowSeconds ||
      !Number.isFinite(claims.iat) || claims.iat > nowSeconds + MAX_CLOCK_SKEW_SECONDS ||
      (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > nowSeconds + MAX_CLOCK_SKEW_SECONDS)) ||
      typeof claims.sub !== "string" || !claims.sub ||
      typeof claims.email !== "string" || claims.email.toLowerCase() !== config.allowedEmail ||
      claims.email_verified !== true || !safeEqual(claims.nonce, expectedNonce)) {
    throw new Error("La identidad no corresponde al propietario autorizado.");
  }

  let keys = await getJwks(config.domain);
  let jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && key.use === "sig");
  if (!jwk) {
    keys = await getJwks(config.domain, true);
    jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && key.use === "sig");
  }
  if (!jwk) throw new Error("No se encontró la clave de firma de Auth0.");

  const publicKey = createPublicKey({ key: jwk, format: "jwk" });
  const signedContent = Buffer.from(parts[0] + "." + parts[1], "utf8");
  if (!verifySignature("RSA-SHA256", signedContent, publicKey, signature)) {
    throw new Error("La firma de identidad no es válida.");
  }

  return { sub: claims.sub, email: claims.email.toLowerCase() };
}

export function createPkcePair() {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function randomOpaqueValue() {
  return randomBytes(32).toString("base64url");
}

export const AUTH_TTLS = {
  sessionSeconds: SESSION_TTL_SECONDS,
  transactionSeconds: TRANSACTION_TTL_SECONDS
};
