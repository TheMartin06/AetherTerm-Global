# Changelog

Registro resumido de cambios verificados de **AetherTerm GLOBAL**.

## v1.15.1 — 2026-12-31 (Preparada en PR #8, pendiente de merge a `main`)

Estabilización técnica, seguridad y endurecimiento de snapshots sobre `v1.15.0-rc1`.

### Correcciones y mejoras de v1.15.1
- **Snapshots diarios de posiciones (`lib/position-snapshots.js`):** ventana tolerante al jitter de 15 min de Vercel Schedules dentro del mismo día `Europe/Madrid` (manteniendo idempotencia `UNIQUE (account_id, snapshot_date)` y prioridad `complete > partial > error`).
- **Seguridad en autenticación y APIs:**
  - Unificación de `Cache-Control: private, no-store, max-age=0` en `lib/auth-routes.js`.
  - Saneamiento de errores `500` y timeouts upstream en `api/position-snapshots.js`, `api/snapshots.js`, `api/t212.js`, `api/quote.js`, `api/resolve.js` y `api/news.js`.
  - Endurecimiento de `api/portfolio-intelligence.js` con backoff monotónico HTTP `429` + `Retry-After`, deduplicación `inFlight`, errores de red saneados y cachés acotadas.
- **Noticias (`api/news.js`):** reparación de filtros con mojibake, sanitización de enlaces externos y timeouts upstream.
- **Ledger financiero (`lib/performance-ledger.js`):** deduplicación de impuestos de ejecución sin nombre (`UNSPECIFIED`) frente a filas `FEE` coincidentes.
- **Pruebas e higiene de repositorio:** suite sintética de diagnóstico T-05 (`tests/t05-residual-diagnostics.test.js`), `.gitattributes` (`eol=lf`) y normalización CRLF en tests.
- **Corte de versión:** actualización de `index.html`, `sw.js` (`CACHE_NAME = "aetherterm-v1.15.1"`) y pruebas de identidad de versión. Sin cambios en `package.json` (no existe dependencia técnica de un campo `version`).

### Base incluida de v1.15.0-rc1 (PR #7)
- **Integridad financiera:** normalización estricta `GBp`/`GBX` frente a `GBP`, eliminación del fallback `amountInEuro` en dividendos e incorporación de `fill.walletImpact.taxes[]` en `computeKnownPerformanceTotal`.
- **XIRR:** certificados `C1–C4`, `C5` conservador IEEE-754 (rango `−99%` a `+1.000%`) y correcciones `D-01..D-04`.
- **Seguridad:** protección CSRF `POST` en logout con validación de `Origin`, `no-store` en redirect de login, fallback Gemini en HTTP `404`, guarda `tpPrice <= 0` en cortos y saneamiento de errores `500`.
- **Snapshots y cron:** `GET /api/snapshots` estrictamente solo lectura, restricción de `source` (`manual`/`sync`) en `POST /api/snapshots` y bloqueo automático del cron cuando `VERCEL_ENV === "preview"` salvo `ALLOW_PREVIEW_CRON=true`.
- **Integración Trading 212 Live en Preview:** caché de servidor para summary/portfolio, enfriamiento mínimo de 5 s, deduplicación `inFlight`, bloqueo temporal en HTTP `429` con `Retry-After` / `x-ratelimit-reset`, banner `PREVIEW · T212 LIVE (SOLO LECTURA)`, polling automático desactivado en Preview, bloqueo opt-in de exportaciones CSV (`ALLOW_PREVIEW_T212_EXPORTS=true`) y limpieza de claves financieras en `localStorage` al cerrar sesión.
- **PWA e interfaz:** iconos PWA, `.gitignore` y ajustes responsive móvil.

### Limitaciones conocidas y riesgos residuales
- **T-05 (`PARCIAL`, residual `−0,27 EUR`):** la incorporación de `executionTaxAccountAmount` (`−4,22 EUR`) redujo el residual histórico de `−4,48 EUR` (`dev37`) a `−0,27 EUR`. Efectivo `EUR` corroborado (`1,47 EUR`), coste base abierto (`1.611,80 EUR`) y diferencia de definición en depósitos netos web/API (`1,77 EUR`). La fórmula `computeKnownPerformanceTotal` permanece intacta y `fxConversionFeeAccountAmount` (`−0,9129 EUR`) no se suma de forma aislada.
- **Aviso textual menor (`app.js:3275`):** `#perf-known-total-detail` muestra el contador de `84` comisiones BCE estimadas aunque `fxFeeAccountAmount` no entra en el subtotal numérico.
- **Aislamiento multi-entorno futuro (`v1.15.2`):** separación de aplicación Auth0 para Preview, API Key T212 dedicada de solo lectura para Preview, limpieza de `gitBranch`/alias demo en Vercel y migración de `crons` a `schedule/v1beta`.

## v1.14.0 — 2026-12-28 (En `main` / Production, `eeca991`)
- Observabilidad y cobertura de datos por panel, auditoría de transacciones, integración FX histórica BCE (etiquetada como `Estimado`) y retorno Modified Dietz sobre el segmento continuo válido.
