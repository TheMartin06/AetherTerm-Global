# AetherTerm GLOBAL v1.15.1 — Validación Funcional con Playwright (Opción D)

- **Fecha (UTC):** `2026-12-31T12:18:03Z`
- **Rama activa:** `release/v1.15.1`
- **Commit base:** `a200f7cce5c739773c1f0560c0e134e3f7004777` (`a200f7c`)
- **Entorno de ejecución:** Local aislado (offline respecto a servicios externos)
- **Motor de pruebas:** `playwright-core` instalado exclusivamente en un directorio temporal externo (`scratch/pw-runner`) utilizando Google Chrome local (`C:\Program Files\Google\Chrome\Application\chrome.exe`)
- **Impacto en dependencias del repositorio:** Ninguno (`package.json` y `package-lock.json` sin cambios)
- **Datos utilizados:** Fixtures estrictamente sintéticos mediante `page.route()` (0 llamadas a Trading 212 Live, 0 credenciales reales de Auth0, 0 escrituras en Neon, 0 despliegues en Vercel)
- **Veredicto:** **16/16 PASS** (tras corregir 1 defecto responsive real en móvil detectado en la primera pasada: `E2E-12` `23px` → `0px`)

---

## 1. Resumen Ejecutivo

En cumplimiento de la **Opción 1 (D)**, se creó la rama `release/v1.15.1` exactamente desde `a200f7c` sin alterar `main`, PR `#7`, PR `#8`, `vercel.json`, variables de entorno, dominios, aliases ni Production.

Se diseñó y ejecutó una batería funcional E2E de 16 casos con Playwright Chromium real sobre una copia local de los estáticos de AetherTerm GLOBAL v1.15.1:

- **Primera pasada:** `15/16 PASS`, `1 FAIL` (`E2E-12`: desbordamiento horizontal móvil de `23px` en viewport `390×844` causado por `whitespace-nowrap` incondicional en `renderMarketHoursGrid()`).
- **Corrección aplicada:** Cambio quirúrgico en `app.js` (líneas `5454-5458`) para permitir envoltura fluida en pantallas estrechas sin alterar el diseño en escritorio/tablet.
- **Segunda pasada:**
  - `node --check app.js`: **PASS**
  - `git diff --check`: **PASS**
  - Suite unitaria completa (`node --test`): **681/681 PASS** (`77` suites, `0` fallos, `0` omitidos)
  - Batería Playwright (`node run-e2e.mjs`): **16/16 PASS** (`0` fallos, `0` excepciones `pageerror` no capturadas en los 6 contextos de navegador)

---

## 2. Resultados por Caso de Prueba (`E2E-01` a `E2E-16`)

| ID | Prueba | Estado inicial | Estado final | Evidencia / Detalle |
| :--- | :--- | :---: | :---: | :--- |
| `E2E-01` | Carga inicial escritorio, título `v1.15.1`, badge de cabecera y tiempos de carga | PASS | **PASS** | `title OK, badge OK, DCL=236ms, load=309ms` |
| `E2E-02` | Banner `PREVIEW · T212 LIVE (SOLO LECTURA)` visible y auto-polling desactivado en Preview | PASS | **PASS** | `banner="PREVIEW · T212 LIVE (SOLO LECTURA)"` |
| `E2E-03` | Franja de cartera sintética poblada correctamente | PASS | **PASS** | `total=1225.50 EUR, free=25.50 EUR, ppl=+120.00 EUR` |
| `E2E-04` | Pestañas rápidas, buscador, dossier y selector de modo de calculadora | PASS | **PASS** | Todas las pestañas, búsqueda, drawer dossier y cambio de modo interactivos |
| `E2E-05` | Subpestañas de Rendimiento y lectura de conciliación | PASS | **PASS** | `known="Parcial · +135.25 EUR"` |
| `E2E-06` | Modal *Historial de Versiones* muestra `v1.15.1` y cierra limpiamente | PASS | **PASS** | `version modal open/content/close OK` |
| `E2E-07` | Cooldown del botón *Actualizar* evita ráfagas de llamadas upstream | PASS | **PASS** | `summary calls delta on double click = 0` |
| `E2E-08` | Desbordamiento horizontal escritorio (`1440×900`) | PASS | **PASS** | `overflow=0px` |
| `E2E-09` | Cierre de sesión (`POST /api/auth/logout`) limpia claves financieras en `localStorage` y conserva clave no financiera | PASS | **PASS** | `logoutCalls=1, keysCleared=true, path=/logged-out.html` |
| `E2E-10` | Cero excepciones `pageerror` no capturadas en sesión de escritorio | PASS | **PASS** | `pageerrors=0, consoleErrors=6` (ver sección 5) |
| `E2E-11` | Responsive tablet (`768×1024`) sin desbordamiento | PASS | **PASS** | `overflow=0px, pageerrors=0` |
| `E2E-12` | Responsive móvil (`390×844`), 5 pestañas operativas y sin desbordamiento | **FAIL (`23px`)** | **PASS** | `overflow=0px, 5 tabs OK, pageerrors=0` |
| `E2E-13` | Estado vacío de cartera (`0 EUR`, `0` posiciones) | PASS | **PASS** | `empty state OK, pageerrors=0` |
| `E2E-14` | Respuesta HTTP `429` con `Retry-After` manejada sin fallo ni fuga interna | PASS | **PASS** | `429 graceful, no internal leak, pageerrors=0` |
| `E2E-15` | Respuesta HTTP `500` manejada sin bloqueo ni fuga de secretos | PASS | **PASS** | `500 graceful, pageerrors=0` |
| `E2E-16` | Latencia simulada (`350ms` por llamada API) con peticiones acotadas | PASS | **PASS** | `elapsed=1997ms, apiCalls=12, pageerrors=0` |

---

## 3. Cobertura Funcional Verificada

- **Navegación y pantallas:** Carga inicial en escritorio (`1440×900`), tablet (`768×1024`) y móvil (`390×844`), incluyendo las 5 pestañas móviles.
- **Formularios, filtros y controles:** Campo de búsqueda, pestañas rápidas, apertura/cierre del dossier, cambio de modo de calculadora, botón *Actualizar* con cooldown activo.
- **Tablas y subvistas financieras:** Franja de cartera sintética, subpestañas de Rendimiento y visualización coherente del estado `Parcial` de conciliación.
- **Modales:** Apertura, verificación de identificador `v1.15.1` y cierre limpio de *Historial de Versiones*.
- **Estados borde:** Cartera vacía (`0 EUR`, `0` posiciones), respuesta `429 Retry-After`, error de servidor `500` y throttling de red (`350ms`).
- **Flujo de sesión simulado:** `POST /api/auth/logout`, redirección a `/logged-out.html`, borrado de claves financieras de `localStorage` y preservación de clave no financiera de notas de usuario.
- **Integridad visual y rendimiento básico:** Sin desbordamientos horizontales en los tres tamaños evaluados; `DCL=236ms`, `load=309ms` en entorno local con datos sintéticos; 12 llamadas API acotadas en escenario de throttling (`1997ms`).

---

## 4. Capturas y Evidencias

Todas las evidencias gráficas y el JSON bruto se conservan fuera del repositorio Git para evitar aumentar innecesariamente el tamaño del historial:

- **Resumen JSON:** [results.json](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/results.json)
- **Escritorio inicial (`1440×900`):** [01-desktop-initial.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/01-desktop-initial.png)
- **Escritorio — Rendimiento:** [02-desktop-performance.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/02-desktop-performance.png)
- **Modal Historial de Versiones (`v1.15.1`):** [03-desktop-version-modal.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/03-desktop-version-modal.png)
- **Pantalla `/logged-out.html`:** [04-logged-out.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/04-logged-out.png)
- **Tablet (`768×1024`):** [05-tablet.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/05-tablet.png)
- **Móvil (`390×844` tras corrección):** [06-mobile.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/06-mobile.png)
- **Diagnóstico móvil:** [06-mobile-diag.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/06-mobile-diag.png)
- **Estado vacío (`0 EUR`, `0` posiciones):** [07-empty-state.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/07-empty-state.png)
- **Estado error HTTP `500`:** [08-error-500.png](file:///C:/Users/Ivan7/.gemini/antigravity/brain/0941cf85-6e6b-40c5-be0a-7efa1856a125/scratch/pw-runner/evidence/08-error-500.png)

---

## 5. Incidencias Encontradas y Gravedad

| ID | Gravedad | Estado | Descripción | Acción |
| :--- | :---: | :---: | :--- | :--- |
| `INC-01` | **Media/Baja** | **Corregida** | En móvil (`390×844`), `renderMarketHoursGrid()` aplicaba `whitespace-nowrap` incondicional a las etiquetas de estado de sesión bursátil, causando un desbordamiento horizontal de `23px` (`scrollWidth: 413px` vs `390px`). | Corregido en `app.js:5454-5458` (`flex-wrap`, `gap-x-2 gap-y-0.5`, `min-w-0`, `truncate`, `sm:whitespace-nowrap text-right min-w-0`). Verificado `overflow=0px` y `681/681` tests unitarios en verde. |
| `INC-02` | Baja / Info | No modificada | Aviso de consola en `vercel.json`: *`The Content Security Policy directive 'upgrade-insecure-requests' is ignored when delivered in a report-only policy.`* (emitido 2 veces en la sesión de escritorio). | Documentado únicamente; no se modifica `vercel.json` sin autorización expresa. |
| `INC-03` | Baja / Info | No modificada | Se observaron peticiones iniciales duplicadas a `/api/news` que diferían únicamente en el parámetro cache-buster `_t=`. | Documentado como posible optimización futura para evitar carga redundante. |
| `INC-04` | Info (E2E) | Esperada | De los 6 mensajes `consoleError` de `E2E-10`: 2 corresponden a `INC-02` (CSP-Report-Only), 1 a bloqueo intencionado de recurso externo (`net::ERR_FAILED`) y 3 a `404` sobre `/api/ai` (endpoint no simulado en el runner offline; la interfaz degrada limpiamente sin `pageerror`). | Sin cambios en la aplicación. |
| `T-05` | Conciliación financiera | `PARCIAL` | Residual pendiente de `−0,27 EUR` ya documentado en V11. `computeKnownPerformanceTotal` se mantiene intacto y no se incorpora `fxConversionFeeAccountAmount` (`−0,9129 EUR`) de forma aislada. | Mantener como deuda documentada; no alterar el motor financiero para ocultarlo. |

---

## 6. Correcciones Realizadas

1. **Código de aplicación (`app.js:5454-5458`, rama `release/v1.15.1`):**
   - Contenedor de fila de mercado: añadidas `flex-wrap`, `gap-x-2 gap-y-0.5` y `min-w-0`.
   - Nombre de sesión: añadidas `min-w-0 truncate` y `shrink-0` en el indicador circular.
   - Etiqueta de estado: sustituido `whitespace-nowrap` por `sm:whitespace-nowrap text-right min-w-0`.
   - No se ha modificado ninguna fórmula financiera, contrato de API, cabecera de seguridad ni `vercel.json`.
2. **Fixture del runner externo (`scratch/pw-runner/run-e2e.mjs`, fuera del repo):**
   - Se ajustó la respuesta sintética de `/api/quote` para devolver `1.10` en pares FX en lugar de un valor bursátil genérico.

---

## 7. Limitaciones de las Pruebas

- No se automatizó el login real contra **Auth0** ni el flujo SSO de **Vercel**; la sesión y el logout se verificaron mediante simulaciones controladas y rutas mockeadas (los flujos reales en Preview ya fueron validados manualmente por el propietario).
- Los recursos de CDN externos fueron bloqueados intencionadamente en modo offline:
  - `cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js`
  - `cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js`
  - `s3.tradingview.com/tv.js`
  - `fonts.googleapis.com/css2`
  - `s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js`
- `/api/ai` no se simuló en `page.route()`, provocando `404` esperados que confirmaron degradación controlada sin fallos no capturados.
- No se probaron llamadas reales a **Trading 212 Live**, ni persistencia real en **Neon**, ni el comportamiento del cron en **Vercel**.

---

## 8. Riesgos Pendientes y Estado de Ramas

- El ajuste de `app.js` para `E2E-12` reside únicamente en la rama local **`release/v1.15.1`** (no se ha hecho push). Si se decide integrarlo en la publicación definitiva, deberá incorporarse (por ejemplo mediante *cherry-pick* o *merge* autorizado) a `feat/v1-15-1-phase-a` / PR `#8`.
- **T-05** permanece en estado **`PARCIAL`** (`−0,27 EUR`).
- **PR `#7`** y **PR `#8`** siguen abiertos y sin fusionar; **`main`** permanece intacta en `eeca991`; **Production** (`dpl_DqoGDsTucdzwVi7kCBsDjWFxn3gi`) permanece intacta.
- `upgrade-insecure-requests` en `Content-Security-Policy-Report-Only` (`INC-02`) y la doble llamada inicial a `/api/news` (`INC-03`) quedan anotados para una iteración futura autorizada.
