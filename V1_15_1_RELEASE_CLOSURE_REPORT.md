# AetherTerm GLOBAL v1.15.1 — Informe de Cierre de Versión y Preparación de Lanzamiento

- **Fecha (UTC):** `2026-12-31T13:00:11Z`
- **Rama de entrega (GitHub / PR `#8`):** `feat/v1-15-1-phase-a`
- **Commit remoto verificado (ALL-GREEN):** `f1de5e84550fc2cc1745fec311ee30b4efadb94b` (`f1de5e8`)
- **Pull Request principal:** `https://github.com/TheMartin06/AetherTerm-Global/pull/8` (`Open` · `Ready for review` · `No conflicts with base branch`)
- **Pull Request anterior:** `https://github.com/TheMartin06/AetherTerm-Global/pull/7` (`Open` · `Draft` · contenido íntegramente en PR `#8`)
- **Veredicto final:** **`READY FOR PRODUCTION AUTHORIZATION`** *(con limitaciones documentadas no bloqueantes: T-05 `PARCIAL −0,27 EUR`, aviso CSP-Report-Only en `vercel.json` y validación autenticada manual del alias Preview antes/después del corte si el propietario lo desea).*

---

## 1. Estado Git

| Rama / Ref | Commit | Estado |
| :--- | :--- | :--- |
| **`origin/feat/v1-15-1-phase-a`** (PR `#8`) | `f1de5e84550fc2cc1745fec311ee30b4efadb94b` (`f1de5e8`) | **ALL-GREEN** (4/4 checks en verde, sin *merge*) |
| **`feat/v1-15-1-phase-a`** (local) | `f1de5e8` + este informe | Árbol limpio tras commit |
| **`release/v1.15.1`** | `8195a1f76b92e45232baa211c83bb0eba5b928f9` (`8195a1f`) | Integrada limpiamente en `feat/v1-15-1-phase-a` (`686f495`) |
| **`feat/v1-15-phase-a`** / `origin` (PR `#7`) | `e518f90d35392ef02946a2f578e8cb3b9d766d83` (`e518f90`) | Intacta (`Open` / `Draft`) |
| **`main` / `origin/main`** | `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe` (`eeca991`) | Intacta (Producción v1.14.0) |

---

## 2. Estado de PR `#7` y PR `#8`

- **PR `#7` (`feat/v1-15-phase-a` → `main`):** `Open` / `Draft`, 6 commits, 41 archivos, `e518f90`. **No cerrado ni fusionado por separado**; todos sus cambios están incluidos en PR `#8`.
- **PR `#8` (`feat/v1-15-1-phase-a` → `main`):** `Open` / `Ready for review`, 30 commits, 71 archivos, `No conflicts with base branch`, cabeza en `f1de5e8`.
  - Descripción actualizada con el estado final integrado (`f1de5e8`), URL de Preview `dpl_7R9N9sWDs54J3WuUr3pGvxih5qRK`, resultados de CI `#2245` y `#3`, estado de T-05 y relación con PR `#7`.

---

## 3. Integración de los Cambios Finales (`release/v1.15.1` → `feat/v1-15-1-phase-a`)

1. **`686f495`** — `Merge branch 'release/v1.15.1' into feat/v1-15-1-phase-a` (`--no-ff`, sin conflictos, sin *force push*): incorporó `c95e83a`, `7537d8b` y `8195a1f` preservando `fa932cd` y `c723150`.
2. **`36aad3f`** — `fix(ui): remove sm:whitespace-nowrap in market-hours grid to fix 14px tablet overflow`: **hallazgo real detectado por el nuevo CI Playwright en Chromium Linux** (`E2E-14: Tablet horizontal overflow: 14px`). En Windows Chrome ya producía `+6px` internos dentro de `#closing-section` (`sw: 724` vs `cw: 718`); al quitar `sm:whitespace-nowrap` en `app.js:5458`, bajó a **`0px` exactos** (`sw: 718 === cw: 718`) y `E2E-14` pasó en Linux Chromium.
3. **`f1de5e8`** — `chore(css): rebuild tailwind.css after removing sm:whitespace-nowrap`: recompilación limpia (`812ms`) que hizo pasar `git diff --exit-code -- tailwind.css` en CI.

---

## 4. Alternativas al Bloqueo de Auto-Despliegue de Vercel (Fase 3)

No se modificó `vercel.json` ni la configuración de Vercel. Documentación oficial verificada:

1. **`git.deploymentEnabled.main: false` en `vercel.json`:** válido oficialmente, pero **desactivaría despliegues automáticos futuros en `main`**, exigiendo modificar `vercel.json` y recordar revertirlo o desplegar manualmente.
2. **Ignored Build Step (`ignoreCommand` / `--ignore-command`):** requiere cambiar `vercel.json` o ajustes del proyecto; además Vercel usa clone superficial (`--depth=10`).
3. **Rama `release` / `feat/v1-15-1-phase-a` separada *(opción utilizada en esta fase)*:** permite integrar, pasar CI y validar Preview sin tocar `main` ni Production.
4. **Recomendación:** mantener `main` sin cambios hasta el momento en que el propietario autorice explícitamente fusionar PR `#8` y publicar Production (aceptando el auto-despliegue con rollback listo a `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`).

---

## 5. Deployment Preview y URL

- **Deployment ID (Preview final):** **`dpl_7R9N9sWDs54J3WuUr3pGvxih5qRK`**
- **Estado:** **`READY`** (`target: null`, `aliasError: null`, región `fra1`)
- **Commit exacto:** `f1de5e84550fc2cc1745fec311ee30b4efadb94b` (`feat/v1-15-1-phase-a`)
- **URL individual:** `https://aetherterm-global-6xa86oy0x-aether-term-global.vercel.app`
- **Alias de rama:** `https://aetherterm-global-git-feat-v1-15-1-phase-a-aether-term-global.vercel.app`
- **Production verificada intacta:** **`dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`** (`READY`, `target: "production"`, `main` = `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`, `isRollbackCandidate: true`, dominio `aetherterm-global.vercel.app`).
- **Alias Preview canónico intacto:** `aetherterm-global-preview.vercel.app` sigue sin reasignarse (`gitBranch: "chatgpt/v1-12-free-position-parser"`).

---

## 6. Resultados de Pruebas sobre Preview y CI (`4 / 4` en verde en `f1de5e8`)

### 6.1 GitHub Actions CI en PR `#8` (`f1de5e8`)
| Check | Run / Job | Estado | Resultado |
| :--- | :--- | :---: | :--- |
| **`Tests / node-tests`** | [`#2245`](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52968667843/job/163998982253?pr=8) | **PASS** | `681/681` PASS (`77` suites, `0` fail, `0` skipped), `build:css` + `tailwind.css` reproducible, `npm audit` `0`, `node --check` OK |
| **`E2E Playwright (Synthetic) / playwright-e2e`** | [`#3`](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52968667847/job/163998982126?pr=8) | **PASS** | **`24/24` PASS**, `0` fail en Chromium Linux (`E2E-14` tablet `768×1024` **`0px` overflow**) |
| **`Vercel`** | `dpl_7R9N9sWDs54J3WuUr3pGvxih5qRK` | **PASS** | `READY` (`target: null`) |
| **`Vercel Preview Comments`** | PR `#8` | **PASS** | `No unresolved feedback` |

### 6.2 Smoke checks reales sobre Preview (sin sesión)
- `GET /logged-out.html` *(en `dpl_6WKY2JME9FbjTu65hACz8nWKUaBu`)*: **`200 OK`**, `6/6` cabeceras de seguridad presentes.
- `GET /api/auth/session` *(en `dpl_7R9N9sWDs54J3WuUr3pGvxih5qRK`)*: **`200 OK`**, `{"authenticated":false}`, `Cache-Control: private, no-store, max-age=0`.
- `GET /api/t212` *(en `dpl_7R9N9sWDs54J3WuUr3pGvxih5qRK`)*: **`401 Unauthorized`**, `Cache-Control: no-store`.
- `GET /api/snapshots`, `/api/portfolio-intelligence`, `/api/integrations/status` *(en `dpl_6WKY2JME9FbjTu65hACz8nWKUaBu`)*: **`401 Unauthorized`**, `Cache-Control: no-store`.
- `GET /` *(en `dpl_6WKY2JME9FbjTu65hACz8nWKUaBu`)*: **`302 Found`** → `https://aetherterm-global-preview.vercel.app/api/auth/login` (canonicalización correcta hacia `AUTH0_BASE_URL`).
- **`get_runtime_errors` (últimas 24h):** **`No runtime errors found`**.

*Nota:* Las pruebas funcionales interactivas completas (Dashboard, Inteligencia, Cartera, Rendimiento, Dividendos, Noticias, Vigilancia, Calculadoras, Modales, 429/500/401, recuperación, responsive 3 tamaños) se ejecutaron tanto localmente (`24/24` E2E + `14/14` walkthrough en `127.0.0.1:4173`) como en CI Linux (`24/24` E2E) con fixtures sintéticos. La prueba autenticada con Auth0 en el navegador sobre `dpl_7R9N9sWDs54J3WuUr3pGvxih5qRK` requiere autorización previa para reasignar temporalmente el alias `aetherterm-global-preview.vercel.app` (por `AUTH0_BASE_URL`).

---

## 7. Estado de Seguridad, Regresión Financiera y T-05

- **Regresión financiera:** `git diff a200f7c..HEAD -- lib/ api/ performance-summary.js vercel.json` → **0 líneas modificadas**. `computeKnownPerformanceTotal` (`app.js:1586-1613`) intacto.
- **T-05:** permanece **`PARCIAL`** con residual documentado de **`−0,27 EUR`** (costes de ejecución `−4,22 EUR`, efectivo EUR corroborado `1,47 EUR`, coste base abierto `1.611,80 EUR`, `fxConversionFeeAccountAmount = −0,9129 EUR` excluido).
- **Seguridad confirmada:** `npm audit --audit-level=high` = `0`; `6/6` cabeceras HTTP verificadas en vivo en Preview; `Cache-Control: private, no-store, max-age=0`; `401` uniforme en APIs privadas; `exportsEnabled: false`; cooldown 5s activo; guarda de cron en Preview (`VERCEL_ENV === "preview"`) presente en código; `vercel.json` intacto; `0` escrituras en Neon, `0` cambios en Auth0 y `0` operaciones en T212 Live.

---

## 8. Diferencias Pendientes

- **Aviso `upgrade-insecure-requests` en `Content-Security-Policy-Report-Only`** (`vercel.json`): aviso informativo de navegador; resolver cuando CSP pase a *enforcing* en una fase futura autorizada.
- **T-05 (`PARCIAL`, `−0,27 EUR`):** deuda documentada; no bloquea el lanzamiento al estar reflejada honestamente en UI (`Parcial`), changelog y modales.
- **Informe de cierre:** `V1_15_1_RELEASE_CLOSURE_REPORT.md` documenta la versión exacta `f1de5e8` verificada en Preview y CI.

---

## 9. Plan de Lanzamiento (cuando el propietario lo autorice)

1. **Commit exacto a integrar:** `f1de5e84550fc2cc1745fec311ee30b4efadb94b` (`PR #8`).
2. **Estrategia de merge:** **Create a merge commit** (o **Squash and merge** si prefieres un único commit en `main`; recomendado *merge commit* para conservar la trazabilidad completa v1.15 → v1.15.1). **No** fusionar PR `#7` por separado: cerrarlo como superado por PR `#8` tras el merge.
3. **Deployment esperado:** al actualizar `main`, Vercel creará automáticamente el deployment de **Production** (`aetherterm-global.vercel.app`, `VERCEL_ENV=production`, cron activo según `vercel.json`).
4. **Riesgos principales:**
   - Salto directo v1.14.0 (`eeca991`) → v1.15.1 (`f1de5e8`) con 30 commits acumulados (mitigado por `681/681` + `24/24` + Preview `READY`).
   - Invalidación de caché de Service Worker (`aetherterm-v1.15.1`) en clientes antiguos (recarga limpia esperada).
5. **Verificaciones posteriores al lanzamiento (Production):**
   - Comprobar `GET /api/auth/session` (`200`, `{"authenticated":false}`, `no-store`) y `GET /api/t212` sin sesión (`401`).
   - Iniciar sesión real con Auth0 en `https://aetherterm-global.vercel.app/` y confirmar carga de cartera, ausencia de banner `PREVIEW` y cifras coherentes (incluyendo T-05 `Parcial · −0,27 EUR` / costes de ejecución).
   - Comprobar que los 2 schedules de Production (`sch_01MA26AWKST7CM3F907ZWM71Y6` y `sch_01MA26AWKTVS5CQ5DACMCH8VEG`) siguen activos y registran capturas normales en Neon.
   - Comprobar `0` errores en `get_runtime_errors` (primera ventana de 1h y 24h).

---

## 10. Plan de Rollback

- **Deployment anterior de referencia (verificado `isRollbackCandidate: true`):** **`dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`** (`main` = `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe`, v1.14.0).
- **Procedimiento inmediato (sin rebuild):** en Vercel → Deployments → `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi` → **Promote to Production** (o *Instant Rollback* oficial de Vercel).
- **Reversión Git posterior (opcional):** `git revert -m 1 <merge_sha>` sobre `main` si el rollback debe ser permanente.
- **Datos:** Neon no requiere rollback porque v1.15.1 no introduce migraciones destructivas ni escrituras nuevas fuera del cron existente.

---

## 11. Autorizaciones Necesarias para Continuar

1. *(Opcional antes del lanzamiento)* Autorizar reasignación temporal de `aetherterm-global-preview.vercel.app` → `dpl_7R9N9sWDs54J3WuUr3pGvxih5qRK` para realizar una prueba autenticada manual con Auth0 en Preview.
2. **Autorización expresa de lanzamiento:** confirmar **merge de PR `#8` en `main`**, cierre de PR `#7` como superado por PR `#8`, y publicación automática de **Production** en `aetherterm-global.vercel.app`.

---

## 12. Veredicto Final

### **`READY FOR PRODUCTION AUTHORIZATION`**

PR `#8` (`f1de5e8`) tiene **4/4 checks en verde** (`Tests` `#2245` `681/681`, `E2E Playwright` `#3` `24/24` en Linux Chromium, `Vercel` Preview `dpl_7R9N9sWDs54J3WuUr3pGvxih5qRK` `READY`, `Vercel Preview Comments`), regresión financiera intacta, `0` errores runtime y rollback verificado en `dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`. Production permanece intacta a la espera de tu autorización expresa.
