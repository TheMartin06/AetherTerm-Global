# AetherTerm GLOBAL — Auditoría Final de Cierre v1.15.1

**Fecha:** 2026-12-31 (08:22 CET / 07:22 UTC)  
**Rama auditada:** `feat/v1-15-1-phase-a`  
**Commit base auditado:** `f0085b59361452ab1aa130d962090c42ecd92a47`  
**Rama `v1.15` (intacta):** `feat/v1-15-phase-a` (`e518f90d35392ef02946a2f578e8cb3b9d766d83`, PR `#7` Draft)  
**Rama `main` / Production (intacta):** `main` (`eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`, `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`)  
**PR `v1.15.1`:** [PR #8 (Draft)](https://github.com/TheMartin06/AetherTerm-Global/pull/8)  
**Deployment Preview canónico:** `dpl_htdhCnbjDy5syiQXRWfu9CvxLWjq` (`READY`, `aetherterm-global-preview.vercel.app`)

---

## 1. Estado real verificado (Git, CI, Build y Preview)

- **Git:** `HEAD` local y `origin/feat/v1-15-1-phase-a` coinciden en `f0085b59361452ab1aa130d962090c42ecd92a47`; `feat/v1-15-phase-a` permanece en `e518f90d35392ef02946a2f578e8cb3b9d766d83`; `main` y `origin/main` permanecen en `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`.
- **Sintaxis JS:** `node --check` ejecutado sobre **91/91** archivos `.js` del proyecto: **PASS (`0` errores)**.
- **Suite de pruebas (copia aislada LF + `node_modules`):** **`681 / 681` PASS**, `77` suites, `0` fallos, `0` omitidas (`1,63 s`).
- **GitHub Actions CI (`Tests / node-tests` #2238 @ `f0085b5`):** **PASS** (`681 / 681`, `77` suites).
- **Build CSS:** `npm run build:css` **PASS** (`818 ms`); `tailwind.css` reproducible byte a byte (`SHA-256: 9352AD37477AFA0C4E56FCD51B921B022D2CDF1F1D9CCA619D8D2AA69AAB7F49`).
- **Dependencias:** `npm audit --audit-level=high` → **`0 vulnerabilities`**.
- **Deployment Preview `dpl_htdhCnbjDy5syiQXRWfu9CvxLWjq`:** `READY`, `target: null`, región `fra1`, `aliasError: null`, sirviendo `aetherterm-global-preview.vercel.app` y `aetherterm-global-git-feat-v1-15-1-phase-a-aether-term-global.vercel.app`. `get_runtime_errors(since: "24h")`: **`0` errores**.
- **Cabeceras Preview verificadas (sin sesión):** `/`, `/api/auth/session`, `/api/t212`, `/api/snapshots` y `/api/cron-snapshots` devuelven `302 → https://vercel.com/sso-api` con `Cache-Control: no-store, max-age=0`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` y `X-Frame-Options: DENY`.
- **Production verificada:** `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi` conserva intactos sus 3 aliases (`aetherterm-global.vercel.app`, `aetherterm-global-aether-term-global.vercel.app`, `aetherterm-global-git-main-aether-term-global.vercel.app`).

---

## 2. Auditoría exhaustiva de los tres últimos commits

### 2.1 `98e1609` — `api/t212.js`, `api/snapshots.js`, `api/cron-snapshots.js`
- **Timeouts (`AbortSignal.timeout(10000)`):** aplicados individualmente a cada petición HTTP (no al bucle de paginación completo), evitando falsos timeouts en lotes multi-página de 6 páginas y previniendo funciones colgadas si Trading 212 o Neon no responden. En `fetchEcbProviderRates` y descargas de exportación se conservan sus timeouts más amplios (`20000` / `15000` ms).
- **Saneamiento de errores:** eliminadas las 5 fugas de `e?.message` / `histErr?.message` en `api/t212.js` y `error?.message` en `api/cron-snapshots.js:captureDailyPositionSnapshot`. En `handleHistoricalFxRequest`, solo se permite pasar el detalle controlado de errores `Proveedor ECB...` / `El proveedor ECB...` exigidos por `t212-exports.test.js`, sustituyendo excepciones de red inesperadas por `"Error de red consultando el proveedor BCE."`.
- **Poda de cachés:** `sectionCache` (máx. 30 + expiración `HISTORY_TTL_MS`), `historyLastRequestAt` (máx. 40) y `ecbProviderRatesCache` (máx. 30 + expiración `ECB_FX_CACHE_TTL_MS`) están acotadas y no interfieren con la deduplicación ni con el cooldown de 5 s / backoff `429`.
  - *Nota técnica menor (BAJO, sin impacto práctico):* `Map` en JavaScript desaloja por orden de inserción (FIFO) y no reordena claves actualizadas (LRU). Para una app de propietario único (cardinalidad típica < 10 claves por mapa) nunca alcanza los techos de 30–40 entradas; se documenta como mejora opcional menor para `v1.15.2+`.
- **Comportamiento financiero e idempotencia:** sin alteraciones en fórmulas, mappers, `ON CONFLICT` ni reglas `complete > partial > error`.

### 2.2 `d37c2f1` — `tests/t05-residual-diagnostics.test.js`
- Revisadas las **7 pruebas** completas:
  1. Caso 1: separación entre `executionTaxAccountAmount` y `fxFeeAccountAmount` en conversión de cartera (`buildPerformanceLedger`).
  2. Caso 2: impuestos extranjeros (`SEC_FEE` en USD) + `FEE` sin emparejar fuerzan `executionCosts.status = "partial"` y `componentAttributionStatus = "partial"`.
  3. Caso 3: `TAX_EVENT_1446F` / distribuciones no-ingreso mantienen `componentAttributionStatus = "partial"`.
  4. Caso 4: dirección exacta de conversión FX (`-0.85 GBP * (100/85 EUR/GBP) = -1.00 EUR`, demostrando que `fxRate` no está invertido).
  5. Caso 5: dividendo USD sin FX verificado ignora `amountInEuro: 999.99`, conserva `rawAmountInEuro` y mantiene `partial`.
  6. Caso 6: residual compuesto sintético multi-factor manteniendo `componentAttributionStatus = "partial"` sin forzar cero.
  7. Caso 7: test real sobre `fetchPaginatedBatch` con excepción de red simulada confirmando saneamiento del mensaje.
- **Veredicto:** Cada prueba ejecuta el código real de producción (`buildPerformanceLedger`, `buildPortfolioPerformanceAttribution`, `fetchPaginatedBatch`), etiqueta explícitamente que los fixtures son **sintéticos** (no evidencia real del broker) y no contiene aserciones tautológicas ni debilita el estado `Parcial`.

### 2.3 `f0085b5` — `V1_15_2_TECHNICAL_ROADMAP.md`, `V1_15_1_NEXT_PHASE_REPORT.md`, `README.md`
- Documentación coherente con el código real y los tests (`v1.15.0-rc1` preservado en `README.md`).

---

## 3. Investigación del incidente `Exited with code 2`

- **Evidencia literal en registro de sesión (`step_index: 927`, `2026-12-30T22:33:03Z`):**
  - Código de salida: `2`.
  - Salida exacta: `tests/t05-residual-diagnostics.test.js:257: new blank line at EOF.`
- **Qué falló exactamente:** **NO falló ningún test.** El comando falló en **`git diff --check`** (que se ejecuta *antes* de invocar `node --test` en el script de verificación) al detectar una línea en blanco extra al final de `tests/t05-residual-diagnostics.test.js`.
- **Cambio que lo corrigió:** eliminación de esa única línea en blanco final (`+0/-1` líneas).
- **Evaluación de riesgo:** cero código de prueba modificado y cero aserciones debilitadas; la posterior ejecución completa de `node --test` pasó **`681 / 681`** al primer intento.

---

## 4. Auditoría de Neon y Production (`run_sql`)

- **Verificación de consultas ejecutadas en la sesión anterior (`step_index: 953`, `2026-12-30T22:37:29Z`):**
  - Las dos llamadas a `run_sql` en `mcp-server-neon` ejecutaron **exclusivamente** la consulta agregada de solo lectura:
    - Rama Preview (`br-steep-unit-bgmw9ht6`): `SELECT COUNT(*)::int AS total_rows, MAX(captured_at) AS max_captured_at FROM public.portfolio_snapshots;`
    - Rama Production (`br-wandering-cell-bgdkcyyw`): `SELECT COUNT(*)::int AS total_rows, MAX(captured_at) AS max_captured_at FROM public.portfolio_snapshots;`
  - Además, el endpoint MCP de Neon impone `readonly=true&secrets=none&projectId=young-cell-15603200` en servidor.
- **Estado comprobado el `2026-12-31 08:21 CET` (solo lectura):**
  - **Neon Preview (`br-steep-unit-bgmw9ht6`):** **`124` filas**, `MAX(captured_at): 2026-12-30T12:44:12.776Z` (**> 18 h 35 min congelada**, `0` escrituras).
  - **Neon Production (`br-wandering-cell-bgdkcyyw`):**
    - `portfolio_snapshots`: **`644` filas**, `MAX(captured_at): 2026-12-31T07:19:59.055Z` (`08:19:59 CET`, `+4 m 59 s` de jitter), **`non_schedule_rows = 0`** (el 100% de las filas proceden del cron programado; el paso de `641` → `644` corresponde a los 3 disparos normales de `23:45` del 30/12 y `08:00`/`08:15` del 31/12).
    - `portfolio_position_snapshots`: sigue en **`2` filas** (`max_date: 2026-12-27`), confirmando empíricamente que `v1.14` en Production también omitió la captura diaria de posiciones del `2026-12-30` por jitter (`+4 m 59 s`) y reforzando la necesidad de la corrección de `v1.15.1` (`12fb806`).

---

## 5. Revisión final de seguridad e integridad financiera

- **Seguridad:** Todas las protecciones previas siguen intactas y reforzadas (Auth0 PKCE `S256`, cookies `__Host-`, CSRF `POST` con `Origin === config.baseUrl`, `Cache-Control: private, no-store, max-age=0` uniforme, Vercel SSO en Preview, `GET /api/snapshots` solo lectura, guarda `VERCEL_ENV === "preview"` en cron, bloqueo `403` de exportaciones CSV en Preview, backoff `429` + `inFlight` dedup en `api/t212.js` y `api/portfolio-intelligence.js`, saneamiento de errores `500`/red y timeouts en el 100% de los handlers).
- **Integridad financiera:** Sin regresiones (`681/681` PASS). `fxFeeAccountAmount` sigue **excluido** de `computeKnownPerformanceTotal`, `xirr.js` permanece sin cambios, el residual histórico de **`−4,48 EUR`** sigue abierto y etiquetado como `Parcial` hasta recibir `v1_15_t05_anonymized_payload.json`.
- **Elementos abiertos por diseño fuera de cambios externos:** separación de aplicaciones Auth0, API Key T212 read-only exclusiva para Preview, verificación manual de *Orders* en Trading 212 y limpieza de configuración heredada en Vercel (`gitBranch`, *Preview Branch Tracking*, alias demo).

---

## 6. Matriz de cierre técnico de v1.15.1 (Sección 9)

| Dimensión | Clasificación oficial | Evidencia / Condición |
|---|---|---|
| **A. Código y arquitectura** | **CERRADO Y DEMOSTRADO** | 12 commits en `feat/v1-15-1-phase-a` sobre `e518f90`, `91/91` `node --check`, diffs revisados sin regresiones, deuda mayor separada a `v1.15.2`. |
| **B. Seguridad** | **CERRADO CON VALIDACIÓN PENDIENTE** | Controles de código/API/SSO/Neon demostrados al 100%; verificación manual de scopes T212 (*Orders*) pendiente del propietario y separación Auth0/T212/Vercel asignada a `v1.15.2`. |
| **C. Integridad financiera** | **PENDIENTE DE DATOS** | Motor financiero (`GBp/GBX`, dividendos, `fill.taxes[]`, `xirr.js` `C1–C5`, ventanas de snapshots) verificado sin regresiones, pero el residual real `−4,48 EUR` y el papel de `fxFeeAccountAmount` requieren `v1_15_t05_anonymized_payload.json` (T-05 `v3.2.1`). |
| **D. Tests y CI** | **CERRADO Y DEMOSTRADO** | `681 / 681` PASS en local LF y en GitHub Actions CI (`#2238`), `77` suites, `tailwind.css` reproducible, `0` vulnerabilidades high/critical. |
| **E. Preview** | **CERRADO Y DEMOSTRADO** | `dpl_htdhCnbjDy5syiQXRWfu9CvxLWjq` `READY`, `aetherterm-global-preview.vercel.app` reasignado, `0` errores runtime, SSO activo, cron Preview desactivado y Neon Preview congelada en `124` filas. |
| **F. Validación manual del propietario** | **PENDIENTE DEL PROPIETARIO** | Login Auth0, comprobación visual de cartera/XIRR/banner/refresco manual/logout y verificación de *Orders* en Trading 212 (guía en `V1_15_1_OWNER_FINAL_VALIDATION.md`). |
| **G. Datos pendientes e infraestructura futura** | **PENDIENTE DE DATOS** / **FUERA DEL ALCANCE DE v1.15.1** | T-05 (`v3.2.1`) y `−4,48 EUR` (**PENDIENTE DE DATOS**); migración `schedule/v1beta`, separación Auth0/T212, limpieza Vercel y modularización de `app.js` (**FUERA DEL ALCANCE DE v1.15.1**, planificados en `V1_15_2_TECHNICAL_ROADMAP.md`). |

---

## 7. Recomendación final y riesgos residuales

- **Recomendación:** Considerar **`v1.15.1` técnicamente lista para pasar a la fase de validación manual del propietario** en Preview (`https://aetherterm-global-preview.vercel.app/`), manteniendo PR `#7` y PR `#8` en **Draft** y Production intacta en `v1.14` (`eeca991`) hasta que el propietario complete [V1_15_1_OWNER_FINAL_VALIDATION.md](./V1_15_1_OWNER_FINAL_VALIDATION.md) y decida sobre la promoción y el arranque de `v1.15.2`.
- **Riesgos residuales conocidos:**
  1. **ALTO (externo):** `AUTH0_DOMAIN`/`AUTH0_CLIENT_ID` compartidos y scopes *Orders* de Trading 212 Live pendientes de confirmación manual.
  2. **MEDIO (Production en `v1.14`):** Production seguirá perdiendo capturas diarias de posiciones entre semana (`2026-12-28`, `29` y `30` ya omitidas) hasta que el propietario decida promover `v1.15.1`.
  3. **MEDIO (financiero):** Residual `−4,48 EUR` sin atribución definitiva y `reconciliation_status = 'difference'` en las 2 filas diarias de posiciones de `2026-12-26`/`27`.
  4. **MEDIO (higiene Vercel):** `gitBranch` heredado en dominio Preview, *Preview Branch Tracking* desactivado y alias demo heredado.
