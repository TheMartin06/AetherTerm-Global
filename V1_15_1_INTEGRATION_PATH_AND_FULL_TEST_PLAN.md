# AetherTerm GLOBAL v1.15.1 — Integration Path & Full Test Plan

- **Fecha:** 2026-12-31
- **Rama actual:** `feat/v1-15-1-phase-a` (local `fa932cd`, remoto `a200f7c`, sin nuevos pushes)
- **Estado:** **NO fusionado** · **`main` intacta (`eeca991`)** · **Production intacta (`dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`)**
- **T-05:** **`PARCIAL`** (`−0,27 EUR`, fórmula `computeKnownPerformanceTotal` intacta)

---

## 1. Estado real de Git y PRs (re-verificado)

| Elemento | Rama / Ref | HEAD | Estado | Checks / Conflictos |
| --- | --- | --- | --- | --- |
| `main` / `origin/main` | `main` | `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe` | Intacta (`v1.14.0`) | Sin reglas de protección ni rulesets |
| [PR #7](https://github.com/TheMartin06/AetherTerm-Global/pull/7) | `feat/v1-15-phase-a` → `main` | `e518f90` (`6` commits) | Open / **Draft** | `3/3` checks OK · Sin conflictos |
| [PR #8](https://github.com/TheMartin06/AetherTerm-Global/pull/8) | `feat/v1-15-1-phase-a` → `main` | `a200f7c` (`22` commits) | Open / **Ready for review** | CI `#2242` PASS (`681/681`) · Sin conflictos |
| Ancestría | `eeca991 ⊂ e518f90 ⊂ a200f7c` | `MAIN_IN_PR7=0`, `PR7_IN_PR8=0` | Subconjunto estricto | 1 solo *merge commit* de `#8` integra todo |

---

## 2. Investigación de alternativas de integración (sin desplegar Production)

Consultada la documentación oficial de Vercel (`git-configuration`, `project-settings`, `vercel-json`). **Ninguna alternativa se ha aplicado todavía.**

| Alternativa | Funcionamiento | Riesgos | Efecto Preview / Production | Requisitos / Permisos | Reversión | Recomendación |
| --- | --- | --- | --- | --- | --- | :---: |
| **A. `git.deploymentEnabled: { "main": false }` en `vercel.json`** | Configura explícitamente en el commit de merge que los pushes a `main` no creen deployment en Vercel ([docs oficiales](https://vercel.com/docs/project-configuration/git-configuration)). | Si se olvida revertirlo después, futuros merges a `main` tampoco desplegarán. No impide despliegues manuales vía CLI (`vercel --prod`). | **Preview:** sin cambio (ramas no listadas valen `true`; *Branch Tracking* sigue `Disabled`). **Production:** `0` deployments automáticos al fusionar. | Editar `vercel.json` en `feat/v1-15-1-phase-a`, push, merge PR `#8`. | Revertir la clave en un commit posterior de release. | **2.ª opción (útil si necesitas fusionar `main` antes del día de despliegue)** |
| **B. *Custom Ignored Build Step* / `ignoreCommand`** | Script que devuelve `exit 0` cuando `VERCEL_ENV === "production"` (cancela build) y `exit 1` en otros entornos ([docs oficiales](https://vercel.com/docs/project-configuration/project-settings)). | Crea un registro `CANCELED` en Vercel por cada push a `main` (más ruido que A) y si cambia `ignoreCommand` afecta a todos los builds. | **Preview:** sin cambio. **Production:** build cancelado antes de desplegar. | Ajustar *Project Settings* en Vercel o `ignoreCommand` en `vercel.json`. | Quitar comando/propiedad. | Inferior a A |
| **C. Cambiar temporalmente *Production Branch* en Vercel** | Apuntar *Production Branch* a una rama congelada (`release/v1.14.0` en `eeca991`) mientras se fusiona `main`. | Modifica configuración directa de Production en Vercel; alto riesgo humano si se olvida restaurar a `main`. | **Preview:** sin cambio. **Production:** sigue atada a `eeca991`. | Permisos Admin en Vercel Settings + nueva rama en GitHub. | Volver a seleccionar `main`. | No recomendada |
| **D. Rama de integración `release/v1.15.1` (sin tocar `main`)** | Integrar PR `#8` / preparar release en una rama intermedia distinta de `main`, manteniendo `main` congelada en `eeca991`. | `main` no refleja todavía `v1.15.1` hasta la ventana de release. | **Preview:** desplegable explícitamente desde CLI/API si se autoriza. **Production:** **0 cambios, 0 riesgo.** | Solo GitHub (crear rama); cero cambios en Vercel ni `vercel.json`. | Merge final de `release/v1.15.1` → `main` al autorizar Production. | **1.ª opción (si no urge actualizar `main` hoy)** |
| **E. Merge directo en ventana de despliegue autorizada** | Fusionar PR `#8` con *Create a merge commit* directamente cuando el propietario autorice `v1.15.1` en Production. | Despliega Production inmediatamente. | **Production:** se actualiza a `v1.15.1`; rollback inmediato hacia `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`. | Autorización expresa de Production. | Instant Rollback en Vercel o `git revert -m 1`. | **Recomendada para el paso final a Production** |

> **Nota sobre protección de `main`:** actualmente `main` no tiene reglas de protección ni rulesets. En cualquier alternativa conviene activar en GitHub una regla que exija el check `Tests / node-tests` antes de fusionar.

---

## 3. Riesgos y recomendación técnica

- **Riesgo de aplicar A (`git.deploymentEnabled.main: false`):** requiere modificar `vercel.json` (un archivo de configuración de despliegue) y luego recordar quitarlo para activar el despliegue de Production. Sin embargo, **es la única vía oficial soportada por Vercel para fusionar en `main` hoy sin crear un deployment de Production y sin tocar la UI de Vercel**.
- **Recomendación:**
  1. Si el objetivo es **seguir probando en profundidad antes de tocar Production**: usa **D** (`release/v1.15.1`) o mantén PR `#8` abierto sin tocar `main` ni `vercel.json`.
  2. Si el objetivo es **dejar `main` ya fusionada hoy sin desplegar Production**: autoriza expresamente un commit mínimo añadiendo `"git": { "deploymentEnabled": { "main": false } }` en `vercel.json` (verificado por tests antes de fusionar PR `#8`).
  3. Cuando estés listo para publicar `v1.15.1`: **E** (*Create a merge commit* de PR `#8` → `main`, dejando PR `#7` reconocido como incluido en `#8`, sin borrar ramas).

---

## 4. Inventario de pruebas existentes (`46` archivos, `681` tests)

- **UI / Gráficos / Navegación (`11`):** `allocation-donut.test.js`, `backup-coverage.test.js`, `backup-import.test.js`, `dashboard-coverage-summary.test.js`, `dashboard-data-status.test.js`, `news-coverage.test.js`, `news-globe-coverage.test.js`, `portfolio-intelligence-ui.test.js`, `t212-exports-ui.test.js`, `tests/evolution-period-controls.test.js`, `tests/snapshot-client-pagination.test.js`.
- **Motor financiero y atribución (`13`):** `calc.test.js`, `dividend-history.test.js`, `modified-dietz.test.js`, `performance-attribution.test.js`, `performance-ledger.test.js`, `performance-reconciliation.test.js`, `performance-summary.test.js`, `portfolio-analytics.test.js`, `t212-positions.test.js`, `tests/portfolio-intelligence-summary.test.js`, `tests/t05-residual-diagnostics.test.js`, `tests/t212-currency-mapping.test.js`, `tests/t212-history-dedup.test.js`, `transaction-audit.test.js`, `xirr.test.js` (`15` archivos en total).
- **APIs, snapshots y cron (`13`):** `api-quote-currency.test.js`, `api-quote-handler.test.js`, `cron-position-snapshots.integration.test.js`, `cron-position-snapshots.test.js`, `integrations.test.js`, `lib/ecb-fx.test.js`, `market-hours.test.js`, `portfolio-intelligence-api.test.js`, `portfolio-snapshots-api.test.js`, `position-snapshot-api.test.js`, `position-snapshot-comparison.test.js`, `position-snapshots.test.js`, `position-snapshot-trend.test.js`, `snapshots-method-guard.test.js`, `t212-exports.test.js`, `t212-instrument-metadata.test.js`.
- **Seguridad y regresiones (`4`):** `auth.test.js`, `preview-live-safeguards.test.js`, `security-config.test.js`, `v1-15-rc1-fixes.test.js`.
- **E2E navegador (Playwright):** **`0` pruebas existentes**. Playwright no está instalado (`node_modules/playwright` ausente, CLI global ausente), aunque **Google Chrome sí está instalado** en `C:\Program Files\Google\Chrome\Application\chrome.exe`.

---

## 5. Batería integral de pruebas propuesta (clasificada por estado)

| Bloque | Casos clave | Estado |
| --- | --- | :---: |
| **A. Frontend y UX** | Carga de `index.html`, ausencia de IDs duplicados, presencia de assets locales/SW, versiones `1.15.1` consistentes, estados vacío/parcial/error, persistencia localStorage. | **Estático: EJECUTADO** · **Interactivo con datos sintéticos: PREPARADO** |
| **B. Playwright E2E** | Navegación entre pestañas (`Gráfico`, `Noticias`, `Mapa 3D`, `Cartera`, `Análisis`, `Rendimiento`), filtros/ordenaciones, modales, estados de error con `page.route()` sintético, capturas en escritorio (`1440×900`), tablet (`768×1024`) y móvil (`390×844`). | **PREPARADO** *(requiere instalar `playwright-core` en carpeta scratch aislada sin tocar `package.json`)* |
| **B2. Playwright Auth0 real** | Login/callback/logout interactivo real en Preview. | **NO REALIZABLE sin humano** *(Auth0 bloqueado a automatización)* |
| **C. API y Backend** | `middleware` `302 + no-store`, fail-closed `503` sin Auth0, `401` sin sesión, `405` método inválido, skip cron en Preview, caché/cooldown/429/backoff, saneamiento `500`, timeouts upstream. | **EJECUTADO (local sintético + suite `681`)** |
| **D. Motor financiero** | `GBp/GBX/GBP`, `fill.taxes[]`, dividendos, intereses BCE estimados, depósitos/transferencias/retiradas, XIRR `C1–C5`/`D-01..D-04`, Modified Dietz, T-05 sintético (`7` tests) y conciliación real V7–V11 (`PARCIAL −0,27 EUR`). | **EJECUTADO** |
| **E. Seguridad y aislamiento** | `0` handlers inline (`onclick=...`), `6` cabeceras HTTP en `vercel.json`, CSP Report-Only, CSRF `POST` logout, `Origin`, `ALLOW_PREVIEW_CRON`/`ALLOW_PREVIEW_T212_EXPORTS` ausentes, `0` vulnerabilidades `npm audit`. | **EJECUTADO** |
| **F. Rendimiento y estabilidad** | Tiempos de carga bajo throttling `3G`/CPU `4x`, conteo de peticiones duplicadas, recuperación ante timeouts/`502`/`429` simulados, consola limpia en navegador. | **PREPARADO** *(requiere runner Playwright en scratch)* |
| **G. Pruebas sobre T212 Live / Neon escritura** | Pruebas de estrés Live, exportación CSV real, escritura en Neon. | **NO REALIZABLE (prohibido por restricciones)** |

---

## 6. Pruebas ejecutadas en esta sesión y resultados

1. **Suite completa `node --test` (CI `#2242` sobre `a200f7c`, y local sobre `311c337`):** **`681 / 681 PASS`** (`77` suites, `0` fail, `0` skipped).
2. **Sintaxis `node --check`:** **`91 / 91 PASS`**.
3. **Build reproducible `npm run build:css`:** **PASS** (SHA-256 `9352AD37477AFA0C4E56FCD51B921B022D2CDF1F1D9CCA619D8D2AA69AAB7F49`).
4. **Auditoría `npm audit --audit-level=high`:** **`0 vulnerabilities`**.
5. **Auditoría estática DOM / Assets / SW / CSP (sobre `fa932cd`):** **PASS**
   - `342` IDs HTML, **`0` duplicados**.
   - `16` assets locales HTML, **`0` ausentes**.
   - **`0` handlers inline** (`on*=`).
   - `30` assets precacheados en `sw.js`, **`0` ausentes**.
   - Versiones: `htmlVersions = ["1.15.1"]`, `swVersions = ["1.15.1"]`.
   - `6` cabeceras de seguridad presentes en `vercel.json` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, `Content-Security-Policy-Report-Only`).
6. **Smoke tests sintéticos runtime (`7 / 7 PASS`):**
   - `SMOKE-01`: `middleware` redirige `GET /` sin sesión → `302 /api/auth/login` con `Cache-Control: no-store`. (**PASS**)
   - `SMOKE-02`: `cron-snapshots` en `VERCEL_ENV=preview` sin `ALLOW_PREVIEW_CRON` → `200 { skipped: true }` con `private, no-store`. (**PASS**)
   - `SMOKE-03a`: `/api/snapshots` sin config Auth0 → fail-closed **`503`** con `private, no-store`. (**PASS**)
   - `SMOKE-03b`: `/api/snapshots` con config Auth0 sin cookie → **`401`** con `private, no-store`. (**PASS**)
   - `SMOKE-04`: `/api/t212` sin cookie → **`401`** con `private, no-store`. (**PASS**)
   - `SMOKE-05`: `/api/snapshots` `PUT` → **`401`/`405`** con `private, no-store`. (**PASS**)
   - `SMOKE-06`: servidor HTTP local sirve `index.html` (`v1.15.1`), `sw.js` (`aetherterm-v1.15.1`) y `tailwind.css` (`200`). (**PASS**)

---

## 7. Incidencias encontradas y gravedad

- **BLOQUEANTE (integración sin deploy):** *Production Branch Tracking* en `main` despliega automáticamente Production sin interruptor en Vercel UI.
- **MEDIA (gobernanza GitHub):** `main` no tiene reglas de protección ni checks obligatorios configurados.
- **BAJA (cobertura E2E):** no existe runner Playwright instalado en el repositorio (aunque Chrome está disponible localmente).
- **BAJA (UI / T-05):** `app.js:3275` sigue mostrando `84` comisiones BCE estimadas en el texto del subtotal aunque `fxFeeAccountAmount` no entra en la suma; T-05 sigue `PARCIAL` (`−0,27 EUR`).
- **INFORMATIVA (Preview):** `aetherterm-global-preview.vercel.app` sigue en `f0085b5` (`Branch Tracking: Disabled`).

---

## 8. Correcciones realizadas

**Ninguna modificación de código ni de configuración.** Todos los checks estáticos, unitarios, de integración y smoke tests pasaron sin encontrar fallos reproducibles.

---

## 9. Evidencias y comandos reproducibles

- CI remoto PR `#8` (`a200f7c`): [run 52948373470 / job 163931586377](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52948373470/job/163931586377) (`681/681 PASS`).
- Comandos reproducibles en copia local:
  - `node --test`
  - `npm run build:css && git diff --exit-code -- tailwind.css`
  - `npm audit --audit-level=high`
  - `git merge-base --is-ancestor e518f90 a200f7c`
- Script futuro recomendado de Playwright (en carpeta aislada fuera de `package.json`, usando Chrome existente + `page.route()` con fixtures sintéticos).

---

## 10. Riesgos pendientes

1. Auto-despliegue de `main` a Production (hasta elegir Alternativa A, D o E).
2. Ausencia de protección de rama en `main`.
3. Falta de pruebas E2E Playwright en navegador real (escritorio/tablet/móvil con datos sintéticos).
4. T-05 `PARCIAL` (`−0,27 EUR`) y aislamiento de infraestructura planificado en `V1_15_2_TECHNICAL_ROADMAP.md`.

---

## 11. Próximos pasos y autorizaciones necesarias

El propietario debe elegir **una** de estas autorizaciones:

1. **Opción 1 (sin tocar Production hoy — Alternativa D):** autorizar crear `release/v1.15.1` desde `a200f7c` y preparar/ejecutar allí la batería Playwright sintética en scratch (sin tocar `main` ni `vercel.json`).
2. **Opción 2 (fusionar `main` hoy sin desplegar Production — Alternativa A):** autorizar añadir `"git": { "deploymentEnabled": { "main": false } }` en `vercel.json`, validar CI y fusionar PR `#8` (*merge commit*) sabiendo que habrá que retirar esa clave al publicar Production.
3. **Opción 3 (publicar `v1.15.1` en Production — Alternativa E):** autorizar expresamente el *merge commit* de PR `#8` en `main` aceptando el despliegue automático a `aetherterm-global.vercel.app` (con rollback hacia `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`).

*Criterio de parada cumplido: PR `#7` y `#8` siguen abiertos sin fusionar, `main` intacta en `eeca991`, Production intacta y cero cambios de configuración.*
