# AetherTerm GLOBAL v1.15.1 — Final Release Readiness

- **Fecha de emisión:** 2026-12-31
- **Rama revisada:** `feat/v1-15-1-phase-a`
- **Commit base verificado (en GitHub/CI):** `1ab551aee2e7979257a19c76fc600f2e02232a5e`
- **Rama base `v1.15` (intacta):** `feat/v1-15-phase-a` (`e518f90d35392ef02946a2f578e8cb3b9d766d83`)
- **Rama `main` / Production (intacta):** `main` (`eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`, `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`)
- **Veredicto global:** **`READY FOR OWNER REVIEW`** *(no fusionar ni desplegar a Production todavía)*

---

## Resumen de estados

| Área | Estado | Evidencia clave |
| --- | :---: | --- |
| 1. Repositorio Git | **PASS** | `feat/v1-15-1-phase-a` limpia en `1ab551a` (19 commits sobre `eeca991`); `main` intacta en `eeca991`. |
| 2. Pull Requests (`#7` y `#8`) | **PASS** | Ambos `Open` / `Draft` contra `main`; PR `#7` (`3/3` checks OK), PR `#8` (`Tests / node-tests` #2240 PASS). |
| 3. Suite de tests, sintaxis, build y auditoría | **PASS** | `91/91` `node --check`, `681/681` `node --test` (`77` suites, `0` fallos), `build:css` reproducible, `npm audit` = `0` vulnerabilidades. |
| 4. Seguridad y aislamiento Preview/Production | **PASS** | `private, no-store, max-age=0`, CSRF `Origin === config.baseUrl`, `ALLOW_PREVIEW_CRON` y `ALLOW_PREVIEW_T212_EXPORTS` ausentes, Neon `preview` congelado (`124` filas), Neon `production` activo (`655` filas), `0` errores runtime en `24h`. |
| 5. Autenticación interactiva Auth0 | **OWNER ACTION REQUIRED** | Login Auth0 y carga de **Rendimiento** comprobados en Preview por el propietario; falta confirmación manual de cierre de sesión, invalidación de cookies y limpieza de `localStorage`. |
| 6. Estado de Preview | **PASS** | `https://aetherterm-global-preview.vercel.app/` → `dpl_htdhCnbjDy5syiQXRWfu9CvxLWjq` (`READY`, `f0085b5`, runtime idéntico a `1ab551a`), banner `PREVIEW · T212 LIVE (SOLO LECTURA)` visible. |
| 7. Estado de T-05 (conciliación financiera) | **PENDING** | Investigación activa cerrada en **V11** con estado **`PARCIAL`**: residual reducido de `−4,48` a `−0,27 EUR`, efectivo `EUR` corroborado (`1,47 EUR`), coste base (`1.611,80 EUR`), fórmula intacta. |
| 8. Consistencia de versión visible (`v1.15.0-rc1` vs `v1.15.1`) | **OWNER ACTION REQUIRED** | `index.html`, `sw.js` y `manifest.json`/scripts aún muestran `1.15.0-rc1` y no existe `CHANGELOG.md` ni `version` en `package.json`. Decidir si se actualiza en el commit de corte de release. |

---

## 1. Estado real del repositorio

- **Rama activa:** `feat/v1-15-1-phase-a` (HEAD previo a este informe: `1ab551aee2e7979257a19c76fc600f2e02232a5e`, sincronizada con `origin/feat/v1-15-1-phase-a`).
- **Base de producción (`main`):** `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe` (v1.14.0, sin modificar).
- **Rama base `v1.15` (`feat/v1-15-phase-a`):** `e518f90d35392ef02946a2f578e8cb3b9d766d83` (sin modificar).
- **Nota de divergencia frente al contexto inicial:** el HEAD real de `feat/v1-15-1-phase-a` ha avanzado desde `fb2af34` hasta `1ab551a` (9 commits adicionales de endurecimiento, pruebas y documentación). Los tests actuales son `681/681`, no `667/667`.
- **Calidad de formato:** `git diff --check eeca991..HEAD` solo reporta espacios finales de salto de línea Markdown en informes `V1_15_1_*.md` previos; cero problemas en código.
- **Estado:** **PASS**.

## 2. Estado de los Pull Requests

| PR | Rama head → base | HEAD | Estado | CI verificado |
| --- | --- | --- | --- | --- |
| [PR #7](https://github.com/TheMartin06/AetherTerm-Global/pull/7) | `feat/v1-15-phase-a` → `main` | `e518f90` (6 commits) | Open / **Draft** | `3/3` checks OK (`Tests / node-tests`, `Vercel`, `Vercel Preview Comments`) |
| [PR #8](https://github.com/TheMartin06/AetherTerm-Global/pull/8) | `feat/v1-15-1-phase-a` → `main` | `1ab551a` (19 commits) | Open / **Draft** | `Tests / node-tests` #2240 **Success** (`681/681`, `77` suites, `0` fail, `0` skipped; [run 52923046606](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52923046606/job/163847505598)) |

- **Estado:** **PASS**.

## 3. Resultado de todos los tests y compilaciones

Ejecutados en copia aislada LF (sin alterar el worktree ni contactar servicios externos):

- **`node --check`:** `91/91` archivos JS/MJS **PASS** (`fail=0`).
- **`node --test` (local y GitHub Actions #2240):** **`681/681` PASS**, `77` suites, `0` fallos, `0` omitidos.
- **`npm run build:css`:** **PASS** (Tailwind reproducible, SHA-256 `9352AD37477AFA0C4E56FCD51B921B022D2CDF1F1D9CCA619D8D2AA69AAB7F49`, idéntico al worktree).
- **`npm audit --audit-level=high`:** **`0 vulnerabilities`**.
- **Áreas cubiertas en regresión (`v1.14..v1.15.1`):**
  - Auth0, PKCE, cookies seguras, `Cache-Control: private, no-store, max-age=0`, CSRF `POST` logout y validación de `Origin` (`auth.test.js`, `security-config.test.js`).
  - Caché, deduplicación `inFlight`, cooldown de 5 s y backoff monotónico `429` + `Retry-After` en `api/t212.js` y `api/portfolio-intelligence.js` (`preview-live-safeguards.test.js`, `portfolio-intelligence-api.test.js`).
  - Timeouts upstream y saneamiento de errores `500` en `api/t212.js`, `api/snapshots.js`, `api/position-snapshots.js`, `api/news.js`, `api/quote.js`, `api/resolve.js`.
  - Normalización `GBp/GBX/GBP`, impuestos de ejecución (`fill.walletImpact.taxes[]`), deduplicación de `FEE` sin nombre, XIRR `C1–C5` y `D-01..D-04` (`performance-ledger.test.js`, `performance-attribution.test.js`, `calc.test.js`, `tests/t05-residual-diagnostics.test.js`).
  - Snapshots solo lectura (`GET /api/snapshots`), restricción `source` (`manual`/`sync`), ventana tolerante a jitter en `lib/position-snapshots.js` y bloqueo de cron/exportaciones en Preview (`portfolio-snapshots-api.test.js`, `cron-position-snapshots*.test.js`).
- **Estado:** **PASS**.

## 4. Resultado de auditoría de seguridad y aislamiento

- **Auth0 y sesiones:** `lib/auth-routes.js` aplica `Cache-Control: private, no-store, max-age=0` en todas las rutas y exige `origin === config.baseUrl` en `logout`/callback; `middleware.js` añade `no-store` en `302` y `Referrer-Policy: strict-origin-when-cross-origin`.
- **Variables de entorno Vercel (`filter_project_envs`, `decrypt=false`, sin leer valores):**
  - `ALLOW_PREVIEW_CRON`: **ausente** (bloqueo activo en Preview por defecto).
  - `ALLOW_PREVIEW_T212_EXPORTS`: **ausente** (exportaciones CSV devuelven `403` en Preview por defecto).
  - `DATABASE_URL`: registros separados para `production` y `preview`.
  - `AUTH_SESSION_SECRET` y `AUTH0_BASE_URL`: separados por entorno.
  - `T212_ENV`: registros separados (`production`: `plain`, `preview`: `sensitive`).
  - Riesgos heredados ya conocidos para `v1.15.2` (no bloqueantes para revisión): `AUTH0_DOMAIN`/`AUTH0_CLIENT_ID`/`AUTH0_ALLOWED_EMAIL`/`GEMINI_API_KEY` siguen compartidos (`production` + `preview`), y `T212_API_KEY`/`T212_API_SECRET` tienen `createdAt` idéntico entre entornos (revisar rotación/separación en `v1.15.2`).
- **Neon (solo lectura):**
  - `production` (`br-wandering-cell-bgdkcyyw`): **`655` filas**, última captura **`2026-12-31T10:04:59.121Z`**.
  - `preview` (`br-steep-unit-bgmw9ht6`): **congelada en `124` filas**, última captura **`2026-12-30T12:44:12.776Z`**.
- **Runtime Vercel (`24h`):** `0` errores runtime.
- **Estado:** **PASS** (con mejoras de aislamiento multi-entorno planificadas para `v1.15.2`).

## 5. Estado de autenticación (prueba interactiva del propietario)

- **Ya comprobado:** el propietario completó el inicio de sesión Auth0 en Preview (`https://aetherterm-global-preview.vercel.app/`) y la lectura de solo lectura de **Rendimiento** (`v1.15.1` Preview) confirmó el banner `PREVIEW · T212 LIVE (SOLO LECTURA)` y todos los agregados reales.
- **Pendiente de comprobación manual por el propietario (sin compartir credenciales ni datos personales):**
  1. En Preview, pulsar **`Actualizar`** una vez y volver a pulsarlo antes de 5 s → confirmar enfriamiento de 5 s sin errores `500`.
  2. Pulsar **`Cerrar sesión`** → confirmar redirección a `/logged-out.html`.
  3. Recargar `https://aetherterm-global-preview.vercel.app/` o abrir `/api/auth/session` → confirmar que vuelve a exigir autenticación.
  4. En DevTools → Application → Local Storage → confirmar ausencia de `aetherterm_t212_history_progress_v1` y `aetherterm_daily_snapshots_v1`.
  5. En Trading 212 → Settings → API (Beta) → confirmar que **Orders / Trading** está **DESACTIVADO** en la clave actual (solo lectura).
  6. *(Opcional)* Verificación visual en pantalla móvil estrecha.
- **Estado:** **OWNER ACTION REQUIRED**.

## 6. Estado de Preview

- **Alias canónico:** `https://aetherterm-global-preview.vercel.app/`
- **Deployment:** `dpl_htdhCnbjDy5syiQXRWfu9CvxLWjq` (`READY`, commit `f0085b5`, código runtime idéntico a `1ab551a`).
- **Producción:** `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi` (`READY`, `main` = `eeca991`, completamente intacta).
- **Estado:** **PASS**.

## 7. Estado de T-05 (investigación activa cerrada en V11)

La investigación activa T-05 se da por terminada tras **V11** (no se continúa con V12 ni nuevas auditorías sobre las mismas hipótesis).

- **Estado oficial:** **`PARCIAL`** *(residual pendiente: **`−0,27 EUR`**, reducido desde **`−4,48 EUR`** en `dev37` al incorporar `executionTaxAccountAmount = −4,22 EUR` en `v1.15.1`)*.
- **Hechos corroborados en V11 (capturas reales del propietario + CSV V4–V9 + inspección Preview V7):**
  - Efectivo `EUR` corroborado: **`1,47 EUR`** (`RESERVA PRINCIPAL = 1,47 €`, `1.802,15 − 1.800,68 = 1,47 €`, `Δ = 0,00 €` vs reconstrucción CSV V9).
  - Coste base abierto corroborado: **`1.611,80 EUR`** (`1.800,68 − 188,88 = 1.611,80 €`, `Δ = 0,00 €` vs V9).
  - Continuidad temporal V7 (`09:03:47Z`) → Captura 1: `Δ total = Δ P&L no realizado = −3,32 EUR` (`Δ efectivo = 0,00 €`).
  - Diferencia depósitos netos web T212 (`1.546,24 €`) vs API (`1.548,01 €`): **`1,77 EUR`**, explicada al céntimo por clasificación (`Spending cashback +1,22 + Result adjustment +0,57 + Dividend adjustment −0,02`).
  - Compra única en `USD` (`51,17 USD`, fondeada por `43,73 EUR`) y `equity_rights` (`−22,18 EUR` emparejada con `Deposit +22,18 EUR`) verificados en V9.
- **Decisiones contables congeladas para `v1.15.1`:**
  - **Mantener intacta** la fórmula financiera actual (`computeKnownPerformanceTotal`).
  - **No** incorporar `fxConversionFeeAccountAmount` (`−0,9129 EUR`) de forma aislada (sin el efecto FX temporal en efectivo de `~+0,72 EUR`, empeoraría el residual a `+0,64 EUR`).
- **Estado:** **PENDING** *(riesgo residual bajo/conocido; no bloquea revisión del propietario)*.

## 8. Problemas encontrados y corregidos (resumen `v1.14..v1.15.1`)

- Normalización `GBp/GBX/GBP`, eliminación de fallback `amountInEuro` en dividendos y cableado de impuestos de ejecución `fill.walletImpact.taxes[]` (`dac00a7`, `15a5253`).
- Certificados XIRR `C1–C4`, `C5` conservador y correcciones `D-01..D-04` (`10fbeec`).
- `GET /api/snapshots` solo lectura, guarda de cron en Preview (`0c3405f`) y tolerancia a jitter de Vercel Schedules (`12fb806`).
- Protección CSRF en logout, `no-store` en redirect de login, unificación `Cache-Control: private, no-store, max-age=0` y saneamiento de errores `500` (`a899ac8`, `127debe`, `9a25b2d`).
- Salvaguardas de Preview con Trading 212 Live: caché/cooldown/deduplicación, backoff monotónico `429` + `Retry-After`, banner `PREVIEW · T212 LIVE (SOLO LECTURA)`, polling reducido, bloqueo opt-in de exportaciones CSV y limpieza de `localStorage` en logout (`e518f90`).
- Timeouts upstream, cachés acotadas, saneamiento de enlaces y reparación de mojibake en `api/news.js`, `api/quote.js`, `api/resolve.js`, `api/portfolio-intelligence.js`, `api/t212.js` y `api/snapshots.js` (`9a216f1`, `89cc7e6`, `98e1609`).
- Higiene de repositorio: `.gitattributes` (`eol=lf`), `.gitignore`, iconos PWA y normalización CRLF en tests (`bb34325`, `083db7c`).

## 9. Problemas todavía pendientes (fuera de alcance de `v1.15.1`)

1. **T-05 (`−0,27 EUR`):** estado `PARCIAL`; decisión opcional de refinamiento en `v1.15.2`.
2. **Etiqueta UI menor (`app.js:3275`):** `#perf-known-total-detail` muestra `84 comisión(es) convertidas con tipo histórico diario BCE estimado` aunque `fxFeeAccountAmount` no forma parte de la suma de `+257,73 EUR` (pulir en `v1.15.2`).
3. **Coherencia de versión visible:** `index.html`, `sw.js` y scripts siguen etiquetados como `v1.15.0-rc1`, y no existe `CHANGELOG.md` ni campo `version` en `package.json`.
4. **Aislamiento de infraestructura (`v1.15.2`):** Auth0 app dedicada para Preview, API Key T212 solo lectura dedicada para Preview, limpieza de `gitBranch` y alias demo heredado en Vercel, y migración de `crons` a `schedule/v1beta`.

## 10. Propuesta de Release `v1.15.1` y pasos exactos para publicar

### Resumen de release propuesto
- **Alcance:** integridad financiera (`GBp/GBX`, `fill.taxes[]`, XIRR `C1–C5`), seguridad (CSRF, `private, no-store`, saneamiento `500`, timeouts y backoff `429`), salvaguardas de Preview con T212 Live y tolerancia a jitter en snapshots diarios de posiciones.
- **Migraciones de base de datos:** ninguna requerida (compatible con el esquema actual de Neon).
- **Nuevas variables opcionales:** `ALLOW_PREVIEW_CRON` y `ALLOW_PREVIEW_T212_EXPORTS` (ambas ausentes = bloqueadas por defecto en Preview; sin impacto en Production).

### Pasos exactos (todos requieren autorización expresa del propietario)
1. **Completar validaciones manuales (sección 5):** enfriamiento de `Actualizar`, `Cerrar sesión`, invalidación de sesión, limpieza de `localStorage` y verificación de *Orders = OFF* en Trading 212.
2. **Decidir etiqueta de versión:** opcionalmente crear un commit pequeño de corte de release actualizando `1.15.0-rc1` → `1.15.1` en `index.html`/`sw.js` (y opcionalmente añadir `CHANGELOG.md`), verificar CI y comprobar en Preview.
3. **Push y revisión de PR `#8`:** autorizar push de este commit documental (y del eventual corte de versión), pasar PR `#8` (o la cadena `#7` → `#8`) de *Draft* a *Ready for review*.
4. **Merge controlado a `main`:** autorizar merge cuando CI esté en verde.
5. **Verificación post-despliegue en Production:** comprobar deployment `READY`, `0` errores runtime, login/logout Auth0, carga de cartera, snapshots `portfolio_snapshots` y ventana EOD `portfolio_position_snapshots`.
6. **Plan de rollback:** en caso de regresión en Production, revertir al deployment anterior `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi` (`eeca991`, marcado `isRollbackCandidate: true` en Vercel).

---

## Veredicto final

> **`READY FOR OWNER REVIEW`**
>
> La versión `v1.15.1` está técnicamente estabilizada, con `681/681` tests en verde, build reproducible, `0` vulnerabilidades high/critical, `0` errores runtime y aislamiento Preview/Production verificado. No debe fusionarse ni promocionarse a Production hasta que el propietario complete las comprobaciones manuales de la sección 5 y decida si aplica el corte de versión (`v1.15.0-rc1` → `v1.15.1`).
