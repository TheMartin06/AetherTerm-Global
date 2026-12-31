# AetherTerm GLOBAL v1.15.1 — Integration and Deployment Readiness

- **Fecha:** 2026-12-31
- **Repositorio:** `TheMartin06/AetherTerm-Global`
- **Veredicto final:** **`INTEGRATION BLOCKED`** *(bloqueo de seguridad deliberado: fusionar en `main` dispararía un despliegue automático de Production en Vercel, prohibido sin autorización expresa)*

> **Motivo exacto del bloqueo:** En Vercel (`Settings → Environments → Production`), el seguimiento de la rama **`main`** está **activo sin interruptor de desactivación** (*"Every commit pushed to the `main` branch will create a Production Deployment."*) y **Auto-assign Custom Production Domains** está **`Enabled`** (`aetherterm-global.vercel.app`). Además, `vercel.json` no define `git.deploymentEnabled.main: false`. Por tanto, **fusionar PR `#7` o PR `#8` en `main` desplegaría y promocionaría Production automáticamente**, contraviniendo el límite absoluto de la fase actual.

---

## 1. Estado inicial de Git y protección de ramas

| Referencia | Commit SHA | Estado |
| --- | --- | --- |
| `main` / `origin/main` | `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe` | Intacta (`v1.14.0`) |
| `feat/v1-15-phase-a` / `origin` (PR `#7`) | `e518f90d35392ef02946a2f578e8cb3b9d766d83` | Intacta (`6` commits sobre `eeca991`) |
| `feat/v1-15-1-phase-a` (previo a push de `a200f7c`) | `origin`: `311c337` · local: `a200f7c` | `a200f7c` verificado (`V1_15_1_RELEASE_CUT_REPORT.md`, `0` fugas PII) y **subido a `origin`** |

- **Protección de ramas en GitHub:**
  - `/settings/branches`: sin reglas clásicas de protección.
  - `/settings/rules`: sin rulesets.
  - Estrategias habilitadas: *Merge commit*, *Squash* y *Rebase* (sin auto-merge ni borrado automático de ramas).
- **Nota de seguridad (recomendación para `v1.15.2`):** configurar protección básica en `main` (checks obligatorios `Tests / node-tests`).

## 2. Relación exacta y orden correcto de PR `#7` y PR `#8`

Verificado mediante `git merge-base --is-ancestor`:

- `eeca991` (`main`) es ancestro de `e518f90` (PR `#7`): **`YES`**.
- `e518f90` (PR `#7`) es ancestro de `a200f7c` (PR `#8`): **`YES`**.
- **Conclusión:** **PR `#7` (`6` commits) es un subconjunto estricto de PR `#8` (`22` commits).**
- **Orden y estrategia correcta cuando autorices el despliegue:**
  1. **NO** hacer *squash-merge* de PR `#7` por separado (duplicaría commits y crearía conflictos con PR `#8`).
  2. **(Recomendado — 1 solo despliegue de Production):** fusionar **PR `#8`** directamente en `main` mediante **`Create a merge commit`** (conserva intacta la trazabilidad de los 22 commits, incluidos los 6 de PR `#7`). Después, GitHub reconocerá PR `#7` como integrado (o cerrarlo como sustituido por `#8`, **sin borrar ramas**).
  3. *(Alternativa — 2 despliegues de Production)*: pasar PR `#7` a *Ready for review*, hacer *merge commit* en `main`, y después hacer *merge commit* de PR `#8` en `main` (innecesario porque genera un despliegue intermedio `v1.15.0-rc1`).

## 3. Commits preparados para integración (`main..a200f7c`, 22 commits)

### Bloque `v1.15.0-rc1` (PR `#7`, `6` commits)
- `dac00a7` `fix(finance): normalize GBp/GBX/GBP, drop dividend EUR fallback and add execution taxes`
- `10fbeec` `fix(xirr): implement C1-C4 certificates, conservative C5 and D-01..D-04 fixes`
- `0c3405f` `fix(snapshots): make GET /api/snapshots read-only and skip preview cron by default`
- `a899ac8` `fix(security): protect logout with CSRF POST, no-store login redirect, Gemini 404 fallback and safe 500 errors`
- `bb34325` `chore(v1.15-rc1): add PWA icons, .gitignore, mobile layout fixes, version bump and regression suite`
- `e518f90` `feat(security): harden preview live trading safeguards`

### Bloque `v1.15.1` (PR `#8` adicional, `16` commits)
- `12fb806` `fix(snapshots): tolerate Vercel Schedules jitter in daily position slot`
- `127debe` `fix(auth): unify Cache-Control private no-store header across auth routes`
- `083db7c` `chore(repo): enforce LF via .gitattributes and normalize CRLF in tests`
- `fb2af34` `docs(v1.15.1): update README and add audit, T-05 runbook and isolation proposal`
- `9a25b2d` `fix(security): sanitize 500 error in position-snapshots and add fetch timeout`
- `9a216f1` `fix(security): harden portfolio-intelligence 429 backoff, in-flight dedup and safe errors`
- `89cc7e6` `fix(news): repair mojibake filters, sanitize external links and add upstream timeouts`
- `15a5253` `fix(finance): reconcile unnamed fill taxes and add synthetic T-05 residual diagnostic suite`
- `44fb582` `docs(v1.15.1): add overnight stabilization report and sync README`
- `98e1609` `fix(security): add timeouts, bounded caches and safe error sanitization in t212 and snapshots APIs`
- `d37c2f1` `test(finance): expand synthetic T-05 residual diagnostic and error sanitization suite`
- `f0085b5` `docs(v1.15.1): add v1.15.2 technical roadmap and next-phase audit report`
- `1ab551a` `docs(v1.15.1): add final closure audit and owner validation checklist`
- `9f4e669` `docs(v1.15.1): add final release readiness report and record T-05 V11 closure`
- `311c337` `chore(release): cut v1.15.1 version identifiers and add CHANGELOG`
- `a200f7c` `docs(v1.15.1): add release cut report for PR #8`

## 4. Estado final de `main`

- **`main` / `origin/main`:** **`eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`** (sin modificar; **ningún merge ejecutado**).

## 5. Tests y validaciones

- Local sobre `311c337` (copia aislada LF; `a200f7c` solo añade `V1_15_1_RELEASE_CUT_REPORT.md`):
  - `node --check`: **`91/91` PASS**.
  - `node --test`: **`681/681` PASS**, `77` suites, `0` fail, `0` skipped.
  - `npm run build:css`: **PASS** (SHA-256 `9352AD37477AFA0C4E56FCD51B921B022D2CDF1F1D9CCA619D8D2AA69AAB7F49`).
  - `npm audit --audit-level=high`: **`0 vulnerabilities`**.
- CI GitHub Actions sobre `311c337`: **#2241 Success** (`681/681`, `0` fail, `0` skipped; [run 52946959238](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52946959238/job/163926823037?pr=8)).
- CI GitHub Actions sobre `a200f7c`: **#2242 Success** (`681/681`, `77` suites, `0` fail, `0` skipped, `18s` job / `32s` total; [run 52948373470](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52948373470/job/163931586377)).
- `V1_15_1_RELEASE_CUT_REPORT.md` accesible en GitHub (`HTTP 200`): [blob/feat/v1-15-1-phase-a/V1_15_1_RELEASE_CUT_REPORT.md](https://github.com/TheMartin06/AetherTerm-Global/blob/feat/v1-15-1-phase-a/V1_15_1_RELEASE_CUT_REPORT.md).
- Versión declarada en `feat/v1-15-1-phase-a`: **`1.15.1`** (`index.html`, `sw.js` `CACHE_NAME = "aetherterm-v1.15.1"`).
- `computeKnownPerformanceTotal` y salvaguardas Preview (`ALLOW_PREVIEW_CRON`, `ALLOW_PREVIEW_T212_EXPORTS`, `isPreviewDeployment()`): **intactas**.

## 6. Estado de Preview

- **Alias:** `https://aetherterm-global-preview.vercel.app/`
- **Deployment actual:** `dpl_htdhCnbjDy5syiQXRWfu9CvxLWjq` (`READY`, commit `f0085b5`; *Preview Branch Tracking* está **Disabled** en Vercel, por lo que los pushes a `feat/v1-15-1-phase-a` no actualizan automáticamente Preview).
- **Cómo actualizar Preview antes del merge (opcional):** crear un deployment Preview explícito desde `a200f7c` (CLI/API) y reasignar `aetherterm-global-preview.vercel.app` solo tras autorización expresa.

## 7. Estado de Production

- **Deployment activo:** `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi` (`READY`, `main` = `eeca991`, **`isRollbackCandidate: true`**).
- **Auto-deploy Production:** **ACTIVO** en Vercel para `main` (`aetherterm-global.vercel.app`).
- **Estado:** **100% intacta** (cero despliegues, cero cambios de variables, dominios, aliases, cron, Auth0 o Neon).

## 8. Resultado de seguridad

- `ALLOW_PREVIEW_CRON` y `ALLOW_PREVIEW_T212_EXPORTS` **ausentes** (bloqueados por defecto en Preview).
- `Cache-Control: private, no-store, max-age=0` y validación CSRF `Origin === config.baseUrl` intactas.
- Neon `preview` congelada (`124` filas); Neon `production` operativa (`655` filas).
- `0` errores runtime en Vercel (`24h`), `0` vulnerabilidades high/critical.
- `5/5` comprobaciones manuales del propietario completadas en Preview (cooldown `5 s`, logout → `/logged-out.html`, invalidación `/api/auth/session`, limpieza `localStorage`, *Orders = OFF* en Trading 212).

## 9. Estado de T-05

- **Estado:** **`PARCIAL`** (investigación activa cerrada en V11; no bloquea la integración).
- Residual: **`−0,27 EUR`** (reducido desde `−4,48 EUR` en `dev37` al incluir `executionTaxAccountAmount = −4,22 EUR`).
- Efectivo `EUR` corroborado: **`1,47 EUR`** · Coste base abierto corroborado: **`1.611,80 EUR`** · Diferencia web/API depósitos netos: **`1,77 EUR`**.
- `computeKnownPerformanceTotal` intacta; `fxConversionFeeAccountAmount` (`−0,9129 EUR`) excluido.

## 10. Procedimiento de despliegue (cuando el propietario lo autorice)

1. Confirmar explícitamente la autorización de **merge de PR `#8` en `main` + despliegue automático de Production en Vercel**.
2. En GitHub, fusionar **PR `#8`** (`feat/v1-15-1-phase-a` → `main`) usando **`Create a merge commit`** (no *squash* de PR `#7`).
3. Confirmar que PR `#7` queda integrado/cerrado como incluido en `#8` (**sin borrar ramas**).
4. Esperar a que Vercel complete el build y el despliegue automático de Production (`READY`) y asigne `aetherterm-global.vercel.app`.
5. **Verificaciones post-despliegue en Production:**
   - `GET /api/auth/session` sin cookie → `401` / no autenticado.
   - Login Auth0 → carga limpia de `v1.15.1` (sin banner de Preview).
   - Comprobar cartera, `P&L realizado`, `P&L no realizado`, `Costes ejec.`, `XIRR`, `Modified Dietz` y `0` errores runtime en Vercel Logs.
   - Verificar que `portfolio_snapshots` sigue registrando capturas `complete` cada ~15 min y que `portfolio_position_snapshots` captura la siguiente franja EOD tolerante a jitter.
   - Comprobar logout → `/logged-out.html` y limpieza de `localStorage`.

## 11. Procedimiento de rollback

1. En Vercel → **Deployments**, localizar **`dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`** (`main`, `eeca991`, `v1.14.0`, `isRollbackCandidate: true`).
2. Ejecutar **Instant Rollback / Promote to Production** hacia `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`.
3. En Git (si se requiere revertir el historial), usar **`git revert -m 1 <merge_sha>`** en `main` (nunca `reset --hard` ni force push).
4. No se requiere rollback de esquema en Neon (sin migraciones en `v1.15.1`).

## 12. Incidencia encontrada

- **Única incidencia bloqueante:** **Production Branch Tracking** en Vercel despliega automáticamente cualquier commit en `main` hacia `aetherterm-global.vercel.app`, sin opción de desactivarlo en la UI de Production. Por esta razón se detuvo el merge de PR `#8` para cumplir estrictamente la prohibición de desplegar Production sin autorización expresa.

---

## Veredicto final

> **`INTEGRATION BLOCKED`** *(exclusivamente por el auto-despliegue automático de `main` a Production en Vercel; técnica y documentalmente todo está en verde para fusionar en cuanto el propietario autorice expresamente el despliegue de Production).*
