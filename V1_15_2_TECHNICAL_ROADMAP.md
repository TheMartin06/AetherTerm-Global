# AetherTerm GLOBAL — Hoja de Ruta Técnica v1.15.2

**Fecha:** 2026-12-30  
**Base prevista:** consolidación de `v1.15.1` (`feat/v1-15-1-phase-a`, PR Draft `#8`)  
**Alcance:** cambios estructurales, de infraestructura y de modularización deliberadamente separados de las correcciones puntuales de `v1.15.1`.

---

## 1. Migración de Cron y Snapshots (`path` → función privada `schedule/v1beta` + `handleSchedule`)

- **Problema:** `vercel.json` declara los schedules con `path: "/api/cron-snapshots"` (`requestMethod: "GET"`), exponiendo una ruta HTTP pública protegida por `CRON_SECRET` y recibiendo invocaciones en plan Hobby con jitter de hasta 15 min sin garantía de cabecera `ce-vsscheduledat`. Si un retraso excepcional cruzara las `00:00 Europe/Madrid`, la ventana `23:45–23:59` descartaría la captura diaria de posiciones.
- **Solución:** Migrar `api/cron-snapshots.js` a un target privado `function` con `experimentalTriggers: [{ "type": "schedule/v1beta" }]` envuelto en `handleSchedule` (`@vercel/schedules`), manteniendo los **mismos nombres de schedule** (`portfolio-snapshots-weekdays`, `portfolio-snapshots-weekends`) para preservar historial/estado y usando `metadata.scheduledAt` + `metadata.executionId` para idempotencia exacta.
- **Archivos afectados:** `vercel.json`, `package.json`, `api/cron-snapshots.js` (o nuevo handler `POST`), `lib/position-snapshots.js`, `cron-position-snapshots*.test.js`.
- **Riesgo:** Medio (requiere validar compatibilidad en Vercel Hobby y verificar que el cambio de target no altera el estado `Active` de Production ni reactiva Preview).
- **Dependencias:** `@vercel/schedules` en `package.json`; verificación previa en deployment Preview aislado.
- **Tests necesarios:** Simulación de `handleSchedule(metadata)` con `scheduledAt` exacto (incluso con `now > 00:00` Madrid), `executionId` duplicado, DST primavera/otoño y guarda `VERCEL_ENV === "preview"`.
- **Criterios de aceptación:** `0` rutas cron públicas expuestas, `scheduledAt` determinista sin depender de ventanas de 15 min, `0` capturas duplicadas y continuidad verificada en Production.
- **Requiere autorización del propietario:** **Sí** (cambio de infraestructura y despliegue a Production).

### Comparativa arquitectónica (`path` actual vs `schedule/v1beta` propuesto)

| Criterio | Sistema actual (`path` + ventana 15 min) | Propuesto (`function` + `schedule/v1beta` + `handleSchedule`) |
|---|---|---|
| Precisión temporal | Depende de `nowDate` si falta `ce-vsscheduledat` | `metadata.scheduledAt` exacto sin jitter |
| Jitter Hobby (15 min) | Cubierto hasta `23:59:59` Madrid (`v1.15.1`) | Inmune al jitter incluso tras medianoche |
| Seguridad | Ruta HTTP pública + secreto estático `CRON_SECRET` | Función privada sin URL pública; cero secreto estático |
| Idempotencia / Reintentos | `UNIQUE (account_id, bucket_at)` y `(account_id, snapshot_date)` | Idem + `metadata.executionId` (y opción `topic` Queues si se requieren retries) |
| DST (`Europe/Madrid`) | Correcto mediante `Intl.DateTimeFormat` | Igual + `timezone: "Europe/Madrid"` en scheduler |
| Complejidad / Riesgo | Bajo, ya probado en `v1.15.1` | Medio (nueva dependencia `@vercel/schedules`, cambio de contrato HTTP) |

**Recomendación:** Mantener el esquema actual en `v1.15.1` (cubre el 100% del jitter Hobby documentado) y ejecutar esta migración en `v1.15.2` de forma aislada.

---

## 2. Separación de Auth0 entre Preview y Production

- **Problema:** `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID` y `AUTH0_ALLOWED_EMAIL` se comparten entre `production` y `preview` en Vercel, acoplando configuración de callbacks/secretos OAuth.
- **Solución:** Crear aplicación Auth0 *Regular Web Application* dedicada (`AetherTerm-Global-Preview`) con Allowed Callback `https://aetherterm-global-preview.vercel.app/api/auth/callback`, Logout `https://aetherterm-global-preview.vercel.app/logged-out.html` y Web Origin `https://aetherterm-global-preview.vercel.app`; separar `AUTH0_CLIENT_ID` y `AUTH0_CLIENT_SECRET` por entorno en Vercel y retirar las URLs de Preview de la app Auth0 de Production tras validar login/logout.
- **Archivos afectados:** Ninguno en código (configuración Auth0 + variables Vercel + actualización de documentación).
- **Riesgo:** Medio (error en callback bloquearía login en Preview; Production no se toca hasta validar Preview).
- **Dependencias:** Acceso administrativo al tenant Auth0 y variables de Vercel.
- **Tests necesarios:** Login → sesión → API privada → logout `POST` en Preview + comprobación de no regresión en Production.
- **Criterios de aceptación:** Apps Auth0 independientes, `AUTH_SESSION_SECRET` y `AUTH0_CLIENT_ID` exclusivos por entorno, cookies `__Host-` aisladas por host.
- **Requiere autorización del propietario:** **Sí** (Auth0 y variables Vercel).

---

## 3. Separación de credenciales Trading 212 (API Key exclusiva solo lectura para Preview)

- **Problema:** Metadatos `createdAt` idénticos al milisegundo sugieren clave Live compartida entre Preview y Production, y los permisos reales (*Orders*) no son verificables desde Vercel ni código.
- **Solución:** Verificar en Trading 212 que *Orders* está deshabilitado en la clave de Production y emitir una segunda API Key **estrictamente solo lectura** (*Account data* + *History*) exclusiva para Preview (rotación y revocación independientes sin impactar Production ni su cupo/auditoría).
- **Archivos afectados:** Ninguno en código (variables `T212_API_KEY` / `T212_API_SECRET` en ámbito `Preview`).
- **Riesgo:** Bajo (si falla la nueva clave solo afecta a Preview; recordar que si no hay `SNAPSHOTS_ACCOUNT_ID`/`SALT` en Preview, cambiar la clave cambia el `legacyAccountId`).
- **Dependencias:** Panel Trading 212 del propietario y variables Preview en Vercel.
- **Tests necesarios:** Carga de cartera y `/api/integrations/status` en Preview; confirmar `exportsEnabled: false` y `environment: "live"`.
- **Criterios de aceptación:** Claves independientes entre entornos, *Orders* deshabilitado confirmado por el propietario.
- **Requiere autorización del propietario:** **Sí** (credenciales Trading 212 y Vercel).

---

## 4. Limpieza de configuración Vercel heredada

- **Problema:** `aetherterm-global-preview.vercel.app` conserva `gitBranch: "chatgpt/v1-12-free-position-parser"`, *Preview Branch Tracking* está desactivado y existe el alias demo heredado `aetherterm-global-git-demo-full-app-public-aether-term-global.vercel.app` con `alias-protection-override: "*"`.
- **Solución:** Desvincular el `gitBranch` obsoleto del dominio `aetherterm-global-preview.vercel.app` (o vincularlo explícitamente a una rama `preview` dedicada), decidir la política de *Preview Branch Tracking* y retirar o proteger el alias demo heredado.
- **Archivos afectados:** Configuración de proyecto Vercel (y opcionalmente `.github/workflows/tests.yml` para limpiar ramas obsoletas `chatgpt/v1-11-*` / `chatgpt/v1-12-*`).
- **Riesgo:** Bajo-Medio (si se cambia el dominio sin reasignar alias, `AUTH0_BASE_URL` podría apuntar a un deployment antiguo temporalmente).
- **Dependencias:** Permisos de configuración en Vercel.
- **Tests necesarios:** Verificar que `aetherterm-global-preview.vercel.app` sigue sirviendo el deployment Preview activo con Vercel SSO y Auth0.
- **Criterios de aceptación:** Cero referencias a ramas `chatgpt/v1-11`/`v1-12` en dominios/CI y política clara para el alias demo.
- **Requiere autorización del propietario:** **Sí** (dominios, aliases y ajustes Vercel).

---

## 5. Modularización progresiva de `app.js`

- **Problema:** `app.js` supera las 10.500 líneas en un único archivo global, dificultando mantenimiento, pruebas unitarias directas (hoy varios tests usan `readFileSync` + regex sobre `app.js`) y revisión de cambios.
- **Solución:** Extraer por módulos puros y testeables (empezando por: `lib/known-performance-total.js` para `computeKnownPerformanceTotal`, `lib/t212-history-sync.js` para paginación cliente, y `lib/client-storage.js` para persistencia y limpieza de logout) manteniendo compatibilidad sin bundler mediante wrappers `*-browser.js` ya existentes en el proyecto.
- **Archivos afectados:** `app.js`, nuevos módulos en `lib/` + wrappers `*-browser.js`, `sw.js`, `index.html`, tests unitarios.
- **Riesgo:** Medio (acoplamiento con estado global del DOM y aserciones de texto en tests existentes).
- **Dependencias:** Ninguna externa.
- **Tests necesarios:** Tests unitarios directos sobre cada función extraída + actualización controlada de tests de texto en `portfolio-intelligence-ui.test.js` y `calc.test.js`.
- **Criterios de aceptación:** Reducción medible de tamaño de `app.js` sin regresiones en la suite completa ni en el Service Worker.
- **Requiere autorización del propietario:** No para desarrollo en rama Preview; **Sí** para merge/Production.

---

## 6. Mejoras de rendimiento y experiencia de usuario

- **Problema:** En `app.js:10435–10455`, `initGlobe3D()` (Three.js + TopoJSON) se ejecuta antes de lanzar `syncTrading212Account(false)`, retrasando la primera carga de cartera; además `quoteIntervalId` consulta `/api/quote` cada 12 s (56 peticiones observadas en ~10 min en Preview), incluso fuera de horario de mercado.
- **Solución:** (a) Iniciar `syncTrading212Account(false)` en paralelo antes/junto a `initGlobe3D()` (o diferir `initGlobe3D` con `requestIdleCallback`/microtarea tras disparar el fetch de cartera); (b) espaciar el polling de `/api/quote` a 20–30 s o pausarlo cuando `market-hours` indique mercado cerrado; (c) añadir `type="button"` explícito en los 3 botones de cabecera sin atributo en `index.html`.
- **Archivos afectados:** `app.js`, `index.html`, `lib/market-hours.js` (si aplica), tests UI.
- **Riesgo:** Bajo.
- **Dependencias:** Ninguna.
- **Tests necesarios:** Tests de secuencia de arranque, polling de cotizaciones y accesibilidad básica.
- **Criterios de aceptación:** Menor latencia de primer render de cartera, reducción >50% de peticiones redundantes a `/api/quote` y 0 regresiones UI/PWA.
- **Requiere autorización del propietario:** No para rama Preview; **Sí** para Production.

---

## 7. Revisión de estados de conciliación (T-05, `−4,48 EUR` y `reconciliation_status = 'difference'`)

- **Problema:** Siguen abiertos: (a) atribución del residual de `−4,48 EUR` pendiente de `v1_15_t05_anonymized_payload.json` (incluyendo verificar si `fxFeeAccountAmount` o `fill.taxes[]` se solapan con `investments.realizedProfitLoss`/`netValue`); (b) las 2 filas de `portfolio_position_snapshots` en Production (`2026-12-26`/`27`) presentan `reconciliation_status = 'difference'` porque `lib/t212-positions.js` exige `reconciliationDifference === 0` exacto sin banda de redondeo de céntimos.
- **Solución:** Analizar el payload real T-05 cuando lo entregue el propietario; cuantificar cada componente; decidir con evidencia si `fxFeeAccountAmount` se suma o se excluye; evaluar si `lib/t212-positions.js` debe distinguir `matched_within_rounding` (≤ 0,02 EUR) frente a `difference` real sin ocultar la cifra exacta.
- **Archivos afectados:** `lib/performance-ledger.js`, `lib/performance-attribution.js`, `lib/t212-positions.js`, `app.js`, tests financieros.
- **Riesgo:** Alto si se hace sin datos reales (riesgo de doble conteo o maquillaje financiero).
- **Dependencias:** `v1_15_t05_anonymized_payload.json` y varias capturas diarias reales en Production tras desplegar `v1.15.1`.
- **Tests necesarios:** Tests de regresión con cifras anonimizadas reales del payload T-05.
- **Criterios de aceptación:** Cada céntimo del residual explicado documentalmente y conciliación verificable sin forzar ceros.
- **Requiere autorización del propietario:** **Sí** (provisión de datos anonimizados y aprobación de cambios financieros).

---

## 8. Mejoras de observabilidad

- **Problema:** Hoy los endpoints no emiten métricas estructuradas por categoría (tasa de acierto de caché T212, frecuencia de HTTP `429`, duración de queries Neon, motivo de omisión de `dailyPositionsSnapshot`).
- **Solución:** Incorporar telemetría estructurada ligera sin secretos (p. ej. `@vercel/functions` `metric()` o logs JSON estructurados de metadatos técnicos sin importes ni claves).
- **Archivos afectados:** `api/t212.js`, `api/portfolio-intelligence.js`, `api/cron-snapshots.js`, `api/snapshots.js`, `api/position-snapshots.js`.
- **Riesgo:** Bajo (asegurar cero fuga de secretos ni datos financieros en métricas/logs).
- **Dependencias:** `@vercel/functions` (ya instalado `3.13.0`).
- **Tests necesarios:** Verificar que ninguna métrica/log emite tokens, cookies ni saldos.
- **Criterios de aceptación:** Visibilidad de `cache_hit`/`429`/`jitter_ms`/`snapshot_stored` en Vercel Observability.
- **Requiere autorización del propietario:** No para rama Preview; **Sí** para Production.

---

## 9. Reducción de deuda técnica

- **Problema:** (a) Doble redondeo potencial de ±0,01 EUR en `performance-summary.js:345` al sumar `cash.baseTotal` y `lending.baseTotal` ya redondeados; (b) `api/t212.js` usa el endpoint legacy `/equity/portfolio` mientras `api/portfolio-intelligence.js` y `cron-snapshots.js` usan `/equity/positions`; (c) `portfolio_snapshot_account_aliases` carece de índice en `canonical_account_id`; (d) `Browserslist: caniuse-lite is outdated` en `build:css`.
- **Solución:** Sumar totales de intereses sin redondeo intermedio antes de `toFixed(2)`; evaluar convergencia progresiva a `/equity/positions`; añadir índice opcional en migración `002` si crece la tabla; actualizar `caniuse-lite` en un bump de lockfile controlado.
- **Archivos afectados:** `performance-summary.js`, `api/t212.js`, `migrations/`, `package-lock.json`.
- **Riesgo:** Bajo-Medio (verificar contratos de `app.js` si se migra `/equity/portfolio`).
- **Dependencias:** Revisión de contratos frontend.
- **Tests necesarios:** Tests de precisión de redondeo en `performance-summary.test.js` y contratos en `integrations.test.js`.
- **Criterios de aceptación:** Cero regresiones y contratos alineados.
- **Requiere autorización del propietario:** **Sí** para cualquier migración SQL en Neon y para Production.

---

## 10. Mejoras de pruebas de integración y seguridad

- **Problema:** Varios tests validan `app.js` mediante coincidencia de subcadenas (`fs.readFileSync`) y la CI solo ejecuta en `pull_request` hacia `main` y `push` en ramas antiguas.
- **Solución:** Añadir tests de contrato HTTP unificados para todos los endpoints `api/*.js` (verificando sistemáticamente `Cache-Control: private, no-store, max-age=0`, `401` sin sesión, `405` en métodos no permitidos y ausencia de fugas `error.message` en `500`), además de mantener `.github/workflows/tests.yml` alineado con las ramas activas.
- **Archivos afectados:** Nueva suite `tests/api-security-contract.test.js`, `.github/workflows/tests.yml`.
- **Riesgo:** Bajo.
- **Dependencias:** Ninguna.
- **Tests necesarios:** La propia suite de contrato sobre los 11 endpoints en `api/`.
- **Criterios de aceptación:** Cobertura automatizada de las invariantes de seguridad en el 100% de los handlers HTTP.
- **Requiere autorización del propietario:** No para rama Preview; **Sí** para merge/Production.
