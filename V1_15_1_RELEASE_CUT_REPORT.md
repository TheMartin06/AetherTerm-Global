# AetherTerm GLOBAL v1.15.1 — Release Cut Report

- **Fecha:** 2026-12-31
- **Rama:** `feat/v1-15-1-phase-a`
- **Veredicto final:** **`READY FOR MERGE`** *(pendiente exclusivamente de la decisión y ejecución del merge por parte del propietario; no fusionado ni desplegado a Production)*

---

## 1. HEAD anterior y nuevo

- **HEAD remoto anterior (`origin/feat/v1-15-1-phase-a`):** `1ab551aee2e7979257a19c76fc600f2e02232a5e`
- **HEAD local anterior:** `9f4e6695cb053250a656318605a4700cc11fdd5e` (`docs(v1.15.1): add final release readiness report and record T-05 V11 closure`)
- **Commit del release cut (subido a `origin` y verificado por CI):** **`311c33769d84c467e639a00635319c78d811d180`** (`chore(release): cut v1.15.1 version identifiers and add CHANGELOG`)
- **Rama `main` (intacta):** `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`
- **Rama `feat/v1-15-phase-a` / PR `#7` (intacta):** `e518f90d35392ef02946a2f578e8cb3b9d766d83`

## 2. Cambios realizados (10 archivos, `+67 / −32`)

- `index.html`: actualizado `<title>`, badge de cabecera, entrada superior del historial de versiones (`v1.15.1 · Estabilización y seguridad`) y query strings `?v=1.15.1`.
- `sw.js`: `CACHE_NAME` elevado de `"aetherterm-v1.15-rc1"` a **`"aetherterm-v1.15.1"`** (invalida automáticamente la caché previa en `activate`) y URLs precacheadas alineadas a `?v=1.15.1`.
- `CHANGELOG.md`: creado con resumen breve y verificable de `v1.15.1`, base `v1.15.0-rc1`, `v1.14.0` y limitaciones conocidas (sin inventar funcionalidades).
- `README.md`: actualizada la entrada de `v1.15.1` (preservando `v1.15.0-rc1` como registro histórico).
- Tests de identidad de versión y caché SW actualizados sin tocar lógica funcional: `calc.test.js`, `auth.test.js`, `performance-summary.test.js`, `portfolio-intelligence-ui.test.js`, `security-config.test.js` y `t212-exports-ui.test.js`.
- `package.json`: **sin cambios** (no existe dependencia técnica de un campo `version`).
- Motor financiero, autenticación, cron, polling y exportaciones CSV: **sin cambios**.

## 3. Identificación final de versión

- **UI (`index.html`):** `v1.15.1`
- **Service Worker (`sw.js`):** `CACHE_NAME = "aetherterm-v1.15.1"`
- **Scripts con cache-busting:** `t212-export-browser.js?v=1.15.1`, `app.js?v=1.15.1`
- **Suite histórica `v1-15-rc1-fixes.test.js` y notas históricas:** preservadas.

## 4. `CHANGELOG.md` creado

- Ubicación: `./CHANGELOG.md`
- Cubre: mejoras de `v1.15.0-rc1`, correcciones de `v1.15.1`, cambios de seguridad, integración con Trading 212, snapshots y cron, y limitaciones conocidas (T-05 `PARCIAL −0,27 EUR`, etiqueta textual de `84` comisiones BCE en `app.js:3275`, y roadmap `v1.15.2`).

## 5. Tests y auditorías ejecutados (copia aislada LF)

- **`node --check`:** **`91/91` PASS** (`fail=0`).
- **`node --test` (tras actualizar regex de versión):** **`681/681` PASS**, `77` suites, `0` fallos, `0` omitidos (`duration_ms 2127`).
- **`npm run build:css`:** **PASS** (Tailwind reproducible, SHA-256 `9352AD37477AFA0C4E56FCD51B921B022D2CDF1F1D9CCA619D8D2AA69AAB7F49`, idéntico al worktree).
- **`npm audit --audit-level=high`:** **`0 vulnerabilities`**.
- **`git diff --check`:** **PASS** (cero errores de whitespace en el commit).
- **Verificación de salvaguardas Preview:** `cron-snapshots.js:321` (`ALLOW_PREVIEW_CRON`), `t212.js:1044` (`ALLOW_PREVIEW_T212_EXPORTS`) y `app.js:14,10468,10500` (`isPreviewDeployment()`) intactos; variables opt-in ausentes en Vercel.

## 6. Resultado de CI (`311c337`)

- **Workflow `#2241` — `Tests / node-tests`:** **`Success`** (`14s` job / `22s` total).
- **Run:** [52946959238](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52946959238)
- **Job:** [163926823037](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52946959238/job/163926823037?pr=8)
- **Resultado:** `681` tests, `77` suites, `681` pass, `0` fail, `0` skipped.

## 7. Estado de Preview y comprobaciones del propietario

- **Alias canónico:** `https://aetherterm-global-preview.vercel.app/` → `dpl_htdhCnbjDy5syiQXRWfu9CvxLWjq` (`READY`, `f0085b5`, ya que Preview Branch Tracking está desactivado en Vercel; no se han modificado aliases ni dominios).
- **Comprobaciones manuales confirmadas por el propietario en Preview:**
  1. Enfriamiento de `Actualizar` de 5 segundos.
  2. Cierre de sesión y redirección a `/logged-out.html`.
  3. Invalidación de `/api/auth/session`.
  4. Limpieza de `localStorage`.
  5. Permiso `Orders` desactivado en la API Key de Trading 212.

## 8. Estado del PR `#8`

- **URL:** [PR #8](https://github.com/TheMartin06/AetherTerm-Global/pull/8)
- **Estado:** **`Open` · `Ready for review`** (pasado de *Draft* tras verificarse CI verde).
- **Base ← Head:** `main` ← `feat/v1-15-1-phase-a` (`21` commits, HEAD `311c337`).
- **Conflictos:** ninguno (`No conflicts with base branch`).
- **Descripción:** actualizada con la sección *Release cut v1.15.1 (`311c337`)*.
- **Merge:** **no ejecutado** (reservado al propietario).

## 9. Estado de T-05

- **Estado:** **`PARCIAL`** (investigación activa cerrada en V11; documentado como limitación conocida).
- **Cifras conservadas:** efectivo `EUR` corroborado **`1,47 EUR`**, coste base abierto **`1.611,80 EUR`**, diferencia de definición de depósitos netos web/API **`1,77 EUR`**, residual pendiente **`−0,27 EUR`** (reducido desde `−4,48 EUR` en `dev37` al incorporar `executionTaxAccountAmount = −4,22 EUR`).
- **Fórmula financiera:** `computeKnownPerformanceTotal` intacta; `fxConversionFeeAccountAmount` (`−0,9129 EUR`) excluido.

## 10. Confirmación sobre Production

- **Deployment Production activo:** `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi` (`READY`, `main` = `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`, `isRollbackCandidate: true`).
- No se ha hecho merge, ni desplegado Production, ni modificado variables, dominios, aliases, schedules, Auth0 o Trading 212.

## 11. Riesgos y limitaciones conocidas

1. **T-05 (`−0,27 EUR`, `PARCIAL`):** no bloquea el release; se mantiene transparente y con fórmula intacta.
2. **Etiqueta UI menor (`app.js:3275`):** menciona `84` comisiones BCE estimadas en el detalle del subtotal aunque `fxFeeAccountAmount` no forma parte de esa suma (`v1.15.2`).
3. **Preview alias:** al estar desactivado *Preview Branch Tracking*, `aetherterm-global-preview.vercel.app` sigue apuntando a `f0085b5` (idéntico runtime salvo las etiquetas `v1.15.1` de `index.html`/`sw.js` del commit `311c337`).
4. **Aislamiento de infraestructura (`v1.15.2`):** Auth0 app dedicada para Preview, API Key T212 solo lectura dedicada para Preview, limpieza de `gitBranch`/alias demo en Vercel y migración de `crons` a `schedule/v1beta`.

---

## Veredicto final

> **`READY FOR MERGE`** — Esperando la decisión y autorización del propietario para fusionar PR `#8` en `main` y verificar el despliegue resultante en Production (rollback disponible hacia `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`).
