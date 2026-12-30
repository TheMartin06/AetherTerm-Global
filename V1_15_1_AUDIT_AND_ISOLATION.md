# AetherTerm GLOBAL v1.15.1 — Auditoría, Estabilización y Propuesta de Aislamiento

Fecha: 2026-12-30  
Rama base intacta (`v1.15`): `feat/v1-15-phase-a` (`e518f90d35392ef02946a2f578e8cb3b9d766d83`)  
Rama `main` / Producción intacta (`v1.14.0`): `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`  
Rama de trabajo: `feat/v1-15-1-phase-a`

---

## 1. Inventario de permisos MCP y conectores

| Servicio / Conector | Transporte / Estado | Enforcement real | Capacidades disponibles | Límites aplicados en v1.15.1 |
|---|---|---|---|---|
| `mcp-server-neon` | HTTP nativo (`mcp_config.json`) | **Servidor** (`readonly=true&secrets=none&projectId=young-cell-15603200`) | 23 herramientas de solo lectura (`projects`, `branches`, `schema`, `querying`) | Solo `SELECT` de diagnóstico/metadatos; cero DDL/DML |
| `vercel-plugin_vercel` | Plugin Vercel | **Política del agente** (el servidor expone herramientas de lectura y escritura) | Lectura (deployments, aliases, dominios, métricas, env con `decrypt: "false"`) y escritura (`create_deployment`, `assign_alias`, etc.) | Sin tocar Production, env vars, dominios, Branch Tracking ni aliases; solo deployment Preview nuevo |
| Git / GitHub | Git CLI local + navegador asistido | Credenciales locales / sesión del propietario | Ramas de desarrollo, commits, push, Draft PR, lectura CI | Sin merge, sin push a `main`, sin reescribir `feat/v1-15-phase-a` |
| Auth0 | Sin MCP conectado | N/A | Auditoría de código y metadatos no secretos | Sin cambios externos |
| Trading 212 | Sin MCP conectado | N/A | Revisión de código y análisis de datos anonimizados | Sin llamadas reales, sin órdenes, sin exportaciones CSV |

> **Nota crítica:** Preview debe tratarse siempre como conectado a **Trading 212 Live** hasta demostrar lo contrario. La ausencia de endpoints de órdenes en el código **no** demuestra que la API Key carezca de permisos de órdenes.

---

## 2. Prioridad P1 — Snapshots diarios de posiciones (`lib/position-snapshots.js`)

### Causa raíz demostrada (Neon Producción, solo lectura)

En `public.portfolio_snapshots` (`br-wandering-cell-bgdkcyyw`), el cron programado de `vercel.json` (`path: "/api/cron-snapshots"`, Hobby plan con jitter de hasta 15 min) registró:

| Fecha (`Europe/Madrid`) | `bucket_at` (Madrid) | `captured_at` (Madrid) | Retraso | `portfolio_position_snapshots` |
|---|---|---|---|---|
| Sáb `2026-12-26` | `22:00:00` | `22:00:12.255` | `+12 s` | Guardado (`30` pos., `complete`) |
| Dom `2026-12-27` | `22:00:00` | `22:00:12.262` | `+12 s` | Guardado (`30` pos., `complete`) |
| Lun `2026-12-28` | `23:45:00` | `23:54:45.207` | `+9 m 45 s` | **Ausente** |
| Mar `2026-12-29` | `23:45:00` | `23:57:24.167` | `+12 m 24 s` | **Ausente** |
| Mié `2026-12-30` (parcial) | `21:00`..`22:15` | `:04:59`..`:19:59` | `+4 m 59 s` | Pendiente de ejecución `23:45` |

La función `isDailyPositionSnapshotSlot` exigía igualdad estricta de minuto (`minute === 45`, `30` o `0`). Cuando una invocación `path`-target de Vercel Hobby llegaba con jitter y sin `ce-vsscheduledat`, `scheduledAt` caía en `nowDate` (`23:54` / `23:57`), perdía la coincidencia exacta y omitía la captura diaria de posiciones.

### Solución aplicada en v1.15.1

En `lib/position-snapshots.js`, cada franja EOD acepta su ventana acotada de jitter de 15 min dentro del mismo día calendario `Europe/Madrid`:

- **Fines de semana (`weekend_2h`):** `22:00:00` – `22:15:59` (`parts.hour === 22 && parts.minute >= 0 && parts.minute <= 15`), alineada con `shouldRunNow` en `api/cron-snapshots.js`.
- **Laborables `intraday_30m`:** `23:30:00` – `23:44:59` (`parts.hour === 23 && parts.minute >= 30 && parts.minute < 45`), sin solapar `23:45`.
- **Laborables `weekday_15m` (por defecto):** `23:45:00` – `23:59:59` (`parts.hour === 23 && parts.minute >= 45 && parts.minute <= 59`), sin invadir `00:00` del día siguiente.

La idempotencia sigue garantizada por `UNIQUE (account_id, snapshot_date)` + `ON CONFLICT (account_id, snapshot_date)` con prioridad `complete > partial > error` y `hasCompleteDailySnapshotAtOrAfter(...)` antes de consultar `/equity/positions`.

> **Observación adicional de metadatos (sin importes):** las 2 filas existentes en Producción (`2026-12-26` y `2026-12-27`, `30` posiciones) tienen `reconciliation_status = 'difference'`. Queda anotado como señal útil para contrastar junto con T-05 (p. ej., diferencias de valoración entre `/account/summary` y la suma de `/equity/positions`).

---

## 3. Prioridad P1 — T-05 (`v3.2.1`) y residual `−4,48 EUR`

### Estado actual (HECHO)

- El archivo `t212_t05_diagnostic_extractor_v3_2_1.mjs` **no está presente** en el worktree local ni en `Downloads` (se encontraba únicamente en la VM remota anterior).
- En la referencia `dev37`, el subtotal de componentes conocidos (`+260,16 EUR`) frente a la rentabilidad independiente de cuenta (`+255,68 EUR`) arroja un residual de **`−4,48 EUR`**, manteniendo el estado `Parcial`.
- **Hallazgo de código relevante en `v1.15` (HIPÓTESIS a verificar con T-05, NO corregida a ciegas):**
  - `lib/performance-ledger.js` calcula por separado:
    - `executionTaxAccountAmount` (impuestos en `fill.walletImpact.taxes[]`, deduplicados frente a filas `FEE` coincidentes).
    - `fxFeeAccountAmount` (`reconciledFxFeeCount`, filas `FEE` conciliadas como comisiones FX).
  - `app.js` (líneas `3255–3265`) suma `apiRealized + apiUnrealized + divVal + interestVal + executionTaxAccountAmount`, pero **no** suma `fxFeeAccountAmount` para evitar un posible doble conteo si Trading 212 ya lo deduce de `netValue` / `realizedProfitLoss`.
- **No se ha modificado ningún cálculo ni se ha forzado el residual a cero.**

### Factores candidatos que T-05 `v3.2.1` debe cuantificar

1. Comisiones de conversión FX (`fxFeeAccountAmount`) — confirmar si están incluidas o no en `fill.walletImpact.realizedProfitLoss` / `netValue`.
2. Impuestos de ejecución en divisa extranjera (`executionTaxForeignCount`) o incompletos (`executionTaxMissingCount`).
3. Filas `FEE` no conciliadas (`unreconciledFeeCount`) o ambiguas (`ambiguousFeeCount`).
4. Ajustes fiscales / distribuciones `RETURN_OF_CAPITAL` o `TAX_ADJUSTMENT` y dividendos sin conversión verificada.
5. Redondeos acumulados y diferencias temporales entre `/account/summary`, `/equity/positions` y `/equity/history/*`.
6. Conceptos no expuestos por la API pública de Trading 212 (contraste con CSV oficial).

### Procedimiento seguro para el propietario (sin exponer credenciales)

1. Obtener los CSV oficiales de historial de Trading 212 (mismo rango histórico de la cuenta).
2. Recuperar o copiar `t212_t05_diagnostic_extractor_v3_2_1.mjs` en un directorio local privado fuera de Git.
3. Usar una API Key de **solo lectura** (*Account data* + *History*, **sin** *Orders*).
4. En una terminal temporal (PowerShell o bash), definir las variables solo en memoria de esa sesión (`T212_ENV`, `T212_API_KEY`, `T212_API_SECRET`), ejecutar el extractor pasando únicamente `--csv` y `--out v1_15_t05_anonymized_payload.json` (el script escribe con permisos restringidos y ejecuta `assertNoLeaks` antes de guardar) y eliminar las variables al terminar.
5. Compartir **únicamente** `v1_15_t05_anonymized_payload.json` (nunca los CSV originales, claves ni secretos).

---

## 4. Prioridad P1 — Propuesta de aislamiento Auth0 y Trading 212

*Propuesta técnica de solo lectura. No se ha modificado ninguna configuración externa.*

### Situación verificada (metadatos sin descifrar)

- `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_ALLOWED_EMAIL` y `GEMINI_API_KEY` son registros compartidos (`target: ["production", "preview"]`) en Vercel.
- `T212_API_KEY` y `T212_API_SECRET` tienen registros separados por entorno, pero con `createdAt` idénticos al milisegundo (`2026-12-17T12:07:08.795Z` y `12:07:50.909Z`), lo que sugiere fuertemente (inferencia, no verificada sin descifrar) que comparten la misma clave Live.
- `DATABASE_URL` apunta a ramas Neon separadas (`production`: `br-wandering-cell-bgdkcyyw`; `preview`: `br-steep-unit-bgmw9ht6`).
- `AUTH_SESSION_SECRET` y `AUTH0_BASE_URL` ya están separados; las cookies usan prefijo `__Host-` (host-only).

### Plan de aislamiento sin afectar a Producción (requiere autorización expresa)

1. **Auth0 — Aplicación dedicada para Preview:**
   - En el mismo tenant Auth0 (o tenant dedicado `dev/preview` para aislamiento total de usuarios/logs), crear una nueva *Regular Web Application*: `AetherTerm-Global-Preview`.
   - Configurar exclusivamente:
     - Allowed Callback URLs: `https://aetherterm-global-preview.vercel.app/api/auth/callback`
     - Allowed Logout URLs: `https://aetherterm-global-preview.vercel.app/logged-out.html`
     - Allowed Web Origins: `https://aetherterm-global-preview.vercel.app`
   - Restringir `AUTH0_CLIENT_ID` y `AUTH0_CLIENT_SECRET` en Vercel por entorno (uno para `production`, otro para `preview`), y retirar la URL de Preview de la aplicación Auth0 de Producción.
   - Mantener `AUTH_SESSION_SECRET` distinto por entorno y verificar login/callback/logout en Preview antes de revocar la URL antigua.
2. **Trading 212 — Clave exclusiva de solo lectura para Preview:**
   - Verificar manualmente en el panel de Trading 212 los permisos exactos de la clave actual (*Orders* desactivado, solo *Account data* y *History*).
   - Si se desea mantener datos reales en Preview, generar una **segunda API Key solo lectura** dedicada a Preview (con menor superficie y rotación/revocación independiente) y cargarla exclusivamente en `Preview` (`T212_API_KEY` / `T212_API_SECRET`).
   - Alternativa más estricta cuando no se necesiten datos reales: `T212_ENV=demo` con credenciales Demo.
3. **Gemini — Cuota independiente (opcional, P2):**
   - Evaluar una `GEMINI_API_KEY` separada para Preview para aislar límites de cuota y facturación.

---

## 5. Prioridad P2 — Higiene Vercel detectada (solo lectura, sin cambios)

- **`aetherterm-global-preview.vercel.app`** (proyecto `prj_LSR4TxjYW3qLqlxTnzOxZyTxK7Qc`): mantiene `gitBranch: "chatgpt/v1-12-free-position-parser"` en la configuración de dominio de proyecto. Al autorizarlo, conviene limpiarlo o alinearlo con la estrategia de Preview.
- **Preview Branch Tracking:** desactivado en Vercel Project Settings, por lo que los pushes a ramas de desarrollo no reasignan automáticamente el alias Preview (los deployments deben dispararse explícitamente o reactivar el tracking).
- **Alias demo heredado:** `aetherterm-global-git-demo-full-app-public-aether-term-global.vercel.app` mantiene `alias-protection-override: "*"` (mitigado por fixtures demo y `requireOwnerSession` en API). Conviene valorar su retirada o protección en una limpieza posterior de Vercel.
- **Workflow CI (`.github/workflows/tests.yml`):** en `pull_request` se dispara únicamente hacia `main`, y en `push` solo lista `main` y ramas antiguas (`chatgpt/v1-11-stabilization`, `chatgpt/v1-12-free-position-parser`). Se mantiene sin alterar en este cambio mínimo.

---

## 6. Cambios P2 aplicados en código en v1.15.1

- `lib/auth-routes.js`: unificado `Cache-Control: private, no-store, max-age=0` en `loginHandler`, `callbackHandler` y `logoutHandler` (eliminadas sobrescrituras redundantes por `no-store`; `middleware.js` no se toca para respetar `v1-15-rc1-fixes.test.js`).
- `.gitattributes`: añadido `* text=auto eol=lf` y reglas binarias para reproducibilidad entre Windows y Linux CI.
- `dashboard-coverage-summary.test.js`, `portfolio-intelligence-ui.test.js` y `tests/t212-history-dedup.test.js`: normalización `.replace(/\r\n/g, "\n")` al leer archivos fuente para evitar fallos en clones Windows con `core.autocrlf=true`.
- `README.md`: actualizado estado de `v1.15.0-rc1` (Preview / PR Draft `#7`, preservando la cadena literal exigida por los tests) y añadida entrada de `v1.15.1`.
