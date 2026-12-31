# AetherTerm GLOBAL v1.15.1 — Informe de Versión Candidata Final

- **Fecha (UTC):** `2026-12-31T12:29:47Z`
- **Rama activa:** `release/v1.15.1`
- **Commit base:** `c95e83adbb9c6fb65ad163ffc372940deced35a7` (`c95e83a`)
- **Alcance:** Estabilización final, auditoría visual/funcional/financiera/seguridad, consolidación e integración de Playwright en repositorio/CI y vista local sintética lista para revisión del propietario.
- **Publicación y seguridad:** Sin `push`, sin *merge* de PR `#7` ni PR `#8`, sin cambios en `main`, sin cambios en `vercel.json`, variables, dominios, aliases, Neon, Auth0 ni Trading 212 Live, y sin despliegues en Vercel.

---

## 1. Estado Git

| Rama / Ref | Commit | Estado |
| :--- | :--- | :--- |
| **`release/v1.15.1`** *(activa)* | Base `c95e83a` + commit local final de esta fase | Árbol limpio tras commit; sin `push` |
| **`main` / `origin/main`** | `eeca991a7ff9c6dc8b83a9956b6307ef255d62fe` | Intacta (Producción v1.14) |
| **`feat/v1-15-phase-a`** | `e518f90d35392ef02946a2f578e8cb3b9d766d83` | Intacta (PR `#7` abierto) |
| **`feat/v1-15-1-phase-a`** | `c723150218dc0ed9d93b2d0b0e6d702c6ea5f576` | Intacta (PR `#8` abierto) |

---

## 2. Cambios Realizados en esta Fase

1. **`news.js` (deduplicación en vuelo de `/api/news`):**
   - Añadida guarda `inFlightNewsKey` en `fetchFreshNews(options = {})` para evitar llamadas duplicadas idénticas en paralelo durante la carga inicial (disparadas por `DOMContentLoaded` de `news.js` y `window.focusRadarOnAsset` de `app.js`).
   - El botón de refresco manual (`btn-ai-refresh`) invoca `fetchFreshNews({ force: true })` para mantener el refresco explícito.
2. **`index.html` y `tailwind.css` (holgura del buscador en tablet/escritorio):**
   - Ajustado `#universal-search-input` de `pr-20` a `pr-20 md:pr-28` para que el texto placeholder no se acerque al badge `Ctrl+K` y botón `Enfocar` en `768×1024`.
   - Recompilado `tailwind.css` de forma reproducible con `npm run build:css` (`Done in 1781ms`).
3. **`tests/e2e/aetherterm.e2e.mjs` (consolidación Playwright en el repositorio):**
   - Batería ampliada de 16 a **24 escenarios** (`E2E-01`..`E2E-24`) usando datos sintéticos offline, sin añadir dependencias a `package.json` ni `package-lock.json`.
   - Incluye modo **`--serve --port=4173`** para abrir localmente la versión candidata con API sintética coherente.
   - Regresión explícita de overflow móvil (`E2E-15`), deduplicación `/api/news` (`E2E-07`), recuperación `500 → 200` (`E2E-19`), protección `401` (`E2E-20`), bloqueo de exportaciones CSV (`E2E-23`) y cabeceras/DOM sin handlers inline (`E2E-24`).
4. **`.github/workflows/e2e-playwright.yml` (integración CI):**
   - Workflow reproducible para Playwright (`workflow_dispatch` y `pull_request` hacia `main`), con acciones fijadas por SHA (`actions/checkout`, `actions/setup-node` y `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2`).
   - Instala `playwright-core@1.66.1` y Chromium en `/tmp/pw-runner` para no alterar las dependencias del repositorio.
5. **Conservado de `c95e83a`:** corrección del desbordamiento horizontal móvil (`23px` → `0px`) en `app.js:5451-5460` (`renderMarketHoursGrid()`), verificada de nuevo en `E2E-15`.

---

## 3. Auditoría Visual Completa

Se inspeccionaron las capturas reales generadas por Playwright Chromium sobre la versión candidata:

- **Cabecera, banner Preview y tira de cartera:** Legibles, contrastes coherentes, banner `PREVIEW · T212 LIVE (SOLO LECTURA)` visible y distinguible.
- **Buscador (tablet `768×1024` y escritorio `1440×900`):** Corregido el margen derecho (`pr-20 md:pr-28`); el placeholder ya no solapa `Ctrl+K`.
- **Cartera y posiciones (`03-desktop-portfolio.png`):** Cifras sintéticas 100 % coherentes tras corregir el mock FX `FX:USDEUR` (`SYN2` EUR `~696.0 EUR` / `58.0%` + `SYN1` USD `~504.0 EUR` / `42.0%` = **`1200 EUR`** exactos, `2 / 2` cubiertos).
- **Modales (`07-desktop-version-modal.png`, `08-desktop-t212-modal.png`):** *Historial de Versiones* muestra `v1.15.1 · Estabilización y seguridad [LISTA PARA REVISIÓN]` con la limitación T-05 explícita; *Trading 212 · Conexión segura* indica `LIVE` sin exponer claves al navegador.
- **Logout (`09-logged-out.png`):** Página pública limpia y sin scripts inline.
- **Móvil (`11-mobile.png`, `12-mobile-portfolio.png`) y Tablet (`10-tablet.png`):** Sin desbordamiento horizontal (`maxOverflow=0px`), botones táctiles accesibles y 5 pestañas operativas.
- **Estados vacío (`13-empty-state.png`) y error 500 (`14-error-500.png`):** Degradación visual limpia, sin crashes ni filtración de trazas.

*Observación visual menor:* en las capturas automatizadas `04-desktop-dividends.png`, `05-desktop-performance.png` y `06-desktop-vigilance.png`, el `scroll-behavior: smooth` de la aplicación dejó el viewport a mitad de desplazamiento tras `window.scrollTo`; no afecta al uso real ni a la alineación de los componentes. En el navegador local interactivo se visualizan todas las secciones completas sin interrupción.

---

## 4. Resultados de Validación

### 4.1 Validación estática, seguridad y pruebas unitarias/integración *(demostrado)*
- **`npm run build:css`:** PASS (`Done in 1781ms`, reproducible con Tailwind `3.4.17`).
- **`npm audit --audit-level=high`:** PASS (**`0` vulnerabilidades**).
- **`node --test` (unitarias + integración):** **`681 / 681 PASS`** (`77` suites, `0` fail, `0` cancelled, `0` skipped, `2412ms`).
- **`node --check`:** PASS (**`91` archivos `.js` + `tests/e2e/aetherterm.e2e.mjs`**).
- **`git diff --check`:** PASS (sin errores de espacios en blanco o marcadores).

### 4.2 Resultados Playwright E2E (`24 / 24 PASS`, `0 FAIL`) *(demostrado con datos sintéticos)*

| ID | Escenario | Estado | Resultado |
| :--- | :--- | :---: | :--- |
| `E2E-01` | Carga inicial escritorio `1440×900`, título `v1.15.1`, badge y tiempos | **PASS** | `DCL=501ms, load=694ms` |
| `E2E-02` | Banner Preview LIVE visible y auto-polling desactivado | **PASS** | `PREVIEW · T212 LIVE (SOLO LECTURA)` |
| `E2E-03` | Franja de cartera sintética poblada | **PASS** | `total=1225.50 EUR, free=25.50 EUR, ppl=+120.00 EUR` |
| `E2E-04` | Pestañas rápidas, búsqueda, dossier y cambio CFD/INVEST | **PASS** | Todos los controles interactivos OK |
| `E2E-05` | Inteligencia de cartera y posiciones coherentes | **PASS** | `SYN1` y `SYN2` (`~1200 EUR`) |
| `E2E-06` | Subpestañas de Rendimiento, dividendos y conciliación | **PASS** | `known="Parcial · +135.25 EUR"` |
| `E2E-07` | Radar de noticias deduplicado por consulta y cambio Global/Activo | **PASS** | `dupes=0` (`precio del oro`, luego `SYN1` tras carga de cartera) |
| `E2E-08` | Secciones de Vigilancia/Evolución y Cierre/Backup | **PASS** | Visibles y operativas |
| `E2E-09` | Apertura/contenido/cierre de los 4 modales clave | **PASS** | Changelog, T212, API Key, Gestor de tickers OK |
| `E2E-10` | Cooldown de *Actualizar* contra ráfagas | **PASS** | `delta = 0` en doble clic |
| `E2E-11` | Overflow horizontal escritorio por secciones (`1440×900`) | **PASS** | `maxOverflow=0px` |
| `E2E-12` | Logout `POST`, limpieza `localStorage` y `/logged-out.html` | **PASS** | `logoutCalls=1, keysCleared=true` |
| `E2E-13` | Cero `pageerror` y cero `404` de APIs no simuladas | **PASS** | `pageerrors=0, unmocked404=0` |
| `E2E-14` | Responsive tablet (`768×1024`) por secciones | **PASS** | `maxOverflow=0px, pageerrors=0` |
| `E2E-15` | Responsive móvil (`390×844`), 5 pestañas y regresión overflow | **PASS** | `maxOverflow=0px, 5 tabs OK, pageerrors=0` |
| `E2E-16` | Estado vacío (`0 EUR`, `0` posiciones) | **PASS** | Render limpio, `pageerrors=0` |
| `E2E-17` | HTTP `429 Retry-After` | **PASS** | Manejo controlado sin fuga interna |
| `E2E-18` | HTTP `500` de servidor | **PASS** | Render limpio sin crash ni secretos |
| `E2E-19` | Recuperación tras error (`500 → 200` tras cooldown) | **PASS** | Recupera `total=1225.50 EUR` |
| `E2E-20` | Protección de rutas en `401` | **PASS** | `stripTotal="-- €"`, sin fuga financiera |
| `E2E-21` | Throttling API (`350ms` por llamada) | **PASS** | `elapsed=2214ms, apiCalls=12` |
| `E2E-22` | Entradas interactivas de calculadora | **PASS** | Salida finita sin `NaN` |
| `E2E-23` | Exportaciones CSV bloqueadas con `exportsEnabled: false` | **PASS** | `exportHidden=true` |
| `E2E-24` | Cabeceras `vercel.json` y cero handlers inline en DOM | **PASS** | `headers=6 OK, inlineHandlers=0` |

---

## 5. Auditoría Funcional, Financiera y de Seguridad

- **Motor financiero (`app.js:1586`, `3249-3325`):**
  - `computeKnownPerformanceTotal` suma `realized + unrealized + dividends + interest + executionCosts` y no vuelve a sumar el desglose FX.
  - En los fixtures sintéticos de E2E: `15.25 + 120.00 + 18.40 + 0.50` menos comisiones/impuestos (`−18.90` sintético o `0` según conciliación) → **`Parcial · +135.25 EUR`** consistente en la vista. *(No se modificó ninguna fórmula financiera.)*
  - **T-05 permanece `PARCIAL`** (`−0,27 EUR` residual documentado en V11; efectivo EUR corroborado `1,47 EUR`, coste base abierto `1.611,80 EUR`, `fxConversionFeeAccountAmount = −0,9129 EUR` excluido para no distorsionar sin timing de FX de caja).
- **Autenticación y seguridad (`lib/auth.js`, `lib/auth-routes.js`, `middleware.js`):** *(verificado por inspección de código y tests unitarios/simulados)*
  - Cookies host-only `__Host-` con `HttpOnly; Secure; SameSite=Lax; Path=/`.
  - Flujo PKCE `S256`, firma HMAC-SHA256 con `timingSafeEqual`, verificación RS256 JWKS y *fail-closed* `503` si falta configuración Auth0.
  - Validación CSRF por `Origin` estricto en métodos mutantes (`POST /api/auth/logout` incluido → `403` si no coincide).
  - `Cache-Control: private, no-store, max-age=0` uniforme en respuestas autenticadas y de autenticación.
  - Exportaciones CSV deshabilitadas por defecto (`exportsEnabled: false`).

---

## 6. Problemas Corregidos y Pendientes

### Corregidos
- `INC-01` *(en `c95e83a`)*: Overflow horizontal móvil de `23px` en `renderMarketHoursGrid()` → `0px` (regresión `E2E-15`).
- `INC-03` *(en esta fase)*: Deduplicación en vuelo de llamadas idénticas a `/api/news` en `news.js`.
- `INC-05` *(en esta fase)*: Holgura de `#universal-search-input` (`pr-20 md:pr-28`) en `index.html` + recompilación de `tailwind.css`.

### Pendientes / Documentados (no bloqueantes)
- **`INC-02` (Info):** Aviso estándar de navegador sobre `upgrade-insecure-requests` dentro de `Content-Security-Policy-Report-Only` en `vercel.json`. No se modifica `vercel.json` por restricción de alcance; resolver cuando CSP pase de *Report-Only* a *enforcing*.
- **`T-05` (`PARCIAL`):** Residual de `−0,27 EUR` documentado y visible honestamente en UI y changelog.
- **Integración remota:** Los commits de `release/v1.15.1` siguen únicamente en local; requieren decisión del propietario para incorporarlos a `feat/v1-15-1-phase-a` / PR `#8` o planificar la publicación.

---

## 7. Vista Local Controlada (Lista para Revisar)

Se deja ejecutándose en local el servidor sintético offline:

- **URL:** `http://127.0.0.1:4173/`
- **Comando:** `node tests/e2e/aetherterm.e2e.mjs --serve --port=4173`
- **Datos:** 100 % sintéticos (`SYN1`, `SYN2`, `1225.50 EUR`, `25.50 EUR` libre, `+120.00 EUR` no realizado).
- **Seguridad:** cero llamadas a Trading 212 Live, cero escrituras en Neon, cero credenciales reales.

### Propuesta opcional de Vercel Preview (NO ejecutada)
Si deseas validarla en Vercel desde tu navegador con SSO + Auth0 reales:
1. Publicar `release/v1.15.1` o hacer *cherry-pick* de sus commits en `feat/v1-15-1-phase-a` (PR `#8`).
2. Generar **un único deployment Preview** (sin asignar Production ni reactivar cron de Preview).
3. Validar con tu sesión en `aetherterm-global-preview.vercel.app` (o URL individual del deployment).
- **Riesgo principal:** Preview usa **Trading 212 Live** en solo lectura (cron desactivado, exportaciones CSV bloqueadas y cooldown de 5s activos). No se ejecutará sin tu autorización expresa.

---

## 8. Capturas y Evidencias (fuera del repositorio)

- [results.json](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/results.json)
- [01-desktop-initial.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/01-desktop-initial.png) · [03-desktop-portfolio.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/03-desktop-portfolio.png) · [07-desktop-version-modal.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/07-desktop-version-modal.png)
- [08-desktop-t212-modal.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/08-desktop-t212-modal.png) · [09-logged-out.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/09-logged-out.png)
- [10-tablet.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/10-tablet.png) · [11-mobile.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/11-mobile.png) · [12-mobile-portfolio.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/12-mobile-portfolio.png)
- [13-empty-state.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/13-empty-state.png) · [14-error-500.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-final-evidence/14-error-500.png)

---

## 9. Limitaciones

- **Demostrado:** suite unitaria/integración (`681/681`), sintaxis JS (`91` + E2E), build Tailwind reproducible, `npm audit` (`0`), E2E sintético (`24/24`), responsive (`0px` overflow) y revisión visual offline.
- **Simulado:** respuestas `/api/*`, sesión Auth0 (`401`/`200`/`logout`), datos de cartera y noticias. Los recursos externos de CDN (`three.min.js`, `topojson-client`, `tv.js`, Google Fonts) se bloquearon intencionadamente en modo offline.
- **No ejecutado en esta fase:** llamadas reales a Trading 212 Live, Neon, Auth0 o despliegues en Vercel.

---

## 10. Recomendación Final

**Versión candidata `v1.15.1` LISTA PARA REVISIÓN DEL PROPIETARIO (`GO` para revisión local / opcional Preview).**

1. Revisa la aplicación en **`http://127.0.0.1:4173/`** y este informe.
2. Si la das por buena, decide si deseas:
   - **Paso A:** Integrar `release/v1.15.1` en `feat/v1-15-1-phase-a` / PR `#8` y validar en Preview.
   - **Paso B:** Mantener la espera antes de cualquier *merge* a `main` / despliegue de Production.
