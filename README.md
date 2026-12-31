# AetherTerm GLOBAL

Terminal web de análisis financiero y cartera. La versión publicada integra Trading 212, consulta de cotizaciones y noticias, vistas de dividendos y rendimiento, inteligencia de cartera, snapshots históricos y PWA.

## Estado

- **Versión publicada:** [v1.14.0](https://github.com/TheMartin06/AetherTerm-Global/pull/6) *(en `main`, commit base `eeca991`)* / release previa [v1.13.0](https://github.com/TheMartin06/AetherTerm-Global/releases/tag/v1.13.0)
- **v1.15.0-rc1 — Release Candidate en Preview ([PR #7 Draft](https://github.com/TheMartin06/AetherTerm-Global/pull/7)):** rama `feat/v1-15-phase-a` (`e518f90`) sobre `eeca991`, desplegada en [Preview](https://aetherterm-global-preview.vercel.app/) (`dpl_5vnrKcQqaf5fitFFituWGg2dDE7u`). Incorpora correcciones financieras de Fase A (`GBp`/`GBX`/`GBP`, ledger y costes de ejecución `fill.taxes[]`), XIRR Fase B/B.1 (`C1–C4` + `C5` conservador IEEE-754, rango `−99%` a `+1.000%`), `GET /api/snapshots` solo lectura, guarda de cron en Preview, protección CSRF `POST` en logout, fallback Gemini en `404`, guarda `tpPrice <= 0` en cortos, saneamiento de errores `500`, `.gitignore`, iconos PWA, ajustes responsive móvil y salvaguardas de Trading 212 Live en Preview (caché 45 s, cooldown 5 s, backoff monotónico HTTP `429`, bloqueo opt-in de exportaciones CSV, banner `PREVIEW · T212 LIVE (SOLO LECTURA)`, polling automático desactivado en Preview, limpieza de `localStorage` financiero en logout). CI verde (`662/662` tests, `0` vulnerabilidades). Producción sigue intacta en `v1.14.0` (`eeca991`).
- **v1.15.1 — estabilización y corte de versión en Preview ([PR #8](https://github.com/TheMartin06/AetherTerm-Global/pull/8)):** rama `feat/v1-15-1-phase-a` sobre `e518f90`. Incorpora ventana tolerante a jitter de Vercel Schedules para snapshots diarios de posiciones (`lib/position-snapshots.js`), unificación de `Cache-Control: private, no-store, max-age=0` en `lib/auth-routes.js`, saneamiento `500` y timeouts en `api/position-snapshots.js`, endurecimiento de `api/portfolio-intelligence.js` (backoff monotónico HTTP `429` + `Retry-After`, deduplicación `inFlight`, errores de red saneados y cachés acotadas), corrección de mojibake y sanitización de enlaces en `api/news.js`, timeouts y caché acotada en `api/quote.js`/`api/resolve.js`, deduplicación de impuestos de ejecución sin nombre en `lib/performance-ledger.js`, suite sintética de diagnóstico T-05 (`tests/t05-residual-diagnostics.test.js`), `.gitattributes` (`eol=lf`), tolerancia CRLF en tests de Windows y corte de versión `1.15.1` (`index.html`, `sw.js` `CACHE_NAME = "aetherterm-v1.15.1"`, [CHANGELOG.md](./CHANGELOG.md)). Auditoría, cierre técnico, validación del propietario, hoja de ruta y release readiness en [V1_15_1_AUDIT_AND_ISOLATION.md](./V1_15_1_AUDIT_AND_ISOLATION.md), [V1_15_1_OVERNIGHT_STABILIZATION_REPORT.md](./V1_15_1_OVERNIGHT_STABILIZATION_REPORT.md), [V1_15_1_NEXT_PHASE_REPORT.md](./V1_15_1_NEXT_PHASE_REPORT.md), [V1_15_1_FINAL_CLOSURE_AUDIT.md](./V1_15_1_FINAL_CLOSURE_AUDIT.md), [V1_15_1_OWNER_FINAL_VALIDATION.md](./V1_15_1_OWNER_FINAL_VALIDATION.md), [V1_15_1_FINAL_RELEASE_READINESS.md](./V1_15_1_FINAL_RELEASE_READINESS.md) y [V1_15_2_TECHNICAL_ROADMAP.md](./V1_15_2_TECHNICAL_ROADMAP.md). Investigación activa **T-05 cerrada en V11** con estado **`PARCIAL`**: residual reducido de `−4,48` a **`−0,27 EUR`** tras incluir `executionTaxAccountAmount` (`−4,22 EUR`), efectivo `EUR` corroborado (`1,47 EUR`), coste base (`1.611,80 EUR`) y diferencia depósitos netos web/API (`1,77 EUR`); fórmula intacta y `fxConversionFeeAccountAmount` excluido.
- **v1.14.0 — cerrada:** `v1.14.0-dev39` fusionada en [PR #6](https://github.com/TheMartin06/AetherTerm-Global/pull/6) (`eeca991`).
- **Producción:** [aetherterm-global.vercel.app](https://aetherterm-global.vercel.app/)
- **Repositorio:** [TheMartin06/AetherTerm-Global](https://github.com/TheMartin06/AetherTerm-Global)
- **v1.13.0:** publicada y desplegada en [Vercel Production](https://aetherterm-global.vercel.app/), desde el commit `9845f58493db1b9f7e73a094294f728bad4bd8d5`. CI pasó **460/460 pruebas** y `npm audit` no encontró vulnerabilidades. La conciliación contable de la cuenta sigue pendiente: algunos movimientos externos no tienen importe/conversión histórica verificable en EUR y Modified Dietz necesita snapshots persistidos suficientes; la aplicación mantiene XIRR y Modified Dietz como no comparables cuando falta evidencia.

## Qué incluye v1.12.0

- Composición y concentración de cartera desde Trading 212: pesos, mayores posiciones, HHI, número efectivo y exposición por divisa y tipo.
- Capturas históricas diarias por instrumento, comparación entre fechas y exportación CSV.
- Historial de órdenes, dividendos y transacciones con deduplicación, paginación progresiva, estado parcial explícito y respeto de límites de consulta.
- Panel de rendimiento que distingue P&L realizado y no realizado, dividendos, intereses y efecto de divisa según disponibilidad de los datos. Los importes ausentes o no comparables no se convierten en cero.
- Análisis de noticias con Gemini, usando `gemini-helium` como primera opción y fallback a otros modelos compatibles.
- Inicio de sesión de propietario mediante Auth0 y funciones de servidor desplegadas en Vercel.

## Arquitectura

- Frontend en HTML, CSS y JavaScript sin framework; Tailwind se compila localmente.
- Funciones Node.js en Vercel para autenticación, Trading 212, cotizaciones, noticias, Gemini, snapshots y tareas programadas.
- Neon PostgreSQL para snapshots históricos de cartera.
- La conexión con Trading 212 y las claves de Gemini se gestionan en el servidor. No introduzcas secretos en el repositorio ni en el navegador.

### Persistencia de snapshots

La migración `migrations/001_portfolio_position_snapshots.sql` crea las tablas `portfolio_position_snapshots` y `portfolio_position_snapshot_items`.

**Aislamiento de entornos:** Production y Preview usan identidades estables de snapshots diferentes mediante `SNAPSHOTS_ACCOUNT_ID` y `SNAPSHOTS_ACCOUNT_SALT`, y sus variables de conexión/ejecución se configuran por separado. Por diseño, el Preview no hereda ni muestra el histórico Neon de Production. No copies el ID, salt ni secretos de Production a Preview. El Preview debe generar su propio histórico con sus propias ejecuciones de Vercel Schedules.

Vercel Schedules admite entornos Production y Preview y ofrece historial de ejecución por tarea. Para validar la persistencia de Preview, revisa `Observability → Schedules`, comprueba que las tareas estén activas y que sus ejecuciones terminen correctamente. La ausencia de filas de Production en Preview no es una regresión de código. Referencias: [Vercel Schedules](https://vercel.com/docs/schedules) y [entornos de despliegue](https://vercel.com/docs/deployments/environments).

## Variables de entorno

Configura los valores en el proveedor de despliegue. No guardes valores secretos en Git.

- Auth0: `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_BASE_URL`, `AUTH0_ALLOWED_EMAIL`, `AUTH_SESSION_SECRET`.
- Trading 212: `T212_API_KEY`, `T212_API_SECRET` cuando corresponda y `T212_ENV` (`live` o `demo` explícito).
- Gemini: `GEMINI_API_KEY`.
- Snapshots: `DATABASE_URL`, `CRON_SECRET` o `SCHEDULE_SECRET`; `SNAPSHOTS_ACCOUNT_ID` y `SNAPSHOTS_ACCOUNT_SALT` cuando se configure la identidad estable de la cuenta.

## Desarrollo local

Requisitos: Node.js y npm.

```bash
npm install
npm run build
node --test
```

Las pruebas usan el runner integrado de Node.js. Para validar integraciones reales se necesitan las variables de entorno correspondientes; no compartas credenciales en incidencias ni en el chat.

## Validación de v1.12.0

La release se publicó desde el merge commit `3dd4ded617622546baa9adb3e87b6ea07d43c4e4`. CI pasó para el código publicado, Gemini generó correctamente el bloque «Análisis IA» en Preview y producción quedó desplegada desde ese commit. La disponibilidad de servicios externos puede variar después del cierre.

## Cierre técnico de v1.13 y dirección de v1.14

La primera entrega de la infraestructura de atribución se considera candidata a cierre: explica las fuentes, separa movimientos internos y externos y evita presentar cifras no comparables como rentabilidad real. Para conciliar los movimientos antiguos y validar el P&L de esta cuenta se necesita un CSV original de Trading 212, anonimizado y con referencias de origen; no se debe inferir FX histórico ni corregir diferencias por aproximación.

La v1.14 deberá mejorar los estados vacíos, parciales y no comparables de todos los cuadrantes para que ningún panel parezca «ciego» sin explicar qué falta y cómo recuperarlo. DEGIRO y Trade Republic siguen en evaluación; no se anuncian como integraciones disponibles.

El alcance y las limitaciones están documentados en [V1_13_PERFORMANCE_ATTRIBUTION_PLAN.md](V1_13_PERFORMANCE_ATTRIBUTION_PLAN.md). La PR #3 se fusionó el 23-12-2026 y su trabajo forma parte de v1.13.0.

## Desarrollo de v1.14 — observabilidad y cobertura de datos

La planificación y auditoría inicial están en [V1_14_DASHBOARD_COVERAGE_PLAN.md](V1_14_DASHBOARD_COVERAGE_PLAN.md). El objetivo es que cada bloque del dashboard indique qué datos tiene, de qué fuente proceden, qué periodo cubren, cuándo se actualizaron y qué falta cuando no puede mostrar una cifra. El trabajo está abierto en [PR #6](https://github.com/TheMartin06/AetherTerm-Global/pull/6), inicialmente como borrador.

F1 conecta el contrato común a la cabecera de Trading 212, las posiciones abiertas y la inteligencia de cartera. Los estados distinguen configuración, consulta pendiente/en curso, lectura completa, cuenta sin posiciones, cobertura parcial, falta de comparabilidad, conciliación pendiente y error. La interfaz expone origen, número de posiciones, divisa y fecha de la última lectura; un fallo no borra los datos válidos anteriores y un array vacío solo se presenta como cartera vacía cuando la fuente ha confirmado la consulta.

F2 ya integra el estado común en la integridad del historial de rendimiento y en los indicadores de XIRR / Modified Dietz. Dividendos y órdenes tienen estados accesibles independientes. Los totales de dividendos solo muestran cero cuando la fuente confirma que la sección terminó y no quedan importes sin convertir ni distribuciones sin clasificar; los subtotales incompletos se etiquetan como parciales. Los ajustes fiscales y las devoluciones de capital se mantienen separados de los ingresos. Los intereses también identifican los subtotales cuando el historial de transacciones no está completo.

El reparto por divisa y mercado indica la cobertura de valoración. Cuando una o varias posiciones carecen de valoración positiva comparable, se ocultan los porcentajes para no presentar el subtotal valorado como si representara el 100 % de la cartera. Una lectura antigua se mantiene visible con su aviso de antigüedad. Los cambios reutilizan las colecciones ya cargadas y no añaden consultas a Trading 212 ni alteran las fórmulas contables existentes.

El adaptador de navegador y el contrato puro quedan incluidos en la caché estática del service worker, sin almacenar documentos HTML ni respuestas de API. GitHub Actions #1929, HEAD  f3f6a1a63aac8b48e4aae309515f36bbb8058635: **476/476 pruebas**, 0 fallos; compilación CSS reproducible, sintaxis JavaScript y auditoría de dependencias completadas correctamente.

F2 incorpora además estados para evolución persistida, histórico diario de posiciones y comparaciones entre capturas. La paginación de Neon solo se considera completa cuando el servidor confirma el final del conjunto y existe identidad estable; los límites, huecos, capturas parciales o erróneas y datos antiguos se señalan por separado. Los errores conservan la última serie válida. Los resultados vacíos solo se confirman con respuesta completa e identidad estable. Esta línea de desarrollo conserva los servicios actuales y no introduce proveedores de pago, órdenes de Trading 212 ni migraciones Neon. No se ha desplegado a Vercel Preview ni Production.

F3 cubre también los paneles P1. Cotizaciones y alertas distinguen lectura válida, precio antiguo, respuesta incompleta, activo no comparable y error; las alertas solo usan precios recientes de proveedores, nunca precios manuales o valores de entrada predefinidos. Noticias registra la respuesta de Google News RSS y Yahoo Finance por separado, diferencia vacío real de fallo/parcial y conserva el último feed válido. El globo 3D separa el estado de WebGL, la cartografía y las noticias que sí tienen coordenadas.

Las copias JSON indican expresamente que son locales del navegador: no incluyen credenciales, actividad de Trading 212 ni snapshots persistidos en Neon. Los CSV de cartera, distribuciones y órdenes muestran cobertura parcial cuando faltan valoraciones, conversiones o páginas; un historial no consultado no aparece como vacío confirmado. El resumen transversal situado al inicio del dashboard agrega los estados ya renderizados y no genera peticiones adicionales.

GitHub Actions #2134, HEAD 29a79519b78f49286a043474cb31c7603fa8241d: **543/543 pruebas**, 0 fallos; Tailwind reproducible, sintaxis JavaScript y auditoría de dependencias completadas correctamente. La última iteración impide que la búsqueda manual de activos asigne EUR o FX 1:1 sin divisa confirmada; se conserva el historial de pruebas del handler de cotizaciones. Build de interfaz v1.14.0-dev24. F1, F2, F3 y la auditoría estática F4 siguen implementadas en la rama.

La auditoría estática F4 ha comprobado 294 identificadores HTML sin duplicados, con versión visible v1.14.0-dev15 para distinguir el Preview futuro de la release publicada v1.13.0, la presencia de todos los destinos de estado del resumen transversal y la correspondencia exacta de los scripts locales con los recursos de caché del service worker. El service worker excluye documentos HTML, API y recursos externos. Se detectó y corrigió un fallback de divisa: si Yahoo Finance no comunica la divisa, la API ya no presupone USD ni trata una divisa ausente como EUR para el cambio de moneda.

No se ha fusionado PR #6 ni se han realizado despliegues a Vercel Preview o Production. La revisión visual en Preview sigue pendiente de autorización expresa. Los horarios regulares de mercado ya son sensibles a la zona horaria y al horario de verano. La validación de festivos, medias sesiones y cierres extraordinarios sigue pendiente; por eso la UI lo presenta como horario habitual orientativo y no como confirmación de mercado abierto. La versión publicada continúa siendo v1.13.0.

Fuentes oficiales para los horarios regulares: [BME SIBE](https://www.bolsasymercados.es/es/bme-exchange/horario-del-mercado.html), [Deutsche Börse Xetra](https://www.cashmarket.deutsche-boerse.com/cash-en/trading/Xetra/), [London Stock Exchange](https://www.londonstockexchange.com/en/press-releases/2026/london-stock-exchange-launch-lse-24) y [NYSE](https://www.nyse.com/trade/trading-information).

La interfaz de v1.14 sí recibe cambios deliberados: resumen global de cobertura en formato de franja discreta (en vez de otra tarjeta), estados de cobertura propios para noticias y globo, horarios locales por bolsa y una identificación visible del build de desarrollo. Se mantiene la estructura de paneles, el mapa 3D y los gráficos de velas; esta versión no pretende rehacer toda la navegación ni cambiar funciones ya existentes.

### Refinamiento visual v1.14 — cartera y concentración

La vista de inteligencia de cartera prioriza ahora tres métricas principales (capital invertido, efectivo disponible y número de posiciones), separa visualmente la concentración del capital y representa el peso de la mayor posición y del Top 5 mediante barras comparables. Los avisos metodológicos quedan plegados para reducir texto permanente. Los gráficos solo muestran proporciones cuando la valoración está completa; cuando no es comparable, la barra no simula un cero. Se mantiene la versión de desarrollo v1.14.0-dev15 y no se cambia la versión del esquema de backup.

### Refinamiento visual v1.14 — desglose del rendimiento

Se incorpora un gráfico horizontal de P&L realizado, P&L no realizado, distribuciones e intereses. Solo se dibuja cuando el resumen confirma que todos los componentes son completos y comparables; los datos ausentes no se sustituyen por cero y la escala se explica como comparación de magnitudes, no como porcentaje del resultado total. Las definiciones de los indicadores quedan plegadas en una sección desplegable. La compilación de desarrollo pasa a v1.14.0-dev15; la versión del esquema de backup continúa en v1.13.0.

### Refinamiento visual v1.14 — histórico mensual de ingresos

Se añade un gráfico de cobros mensuales reales (hasta 12 meses) filtrable por activo, divisa y modo bruto/neto. Solo agrupa registros con fecha y conversión a la divisa de cuenta; el gráfico se marca como subtotal cuando el historial o sus conversiones no están completos. Solo se dibujan meses con cobros registrados: un mes sin barra no se presenta como cero confirmado. Las previsiones futuras siguen separadas y nunca se mezclan con cobros históricos. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — simulador de reinversión

La calculadora de reinversión incluye una curva anual para comparar el capital aportado, el capital final sin reinversión y el capital final con reinversión. La gráfica usa las mismas filas que la tabla y los mismos cálculos de simulación; no incorpora cotizaciones ni predice resultados reales. Build de desarrollo: v1.14.0-dev15.

### Fiabilidad del gráfico mensual

El gráfico de ingresos mensuales marca como parcial un histórico cuya última lectura ya ha caducado o cuya reclasificación de distribuciones aún está pendiente. Para ordenar los cobros se utiliza paidOn o, cuando el mapeador del proveedor solo ofrece ese campo, dateTime. Así se evita presentar como completo un gráfico basado en una caché antigua o una clasificación aún no actualizada. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — distribución por anillos

Los paneles de divisa de cotización y mercado/bolsa pasan de barras repetidas a dos gráficos de anillo con leyenda compacta, porcentajes y valores. Los segmentos usan una paleta estable y una geometría SVG comprobable. El gráfico no se representa si los grupos no cuadran con el valor total de cartera; los estados parciales y no comparables mantienen su aviso sin inventar porcentajes. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — histórico de cartera

El panel de evolución compacta la procedencia y la cadencia en chips, y deja plegada la explicación metodológica. La curva incorpora un área de color tenue solo bajo intervalos observados; los huecos temporales grandes mantienen su línea discontinua y no se rellenan como si existieran muestras intermedias. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — vigilancia de precios

El panel de alertas incorpora un resumen de objetivos alcanzados y cobertura de cotizaciones, tarjetas por activo y una escala visual de desviación respecto al objetivo (±5%). La escala solo se dibuja con cotizaciones actuales verificables; los precios antiguos o no disponibles conservan su estado y no generan posiciones ficticias. Los objetivos y el umbral original de disparo (±0,5%) no cambian. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — estado de integraciones

Los modales de Trading 212 y Gemini presentan el estado como tarjetas visuales con indicador, etiqueta y entorno. En Trading 212 se distingue entre credenciales configuradas, consulta de cuenta, cobertura parcial y errores; Demo/Live se muestra por separado. En Gemini se informa de la presencia de la clave en el servidor sin afirmar que el servicio esté validado hasta solicitar un análisis. No se muestran ni solicitan secretos. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — resumen de cartera con cobertura

La cabecera de posiciones abiertas incorpora valor total, número de posiciones y cobertura de valoración. Cuando alguna posición no tiene divisa/FX comparable, se informa del valor conocido como subtotal y se suspenden los pesos porcentuales de todas las posiciones para evitar que el subconjunto valorado parezca representar el 100% de la cartera. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — tarjetas de posición con lectura de rentabilidad

Cada posición abierta incorpora una escala visual centrada en el punto de equilibrio para leer la variación frente al precio medio, con límites visibles de ±10%. La barra de peso de cartera utiliza un color neutral separado del color de rentabilidad, evitando mezclar dos conceptos. Cuando la rentabilidad no puede calcularse, no se dibuja marcador. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — navegación principal del dashboard

Se añade una navegación rápida para escritorio que enlaza directamente Mercado, Mapa 3D, Noticias, Inteligencia, Posiciones, Rendimiento, Vigilancia y Herramientas. Los enlaces utilizan destinos reales del documento, mantienen foco de teclado visible, respetan la preferencia de movimiento reducido y dejan margen de desplazamiento para la cabecera fija. La barra móvil existente no se modifica. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — resumen gráfico de cobertura global

El encabezado de la terminal presenta ahora tres contadores compactos (bloques correctos, bloques que requieren atención y pendientes) y una barra segmentada para interpretar la cobertura general de fuentes de un vistazo. El total se clasifica una sola vez entre los tres grupos; los estados vacíos se muestran como pendientes y los errores/valores antiguos permanecen en atención. El resumen reutiliza estados ya visibles, no lanza consultas adicionales. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — atribución de rendimiento con eje cero

El desglose de P&L realizado, P&L no realizado, dividendos e intereses utiliza ahora barras divergentes: las pérdidas parten del centro y avanzan a la izquierda; las ganancias avanzan a la derecha. La longitud se normaliza contra la mayor magnitud absoluta, no contra el resultado neto, y la cifra firmada permanece visible. La visualización solo aparece cuando los cuatro componentes y las conversiones son comparables. Build de desarrollo: v1.14.0-dev15.

### Refinamiento visual v1.14 — concentración de cartera por bloques

La sección Inteligencia añade una barra segmentada para interpretar de un vistazo qué parte del capital invertido corresponde a la mayor posición, a las posiciones 2–5 y al resto. Los valores se derivan de Top 1 y Top 5 del cálculo existente; la última sección absorbe el redondeo para completar el 100%. El efectivo se excluye expresamente porque el denominador del HHI y de los pesos es el conjunto de posiciones invertidas. El componente se oculta como no comparable si la valoración no está completa o si los porcentajes no cumplen 0 ≤ Top 1 ≤ Top 5 ≤ 100. Build de desarrollo: v1.14.0-dev16.

### Refinamiento visual v1.14 — resumen de evolución histórica

El histórico diario añade tres indicadores: último valor invertido completo, cambio de valoración desde la primera captura completa y número de observaciones completas en el intervalo. El cambio no se presenta como rentabilidad porque puede incluir aportaciones, retiradas, compras, ventas y movimientos de divisa. Solo se calculan extremos con capturas completas de la misma divisa; los registros parciales, fallidos y no comparables no contaminan el resumen. Build de desarrollo: v1.14.0-dev17.

### Refinamiento visual v1.14 — concentración histórica Top 1 / Top 5

La comparación entre capturas completas incorpora una lectura de cómo cambia el peso de la mayor posición (Top 1) y del conjunto de las cinco mayores (Top 5). Cada fecha calcula su propio ranking a partir de los pesos ya comparados; las diferencias se expresan en puntos porcentuales, no como rentabilidad. El panel solo aparece como dato comparable cuando ambas capturas están completas y los pesos de cada fecha suman aproximadamente el 100%. Reutiliza la consulta de comparación bajo demanda, sin peticiones adicionales a Trading 212. Build de desarrollo: v1.14.0-dev18.

### Integridad FX v1.14 — búsqueda manual de activos

Los activos añadidos desde la búsqueda universal ya no se inicializan artificialmente en EUR ni con un cambio 1:1. Los atajos conocidos llevan su divisa de cotización explícita; los resultados de Yahoo sin divisa confirmada quedan como `—` y sin conversión hasta que la cotización aporte una divisa y un FX verificables. Solo EUR confirmado arranca con conversión 1:1. Build de interfaz: v1.14.0-dev24.


La iteración dev20 alinea el estado del globo 3D con la cobertura real del feed de noticias: distingue una consulta no solicitada de un vacío confirmado, refleja carga y parcialidad, y marca como antigua la última lectura conservada cuando falla una actualización. El estado del mapa se recalcula al cambiar el estado del feed, sin nuevas peticiones ni cambios en la cartografía o en los marcadores.


### Auditoría financiera y cobertura multicartera (25-12-2026)

La revisión de los extractos ya disponibles identifica 106 líneas de «Tasa de cambio de divisa» en el primer extracto de Invest. Cada una tiene dos anotaciones de conversión a la misma hora (212 patas en total): 71 conversiones con HUF, 21 con USD y 14 con GBP. La coincidencia con los 106 movimientos externos sin conversión histórica en EUR es una hipótesis de conciliación fuerte, pero aún no se ha demostrado a nivel de referencia de API. No se convierte ni se corrige capital por aproximación.

Los registros de tipo `FEE` de la API se describen ahora como pendientes de atribución. El endpoint de transacciones solo documenta tipo, importe, divisa, fecha y referencia; la clasificación detallada de impuestos/costes está en los `taxes[]` de las ejecuciones. La interfaz ya no supone que todo `FEE` sea FX. El desglose exacto requiere enlazar ambos conjuntos con evidencia verificable.

La dirección de arquitectura es multicartera: Invest mediante API; CFD mediante exportación CSV oficial para actividad histórica/cerrada y extractos como capturas de posiciones abiertas; las transferencias internas emparejadas se eliminan únicamente en el consolidado, y siguen siendo flujos válidos en la vista individual de cada cuenta. El soporte CSV CFD aún no está implementado ni se da por probado.


### Inspección de conciliación de transacciones — dev22 (25-12-2026)

La vista Capital & Realizado incorpora una inspección de solo lectura de las transacciones recibidas desde Trading 212. Separa DEPOSIT/WITHDRAW sin conversión EUR verificable, registros FEE de tipo genérico, transferencias internas y tipos desconocidos. Muestra referencia, fecha, importe/divisa original y, solo cuando existe, el importe en la divisa de cuenta que el mapeador ya ha verificado. No calcula tipos de cambio, no infiere la naturaleza de FEE ni inventa la contraparte de TRANSFER. La inspección no cambia el cálculo de capital ni XIRR/Modified Dietz.


### Corrección de actualización del inspector (dev23, 25-12-2026)

La inspección de movimientos ahora fuerza una lectura local del historial al abrir su panel plegable. Esto evita que se quede mostrando el mensaje inicial cuando el historial ya se había cargado antes de abrir el panel. El identificador de render también incluye las referencias del primer y último movimiento, además del recuento y la hora de actualización. No se repite ninguna petición al broker por esta acción.


### Corrección de estado del inspector — dev24 (26-12-2026)

La inspección de movimientos no debe iniciar una sincronización al abrirse: el listener delegado de Rendimiento ignora los clics dentro del inspector. Si el historial aún está descargándose, el estado del inspector lo indica expresamente. Los estados vacíos no quedan cacheados como resultado final, para que las siguientes páginas del historial permitan reintentar el render.


### Corrección aislada del inspector — dev26 (27-12-2026)

La vista de inspección utilizaba `setText` sin declararlo en su propio ámbito; la función homónima de atribución financiera es local a otra función y no se comparte. Se añade un setter local al inspector. No cambia la sincronización, el mapeo de transacciones ni ningún cálculo financiero. Build de prueba: v1.14.0-dev32, basado en el snapshot estable dev24; los experimentos que causaron el error de alcance de dev25 no se arrastran.


### Exportación histórica CSV oficial — dev27 (27-12-2026)

Se añade un puente autenticado de solo lectura a los informes históricos oficiales de Trading 212. Permite solicitar un CSV de Invest con órdenes, transacciones, dividendos e intereses, consultar su estado respetando el límite de una consulta por minuto y descargarlo cuando Trading 212 lo marca como terminado. Las credenciales permanecen en servidor; el enlace firmado de descarga se valida y se consume desde el servidor. La interfaz no inicia la generación ni consulta el estado automáticamente: ambas son acciones manuales. El CSV todavía no se importa ni se usa para recalcular métricas.


### Exportación histórica CSV oficial — dev28 (27-12-2026)

La exportación de informes oficiales de Trading 212 se integra como acción POST de la función privada existente `/api/t212`; el GET de cartera e historial conserva su comportamiento. Se evita añadir una Serverless Function independiente para mantener el despliegue dentro del límite del plan Hobby. La solicitud y consulta del informe son acciones manuales; el CSV se descarga como evidencia de auditoría y no se importa automáticamente ni cambia métricas financieras.


### Exportación CSV por años naturales — dev32 (27-12-2026)

Se corrige el rechazo de intervalos de más de un año natural: Trading 212 admite como máximo un año natural por archivo CSV. AetherTerm divide ahora un intervalo amplio en tramos anuales y permite solicitar/descargar cada informe de forma secuencial. El identificador y el progreso se guardan en la sesión del navegador, sin almacenar credenciales. Se respeta el mínimo de 30 segundos entre solicitudes y 60 segundos entre consultas de estado. Los CSV se conservan como evidencia y no se importan ni alteran cálculos automáticamente.


### Auditoría de tarjeta y costes — 27-12-2026

El extracto independiente de tarjeta confirma 7 compras por un total de 135,35 EUR, coincidentes por importe y fecha con las siete líneas `Compra de tarjeta` de Invest. La tarjeta usa financiación Just-in-Time y el resumen de tarjeta excluye sus movimientos de financiación desde/hacia Invest: el gasto se contará una sola vez. Se documenta también la separación de costes Invest 2025 entre 3,29 EUR de costes de producto y 2,41 EUR de servicio; los registros API FEE no se tratarán todos como FX.


### Conciliación de transferencias Invest ↔ CFD/Crypto — 27-12-2026

Se han emparejado las 56 transferencias de Invest con sus contrapartes: 50 CFD exactas y 6 Crypto (cinco exactas y una con un segundo de diferencia). En CFD, el neto hacia Invest es +8,41 EUR. En Crypto, Invest aporta neto 6,14 EUR y la cuenta Crypto refleja resultado cerrado de -6,14 EUR. Son movimientos internos para el consolidado, pero siguen siendo entradas/salidas al medir únicamente Invest.


### Ajustes de conciliación — dev32 (27-12-2026)

Se amplía de forma estricta la validación del enlace de exportación Trading 212 a endpoints AWS S3 globales y regionales, manteniendo fijado el bucket `trading212-reports`. Los rechazos incluyen solo el host recibido como diagnóstico, nunca la URL firmada. En P&L por fills, un BUY sin campo de resultado se trata como cero realizado; un SELL ausente sigue pendiente. Los FEE se concilian con `taxes[]` únicamente si existe una coincidencia 1:1 única por fecha UTC, importe y divisa.


### Exportación CSV Trading 212 — dev32 (27-12-2026)

La descarga oficial devuelve un bucket S3 aleatorio por informe y región (por ejemplo, `<bucket>.s3.eu-central-1.amazonaws.com`). La validación ahora admite únicamente nombres de bucket DNS válidos en endpoints virtual-hosted S3 bajo el sufijo exacto `amazonaws.com`, conserva el endpoint path-style únicamente para el bucket documentado y mantiene HTTPS, sin userinfo, puerto, fragmento ni redirecciones. No se permite cualquier host ni cualquier dominio con apariencia de AWS.


### Conciliación de conversiones FX — dev32 (27-12-2026)

Se incorpora una identificación conservadora de conversiones internas cuando existen exactamente dos movimientos DEPOSIT/WITHDRAW con ID de origen, misma fecha UTC, importes de signo opuesto, monedas distintas y una única pata en la divisa base. El importe de la pata EUR se utiliza para obtener la conversión histórica de la otra pata; nunca se usa el FX actual. Los costes FEE solo se asocian a FX cuando la fecha y divisa encuentran una única conversión candidata. Las patas emparejadas dejan de contarse como aportaciones/retiros externos y continúan visibles en la inspección.


### Estado integrado de v1.14.0-dev32 y pendientes reales de cierre (28-12-2026)

- Build visible en index.html: v1.14.0-dev32; el service worker utiliza la caché aetherterm-v1.14-data-status-dev32.
- GitHub Actions run #52129921439, sobre HEAD 3686611d496a06d5bd357cbc809db5b8b8a48df8: Tests — success.
- Vercel Preview de la PR: https://aetherterm-global-git-feat-v1-14-data-c4ff30-aether-term-global.vercel.app/, estado READY comunicado el 28-12-2026. La revisión visual funcional/responsive sigue pendiente.
- Production continúa en v1.13.0. No se ha fusionado PR #6, modificado Neon ni ejecutado escrituras en Trading 212.
- Para cerrar la conciliación histórica de la cuenta falta descargar los informes CSV oficiales por año y verificar las referencias/IDs originales de movimientos, conversiones FX y FEE. Los archivos personales se deben revisar localmente y no subir al repositorio.
- Criterios de cierre: revisión visual de Preview en escritorio y móvil; conciliación de los CSV con identidad de origen (sin emparejar solo por importe/fecha); CI completa tras cualquier corrección; y publicación solo después de revisión expresa.


### Corrección del flujo Auth0 en dominios Preview — dev33 (28-12-2026)

Se ha localizado un fallo de origen cruzado en la autenticación de Preview: el enlace directo de una rama Vercel podía iniciar el login en un hostname, mientras que `AUTH0_BASE_URL` devolvía el callback al dominio estable de Preview. Las cookies `__Host-` son host-only, por lo que la cookie PKCE creada en el primer hostname no llega al callback del segundo. El endpoint de login ahora redirige primero al origen canónico configurado y solo después crea la transacción y su cookie. Se mantiene una URI de callback fija, sin permitir destinos proporcionados por el usuario. Build actualizado a `v1.14.0-dev33`; CI y nuevo Preview pendientes.


### Verificación de autenticación y Preview — dev33 (28-12-2026)

Se corrigió el fallo que se veía al volver de Auth0: la cookie temporal PKCE es host-only (`__Host-`), así que iniciar el login en el dominio de Preview por rama y devolver el callback al dominio canónico hacía que el navegador no enviase la cookie. El endpoint de inicio ahora redirige primero al origen canónico configurado y solo allí crea la cookie y la transacción.

- GitHub Actions [run #52292473289](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52292473289), HEAD `2192c9808b374d07c5a0f0115a399ade37d0d38e`: **583/583 pruebas**, cero fallos; Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript correctas.
- Vercel Preview: [URL por rama](https://aetherterm-global-git-feat-v1-14-data-c4ff30-aether-term-global.vercel.app/) y [dominio canónico](https://aetherterm-global-preview.vercel.app/). Deployment `dpl_4CVPFkDUEADR9SLBzt28xnztQafr` en estado `READY`; el alias canónico apunta a este deployment.
- Verificación HTTP: desde la URL por rama, `/api/auth/login` redirige al endpoint de login canónico sin emitir cookie temporal; desde el dominio canónico, el login emite la cookie y usa el callback canónico de Auth0. La ruta de sesión devuelve `authenticated: false` antes de iniciar sesión, que es el estado esperado.
- La corrección no cambia credenciales Auth0 ni relaja las protecciones de cookies. Production sigue en v1.13.0; no se ha fusionado PR #6, modificado Neon ni ejecutado escrituras en Trading 212.


### Revisión visual del Preview dev33 (28-12-2026)

Las capturas del usuario confirman que el login funciona y que la interfaz principal, globo, gráfico de mercado, noticias, composición de cartera, posiciones, dividendos, calendario y órdenes se renderizan. Las posiciones pasan a cobertura completa tras cargar los precios, y la conciliación inicial de composición queda verificada en la captura posterior.

Pendientes de producto antes de cerrar v1.14:
- La evolución histórica sigue marcada como parcial: la captura muestra 8 muestras locales y 0 procedentes de Neon, con huecos amplios. Debe verificarse la ejecución efectiva de Vercel Schedules y la persistencia en Neon; no se considera cerrada la automatización solo porque existan capturas locales.
- Revisar la consistencia del resumen superior y del panel de rendimiento con la misma marca temporal y explicar cualquier diferencia de conciliación entre retorno total y componentes.
- Desglosar qué fuentes explican los estados globales de atención y pendientes.
- Las alertas de precio no configuradas son un estado esperado mientras el propietario no defina reglas.
- Se ha sustituido una etiqueta visual heredada de v1.12.0 por el rótulo neutral Herramientas.
No se incluyen valores ni extractos financieros personales en esta documentación pública.


### Conciliación del rendimiento por componentes

El subtotal identificado suma P&L realizado, P&L no realizado, dividendos cobrados e intereses convertidos. No se etiqueta como resultado completo hasta compararlo con una referencia independiente: **valor actual de la cuenta − capital neto aportado a Invest**. La diferencia se muestra como pendiente de atribuir y no se asigna automáticamente a FX, comisiones o impuestos.

El desglose FX por posición es informativo y no se añade de nuevo al P&L no realizado agregado. Trading 212 define el P&L no realizado de posición como `walletImpact.currentValue - walletImpact.totalCost` en divisa de wallet y expone `walletImpact.fxImpact` como campo de impacto de cambio separado; el efecto FX se trata como explicación del valor, no como una suma adicional ([API de posiciones](https://docs.trading212.com/api/positions/getpositions)). El total de cuenta y el MWRR incluyen además dividendos, intereses, FX fees, impuestos y otros componentes ([definiciones de rendimiento de Trading 212](https://helpcentre.trading212.com/hc/en-us/articles/22435640547613-Portfolio-Charts)).


### v1.14.0-dev34 — conciliación financiera (28-12-2026)

El subtotal identificado (P&L realizado + no realizado + dividendos + intereses) se contrasta con una referencia independiente: valor actual de la cuenta menos capital neto aportado a Invest. La diferencia se muestra sin atribuir por defecto a FX, comisiones o impuestos. El subtotal solo se marca como conciliado cuando el desfase está dentro de 0,02 en divisa de cuenta y las fuentes están completas. El desglose FX por posición se mantiene informativo y no se suma de nuevo al P&L no realizado.


### Verificación desplegada de v1.14.0-dev34 (28-12-2026)

GitHub Actions [run #52313381556](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52313381556) terminó con 587/587 pruebas aprobadas, 0 fallos y 69 suites. El Preview Vercel deployment `dpl_2bJUMcgV55jZgyV2ePNg6bBRGek8` está `READY` desde el mismo commit `fe60f273c40a7c5ab74717dad1e7240d5a7775ec`, y el alias estable `aetherterm-global-preview.vercel.app` apunta a él. Se verificó el inicio de Auth0 con cookie PKCE en el host canónico.


### v1.14.0-dev35 — reconstrucción FX histórica y periodos parciales (28-12-2026)

El historial de transacciones de Trading 212 expone importe, divisa, fecha y referencia, pero no siempre el tipo de conversión ejecutado por operación. Para los registros extranjeros sin conversión del broker, el Preview puede consultar las series diarias de referencia del Banco Central Europeo y reconstruir una conversión estimada usando el último día disponible en o antes de la fecha de la operación, con un máximo de siete días de arrastre. Se conservan importe/divisa originales y la fuente `ECB_EXR_DAILY_REFERENCE`; no se presenta esa conversión como el tipo realmente ejecutado por Trading 212. El endpoint usa la sesión de propietario y no necesita enviar credenciales T212 al navegador.

La rentabilidad identificada puede mostrarse como `Estimado` cuando los componentes concilian numéricamente y la única aproximación remanente corresponde a tipos diarios BCE. Los registros sin fecha/tipo válido o sin serie histórica permanecen pendientes. Modified Dietz puede devolver el resultado del tramo de snapshots que sí tiene continuidad, indicando cobertura real y manteniendo estado `Parcial` si falta el inicio del periodo solicitado; los huecos grandes separan segmentos y no se agregan artificialmente. XIRR se marca como estimada si alguno de sus flujos depende del FX de referencia y como no calculable cuando no existe una raíz única.

Estas conversiones son solo de lectura y se calculan en memoria en el navegador; no se modifican transacciones, balance, snapshots, Neon ni la cuenta de Trading 212.


### v1.14.0-dev36 — Dietz parcial con tramo continuo demostrable (28-12-2026)

Modified Dietz puede mostrar el rendimiento de un único segmento continuo que sí tenga dos valoraciones válidas en la misma divisa, aunque exista una interrupción anterior por snapshots parciales, huecos largos o cambio de divisa. La cifra se etiqueta `Cobertura parcial` y se acompaña de fechas reales de inicio/fin; nunca se enlaza el tramo a través del hueco ni se declara completo. Si existen varios segmentos separados, no se presenta un retorno agregado que pudiera ocultar el salto.


### Verificación desplegada de v1.14.0-dev36 (28-12-2026)

GitHub Actions [run #52320795972](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52320795972) terminó con 598/598 pruebas aprobadas, 0 fallos y 70 suites. El Preview Vercel deployment `dpl_4W5WQ8C1MmEN62kN8kTzHqEQgHX1` está `READY` desde HEAD `2eb4c8511755ce859867dd5daa56885bc25cfa78`, y el alias estable `aetherterm-global-preview.vercel.app` apunta a ese deployment. Production permanece en v1.13.0; la PR #6 sigue en Draft.


### v1.14.0-dev37 — transporte robusto para tipos BCE (28-12-2026)

La captura funcional de dev36 mostró que los tipos históricos no llegaban al dashboard: los abonos en GBP/HUF/USD quedaban sin convertir y el detalle indicaba error del proveedor. El primer transporte consultaba directamente el endpoint CSV del BCE; en la comprobación el endpoint directo no respondió de forma utilizable. Se sustituye por una única consulta de rango a `https://api.frankfurter.dev/v2/providers/ecb/rates`, limitada expresamente al proveedor `ecb`, no al feed mezclado. La procedencia continúa siendo el tipo diario de referencia BCE y el transporte se registra aparte como `FRANKFURTER_ECB_PROVIDER`.

La llamada agrupa todas las divisas en una petición, conserva el rango y la caché de seis horas, valida cada observación (`base=EUR`, divisa solicitada, fecha y tipo positivo) y deja las divisas sin observaciones como no disponibles. El endpoint de aplicación comunica el HTTP/mensaje del proveedor en caso de error en vez de ocultarlo detrás de un texto genérico. Se mantiene la etiqueta `Estimado`: un tipo diario de referencia no demuestra el tipo ejecutado por Trading 212. No se escribe nada en Neon ni en el broker.


### Validación CI de v1.14.0-dev37 (28-12-2026)

GitHub Actions [run #52326053702](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52326053702), HEAD `6f642acecb618e5b682caabe12454665beb1bb63`: 601/601 pruebas aprobadas, 0 fallos y 70 suites. Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript correctas. Preview Vercel todavía pendiente de publicar este HEAD.


### Preview dev37 desplegado (28-12-2026)

Vercel Preview deployment `dpl_2xKfnXERm2CGjE3kLiehCLh5FZ8V` quedó `READY` desde el commit `57e90f292a4d76b62d33c54a5975c102927fc273`, región `fra1`; el alias estable `aetherterm-global-preview.vercel.app` se reasignó a ese deployment. GitHub Actions [run #52326247396](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52326247396) terminó con 601/601 pruebas, 0 fallos, 70 suites. El código de la app coincide con el HEAD desplegado; el commit posterior solo actualiza documentación. Production continúa en v1.13.0 y PR #6 sigue en Draft.


### v1.14.0-dev38 — diagnóstico de conciliación y estados de rentabilidad (28-12-2026)

La captura del usuario tras desplegar dev37 confirma que el transporte histórico ya recupera tipos del proveedor BCE: intereses por efectivo y préstamo muestran `Estimado · +1,03 EUR`. Se aclara la contabilidad del contador: los abonos convertidos con tipo diario de referencia BCE son un subconjunto del total comparable en EUR, no un número adicional. Se muestran explícitamente los abonos que siguen sin convertir.

El panel de P&L realizado ahora divide el número de resultados comparables entre operaciones `TRADE`, no entre todos los eventos fill, y expone cuántos carecen de P&L, cuántos están en otra divisa, cuántos tipos son desconocidos y si el historial de órdenes aún no está completo. Los eventos corporativos se indican aparte y no se confunden con compraventas.

Cuando XIRR no tiene una solución única o calculable, el panel muestra primero la causa matemática y después el contexto de flujos (incluidas las transferencias internas de Invest), en lugar de ocultar el motivo bajo el mero recuento de transferencias.

La captura dev37 presenta un subtotal conocido de +260,16 EUR frente a rentabilidad independiente de cuenta de +255,68 EUR: residual de −4,48 EUR que permanece sin atribuir y, por tanto, mantiene el estado `Parcial`. Modified Dietz muestra +0,35% sobre siete intervalos del 21 al 28 de diciembre, incluyendo la valoración actual, pero sigue etiquetado como cobertura parcial porque faltan capturas al inicio del periodo solicitado. No se convierte en un retorno mensual completo.


### Preview dev38 desplegado (28-12-2026)

GitHub Actions [run #52330337362](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52330337362), HEAD de código `8a4452a2d91b7579ffc18e6830490f16c509b1a2`: 601/601 pruebas aprobadas, 0 fallos, 70 suites. Vercel Preview deployment `dpl_C8JiqxRTUCS6uJxNLsXmMhYvGyPB` quedó `READY` en `fra1` desde ese mismo HEAD y el alias estable `aetherterm-global-preview.vercel.app` se reasignó a él. Production sigue en v1.13.0; la PR #6 permanece en Draft.
