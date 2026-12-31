# AetherTerm GLOBAL v1.15.1 — Informe Final de Aceptación y Cierre

- **Fecha (UTC):** `2026-12-31T12:44:03Z`
- **Rama probada:** `release/v1.15.1`
- **Commit base probado:** `7537d8b1d766026660e75c1b8593440888a6bad0` (`7537d8b`)
- **Entorno de revisión local (activo):** `http://127.0.0.1:4173/` (sintético, aislado, sin llamadas a servicios financieros reales)
- **Veredicto final:** **`READY WITH DOCUMENTED LIMITATIONS`**

---

## 1. Preparación y Límites de Seguridad

- Confirmado estado limpio de `release/v1.15.1` en `7537d8b1d766026660e75c1b8593440888a6bad0`.
- Servidor local sintético respondiendo en `http://127.0.0.1:4173/` (`HTTP 200`, `130001` bytes).
- Todos los hosts externos fueron bloqueados explícitamente en Chromium (`cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `s3.tradingview.com`, `fonts.googleapis.com`).
- **Sin cambios** en `main`, PR `#7`, PR `#8`, `vercel.json`, variables de entorno, dominios, aliases, schedules, Neon, Auth0 ni Trading 212 Live. **Sin** `push`, *merge* ni despliegues.

---

## 2. Pantallas y Funcionalidades Probadas (Chromium real sobre `http://127.0.0.1:4173/`)

1. **Dashboard y cabecera:** título `v1.15.1`, banner `PREVIEW · T212 LIVE (SOLO LECTURA)`, tira de cartera (`1225.50 EUR`, `25.50 EUR` libre, `+120.00 EUR`), buscador universal (`Ctrl+K`), filtro rápido (`#quick-filter-input`), expansión de barra (`#btn-expand-quick`), favoritos (`#btn-toggle-favorite`), cambio de gráfico de respaldo (`#btn-toggle-fallback-chart`).
2. **Noticias (Radar):** cambio `Global` / `Activo`, refresco manual (`#btn-ai-refresh`) y verificación de deduplicación inicial (`precio del oro` + transición a `SYN1`, `0` duplicados idénticos).
3. **Calculadoras:**
   - Dimensionamiento (`INVEST` / `CFD`, `#t212-capital=1000`, `#t212-entry=100`, `#t212-sl=92`, `#t212-fx=0.90` → `2.083` acciones, `−15.00 €` riesgo `1.5%`, TP `116.00`, `+30.00 €` objetivo, sin `NaN`).
   - Interés compuesto de dividendos (`#dcalc-initial=1200`, `#dcalc-monthly=150`, `#dcalc-yield=4.5`, `#dcalc-years=10` → **`26857.73 EUR`**, **`1078.51 EUR/año`**).
4. **Inteligencia de cartera:** botón *"Analizar cartera"* (`#portfolio-intelligence-refresh`) poblado con `1200,00 €`, `25,50 €`, `2` posiciones, `58.0 %` mayor posición, `100.0 %` top 5, `1.9` efectivas (`HHI: 5128`).
5. **Cartera y posiciones:** `SYN2` EUR (`~696.0 EUR`, `58.0%`) + `SYN1` USD (`~504.0 EUR`, `42.0%`) = **`1200 EUR`**, ordenación (`#portfolio-sort-select`, `4` opciones probadas).
6. **Rendimiento y conciliación:** pestaña `Capital & Realizado` verificada aritméticamente al céntimo (`Realizado 15.25 + No real. 120.00 + Div. 18.40 + Intereses 0.50 + Costes ejec. −0.75 = +153.40 EUR`; referencia `1225.50 − 1072.60 = +152.90 EUR`; diferencia `−0.50 EUR` mostrada honestamente como `Parcial`).
7. **Dividendos, Asignación y Diario de Órdenes:** filtros (`#div-filter-ticker`, `#orders-filter-side`), gráfico mensual de cobros (`May 26: +18.40 EUR`), previsión anual (`~18.40 EUR`), y verificación de exportación CSV bloqueada (`exportsEnabled: false`).
8. **Vigilancia y Evolución (Neon + Local):** `6` botones de periodo (`1D`, `1W`, `1M`, `3M`, `6M`, `1Y`), chip `Neon · identidad estable`, **`Neon 3 · Local 1`**, gráfica evolutiva (`1210` → `1218` → `1225.50 EUR`, `+15.50 EUR / +1.28%`).
9. **Cierre, Backup y Horarios:** resumen de copia local y grid de bolsas con envoltura móvil verificada.
10. **Modales (4):** *Historial de Versiones* (`#changelog-modal`), *Trading 212 · Conexión segura* (`#t212-modal`), *API Key Gemini* (`#apikey-modal`) y *Gestor de tickers* (`#ticker-manager-modal`) abiertos, validados y cerrados limpiamente.
11. **Responsive:** escritorio `1440×900`, tablet `768×1024` y móvil `390×844` (5 pestañas + grid de horarios de bolsa).

---

## 3. Resultados por Escenario de Aceptación (`ACC-01` a `ACC-14`)

| ID | Escenario | Resultado | Detalle |
| :--- | :--- | :---: | :--- |
| `ACC-01` | Dashboard, banner Preview y deduplicación inicial `/api/news` | **PASS** | `newsInitial=2 (0 dupes)` |
| `ACC-02` | Filtros rápidos, expandir barra, búsqueda, favoritos y gráfico | **PASS** | Todos interactivos |
| `ACC-03` | Radar de noticias `Global`/`Activo` y refresco manual | **PASS** | Render y refresco OK |
| `ACC-04` | Calculadora dimensionamiento (`INVEST`/`CFD`, dossier, `FX=0.90`) | **PASS** | `2.083 uds`, `−15.00 €`, `+30.00 €` |
| `ACC-05` | Inteligencia de cartera (*Analizar cartera*) | **PASS** | `intelLoaded=true` |
| `ACC-06` | Cartera, posiciones y selector de orden (`4` opciones) | **PASS** | `total=1200 EUR` exactos |
| `ACC-07` | Rendimiento y conciliación exacta | **PASS** | `Parcial · +153.40 EUR` verificado |
| `ACC-08` | Dividendos y calculadora de reinversión | **PASS** | `26857.73 EUR`, `1078.51 EUR/año` |
| `ACC-09` | Asignación, filtros de órdenes y bloqueo CSV | **PASS** | `exportHidden=true` |
| `ACC-10` | Vigilancia y periodos + chip `Neon · identidad estable` | **PASS** | `6` periodos, `Neon 3 · Local 1` |
| `ACC-11` | Sección cierre, backup local y horarios de bolsa | **PASS** | Visible y legible |
| `ACC-12` | Apertura y cierre de los 4 modales | **PASS** | Sin overlays bloqueados |
| `ACC-13` | Tablet `768×1024` en todas las secciones | **PASS** | `maxOverflow=0px` |
| `ACC-14` | Móvil `390×844` (5 pestañas + regresión horarios `23px`) | **PASS** | `maxOverflow=0px` |

- **Errores JS (`pageerror`):** `0`
- **Peticiones locales fallidas (`>= 400`):** `0`
- **Warnings de consola:** `0`
- **Errores de consola:** `2` (esperados: aviso CSP-Report-Only `upgrade-insecure-requests` y bloqueo intencional de recurso CDN externo `net::ERR_FAILED`).

---

## 4. Resultados de Todas las Pruebas Automatizadas

| Comprobación | Resultado | Detalle |
| :--- | :---: | :--- |
| **`npm run build:css`** | **PASS** | `Done in 1899ms` (reproducible) |
| **`npm audit --audit-level=high`** | **PASS** | **`0` vulnerabilidades** |
| **`node --test`** | **PASS** | **`681 / 681` PASS** (`77` suites, `0` fail, `0` cancelled, `0` skipped, `2365.9ms`) |
| **`node --check`** | **PASS** | **`91` archivos `.js` + `tests/e2e/aetherterm.e2e.mjs`** |
| **`git diff --check`** | **PASS** | Sin incidencias |
| **Playwright E2E (`tests/e2e/aetherterm.e2e.mjs`)** | **PASS** | **`24 / 24` PASS**, `0` fail |
| **Walkthrough interactivo (`walkthrough.mjs`)** | **PASS** | **`14 / 14` PASS**, `0` fail |

---

## 5. Problemas Encontrados y Correcciones Realizadas

No se detectaron **nuevos defectos en el código de producción de la aplicación** durante esta aceptación real.

Lo único corregido durante la fase fue el **contrato sintético de mocks en `tests/e2e/aetherterm.e2e.mjs`** (para reflejar exactamente el backend real de AetherTerm):
1. Enrutado correcto de `/api/t212?section=history&name=<orders|dividends|transactions>` con `hasMore: false`, `nextCursor: null`, `pagesFetched: 1`.
2. Incorporación de `currency: "EUR"` por fila individual en `SYNTH_SNAPSHOTS` (requerido por `filterSnapshotsByPeriod()` en `app.js:5030`).
3. Estructura real `{ connected: true, account, composition }` en `/api/portfolio-intelligence`.
4. Aserción aritmética exacta `+153.40 EUR` en `E2E-06` y `ACC-07` (`15.25 + 120.00 + 18.40 + 0.50 − 0.75 = 153.40 EUR`).

---

## 6. Estado Financiero y T-05

- **`computeKnownPerformanceTotal`:** sin modificaciones.
- **T-05:** permanece en estado **`PARCIAL`** con residual documentado de **`−0,27 EUR`** (costes de ejecución `−4,22 EUR`, efectivo EUR corroborado `1,47 EUR`, coste base abierto `1.611,80 EUR`, `fxConversionFeeAccountAmount = −0,9129 EUR` excluido). No se ocultó ni se forzó ninguna conciliación artificial.
- **Coherencia con fixtures sintéticos:** verificada al céntimo en cartera (`1200 EUR`), calculadora de dimensionamiento (`2.083 uds / −15.00 € / +30.00 €`), dividendos (`+18.40 EUR` YTD, `~1.50%` yield), interés compuesto (`26857.73 EUR` a 10 años) y resumen de rendimiento (`+153.40 EUR`).

---

## 7. Problemas Pendientes y Limitaciones

- **Aviso CSP `upgrade-insecure-requests` en `Content-Security-Policy-Report-Only`:** advertencia estándar de navegador; `vercel.json` no se modificó por restricción de alcance. Resolver cuando la política CSP pase a *enforcing*.
- **Simulaciones locales:** Auth0 (`login`/`logout`/`401`/`403`/cookies/CSRF), Trading 212 Live (`429`/`500`/históricos) y Neon (`snapshots`) se validaron mediante pruebas unitarias/integración (`681/681`) y mocks sintéticos offline (`24/24` + `14/14`). Los recursos externos de CDN (`three.min.js`, `topojson-client`, `tv.js`, Google Fonts) se bloquearon en offline.
- **Integración remota pendiente de decisión del propietario:** `release/v1.15.1` contiene el cierre completo únicamente en local; `main`, PR `#7`, PR `#8` y Production (`dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`) permanecen intactos.

---

## 8. Capturas Representativas (fuera del repositorio)

- **Dashboard:** [01-dashboard.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/01-dashboard.png)
- **Inteligencia:** [02-intelligence.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/02-intelligence.png)
- **Cartera:** [03-portfolio.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/03-portfolio.png)
- **Dividendos y calculadora:** [05-dividends-and-calc.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/05-dividends-and-calc.png)
- **Noticias:** [10-news.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/10-news.png)
- **Calculadora de posición:** [11-calculator.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/11-calculator.png)
- **Vigilancia y Evolución (Neon + Local):** [08-vigilance.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/08-vigilance.png)
- **Cierre y horarios (escritorio):** [09-closing-market-hours.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/09-closing-market-hours.png)
- **Tablet (`768×1024`):** [12-tablet.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/12-tablet.png)
- **Móvil (`390×844`):** [13-mobile-chart.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/13-mobile-chart.png) · [14-mobile-portfolio.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/14-mobile-portfolio.png) · [16-mobile-market-hours.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/16-mobile-market-hours.png)
- **JSON de aceptación:** [acceptance-report.json](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-acceptance/evidence/acceptance-report.json)

---

## 9. Veredicto Final

### **`READY WITH DOCUMENTED LIMITATIONS`**

AetherTerm GLOBAL v1.15.1 está funcionalmente estable, visualmente verificada en escritorio/tablet/móvil (`0px` overflow), con todas las pruebas automatizadas en verde (`681/681` unitarias/integración, `24/24` Playwright E2E, `14/14` aceptación interactiva, `0` vulnerabilidades altas, `build:css` reproducible) y lista en **`http://127.0.0.1:4173/`** para revisión final y decisión de publicación del propietario. Las únicas limitaciones documentadas son el residual honesto `T-05` (`PARCIAL`, `−0,27 EUR`), el aviso informativo CSP-Report-Only en `vercel.json` y el carácter simulado offline de Auth0/T212/Neon en esta prueba.
