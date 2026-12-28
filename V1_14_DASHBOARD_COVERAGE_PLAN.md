# AetherTerm GLOBAL v1.14 — Observabilidad y cobertura de datos

**Estado:** F0–F3 implementadas; F4 en auditoría de regresión y conciliación contable  
**Base de trabajo:** `main` · `37f5f59349b79373490f399e3f028aa1b5613215`  
**Release estable:** [v1.13.0](https://github.com/TheMartin06/AetherTerm-Global/releases/tag/v1.13.0)  
**Objetivo de la versión:** que ningún cuadrante o tarjeta del dashboard parezca vacío, bloqueado o «ciego» sin explicar qué ocurre, de dónde deberían llegar sus datos y qué puede hacer el usuario.

---

## 1. Por qué existe v1.14

La v1.13 ha reforzado la integridad financiera: ahora es preferible mostrar «No comparable» antes que publicar una rentabilidad incorrecta. La revisión de Preview confirmó, sin embargo, que los estados siguen distribuidos por la aplicación:

- Algunas secciones distinguen «Pendiente», «Parcial», «Error» o «Actualizado».
- Otras solo muestran «—», «Sin datos todavía», una lista vacía o un texto inicial.
- La falta de configuración, la ausencia legítima de registros, la carga aún no solicitada y un fallo de fuente pueden producir una apariencia muy similar.
- El banner de integridad del historial es útil, pero no sustituye al estado de cada bloque ni explica por sí solo todos los datos de las otras secciones.
- La cobertura de snapshots ya separa Neon y localStorage, pero esa información no está presentada bajo un contrato de estado común con el resto del dashboard.

La v1.14 no debe añadir más indicadores financieros por añadirlos. Debe hacer visibles y coherentes los datos, las limitaciones y las acciones disponibles para recuperar la información.

## 2. Principios y restricciones

1. **No inventar datos.** Un dato ausente, desconocido o no convertible nunca se convierte en cero, porcentaje o valor estimado sin identificarlo explícitamente.
2. **No ocultar datos anteriores útiles.** Si una actualización falla, conservar la última muestra válida cuando sea seguro y marcarla como antigua; no sustituirla silenciosamente por un vacío.
3. **Separar estados distintos.** «Sin configurar» no equivale a «sin datos»; «parcial» no equivale a «error»; «no comparable» no equivale a «no solicitado».
4. **Trazabilidad breve.** Mostrar fuente, última actualización, periodo/cobertura y divisa cuando apliquen.
5. **Acción clara.** Cada estado bloqueado debe explicar la acción realmente disponible: conectar, configurar, cargar, reintentar, esperar al cron, cambiar periodo o aportar una exportación. No ofrecer botones que no hagan nada.
6. **Interfaz ligera.** Utilizar indicadores compactos por sección y detalles desplegables. No añadir otra pantalla enorme ni llenar el dashboard de banners amarillos.
7. **Mantener el producto actual.** Conservar mapa/globo 3D, gráficos de velas, TradingView, cartera, noticias, dividendos, órdenes, vigilancia y exportaciones.
8. **Coste cero por defecto.** Reutilizar infraestructura, fuentes y librerías actuales. No añadir servicios de pago, proveedores externos nuevos ni cuotas adicionales para resolver estados de interfaz.
9. **Sin persistencia prematura.** No añadir migraciones Neon ni tablas nuevas mientras el estado pueda derivarse de los datos y metadatos existentes.
10. **Solo lectura.** No emitir órdenes ni modificar la cuenta de Trading 212.

La aplicación sigue priorizando el uso en escritorio. La adaptación móvil debe mantenerse funcional, pero no será el motivo para rediseñar todos los paneles.

## 3. Modelo de estados propuesto

La v1.14 debe definir un contrato común de estado, independiente del cálculo o de la fuente:

| Estado | Significado | Mensaje/acción esperada |
|---|---|---|
| `not_configured` | Falta una configuración o conexión necesaria | Explicar qué configuración falta y dónde se activa |
| `not_requested` | El bloque es bajo demanda y aún no se ha consultado | Indicar cómo cargarlo |
| `loading` | Hay una petición activa | Mostrar qué se está consultando y progreso si existe |
| `ready` | Datos disponibles y válidos para el uso del bloque | Mostrar datos y actualización |
| `empty` | Fuente consultada correctamente, sin registros para el ámbito actual | Confirmar que no hay datos y qué ámbito se consultó |
| `partial` | Hay información, pero falta parte de la fuente, paginación, campos, divisa o cobertura | Indicar exactamente qué falta |
| `needs_reconciliation` | Registros descargados pero aún no conciliados con otra fuente o con el P&L | Indicar el origen y la evidencia pendiente |
| `not_comparable` | Los datos existen, pero no permiten publicar una cifra comparable | Explicar la condición matemática/contable que lo impide |
| `stale` | Existe una última muestra válida, pero está fuera de su ventana de frescura | Mostrar la antigüedad y permitir actualizar cuando proceda |
| `error` | La última petición o transformación ha fallado | Mostrar fuente afectada, error útil y si se conservaron datos anteriores |

Los estados no se deben asignar por heurísticas visuales. Cada fuente debe aportar los hechos necesarios y el componente de interfaz los presenta de forma común.

### Metadatos de cobertura

Cada bloque utilizará solo los campos que realmente pueda justificar:

- `source`: Trading 212, Neon, localStorage, proveedor de cotización, Gemini, cálculo local, manual, etc.
- `updatedAt`: instante de la última respuesta válida o de la última muestra.
- `requestedPeriod` y `coveredFrom` / `coveredTo`: rango solicitado y rango realmente cubierto.
- `recordCount`: número de registros recibidos, cuando tenga sentido.
- `currency`: divisa de los valores monetarios.
- `reasonCodes`: causas estables y traducibles de parcialidad, ausencia o no comparabilidad.
- `retryable` / `retryAfter`: si se puede reintentar y cuándo.
- `hasPreviousData` / `isStale`: si se conserva un resultado anterior y si ha caducado.
- `action`: acción contextual que el usuario puede ejecutar.

No todos los bloques necesitan todos los campos. Un dato que no existe no se debe rellenar con una aproximación.

## 4. Auditoría inicial del dashboard actual

Primera lectura estática de `index.html`, `app.js`, APIs y pruebas de `main`. Es un inventario inicial, no una certificación exhaustiva de cada ruta de error.

| Zona / cuadrante | Lo que ya existe | Hueco que investigará v1.14 | Prioridad |
|---|---|---|---|
| Cabecera e integraciones | Estados de configuración de Trading 212 y Gemini; estado conectado y número de posiciones | Separar configurado, conectado, última lectura válida, antiguo y error. El estado de Gemini configurado no garantiza que el siguiente análisis esté disponible | P0 |
| Gráfico principal y cotización | Gráfico de TradingView, activo seleccionado y controles de refresco | Distinguir cotización cargando, válida, antigua, no disponible y símbolo no resuelto; identificar proveedor y hora cuando se disponga de ella | P1 |
| Noticias y globo 3D | Mensajes vacíos y sincronización de titulares; noticias conectadas con impactos/geografía | Distinguir sin titulares, filtrado sin resultados, carga, error y noticia sin coordenadas. No mostrar un globo «vacío» sin explicación | P1 |
| Posiciones abiertas | Mensaje inicial para conectar y mensaje de cuenta sin posiciones; sincronización de Trading 212 | Estandarizar carga, cero posiciones real, error y dato anterior conservado; evitar que una respuesta vacía por error se confunda con una cartera vacía | P0 |
| Inteligencia de cartera | Estado propio con tonos pendiente/parcial/error/actualizado; breakdowns y mayores posiciones | No distingue siempre no solicitado, sin datos, sin posiciones valorables, metadatos incompletos y respuesta antigua | P0 |
| Histórico diario por instrumento | Carga bajo demanda, paginación, estado, comparación y exportación | Unificar la explicación de cron sin datos, Neon no configurado, identidad estable ausente, periodo sin cobertura, carga y error | P0 |
| Rendimiento / historial T212 | Banner global con carga, parcial, conciliación pendiente y error; contadores y motivos | Mantener el banner, pero derivar estados coherentes por pestaña y tarjeta: capital, P&L, dividendos, reparto y diario de órdenes | P0 |
| XIRR / Modified Dietz | Diagnósticos específicos de flujos, snapshots y comparabilidad | Presentar el motivo principal y los motivos secundarios sin repetir el banner general; indicar qué evidencia desbloquea el cálculo | P0 |
| Vigilancia / alertas | «0 configuradas» y explicación de cómo crear una alerta; alertas con precio no disponible | Distinguir sin configurar, nivel configurado sin precio, precio antiguo, alerta alcanzada y error; el cero de alertas debe seguir siendo un cero válido | P1 |
| Evolución de cartera | Separación Neon/local, cadencia mediana, cobertura y diferencia entre periodo y muestras | Integrar el estado de Neon, cobertura temporal, identidad y datos locales en un resumen reutilizable; evitar duplicar mensajes | P0 |
| Horarios de mercado | Estado derivado de calendario y hora de Madrid | Marcar claramente que es un cálculo local por calendario, no una conexión en vivo con cada bolsa; explicar cierres y festivos si la fuente no los cubre | P2 |
| Copias y exportaciones | Estados tras exportar/importar y límites de datos exportables | Aclarar qué se guarda en el navegador, qué procede de T212 y qué no es backup de Neon/servidor | P1 |

### Observaciones concretas ya verificadas

- `renderIntegrityIndicator` centraliza una parte importante del historial de Trading 212, con estados de carga, parcialidad, conciliación y error.
- `setPortfolioIntelligenceStatus` solo tiene cuatro tonos internos (neutral, warning, success y error); el texto visible varía, pero no existe todavía el modelo común propuesto.
- `fetchServerSnapshots` ya mantiene flags para Neon configurado, identidad estable y paginación completa. Es una buena fuente para la cobertura de snapshots, no hay que duplicar esa lógica.
- `evaluateAndRenderPriceAlerts` ya explica de forma correcta el caso de cero alertas configuradas. No se debe cambiar por un estado de error.
- `renderPortfolioSectionCards` distingue cuenta sin posiciones, pero hay que verificar que el flujo de sincronización no confunda error con lista vacía y que los datos antiguos se gestionen explícitamente.
- Las subpestañas del rendimiento comparten parte de la integridad del historial, pero el estado global no resuelve por sí solo el significado de todos los bloques internos.

## 5. Diseño de la experiencia

### Estado compacto por bloque

Cada panel principal tendrá una línea de estado compacta, colocada cerca del título o de los datos, con:

- etiqueta legible y consistente;
- frase de una línea que explique la situación;
- hora/fuente cuando ayude a interpretar la actualidad;
- detalle desplegable para causas, cobertura y acción.

El estado `ready` puede ser discreto y no debe ocupar el mismo espacio visual que un problema. Solo `partial`, `stale`, `needs_reconciliation`, `not_comparable` y `error` necesitan más explicación cuando afecten a una cifra.

### Resumen transversal de cobertura

Evaluar una señal discreta en la cabecera que abra un resumen de fuentes. No crear un nuevo panel gigante ni un centro de control duplicado.

El resumen puede listar:
- Trading 212: conexión, última lectura, secciones descargadas y errores.
- Neon: configuración, identidad, última captura y cobertura del periodo.
- Mercado/noticias: fuente y última actualización disponible.
- Gemini: configuración de servidor, sin confundirla con disponibilidad garantizada del modelo.

Este resumen debe enlazar a la sección correspondiente y no disparar consultas adicionales solo por abrir el dashboard.

## 6. Plan por fases

### F0 — Inventario y contrato
- Completar la tabla de estados reales de cada render y cada API.
- Identificar las respuestas válidas, vacías, parciales, antiguas y de error.
- Definir códigos de motivo y reglas de precedencia.
- Añadir pruebas unitarias al modelo antes de tocar los paneles.

### F1 — Primitiva común
- Implementar un módulo puro para normalizar/validar el estado y metadatos de cobertura.
- Implementar un renderer pequeño y accesible compatible con el JavaScript actual.
- Mantener la compatibilidad con el HTML actual y evitar un cambio general a framework.
- Probar todos los estados, datos anteriores conservados, errores y combinaciones ambiguas.

### F2 — Integración de los paneles P0
- Cabecera/conexión Trading 212.
- Posiciones abiertas.
- Inteligencia de cartera.
- Histórico por instrumento.
- Rendimiento, XIRR y Modified Dietz.
- Evolución y cobertura Neon/local.
- Añadir estados específicos, no copiar el mismo mensaje en todas partes.

### F3 — Paneles P1 y resumen transversal
- Cotizaciones y gráfico.
- Noticias/globo.
- Alertas de vigilancia.
- Copias y exportaciones.
- Resumen compacto de cobertura transversal.
- Horarios de mercado P2 solo cuando se haya cerrado la auditoría de fuentes.

### F4 — Validación y cierre
- Pruebas sintéticas para cada estado y transiciones.
- Regresión de todas las funciones existentes.
- Comprobación de que no se convierten null/undefined en cero.
- Verificación de que un fallo no borra una muestra válida anterior.
- Reproducibilidad CSS, sintaxis, `npm audit` y CI completa.
- Despliegue exclusivamente a Preview cuando la fase esté lista; pedir revisión visual en Chrome antes de cualquier publicación.
- No fusionar ni desplegar Production sin autorización expresa al finalizar la validación.

## 7. Criterios de aceptación de v1.14

1. Ninguna tarjeta importante queda visualmente vacía o con un guion sin una explicación contextual.
2. «Sin configurar», «Sin datos», «No solicitado», «Parcial», «No comparable» y «Error» se distinguen en texto y pruebas.
3. Cada cifra monetaria identifica su divisa; cada periodo explica el rango realmente cubierto.
4. Si existe un dato anterior válido, un fallo de refresco lo conserva y marca su antigüedad.
5. Un estado `ready` no oculta advertencias relevantes sobre campos o cobertura.
6. Cada acción ofrecida funciona y no realiza escrituras en Trading 212.
7. El resumen transversal no provoca peticiones extra ni nuevas cuotas.
8. No se añaden costes, servicios externos ni migraciones de Neon sin demostrar su necesidad.
9. Se mantienen mapa/globo, gráficos de velas, TradingView, noticias, cartera, rendimiento, dividendos, órdenes y backups.
10. Todos los cambios pasan CI y se revisan primero en Preview.

## 8. Fuera de alcance

- Nuevas métricas de rendimiento o concentración que no resuelvan un problema de visibilidad.
- Nuevos brokers o conectores.
- Reescritura completa del frontend o migración a un framework.
- Nuevo proveedor de datos de pago o servicio de observabilidad de pago.
- Cambios de modelo de datos en Neon por anticipado.
- Envío, modificación o cancelación de órdenes en Trading 212.
- Rediseño móvil completo.

## 9. Riesgos y reglas de seguridad financiera

- La existencia de una respuesta HTTP 200 no garantiza que el contenido esté completo o sea comparable.
- Un array vacío solo significa «sin registros» si la fuente confirmó que la consulta finalizó correctamente.
- Los valores de caché local y Neon deben conservar su procedencia y no mezclarse para declarar cobertura persistida.
- Un dato antiguo puede ser útil para contexto, pero no debe mostrarse como actual.
- La configuración de un proveedor no equivale a que el proveedor esté disponible.
- Los datos de mercado y las noticias pueden tener licencias, frescura y limitaciones distintas; el dashboard debe conservar esas diferencias.

## 10. Primer entregable previsto

Una vez cerrado F0, el primer cambio de código será el **contrato común de estado y cobertura**, con pruebas puras. Después se migrarán los paneles P0 uno a uno. No se hará un reemplazo masivo de todos los renderers en un único cambio.

La primera revisión visual debe concentrarse en tres zonas: la cabecera de conexión, la sección de cartera/rendimiento y el bloque de evolución/snapshots. Son las que más influyen en saber si la cuenta está conectada, si los números son fiables y por qué falta una cifra.

---

**Definición de éxito:** al abrir AetherTerm, el usuario debe poder responder en pocos segundos: qué datos tengo, de qué fuente vienen, hasta cuándo llegan, si son fiables y qué falta para completar lo que no se puede mostrar.

## 11. Estado de la primera iteración (24-12-2026)

- Rama: `feat/v1-14-data-observability`.
- PR de planificación/código: [#6](https://github.com/TheMartin06/AetherTerm-Global/pull/6), abierta como borrador para revisión por fases.
- Base `main`: `37f5f59349b79373490f399e3f028aa1b5613215`, correspondiente a v1.13.0 con el arreglo de identificación visible.
- F0: inventario inicial de los 11 grupos funcionales y sus estados actuales completado a nivel estático. La revisión de rutas de error y de datos conservados seguirá durante la integración.
- F1: creado `lib/dashboard-data-status.js` como módulo puro y sin dependencias de red. Define diez estados, normaliza fuente, fecha, periodo, divisa, cantidad de registros, causas, reintento y acción simbólica. Distingue `recordCount: 0` de `null`.
- Añadidas diez pruebas específicas del contrato de estado, validación de metadatos, cobertura inválida, conservación de datos anteriores y resumen transversal.
- GitHub Actions #1909, HEAD `ff8553a273563f8aec892607eb389f6f2e0b5221`: **470/470 pruebas**, 0 fallos y 0 omitidas. `npm audit`: 0 vulnerabilidades; CSS reproducible y sintaxis JavaScript correcta.
- No se ha desplegado Preview ni Production. No hay cambios en `main`, la release v1.13.0, Neon ni la cuenta Trading 212.
- El módulo nuevo aún no se importa desde `app.js` ni desde la UI. Esto es deliberado: primero se cierra el contrato puro y después se migran los renderers por grupos P0, con regresiones pequeñas y fáciles de localizar.

**Próximo foco:** integrar el contrato en el panel de rendimiento e historial (capital, rentabilidad, dividendos, reparto y diario de órdenes) y después en snapshots/evolución, manteniendo las reglas de integridad de v1.13 y sin duplicar consultas.


## 12. F1 — primera integración del contrato en cartera (24-12-2026)

- Adaptador dashboard-data-status-browser.js: expone el módulo puro al navegador; ambos archivos quedan incluidos en sw.js bajo una nueva versión de caché. El service worker continúa excluyendo navegación, documentos HTML, API y peticiones externas.
- Cabecera/Trading 212: el botón diferencia configuración, carga, cartera disponible, lectura parcial y error; el tooltip y la etiqueta accesible explican el último estado.
- Posiciones abiertas: nuevo estado accesible aria-live; muestra fuente, posiciones, divisa y fecha. Un resultado vacío solo se etiqueta como tal después de recibir una lista válida; respuestas incompletas y errores no sustituyen la última cartera válida.
- Inteligencia de cartera: el badge y el panel emplean el contrato compartido. Se separan empty, ready, partial, not_comparable y needs_reconciliation; los errores durante una actualización conservan los datos previos y señalan que la lectura anterior se mantiene.
- El banner global de integridad financiera y los cálculos de rendimiento de v1.13 no se sustituyen. No se han añadido consultas de Trading 212: se reutilizan las rutas y la reserva compartida ya existentes.
- Pruebas UI nuevas para el adaptador, la caché estática, el vacío confirmado, la cobertura parcial y la conservación de datos anteriores. GitHub Actions #1913, HEAD 7873e33dfed3146328e46c8c7e3ddd4bf711bfd2: **473/473 pruebas**, 0 fallos; compilación Tailwind reproducible, sintaxis correcta y auditoría de dependencias completada.
- PR #6 sigue abierta como borrador. Sin merge, sin cambios en main, sin release, sin migraciones Neon y sin despliegues de Preview o Production.

**Siguiente foco:** auditoría final de cobertura del dashboard (P0/P1), con especial atención a los estados de otros paneles de datos históricos y a los límites de datos demo/producción. La validación visual queda reservada a Vercel Preview cuando se autorice; no tocar Production.


## 13. F2 — rendimiento, ingresos y reparto (24-12-2026)

- Integridad del historial: el banner de rendimiento consume el contrato común y diferencia not_configured, not_requested, loading, ready, empty, partial, needs_reconciliation, stale y error. Expone cantidad de registros, divisa, última lectura, secciones pendientes, incidencias y conservación de la lectura anterior.
- Atribución financiera: los badges de XIRR y Modified Dietz usan los mismos estados normalizados (ready, partial, not_comparable, loading y error) sin cambiar sus fórmulas, ventanas ni criterios de comparabilidad.
- Dividendos y órdenes: estados aria-live por sección. El vacío solo se confirma cuando la sección termina; la descarga incompleta se etiqueta como parcial y la conciliación de importes/clasificaciones queda separada de la cobertura de paginación.
- Dividendos: el total no muestra cero si falta historial, conversión o clasificación. Los subtotales conocidos llevan prefijo parcial. Dividendos de ingreso, devoluciones de capital, ajustes fiscales y distribuciones no clasificadas se presentan por separado.
- Intereses: los importes de un historial incompleto se marcan como subtotales; el detalle indica cuándo no se ha confirmado el final de transacciones.
- Reparto por divisa/mercado: nueva cobertura de valoración y frescura de la cuenta. Si hay posiciones sin valoración comparable, se ocultan los porcentajes para evitar que el subtotal valorado aparente ser la cartera completa.
- No se añaden llamadas de API; se reutilizan las colecciones ya descargadas y lastT212SummaryAt. No se altera la contabilidad, no se escribe en Trading 212 y no se introducen migraciones.
- GitHub Actions #1929, HEAD f3f6a1a63aac8b48e4aae309515f36bbb8058635: **476/476 pruebas**, 0 fallos, CSS reproducible, sintaxis correcta y auditoría de dependencias completada.
- PR #6 sigue abierta como borrador; main sin cambios. Sin release y sin despliegues de Preview o Production.

**Cierre de F2:** snapshots/evolución, histórico diario detallado y comparaciones ya usan el contrato de cobertura. Persistencia Local/Neon diferenciada; periodos cubiertos, paginación, identidad estable, huecos, frescura, errores y resultados vacíos no confirmados quedan explicitados. Se conservan las últimas lecturas válidas. Las pruebas finales se documentan en la sección 14.


## 14. F2 — snapshots y evolución histórica (24-12-2026)

- Evolución agregada: nueva zona accesible snapshot-evolution-coverage-status; diferencia muestras Local y Neon, fecha/periodo, divisa, ventana realmente cubierta, origen, estado de paginación y frescura.
- Paginación de Neon: recuperación paginada hasta 50.000 filas; el histórico no se marca completo mientras hasMore no sea falso en la última página. Un bloque corto con hasMore=true, un error de red, una respuesta inválida o el límite de páginas no se interpretan como final correcto.
- Cobertura temporal: comprueba apertura del periodo, huecos superiores a 3,5 horas, capturas parciales o erróneas, identidad estable y caducidad según cadencia (laborable, intradía o fin de semana). Los registros de error se conservan aparte de las muestras válidas, sin convertirlos en ceros.
- Resultado vacío: solo se confirma empty cuando Neon confirma paginación completa, periodo correcto e identidad estable. Si solo hay capturas locales o el servidor no confirma el final, el estado permanece parcial/no configurado.
- Resiliencia: identificador de petición para evitar que una respuesta antigua sobrescriba el periodo actual. Los fallos no vacían la serie válida anterior; se muestra el error y se indica que los datos previos se conservan.
- Histórico diario detallado: el estado normalizado distingue carga, no configurado/migración pendiente, captura vacía confirmada, captura parcial, error, falta de comparabilidad, conciliación y antigüedad. La migración SQL sigue siendo manual y no se ejecuta desde el navegador.
- Comparación de capturas: cobertura ready si ambas son completas y comparables, partial si solo pueden compararse registros presentes en ambos lados, not_comparable ante errores, divisas distintas o detalle inválido, y error si falla la lectura.
- Se añade metadato de unidad de recuento al contrato común (muestras, capturas, posiciones, dividendos, órdenes, movimientos) para que el detalle no rotule todo como posiciones.
- GitHub Actions #1939, HEAD 88181386058242f41e8e8c63b0bc9a3bc97ce818: **479/479 pruebas**, 0 fallos; Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- PR #6 sigue abierta como borrador. Sin merge, release, migraciones Neon ni despliegues Vercel Preview/Production.

**Siguiente foco:** revisar P0/P1 pendientes del dashboard y auditar paneles auxiliares/históricos. La validación visual de la interfaz se hará en Preview solo cuando esté autorizada; Production permanece intacta.

## 15. F3 — paneles P1, copias y resumen transversal (24-12-2026)

- Cotizaciones: cobertura Yahoo Finance con tiempo de origen, ventana solicitada, divisa, frescura, validación de precio y secuencia de petición. Si falla el refresco se conserva el último precio válido y se marca su antigüedad.
- Alertas de vigilancia: evaluación exclusiva con evidencia de precio reciente procedente del proveedor de cotizaciones o de una posición T212 reciente. No se utilizan precios manuales, valores por defecto ni precios de entrada para disparar alertas.
- Noticias: la API informa por separado los intentos a Google News RSS y Yahoo Finance; los estados distinguen ready, empty, partial y error. La interfaz conserva el feed anterior si una nueva consulta falla, diferencia ausencia real de titulares y no llama a la IA cuando no hay noticias utilizables.
- Globo 3D: estado propio para WebGL, cartografía mundial y geolocalización de titulares. Un fallo cartográfico o de WebGL no se confunde con que no existan noticias ni bloquea el feed; se explica cuántos titulares tienen coordenadas representables.
- Copias JSON: estado de exportación/importación, recuento y errores. Se identifica como backup local del navegador y se indica que no incluye credenciales, actividad de Trading 212 ni snapshots persistidos en Neon.
- CSV de cartera: estado no comparable si falta divisa base, parcial si existen posiciones sin valoración y vacío solo tras una lectura de posiciones confirmada.
- CSV de distribuciones y órdenes: diferencia no solicitado, vacío confirmado, parcial, antiguo y error. Una sección sin consultar o con paginación incompleta no se anuncia como CSV vacío; las conversiones no disponibles dejan celdas vacías y aparecen en el detalle.
- Resumen transversal: nueva banda accesible al inicio del dashboard, que agrega estados ya presentes en los paneles P0/P1. No añade llamadas de API ni nuevas cuotas y distingue lecturas válidas, vacíos confirmados, cargas, incidencias y fuentes aún no consultadas/configuradas.
- No se añaden proveedores de pago, escrituras a Trading 212 ni migraciones de Neon. Se reutilizan las colecciones y respuestas de los paneles ya existentes.
- GitHub Actions #1981, HEAD dadc16483b1a044e638b5ea83d1ba57e07af2c8f: **504/504 pruebas**, 0 fallos; compilación Tailwind reproducible, sintaxis JavaScript y auditoría de dependencias completadas correctamente. Los CSV de Trading 212 aplican protección contra fórmulas a campos de texto, preservan números y separan los errores de historial por sección.
- PR #6 sigue abierta como borrador; main sin cambios. No se ha creado release ni se han desplegado Preview o Production.

**Cierre de F3:** cotizaciones, alertas, noticias/globo, copias/exportaciones y resumen transversal de cobertura están integrados y cubiertos por pruebas.

**Avance F4 — auditoría estática de regresiones (24-12-2026):**
- 294 identificadores del HTML revisados; no hay IDs duplicados.
- Los 18 destinos de cobertura del resumen transversal existen en el HTML y/o están conectados a los renderizadores correspondientes.
- Los scripts locales de la página coinciden con la lista de recursos estáticos del service worker, incluida la URL versionada app.js?v=1.14.0-dev5.
- Confirmado que el service worker no cachea navegación/documentos HTML, rutas /api/ ni recursos de otros orígenes.
- Corregida una suposición de divisa en el endpoint de cotizaciones: la ausencia de meta.currency ya no se transforma en USD y un código de divisa ausente no produce una conversión EUR por defecto. Añadidas pruebas para divisas ISO válidas, ausencia/valores inválidos y la regla GBX de LSE. La corrección y sus pruebas están cubiertas por GitHub Actions #1981 (504/504).
- La validación visual real sigue pendiente porque requiere Vercel Preview. No se ha solicitado ni realizado ese despliegue.

**Siguiente fase:** validación visual del dashboard en Vercel Preview solo cuando exista autorización expresa. La auditoría inicial de horarios está completada; la incorporación de calendarios de festivos, medias sesiones y cierres anticipados permanece en P2.

## 17. P2 — horarios bursátiles sensibles a zona horaria (24-12-2026)

- Sustituida la conversión fija a hora de Madrid por sesiones expresadas en la zona horaria IANA de cada mercado: BME (Europe/Madrid, 09:00–17:30), Xetra (Europe/Berlin, 09:00–17:30), LSE (Europe/London, 08:00–16:30) y NYSE/NASDAQ (America/New_York, 09:30–16:00).
- La capa Intl calcula la hora local del mercado y gestiona automáticamente los cambios de horario de verano. En las semanas en que EE. UU. y Europa cambian de hora en fechas distintas, Nueva York deja de aparecer con el horario fijo incorrecto de Madrid.
- La interfaz etiqueta el estado como «En horario habitual» o «Fuera de horario habitual»; no presenta una estimación como confirmación de que la bolsa está abierta. Se advierte que no se verifican festivos, cierres anticipados, subastas ni interrupciones.
- Fuentes oficiales contrastadas: BME SIBE (https://www.bolsasymercados.es/es/bme-exchange/horario-del-mercado.html), Deutsche Börse Xetra (https://www.cashmarket.deutsche-boerse.com/cash-en/trading/Xetra/), London Stock Exchange Main Market (https://www.londonstockexchange.com/en/press-releases/2026/london-stock-exchange-launch-lse-24) y NYSE (https://www.nyse.com/trade/trading-information).
- Añadidos lib/market-hours.js, market-hours-browser.js y market-hours.test.js. Las pruebas cubren ventanas de desfase de marzo/octubre, límites de apertura/cierre, fin de semana y zonas horarias locales.
- GitHub Actions #1981, HEAD dadc16483b1a044e638b5ea83d1ba57e07af2c8f: **504/504 pruebas**, 0 fallos; Tailwind reproducible, sintaxis y auditoría de dependencias completadas.
- No se añaden llamadas de red, APIs de calendario ni proveedores de pago. No se ha tocado Neon ni se ha desplegado Preview/Production.

**Pendiente de P2:** integrar calendarios oficiales de festivos y cierres anticipados si se decide que la aplicación deba afirmar el estado real de apertura y no solo el horario regular. Hasta entonces, el indicador es orientativo y lo comunica explícitamente.

## 18. Identificación del build de desarrollo y revalidación final (24-12-2026)

- El título de navegador y la etiqueta visible muestran v1.14.0-dev18; el changelog identifica la compilación como «En desarrollo · PR #6 · No publicada». La interfaz conserva debajo la release oficial v1.13.0.
- Se mantiene version: v1.13.0 en el JSON de backup como versión de su esquema/compatibilidad; no se confunde con la versión del build. Se han actualizado las pruebas para proteger ambas señales.
- La hoja Tailwind compilada se ha sincronizado con las clases del nuevo indicador de desarrollo; la comparación con el CSS generado por CI confirma igualdad byte a byte.
- GitHub Actions #2124, HEAD 6d9e8fde03afc75c2639965e0240d411bf25346a: **537/537 pruebas**, 0 fallos; Tailwind reproducible, sintaxis JavaScript y auditoría de dependencias completadas. La última iteración incluye el gráfico de evolución Top 1 / Top 5 de concentración entre capturas completas.
- PR #6 continúa abierta como borrador. main sigue en v1.13.0; sin merge, release, Preview ni Production deployment.

**Pendiente de cierre:** revisión visual de la versión v1.14.0-dev18 en Vercel Preview, validación de flujos reales con la configuración de pruebas y conciliación final de los estados P0/P1. No se debe desplegar Preview sin autorización expresa ni tocar Production.

## 19. UI — jerarquía visual del resumen de cobertura (24-12-2026)

- El resumen global deja de parecer una tarjeta adicional: pasa a una franja tipográfica compacta, sin fondo ni contenedor redondeado, con color semántico solo para indicar incidencias y estados relevantes.
- Se conserva el anuncio accesible `role=status` / `aria-live=polite`; el contenido y los contadores siguen alimentándose únicamente de los estados que ya renderizan los paneles.
- No se añaden llamadas de red, dependencias, vistas duplicadas ni se elimina el globo 3D o los gráficos de velas.
- GitHub Actions #1995, HEAD 979399b53f8ad8b7a742bf377aff504b6d77222c: **504/504 pruebas**, 0 fallos. Tailwind reproducible, sintaxis JavaScript y auditoría de dependencias completadas.
- PR #6 sigue abierta como borrador; `main` sin cambios. No se ha desplegado Preview ni Production.

**Siguiente trabajo de interfaz:** mantener la limpieza visual y consistencia entre los paneles nuevos, y revisar el conjunto en Preview cuando se autorice. El rediseño completo de navegación queda fuera del alcance de esta entrega para no poner en riesgo funciones existentes.

## 20. P0 — estados de integración Gemini y análisis histórico (24-12-2026)

- Gemini ya no comunica «configurado» como si el modelo estuviera necesariamente disponible: la clave configurada se muestra como pendiente de validación hasta que se solicita un análisis; la falta de GEMINI_API_KEY queda como no configurada. El botón de cabecera distingue ambos casos con texto, punto de estado neutro/aviso, `title` y `aria-label`.
- El modal de Gemini actualiza el estado con `role=status` y `aria-live=polite`. El resumen transversal incorpora este estado y permite detectar la configuración pendiente sin nuevas llamadas de red.
- La analítica de una captura histórica deja de mostrar únicamente mensajes de texto sin estado. Ahora diferencia `not_requested`, `partial`, `error`, `not_comparable`, `ready` y `empty`; no transforma un recuento histórico desconocido en cero.
- El estado de analítica histórica también se anuncia de forma accesible y se integra en el resumen del dashboard.
- GitHub Actions #1999, HEAD 68122c2f911441469ec44dac3b032b4b5179e3b0: **506/506 pruebas**, 0 fallos. Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas.
- PR #6 sigue abierta como borrador; `main` sin cambios. No se ha desplegado Preview ni Production.

**Siguiente trabajo:** seguir con la revisión de consistencia visual de los paneles de historial/integraciones, sin rediseñar navegación ni eliminar el mapa 3D o los gráficos de velas. La inspección visual integrada queda pendiente de autorización de Vercel Preview.

## 21. UI — primera iteración visual orientada a gráficos (24-12-2026)

- La cabecera de Inteligencia prioriza tres métricas principales: capital invertido, efectivo disponible y número de posiciones. La concentración se separa en dos indicadores visuales (mayor posición y Top 5), con barras horizontales comparables.
- Las barras solo reciben anchura cuando valuationStatus equivale a complete y el porcentaje es numérico. Para datos ausentes o no comparables, el estado accesible lo indica expresamente; no se representa una barra de cero como si fuera un resultado confirmado.
- El detalle metodológico queda plegado bajo «Cómo leer estas métricas», manteniendo la explicación disponible sin ocupar espacio permanente.
- Se conserva el breakdown por divisa/tipo, el ranking de posiciones, el histórico, el globo 3D, TradingView y los demás módulos.
- La caché del navegador se invalida con v1.14.0-dev15; la versión v1.13.0 del esquema de backup no cambia.
- Esta iteración reutiliza los datos y utilidades existentes. No añade endpoints, dependencias, peticiones, tablas ni servicios de pago.

## 22. UI — resumen de rendimiento con desglose gráfico (24-12-2026)

- Se añade un gráfico horizontal para los componentes del resultado conocido: P&L realizado, P&L no realizado, distribuciones e intereses.
- El gráfico solo se representa cuando el motor de rendimiento confirma known.complete y cada componente es numérico. Si el historial es parcial, faltan valoraciones o alguna conversión no es comparable, se muestra un aviso y no se dibuja un valor cero inventado.
- Las barras representan magnitudes relativas al componente de mayor valor absoluto, no porcentajes del resultado total; la interfaz lo explica explícitamente. Positivos y negativos se distinguen visualmente.
- Los textos explicativos de ocho indicadores pasan a un desplegable «Qué mide cada indicador», reduciendo la densidad de texto permanente sin perder definiciones.
- El build y el service worker se actualizan a v1.14.0-dev15. Se mantiene la compatibilidad del esquema de backup v1.13.0.

## 23. UI — gráfico mensual de cobros reales (24-12-2026)

- Se incorpora un gráfico de cobros por mes para los últimos 12 meses, que reutiliza los dividendos clasificados como ingreso y los filtros existentes de activo, divisa y bruto/neto.
- Los importes se convierten a la divisa de la cuenta mediante la ruta ya existente. Si hay registros sin fecha o sin conversión comparable, el gráfico se etiqueta como subtotal/parcial.
- Solo se muestran meses con registros recibidos; los meses sin barra no se interpretan como cero ni como prueba de ausencia de pagos. La previsión futura permanece en su bloque separado.
- Se añade lib/dividend-history.js con pruebas puras para ventanas temporales, agrupación mensual, importes negativos, fechas/importes ausentes y rangos inválidos. El adaptador de navegador y ambos módulos se incluyen en el service worker.
- Build de desarrollo y caché actualizados a v1.14.0-dev15. No se añaden proveedores, peticiones, tablas ni servicios de pago.

## 24. Verificación de la iteración visual v1.14 (24-12-2026)

- GitHub Actions #2035, HEAD b3b70e90f1f897d7e562e1425e8fffbb76df5f71: **516/516 pruebas**, 0 fallos; Tailwind reproducible, sintaxis JavaScript y auditoría de dependencias completadas.
- Tailwind reproducible, auditoría de dependencias, sintaxis JavaScript y suite de pruebas completadas correctamente.
- Se mantiene el build v1.14.0-dev15; la release oficial continúa siendo v1.13.0. PR #6 sigue abierta como Draft.
- No se ha realizado merge, release, despliegue a Vercel Preview/Production ni cambios en Neon.
- El siguiente paso de esta línea es mantener la misma jerarquía visual en los paneles auxiliares/históricos, y validar el conjunto en Vercel Preview solo cuando se autorice.

## 25. UI — curva de simulación de reinversión (24-12-2026)

- Se añade un gráfico de líneas al simulador de reinversión: capital aportado, capital final sin reinvertir y capital final con reinversión.
- La curva usa exclusivamente las filas ya generadas por computeDividendCompoundSimulation; no realiza peticiones ni modifica la cartera real. Se mantiene la etiqueta de simulación aislada/no garantizada.
- La tabla anual permanece disponible como detalle accesible y la gráfica incluye leyenda y descripción ARIA con los valores finales.
- Se corrigen dos cierres HTML sobrantes en el bloque del simulador, evitando que el navegador tenga que reparar el marcado.
- Build de desarrollo actualizado a v1.14.0-dev15; el esquema de backup continúa en v1.13.0.

## 26. Cobertura temporal y frescura del gráfico de dividendos (24-12-2026)

- La etiqueta «Historial completo» exige que la sección de dividendos haya terminado de paginarse, que la caché esté dentro de su TTL y que la versión de clasificación fiscal no tenga una migración pendiente.
- Los registros usan paidOn o dateTime como fecha de cobro, alineándose con el normalizador de histórico existente.
- Si los datos están antiguos, la clasificación necesita refrescarse o hay importes/fechas no comparables, las barras conocidas se conservan como subtotal y el gráfico comunica la limitación.
- Build de desarrollo y service worker actualizados a v1.14.0-dev15.

## 27. Verificación tras el gráfico del simulador y control de frescura (24-12-2026)

- GitHub Actions #2050, HEAD b58aed14d9032be21899ac5dba7e290d22b3c0e0: **523/523 pruebas**, 0 fallos; Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- La suite cubre la curva anual del simulador y la condición de datos frescos/reclasificación actual para etiquetar el gráfico mensual de dividendos como completo.
- El build v1.14.0-dev15 sigue sin desplegarse; la release oficial permanece en v1.13.0. PR #6 sigue abierta como Draft.

## 28. UI — reparto de cartera con gráficos de anillo (24-12-2026)

- Se rediseñan las tarjetas de exposición por divisa y mercado/bolsa con anillos SVG, una leyenda compacta y valores absolutos/porcentajes.
- La geometría sale de lib/allocation-donut.js. El helper ordena los grupos y verifica que la suma coincide con el denominador de cartera antes de generar segmentos; un subtotal no puede dibujarse como 100% del conjunto.
- Se preservan los estados existentes partial, not_comparable, stale, empty y not_requested. Los avisos de cobertura siguen visibles por encima de ambos gráficos y no se infieren exposiciones económicas ni países a partir de la divisa o del símbolo.
- El adaptador y el helper se incluyen en el service worker estático; no se cachean documentos HTML ni respuestas de API.
- Build de desarrollo actualizado a v1.14.0-dev15.

## 29. UI — lectura más visual del histórico de cartera (24-12-2026)

- Se convierten origen, identidad y cadencia observada en chips breves; se mantiene el estado de cobertura por encima del gráfico.
- La explicación sobre variación entre muestras y cobertura del inicio pasa a un desplegable, reduciendo el texto fijo.
- La curva añade un área tenue bajo cada intervalo consecutivo observado. Los huecos superiores a 3,5 horas conservan el trazo discontinuo y no reciben relleno, evitando sugerir continuidad donde faltan capturas.
- El canvas recibe una descripción accesible y la superficie del gráfico una capa visual sutil sin dependencias ni nuevas peticiones.
- Build de desarrollo actualizado a v1.14.0-dev15.

## 30. Verificación del rediseño de distribución e histórico (24-12-2026)

- GitHub Actions #2061, HEAD 7856a9849bd47caabd93ec1b2c36c0ca25e54f2b: **525/525 pruebas**, 0 fallos; Tailwind reproducible, sintaxis JavaScript y auditoría de dependencias completadas.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- La suite cubre la geometría de anillos SVG, la protección frente a subtotales incompletos, las leyendas accesibles, la caché estática, los chips de procedencia/cadencia y el relleno de la curva únicamente entre muestras observadas.
- Build de desarrollo v1.14.0-dev15; release oficial v1.13.0. PR #6 sigue abierta como Draft.
- No se ha realizado merge, release, despliegue Vercel Preview/Production ni cambios en Neon.

## 31. UI — resumen visual de alertas de precio (24-12-2026)

- El panel de vigilancia pasa a tarjetas por activo con objetivo, último precio verificable, desviación porcentual y estado visual.
- La escala horizontal representa desviación frente al objetivo en un rango limitado de ±5%, con el objetivo en el centro. El valor exacto permanece visible. No se dibuja la escala si la cotización es antigua o no verificable.
- Se incorpora un resumen con objetivos configurados, alcanzados, cotizaciones antiguas y símbolos sin precio; una barra segmentada separa cotizaciones actuales, antiguas y no disponibles.
- Se mantiene intacto el umbral de notificación de ±0,5%, la selección del activo al pulsar el símbolo y el contrato común de cobertura de datos.
- Build de desarrollo y service worker actualizados a v1.14.0-dev15; sin cambios de backend, proveedores, costes o configuración de producción.

## 32. UI — estados visuales de integraciones seguras (24-12-2026)

- Los modales de Trading 212 y Gemini sustituyen el bloque textual simple por tarjetas de estado con indicador visual y etiqueta principal.
- Trading 212 diferencia credenciales configuradas, consulta de cuenta, carga, datos parciales, datos antiguos, errores y estados no comparables. El entorno Demo/Live se muestra en una insignia aparte.
- Gemini distingue clave configurada de clave ausente. El texto mantiene explícito que la disponibilidad real solo se valida al solicitar un análisis.
- No se incluyen campos de entrada de secretos, no se muestran valores de credenciales y no se modifica ningún endpoint ni configuración del servidor.
- Build de desarrollo actualizado a v1.14.0-dev15.

## 33. Verificación del panel de vigilancia e integraciones (24-12-2026)

- GitHub Actions #2076, HEAD 90ba6b6c090caabf8cb9dd8784449a1bd47c5e1b: **528/528 pruebas**, 0 fallos; Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- Las pruebas cubren la barra de cobertura de alertas, el posicionamiento de precios actuales respecto al objetivo, la exclusión de cotizaciones antiguas y los estados visuales de Gemini/Trading 212.
- Build de desarrollo v1.14.0-dev15; release publicada v1.13.0; PR #6 abierta como Draft.
- No se ha realizado merge, release, despliegue Vercel Preview/Production ni cambios en Neon.

## 34. UI y fiabilidad — resumen de cartera con cobertura (24-12-2026)

- La sección de posiciones abiertas incorpora tres indicadores compactos: valor total/conocido, número de posiciones y cobertura de valoración.
- El valor solo se etiqueta como total cuando todas las posiciones tienen una valoración positiva y comparable en la divisa de cuenta. Si falta alguna, se muestra explícitamente como subtotal aproximado.
- Los pesos porcentuales quedan suspendidos cuando la valoración global está incompleta. Así no se normaliza el subconjunto de posiciones valoradas como si fuese el 100% de la cartera.
- La valoración individual válida y su P&L por posición se conservan; no se descartan datos que sí son comparables.
- Build de desarrollo actualizado a v1.14.0-dev15.

## 35. UI — lectura gráfica de rentabilidad por posición (24-12-2026)

- Cada tarjeta de posición incorpora una escala centrada en cero para visualizar la variación porcentual frente al precio medio. La escala se limita a ±10% y el porcentaje exacto sigue visible en la tarjeta.
- Las variaciones positivas y negativas tienen marcadores diferenciados. Si la rentabilidad individual no es calculable, se muestra un estado textual y no se dibuja un marcador inventado.
- La barra de peso de cartera pasa a una paleta neutral independiente de la rentabilidad. El peso continúa suspendido cuando la valoración global no está completa.
- No se añaden datos, fórmulas, peticiones ni dependencias: el gráfico utiliza las métricas actuales por posición.
- Build de desarrollo actualizado a v1.14.0-dev15.

## 36. Verificación del resumen de cartera y rentabilidad por posición (24-12-2026)

- GitHub Actions #2081, HEAD 9f1f3392c679726c263e319be78aba370923deb8: **529/529 pruebas**, 0 fallos; Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- La suite cubre el reset del resumen en cartera vacía, el denominador completo para pesos, la distinción entre subtotal y total, y las escalas de rentabilidad individual centradas en cero.
- Build de desarrollo v1.14.0-dev15; release publicada v1.13.0; PR #6 abierta como Draft.
- No se ha realizado merge, release, despliegue Vercel Preview/Production ni cambios en Neon.

## 37. UX — navegación rápida entre áreas del dashboard (24-12-2026)

- Se incorpora una barra de navegación secundaria para escritorio con enlaces directos a las ocho áreas principales: Mercado, Mapa 3D, Noticias, Inteligencia, Posiciones, Rendimiento, Vigilancia y Herramientas.
- Los destinos son los IDs reales de las secciones existentes; no se crean rutas, estados duplicados ni listeners adicionales.
- Los enlaces son accesibles por teclado, muestran foco visible, aplican scroll-margin para la cabecera sticky y respetan prefers-reduced-motion.
- La barra de pestañas móvil existente permanece intacta para evitar duplicar navegación en pantallas pequeñas.
- Build de desarrollo y service worker actualizados a v1.14.0-dev15.

## 38. Verificación de navegación principal y accesibilidad (24-12-2026)

- GitHub Actions #2081, HEAD 9f1f3392c679726c263e319be78aba370923deb8: **529/529 pruebas**, 0 fallos.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas.
- Se comprueban los ocho enlaces de navegación y que todos apuntan a IDs reales, sin duplicados. Se verifica el foco de teclado, el margen para la cabecera fija y la preferencia prefers-reduced-motion.
- Build de desarrollo v1.14.0-dev15; release publicada v1.13.0; PR #6 abierta como Draft.
- No se ha realizado merge, release, despliegue Vercel Preview/Production ni cambios en Neon.

## 39. UI — resumen gráfico de cobertura global del dashboard (24-12-2026)

- El resumen superior deja de ser una frase larga y pasa a una tarjeta compacta con estado general, tres contadores y una barra segmentada: correctos, atención y pendientes.
- Los bloques `ready` y `empty` se cuentan como confirmados; `partial`, `needs_reconciliation`, `not_comparable`, `stale` y `error` requieren atención; `loading`, `not_configured` y `not_requested` quedan pendientes.
- Las anchuras se calculan con enteros acotados y el último segmento absorbe el redondeo restante, sumando siempre 100% sin duplicar bloques.
- El estado vacío tiene un diseño separado; el resumen conserva `role=status`, `aria-live`, etiqueta accesible y tooltip con el detalle, pero no efectúa peticiones ni crea una fuente de datos nueva.
- Build de desarrollo actualizado a v1.14.0-dev15. La release publicada y el esquema de backup permanecen en v1.13.0.

## 40. Verificación del resumen gráfico global de cobertura (24-12-2026)

- GitHub Actions #2091, HEAD e396d4f1c259e45f6a1840df69339c63124efb15: **531/531 pruebas**, 0 fallos.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- Los tests verifican la clasificación exclusiva entre confirmados, atención y pendientes; el redondeo del último segmento para completar el 100%; el estado vacío; la accesibilidad y la ausencia de consultas adicionales.
- Build de desarrollo v1.14.0-dev15. PR #6 sigue abierta como Draft; la release oficial permanece en v1.13.0.
- Sin merge, release, despliegue Vercel Preview/Production ni cambios en Neon.

## 41. UI — desglose divergente de componentes del rendimiento (24-12-2026)

- Las barras del P&L realizado, P&L no realizado, dividendos e intereses se redibujan con un eje central de cero: pérdidas hacia la izquierda y ganancias hacia la derecha.
- Cada mitad representa hasta el 50% del ancho, con longitud relativa a la mayor magnitud absoluta. No se convierte ningún componente en porcentaje del resultado neto.
- El valor exacto con signo permanece en texto; el lector de pantalla recibe el nombre, dirección y magnitud de cada componente.
- Se mantiene la condición estricta `known.complete === true` y la exigencia de cuatro componentes numéricos; datos ausentes no se dibujan como cero.
- Build de desarrollo actualizado a v1.14.0-dev15; esquema de backup y release oficial siguen en v1.13.0.

## 42. Verificación del gráfico divergente de rendimiento (24-12-2026)

- GitHub Actions #2100, HEAD 1aa88c19cd190192598efe88ac22a58a0aa97fb6: **531/531 pruebas**, 0 fallos.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- La prueba comprueba el anclaje de ganancias a la derecha y pérdidas a la izquierda, el eje cero central, la escala máxima del 50% por lado, las cifras firmadas accesibles y la conservación del guard de comparabilidad completa.
- Build de desarrollo v1.14.0-dev15. PR #6 abierta como Draft; release oficial v1.13.0.
- No se ha realizado merge, release, despliegue Vercel Preview/Production ni cambios en Neon.

## 43. UI — mapa visual de concentración por bloques (24-12-2026)

- La sección Inteligencia añade una barra segmentada Top 1 / posiciones 2–5 / resto, calculada a partir de `top1WeightPct` y `top5WeightPct` que ya entrega el endpoint.
- El denominador permanece en las posiciones invertidas, coherente con HHI y pesos existentes; el efectivo disponible queda fuera y se indica junto al gráfico.
- Solo se presenta cuando la valoración está completa y se cumple `0 ≤ Top 1 ≤ Top 5 ≤ 100`. Si no, el gráfico vuelve a un estado no comparable y no inventa porcentajes.
- La suma de anchos enteros se mantiene en 100%; el segmento residual absorbe el redondeo. Las etiquetas conservan los porcentajes originales a una decimal.
- Sin cambios en API, proveedor, peticiones, fórmulas de concentración ni esquema de backup. Build de desarrollo v1.14.0-dev16.

## 44. UI — resumen de valoración observada en histórico diario (24-12-2026)

- Se añaden tres indicadores sobre la curva histórica: último valor invertido completo, cambio observado desde la primera captura completa y número de capturas completas del intervalo.
- El cálculo queda aislado en `summarizePositionSnapshotTrend` y utiliza exclusivamente filas `complete`, de la misma divisa y con `reportedInvestedValue` no negativo.
- Con una única observación no se publica cambio; con base inicial cero no se publica porcentaje. Los importes exactos y las fechas inicial/final siguen visibles.
- El texto aclara que la diferencia es un cambio de valoración y no rentabilidad, pues puede recoger aportaciones, retiradas, compras, ventas y cambios de divisa.
- No se añaden peticiones ni cambia el endpoint, el esquema de snapshots o la metodología de rentabilidad. Build de desarrollo v1.14.0-dev17.

## 45. Verificación del resumen de evolución histórica (24-12-2026)

- GitHub Actions #2114, HEAD 36d88592482fafb670ca50c20932194fde2e87a4: **536/536 pruebas**, 0 fallos.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- La suite cubre la selección de capturas completas de igual divisa, exclusión de parciales/errores/divisa distinta, fecha inicial/final, cambio nominal, cambio porcentual y base inicial cero.
- Build de desarrollo v1.14.0-dev17. PR #6 abierta como Draft; release oficial v1.13.0.
- Sin merge, release, despliegue Vercel Preview/Production ni cambios en Neon.

## 46. UI — evolución de concentración entre capturas (24-12-2026)

- La comparación histórica incorpora dos indicadores divergentes centrados en cero: cambio del peso de la mayor posición (Top 1) y del peso acumulado de las cinco mayores (Top 5).
- Se recalcula el ranking de cada fecha por separado; se comparan niveles de concentración, no identidades de posiciones ni rentabilidades individuales.
- Solo se presenta cuando `completeComparison === true`, todos los pesos son numéricos y no negativos, y la suma de cada captura está dentro de la tolerancia de redondeo del 100%.
- El resultado se expresa en puntos porcentuales (pp). Un aumento significa mayor peso relativo de los principales instrumentos; una bajada, menor peso relativo. No se atribuye el movimiento a rentabilidad.
- Reutiliza el resultado de la comparación histórica que el usuario solicita; no incorpora llamadas nuevas a Neon o Trading 212 ni modifica el cálculo base.
- Build de desarrollo actualizado a v1.14.0-dev18.

## 47. Verificación de concentración histórica Top 1 / Top 5 (24-12-2026)

- GitHub Actions #2124, HEAD 6d9e8fde03afc75c2639965e0240d411bf25346a: **537/537 pruebas**, 0 fallos.
- Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- Los tests cubren comparación completa, suma de pesos por captura cercana al 100%, eje cero, cambios expresados en puntos porcentuales y exclusión de datos parciales/no comparables.
- Build de desarrollo v1.14.0-dev18. PR #6 sigue abierta como Draft; release estable v1.13.0.
- La revisión visual en Vercel Preview y la validación final de flujos reales siguen pendientes de autorización; no se ha desplegado Preview ni Production y no hay cambios en Neon.

## 48. Estado de cierre y tareas restantes (24-12-2026)

- Desarrollo de código F0–F3: implementado en la rama; F4 estática (tests, sintaxis, auditoría de dependencias y reproducibilidad CSS) verificada por GitHub Actions #2129 con **542/542 pruebas**, 0 fallos.
- Build visible: v1.14.0-dev18. PR #6 abierta como Draft; `main` continúa en v1.13.0.
- Para considerar v1.14 cerrada faltan: (1) auditoría final de cobertura de estados en las rutas P0/P1 restantes; (2) revisión visual en Vercel Preview con datos de prueba y configuración aislada; (3) comprobar integraciones, histórico/Neon, gráficos y exportaciones en navegador real; (4) corregir incidencias encontradas y repetir CI; (5) preparar changelog/release y revisar la PR antes de cualquier merge.
- P2 de calendarios oficiales de festivos y cierres anticipados permanece fuera del cierre funcional actual: el horario se describe como habitual/orientativo y no como confirmación de mercado abierto.
- No se ha desplegado Preview ni Production. La revisión de Preview requiere autorización expresa; Production, merge y release siguen bloqueados hasta la aprobación correspondiente.

## 49. F4 — cobertura de la ruta privada de cotizaciones (24-12-2026)

- Se añade `api-quote-handler.test.js` para probar el handler completo, no solo el normalizador de divisa: respuesta de cotización, hora del proveedor separada de hora de consulta, fallback a la última vela cuando falta `regularMarketTime`, fallo de conversión FX, divisa no ISO, autenticación, método HTTP y longitud máxima de símbolo.
- La prueba confirma que el fallo de FX no borra el precio original ni inventa un cambio de divisa; la respuesta lo señala mediante `fxFallback: true` y `fxToEur: null`.
- No se cambia el comportamiento de producción de la ruta; esta iteración añade cobertura de regresión para las rutas P1 de cotización.
- Build de interfaz permanece en v1.14.0-dev18; no hay cambio de HTML, assets, esquema de backup ni service worker.

## 50. Verificación de la cobertura del handler de cotizaciones (24-12-2026)

- GitHub Actions #2129, HEAD 8f296704ddb3049019cf623edc83910609d74aac: **542/542 pruebas**, 0 fallos.
- Compilación Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript completadas correctamente.
- Se mantiene PR #6 abierta como Draft. `main` continúa en v1.13.0; no se ha desplegado Preview/Production, ni se ha modificado Neon o Trading 212.

## 51. P0 — búsqueda manual sin suposición de divisa ni paridad (24-12-2026)

- La búsqueda universal deja de crear activos personalizados con `quoteCcy: EUR` y `fxToEur: 1.0` por defecto. Esa combinación podía alimentar el calculador de riesgo con una divisa/conversión ficticia antes de recibir una cotización verificable.
- Los atajos conocidos declaran su divisa de cotización (EUR para índices/acciones BME listadas, USD para oro/plata XAU/XAG). Los resultados de resolución sin divisa conservan `quoteCcy: —` y `fxToEur: null`.
- Únicamente una divisa EUR confirmada inicia con conversión 1:1. Para USD, GBP, GBX y otras divisas, el FX queda pendiente hasta que `/api/quote` devuelva un cambio positivo y verificable.
- `selectActiveAsset` ya bloquea la conversión cuando `fxToEur` no es positivo; el cambio aprovecha ese guard existente, no modifica cálculos ni contratos de API.
- Build visible actualizado a v1.14.0-dev19; el esquema de backup y release oficial siguen en v1.13.0.

## 52. Verificación de divisa y FX en búsqueda manual (24-12-2026)

- GitHub Actions #2134, HEAD 29a79519b78f49286a043474cb31c7603fa8241d: **543/543 pruebas**, 0 fallos.
- Tailwind reproducible, sintaxis JavaScript y auditoría de dependencias completadas correctamente.
- La prueba de UI verifica que un símbolo sin divisa no recibe EUR ni conversión 1:1 por defecto; los atajos conocidos declaran USD/EUR y solo EUR confirmado arranca con FX 1.
- Build visible v1.14.0-dev19. PR #6 continúa abierta como Draft; `main` permanece en v1.13.0.
- No se ha desplegado Preview/Production ni se han modificado Neon o Trading 212.


## 53. Coherencia entre el feed de noticias y el globo 3D (25-12-2026)

- El estado geográfico del globo consulta el estado ya renderizado del feed de noticias en lugar de interpretar por sí solo una lista vacía como ausencia confirmada.
- Se distinguen `not_requested`, `not_configured`, `loading`, `empty`, `partial`, `stale` y `error`; una recarga fallida con titulares anteriores se presenta como lectura antigua conservada, no como una cobertura actualizada.
- Cada transición del estado del feed vuelve a evaluar el bloque del globo y el resumen global, sin disparar consultas adicionales ni reconstruir la fuente cartográfica.
- Los conteos permanecen desconocidos antes de consultar o tras un fallo sin datos anteriores; el cero solo se conserva cuando la consulta confirma que no hay titulares.
- Se añade una prueba de regresión para la sincronización de estados y se actualizan la versión de desarrollo y la caché estática a v1.14.0-dev20.
- La validación CI de esta iteración queda pendiente de la ejecución del workflow sobre el nuevo commit.


## 54. Auditoría documental de conversiones, FEE y transferencias (25-12-2026)

- El esquema OpenAPI oficial de `HistoryTransactionItem` limita el registro a `type`, `amount` (en la divisa de la transacción), `currency`, `dateTime` y `reference`. Los tipos documentados incluyen `WITHDRAW`, `DEPOSIT`, `FEE`, `TRANSFER`, `INTEREST_ON_FREE_CASH` y `LENDING_INTEREST`; `FEE` no especifica por sí solo si el coste es FX, impuesto o comisión.
- El esquema de `FillWalletImpact` sí expone `taxes[]`, con `name`, `quantity`, `currency` y `chargedAt`. Los nombres documentados incluyen `CURRENCY_CONVERSION_FEE`, `COMMISSION_TURNOVER`, `FINRA_FEE`, `FRENCH_TRANSACTION_TAX`, `PTM_LEVY`, `STAMP_DUTY`, `STAMP_DUTY_RESERVE_TAX` y `TRANSACTION_FEE`. La futura conciliación debe intentar atribuir FEE con esos datos solo cuando la correspondencia sea inequívoca; no inferir FX por el tipo genérico.
- En el primer extracto de actividad se localizaron 106 registros «Tasa de cambio de divisa» en 106 marcas temporales distintas y 212 registros «Cambio de divisa»: exactamente dos patas en cada marca temporal, una EUR y otra extranjera. La distribución de las divisas extranjeras es HUF 71, USD 21 y GBP 14.
- La suma de los 106 importes de coste FX redondeados que aparecen en las líneas es aproximadamente -0,87 EUR. El resumen de Trading 212 declara -3,02 EUR como coste FX para el mismo periodo. La diferencia aproximada de -2,15 EUR sigue pendiente de atribución y podría incluir costes de ejecuciones; se debe comprobar en `taxes[]` y en los informes, no imputarla por suposición.
- El recuento documental de 106 costes FX coincide con el de movimientos DEPOSIT/WITHDRAW que la aplicación no puede convertir históricamente a EUR. Es una pista de correlación, no prueba de correspondencia uno a uno: falta cotejar referencias y pares de la respuesta API. Hasta entonces esos movimientos siguen sin convertirse y no se excluyen del capital por heurística.
- La comparación actualizada de ambos extractos identifica 56 transferencias Invest: 50 con correspondencia en CFD y 6 en Crypto. 55 parejas comparten marca temporal exacta; una pareja Crypto tiene igual importe y signo opuesto con una diferencia de un segundo. Se conserva como candidata de alta confianza, pero no se aplica a los cálculos hasta confirmar el emparejamiento con referencias de origen.
- Se corrigen los textos de interfaz que describían todos los registros `FEE` como «comisiones/costes FX». Ahora se presentan como registros FEE pendientes de clasificar y atribuir. No cambia el cálculo financiero ni se añaden conversiones.

## 55. Arquitectura multicartera Invest + CFD (25-12-2026)

- Objetivo funcional: mantener vistas individuales de Invest y CFD y añadir un consolidado que compense transferencias internas identificadas entre ambas cuentas sin ocultar movimientos no emparejados.
- Fuente Invest: API pública de Trading 212, habilitada para cuentas Invest y Stocks ISA. El esquema actual no da acceso a CFD.
- Fuente CFD: exportación CSV oficial. Trading 212 documenta seis categorías combinables en un archivo: posiciones cerradas, órdenes, transacciones, ajustes de dividendos, intereses overnight e intereses sobre efectivo. El CSV usa `RecordType` para distinguir filas y permite exportar hasta 12 meses por archivo.
- Limitación: el export CFD documentado cubre actividad histórica/cerrada, pero todavía no exporta posiciones abiertas. Estas se incorporarán como snapshots de extractos, con fecha de referencia y antigüedad visibles.
- Reglas de seguridad contable: no sumar una misma transferencia como aportación en el consolidado; no compensar sin pareja de importe/divisa/fecha y evidencia suficiente; conservar siempre el registro de origen y su clasificación; no mezclar P&L CFD con P&L Invest como si sus bases de cálculo fueran idénticas.
- No se añaden endpoints CFD no documentados, servicios de pago, escrituras del broker ni cambios de Neon en esta fase. El parser CSV deberá implementarse contra un archivo real de exportación para no inventar nombres de columnas ni reglas de formato.
- La navegación acordada para la siguiente evolución es híbrida: menú lateral persistente, barra superior de contexto, Inicio con resúmenes compactos, sección independiente Mercados y noticias (globo 3D y feed sincronizados), Cartera, Rendimiento, Herramientas y Configuración. El panel largo actual se conserva mientras se diseña la migración sección por sección.

## 56. Corrección semántica de registros FEE y versión dev21 (25-12-2026)

- La interfaz ya no etiqueta los registros genéricos `FEE` como si todos fueran comisiones FX. Se indica que están pendientes de clasificación y atribución a ejecuciones o costes del broker.
- Se añade una prueba de regresión para impedir que el texto vuelva a inferir que `FEE` significa coste FX.
- Versión visible y caché del service worker actualizadas a `v1.14.0-dev24`; la release publicada continúa en v1.13.0.
- La validación CI de esta revisión queda pendiente. No se fusiona PR #6 ni se despliega Preview/Production.


## 57. Inspección de movimientos pendientes y tipos genéricos FEE (25-12-2026)

- Se añade `lib/transaction-audit.js`, un módulo puro de solo lectura que agrupa los registros recibidos en: DEPOSIT/WITHDRAW sin conversión de cuenta verificable, FEE genéricos, TRANSFER y tipos desconocidos.
- Cada fila conserva referencia, fecha, tipo, importe original, divisa original, fuente FX e importe convertido únicamente cuando el mapeador confirma la divisa de cuenta. No aplica cotizaciones actuales, no usa el campo adicional `amountInEuro` como FX histórico y no inventa información ausente.
- La vista plegable se integra dentro de Rendimiento → Capital & Realizado. Cada grupo está cerrado por defecto y tiene desplazamiento propio, para inspeccionar el historial sin alargar la página principal.
- Los registros FEE se describen como tipo genérico, sin suponer que sean FX. Las transferencias se presentan con dirección basada en el signo, pero sin emparejarlas con CFD: la API no expone la contraparte.
- Se añade `transaction-audit.test.js` para importes originales, divisas ausentes, FEE genérico, transferencias firmadas y tipos desconocidos.
- La inspección no altera el capital neto, la elegibilidad de flujos, dividendos, P&L, XIRR ni Modified Dietz. No realiza peticiones adicionales a Trading 212 ni escribe en Neon.
- Build actualizado a `v1.14.0-dev24`; validación CI pendiente.


## 58. Sincronización bajo demanda de la inspección (25-12-2026)

- La captura de Preview mostraba que el resumen de integridad ya tenía los movimientos cargados, pero el nuevo inspector conservaba el texto inicial de "Pendiente de consultar".
- Se añade un listener `toggle` en el propio elemento `details`: al abrir el inspector, se fuerza una nueva representación usando el array actual `t212ActivityState.transactions` y la divisa actual de cuenta.
- Esta actualización es exclusivamente local. No llama al endpoint de historial ni consume cuota API adicional.
- La clave de render incorpora ahora la identidad del primer y último registro, junto con el recuento, fecha de sincronización, estado de finalización y carga. Así se reducen las posibilidades de conservar una tabla obsoleta cuando se reemplaza el contenido.
- Se añade una aserción de regresión para comprobar la conexión del evento `toggle`.
- Versión de desarrollo actualizada a `v1.14.0-dev24`; CI y nueva Preview pendientes.


## 59. Estado del inspector durante recuperación del historial (26-12-2026)

- El evento click delegado del panel Rendimiento ignora las interacciones dentro de `#perf-transaction-audit`: desplegar sus tablas no dispara una nueva sincronización de Trading 212.
- Cuando todavía no hay transacciones en memoria, el inspector diferencia entre historial en curso, ausencia de registros y falta de configuración.
- El estado vacío no se guarda en `transactionAuditLastRenderKey`, permitiendo que una nueva página o lote vuelva a intentar renderizar el panel.
- El evento `toggle` vuelve a leer los registros de memoria. Si el navegador restaura el elemento abierto antes de conectar los listeners, se realiza también una lectura local de respaldo.
- Build actualizado a `v1.14.0-dev24`; CI pendiente.


## 60. Corrección de ámbito del inspector y estabilidad de la base (27-12-2026)

- Se recupera en la rama de trabajo el árbol completo de dev24 antes de continuar. El rollback se ha realizado mediante un commit nuevo, sin reescribir el historial de la rama ni alterar el deployment Preview/Production.
- Causa del inspector vacío localizada: `renderTransactionAuditPanel` invocaba `setText`, pero el helper estaba declarado dentro de `renderPerformanceAttributionPanel` y no era visible desde el inspector. El fallo ocurría antes del bloque `try/catch` en la rama vacía y también impedía presentar el estado de error del módulo.
- Se añade un setter local y una prueba de regresión que verifica que está declarado dentro de `renderTransactionAuditPanel`. No se modifica la elegibilidad de depósitos, retiradas, transferencias, FEE, ni los cálculos XIRR/Modified Dietz/P&L.
- Se actualiza el bundle y caché a `v1.14.0-dev26` para evitar que el navegador conserve el JavaScript anterior. La nueva versión parte del código de dev24; dev25 no se utiliza como base.
- CI pendiente. No se despliega Preview hasta que la suite completa pase.

## 61. Nueva evidencia documental sobre las conversiones de divisa (27-12-2026)

- El centro de ayuda oficial de Trading 212 explica que Invest permite mantener múltiples monedas y que los extractos incluyen registros de "currency conversion". Esto confirma que las conversiones aparecen en el historial contable como movimientos específicos, no como depósitos bancarios externos.
- En el extracto Invest 2025-01-01 a 2026-05-01 se han vuelto a contar 106 líneas `Tasa de cambio de divisa`, agrupadas en 106 marcas temporales distintas. En cada marca temporal aparecen exactamente dos líneas `Cambio de divisa`: una en EUR y otra en divisa extranjera. Total: 212 patas de conversión.
- Distribución de las patas extranjeras: HUF 71, USD 21 y GBP 14. Las 106 tasas suman aproximadamente -0,87 EUR con el redondeo mostrado en el extracto.
- El recuento 106 coincide con el número de DEPOSIT/WITHDRAW que el dashboard marca como sin conversión EUR histórica. Es una correlación estructural muy fuerte, pero todavía no se ha cotejado con las referencias exactas de cada fila API. Por tanto, aún no se eliminan del cálculo de flujos.
- El mismo extracto incluye otra columna `Coste FX` en las ejecuciones de órdenes; su resumen declara -3,02 EUR de Coste FX y -0,71 EUR de comisiones de terceros. El informe anual 2025 declara -2,41 EUR de Coste FX y -0,46 EUR de comisiones de terceros. Esto demuestra que los 106 costes de cambio manuales no explican por sí solos todo el FX del periodo: las ejecuciones aportan costes adicionales y deben analizarse a través de `taxes[]`/costes de fill, evitando dobles contabilizaciones.
- Regla provisional: emparejar conversiones solo cuando haya dos patas únicas (una EUR y otra extranjera) en la misma marca temporal, con identificadores válidos y roles compatibles. Las coincidencias ambiguas o con diferencia de redondeo no se aplicarán automáticamente; se presentarán como candidatas de inspección.


## 62. Exportación directa de historial CSV — dev28 (27-12-2026)

- La documentación oficial de Trading 212 confirma el flujo asíncrono `POST /api/v0/equity/history/exports` → `GET /api/v0/equity/history/exports` → `downloadLink` cuando el estado es `Finished`. Límites funcionales: 1 solicitud cada 30 segundos y 1 consulta de estado por minuto.
- La solicitud/descarga se integra como acción POST en la función existente `/api/t212`, autenticada mediante sesión del propietario y usando exclusivamente las credenciales privadas del servidor. No se añade una Serverless Function nueva ni se aceptan claves enviadas desde el navegador.
- El servidor solo solicita `includeOrders`, `includeTransactions`, `includeDividends` e `includeInterest`; no ejecuta órdenes, no cambia posiciones ni escribe en Neon.
- El enlace de descarga se valida contra HTTPS y el host de informes esperado, sin redirecciones ni reenvío de credenciales. Se limita el tamaño de respuesta a 25 MB y se entrega el CSV al navegador como descarga.
- Se añade una interfaz bajo Rendimiento → Capital & Realizado para escoger fechas, solicitar el informe y comprobar/descargar manualmente. El identificador temporal queda en sessionStorage, no se guarda ningún secreto, y se respetan los tiempos de espera del endpoint.
- El informe queda como evidencia de auditoría descargable; no se importa automáticamente ni modifica la clasificación contable. La conciliación sigue siendo una fase separada.
- Build actualizado a `v1.14.0-dev28`. CI pendiente.


## 63. Conciliación documental de movimientos — actualización 27-12-2026

- El cotejo fila a fila de los extractos identifica 56 transferencias Invest: 50 tienen contraparte CFD y 6 contraparte Crypto. Las 50 parejas CFD comparten fecha, hora e importe opuesto. En Crypto hay cinco coincidencias exactas y una con el mismo importe opuesto y un segundo de diferencia.
- Se identifican 7 compras con tarjeta en Invest, coherentes en fecha/importe con las 7 compras del extracto de tarjeta. El extracto explica financiación Just-in-Time y que su resumen no incluye las transferencias desde/hacia Invest. Debe contarse el gasto una sola vez; se investigará normalización horaria antes de emparejar por timestamp.
- El CSV oficial es la mejor fuente para cerrar referencias de API con movimientos del extracto. La exportación manual desde la app de Trading 212 también está disponible, pero se facilita ahora la generación a través de la API para evitar trabajo manual.
- La hipótesis de que los 106 DEPOSIT/WITHDRAW sin EUR sean patas de FX sigue sin estar probada uno-a-uno. No se excluyen del capital ni se convierten hasta vincular registros mediante fecha/hora/importe/divisa y referencias sin ambigüedad.
- Los 186 FEE permanecen genéricos. La clasificación solo se hará cuando se empareje una fila con `taxes[]` del fill (nombre, cantidad, divisa y fecha) o con el registro del extracto; los agregados anuales sirven para control, no para asignar un tipo a cada movimiento.


## 64. Integración en la función T212 existente — dev28 (27-12-2026)

- Se mueve la generación y descarga de informes oficiales a la rama POST de `/api/t212`. El GET de cartera e historial mantiene el recorrido existente.
- Se elimina la ruta independiente de exportación para no sumar una Serverless Function y respetar el límite del plan Hobby.
- La sesión de propietario, la comprobación same-origin para POST y la validación que rechaza credenciales enviadas desde el navegador se mantienen en el handler común. Las claves y el entorno se toman solo de variables privadas del servidor.
- La exportación sigue siendo manual: el usuario solicita el informe y después consulta su estado/descarga; se respetan los 30 segundos entre solicitudes y 60 segundos entre consultas de estado.
- La URL firmada de descarga solo se acepta si usa HTTPS y el host de informes permitido; no se reenvían credenciales, no se permiten redirecciones y se mantiene el límite de 25 MB.
- El CSV descargado es evidencia para conciliación. No se importa automáticamente ni altera capital, P&L, dividendos, XIRR o Modified Dietz.
- Build actualizado a `v1.14.0-dev32`; CI y Preview pendientes.


## 65. Exportación multi-año por tramos naturales — dev32 (27-12-2026)

- Causa del HTTP 400 observado en la interfaz: el intervalo 01/01/2025–26/12/2026 abarcaba dos años naturales. Trading 212 limita cada informe CSV a un año natural por archivo; la comunidad oficial confirma que los históricos de varios años se exportan como un archivo por año.
- Referencias: [anuncio oficial de exportación, límite de un año natural](https://community.trading212.com/t/new-feature-export-your-investing-history/35612) y [confirmación posterior del límite](https://community.trading212.com/t/new-feature-export-your-investing-history/35612?page=7). La referencia API oficial documenta el flujo asíncrono y los límites de 1 solicitud cada 30 segundos y 1 consulta de estado por minuto.
- Se añade `t212-export-browser.js`, que divide un intervalo en cortes UTC por año natural, validando fechas reales (incluidos años bisiestos). Ejemplo: 01/01/2025–26/12/2026 se convierte en dos periodos: 2025 completo y 01/01/2026–26/12/2026.
- La interfaz procesa un informe cada vez: solicita el primer periodo, consulta/descarga el CSV, prepara el siguiente y repite. No lanza múltiples peticiones automáticamente ni supera los límites de Trading 212.
- El progreso y el identificador de informe activo se guardan solo en `sessionStorage`; los campos de fecha quedan bloqueados mientras el lote está activo y recuperan su estado al recargar la misma pestaña.
- El servidor valida también que cada POST abarque un único año UTC, para impedir que una llamada directa eluda la segmentación visual.
- Pruebas añadidas para rangos multi-año, año bisiesto, fecha imposible, rango invertido y coherencia de claves de caché. Los CSV descargados siguen sin importarse automáticamente ni modificar capital, P&L, dividendos, FX o rentabilidades.
- Build actualizado a `v1.14.0-dev32`; CI y Preview pendientes.


## 66. Conciliación de la tarjeta Trading 212 — evidencia independiente (27-12-2026)

- Se localiza el extracto independiente de la tarjeta Paynetics para 01-01-2025 a 26-12-2026. Su resumen declara exactamente 7 compras y un volumen de débito total de `-135,35 EUR`; no hay retiradas de cajero, créditos, reembolsos ni pagos recibidos en la tarjeta.
- Las siete compras son: Wallapop `-45,13 EUR` (09-09-2025), Steam `-4,87 EUR` (16-09-2025), Mercadona `-8,15 EUR` (29-01-2026), Repsol `-18,68 EUR` (30-01-2026), Steam `-3,67 EUR` (03-03-2026), Shopify `-1,00 EUR` (07-05-2026) e iFixit `-53,85 EUR` (27-08-2026). Los siete importes coinciden con siete líneas `Compra de tarjeta` del extracto de actividad Invest y suman `-135,35 EUR`.
- El extracto de tarjeta explica que funciona con financiación Just-in-Time y que su resumen de compras no incluye transferencias desde/hacia Invest. Por tanto, las siete compras son el gasto económico y sus apuntes en Invest son su reflejo de financiación/liquidación: se contabilizan una sola vez. No se debe sumar el total de tarjeta una segunda vez como salida de cartera ni tratar el movimiento de financiación como un nuevo gasto.
- Las marcas temporales impresas en ambos extractos no coinciden literalmente; la diferencia cambia entre 2 y 3 horas según la fecha. Esto apunta a convenciones de zona horaria distintas. No se fuerza un emparejamiento por timestamp; se conserva como conciliación por importe exacto, fecha y unicidad de la compra hasta normalizar la zona horaria o cotejar el ID en el CSV/API.
- Los `Adyen` positivos y `Pago/Reembolso de Adyen` son movimientos del procesador/fondos, no evidencia suficiente de aportaciones bancarias externas. Deben conciliarse con la actividad de tarjeta y los registros de saldo; no se deben sumar como aportaciones externas por el mero texto del tipo.
- Estado: importe y número de compras reconciliados con evidencia de un segundo extracto; falta validar el ID/contraparte y el desplazamiento horario en el CSV/API. No se modifica la elegibilidad de flujos hasta cerrar esa última parte.

## 67. Costes Invest 2025 — marco de conciliación

- El extracto anual de costes separa costes de producto de `3,29 EUR` (tasas, impuestos y costes de transacción de instrumentos) y costes de servicio de `2,41 EUR` (tarifa de cambio FX y pagos con tarjeta/proveedores). El total de costes y cargos es `5,70 EUR`; los retornos brutos de `104,14 EUR` pasan a retornos netos de `98,44 EUR`.
- La explicación del informe identifica como costes de producto, entre otros, stamp duty, PTM levy, impuesto francés sobre transacciones, SEC/FINRA y retenciones; los costes de servicio Invest incluyen pagos por tarjeta/proveedor y tarifa FX.
- Esto confirma que la categoría API `FEE` agrupa conceptos heterogéneos. No se clasificarán los 186 registros como FX. Para resolverlos se necesita cada componente `taxes[]`/fill o la coincidencia del movimiento en el extracto, evitando duplicar retenciones ya representadas en el desglose de dividendos.
- El resumen anual del estado de cuenta muestra `Coste FX -2,41 EUR` y `Comisiones de terceros -0,46 EUR`; estos importes no se deben combinar sin reconciliación con los agregados `3,29 + 2,41 = 5,70 EUR` del informe de costes, ya que el alcance/categorización de cada documento no es idéntico.


## 68. Conciliación de transferencias Invest ↔ CFD/Crypto — 27-12-2026

- Se compararon las 56 filas Invest de `Transferencia entre cuentas` con las secciones de transacciones CFD y Crypto. Resultado: 50/50 pares CFD por misma fecha, hora e importe opuesto; las seis restantes aparecen en Crypto.
- CFD: las entradas desde CFD a Invest suman `+498,27 EUR`; las salidas desde Invest a CFD suman `-489,86 EUR`. El flujo neto recibido por Invest es `+8,41 EUR`; la contraparte CFD totaliza exactamente `-8,41 EUR`. Las 50 marcas temporales coinciden al segundo.
- Crypto: tres transferencias desde Invest por `10,00 EUR` cada una y una devolución de `24,67 EUR` en octubre de 2025; en abril de 2026, una transferencia de `10,00 EUR` y una devolución de `9,19 EUR`. El neto de Invest es `-6,14 EUR`, opuesto al neto de Crypto `+6,14 EUR`. Crypto declara un resultado cerrado acumulado de `-6,14 EUR`; la conciliación de efectivo entre cuentas cuadra con esa pérdida. Cinco pares coinciden al segundo y el sexto difiere un segundo (09:30:16 Invest frente a 09:30:17 Crypto).
- Para rentabilidad individual de Invest, estas transferencias siguen siendo flujos que entran/salen de la cuenta y el código actual las mantiene como `internal_account_transfer`. Para una rentabilidad consolidada Invest+CFD+Crypto se neutralizan por parejas; no son aportaciones/retiros bancarios externos.
- La correspondencia documental de importe, fecha y dirección queda cerrada. La referencia/ID del CSV/API todavía debe utilizarse como control de identidad técnica y deduplicación; no hace falta volver a inferir contrapartes a partir de texto libre.


## 69. Dev30 — descarga S3, fills BUY y conciliación FEE

- La descarga de informes admitía solo el host global `trading212-reports.s3.amazonaws.com`; los enlaces firmados pueden utilizar endpoints regionales AWS S3. Se amplía la allowlist únicamente a endpoints virtual-hosted o path-style del bucket exacto `trading212-reports`. No se acepta ningún otro bucket ni dominio; se mantienen HTTPS, sin userinfo/puerto/hash y sin redirecciones. En un bloqueo se devuelve solo el hostname para depuración, nunca la URL firmada.
- El P&L realizado por fills no cuenta como ausencia de dato un BUY de Invest sin campo `realisedProfitLoss`: una compra no realiza beneficio ni pérdida. Se interpreta como cero solo cuando la divisa del fill coincide con la divisa de cuenta. Un SELL sin resultado, un tipo desconocido o una divisa distinta continúan pendientes.
- Se añade conciliación de `FEE` contra `taxes[]` de fills solo si fecha UTC, divisa e importe absoluto generan una correspondencia 1:1 única. Duplicados/candidatos múltiples siguen ambiguos. Las comisiones conciliadas dejan de figurar como costes genéricos pendientes, pero no se suman otra vez al resultado.
- El inspector separa FEE conciliados de FEE no atribuidos y conserva la fila original; la tarjeta de resultado conocido usa el mismo recuento reconciliado.
- Build actualizado a `v1.14.0-dev32`; CI y Preview pendientes.


## 70. Dev31 — desbloqueo seguro de exportación S3 aleatoria

- El host recibido en el error de exportación del usuario fue `tzswiy3zk5dms05cfeo.s3.eu-central-1.amazonaws.com`. Es un endpoint virtual-hosted de Amazon S3 con nombre de bucket aleatorio, no el bucket fijo `trading212-reports` del ejemplo de documentación.
- La API oficial de Trading 212 devuelve el `downloadLink` del informe cuando el estado es `Finished`; dicho enlace puede tener host S3 diferente por informe. La allowlist se amplía solo para nombres de bucket DNS válidos y endpoints virtual-hosted S3 con sufijo exacto `amazonaws.com`. No se permite cualquier subdominio ni path-style para buckets desconocidos.
- Se mantienen HTTPS, sin credenciales embebidas, puerto, fragmento ni redirecciones; además siguen vigentes el límite de tamaño y la descarga de solo lectura.
- El CSV queda pendiente de descarga por el usuario para terminar la conciliación histórica. Build `v1.14.0-dev32`; CI y Preview pendientes.


## 71. Dev32 — conciliación conservadora de conversiones internas y FEE FX

- Los extractos de actividad de Trading 212 de 2025-01-01 a 2026-07-01 muestran 106 marcas temporales distintas de `Tasa de cambio de divisa`, cada una con dos patas `Cambio de divisa`: una en EUR y otra en divisa extranjera. Se observaron conversiones EUR/GBP, EUR/HUF y EUR/USD. Se incorpora una detección conservadora de esas conversiones en los registros API `DEPOSIT/WITHDRAW`.
- Solo se emparejan dos registros con IDs originales, misma fecha UTC normalizada, exactamente una entrada DEPOSIT positiva y una salida WITHDRAW negativa, monedas distintas y exactamente una de las patas en la moneda de la cuenta. Cualquier grupo ambiguo, incompleto o sin identidad estable queda pendiente.
- El importe de la pata de la moneda de cuenta determina la equivalencia histórica de la otra pata. No se consulta ni aplica el tipo de cambio actual.
- Las dos patas emparejadas se muestran como cambio de divisa conciliado y se excluyen de depósitos/retiradas externas y de los flujos XIRR/Modified Dietz de Invest. Las transferencias Invest↔CFD/Crypto siguen siendo flujos de la cuenta Invest y no se alteran.
- Una FEE puede conciliarse con una conversión solo si fecha UTC y divisa dejan exactamente un registro FEE y una conversión candidata. El coste se convierte al tipo implícito de esa conversión y se marca como conciliado; no se suma de nuevo al P&L hasta verificar si el P&L de Trading 212 ya refleja el coste.
- El extracto 2025-01-01 a 2026-07-01 contiene exactamente 106 tasas FX, cada una con dos patas de conversión (212 patas en total); el extracto 2026-07-01 a 2026-12-26 no contiene eventos FX de ese tipo. La coincidencia numérica con los 106 DEPOSIT/WITHDRAW pendientes del panel es exacta, pero el CSV/API debe confirmar que las referencias y fechas identifican los mismos registros. Los movimientos restantes no se presumen conversiones.
- Tests añadidos para pares EUR/GBP y EUR/HUF, grupos ambiguos y comisiones FX. Build `v1.14.0-dev32`; CI y Preview pendientes.


## 72. Validación integrada de dev32 y puertas de cierre (28-12-2026)

- El código del HEAD 3686611d496a06d5bd357cbc809db5b8b8a48df8 muestra v1.14.0-dev32 en la interfaz y usa la caché estática aetherterm-v1.14-data-status-dev32.
- GitHub Actions run #52129921439, ejecutado sobre ese HEAD el 27-12-2026, terminó con resultado success. Esta validación posterior sustituye las notas de CI pendiente incluidas durante el trabajo de los apartados 69–71.
- La integración Vercel comunicó el 28-12-2026 que el Preview de la rama estaba READY: https://aetherterm-global-git-feat-v1-14-data-c4ff30-aether-term-global.vercel.app/. Esto confirma el despliegue técnico del Preview, no una revisión visual ni la aceptación funcional.
- Production sigue en v1.13.0; PR #6 permanece abierta como Draft. No se ha fusionado, no se ha cambiado main, no se han aplicado migraciones Neon y no se han realizado escrituras en Trading 212.
- Pendientes para el cierre técnico: revisión visual en escritorio/móvil; validar el flujo completo de exportación multi-año en la cuenta Demo/Live autorizada; comprobar los CSV descargados con sus referencias/IDs originales; y ejecutar de nuevo CI tras las correcciones que resulten de esa revisión.
- La conciliación financiera personal no se considera cerrada solo porque el código pase CI. Los 106 movimientos candidatos a conversión FX deben confirmarse contra IDs y referencias oficiales; los registros ambiguos, los FEE sin atribución inequívoca y cualquier movimiento sin conversión histórica verificable deben seguir etiquetados como pendientes. No se usa FX actual ni se imputan costes dos veces.
- Los CSV y extractos personales no se incorporan al repositorio ni a fixtures públicos. Para la revisión pueden anonimizarse localmente, conservando IDs/referencias necesarias para deduplicar y emparejar. No se deben compartir claves API, secretos ni credenciales.


## 73. Corrección del origen de autenticación Auth0 en Preview — dev33 (28-12-2026)

- Diagnóstico confirmado: la URL de Preview por rama y `AUTH0_BASE_URL` no coincidían. El inicio de sesión desde el hostname de la rama creaba una cookie PKCE `__Host-` asociada exclusivamente a ese host; Auth0 devolvía el callback al dominio estable configurado, donde el navegador no envía esa cookie. El callback rechazaba correctamente la transacción.
- `loginHandler` compara el host/protocolo de la petición con el origen canónico `AUTH0_BASE_URL`. Si difieren, responde con una redirección fija al endpoint de login canónico **antes de crear la cookie**. No acepta una URL de retorno controlada por el cliente, no debilita `SameSite`, `Secure` ni el prefijo `__Host-`, y mantiene PKCE y la comprobación de `state`.
- Prueba añadida: un login iniciado desde un dominio Vercel de rama debe redirigir al origen canónico sin emitir cookie; la segunda petición, ya en el origen canónico, genera la cookie y solicita a Auth0 exactamente el callback canónico.
- Build actualizado a `v1.14.0-dev33`; caché estática del service worker separada como `aetherterm-v1.14-auth-origin-dev33`.
- CI completada correctamente en el commit posterior de cierre; el Preview dev33 está READY. Se ha comprobado el redireccionamiento desde el dominio por rama al origen canónico, la ausencia de cookie antes de la canonicalización y la creación de la cookie/URI callback solo en el origen canónico. La prueba interactiva de completar el login/logout con el navegador del usuario sigue pendiente. No se modifican credenciales Auth0, Production ni datos de Neon.


## 74. Cierre de la incidencia Auth0 y verificación desplegada de dev33 (28-12-2026)

- La validación CI definitiva del código dev33 se ejecutó sobre HEAD `2192c9808b374d07c5a0f0115a399ade37d0d38e`: GitHub Actions [run #52292473289](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52292473289), **583 pruebas aprobadas, 0 fallos, 69 suites**. Tailwind reproducible, `npm audit` y `node --check` también terminaron correctamente.
- Vercel Preview deployment `dpl_4CVPFkDUEADR9SLBzt28xnztQafr` quedó `READY` en `fra1`, compilado desde la rama `feat/v1-14-data-observability` y commit `2192c9808b374d07c5a0f0115a399ade37d0d38e`.
- El alias de la rama sigue siendo [aetherterm-global-git-feat-v1-14-data-c4ff30-aether-term-global.vercel.app](https://aetherterm-global-git-feat-v1-14-data-c4ff30-aether-term-global.vercel.app/). El alias canónico [aetherterm-global-preview.vercel.app](https://aetherterm-global-preview.vercel.app/) se ha reasignado al deployment dev33 para que coincida con `AUTH0_BASE_URL`.
- Prueba HTTP reproducible: `/api/auth/login` en el host de rama responde 302 al endpoint de login canónico y **no** emite `__Host-aetherterm_auth_txn`; el mismo endpoint en el dominio canónico responde 302 hacia el tenant Auth0, emite la cookie `Secure; HttpOnly; SameSite=Lax` y usa `https://aetherterm-global-preview.vercel.app/api/auth/callback`. `/api/auth/session` devuelve `authenticated:false` en ausencia de sesión, comportamiento correcto.
- El usuario todavía debe completar la interacción real con Auth0 en su navegador y revisar la interfaz de la versión desplegada en escritorio/móvil. La prueba HTTP confirma el arreglo del origen/cookie, pero no simula la autenticación del usuario ni valida el acceso posterior a APIs protegidas.
- Production continúa en v1.13.0. PR #6 permanece abierta como Draft. No se han realizado cambios en Neon, credenciales Auth0, ni operaciones de escritura en Trading 212.


## 75. Revisión visual del Preview dev33 (28-12-2026)

- Las capturas recibidas del usuario confirman acceso tras Auth0 y renderizado de dashboard, mapa, gráfico de mercado, noticias, inteligencia de cartera, posiciones, módulos de rendimiento, dividendos, reparto por divisa/mercado, calculadora de reinversión, vigilancia, copia de seguridad, horarios y órdenes.
- El módulo de posiciones pasa de 0/30 durante la carga a 30/30 después de completar la valoración; se muestra la transición de carga y no se fabrican valores para las posiciones pendientes. La composición pasa de una discrepancia inicial a una valoración comparable verificada en la captura posterior.
- El historial aparece finalmente actualizado y completo, con vistas específicas de dividendos y órdenes. La auditoría visual presenta estados explícitos para conversiones, FEE y transferencias internas; no es una validación independiente de cada movimiento contra los informes oficiales.
- **Snapshots de Preview — diagnóstico actualizado:** la captura inicial de v1.14 Preview muestra cobertura parcial y cero filas Neon, mientras que las capturas de v1.13 Production muestran histórico Neon disponible. La comparación de Git confirma que `vercel.json`, `api/cron-snapshots.js`, `api/snapshots.js`, `lib/snapshot-identity.js`, `lib/snapshot-time.js` y `lib/position-snapshots.js` son idénticos entre `main` y la rama v1.14. En Vercel hay variables separadas para Preview y Production; los comentarios de `SNAPSHOTS_ACCOUNT_ID` y `SNAPSHOTS_ACCOUNT_SALT` confirman expresamente que la identidad Preview está aislada para evitar mezclar datos. Por tanto, Preview no debe mostrar las filas Neon históricas de Production: no es evidencia de una regresión de versión ni de pérdida de datos. Sigue pendiente verificar las ejecuciones propias de los Schedules en Preview y que escriban nuevas filas en su identidad Neon aislada. Revisar `Observability → Schedules`, estado activo, última ejecución y resultado; no copiar credenciales ni identidad de Production a Preview.
- **Conciliación de paneles:** comparar el resumen superior, el retorno real y el desglose conocido usando la misma lectura/fecha de actualización; comprobar que el efecto FX se presenta como componente separado sin duplicarlo ni omitirlo en el total aplicable. La diferencia visible entre tarjetas requiere explicación mediante una conciliación explícita, no una corrección arbitraria de cifras.
- El resumen global de fuentes aún muestra contadores agregados de completas, atención y pendientes. Revisar que cada estado tenga una razón concreta y que las fuentes intencionadamente no configuradas no se confundan con fallos.
- Las alertas de precio aparecen sin configurar y sin reglas; esto es esperado si el usuario aún no ha creado alertas.
- Se ha reemplazado la etiqueta heredada Cierre v1.12.0 del panel de utilidades por Herramientas, para que la interfaz de v1.14 no anuncie un cierre de versión antiguo.
- La revisión visual es positiva en escritorio; una comprobación responsive específica en móvil sigue pendiente. Los datos/valores personales de las capturas no se incorporan a fixtures, código ni documentación pública.


## 76. Comparación de histórico Neon entre v1.13 Production y v1.14 Preview (28-12-2026)

- El usuario confirma mediante capturas que v1.13 Production sí recupera histórico de Neon, mientras que la primera captura comparativa de v1.14 Preview solo mostraba muestras locales y ninguna fila Neon. Las capturas son de entornos distintos y no deben compararse como si fueran una misma base de datos/identidad.
- Revisión directa de Git entre `main` (v1.13) y `feat/v1-14-data-observability` (v1.14): los blobs de `vercel.json`, `api/cron-snapshots.js`, `api/snapshots.js`, `lib/snapshot-identity.js`, `lib/snapshot-time.js` y `lib/position-snapshots.js` tienen el mismo SHA en ambas ramas. No hay un cambio de implementación de snapshots que explique por sí solo esa diferencia.
- Revisión de configuración Vercel sin descifrar ni exponer valores: existen entradas Preview y Production separadas para `DATABASE_URL`, `CRON_SECRET`, `SNAPSHOTS_ACCOUNT_ID` y `SNAPSHOTS_ACCOUNT_SALT`. Los comentarios de las variables de identidad indican expresamente “isolated from Preview” para Production y “prevents mixing test data with production” para Preview.
- Conclusión: el Preview de v1.14 utiliza una identidad de snapshots separada; por diseño no puede leer la serie Neon histórica asignada a la identidad Production de v1.13. La diferencia visible entre 472/0 o cualquier otro recuento no debe interpretarse como pérdida o regresión de la aplicación.
- Vercel Schedules, a diferencia de los Cron Jobs legacy, permite ejecuciones por entorno Preview/Production y proporciona un historial por Schedule ([documentación oficial](https://vercel.com/docs/schedules)). La configuración estática de las dos tareas semanales y de fin de semana es idéntica en ambas ramas.
- **Única comprobación pendiente para Preview:** revisar en Vercel `Observability → Schedules` que `portfolio-snapshots-weekdays` y `portfolio-snapshots-weekends` están activas en el Preview, que las últimas ejecuciones tienen éxito y que nuevas capturas se persisten en la identidad Neon Preview. El conector disponible no expone el historial de Schedules; no se ha leído, copiado ni modificado ningún secreto ni se ha tocado Production.
- No se cambia código de persistencia ni configuración de identidad por esta observación. Mantener el aislamiento entre Preview y Production es el comportamiento correcto.


## 77. Conciliación independiente de componentes de rendimiento (28-12-2026)

- Se elimina la condición circular que marcaba automáticamente como pendiente la conciliación cada vez que existían dividendos/intereses. Ahora el subtotal de componentes se compara con una referencia independiente calculada como `valor actual de cuenta − capital neto de Invest`, siempre que el historial de flujos esté completo y la valoración sea reciente.
- La diferencia se calcula como `referencia de cuenta − (P&L realizado + P&L no realizado + dividendos convertidos + intereses convertidos)`. Dentro de una tolerancia explícita de 0,02 en divisa de cuenta se considera conciliado; fuera de ella se mantiene parcial y se muestra el residual como “diferencia pendiente de atribuir”. No se fuerza a cero, no se asigna por defecto a FX ni a FEE.
- La conciliación también exige que estén completos los historiales de dividendos, transacciones y órdenes, sin devoluciones de capital ni ajustes fiscales pendientes, FEE no reconciliados, movimientos sin conversión/fecha/ID o distribuciones duplicadas/sin clasificar.
- El efecto FX se mantiene como desglose separado y no se suma otra vez al P&L no realizado agregado. La documentación de Trading 212 define `walletImpact.unrealizedProfitLoss` como `currentValue - totalCost` en divisa wallet y expone `fxImpact` separadamente ([API posiciones](https://docs.trading212.com/api/positions/getpositions)); la ayuda distingue “Return” de “Gain/Loss” y señala que incluye el impacto FX ([cálculo de retorno por posición](https://helpcentre.trading212.com/hc/en-us/articles/11703149198237-How-are-my-return-and-gain-loss-calculated-Invest-Stocks-ISA)).
- El rendimiento de cartera de Trading 212 incluye actividad de inversión, dividendos, intereses, FX fees, impuestos y otros conceptos ([Portfolio Charts](https://helpcentre.trading212.com/hc/en-us/articles/22435640547613-Portfolio-Charts)). Por ello el residual no conciliado permanece sin atribuir hasta disponer de referencias verificables.
- Tests nuevos: conciliación exacta, residual no conciliado, falta de referencia independiente y fuentes incompletas pese a coincidencia numérica. El desglose visual muestra valor de cuenta, diferencia y nota anti-doble-conteo de FX.
- No se importan extractos personales ni se modifica Production, Neon ni Trading 212.


## 78. Dev34 — conciliación del rendimiento y caché del service worker (28-12-2026)

- Build elevado a `v1.14.0-dev34`; la caché estática se renombra a `aetherterm-v1.14-auth-origin-dev34` para evitar que el navegador reutilice scripts de dev33.
- El subtotal de componentes de rendimiento se compara ahora con `valor actual de cuenta − capital neto aportado a Invest`. La diferencia queda visible como residual sin atribuir; no se asigna automáticamente a FX, FEE, impuestos ni dividendos.
- La conciliación solo marca completo el subtotal cuando el valor de referencia está disponible, los historiales de transacciones/dividendos/órdenes están completos, los movimientos y distribuciones son clasificables y el residual no supera 0,02 en divisa de cuenta.
- Los ajustes fiscales y devoluciones de capital se marcan como componentes fuera del subtotal hasta que exista una conciliación explícita. Los registros FEE sin atribución también impiden el estado completo.
- El efecto FX se conserva como desglose informativo y no se añade de nuevo al P&L no realizado agregado, según las definiciones de `walletImpact.currentValue`, `totalCost`, `unrealizedProfitLoss` y `fxImpact` de la API de Trading 212.
- Pruebas añadidas para coincidencia exacta, residual no conciliado, falta de referencia y datos de origen incompletos. No se modifica la contabilidad del usuario ni se escribe en Trading 212 o Neon.


## 79. Validación final de dev34 y estado posterior del Preview (28-12-2026)

- GitHub Actions [run #52313381556](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52313381556), HEAD `fe60f273c40a7c5ab74717dad1e7240d5a7775ec`: 587/587 tests, 0 fallos, 69 suites. Tailwind reproducible, `npm audit` y `node --check` correctos.
- Vercel Preview deployment `dpl_2bJUMcgV55jZgyV2ePNg6bBRGek8` está `READY` desde ese mismo HEAD. El alias canónico `aetherterm-global-preview.vercel.app` fue asignado y verificado contra ese deployment.
- Auth0: `/api/auth/login` emite la cookie temporal PKCE con `Secure`, `HttpOnly`, `SameSite=Lax` en el dominio Preview canónico y devuelve a la URI callback canónica. El endpoint de sesión sin cookie permanece no autenticado, que es el estado esperado.
- El usuario ejecutó manualmente `portfolio-snapshots-weekdays` en Preview; Vercel marcó la ejecución como completada en 1,95 segundos y el usuario revisó el resultado y confirmó que era correcto. Después indicó que activó ambos Schedules de Preview (laborables y fin de semana).
- Como el deployment dev34 es posterior a esa activación, queda por revisar visualmente en `Observability → Schedules` que ambas tareas sigan en estado Active y que exista al menos una ejecución automática posterior con escritura en la identidad Neon propia de Preview. No copiar datos ni secretos de Production.
- Production sigue en v1.13.0; PR #6 sigue abierta como Draft. No se ha fusionado, cambiado `main`, realizado migraciones Neon ni ejecutado escrituras de Trading 212.


## 80. Dev35 — FX diario BCE para flujos/ingresos y retorno sobre cobertura efectiva (28-12-2026)

- Nuevo módulo puro `lib/ecb-fx.js`: validación de rango y lista allowlist, consulta a series diarias `EXR` del BCE, parseo SDMX CSV y normalización de observaciones como unidades de divisa por EUR. Se limita la ventana a diez años, a ocho divisas y a un arrastre máximo de siete días en el cálculo.
- Nuevo endpoint protegido dentro de la función ya existente `GET /api/t212?section=historical-fx`: requiere sesión de propietario, consulta exclusivamente el BCE, no exige ni reenvía las claves T212 del navegador y cachea las series durante seis horas. No se crea una función Vercel adicional.
- `performance-summary.js` aplica tipos diarios solo a transacciones sin conversión ya verificada: DEPOSIT, WITHDRAW, TRANSFER, FEE, INTEREST_ON_FREE_CASH y LENDING_INTEREST. Conserva amount/currency originales y añade `fxEstimated`, `fxMethod`, fechas de referencia y el identificador de fuente `ecb_daily_reference_estimate`. No convierte tipos desconocidos ni reemplaza conversiones explícitas del broker.
- El total de intereses suma ahora las cantidades convertidas y distingue abonos estimados de referencias verificadas. El subtotal de componentes y los flujos de capital se etiquetan `Estimado`, nunca `Completo`, cuando dependen de estos tipos. Un residual fuera de tolerancia, movimientos sin fecha/ID o fuentes incompletas continúan como `Parcial`.
- Transaction Audit separa las conversiones de referencia BCE de las conversiones internas conciliadas con dos apuntes T212. La primera es una estimación diaria, no evidencia del tipo ejecutado por el broker.
- XIRR incorpora los flujos ya convertidos con la estimación y muestra `≈`/`Estimación` si alguno la usa; los casos con raíz no única se muestran como `No calculable`, no como carga pendiente.
- Modified Dietz ya no oculta un tramo válido por faltar snapshots cerca del inicio del periodo seleccionado. Si existe un único segmento continuo posterior, muestra su rentabilidad y las fechas reales cubiertas con estado `Parcial`. Las lagunas superiores a dos días siguen rompiendo la serie y no se enlazan a través de huecos.
- Tests nuevos cubren allowlist/rangos BCE, parseo de CSV, conversión USD/GBP/HUF, protección de conversiones existentes, referencia demasiado antigua, estimación de flujos, periodos Dietz con apertura incompleta y marcadores de estimación en XIRR/atribución.
- Los tipos BCE son referencia estadística diaria, no el tipo T212 ejecutado. Se conserva la distinción exacto/estimado y no se inventa una equivalencia para operaciones sin fecha o divisa fiable. No hay escrituras en Trading 212 o Neon.


## 81. Dev36 — resultado Modified Dietz del segmento continuo válido (28-12-2026)

- Cuando el periodo seleccionado contiene interrupciones pero queda exactamente un segmento continuo con al menos dos snapshots válidos, Modified Dietz publica el retorno de ese segmento junto con `coverageStartAt`, `coverageEndAt` y `coverageDays`. El estado sigue siendo `Parcial` y el resumen explica que no representa todo el periodo.
- Esto permite aprovechar el tramo 21–28 dic, por ejemplo, sin fingir cobertura desde el inicio del mes. No se conectan snapshots a través de un registro parcial, un hueco largo ni una divisa distinta. Si hay más de un segmento independiente, el retorno agregado queda sin calcular.
- Los tipos diarios BCE siguen siendo estimaciones identificadas y bloquean el estado `Completo`; se conservan los importes originales y el residual no conciliado no se fuerza a cero.
- Las pruebas comprueban interrupción por snapshot parcial, movimiento sin conversión, cambio de divisa y hueco largo: se publica solo el segmento contiguo final y permanece `Parcial`.


## 82. Validación desplegada de dev36 (28-12-2026)

- GitHub Actions [run #52320795972](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52320795972), HEAD `2eb4c8511755ce859867dd5daa56885bc25cfa78`: 598/598 pruebas, 0 fallos, 70 suites. Tailwind reproducible, `npm audit` y `node --check` correctos.
- Vercel Preview deployment `dpl_4W5WQ8C1MmEN62kN8kTzHqEQgHX1` está `READY` desde ese HEAD; alias canónico `aetherterm-global-preview.vercel.app` reasignado y verificado.
- Production sigue en v1.13.0. PR #6 sigue abierta como Draft. No se ha fusionado, modificado Neon/Production ni realizado operaciones de escritura en Trading 212.
- Validación funcional final pendiente de usuario: refrescar Preview, comprobar el subtotal de intereses con conversiones históricas BCE identificadas como estimadas, la cifra residual de componentes y el retorno Modified Dietz sobre el segmento continuo con sus fechas reales. Los resultados parciales no deben presentarse como completos.


## 83. Dev37 — corregir recuperación de FX histórico que falló en la prueba visual (28-12-2026)

- La captura del usuario de dev36 mostró `FX histórico no disponible`; GBP, HUF y USD seguían apareciendo como no convertidos. No se considera cerrada la conversión histórica hasta validar este comportamiento visualmente.
- Se reemplaza la descarga de tres series CSV directas del BCE por una única consulta de rango a `api.frankfurter.dev/v2/providers/ecb/rates` con `base=EUR` y `quotes` limitadas a las divisas solicitadas. El endpoint selecciona el proveedor `ecb` expresamente, por lo que no consume el valor combinado/blended por defecto. El BCE continúa siendo el proveedor de datos; Frankfurter es solo el transporte/proxy.
- La nueva función valida cada fila, ordena observaciones por fecha, rechaza bases/divisas/fechas inválidas y devuelve una lista explícita de divisas sin observaciones. Mantiene la tolerancia de siete días en el cálculo downstream y la caché en memoria de seis horas.
- El servidor devuelve `transport=FRANKFURTER_ECB_PROVIDER` por separado de `source=ECB_EXR_DAILY_REFERENCE`; los errores incluyen estado HTTP y detalle del proveedor. El navegador muestra los diagnósticos del endpoint en vez de un error genérico y lista divisas sin tipos BCE válidos.
- Tests nuevos cubren construcción de URL con proveedor ECB fijado, parseo JSON por fecha/divisa, rechazo de registros mal formados, currencies faltantes, petición agrupada, error de proveedor y validación previa a la llamada. GitHub Actions [run #52326053702](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52326053702): 601/601 pruebas, 0 fallos, 70 suites. Preview Vercel pendiente.
- No se alteran movimientos, valores de cuenta, cotizaciones, transacciones ni snapshots. La conversión sigue identificada como estimación de referencia y nunca como tipo de ejecución de T212.


## 84. Validación CI dev37 (28-12-2026)

- GitHub Actions [run #52326053702](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52326053702), HEAD `6f642acecb618e5b682caabe12454665beb1bb63`: 601/601 pruebas correctas, 0 fallos, 70 suites. Tailwind reproducible, `npm audit` y `node --check` correctos.
- Se corrige el límite máximo de ocho pares de divisas incluyendo la divisa base en la validación previa. No hay observaciones sintéticas ni fallback a tipos de otro proveedor.
- Despliegue Preview pendiente; Production sigue en v1.13.0 y PR #6 permanece en Draft.


## 85. Dev37 Preview desplegado (28-12-2026)

- GitHub Actions [run #52326247396](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52326247396), HEAD `57e90f292a4d76b62d33c54a5975c102927fc273`: 601/601 pruebas correctas, 0 fallos, 70 suites.
- Vercel Preview deployment `dpl_2xKfnXERm2CGjE3kLiehCLh5FZ8V` está `READY` desde el mismo HEAD, región `fra1`; alias `aetherterm-global-preview.vercel.app` reasignado y comprobado. El commit posterior `57e90f...` incluye cambios de documentación únicamente; no altera el código desplegado.
- La vista de Rendimiento del usuario (captura dev36) muestra: historial de transacciones actualizado, 2.877 movimientos, cero duplicados de carga, capital neto Invest 1.548,01 EUR (completo), rentabilidad independiente +253,77 EUR, distribuciones +80,23 EUR, intereses comparables +0,23 EUR, P&L realizado -12,88 EUR, P&L no realizado +189,59 EUR y efecto FX +74,04 EUR. El total identificado +257,17 EUR conserva `Parcial` por un residual de -3,40 EUR frente a la referencia de cuenta; no se fuerza a conciliado.
- La captura también verifica Modified Dietz +0,25% sobre el único tramo disponible 28-12 14:55 a 16:17, con estado `Cobertura parcial`; no se presenta como retorno de todo el periodo. XIRR aparece `No calculable` y el desglose de P&L realizado sigue indicando historial parcial pese a 168/168 fills: estos dos estados quedan como puntos independientes de diagnóstico.
- La causa visible del FX pendiente era que el transporte directo del BCE no suministraba los tipos; dev37 cambia a una consulta agrupada con el endpoint específico del proveedor ECB, conserva exactas las series BCE y mantiene los resultados marcados como estimación. No se precisa CSV manual.
- El usuario debe revisar funcionalmente el nuevo Preview tras `Ctrl+F5`: comprobar que la tarjeta de intereses ya no muestra el error genérico FX y que el importe estimado solo se incrementa con registros con fecha/divisa/tipo válidos. El residual -3,40 EUR sigue sin cerrar hasta explicar su origen.
- No se ha fusionado PR #6, ni modificado Production, Neon o datos de Trading 212.


## 86. Dev38 — precisión de diagnósticos tras validar la conversión FX (28-12-2026)

- La captura del usuario tras dev37 confirma recuperación de los tipos históricos: el subtotal de intereses sobre efectivo y préstamo aparece como `Estimado · +1,03 EUR`. Las tasas se siguen etiquetando como estimaciones de referencia BCE, no como conversiones ejecutadas por el broker.
- Se aclara el contador de intereses: `baseCount/total` muestra cuántos abonos son comparables en EUR, mientras que los convertidos con FX BCE se indican como subconjunto (`de ellos`), no como filas adicionales. Se visualizan también abonos sin convertir.
- El P&L por fills muestra ahora el denominador de operaciones TRADE, separado de los fills corporativos/no comerciales. Si queda parcial, señala explícitamente las operaciones sin P&L, las que no coinciden con la divisa de cuenta, los tipos desconocidos y el estado de integridad del histórico de órdenes.
- XIRR no calculable muestra la causa matemática antes del contexto de flujos; las transferencias internas de Invest se siguen tratando como entradas/salidas del perímetro Invest, no como aportaciones bancarias externas. No se atribuye el fallo a una transferencia concreta sin evidencia de la secuencia completa de flujos.
- En la captura dev37, componentes conocidos +260,16 EUR frente a referencia de cuenta +255,68 EUR deja una diferencia de −4,48 EUR pendiente de atribución. No se fuerza la conciliación.
- Modified Dietz muestra +0,35% en siete intervalos, con cobertura real 21-12 14:55–28-12 16:40 y valoración actual; sigue siendo cobertura parcial porque faltan capturas al inicio del periodo solicitado. No representa todo el periodo.
- GitHub Actions [run #52330337362](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52330337362): 601/601 pruebas correctas, 0 fallos, 70 suites; Tailwind reproducible, `npm audit` y `node --check` correctos. Vercel Preview deployment `dpl_C8JiqxRTUCS6uJxNLsXmMhYvGyPB` está `READY` desde HEAD `8a4452a2d91b7579ffc18e6830490f16c509b1a2`, región `fra1`, con alias canónico reasignado. Production continúa en v1.13.0; la PR #6 sigue en Draft. No se modifican Neon ni datos del broker.


## 87. Validación desplegada de dev38 (28-12-2026)

- GitHub Actions [run #52330337362](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52330337362), HEAD `8a4452a2d91b7579ffc18e6830490f16c509b1a2`: **601/601 pruebas**, 0 fallos, 70 suites. Tailwind reproducible, auditoría de dependencias y sintaxis JavaScript correctas.
- Vercel Preview deployment `dpl_C8JiqxRTUCS6uJxNLsXmMhYvGyPB` está `READY` desde el mismo HEAD, región `fra1`; el alias `aetherterm-global-preview.vercel.app` apunta a este deployment.
- Dev38 es un cambio solo de diagnóstico/UI: FX histórico ECB queda funcionando con estimación; el contador de intereses aclara que las conversiones estimadas forman parte del total comparable; el P&L realizado expone los motivos de cobertura incompleta por tipo TRADE; XIRR muestra primero la causa matemática y después el contexto de transferencias.
- El usuario aún debe validar visualmente dev38 tras `Ctrl+F5`. La conciliación −4,48 EUR, XIRR no calculable y Modified Dietz parcial continúan como cuestiones financieras abiertas, sin falsear su estado.
- No se ha fusionado PR #6, ni cambiado Production, Neon o la cuenta Trading 212. La siguiente puerta es validación funcional/responsive y confirmación de snapshots automáticos en Preview.


## 88. Dev39 — diagnóstico matemático explícito de XIRR (28-12-2026)

- El usuario indica que la interfaz dev38 parece correcta; se conserva como validación visual preliminar, sin dar por cerradas la revisión responsive ni la conciliación financiera.
- El cálculo XIRR conserva su API numérica y añade un resultado de diagnóstico: flujos no nulos, cambios de signo, raíces detectadas y rango anualizado evaluado.
- Cuando no se puede calcular, la interfaz diferencia ausencia de flujos, ausencia de cambio de signo, cambios de signo múltiples, intervalo temporal insuficiente, raíz fuera del rango admitido e inestabilidad numérica. No selecciona una raíz arbitraria ni modifica los flujos.
- Las pruebas de XIRR y atribución cubren la nueva salida diagnóstica y la compatibilidad con los consumidores anteriores.
- GitHub Actions run #52349988922: 606/606 pruebas correctas, 0 fallos, 70 suites. La versión de desarrollo y la caché del service worker pasan a dev39 para evitar que el navegador conserve el JavaScript anterior.
- La diferencia entre resultado conocido y referencia independiente de cuenta sigue sin atribuirse. No se convierte en un componente inventado ni se incorporan datos personales a fixtures.
- El cambio permanece en la PR #6; no se ha fusionado, ni se ha modificado Production, Neon o la cuenta Trading 212.


## 89. Dev39 desplegado en Preview y validado por CI (28-12-2026)

- GitHub Actions [run #52350481851](https://github.com/TheMartin06/AetherTerm-Global/actions/runs/52350481851), HEAD `a5fae845067b0a93cb51ac5aea270bcd428d506a`: **606/606 pruebas**, 0 fallos, 70 suites; compilación Tailwind reproducible, auditoría de dependencias y comprobación de sintaxis JavaScript correctas.
- Vercel Preview deployment [dpl_6nAgU55GNB9QhRhvnAohEKwe1pCx](https://vercel.com/aether-term-global/aetherterm-global/6nAgU55GNB9QhRhvnAohEKwe1pCx): **READY**, branch `feat/v1-14-data-observability`, HEAD `a5fae845067b0a93cb51ac5aea270bcd428d506a`, región `fra1`. [Abrir Preview dev39](https://aetherterm-global-git-feat-v1-14-data-c4ff30-aether-term-global.vercel.app/).
- El build incorpora el diagnóstico explícito de XIRR y la invalidación de caché dev39. El usuario considera dev38 correcto en su revisión preliminar; falta la comprobación funcional de dev39 y la revisión responsive.
- El residual de `−4,48 EUR` permanece sin atribución. No se altera ni se fuerza el subtotal, ni se cambian datos del broker para obtener una coincidencia artificial.
- No se ha fusionado PR #6 ni se han modificado Production, Neon o las operaciones de Trading 212.


## 90. Cierre funcional de v1.14 — alcance congelado (28-12-2026)

Se congela el alcance funcional de v1.14 en `v1.14.0-dev39`. No se incorporarán más cambios de producto ni correcciones adicionales a esta versión; los asuntos técnicos no resueltos se trasladan al backlog de la siguiente versión.

### Estado de entrega
- Código y documentación subidos a GitHub en `feat/v1-14-data-observability`; PR #6 abierta en Draft hacia `main`.
- CI del HEAD documental actual `3d90d70e234a0e2cbacd042cd76972d1d9e403fa`: 606/606 pruebas, 0 fallos, 70 suites (run #52350835434).
- Preview dev39 desplegada y READY desde el commit de código `a5fae845067b0a93cb51ac5aea270bcd428d506a`; no se ha tocado Production.
- La revisión visual preliminar de dev38 fue aceptada por el usuario. No se exige otra iteración visual para cerrar el alcance de v1.14.

### Pendiente administrativo para publicar v1.14.0
1. Revisión final del diff completo de PR #6 y confirmar que solo contiene el alcance acordado.
2. Sacar PR #6 de Draft y fusionarla a `main` cuando el usuario autorice la publicación.
3. Verificar CI sobre el merge commit de `main`.
4. Crear y subir el tag anotado `v1.14.0` apuntando al merge commit correcto.
5. Crear GitHub Release `AetherTerm GLOBAL v1.14.0`, con notas de novedades, validación y limitaciones conocidas.
6. Desplegar `main`/tag a Vercel Production de forma controlada y comprobar autenticación, carga del dashboard y endpoints principales.
7. Confirmar que Production sigue usando las variables y la base Neon de producción; no aplicar migraciones ni tocar datos de cuenta salvo que una comprobación lo requiera y se autorice.
8. Comprobar el tag, release, URL de producción y versión visible en la aplicación; actualizar README y cerrar el checklist de publicación.

### Backlog trasladado a la siguiente versión
- Investigar el residual de rendimiento de −4,48 EUR sin atribuirlo artificialmente.
- Confirmar ejecución automática recurrente de snapshots y persistencia aislada en Neon Preview.
- Completar una revisión responsive exhaustiva en escritorio y móvil.
- Revisar con datos reales el motivo matemático XIRR mostrado en dev39 y mejorar el modelo de flujos solo si aparece evidencia verificable.

**Decisión de alcance:** estos pendientes no bloquean el cierre funcional de v1.14; sí deben mantenerse documentados como limitaciones conocidas y trabajo futuro. Merge, tag, GitHub Release y Production son pasos de publicación separados y no se ejecutan sin autorización expresa.
