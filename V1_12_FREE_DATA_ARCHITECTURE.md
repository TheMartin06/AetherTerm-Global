# AetherTerm GLOBAL v1.12 — arquitectura gratuita de datos y análisis

## Restricción de coste

- Nuevos proveedores de datos: 0 €.
- No se añaden suscripciones ni claves API externas.
- Fuente principal de posiciones y cuenta: Trading 212 API ya configurada.
- La fuente de cotizaciones actual se conserva para gráficos; no se presume que ofrezca una API con SLA ni se convierte en base automática de rentabilidad ajustada por dividendos.
- No se habilita ningún servicio nuevo de pago.

## Estado de Preview y producción

- Las nuevas modificaciones se trabajan en la rama `chatgpt/v1-12-free-position-parser` y su PR.
- Los despliegues de Preview se han desactivado temporalmente en la configuración del proyecto para evitar que cada push genere un Preview.
- La producción no se ha pausado ni se ha cambiado `main`.
- Reactivar Preview o hacer pruebas en Vercel requiere decisión expresa cuando la fase esté lista.

## Fuentes gratuitas y alcance verificado

### Trading 212 `GET /equity/positions`

La respuesta documentada incluye:
- `instrument.ticker`, `instrument.name`, `instrument.isin` y `instrument.currency` (el parser acepta `instrument.currencyCode` como compatibilidad).
- `quantity`, `quantityAvailableForTrading`, `quantityInPies`.
- `averagePricePaid`, `currentPrice`.
- `walletImpact.currency`, `walletImpact.currentValue`, `walletImpact.totalCost`, `walletImpact.unrealizedProfitLoss`, `walletImpact.fxImpact`.

El precio unitario y el coste medio están en divisa del instrumento. `walletImpact.currentValue` representa el valor de la posición en la divisa wallet que devuelve Trading 212. El valor de cartera no debe convertirse por segunda vez con FX.

Límites de consulta documentados:
- `GET /equity/account/summary`: 1 solicitud cada 5 segundos.
- `GET /equity/positions`: 1 solicitud cada segundo.
- Los endpoints históricos `/equity/history/orders`, `/equity/history/dividends` y `/equity/history/transactions`: 20 solicitudes por minuto cada uno.
- Los límites se aplican por cuenta, independientemente de la clave API o IP.
- Las respuestas incluyen cabeceras `x-ratelimit-*` cuando el endpoint las facilita, para conocer límite, consumo y momento de reinicio.
- La carga de inteligencia sigue siendo bajo demanda y no realiza sondeos periódicos.
- La recuperación progresiva del historial solicita **una sola página por petición** y deja **3,2 segundos** entre páginas (18,75 peticiones/minuto), dejando margen respecto al límite oficial de 20/minuto por endpoint. El navegador serializa las pestañas del mismo perfil mediante Web Locks; el proxy aplica una única espera de 3,2 segundos por cuenta/endpoint dentro de cada instancia serverless. Así se evita duplicar la espera en ambos lados. No se agrupan varias páginas upstream dentro de una petición del navegador.
- Las lecturas automáticas del resumen de cuenta y el panel de inteligencia comparten una reserva de 5,5 segundos mediante Web Locks y `localStorage` entre pestañas del mismo navegador. Este mecanismo no coordina dispositivos distintos ni instancias serverless; las respuestas HTTP 429 siguen tratándose como fallos, nunca como cuentas vacías.

Referencias oficiales:
- https://docs.trading212.com/api/positions/getpositions
- https://docs.trading212.com/api/accounts/getaccountsummary
- https://docs.trading212.com/api/historical-events/orders_1
- https://docs.trading212.com/api/historical-events/dividends
- https://docs.trading212.com/api/historical-events/transactions
- https://docs.trading212.com/api/section/authentication

### Metadatos de instrumentos

Trading 212 `GET /equity/metadata/instruments` proporciona metadatos de los instrumentos, entre ellos ticker/ISIN/tipo/divisa según los campos disponibles. No se debe asumir que contiene sector, industria, país de ingresos o composición completa de ETFs.

## Modelo de captura diaria (implementado en el PR; migración manual pendiente)

Conservar `portfolio_snapshots` actual sin migrarla ni cambiar su cadencia.

El PR incorpora dos tablas nuevas, pendientes de crear en Neon mediante la migración manual autorizada:
1. `portfolio_position_snapshots`: cabecera diaria por cuenta y fecha.
2. `portfolio_position_snapshot_items`: detalle por instrumento de esa captura.

### Cabecera — campos

- `id BIGSERIAL PRIMARY KEY`
- `account_id TEXT NOT NULL` (resolver mediante `resolveSnapshotIdentity()`)
- `snapshot_date DATE NOT NULL`
- `captured_at TIMESTAMPTZ NOT NULL`
- `base_currency TEXT`
- `reported_invested_value NUMERIC(18, 4)`
- `positions_value_sum NUMERIC(18, 4)`
- `position_count INTEGER NOT NULL`
- `data_status TEXT NOT NULL` (`complete`, `partial`, `error`)
- `reconciliation_status TEXT NOT NULL` (`matched`, `difference`, `not_comparable`)
- `reconciliation_difference NUMERIC(18, 4)`
- `source TEXT NOT NULL DEFAULT 'trading212_positions'`
- `error_message TEXT`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- Restricción única: `UNIQUE(account_id, snapshot_date)`

### Detalle — campos

- `snapshot_id BIGINT NOT NULL REFERENCES portfolio_position_snapshots(id)`
- `t212_ticker TEXT NOT NULL`
- `isin TEXT`
- `instrument_type TEXT`
- `instrument_name TEXT`
- `quantity NUMERIC(28, 12)`
- `average_price_paid NUMERIC(24, 10)`
- `current_price NUMERIC(24, 10)`
- `instrument_currency TEXT`
- `wallet_currency TEXT`
- `position_value_account NUMERIC(18, 4)`
- `total_cost_account NUMERIC(18, 4)`
- `unrealized_pnl_account NUMERIC(18, 4)`
- `fx_impact_account NUMERIC(18, 4)`
- `quantity_available_for_trading NUMERIC(28, 12)`
- `quantity_in_pies NUMERIC(28, 12)`
- Restricción única: `UNIQUE(snapshot_id, t212_ticker)`

La migración idempotente está versionada en `migrations/001_portfolio_position_snapshots.sql`; es estrictamente manual y no se ejecuta desde la aplicación. La guía `V1_12_NEON_MIGRATION_GUIDE.md` detalla la selección del destino y las comprobaciones posteriores.

## Regla de captura

- La integración del PR aprovecha las dos programaciones existentes de Vercel Schedules: 23:45 Madrid entre semana en modo de 15 minutos, 23:30 entre semana en modo de 30 minutos y 22:00 los fines de semana.
- Estimación de uso de la configuración actual: 64 ejecuciones por día laborable (08:00–23:45 cada 15 minutos) y 8 por día de fin de semana (cada 2 horas entre 08:00 y 22:00), aproximadamente **1.460 ejecuciones al mes**. Vercel Hobby incluye 5.000 ejecuciones mensuales; la v1.12 reutiliza estas dos programaciones y no añade ninguna. En Hobby Vercel aplica una ventana de jitter de hasta 15 minutos: el handler usa el encabezado oficial `ce-vssscheduledat` (hora de planificación sin jitter) para decidir el tramo de Madrid, en lugar de la hora de llegada de la petición. Referencias: [Vercel Schedules — configuración](https://vercel.com/docs/schedules/configuration) y [cabeceras de ejecución](https://vercel.com/docs/schedules/handle-runs#request-headers).
- No se capturan posiciones en cada ejecución intradía ordinaria.
- La cabecera diaria y el detalle se escriben en una sentencia SQL atómica; la identidad se resuelve con el resolver existente.
- Esta integración todavía no está desplegada ni aplicada en Neon: el Preview está desactivado temporalmente y no se ha ejecutado ninguna migración real. El cron consulta `to_regclass` para comprobar que existan ambas tablas y, si falta cualquiera, deja la captura detallada como `schema_not_initialized`; no ejecuta `CREATE TABLE` ni consulta `/equity/positions`. El snapshot agregado existente sigue su flujo habitual.
- La captura diaria depende de una única invocación de la ruta HTTP por día. Si Vercel no entrega esa ejecución o el handler falla antes de guardar el detalle, el cron no recupera automáticamente la captura en la siguiente ventana. El encabezado `ce-vsscheduledat` corrige el jitter y conserva la hora planificada, pero no es un mecanismo de reintento. Los días sin captura permanecen como huecos; nunca se representan como una cartera de valor cero. Vercel documenta que los destinos de tipo Path no tienen reintentos automáticos (los reintentos se ofrecen para destinos Queue): https://vercel.com/docs/schedules/handle-runs.
- Una captura `partial` o `error` nunca puede reemplazar una captura `complete`.
- Si aparece una captura `complete` después de otra `partial`, puede sustituirla junto con sus items mediante una operación atómica.
- Usar la misma identidad canónica y aliases del sistema actual; nunca generar otra identidad de cuenta.

## Métricas que se pueden construir

Con valores de posición en la misma divisa de cuenta:
- Peso por instrumento.
- Top 1 / Top 5 / Top 10.
- Índice Herfindahl-Hirschman (HHI) y número efectivo de posiciones.
- Distribución por tipo de instrumento.
- Distribución por divisa de cotización (no equivale a exposición económica real).
- Posiciones sin clasificar en un bucket explícito.

No se puede deducir sólo de la divisa de cotización:
- Domicilio del emisor.
- Países donde la empresa genera ingresos.
- Exposición geográfica real del negocio.
- Sector/industria si el metadato no está disponible y verificado.
- Componentes internos de ETFs.

## Calidad e integridad

1. No convertir campos ausentes en cero.
2. No sumar valores wallet con divisas distintas.
3. No duplicar FX si Trading 212 ya devuelve `walletImpact.currentValue` en la divisa de wallet.
4. No mezclar ETF e instrumentos subyacentes ni duplicar exposiciones.
5. Conservar cada posición desconocida; no ocultarla.
6. Mostrar diferencias con `investments.currentValue`, no inventar una tolerancia hasta observar datos reales.
7. Si la captura no es completa, no publicar HHI ni porcentajes que parezcan completos.

## Estado de código

- Suite CI más reciente: **271/271 tests aprobados, 0 fallos y 0 omitidos**; `npm audit` con 0 vulnerabilidades, sintaxis correcta y CSS reproducible. Los workflows usan `actions/checkout` v7.0.1 y `actions/setup-node` v7.2.0 fijados por SHA (runtime Node 24 de las acciones); el proyecto se sigue probando con Node 22.
- La suite actual contiene 269 pruebas; la referencia de la base v1.11 era de 114 pruebas. La cifra se actualiza desde la ejecución real de CI, no desde un recuento manual de archivos.
- GitHub Actions: el apartado «Validación» del PR conserva los identificadores de las ejecuciones y el SHA exacto del HEAD comprobado. No duplicamos esos identificadores aquí para evitar que esta arquitectura quede obsoleta al siguiente commit.
- Parser puro de posiciones: implementado en `lib/t212-positions.js`; rechaza como inválidos los campos `quantity`, `averagePricePaid` y `currentPrice` cuando son negativos.
- Parser tests: `t212-positions.test.js` (16 casos; también invalida cantidades y precios unitarios negativos).
- Tests de curva histórica: `position-snapshot-trend.test.js` (9 casos; orden cronológico, moneda homogénea, valores cero, huecos, errores, días ausentes, fechas inválidas y cartera cero).
- Composición/concentración sobre datos normalizados: `lib/portfolio-analytics.js`; los importes invertidos reportados negativos se consideran no disponibles para conciliar, sin falsear diferencias.
- Tests de composición/concentración: `portfolio-analytics.test.js` (12 casos; un valor invertido reportado negativo queda fuera de la conciliación y cadenas vacías/booleanos no se convierten en cero).
- Persistencia diaria: `lib/position-snapshots.js`, con helper de upsert atómico y prioridad de calidad. El esquema está separado en `migrations/001_portfolio_position_snapshots.sql`, migración idempotente de aplicación manual; `V1_12_NEON_MIGRATION_GUIDE.md` documenta los pasos y consultas de verificación, sin ejecutor DDL en el runtime.
- Tests de persistencia/calendario y contrato del SQL manual: `position-snapshots.test.js` (13 casos; incluye transiciones DST de Madrid y separación de las dos apariciones de la hora repetida en otoño).
- Integración del cron existente: `api/cron-snapshots.js`; comprueba que las dos tablas detalladas existan antes de consultar posiciones y no ejecuta la migración. Probada con mocks en `cron-position-snapshots.integration.test.js`.
- Los totales de cuenta explícitos iguales a cero se conservan; los totales ausentes/negativos, valores booleanos y cadenas en blanco no se convierten en cero; las inversiones negativas se clasifican como parciales. Los P&L negativos siguen siendo válidos. El endpoint de inteligencia actual y el cron aplican la misma prioridad para `totalValue` y el alias heredado `cash.total`. El historial de transacciones/dividendos exige la divisa base explícita y válida; no usa EUR como fallback ni consulta Trading 212 si falta esa divisa.
- Endpoint privado de lectura histórica: `api/position-snapshots.js`; devuelve histórico y detalle por fecha, protegido por Auth0 y la identidad canónica. La petición GET es estrictamente de solo lectura: consulta aliases estables existentes, pero no crea tablas ni los modifica. Los filtros de cuenta, la prioridad de identidad canónica y los parámetros `LIMIT/OFFSET` usan placeholders SQL enlazados, cubiertos por pruebas de regresión; el `offset` se acota a 10.000 filas. El formateador numérico rechaza cadenas en blanco, booleanos y tipos no numéricos en lugar de convertirlos en ceros. Los registros con `data_status=error` devuelven `positionCount: null`, nunca el cero técnico de la captura fallida. Si faltan las tablas, devuelve `migrationRequired: true` y no ejecuta DDL. `includePrevious=1` permite recuperar la captura anterior y sus posiciones en una consulta de solo lectura, con identidad canónica priorizada y todos los filtros enlazados como parámetros.
- Histórico agregado existente: `api/snapshots.js` devuelve `null` para importes que eran marcadores técnicos en capturas parciales/erróneas; preserva los ceros reales de capturas completas y los campos válidos identificados en el detalle de datos ausentes. El POST valida el total permitiendo cero confirmado y rechazando importes ausentes, negativos, booleanos, cadenas en blanco o fuera de rango. Efectivo e inversión ausentes, booleanos, en blanco o negativos se clasifican como parciales; el P&L negativo sigue siendo válido y el histórico devuelve `null` para los marcadores técnicos. La UI filtra los totales ausentes/erróneos sin descartar los ceros válidos.
- Endpoint de inteligencia actual: `api/portfolio-intelligence.js`; consulta resumen y posiciones de T212 bajo demanda y calcula composición en servidor. Solo almacena en caché lecturas completas durante 60 segundos. El refresco manual omite esa caché; el servidor aplica un guard adicional de 5 segundos por credenciales en cada instancia de función (no es un limitador distribuido entre todas las instancias). No escribe datos.
- Límite operativo de Trading 212: la reserva de resumen de 5,5 segundos de navegador coordina el refresco del resumen de cuenta y la inteligencia entre pestañas del mismo perfil, pero no coordina dispositivos o instancias serverless. Las cuotas publicadas son por cuenta y endpoint: `/equity/account/summary` permite 1 petición cada 5 segundos, `/equity/positions` 1 por segundo y los tres endpoints históricos 20 por minuto. La paginación del historial se limita a una página cada 3,2 segundos; aun así, otras apps/dispositivos que usen la misma cuenta pueden consumir el cupo. Los HTTP 429 siguen siendo errores explícitos y no se convierten en una cartera vacía.
- Vista de Inteligencia de cartera: sección propia en `index.html`, renderizado y carga bajo demanda en `app.js`, navegación móvil en `index-events.js` y barras de distribución en `styles.css`. Presenta importe invertido, efectivo disponible, número de posiciones, top 1/top 5, HHI, número efectivo de posiciones y reparto por divisa de cotización/tipo de activo. La captura local conserva el total cero confirmado, exige divisa válida y mantiene `null` en los campos no recibidos; solo marca como completa una captura con todos los importes requeridos.
- Histórico diario por instrumento: panel integrado en la sección de Inteligencia. Solo consulta `GET /api/position-snapshots` al pulsar «Cargar histórico diario» o cambiar la fecha; no consulta T212. Permite consultar la captura por fecha y paginar hacia fechas antiguas en bloques de 90, manteniendo la fecha seleccionada. Presenta cantidades, precio unitario y valoración en la divisa wallet de cada posición, P&L, fecha de captura, estado parcial/error y conciliación; si la divisa wallet es desconocida, la interfaz no etiqueta el importe con una moneda supuesta y deja el valor como no disponible. Cuando no existe el esquema, explica que requiere la migración manual autorizada. Permite exportar la captura seleccionada a CSV con datos de cabecera y detalle por instrumento; los campos ausentes permanecen vacíos y el texto importado se neutraliza frente a fórmulas de hoja de cálculo. La comparación con la captura anterior también puede exportarse a CSV con importes y estados de cambio por ticker. Las nuevas copias JSON identifican su versión de aplicación como `v1.12.0`; el importador no bloquea por el campo de versión y conserva la compatibilidad con backups v1.11, validando la forma de los objetos antes de restaurar notas y alias estructurados (`watchPrice`, `note`, `updatedAt`, `tvSymbol` y `yahooTicker`), preservando literalmente el texto de nota.
- Análisis de la captura histórica: reutiliza `calculatePortfolioComposition` de `lib/portfolio-analytics.js` para mostrar HHI, top 1/top 5/top 10, número efectivo de posiciones y exposiciones por divisa de cotización/tipo en la fecha seleccionada. Solo publica estos porcentajes cuando la captura es `complete` y las valoraciones de posiciones se pueden conciliar en la divisa base; las capturas parciales/erróneas muestran métricas como no disponibles. Incluye una lista de las diez mayores posiciones con nombre, ticker, peso y valoración de aquella fecha.
- Curva diaria de valoración: `lib/position-snapshot-trend.js` normaliza y construye dos series (valor invertido reportado por T212 y suma de posiciones) solo cuando pertenecen a la misma divisa de cuenta. Conserva ceros reales; rechaza blancos, booleanos, negativos, fechas inválidas y valores no finitos. Errores, datos ausentes, días sin captura y cambios de divisa generan interrupciones de la línea; no se interpola ni se convierten divisas. La gráfica usa los registros cargados en el histórico y no hace llamadas adicionales a T212.
- Comparación diaria por instrumento: `lib/position-snapshot-comparison.js` compara la captura seleccionada con la anterior. Comprueba que cada `walletCurrency` coincide con la divisa base antes de comparar importes; el detalle debe coincidir con `positionCount` para inferir aperturas/cierres. Rechaza tickers vacíos o duplicados en lugar de escoger una fila arbitraria. Informa cambios de valoración por ticker, cantidades anterior/actual y cambio de unidades, así como pesos anterior/actual y cambio en puntos porcentuales. Las variaciones de unidades y peso solo se calculan si ambas capturas están completas y los valores son válidos; las ausencias parciales no equivalen a cero. La suma de posiciones usa valores abiertos, con el efectivo excluido. Solo identifica posiciones nuevas/cerradas cuando ambas capturas están completas y comparten la misma divisa. Una posición sin valoración no se clasifica como nueva/cerrada y la variación total no se publica como completa si alguna captura es parcial. El texto explica que la variación de valoración no equivale a rentabilidad.
- La vista no realiza una consulta adicional al abrir la aplicación: carga bajo demanda al entrar en Análisis o pulsar «Analizar cartera». Usa caché local de 45 segundos para respuestas completas y 5 segundos para parciales, y reserva un hueco de consulta compartido entre pestañas con Web Locks y `localStorage`, con un mínimo de 5,5 segundos. La caducidad local se calcula desde `fetchedAt` del servidor, por lo que recibir una respuesta cacheada no reinicia ni prolonga artificialmente su antigüedad. El botón de actualización envía `refresh=1` para solicitar una lectura nueva; si otra pestaña ha consultado recientemente, se mantiene la última lectura y se informa del aplazamiento. Las respuestas parciales no se almacenan en la caché del servidor. Los límites `429` de Trading 212 se muestran como error de consulta, nunca como cartera vacía. Mantiene el aviso de diferencias frente al resumen de T212 y oculta importes/porcentajes no comparables.
- Tests de ventana, protección de capturas y comprobación del esquema: `cron-position-snapshots.test.js` (7 casos).
- Tests de integración del cron: `cron-position-snapshots.integration.test.js` (2 casos; incluye la verificación de que no se aplica ninguna migración automática).
- Tests del endpoint histórico privado: `position-snapshot-api.test.js` (10 casos; incluye placeholders dinámicos para alias y paginación, límite del offset, rechazo de GET sin sesión, contador nulo para snapshots erróneos, lectura parametrizada de la captura anterior y rechazo de valores numéricos vacíos/booleanos).
- Tests de inteligencia actual y refresco manual: `portfolio-intelligence-api.test.js` (7 casos).
- Tests del mapper del histórico agregado y valores ausentes: `portfolio-snapshots-api.test.js` (8 casos; ceros explícitos, booleanos, cadenas vacías, balances negativos y P&L negativo).
- Tests del resumen de cuenta de Trading 212: suite «Trading 212 — métricas opcionales de cuenta» en `integrations.test.js` (4 casos; campos ausentes, ceros explícitos, prioridad del total y rechazo de inversión negativa).
- Tests de comparación entre posiciones: `position-snapshot-comparison.test.js` (13 casos; incluye divisa wallet incompatible, discrepancia entre `positionCount` y detalle, rechazo de tickers vacíos/duplicados y conservación de cantidades conocidas cuando falta otra).
- Tests de integración de UI: `portfolio-intelligence-ui.test.js` (12 casos; carga manual, selección de fecha, paginación, curva, composición histórica, comparación, exportación CSV, metadato de versión y compatibilidad de backups v1.11).
- Tests del importador de copias: `backup-import.test.js` (9 casos; compatibilidad v1.11 con la estructura real de notas y equivalencias, estructuras malformadas, claves peligrosas, límites, deduplicación y whitelist de campos sin alterar el texto de las notas).
- Service worker v1.12.6: cachea los módulos de curva, comparación y composición histórica con sus dependencias, manteniendo la regla de no almacenar HTML protegido por sesión.
- Migración real en Neon: pendiente de aplicación manual y comprobación autorizada. El endpoint y el cron no ejecutan DDL; el panel de histórico detallado muestra correctamente que el esquema todavía no está inicializado.
- Preview: se creó manualmente desde `d33c051` y el usuario revisó visualmente la composición, tipos de instrumentos, cuatro criterios de ordenación, histórico diario sin esquema, dividendos, Pies, diario de órdenes y evolución. El Preview desplegado no contiene los commits posteriores de esta ronda; las correcciones actuales requieren un nuevo despliegue Preview antes de validarse visualmente.
- La revisión visual comparó la v1.12 del Preview con v1.11 de producción: la composición por divisa/mercado coincide; la cartera abierta concilia con Trading 212 (30 posiciones, 1.720,93 EUR y 0,91 EUR disponibles). Se vieron 25 STOCK y 5 ETF. Las cuatro ordenaciones de posiciones se comportaron correctamente. Los dividendos históricos por empresa suman 77,99 EUR, coincidiendo con el total histórico.
- Sigue pendiente resolver los 106 movimientos históricos sin FX explícito a EUR. No se aplica el tipo de cambio actual a flujos pasados ni se incorpora un proveedor externo; capital neto/TIR se mantienen no disponibles mientras falte una conversión histórica fiable.
- Se confirmó una diferencia visual de 0,88 EUR entre la variación del periodo de evolución y la resta de las dos muestras visibles; está pendiente de reproducir y explicar antes de darla por corregida.
- El historial progresivo conserva su cursor y reanuda de forma acotada tras un 429, y ahora comunica la fecha más antigua cargada. El contador de duplicados puede representar solapamientos detectados entre páginas; la deduplicación se basa en fill ID/referencia estable, sin borrar movimientos sin identificador.
- Se añadió conciliación de P&L realizado por fill: la interfaz conserva como cifra principal investments.realizedProfitLoss del resumen de T212 y contrasta por separado la suma de fill.walletImpact.realisedProfitLoss solo si todo el historial de órdenes, todos los importes y todas las divisas wallet están completos y comparables. Los resultados parciales no sustituyen el valor oficial.
- Se corrigió el ritmo de peticiones históricas según la documentación oficial vigente: 20 solicitudes/minuto por endpoint. El navegador serializa pestañas del mismo perfil mediante Web Locks y el proxy aplica la espera de 3,2 segundos por cuenta y endpoint dentro de cada instancia serverless, sin duplicar la espera. Cada petición solicita una página; ante HTTP 429 se respeta Retry-After o x-ratelimit-reset y se reintenta como máximo dos veces desde el cursor pendiente. La reserva de resumen/inteligencia sigue siendo de 5,5 segundos. No hay coordinación global entre dispositivos ni instancias serverless distintas.
- Tests CI en HEAD `53cc14291d03ebd43387b78cce04ffa449be3873`: runs 1315 (push) y 1316 (pull request), ambos `success`; **271/271 tests**, 0 fallos, 0 omitidos, CSS reproducible, sintaxis correcta y `npm audit` sin vulnerabilidades. El PR sigue abierto en borrador.
- Las pruebas usan mocks y lectura estática. Se ha probado la página real de Preview de forma visual por el usuario, pero no se ha creado un Preview nuevo de los últimos cambios ni se ha realizado una prueba automática de escritura. No se ha escrito ningún dato real en Neon ni se han realizado operaciones de compra/venta o llamadas a endpoints de escritura de Trading 212.
- El PR sigue en borrador y no se ha fusionado; main y producción permanecen intactas.

## Continuidad de auditoría — 20-12-2026

- HEAD de esta actualización: `f8d1214e66b666c1163ed0aa68df0a7e7b15b046`, rama `chatgpt/v1-12-free-position-parser`, PR #2 abierto, en borrador y sin fusionar.
- Corrección de paginación del histórico de posiciones: `api/position-snapshots.js` ya no anuncia `hasMore=true` al alcanzar el offset máximo de 10.000, evitando que el cliente solicite repetidamente una página que el servidor vuelve a acotar. La prueba de regresión reproduce una respuesta con más filas al llegar al límite.
- CI del commit anterior a esta actualización documental (`f40705030402145637247d95472faaeb3360c35c`): run 1287 (push), `success`; **269/269 pruebas aprobadas, 0 fallos, 0 omitidas**, CSS reproducible, sintaxis correcta y `npm audit` sin vulnerabilidades. La actualización documental posterior genera una nueva ejecución CI.
- Revisión de configuración Vercel Schedules: el formato `schedules` con `timezone` y `requestMethod: GET` corresponde al formato beta actual. El encabezado CloudEvents `ce-vsscheduledat` es el dato nominal de hora programada sin jitter; el handler lo valida antes de decidir la fecha/cadencia. Las dos programaciones existentes estiman alrededor de 1.450–1.500 ejecuciones mensuales, por debajo del límite Hobby de 5.000 ejecuciones mensuales según la documentación consultada el 20-12-2026. No se han creado ni modificado schedules desde el panel y no se ha desplegado.
- Revisión de seguridad del cron: la ruta exige `CRON_SECRET` o `SCHEDULE_SECRET` con al menos 16 caracteres y un Bearer token o encabezado explícito comparado en tiempo constante. No se ha invocado el endpoint.
- Pendientes de datos reales que no se deben resolver por conjetura: las 106 transacciones sin conversión histórica explícita a EUR y la discrepancia de 0,88 EUR entre evolución del periodo y las muestras visibles. No usar FX actual para operaciones pasadas. Para las transacciones, la exportación CSV oficial de Trading 212 sigue siendo la vía a validar con una muestra real antes de implementar el parser.
- Migración `migrations/001_portfolio_position_snapshots.sql`: sigue siendo estrictamente manual y pendiente de autorización. No se ha ejecutado SQL, DDL ni migración en Neon; el cron no se ha llamado.
- Sin cambios en `main`, sin merge del PR, sin despliegues nuevos, sin cambios de variables de entorno y sin operaciones de escritura o consulta sobre la cuenta Trading 212.

- Pulido de evolución: se retiró el selector provisional `TODO`, se limitó el periodo a los seis intervalos implementados (`1D`, `1W`, `1M`, `3M`, `6M`, `1Y`) y se añadió fallback seguro a `1M` para valores no admitidos. Una prueba nueva verifica los controles y la lógica.
- Investigación de la diferencia de 0,88 EUR: el código calcula «Var. periodo» entre la primera y la última muestra de todo el intervalo, mientras que la lista inferior solo enseña las diez capturas más recientes. Comparar la variación del periodo con dos filas visibles que no sean sus extremos produce diferencias esperables. La interfaz ahora explica explícitamente ambos rangos; el valor de 0,88 EUR no se declara conciliado hasta contrastar las mismas dos marcas temporales en una validación visual autenticada.

## Estado de auditoría — cierre de esta ronda (20-12-2026)

- Rama de trabajo: `chatgpt/v1-12-free-position-parser`. HEAD de código validado: `53cc14291d03ebd43387b78cce04ffa449be3873`. PR #2 continúa abierto, en borrador, sin merge.
- CI confirmado en ese HEAD: runs **1315 (push)** y **1316 (pull request)**, ambos `success`; **271/271 pruebas aprobadas**, 0 fallos, 0 omitidas. Compilación CSS reproducible, sintaxis JavaScript correcta y `npm audit` sin vulnerabilidades.
- Se retiró el botón provisional `TODO` de la evolución y su acción CSP. La interfaz solo ofrece rangos implementados (`1D`, `1W`, `1M`, `3M`, `6M`, `1Y`); los valores de periodo no admitidos vuelven de forma segura a `1M`. La prueba de seguridad CSP se actualizó para reflejar las 101 acciones funcionales.
- Se aclaró en la interfaz que la variación se calcula con la primera y última muestra de todo el intervalo, mientras que la lista enseña únicamente las diez capturas más recientes. Esto puede explicar diferencias al comparar el indicador del periodo con dos filas visibles que no son sus extremos; el valor de 0,88 EUR no se considera conciliado hasta comprobar las mismas marcas temporales en Preview.
- Se endureció `api/snapshots.js`: periodo permitido por lista blanca, fallback a `1M` para valores inválidos (sin devolver accidentalmente todo el histórico), tamaño de página entre 1 y 5.000, offset máximo de 50.000 y fila de adelanto para calcular `hasMore` sin solicitar una página vacía extra. Se añadieron pruebas unitarias y de regresión.
- No se ha desplegado Preview ni producción, no se ha cambiado `main`, no se ha fusionado el PR, no se ha ejecutado SQL/migración en Neon, no se ha invocado el cron y no se ha consultado ni modificado la cuenta Trading 212.
- Pendientes externos que no pueden cerrarse solo con pruebas mock: validar las 106 transacciones sin FX histórico explícito mediante un CSV real de Trading 212; comprobar visualmente el nuevo código en Preview cuando el usuario autorice un despliegue; verificar con las mismas dos muestras la discrepancia de 0,88 EUR; y aplicar la migración detallada de Neon únicamente con autorización expresa.

## Refuerzo de integridad del historial financiero — 20-12-2026

- La auditoría de api/t212.js encontró que los mapeadores de dividendos y transacciones convertían importes ausentes a 0 y podían sustituir una divisa de transacción ausente por la divisa base de la cuenta. Esto ocultaba datos incompletos y podía hacer que un flujo desconocido pareciera un movimiento válido en EUR.
- mapDividends y mapTransactions ahora conservan null cuando falta el importe original o la divisa explícita. Una conversión EUR explícita solo se acepta si el importe original y la divisa están presentes y el valor de conversión es numérico; cadenas vacías, espacios y booleanos no se aceptan como importes.
- Los importes brutos, el bruto por acción y la retención también usan normalización numérica estricta. Los valores ausentes o inválidos no se convierten en ceros aparentes.
- En app.js, los movimientos de depósito/retirada sin importe se contabilizan como datos incompletos, no como movimientos de cero. Las conversiones históricas requieren divisa de origen explícita y los dividendos sin divisa o importe no entran en los totales convertidos.
- La conversión neta EUR no se reutiliza para calcular el bruto si falta el importe neto con el que escalarla. Si no existe una conversión fiable, el importe bruto queda sin convertir.
- tests/t212-currency-mapping.test.js incorpora regresiones para divisa e importe ausentes, amountInEuro vacío y datos brutos/retenciones vacíos.
- HEAD de esta corrección: d1700cb53f7b7d43d563b8dfd9c821a7a6908f87.
- GitHub Actions: run 1334 (push) y 1335 (pull request), ambos success. Suite completa: 274/274 pruebas aprobadas, 0 fallos, 0 omitidas; npm audit: 0 vulnerabilidades; compilación CSS reproducible y comprobación de sintaxis JavaScript correctas.
- No se ha consultado ni modificado Neon, no se ha llamado a Trading 212, no se ha cambiado main, no se ha fusionado el PR ni se ha desplegado en Vercel. La validación visual autenticada sigue pendiente de autorización del propietario.

## Divisa explícita y comparabilidad de la evolución — 20-12-2026

- Se eliminó otro fallback financiero peligroso en el endpoint de snapshots agregados: las escrituras ahora requieren una divisa base explícita de tres letras (EUR, USD, GBP, GBX, etc.). Un valor ausente, inválido o no textual devuelve HTTP 400; ya no se etiqueta silenciosamente como EUR.
- El formateador de snapshots devuelve divisa null si el registro almacenado no contiene un código válido. No inventa EUR al presentar filas históricas incompletas.
- El gráfico de evolución solo compara capturas con una divisa explícita coincidente. La divisa actual comunicada por el estado T212 tiene prioridad; si no está disponible, se usa la última divisa explícita del histórico. Se excluyen capturas de otra divisa y capturas sin divisa, evitando sumar valores no comparables.
- Se actualizan las pruebas de la API de snapshots y las pruebas estáticas de evolución para exigir esa validación y evitar que el código vuelva a mezclar monedas.
- HEAD de código y pruebas: 2ad6ca9140fffe38a87fc77319ccf3e1ce6b21f0.
- GitHub Actions: run 1350 (push) y 1351 (pull request), ambos success. Suite completa: **275/275 pruebas aprobadas, 0 fallos, 0 omitidas**; npm audit: **0 vulnerabilidades**; CSS reproducible y sintaxis JavaScript correctas.
- Se consultó el historial de despliegues de Vercel para este SHA: **no existe ningún despliegue** asociado a estas modificaciones. El PR sigue sin fusionar y no se ha tocado main, Neon ni Trading 212.

## Identificación y desglose de intereses sobre efectivo — 20-12-2026

- La documentación oficial vigente del endpoint GET /api/v0/equity/history/transactions incluye los tipos INTEREST_ON_FREE_CASH y LENDING_INTEREST, además de DEPOSIT, WITHDRAW, FEE y TRANSFER. El campo amount está expresado en la divisa de la transacción y currency identifica esa divisa. Referencia: https://docs.trading212.com/api/historical-events/transactions
- La documentación oficial del endpoint de dividendos también enumera tipos de interés de distribuciones de instrumentos (por ejemplo INTEREST y variantes fiscales); no deben confundirse con INTEREST_ON_FREE_CASH, que es el interés de efectivo no invertido. Referencia: https://docs.trading212.com/api/historical-events/dividends
- Trading 212 confirma que el interés sobre efectivo se abona normalmente a diario, que los importes inferiores a un céntimo se acumulan y que los ingresos se consultan por divisa en el panel Interest on cash. Referencia: https://helpcentre.trading212.com/hc/en-us/articles/40012428081949-How-is-interest-on-my-cash-calculated-and-paid
- Esto hace plausible que parte de los 106 movimientos pendientes de conversión sean abonos de interés sobre efectivo en divisas extranjeras, pero no se puede afirmar que los 106 sean intereses sin examinar los registros reales del historial. No se ha consultado la cuenta T212.
- Se añade un resumen independiente de INTEREST_ON_FREE_CASH en la vista de rendimiento. Los importes en la divisa base se muestran solo si la conversión está explícita o coincide la divisa; los importes extranjeros sin FX se desglosan por moneda, sin usar tipos actuales ni mezclarlos. LENDING_INTEREST se mantiene fuera de esta categoría.
- Los intereses no se suman todavía al resultado total conocido: antes debe verificarse si el P&L realizado del resumen T212 ya los incluye, para evitar doble contabilización.
- Se añade cobertura de pruebas para interés en EUR, interés extranjero sin conversión, movimientos de otro tipo e importes/divisas ausentes. El service worker cambia a v1.12.7 para invalidar la caché estática anterior.

## Preview v1.12.7 — intereses de efectivo — 20-12-2026

- Se creó un nuevo deployment Preview desde la rama chatgpt/v1-12-free-position-parser y el commit a246450d45e91faa88e01340c6c44954707365ca.
- Deployment: dpl_BpK1oLpJY6PUP4sb32FNbE3u7Z9G. Alias: https://aetherterm-global-preview.vercel.app/. Estado Vercel: READY, región fra1. La protección SSO del proyecto sigue habilitada; no se ha cambiado.
- La comprobación de runtime logs de este deployment no devolvió errores ni advertencias; tampoco había tráfico/logs de aplicación en la ventana consultada. El navegador web no pudo abrir el alias por la protección SSO, por lo que la inspección visual autenticada de la interfaz sigue pendiente. No se ha usado automatización de navegador de pago.
- GitHub Actions en el mismo HEAD: run 1374 (push) y run 1375 (pull request), ambos success. Suite completa: **276/276 pruebas aprobadas, 0 fallos, 0 omitidas**; npm audit: **0 vulnerabilidades**; compilación CSS reproducible y sintaxis JS correcta.
- La diferencia de 0,88 EUR entre capturas no se ha corregido por código: se mantiene como discrepancia no reproducida, con la hipótesis de que las capturas comparadas no correspondían exactamente al mismo instante. No se debe declarar conciliada hasta comparar timestamps iguales.
- El deployment es Preview, no Production. No se ha fusionado el PR ni se ha modificado main. No se ha ejecutado SQL/migración en Neon ni se ha accedido a Trading 212.

## Guardas de API y divisa base del historial — 20-12-2026

- `api/snapshots.js` rechaza métodos HTTP distintos de GET/POST inmediatamente después de validar la sesión de propietario y antes de cualquier consulta o DDL en Neon. La respuesta 405 incluye `Allow: GET, POST`. Se añade una prueba que verifica que una petición PUT no provoca ninguna llamada a Neon.
- `api/t212.js` ya no sustituye una divisa base ausente o inválida por EUR en `mapTransactions` ni `mapDividends`. Sin un código ISO de tres letras explícito, la conversión queda pendiente y `baseCurrency` permanece null; tampoco se acepta `amountInEuro` como conversión de cuenta cuando no se ha confirmado que la base sea EUR.
- Se añaden pruebas de regresión para historial sin divisa base y para códigos de divisa inválidos.
- HEAD de estas correcciones: `41afb6cec5957e5dedb2a77af135bdcfeba53a95`.
- GitHub Actions: run 1382 (push) y run 1383 (pull request), ambos completados con `success`. En el run 1383 finalizaron correctamente compilación CSS, verificación de reproducibilidad, auditoría de dependencias, sintaxis JavaScript y suite de pruebas.
- No se ha actualizado el Preview con estas correcciones posteriores al deployment documentado arriba. No se ha cambiado `main`, no se ha fusionado el PR, no se ha desplegado Production, no se ha ejecutado SQL en Neon ni se ha accedido a la cuenta Trading 212.


## Consistencia del resumen de cuenta y selección de divisa — 20-12-2026

- `api/portfolio-intelligence.js`: un resumen de cuenta no se clasifica como completo si falta el P&L no realizado. El valor explícito cero sigue siendo válido y se mantiene el fallback legacy `cash.ppl`.
- `api/cron-snapshots.js` y `api/portfolio-intelligence.js`: la divisa se selecciona ahora mediante validación individual de cada candidato. Un campo principal en blanco o inválido ya no bloquea el fallback a `cash.currency`; una divisa principal válida conserva prioridad. No se introduce ningún fallback implícito a EUR.
- Se amplía `tests/portfolio-intelligence-summary.test.js` para probar ambos mapeadores, valores primarios inválidos (espacio y `EURO`), fallback a USD/GBP y precedencia de la divisa principal válida.
- Commits de la corrección de P&L: `378ae30041b2afa5a77224bb22123e681e7e102e` y `5feb5da349b22fd67656777c29cda45d12d4db8c`. GitHub Actions runs 1388 (push) y 1389 (pull request): ambos `success`; **281/281 pruebas aprobadas**, 0 fallos.
- Commits de validación de divisa: `ed6c7c7b128fa5ddade75954705a0e5177323db6`, `57aef153959580455ec9d903a7aa641249bc717c` y `b619e628c41ea1a32d854a60d413397f8cb12979`.
- GitHub Actions runs 1392 (push) y 1393 (pull request): ambos `success`. Suite completa: **284/284 pruebas aprobadas, 0 fallos, 0 omitidas**; compilación Tailwind reproducible, auditoría de dependencias y comprobación de sintaxis JavaScript correctas.
- La revisión de los módulos de parser, composición, comparación, tendencia y persistencia de snapshots no ha identificado otra corrección de código respaldada por evidencia que deba añadirse en esta tanda. Los datos no comparables continúan mostrándose como parciales/no disponibles; no se inventan conversiones históricas.
- No se ha actualizado el Preview ni se ha accedido a Vercel/Neon/Trading 212 durante esta tanda. No se ha ejecutado la migración SQL, no se ha cambiado `main` y el PR #2 continúa abierto en borrador, sin fusionar.


## Último refuerzo de integridad de divisas y datos opcionales — 20-12-2026

- Los tres mapeadores de resumen de cuenta (`api/t212.js`, `api/portfolio-intelligence.js` y `api/cron-snapshots.js`) eligen la primera divisa válida entre el campo principal y `cash.currency`. Un valor principal en blanco o inválido ya no bloquea el fallback válido; si ambos son inválidos, la divisa permanece null y el resumen parcial. No se presupone EUR.
- `api/t212.js`: los metadatos de divisa de dividendos se validan por separado. Un `tickerCurrency` inválido no bloquea `instrument.currency` válido; un `grossCurrency` inválido solo recurre a la divisa neta explícita cuando procede. La cantidad de un dividendo ausente permanece null, no se transforma en cero.
- Las ejecuciones históricas no heredan la divisa de la cuenta cuando falta o es inválida `walletImpact.currency`. El resumen de P&L por fills conserva divisa null en ese caso y la UI muestra «divisa no disponible», sin etiquetar el importe como EUR.
- `performance-summary.js`: el resumen de intereses sobre efectivo valida importe y divisa de forma independiente, puede recuperar un campo secundario válido cuando el principal está vacío/invalidado y no usa una divisa base de cuenta inválida para sumar ingresos.
- `app.js`: se elimina la divisa EUR implícita como estado inicial de cuenta. Las conversiones históricas requieren divisa de origen y divisa base explícitas y válidas; sin ellas devuelven null. El mapa FX se inicializa solo con una divisa de cuenta válida; la valoración, el P&L diario y las exportaciones quedan no disponibles si no hay divisa base fiable. Los valores con sufijo `Eur` solo se reutilizan cuando la cuenta está expresamente denominada en EUR.
- La interfaz ya no muestra EUR/USD como divisa de cotización inicial desconocida. El selector indica «Divisa → cuenta» y comienza en «—». Las etiquetas de snapshots y simulaciones no inventan EUR cuando la cuenta aún no ha proporcionado una divisa.
- El service worker cambia a `aetherterm-v1.12.11-compiled-tailwind-static-assets-only` para invalidar el `app.js` y los recursos estáticos anteriores. La política de no cachear documentos HTML protegidos ni rutas API se mantiene.
- Cobertura añadida para fallback de divisa en los tres resúmenes, divisa/importe ausentes en dividendos e intereses, fills sin divisa y controles de UI sin divisa base.
- HEAD de código y pruebas: `bb6db1cf22d525dfc285ca379c29f665946fe69f`. GitHub Actions runs 1460 (push) y 1461 (pull request): ambos `success`, con **296/296 pruebas aprobadas, 0 fallos**, `npm audit` con **0 vulnerabilidades**, CSS reproducible y sintaxis JavaScript correcta.
- No se ha actualizado el Preview, ni se ha accedido a Vercel, Neon o Trading 212 durante esta tanda. No se ha ejecutado la migración SQL, no se ha cambiado `main` y el PR #2 continúa abierto en borrador, sin fusionar.

## Cierre de la auditoría de código — 20-12-2026

- `app.js` deja la divisa base vacía hasta recibir un código válido de Trading 212. El mapa FX se construye solo con esa divisa explícita; si no está disponible, las valoraciones, el P&L diario y las conversiones quedan como no disponibles en vez de asumir EUR.
- `convertAmountToAccountCurrency` exige importe numérico presente, divisa de origen válida y divisa de cuenta válida. No convierte importes vacíos como cero ni completa divisas desconocidas con la base de la cuenta o EUR.
- Las exportaciones de posiciones y dividendos se bloquean con un aviso claro si no se conoce la divisa base. Los importes con campos heredados `currentValueEur`/`valueEur` solo se tratan como valores de cuenta cuando la base confirmada es EUR.
- Los dividendos manuales usan la divisa de la posición si es válida; si no, recurren a la divisa válida de la cuenta. Si ninguna existe, guardan null.
- El control de cotización arranca en «—» y la etiqueta indica «Divisa → cuenta». La política del service worker sigue excluyendo HTML protegido y APIs, con caché estática actualizada a `aetherterm-v1.12.11-compiled-tailwind-static-assets-only`.
- Revisión funcional ampliada de código cerrada en el commit `3769c717366628002dab3675b0a48f374f1ee2dd`. Además de la validación de base del commit anterior, se corrigió `mapOrdersHistory` para conservar como `null` la cantidad, el precio y el importe neto ausentes en fills; las órdenes pendientes solo usan cantidad/precio de la orden, sin simular un fill. El diario de órdenes ya no presenta campos desconocidos como `0.00`, no infiere COMPRA/VENTA si falta la dirección y exporta vacíos en el CSV. Se añadieron pruebas para fills incompletos/órdenes pendientes.
- Se añadió cobertura del contrato legacy de total de cuenta: si `summary.totalValue` es cero y `cash.total` contiene un valor positivo, los tres mapeadores (`api/t212.js`, `api/portfolio-intelligence.js` y `api/cron-snapshots.js`) priorizan el alias legacy positivo. No se modificó esa regla; se dejó fijada con una prueba de regresión.
- GitHub Actions run 1468 (push) y run 1469 (pull request), commit `a24b29f6bd2e7e46dd6765c170574cf7f993fc14`: ambos `success`, **297/297 pruebas aprobadas**, 0 fallos, `npm audit` con 0 vulnerabilidades, CSS reproducible y sintaxis correcta. Runs 1470 (push) y 1471 (pull request), commit `3769c717366628002dab3675b0a48f374f1ee2dd`: ambos `success`, **298/298 pruebas aprobadas**, 0 fallos, `npm audit` con 0 vulnerabilidades, CSS reproducible y sintaxis correcta.
- No se ha actualizado el Preview ni se ha accedido a Vercel, Neon o Trading 212 durante esta tanda. No se ha ejecutado la migración SQL, no se ha cambiado `main`, no se ha fusionado el PR y no se ha desplegado Production.
- Pendiente fuera de código: revisión del Preview actualizado, aplicación controlada de la migración Neon, conciliación de los 106 movimientos y comparación de las capturas que originaron la diferencia de 0,88 EUR. No se ha hecho ninguna de esas operaciones.
