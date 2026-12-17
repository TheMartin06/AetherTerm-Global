import {
  loginHandler,
  callbackHandler,
  logoutHandler,
  sessionHandler
} from "../../lib/auth-routes.js";

const AUTH_HANDLERS = Object.freeze({
  login: loginHandler,
  callback: callbackHandler,
  logout: logoutHandler,
  session: sessionHandler
});

export default function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  const action = String(req.query?.action || "").toLowerCase();
  const selectedHandler = AUTH_HANDLERS[action];

  if (!selectedHandler) {
    res.setHeader("Allow", "GET");
    return res.status(404).json({ error: "Ruta de autenticación no encontrada." });
  }

  return selectedHandler(req, res);
}
