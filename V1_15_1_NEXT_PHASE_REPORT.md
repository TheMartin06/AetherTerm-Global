# AetherTerm GLOBAL — Informe de Siguiente Fase v1.15.1 y Preparación v1.15.2

**Fecha:** 2026-12-30  
**Rama activa:** `feat/v1-15-1-phase-a`  
**Rama `v1.15` (intacta):** `feat/v1-15-phase-a` (`e518f90d35392ef02946a2f578e8cb3b9d766d83`, PR `#7` Draft)  
**Rama `main` / Production (intacta):** `main` (`eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`, `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`)  
**PR `v1.15.1`:** [PR #8 (Draft)](https://github.com/TheMartin06/AetherTerm-Global/pull/8)

---

## 1. Resumen ejecutivo

Se ha completado la auditoría transversal de todos los endpoints backend restantes (`api/t212.js`, `api/snapshots.js`, `api/cron-snapshots.js`, `api/auth/[action].js`), los módulos financieros completos (`performance-summary.js`, `lib/performance-ledger.js`, `lib/performance-attribution.js`, `lib/modified-dietz.js`, `lib/transaction-audit.js`, `lib/dividend-history.js`, `lib/portfolio-analytics.js`, `lib/backup-import.js`, `xirr.js`, `app.js`), el flujo de arranque/rendimiento frontend y la hoja de ruta técnica de `v1.15.2`.

**Clasificación estricta de estado:**
- **Resuelto y demostrado:** saneamiento completo de `error.message` en el 100% de handlers de `api/` (solo quedan mensajes controlados del proveedor BCE exigidos por `t212-exports.test.js`); timeouts `AbortSignal.timeout` en todas las llamadas externas/Neon; poda acotada en `sectionCache`, `historyLastRequestAt`, `ecbProviderRatesCache`, `fxCache` e `instrumentMetadataCache`; corrección de ventanas de jitter en snapshots diarios de posiciones; unificación `Cache-Control` en Auth; deduplicación de impuestos de fill sin `name`; suite sintética T-05 de 7 casos.
- **Corregido y pendiente de validación en vivo:** `v1.15.1` en Preview canónica (`https://aetherterm-global-preview.vercel.app/`) pendiente de login Auth0 interactivo del propietario.
- **Investigado sin encontrar defectos:** `xirr.js` (segunda revisión independiente completa), `lib/modified-dietz.js`, `lib/backup-import.js`, `lib/auth.js`, `middleware.js`, `sw.js`, `manifest.json`, restricciones/índices principales en Neon.
- **Hipótesis (no demostradas sin datos reales):** contribución de `fxFeeAccountAmount`, impuestos extranjeros, `FEE` no conciliados, `TAX_EVENT_1446F`, diferencias fill-vs-summary o redondeos al residual real de `−4,48 EUR`.
- **Pendiente de datos del propietario:** `t212_t05_diagnostic_extractor_v3_2_1.mjs` y `v1_15_t05_anonymized_payload.json`.
- **Pendiente de autorización expresa:** separación Auth0 Preview/Production, clave T212 solo lectura para Preview, limpieza de `gitBranch`/alias demo en Vercel, migración `schedule/v1beta` (`v1.15.2`), merge de PR `#7`/`#8` y promoción a Production.

---

## 2. Estado real del repositorio y cambios de esta fase

- **Rama base antes de esta iteración:** `feat/v1-15-1-phase-a` @ `44fb5824fe504b02c70762e1a9ae3c9d455f0247`.
- **Archivos modificados / creados en esta iteración:**
  - `api/t212.js`: `AbortSignal.timeout(10000)` en `/equity/metadata/instruments`, `/equity/history/*`, `/equity/orders`, `/equity/account/summary`, `/equity/portfolio` y `/equity/account/cash`; saneamiento de 5 rutas que devolvían `e?.message` / `histErr?.message` (preservando únicamente los errores controlados `Proveedor ECB` / `El proveedor ECB` verificados por `t212-exports.test.js`); poda acotada en `sectionCache` (máx. 30), `historyLastRequestAt` (máx. 40) y `ecbProviderRatesCache` (máx. 30).
  - `api/snapshots.js`: `AbortSignal.timeout(10000)` en `queryNeonHttp`.
  - `api/cron-snapshots.js`: `AbortSignal.timeout(10000)` en `queryNeonHttp`, `/equity/account/summary` y `/equity/positions`; saneamiento de `catch` en `captureDailyPositionSnapshot` (`L290`, sin exponer `error?.message`).
  - `tests/t05-residual-diagnostics.test.js`: ampliada de 4 a 7 pruebas (dividendos extranjeros ignorando `amountInEuro`, residual compuesto sintético multi-factor y test de error de red saneado en `fetchPaginatedBatch`).
  - `V1_15_2_TECHNICAL_ROADMAP.md`: hoja de ruta técnica completa de 10 bloques para `v1.15.2`.
  - `V1_15_1_NEXT_PHASE_REPORT.md` y `README.md`: documentación sincronizada.

---

## 3. Mapa completo del flujo financiero (origen → interfaz)

| Componente | Fuente T212 | Transformación / Mapper | Conversión de divisa | Signo | Deduplicación | Posible inclusión previa / Riesgo doble conteo | Punto final en UI |
|---|---|---|---|---|---|---|---|
| **P&L realizado** | `/equity/account/summary` (`investments.realizedProfitLoss` / `cash.result`) + auditoría en `/equity/history/orders` (`fill.walletImpact.realisedProfitLoss`) | `mapT212AccountSummary()` (redondea a 2 dec.) y `mapOrdersHistory()` / `summarizeRealizedFillPnl()` | Solo divisa de cuenta (`walletImpact.currency === baseCurrency`); sin conversión FX estimada | Con signo (+/-) | `fill.id` estable en `deduplicateHistoryRecords()` | **Riesgo T-05:** confirmar si T212 ya descuenta `fill.walletImpact.taxes[]` o `CURRENCY_CONVERSION_FEE` dentro de `realizedProfitLoss` | `computeKnownPerformanceTotal` (`apiRealized`) |
| **P&L no realizado** | `/equity/account/summary` (`investments.unrealizedProfitLoss` / `cash.ppl`) | `mapT212AccountSummary()` | Divisa de cuenta (ya incluye efecto FX de posiciones) | Con signo (+/-) | Snapshot puntual | Ya incluye `fxImpact`; **no** se vuelve a sumar `fxPpl` | `computeKnownPerformanceTotal` (`apiUnrealized`) |
| **Efecto FX de posiciones** | `/equity/portfolio` (`fxPpl`) / `/equity/positions` (`walletImpact.fxImpact`) | `api/t212.js` y `lib/t212-positions.js` | Divisa de cuenta | Con signo (+/-) | Por `t212Ticker` único | Incluido en P&L no realizado; mostrado solo como diagnóstico aparte | Tarjeta FX diagnóstica (excluido de suma total) |
| **Dividendos / Distribuciones** | `/equity/history/dividends` (`amount`, `currency`, `type`, `grossAmountPerShare`) | `mapDividends()` + `buildPerformanceLedger()` | Solo si `currency === baseCurrency`; **`amountInEuro` nunca se usa como fallback** (guardado en `rawAmountInEuro`) | Positivo (ingresos) / con signo (`tax_adjustment`) | `reference`/`id` en `deduplicateStableSourceRecords()` | `RETURN_OF_CAPITAL` y `TAX_EVENT_1446F` se excluyen del ingreso por dividendos y marcan `Parcial` | `computeKnownPerformanceTotal` (`divVal`, solo `income`) |
| **Intereses efectivo y préstamo** | `/equity/history/transactions` (`INTEREST_ON_FREE_CASH`, `LENDING_INTEREST`) | `mapTransactions()` + `applyHistoricalFxToTransactions()` (BCE diario, etiquetado `Estimado`) + `summarizeInterestIncome()` | Misma divisa o tipo diario BCE (`FRANKFURTER_ECB_PROVIDER`, carry-forward ≤ 7 días) | Positivo | `id`/`reference` | **Nota menor:** `summarizeInterestIncome` suma `cash.baseTotal` y `lending.baseTotal` ya redondeados a 2 dec. (posible ±0,01 EUR) | `computeKnownPerformanceTotal` (`interestVal`) |
| **Impuestos y comisiones de ejecución** | `/equity/history/orders` (`fill.walletImpact.taxes[]`) | `mapOrdersHistory()` + `summarizeExecutionTaxes()` | Solo si `tax.currency === baseCurrency`; extranjeros a `executionTaxForeignByCurrency` (marcan `Parcial`) | Negativo (`-Math.abs(qty)`) | Emparejados 1:1 con filas `FEE` por `(chargedAt, currency, abs(amount))` (incluso sin `name` desde `15a5253`) | **Riesgo T-05:** verificar con CSV/API real si T212 ya descuenta alguno en `realizedProfitLoss`/`totalCost` | `computeKnownPerformanceTotal` (`executionCostsVal`) |
| **Comisiones FX de cartera (`fxFeeAccountAmount`)** | `/equity/history/transactions` (`FEE` en mismo timestamp y divisa que par `DEPOSIT`/`WITHDRAW`) | `findInternalCurrencyConversionPairs()` (`fxRate = baseAmount / foreignAmount`) + `reconcileFeesWithFillTaxes()` | `1` si divisa base, `fxRate` ejecutado exacto si divisa extranjera | Conserva signo de `fee.originalAmount` (negativo en T212) | Excluye `FEE` ya emparejados con `fill.taxes[]`; si hay >1 par o >1 `FEE` → `ambiguous` | **No sumado en `app.js`:** evita doble conteo hasta prueba T-05 con datos reales | Expuesto en `executionCosts.fxConversionFeeAccountAmount`; **excluido** del subtotal |
| **Otras filas `FEE`** | `/equity/history/transactions` (`FEE` sin emparejar) | `reconcileFeesWithFillTaxes()` → `status: "unmatched"` | Misma divisa o BCE estimado | Con signo | Por `id`/`reference` | Excluidas del subtotal y fuerzan estado `Parcial` | Contador `unreconciledFees` (fuerza `Parcial`) |
| **Flujos externos y transferencias** | `/equity/history/transactions` (`DEPOSIT`, `WITHDRAW`, `TRANSFER`) | `buildPerformanceLedger()` | Misma divisa, par FX interno (excluido de flujos externos) o BCE estimado | Inversor: entrada `-`, salida `+` (Dietz inverso) | Por `id`/`reference`; pares FX excluidos de flujos | `TRANSFER` se incluye como flujo de cuenta Invest (sin inventar contraparte) | `referenceTotalReturn = currentTotal - netDeposits`, XIRR, Modified Dietz |

---

## 4. Segunda revisión independiente de XIRR y coherencia del motor financiero

- **Auditoría matemática (`xirr.js`, 764 líneas):**
  - *Estabilidad numérica:* evaluación en $x = \ln(1 + r)$ con $F_+(x) = \sum c_k e^{-x t_k}$ para $x \ge 0$ y $F_-(x) = \sum c_k e^{x(T - t_k)}$ para $x < 0$, todos los exponentes $\le 0$ (libre de overflow incluso con horizontes largos o tasas extremas). Suma compensada de Neumaier en agrupación por milisegundo, $S_k$, $R_k$ y `evalF(x)`.
  - *Certificados `C1–C4` y `C5`:* `C1` (*Descartes–Laguerre*), `C2` (*break-even monotone*), `C3/C3'` y `C4/C4'` (*Norstrøm* directo e inverso) garantizan unicidad global exacta en $(-1, +\infty)$ con signos estrictos (`R-05`). `C5` aplica cota de error directo de Higham × `1000` en IEEE-754 binary64 probando intervalos simétricos estrechos antes del intervalo ancho del solver y declarando explícitamente que es un certificado numérico conservador (no prueba de aritmética de intervalos con redondeo dirigido).
  - *Interpretabilidad económica vs validez matemática:* cuando existen raíces múltiples o no se puede certificar unicidad, devuelve `value: null` con motivo explícito (`multiple_cash_flow_sign_changes`, `no_root_in_supported_range`, etc.) sin elegir una raíz arbitraria.
  - *Coherencia con Modified Dietz y rendimiento absoluto:* los tres comparten la misma serie cronológica `portfolioFlowEvents` (entradas/salidas externas + transferencias Invest, excluyendo pares FX internos, dividendos y fills). Las diferencias entre rendimiento absoluto (`currentTotal - netDeposits`), Modified Dietz (no anualizado, sensible a cobertura de snapshots) y XIRR (anualizado, ponderado por dinero, exige historial completo desde inicio) son matemáticamente esperables y están etiquetadas en la interfaz.
- **Veredicto:** **Investigado sin encontrar defectos.** Se conserva la implementación intacta.

---

## 5. Estado de T-05 (`v3.2.1`) y residual `−4,48 EUR`

- **Estado:** **Pendiente de datos reales del propietario** (`t212_t05_diagnostic_extractor_v3_2_1.mjs` no existe en local ni en `Downloads`; no se ha generado `v1_15_t05_anonymized_payload.json`).
- **Avance técnico logrado:**
  - Mapa contable completo de todos los componentes y puntos de posible doble conteo (Sección 3).
  - Suite sintética ampliada a **7 pruebas** en `tests/t05-residual-diagnostics.test.js` diferenciando explícitamente fixtures sintéticos de evidencia real del broker.
  - El estado `Parcial` y la visibilidad del residual permanecen intactos.

---

## 6. Snapshots, seguridad, aislamiento, rendimiento y UX

- **Snapshots:** Ventanas tolerantes a jitter de 15 min (`12fb806`) operativas en `v1.15.1`, `api/position-snapshots.js` y `api/snapshots.js` con timeouts de 10 s y errores `500` saneados. Comparativa arquitectónica completa frente a `schedule/v1beta` + `handleSchedule` documentada en `V1_15_2_TECHNICAL_ROADMAP.md` (§1).
- **Seguridad API (auditoría de los 11 endpoints):**
  - 100% protegidos por `requireOwnerSession` (excepto `/api/auth/*` y `/api/cron-snapshots` con `CRON_SECRET` en tiempo constante).
  - 100% con `Cache-Control: private, no-store, max-age=0`.
  - 100% con saneamiento de errores `500`/red y timeouts explícitos en llamadas externas y Neon.
  - 100% de cachés en memoria (`portfolioResponseCache`, `portfolioRateLimitUntil`, `sectionCache`, `historyLastRequestAt`, `ecbProviderRatesCache`, `responseCache`, `rateLimitUntil`, `instrumentMetadataCache`, `fxCache`) acotadas con poda por TTL y tamaño máximo.
- **Auth0, Trading 212, Vercel y Neon:** Planes de aislamiento y limpieza detallados en `V1_15_1_AUDIT_AND_ISOLATION.md` y `V1_15_2_TECHNICAL_ROADMAP.md` (§2–§4). Ninguna configuración externa modificada sin autorización.
- **Rendimiento y UX:** Cuellos de botella reales identificados (`initGlobe3D()` antes de `syncTrading212Account(false)` en `app.js:10446`, polling `/api/quote` cada 12 s en `app.js:10459`, 3 botones sin `type="button"` en `index.html`) y priorizados en `V1_15_2_TECHNICAL_ROADMAP.md` (§6).

---

## 7. Bloqueos y acciones que requieren al propietario

1. **Validación interactiva Auth0** en `https://aetherterm-global-preview.vercel.app/` (login, banner `PREVIEW · T212 LIVE (SOLO LECTURA)`, cartera, residual actualizado con `fill.taxes[]`, XIRR, refresco manual, móvil/PWA y logout).
2. **T-05 `v3.2.1`:** ejecutar localmente `t212_t05_diagnostic_extractor_v3_2_1.mjs` con API Key solo lectura (en variables temporales de shell) y CSVs oficiales de Trading 212, compartiendo únicamente `v1_15_t05_anonymized_payload.json`.
3. **Permisos Trading 212:** confirmar manualmente que *Orders* está deshabilitado en la API Key actual y autorizar la creación de una clave solo lectura exclusiva para Preview.
4. **Autorización de infraestructura (`v1.15.2`):** separación de app Auth0 Preview, limpieza de `gitBranch`/alias demo en Vercel y migración de cron a `schedule/v1beta`.
5. **Decisión de publicación:** revisión, paso fuera de Draft, merge de PR `#7` / `#8` y promoción a Production.
