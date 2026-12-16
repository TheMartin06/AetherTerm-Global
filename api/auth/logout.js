import {
  getAuthConfig, clearCookie, SESSION_COOKIE, TRANSACTION_COOKIE
} from "../../lib/auth.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }
  const config = getAuthConfig();
  if (!config) {
    res.setHeader("Set-Cookie", [clearCookie(SESSION_COOKIE), clearCookie(TRANSACTION_COOKIE)]);
    return res.status(503).json({ error: "Autenticación no configurada en el servidor." });
  }
  const logoutUrl = new URL("/v2/logout", config.issuer);
  logoutUrl.searchParams.set("client_id", config.clientId);
  logoutUrl.searchParams.set("returnTo", config.baseUrl + "/");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", [clearCookie(SESSION_COOKIE), clearCookie(TRANSACTION_COOKIE)]);
  return res.redirect(302, logoutUrl.toString());
}
