import { requireOwnerSession } from "../lib/auth.js";

const REPORT_RATE_LIMIT_SECONDS = 60;
const MAX_REPORT_BYTES = 25 * 1024 * 1024;
const TRUSTED_REPORT_HOST = "trading212-reports.s3.amazonaws.com";

function buildAuthHeader(apiKey, apiSecret) {
  const key = String(apiKey || "").trim();
  const secret = String(apiSecret || "").trim();
  if (!key) return null;
  if (secret) {
    return "Basic " + Buffer.from(key + ":" + secret).toString("base64");
  }
  return key;
}

function cleanIsoDate(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(text)) return null;
  const time = Date.parse(text);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function validateT212ExportRange(body = {}) {
  const timeFrom = cleanIsoDate(body.timeFrom);
  const timeTo = cleanIsoDate(body.timeTo);
  if (!timeFrom || !timeTo) {
    return { valid: false, error: "El intervalo debe usar fechas ISO 8601 en UTC." };
  }
  const fromMs = Date.parse(timeFrom);
  const toMs = Date.parse(timeTo);
  if (fromMs >= toMs) {
    return { valid: false, error: "La fecha inicial debe ser anterior a la fecha final." };
  }
  if (toMs > Date.now() + 5 * 60 * 1000) {
    return { valid: false, error: "La fecha final no puede estar en el futuro." };
  }
  return { valid: true, timeFrom, timeTo };
}

export function normalizeT212ReportId(value) {
  const numeric = typeof value === "number" ? value : Number(String(value || "").trim());
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null;
}

export function isTrustedT212ReportUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" &&
      url.hostname.toLowerCase() === TRUSTED_REPORT_HOST &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash;
  } catch {
    return false;
  }
}

function statusForUpstream(status) {
  if (status === 401) return 401;
  if (status === 403) return 403;
  if (status === 408) return 504;
  if (status === 429) return 429;
  if (status >= 400 && status < 500) return status;
  return 502;
}

function messageForUpstream(status, action) {
  if (status === 401) return "Trading 212 ha rechazado las credenciales configuradas en el servidor.";
  if (status === 403) return "La clave API no tiene permiso para exportaciones históricas o le falta el alcance necesario. No se ha modificado ningún dato.";
  if (status === 408) return "Trading 212 ha agotado el tiempo de espera al procesar el informe.";
  if (status === 429) return "Trading 212 ha limitado la operación. Respeta el intervalo indicado antes de volver a intentarlo.";
  if (status === 400) return action === "request"
    ? "Trading 212 no ha aceptado el intervalo del informe."
    : "Trading 212 no ha aceptado la consulta del informe.";
  return "No se pudo completar la exportación de Trading 212 (HTTP " + status + ").";
}

async function readJsonResponse(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ connected: false, error: "Método no permitido." });
  }

  if (!requireOwnerSession(req, res)) return;

  if (req.headers["x-t212-key"] || req.headers["x-t212-secret"] || req.headers["x-t212-env"]) {
    return res.status(400).json({
      connected: false,
      error: "No se aceptan credenciales Trading 212 desde el navegador. Configúralas en el servidor."
    });
  }

  const envMode = String(process.env.T212_ENV || "").trim().toLowerCase();
  if (!["live", "demo"].includes(envMode)) {
    return res.status(503).json({ connected: false, error: "T212_ENV debe ser live o demo." });
  }

  const apiKey = String(process.env.T212_API_KEY || "").trim();
  const apiSecret = String(process.env.T212_API_SECRET || "").trim();
  const authHeader = buildAuthHeader(apiKey, apiSecret);
  if (!authHeader) {
    return res.status(503).json({
      connected: false,
      error: "Trading 212 no está configurado en las variables privadas del servidor."
    });
  }

  const host = envMode === "demo" ? "https://demo.trading212.com" : "https://live.trading212.com";
  const baseUrl = host + "/api/v0";
  const headers = { Authorization: authHeader, Accept: "application/json" };
  const action = String(req.body?.action || "").trim().toLowerCase();

  if (action !== "request" && action !== "download") {
    return res.status(400).json({ connected: false, error: "Acción de exportación no válida." });
  }

  try {
    if (action === "request") {
      const range = validateT212ExportRange(req.body);
      if (!range.valid) {
        return res.status(400).json({ connected: false, error: range.error });
      }

      const upstream = await fetch(baseUrl + "/equity/history/exports", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          dataIncluded: {
            includeDividends: true,
            includeInterest: true,
            includeOrders: true,
            includeTransactions: true
          },
          timeFrom: range.timeFrom,
          timeTo: range.timeTo
        }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000)
      });

      if (!upstream.ok) {
        const status = statusForUpstream(upstream.status);
        if (upstream.headers?.get) {
          const retryAfter = upstream.headers.get("retry-after");
          if (retryAfter && /^\d+$/.test(retryAfter)) res.setHeader("Retry-After", retryAfter);
        }
        return res.status(status).json({
          connected: false,
          upstreamStatus: upstream.status,
          error: messageForUpstream(upstream.status, action)
        });
      }

      const payload = await readJsonResponse(upstream);
      const reportId = normalizeT212ReportId(payload?.reportId);
      if (!reportId) {
        return res.status(502).json({
          connected: false,
          error: "Trading 212 respondió sin un identificador de informe válido."
        });
      }

      return res.status(200).json({
        connected: true,
        reportId,
        status: "Queued",
        timeFrom: range.timeFrom,
        timeTo: range.timeTo,
        dataIncluded: {
          includeDividends: true,
          includeInterest: true,
          includeOrders: true,
          includeTransactions: true
        },
        message: "Trading 212 ha recibido la solicitud. La generación es asíncrona."
      });
    }

    const reportId = normalizeT212ReportId(req.body?.reportId);
    if (!reportId) {
      return res.status(400).json({ connected: false, error: "Identificador de informe no válido." });
    }

    const listResponse = await fetch(baseUrl + "/equity/history/exports", {
      method: "GET",
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000)
    });

    if (!listResponse.ok) {
      const status = statusForUpstream(listResponse.status);
      if (listResponse.headers?.get) {
        const retryAfter = listResponse.headers.get("retry-after");
        if (retryAfter && /^\d+$/.test(retryAfter)) res.setHeader("Retry-After", retryAfter);
      }
      return res.status(status).json({
        connected: false,
        upstreamStatus: listResponse.status,
        error: messageForUpstream(listResponse.status, action)
      });
    }

    const reports = await readJsonResponse(listResponse);
    if (!Array.isArray(reports)) {
      return res.status(502).json({ connected: false, error: "Trading 212 devolvió una lista de informes no válida." });
    }

    const report = reports.find((item) => normalizeT212ReportId(item?.reportId) === reportId);
    if (!report) {
      return res.status(404).json({ connected: false, error: "No se encontró el informe solicitado en Trading 212." });
    }

    const status = String(report.status || "").trim();
    if (status !== "Finished") {
      if (status === "Failed" || status === "Canceled") {
        return res.status(409).json({
          connected: false,
          reportId,
          status,
          error: "Trading 212 no pudo completar el informe. No se ha descargado ningún archivo."
        });
      }
      res.setHeader("Retry-After", String(REPORT_RATE_LIMIT_SECONDS));
      return res.status(202).json({
        connected: true,
        reportId,
        status: status || "Processing",
        retryAfterSeconds: REPORT_RATE_LIMIT_SECONDS,
        message: "El informe todavía se está generando. La API de informes solo permite consultar su estado una vez por minuto."
      });
    }

    if (!isTrustedT212ReportUrl(report.downloadLink)) {
      return res.status(502).json({
        connected: false,
        reportId,
        error: "Trading 212 devolvió una dirección de descarga no reconocida. Se ha bloqueado por seguridad."
      });
    }

    const fileResponse = await fetch(report.downloadLink, {
      method: "GET",
      headers: { Accept: "text/csv, application/octet-stream" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20000)
    });

    if (!fileResponse.ok) {
      return res.status(502).json({
        connected: false,
        reportId,
        error: "Trading 212 indicó que el informe estaba listo, pero no se pudo descargar el archivo."
      });
    }

    const declaredLength = Number(fileResponse.headers?.get?.("content-length") || 0);
    if (declaredLength > MAX_REPORT_BYTES) {
      return res.status(413).json({ connected: false, reportId, error: "El informe supera el tamaño máximo admitido." });
    }

    const csvBuffer = Buffer.from(await fileResponse.arrayBuffer());
    if (!csvBuffer.length || csvBuffer.length > MAX_REPORT_BYTES) {
      return res.status(csvBuffer.length > MAX_REPORT_BYTES ? 413 : 502).json({
        connected: false,
        reportId,
        error: csvBuffer.length > MAX_REPORT_BYTES
          ? "El informe supera el tamaño máximo admitido."
          : "Trading 212 devolvió un informe vacío."
      });
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="trading212-history-' + reportId + '.csv"');
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(csvBuffer);
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timedOut ? 504 : 502).json({
      connected: false,
      error: timedOut
        ? "La solicitud de exportación ha agotado el tiempo de espera. Puedes volver a consultar el informe más tarde."
        : "No se pudo conectar con Trading 212 para gestionar el informe."
    });
  }
}
