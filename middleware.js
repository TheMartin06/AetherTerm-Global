import { next } from "@vercel/functions";
import { getAuthConfig, getSessionFromCookie } from "./lib/auth.js";
import { demoApiResponse } from "./lib/demo-fixtures.js";

const PUBLIC_AUTH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/callback",
  "/api/auth/logout",
  "/api/auth/session",
  "/api/cron-snapshots",
  "/logged-out.html",
  "/logged-out.css"
]);

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!favicon.ico).*)"]
};

export default function middleware(request) {
  const url = new URL(request.url);

  // Demo pública aislada: solo en Preview y en la rama dedicada.
  // Nunca se activa en Production ni en el despliegue privado.
  const isPublicDemo = process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === "demo/full-app-public" &&
    url.hostname.endsWith(".vercel.app") &&
    url.hostname.startsWith("aetherterm-global-git-demo-full-app-public-");

  if (isPublicDemo) {
    if (url.pathname.startsWith("/api/")) return demoApiResponse(request);
    const response = next();
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-AetherTerm-Demo", "synthetic-data-only");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }
  if (PUBLIC_AUTH_PATHS.has(url.pathname)) return next();

  const authConfig = getAuthConfig();
  if (!authConfig) {
    return new Response("Autenticación no configurada. El acceso permanece bloqueado por seguridad.", {
      status: 503,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" }
    });
  }

  const session = getSessionFromCookie(request.headers.get("cookie") || "");
  if (!session) {
    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "No autorizado. Inicia sesión." }, {
        status: 401,
        headers: { "Cache-Control": "no-store" }
      });
    }
    return Response.redirect(new URL("/api/auth/login", url.origin), 302);
  }

  const response = next();
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Vary", "Cookie");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}
