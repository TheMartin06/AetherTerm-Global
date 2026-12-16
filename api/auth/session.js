import { getAuthConfig, getSessionFromRequest } from "../../lib/auth.js";

export default function handler(req, res) {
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
