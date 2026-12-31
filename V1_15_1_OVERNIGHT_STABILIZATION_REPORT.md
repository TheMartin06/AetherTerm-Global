# AetherTerm GLOBAL — Informe de Estabilización Autónoma v1.15.1

**Fecha:** 2026-12-30  
**Rama de desarrollo:** `feat/v1-15-1-phase-a`  
**Rama base `v1.15` (intacta):** `feat/v1-15-phase-a` (`e518f90d35392ef02946a2f578e8cb3b9d766d83`, PR Draft `#7`)  
**Rama `main` / Producción (intacta):** `main` (`eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`, `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`)  
**PR de desarrollo:** [PR #8 (Draft)](https://github.com/TheMartin06/AetherTerm-Global/pull/8)

---

## 1. Líneas de trabajo ejecutadas

| Línea | Alcance auditado | Resultado |
|---|---|---|
| **1. Integridad financiera** | `lib/performance-ledger.js`, `lib/performance-attribution.js`, `api/t212.js`, `app.js`, `xirr.js`, `lib/modified-dietz.js`, `lib/ecb-fx.js`, `lib/t212-positions.js` | Corregida deduplicación de `FEE` frente a impuestos de fill sin `name` (`UNSPECIFIED`); verificada dirección exacta de `fxRate` en comisiones FX; creada suite sintética `tests/t05-residual-diagnostics.test.js`; `xirr.js` verificado sin defectos |
| **2. Snapshots y scheduling** | `lib/position-snapshots.js`, `api/cron-snapshots.js`, `api/position-snapshots.js`, `lib/snapshot-time.js`, `lib/snapshot-identity.js`, `vercel.json`, Neon schema | Ventanas tolerantes a jitter de 15 min ya integradas y verificadas (`12fb806`); `api/position-snapshots.js` saneado en `500` y protegido con `AbortSignal.timeout(10000)` |
| **3. Seguridad (API, Auth0, T212, Vercel, Neon)** | Todos los handlers en `api/`, `lib/auth*.js`, `middleware.js`, esquemas Neon (solo lectura), aliases/dominios/schedules Vercel | Corregidas fugas de `error.message` en `api/position-snapshots.js` y `api/portfolio-intelligence.js`; añadido backoff monotónico HTTP `429` + `Retry-After` + deduplicación `inFlight` + límites de caché en `api/portfolio-intelligence.js`; sanitización server-side de URLs en `api/news.js`; timeouts en `quote`/`resolve`/`news` |
| **4. Calidad y arquitectura** | Revisión transversal de cachés en memoria, timeouts, codificación UTF-8, contratos y deuda técnica | Corregidos 2 defectos de mojibake en `api/news.js` (`fútbol americano`, `cotización`); acotadas cachés `fxCache` y metadatos de instrumentos |
| **5. UX y PWA** | `index.html`, `styles.css`, `sw.js`, `manifest.json`, `logged-out.html`, `index-events.js`, `news.js` | Verificados `manifest.json`, iconos (`192`/`512`/`maskable-512`), `sw.js` (sin cachear HTML ni `/api/`), banner Preview y limpieza de `localStorage` en logout |
| **6. Documentación y operaciones** | `README.md`, `V1_15_1_AUDIT_AND_ISOLATION.md`, este informe | Sincronizados con el código real, con separación estricta entre hechos, inferencias, hipótesis y bloqueos |

---

## 2. Hallazgos demostrados y correcciones aplicadas

### 2.1 Seguridad y resiliencia de APIs

1. **Fuga de errores internos `500` en `api/position-snapshots.js` (ALTO):**
   - **Problema:** el bloque `catch (error)` devolvía `error?.message` al cliente (omitido en el saneamiento previo `a899ac8`) y `queryNeonHttp` no tenía timeout.
   - **Corrección:** mensaje `500` fijo `"Error leyendo el historial diario de posiciones."` y `signal: AbortSignal.timeout(10000)`.
   - **Test:** `position-snapshot-api.test.js` verifica que una excepción con cadena de conexión/credenciales nunca se expone en el cuerpo HTTP `500`.

2. **Fuga de errores de red, ausencia de backoff HTTP `429`, ausencia de deduplicación `inFlight` y mapas sin poda en `api/portfolio-intelligence.js` (ALTO):**
   - **Problema:** `fetchJson` propagaba `error?.message` a respuestas `502` y `missingFields`; no registraba bloqueo monotónico ante `429` (`Retry-After` / `x-ratelimit-reset`) ni devolvía cabecera `Retry-After`; peticiones concurrentes en caché fría chocaban contra el cooldown de 5 s devolviendo `429` en lugar de coalescer; `instrumentMetadataCache` y `lastInstrumentMetadataRequestAt` carecían de límite máximo.
   - **Corrección:** mensaje de red saneado, `AbortSignal.timeout(10000)`, bloqueo monotónico `rateLimitUntil` + propagación `Retry-After` + fallback a caché fresca durante `429`, coalescencia `portfolioIntelligenceInFlight`, poda acotada (máx. 10 entradas) y `resetPortfolioIntelligenceCacheForTests()`.
   - **Tests:** 3 pruebas nuevas en `portfolio-intelligence-api.test.js` (errores de red saneados, bloqueo `429` con `Retry-After` sin nuevas llamadas upstream, y deduplicación concurrente en frío).

3. **Mojibake en filtros y enlaces externos sin validar en `api/news.js` (MEDIO):**
   - **Problema:** `"f煤tbol americano"` impedía filtrar ruido en español y `cotizaci贸n` rompía la limpieza de consultas; `link` procedente de RSS/Yahoo no se validaba en servidor.
   - **Corrección:** restaurados `"fútbol americano"` y `"cotización"`, añadida `sanitizeNewsUrl()` (solo `http:`/`https:` sin credenciales embebidas, si no `"#"`) y `AbortSignal.timeout(8000)`.
   - **Test:** `news-coverage.test.js` verifica el filtrado de `"fútbol americano"` y la neutralización de `javascript:alert(1)` y URLs con `user:pass@`.

4. **Timeouts y caché acotada en `api/quote.js` y `api/resolve.js` (BAJO/MEDIO):**
   - Añadido `AbortSignal.timeout(8000)` en llamadas a Yahoo Finance y poda acotada (`FX_CACHE_MAX_ENTRIES = 32`) en `fxCache`.

### 2.2 Integridad financiera

1. **Deduplicación de impuestos de ejecución sin nombre (`lib/performance-ledger.js`):**
   - **Problema:** `summarizeExecutionTaxes()` agregaba impuestos de `fill.taxes[]` aunque `tax.name` fuera `null` (bajo `"UNSPECIFIED"`), pero `reconcileFeesWithFillTaxes()` exigía `tax.name` para deduplicar la fila `FEE` equivalente, pudiendo dejar la fila `FEE` marcada como `unmatched`.
   - **Corrección:** `reconcileFeesWithFillTaxes()` empareja por `(chargedAt, currency, amount)` único incluso si `tax.name` falta, asignando `taxName: tax.name || "UNSPECIFIED"`.
   - **Tests:** `performance-ledger.test.js` (impuesto sin nombre deduplicado + comisiones FX ambiguas).

2. **Auditoría de FX fees (`fxFeeAccountAmount`):**
   - **Hecho demostrado:** `findInternalCurrencyConversionPairs()` calcula `fxRate = baseAmount / foreignAmount` (unidades de cuenta por 1 unidad extranjera); `reconcileFeesWithFillTaxes()` multiplica `fee.originalAmount * fxRate`, dirección matemática verificada (probada en `tests/t05-residual-diagnostics.test.js` con EUR/GBP).
   - **Hecho demostrado:** existen dos rutas distintas de comisión FX en Trading 212: (a) `CURRENCY_CONVERSION_FEE` dentro de `fill.walletImpact.taxes[]` (ya sumada en `executionTaxAccountAmount`) y (b) fila `FEE` asociada a conversión de efectivo `DEPOSIT`/`WITHDRAW` sin fill (`fxFeeAccountAmount`, no sumada hoy en `computeKnownPerformanceTotal`).
   - **Decisión rigurosa:** **no** se añade `fxFeeAccountAmount` a `computeKnownPerformanceTotal` sin evidencia T-05 que descarte doble conteo frente a `netValue`/`realizedProfitLoss`.

3. **T-05 (`v3.2.1`) y residual `−4,48 EUR`:**
   - **Hecho demostrado:** `t212_t05_diagnostic_extractor_v3_2_1.mjs` sigue ausente en repositorio y `Downloads`.
   - **Entorno sintético reproducible:** creado `tests/t05-residual-diagnostics.test.js` con 4 escenarios sintéticos (FX fee de cartera vs impuesto de fill, impuestos extranjeros + `FEE` sin conciliar, `TAX_EVENT_1446F` / retorno de capital, y dirección de tipo de cambio FX) confirmando que AetherTerm mantiene `Parcial` y nunca fuerza el residual a cero.

4. **Auditoría profunda de `xirr.js`:**
   - Revisadas las 764 líneas: suma compensada Neumaier, certificados exactos globales `C1–C4`, `C5` conservador IEEE-754 (cota Higham × `1000`, balance acumulado sin overflow), camino analítico 2-flujos y acotación de `estimateOutOfRangeCertifiedRate`. Sin defectos detectados.

### 2.3 Snapshots, Scheduling y Neon (solo lectura)

- **Esquema Neon verificado (`describe_table_schema` en Production):**
  - `portfolio_snapshots` (`336 kB`): `UNIQUE (account_id, bucket_at)` + `idx_portfolio_snapshots_account_captured (account_id, captured_at DESC)`.
  - `portfolio_position_snapshots` (`64 kB`): `UNIQUE (account_id, snapshot_date)` + `CHECK (data_status, reconciliation_status)` + `idx_position_snapshots_account_date (account_id, snapshot_date DESC)`.
  - `portfolio_position_snapshot_items` (`80 kB`): `FK ON DELETE CASCADE` + `UNIQUE (snapshot_id, t212_ticker)`.
  - `portfolio_snapshot_account_aliases` (`64 kB`): `PK (legacy_account_id)` (nota menor: sin índice secundario en `canonical_account_id`, despreciable con <10 filas).
- **Limitación conocida del jitter > 15 min:** en Vercel Hobby el jitter máximo documentado es 15 min (`23:45–23:59` Madrid). Si una incidencia de plataforma retrasara el disparo más allá de `00:00` Madrid, `shouldRunNow` y `isDailyPositionSnapshotSlot` lo descartan para no contaminar el día siguiente; para una arquitectura futura (`v1.15.2+`), migrar los schedules `path` a `function` privada (`schedule/v1beta`) o `topic` con `handleSchedule` eliminaría la dependencia de `CRON_SECRET` y entregaría `scheduledAt` exacto.

---

## 3. Riesgos y bloqueos pendientes (requieren propietario / autorización expresa)

1. **Validación interactiva Auth0 en Preview (`https://aetherterm-global-preview.vercel.app/`):** requiere login manual del propietario (el agente verificó redirección limpia Vercel SSO → Auth0 sin introducir credenciales).
2. **T-05 (`v3.2.1`) y residual `−4,48 EUR`:** pendiente de que el propietario ejecute localmente `t212_t05_diagnostic_extractor_v3_2_1.mjs` con API Key solo lectura y CSVs oficiales, y comparta únicamente `v1_15_t05_anonymized_payload.json`.
3. **Permisos reales de la API Key Trading 212 Live:** comprobar manualmente en Trading 212 que *Orders* está deshabilitado y valorar clave read-only exclusiva para Preview.
4. **Aislamiento Auth0 (`AUTH0_DOMAIN` / `AUTH0_CLIENT_ID` compartidos):** crear aplicación Auth0 dedicada a Preview según `V1_15_1_AUDIT_AND_ISOLATION.md`.
5. **Higiene Vercel:** actualizar `gitBranch` heredado en `aetherterm-global-preview.vercel.app`, revisar *Preview Branch Tracking* y evaluar retirada del alias demo heredado con `alias-protection-override: "*"`.
6. **Merge y promoción a Production:** reservados exclusivamente al propietario (PR `#7` y PR `#8` en Draft).
