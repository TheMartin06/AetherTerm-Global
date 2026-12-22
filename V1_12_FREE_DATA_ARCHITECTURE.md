# AetherTerm GLOBAL v1.12 â€” arquitectura gratuita de datos y anÃ¡lisis

## RestricciÃ³n de coste

- Nuevos proveedores de datos: 0 â‚¬.
- No se aÃ±aden suscripciones ni claves API externas.
- Fuente principal de posiciones y cuenta: Trading 212 API ya configurada.
- La fuente de cotizaciones actual se conserva para grÃ¡ficos; no se presume que ofrezca una API con SLA ni se convierte en base automÃ¡tica de rentabilidad ajustada por dividendos.
- No se habilita ningÃºn servicio nuevo de pago.

## Estado de Preview y producciÃ³n

- Las nuevas modificaciones se trabajan en la rama `chatgpt/v1-12-free-position-parser` y su PR.
- Los despliegues de Preview se han desactivado temporalmente en la configuraciÃ³n del proyecto para evitar que cada push genere un Preview.
- La producciÃ³n no se ha pausado ni se ha cambiado `main`.
- Reactivar Preview o hacer pruebas en Vercel requiere decisiÃ³n expresa cuando la fase estÃ© lista.

## Fuentes gratuitas y alcance verificado

### Trading 212 `GET /equity/positions`

La respuesta documentada incluye:
- `instrument.ticker`, `instrument.name`, `instrument.isin` y `instrument.currency` (el parser acepta `instrument.currencyCode` como compatibilidad).
- `quantity`, `quantityAvailableForTrading`, `quantityInPies`.
- `averagePricePaid`, `currentPrice`.
- `walletImpact.currency`, `walletImpact.currentValue`, `walletImpact.totalCost`, `walletImpact.unrealizedProfitLoss`, `walletImpact.fxImpact`.

El precio unitario y el coste medio estÃ¡n en divisa del instrumento. `walletImpact.currentValue` representa el valor de la posiciÃ³n en la divisa wallet que devuelve Trading 212. El valor de cartera no debe convertirse por segunda vez con FX.

LÃ­mites de consulta documentados:
- `GET /equity/account/summary`: 1 solicitud cada 5 segundos.
- `GET /equity/positions`: 1 solicitud cada segundo.
- Los endpoints histÃ³ricos `/equity/history/orders`, `/equity/history/dividends` y `/equity/history/transactions`: 20 solicitudes por minuto cada uno.
- Los lÃ­mites se aplican por cuenta, independientemente de la clave API o IP.
- Las respuestas incluyen cabeceras `x-ratelimit-*` cuando el endpoint las facilita, para conocer lÃ­mite, consumo y momento de reinicio.
- La carga de inteligencia sigue siendo bajo demanda y no realiza sondeos periÃ³dicos.
- La recuperaciÃ³n progresiva del historial solicita **una sola pÃ¡gina por peticiÃ³n** y deja **3,2 segundos** entre pÃ¡ginas (18,75 peticiones/minuto), dejando margen respecto al lÃ­mite oficial de 20/minuto por endpoint. El navegador serializa las pestaÃ±as del mismo perfil mediante Web Locks; el proxy aplica una Ãºnica espera de 3,2 segundos por cuenta/endpoint dentro de cada instancia serverless. AsÃ­ se evita duplicar la espera en ambos lados. No se agrupan varias pÃ¡ginas upstream dentro de una peticiÃ³n del navegador.
- Las lecturas automÃ¡ticas del resumen de cuenta y el panel de inteligencia comparten una reserva de 5,5 segundos mediante Web Locks y `localStorage` entre pestaÃ±as del mismo navegador. Este mecanismo no coordina dispositivos distintos ni instancias serverless; las respuestas HTTP 429 siguen tratÃ¡ndose como fallos, nunca como cuentas vacÃ­as.

Referencias oficiales:
- https://docs.trading212.com/api/positions/getpositions
- https://docs.trading212.com/api/accounts/getaccountsummary
- https://docs.trading212.com/api/historical-events/orders_1
- https://docs.trading212.com/api/historical-events/dividends
- https://docs.trading212.com/api/historical-events/transactions
- https://docs.trading212.com/api/section/authentication

### Metadatos de instrumentos

Trading 212 `GET /equity/metadata/instruments` proporciona metadatos de los instrumentos, entre ellos ticker/ISIN/tipo/divisa segÃºn los campos disponibles. No se debe asumir que contiene sector, industria, paÃ­s de ingresos o composiciÃ³n completa de ETFs.

## Modelo de captura diaria (implementado en el PR; migraciÃ³n manual pendiente)

Conservar `portfolio_snapshots` actual sin migrarla ni cambiar su cadencia.

El PR incorpora dos tablas nuevas, pendientes de crear en Neon mediante la migraciÃ³n manual autorizada:
1. `portfolio_position_snapshots`: cabecera diaria por cuenta y fecha.
2. `portfolio_position_snapshot_items`: detalle por instrumento de esa captura.

### Cabecera â€” campos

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
- RestricciÃ³n Ãºnica: `UNIQUE(account_id, snapshot_date)`

### Detalle â€” campos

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
- RestricciÃ³n Ãºnica: `UNIQUE(snapshot_id, t212_ticker)`

La migraciÃ³n idempotente estÃ¡ versionada en `migrations/001_portfolio_position_snapshots.sql`; es estrictamente manual y no se ejecuta desde la aplicaciÃ³n. La guÃ­a `V1_12_NEON_MIGRATION_GUIDE.md` detalla la selecciÃ³n del destino y las comprobaciones posteriores.

## Regla de captura

- La integraciÃ³n del PR aprovecha las dos programaciones existentes de Vercel Schedules: 23:45 Madrid entre semana en modo de 15 minutos, 23:30 entre semana en modo de 30 minutos y 22:00 los fines de semana.
- EstimaciÃ³n de uso de la configuraciÃ³n actual: 64 ejecuciones por dÃ­a laborable (08:00â€“23:45 cada 15 minutos) y 8 por dÃ­a de fin de semana (cada 2 horas entre 08:00 y 22:00), aproximadamente **1.460 ejecuciones al mes**. Vercel Hobby incluye 5.000 ejecuciones mensuales; la v1.12 reutiliza estas dos programaciones y no aÃ±ade ninguna. En Hobby Vercel aplica una ventana de jitter de hasta 15 minutos: el handler usa el encabezado oficial `ce-vssscheduledat` (hora de planificaciÃ³n sin jitter) para decidir el tramo de Madrid, en lugar de la hora de llegada de la peticiÃ³n. Referencias: [Vercel Schedules â€” configuraciÃ³n](https://vercel.com/docs/schedules/configuration) y [cabeceras de ejecuciÃ³n](https://vercel.com/docs/schedules/handle-runs#request-headers).
- No se capturan posiciones en cada ejecuciÃ³n intradÃ­a ordinaria.
- La cabecera diaria y el detalle se escriben en una sentencia SQL atÃ³mica; la identidad se resuelve con el resolver existente.
- Esta integraciÃ³n todavÃ­a no estÃ¡ desplegada ni aplicada en Neon: el Preview estÃ¡ desactivado temporalmente y no se ha ejecutado ninguna migraciÃ³n real. El cron consulta `to_regclass` para comprobar que existan ambas tablas y, si falta cualquiera, deja la captura detallada como `schema_not_initialized`; no ejecuta `CREATE TABLE` ni consulta `/equity/positions`. El snapshot agregado existente sigue su flujo habitual.
- La captura diaria depende de una Ãºnica invocaciÃ³n de la ruta HTTP por dÃ­a. Si Vercel no entrega esa ejecuciÃ³n o el handler falla antes de guardar el detalle, el cron no recupera automÃ¡ticamente la captura en la siguiente ventana. El encabezado `ce-vsscheduledat` corrige el jitter y conserva la hora planificada, pero no es un mecanismo de reintento. Los dÃ­as sin captura permanecen como huecos; nunca se representan como una cartera de valor cero. Vercel documenta que los destinos de tipo Path no tienen reintentos automÃ¡ticos (los reintentos se ofrecen para destinos Queue): https://vercel.com/docs/schedules/handle-runs.
- Una captura `partial` o `error` nunca puede reemplazar una captura `complete`.
- Si aparece una captura `complete` despuÃ©s de otra `partial`, puede sustituirla junto con sus items mediante una operaciÃ³n atÃ³mica.
- Usar la misma identidad canÃ³nica y aliases del sistema actual; nunca generar otra identidad de cuenta.

## MÃ©tricas que se pueden construir

Con valores de posiciÃ³n en la misma divisa de cuenta:
- Peso por instrumento.
- Top 1 / Top 5 / Top 10.
- Ãndice Herfindahl-Hirschman (HHI) y nÃºmero efectivo de posiciones.
- DistribuciÃ³n por tipo de instrumento.
- DistribuciÃ³n por divisa de cotizaciÃ³n (no equivale a exposiciÃ³n econÃ³mica real).
- Posiciones sin clasificar en un bucket explÃ­cito.

No se puede deducir sÃ³lo de la divisa de cotizaciÃ³n:
- Domicilio del emisor.
- PaÃ­ses donde la empresa genera ingresos.
- ExposiciÃ³n geogrÃ¡fica real del negocio.
- Sector/industria si el metadato no estÃ¡ disponible y verificado.
- Componentes internos de ETFs.

## Calidad e integridad

1. No convertir campos ausentes en cero.
2. No sumar valores wallet con divisas distintas.
3. No duplicar FX si Trading 212 ya devuelve `walletImpact.currentValue` en la divisa de wallet.
4. No mezclar ETF e instrumentos subyacentes ni duplicar exposiciones.
5. Conservar cada posiciÃ³n desconocida; no ocultarla.
6. Mostrar diferencias con `investments.currentValue`, no inventar una tolerancia hasta observar datos reales.
7. Si la captura no es completa, no publicar HHI ni porcentajes que parezcan completos.

## Estado de cÃ³digo

- Suite CI mÃ¡s reciente: **271/271 tests aprobados, 0 fallos y 0 omitidos**; `npm audit` con 0 vulnerabilidades, sintaxis correcta y CSS reproducible. Los workflows usan `actions/checkout` v7.0.1 y `actions/setup-node` v7.2.0 fijados por SHA (runtime Node 24 de las acciones); el proyecto se sigue probando con Node 22.
- La suite actual contiene 269 pruebas; la referencia de la base v1.11 era de 114 pruebas. La cifra se actualiza desde la ejecuciÃ³n real de CI, no desde un recuento manual de archivos.
- GitHub Actions: el apartado Â«ValidaciÃ³nÂ» del PR conserva los identificadores de las ejecuciones y el SHA exacto del HEAD comprobado. No duplicamos esos identificadores aquÃ­ para evitar que esta arquitectura quede obsoleta al siguiente commit.
- Parser puro de posiciones: implementado en `lib/t212-positions.js`; rechaza como invÃ¡lidos los campos `quantity`, `averagePricePaid` y `currentPrice` cuando son negativos.
- Parser tests: `t212-positions.test.js` (16 casos; tambiÃ©n invalida cantidades y precios unitarios negativos).
- Tests de curva histÃ³rica: `position-snapshot-trend.test.js` (9 casos; orden cronolÃ³gico, moneda homogÃ©nea, valores cero, huecos, errores, dÃ­as ausentes, fechas invÃ¡lidas y cartera cero).
- ComposiciÃ³n/concentraciÃ³n sobre datos normalizados: `lib/portfolio-analytics.js`; los importes invertidos reportados negativos se consideran no disponibles para conciliar, sin falsear diferencias.
- Tests de composiciÃ³n/concentraciÃ³n: `portfolio-analytics.test.js` (12 casos; un valor invertido reportado negativo queda fuera de la conciliaciÃ³n y cadenas vacÃ­as/booleanos no se convierten en cero).
- Persistencia diaria: `lib/position-snapshots.js`, con helper de upsert atÃ³mico y prioridad de calidad. El esquema estÃ¡ separado en `migrations/001_portfolio_position_snapshots.sql`, migraciÃ³n idempotente de aplicaciÃ³n manual; `V1_12_NEON_MIGRATION_GUIDE.md` documenta los pasos y consultas de verificaciÃ³n, sin ejecutor DDL en el runtime.
- Tests de persistencia/calendario y contrato del SQL manual: `position-snapshots.test.js` (13 casos; incluye transiciones DST de Madrid y separaciÃ³n de las dos apariciones de la hora repetida en otoÃ±o).
- IntegraciÃ³n del cron existente: `api/cron-snapshots.js`; comprueba que las dos tablas detalladas existan antes de consultar posiciones y no ejecuta la migraciÃ³n. Probada con mocks en `cron-position-snapshots.integration.test.js`.
- Los totales de cuenta explÃ­citos iguales a cero se conservan; los totales ausentes/negativos, valores booleanos y cadenas en blanco no se convierten en cero; las inversiones negativas se clasifican como parciales. Los P&L negativos siguen siendo vÃ¡lidos. El endpoint de inteligencia actual y el cron aplican la misma prioridad para `totalValue` y el alias heredado `cash.total`. El historial de transacciones/dividendos exige la divisa base explÃ­cita y vÃ¡lida; no usa EUR como fallback ni consulta Trading 212 si falta esa divisa.
- Endpoint privado de lectura histÃ³rica: `api/position-snapshots.js`; devuelve histÃ³rico y detalle por fecha, protegido por Auth0 y la identidad canÃ³nica. La peticiÃ³n GET es estrictamente de solo lectura: consulta aliases estables existentes, pero no crea tablas ni los modifica. Los filtros de cuenta, la prioridad de identidad canÃ³nica y los parÃ¡metros `LIMIT/OFFSET` usan placeholders SQL enlazados, cubiertos por pruebas de regresiÃ³n; el `offset` se acota a 10.000 filas. El formateador numÃ©rico rechaza cadenas en blanco, booleanos y tipos no numÃ©ricos en lugar de convertirlos en ceros. Los registros con `data_status=error` devuelven `positionCount: null`, nunca el cero tÃ©cnico de la captura fallida. Si faltan las tablas, devuelve `migrationRequired: true` y no ejecuta DDL. `includePrevious=1` permite recuperar la captura anterior y sus posiciones en una consulta de solo lectura, con identidad canÃ³nica priorizada y todos los filtros enlazados como parÃ¡metros.
- HistÃ³rico agregado existente: `api/snapshots.js` devuelve `null` para importes que eran marcadores tÃ©cnicos en capturas parciales/errÃ³neas; preserva los ceros reales de capturas completas y los campos vÃ¡lidos identificados en el detalle de datos ausentes. El POST valida el total permitiendo cero confirmado y rechazando importes ausentes, negativos, booleanos, cadenas en blanco o fuera de rango. Efectivo e inversiÃ³n ausentes, booleanos, en blanco o negativos se clasifican como parciales; el P&L negativo sigue siendo vÃ¡lido y el histÃ³rico devuelve `null` para los marcadores tÃ©cnicos. La UI filtra los totales ausentes/errÃ³neos sin descartar los ceros vÃ¡lidos.
- Endpoint de inteligencia actual: `api/portfolio-intelligence.js`; consulta resumen y posiciones de T212 bajo demanda y calcula composiciÃ³n en servidor. Solo almacena en cachÃ© lecturas completas durante 60 segundos. El refresco manual omite esa cachÃ©; el servidor aplica un guard adicional de 5 segundos por credenciales en cada instancia de funciÃ³n (no es un limitador distribuido entre todas las instancias). No escribe datos.
- LÃ­mite operativo de Trading 212: la reserva de resumen de 5,5 segundos de navegador coordina el refresco del resumen de cuenta y la inteligencia entre pestaÃ±as del mismo perfil, pero no coordina dispositivos o instancias serverless. Las cuotas publicadas son por cuenta y endpoint: `/equity/account/summary` permite 1 peticiÃ³n cada 5 segundos, `/equity/positions` 1 por segundo y los tres endpoints histÃ³ricos 20 por minuto. La paginaciÃ³n del historial se limita a una pÃ¡gina cada 3,2 segundos; aun asÃ­, otras apps/dispositivos que usen la misma cuenta pueden consumir el cupo. Los HTTP 429 siguen siendo errores explÃ­citos y no se convierten en una cartera vacÃ­a.
- Vista de Inteligencia de cartera: secciÃ³n propia en `index.html`, renderizado y carga bajo demanda en `app.js`, navegaciÃ³n mÃ³vil en `index-events.js` y barras de distribuciÃ³n en `styles.css`. Presenta importe invertido, efectivo disponible, nÃºmero de posiciones, top 1/top 5, HHI, nÃºmero efectivo de posiciones y reparto por divisa de cotizaciÃ³n/tipo de activo. La captura local conserva el total cero confirmado, exige divisa vÃ¡lida y mantiene `null` en los campos no recibidos; solo marca como completa una captura con todos los importes requeridos.
- HistÃ³rico diario por instrumento: panel integrado en la secciÃ³n de Inteligencia. Solo consulta `GET /api/position-snapshots` al pulsar Â«Cargar histÃ³rico diarioÂ» o cambiar la fecha; no consulta T212. Permite consultar la captura por fecha y paginar hacia fechas antiguas en bloques de 90, manteniendo la fecha seleccionada. Presenta cantidades, precio unitario y valoraciÃ³n en la divisa wallet de cada posiciÃ³n, P&L, fecha de captura, estado parcial/error y conciliaciÃ³n; si la divisa wallet es desconocida, la interfaz no etiqueta el importe con una moneda supuesta y deja el valor como no disponible. Cuando no existe el esquema, explica que requiere la migraciÃ³n manual autorizada. Permite exportar la captura seleccionada a CSV con datos de cabecera y detalle por instrumento; los campos ausentes permanecen vacÃ­os y el texto importado se neutraliza frente a fÃ³rmulas de hoja de cÃ¡lculo. La comparaciÃ³n con la captura anterior tambiÃ©n puede exportarse a CSV con importes y estados de cambio por ticker. Las nuevas copias JSON identifican su versiÃ³n de aplicaciÃ³n como `v1.12.0`; el importador no bloquea por el campo de versiÃ³n y conserva la compatibilidad con backups v1.11, validando la forma de los objetos antes de restaurar notas y alias estructurados (`watchPrice`, `note`, `updatedAt`, `tvSymbol` y `yahooTicker`), preservando literalmente el texto de nota.
- AnÃ¡lisis de la captura histÃ³rica: reutiliza `calculatePortfolioComposition` de `lib/portfolio-analytics.js` para mostrar HHI, top 1/top 5/top 10, nÃºmero efectivo de posiciones y exposiciones por divisa de cotizaciÃ³n/tipo en la fecha seleccionada. Solo publica estos porcentajes cuando la captura es `complete` y las valoraciones de posiciones se pueden conciliar en la divisa base; las capturas parciales/errÃ³neas muestran mÃ©tricas como no disponibles. Incluye una lista de las diez mayores posiciones con nombre, ticker, peso y valoraciÃ³n de aquella fecha.
- Curva diaria de valoraciÃ³n: `lib/position-snapshot-trend.js` normaliza y construye dos series (valor invertido reportado por T212 y suma de posiciones) solo cuando pertenecen a la misma divisa de cuenta. Conserva ceros reales; rechaza blancos, booleanos, negativos, fechas invÃ¡lidas y valores no finitos. Errores, datos ausentes, dÃ­as sin captura y cambios de divisa generan interrupciones de la lÃ­nea; no se interpola ni se convierten divisas. La grÃ¡fica usa los registros cargados en el histÃ³rico y no hace llamadas adicionales a T212.
- ComparaciÃ³n diaria por instrumento: `lib/position-snapshot-comparison.js` compara la captura seleccionada con la anterior. Comprueba que cada `walletCurrency` coincide con la divisa base antes de comparar importes; el detalle debe coincidir con `positionCount` para inferir aperturas/cierres. Rechaza tickers vacÃ­os o duplicados en lugar de escoger una fila arbitraria. Informa cambios de valoraciÃ³n por ticker, cantidades anterior/actual y cambio de unidades, asÃ­ como pesos anterior/actual y cambio en puntos porcentuales. Las variaciones de unidades y peso solo se calculan si ambas capturas estÃ¡n completas y los valores son vÃ¡lidos; las ausencias parciales no equivalen a cero. La suma de posiciones usa valores abiertos, con el efectivo excluido. Solo identifica posiciones nuevas/cerradas cuando ambas capturas estÃ¡n completas y comparten la misma divisa. Una posiciÃ³n sin valoraciÃ³n no se clasifica como nueva/cerrada y la variaciÃ³n total no se publica como completa si alguna captura es parcial. El texto explica que la variaciÃ³n de valoraciÃ³n no equivale a rentabilidad.
- La vista no realiza una consulta adicional al abrir la aplicaciÃ³n: carga bajo demanda al entrar en AnÃ¡lisis o pulsar Â«Analizar carteraÂ». Usa cachÃ© local de 45 segundos para respuestas completas y 5 segundos para parciales, y reserva un hueco de consulta compartido entre pestaÃ±as con Web Locks y `localStorage`, con un mÃ­nimo de 5,5 segundos. La caducidad local se calcula desde `fetchedAt` del servidor, por lo que recibir una respuesta cacheada no reinicia ni prolonga artificialmente su antigÃ¼edad. El botÃ³n de actualizaciÃ³n envÃ­a `refresh=1` para solicitar una lectura nueva; si otra pestaÃ±a ha consultado recientemente, se mantiene la Ãºltima lectura y se informa del aplazamiento. Las respuestas parciales no se almacenan en la cachÃ© del servidor. Los lÃ­mites `429` de Trading 212 se muestran como error de consulta, nunca como cartera vacÃ­a. Mantiene el aviso de diferencias frente al resumen de T212 y oculta importes/porcentajes no comparables.
- Tests de ventana, protecciÃ³n de capturas y comprobaciÃ³n del esquema: `cron-position-snapshots.test.js` (7 casos).
- Tests de integraciÃ³n del cron: `cron-position-snapshots.integration.test.js` (2 casos; incluye la verificaciÃ³n de que no se aplica ninguna migraciÃ³n automÃ¡tica).
- Tests del endpoint histÃ³rico privado: `position-snapshot-api.test.js` (10 casos; incluye placeholders dinÃ¡micos para alias y paginaciÃ³n, lÃ­mite del offset, rechazo de GET sin sesiÃ³n, contador nulo para snapshots errÃ³neos, lectura parametrizada de la captura anterior y rechazo de valores numÃ©ricos vacÃ­os/booleanos).
- Tests de inteligencia actual y refresco manual: `portfolio-intelligence-api.test.js` (7 casos).
- Tests del mapper del histÃ³rico agregado y valores ausentes: `portfolio-snapshots-api.test.js` (8 casos; ceros explÃ­citos, booleanos, cadenas vacÃ­as, balances negativos y P&L negativo).
- Tests del resumen de cuenta de Trading 212: suite Â«Trading 212 â€” mÃ©tricas opcionales de cuentaÂ» en `integrations.test.js` (4 casos; campos ausentes, ceros explÃ­citos, prioridad del total y rechazo de inversiÃ³n negativa).
- Tests de comparaciÃ³n entre posiciones: `position-snapshot-comparison.test.js` (13 casos; incluye divisa wallet incompatible, discrepancia entre `positionCount` y detalle, rechazo de tickers vacÃ­os/duplicados y conservaciÃ³n de cantidades conocidas cuando falta otra).
- Tests de integraciÃ³n de UI: `portfolio-intelligence-ui.test.js` (12 casos; carga manual, selecciÃ³n de fecha, paginaciÃ³n, curva, composiciÃ³n histÃ³rica, comparaciÃ³n, exportaciÃ³n CSV, metadato de versiÃ³n y compatibilidad de backups v1.11).
- Tests del importador de copias: `backup-import.test.js` (9 casos; compatibilidad v1.11 con la estructura real de notas y equivalencias, estructuras malformadas, claves peligrosas, lÃ­mites, deduplicaciÃ³n y whitelist de campos sin alterar el texto de las notas).
- Service worker v1.12.6: cachea los mÃ³dulos de curva, comparaciÃ³n y composiciÃ³n histÃ³rica con sus dependencias, manteniendo la regla de no almacenar HTML protegido por sesiÃ³n.
- MigraciÃ³n real en Neon: pendiente de aplicaciÃ³n manual y comprobaciÃ³n autorizada. El endpoint y el cron no ejecutan DDL; el panel de histÃ³rico detallado muestra correctamente que el esquema todavÃ­a no estÃ¡ inicializado.
- Preview: se creÃ³ manualmente desde `d33c051` y el usuario revisÃ³ visualmente la composiciÃ³n, tipos de instrumentos, cuatro criterios de ordenaciÃ³n, histÃ³rico diario sin esquema, dividendos, Pies, diario de Ã³rdenes y evoluciÃ³n. El Preview desplegado no contiene los commits posteriores de esta ronda; las correcciones actuales requieren un nuevo despliegue Preview antes de validarse visualmente.
- La revisiÃ³n visual comparÃ³ la v1.12 del Preview con v1.11 de producciÃ³n: la composiciÃ³n por divisa/mercado coincide; la cartera abierta concilia con Trading 212 (30 posiciones, 1.720,93 EUR y 0,91 EUR disponibles). Se vieron 25 STOCK y 5 ETF. Las cuatro ordenaciones de posiciones se comportaron correctamente. Los dividendos histÃ³ricos por empresa suman 77,99 EUR, coincidiendo con el total histÃ³rico.
- Sigue pendiente resolver los 106 movimientos histÃ³ricos sin FX explÃ­cito a EUR. No se aplica el tipo de cambio actual a flujos pasados ni se incorpora un proveedor externo; capital neto/TIR se mantienen no disponibles mientras falte una conversiÃ³n histÃ³rica fiable.
- Se confirmÃ³ una diferencia visual de 0,88 EUR entre la variaciÃ³n del periodo de evoluciÃ³n y la resta de las dos muestras visibles; estÃ¡ pendiente de reproducir y explicar antes de darla por corregida.
- El historial progresivo conserva su cursor y reanuda de forma acotada tras un 429, y ahora comunica la fecha mÃ¡s antigua cargada. El contador de duplicados puede representar solapamientos detectados entre pÃ¡ginas; la deduplicaciÃ³n se basa en fill ID/referencia estable, sin borrar movimientos sin identificador.
- Se aÃ±adiÃ³ conciliaciÃ³n de P&L realizado por fill: la interfaz conserva como cifra principal investments.realizedProfitLoss del resumen de T212 y contrasta por separado la suma de fill.walletImpact.realisedProfitLoss solo si todo el historial de Ã³rdenes, todos los importes y todas las divisas wallet estÃ¡n completos y comparables. Los resultados parciales no sustituyen el valor oficial.
- Se corrigiÃ³ el ritmo de peticiones histÃ³ricas segÃºn la documentaciÃ³n oficial vigente: 20 solicitudes/minuto por endpoint. El navegador serializa pestaÃ±as del mismo perfil mediante Web Locks y el proxy aplica la espera de 3,2 segundos por cuenta y endpoint dentro de cada instancia serverless, sin duplicar la espera. Cada peticiÃ³n solicita una pÃ¡gina; ante HTTP 429 se respeta Retry-After o x-ratelimit-reset y se reintenta como mÃ¡ximo dos veces desde el cursor pendiente. La reserva de resumen/inteligencia sigue siendo de 5,5 segundos. No hay coordinaciÃ³n global entre dispositivos ni instancias serverless distintas.
- Tests CI en HEAD `53cc14291d03ebd43387b78cce04ffa449be3873`: runs 1315 (push) y 1316 (pull request), ambos `success`; **271/271 tests**, 0 fallos, 0 omitidos, CSS reproducible, sintaxis correcta y `npm audit` sin vulnerabilidades. El PR sigue abierto en borrador.
- Las pruebas usan mocks y lectura estÃ¡tica. Se ha probado la pÃ¡gina real de Preview de forma visual por el usuario, pero no se ha creado un Preview nuevo de los Ãºltimos cambios ni se ha realizado una prueba automÃ¡tica de escritura. No se ha escrito ningÃºn dato real en Neon ni se han realizado operaciones de compra/venta o llamadas a endpoints de escritura de Trading 212.
- El PR sigue en borrador y no se ha fusionado; main y producciÃ³n permanecen intactas.

## Continuidad de auditorÃ­a â€” 20-12-2026

- HEAD de esta actualizaciÃ³n: `f8d1214e66b666c1163ed0aa68df0a7e7b15b046`, rama `chatgpt/v1-12-free-position-parser`, PR #2 abierto, en borrador y sin fusionar.
- CorrecciÃ³n de paginaciÃ³n del histÃ³rico de posiciones: `api/position-snapshots.js` ya no anuncia `hasMore=true` al alcanzar el offset mÃ¡ximo de 10.000, evitando que el cliente solicite repetidamente una pÃ¡gina que el servidor vuelve a acotar. La prueba de regresiÃ³n reproduce una respuesta con mÃ¡s filas al llegar al lÃ­mite.
- CI del commit anterior a esta actualizaciÃ³n documental (`f40705030402145637247d95472faaeb3360c35c`): run 1287 (push), `success`; **269/269 pruebas aprobadas, 0 fallos, 0 omitidas**, CSS reproducible, sintaxis correcta y `npm audit` sin vulnerabilidades. La actualizaciÃ³n documental posterior genera una nueva ejecuciÃ³n CI.
- RevisiÃ³n de configuraciÃ³n Vercel Schedules: el formato `schedules` con `timezone` y `requestMethod: GET` corresponde al formato beta actual. El encabezado CloudEvents `ce-vsscheduledat` es el dato nominal de hora programada sin jitter; el handler lo valida antes de decidir la fecha/cadencia. Las dos programaciones existentes estiman alrededor de 1.450â€“1.500 ejecuciones mensuales, por debajo del lÃ­mite Hobby de 5.000 ejecuciones mensuales segÃºn la documentaciÃ³n consultada el 20-12-2026. No se han creado ni modificado schedules desde el panel y no se ha desplegado.
- RevisiÃ³n de seguridad del cron: la ruta exige `CRON_SECRET` o `SCHEDULE_SECRET` con al menos 16 caracteres y un Bearer token o encabezado explÃ­cito comparado en tiempo constante. No se ha invocado el endpoint.
- Pendientes de datos reales que no se deben resolver por conjetura: las 106 transacciones sin conversiÃ³n histÃ³rica explÃ­cita a EUR y la discrepancia de 0,88 EUR entre evoluciÃ³n del periodo y las muestras visibles. No usar FX actual para operaciones pasadas. Para las transacciones, la exportaciÃ³n CSV oficial de Trading 212 sigue siendo la vÃ­a a validar con una muestra real antes de implementar el parser.
- MigraciÃ³n `migrations/001_portfolio_position_snapshots.sql`: sigue siendo estrictamente manual y pendiente de autorizaciÃ³n. No se ha ejecutado SQL, DDL ni migraciÃ³n en Neon; el cron no se ha llamado.
- Sin cambios en `main`, sin merge del PR, sin despliegues nuevos, sin cambios de variables de entorno y sin operaciones de escritura o consulta sobre la cuenta Trading 212.

- Pulido de evoluciÃ³n: se retirÃ³ el selector provisional `TODO`, se limitÃ³ el periodo a los seis intervalos implementados (`1D`, `1W`, `1M`, `3M`, `6M`, `1Y`) y se aÃ±adiÃ³ fallback seguro a `1M` para valores no admitidos. Una prueba nueva verifica los controles y la lÃ³gica.
- InvestigaciÃ³n de la diferencia de 0,88 EUR: el cÃ³digo calcula Â«Var. periodoÂ» entre la primera y la Ãºltima muestra de todo el intervalo, mientras que la lista inferior solo enseÃ±a las diez capturas mÃ¡s recientes. Comparar la variaciÃ³n del periodo con dos filas visibles que no sean sus extremos produce diferencias esperables. La interfaz ahora explica explÃ­citamente ambos rangos; el valor de 0,88 EUR no se declara conciliado hasta contrastar las mismas dos marcas temporales en una validaciÃ³n visual autenticada.

## Estado de auditorÃ­a â€” cierre de esta ronda (20-12-2026)

- Rama de trabajo: `chatgpt/v1-12-free-position-parser`. HEAD de cÃ³digo validado: `53cc14291d03ebd43387b78cce04ffa449be3873`. PR #2 continÃºa abierto, en borrador, sin merge.
- CI confirmado en ese HEAD: runs **1315 (push)** y **1316 (pull request)**, ambos `success`; **271/271 pruebas aprobadas**, 0 fallos, 0 omitidas. CompilaciÃ³n CSS reproducible, sintaxis JavaScript correcta y `npm audit` sin vulnerabilidades.
- Se retirÃ³ el botÃ³n provisional `TODO` de la evoluciÃ³n y su acciÃ³n CSP. La interfaz solo ofrece rangos implementados (`1D`, `1W`, `1M`, `3M`, `6M`, `1Y`); los valores de periodo no admitidos vuelven de forma segura a `1M`. La prueba de seguridad CSP se actualizÃ³ para reflejar las 101 acciones funcionales.
- Se aclarÃ³ en la interfaz que la variaciÃ³n se calcula con la primera y Ãºltima muestra de todo el intervalo, mientras que la lista enseÃ±a Ãºnicamente las diez capturas mÃ¡s recientes. Esto puede explicar diferencias al comparar el indicador del periodo con dos filas visibles que no son sus extremos; el valor de 0,88 EUR no se considera conciliado hasta comprobar las mismas marcas temporales en Preview.
- Se endureciÃ³ `api/snapshots.js`: periodo permitido por lista blanca, fallback a `1M` para valores invÃ¡lidos (sin devolver accidentalmente todo el histÃ³rico), tamaÃ±o de pÃ¡gina entre 1 y 5.000, offset mÃ¡ximo de 50.000 y fila de adelanto para calcular `hasMore` sin solicitar una pÃ¡gina vacÃ­a extra. Se aÃ±adieron pruebas unitarias y de regresiÃ³n.
- No se ha desplegado Preview ni producciÃ³n, no se ha cambiado `main`, no se ha fusionado el PR, no se ha ejecutado SQL/migraciÃ³n en Neon, no se ha invocado el cron y no se ha consultado ni modificado la cuenta Trading 212.
- Pendientes externos que no pueden cerrarse solo con pruebas mock: validar las 106 transacciones sin FX histÃ³rico explÃ­cito mediante un CSV real de Trading 212; comprobar visualmente el nuevo cÃ³digo en Preview cuando el usuario autorice un despliegue; verificar con las mismas dos muestras la discrepancia de 0,88 EUR; y aplicar la migraciÃ³n detallada de Neon Ãºnicamente con autorizaciÃ³n expresa.

## Refuerzo de integridad del historial financiero â€” 20-12-2026

- La auditorÃ­a de api/t212.js encontrÃ³ que los mapeadores de dividendos y transacciones convertÃ­an importes ausentes a 0 y podÃ­an sustituir una divisa de transacciÃ³n ausente por la divisa base de la cuenta. Esto ocultaba datos incompletos y podÃ­a hacer que un flujo desconocido pareciera un movimiento vÃ¡lido en EUR.
- mapDividends y mapTransactions ahora conservan null cuando falta el importe original o la divisa explÃ­cita. Una conversiÃ³n EUR explÃ­cita solo se acepta si el importe original y la divisa estÃ¡n presentes y el valor de conversiÃ³n es numÃ©rico; cadenas vacÃ­as, espacios y booleanos no se aceptan como importes.
- Los importes brutos, el bruto por acciÃ³n y la retenciÃ³n tambiÃ©n usan normalizaciÃ³n numÃ©rica estricta. Los valores ausentes o invÃ¡lidos no se convierten en ceros aparentes.
- En app.js, los movimientos de depÃ³sito/retirada sin importe se contabilizan como datos incompletos, no como movimientos de cero. Las conversiones histÃ³ricas requieren divisa de origen explÃ­cita y los dividendos sin divisa o importe no entran en los totales convertidos.
- La conversiÃ³n neta EUR no se reutiliza para calcular el bruto si falta el importe neto con el que escalarla. Si no existe una conversiÃ³n fiable, el importe bruto queda sin convertir.
- tests/t212-currency-mapping.test.js incorpora regresiones para divisa e importe ausentes, amountInEuro vacÃ­o y datos brutos/retenciones vacÃ­os.
- HEAD de esta correcciÃ³n: d1700cb53f7b7d43d563b8dfd9c821a7a6908f87.
- GitHub Actions: run 1334 (push) y 1335 (pull request), ambos success. Suite completa: 274/274 pruebas aprobadas, 0 fallos, 0 omitidas; npm audit: 0 vulnerabilidades; compilaciÃ³n CSS reproducible y comprobaciÃ³n de sintaxis JavaScript correctas.
- No se ha consultado ni modificado Neon, no se ha llamado a Trading 212, no se ha cambiado main, no se ha fusionado el PR ni se ha desplegado en Vercel. La validaciÃ³n visual autenticada sigue pendiente de autorizaciÃ³n del propietario.

## Divisa explÃ­cita y comparabilidad de la evoluciÃ³n â€” 20-12-2026

- Se eliminÃ³ otro fallback financiero peligroso en el endpoint de snapshots agregados: las escrituras ahora requieren una divisa base explÃ­cita de tres letras (EUR, USD, GBP, GBX, etc.). Un valor ausente, invÃ¡lido o no textual devuelve HTTP 400; ya no se etiqueta silenciosamente como EUR.
- El formateador de snapshots devuelve divisa null si el registro almacenado no contiene un cÃ³digo vÃ¡lido. No inventa EUR al presentar filas histÃ³ricas incompletas.
- El grÃ¡fico de evoluciÃ³n solo compara capturas con una divisa explÃ­cita coincidente. La divisa actual comunicada por el estado T212 tiene prioridad; si no estÃ¡ disponible, se usa la Ãºltima divisa explÃ­cita del histÃ³rico. Se excluyen capturas de otra divisa y capturas sin divisa, evitando sumar valores no comparables.
- Se actualizan las pruebas de la API de snapshots y las pruebas estÃ¡ticas de evoluciÃ³n para exigir esa validaciÃ³n y evitar que el cÃ³digo vuelva a mezclar monedas.
- HEAD de cÃ³digo y pruebas: 2ad6ca9140fffe38a87fc77319ccf3e1ce6b21f0.
- GitHub Actions: run 1350 (push) y 1351 (pull request), ambos success. Suite completa: **275/275 pruebas aprobadas, 0 fallos, 0 omitidas**; npm audit: **0 vulnerabilidades**; CSS reproducible y sintaxis JavaScript correctas.
- Se consultÃ³ el historial de despliegues de Vercel para este SHA: **no existe ningÃºn despliegue** asociado a estas modificaciones. El PR sigue sin fusionar y no se ha tocado main, Neon ni Trading 212.

## IdentificaciÃ³n y desglose de intereses sobre efectivo â€” 20-12-2026

- La documentaciÃ³n oficial vigente del endpoint GET /api/v0/equity/history/transactions incluye los tipos INTEREST_ON_FREE_CASH y LENDING_INTEREST, ademÃ¡s de DEPOSIT, WITHDRAW, FEE y TRANSFER. El campo amount estÃ¡ expresado en la divisa de la transacciÃ³n y currency identifica esa divisa. Referencia: https://docs.trading212.com/api/historical-events/transactions
- La documentaciÃ³n oficial del endpoint de dividendos tambiÃ©n enumera tipos de interÃ©s de distribuciones de instrumentos (por ejemplo INTEREST y variantes fiscales); no deben confundirse con INTEREST_ON_FREE_CASH, que es el interÃ©s de efectivo no invertido. Referencia: https://docs.trading212.com/api/historical-events/dividends
- Trading 212 confirma que el interÃ©s sobre efectivo se abona normalmente a diario, que los importes inferiores a un cÃ©ntimo se acumulan y que los ingresos se consultan por divisa en el panel Interest on cash. Referencia: https://helpcentre.trading212.com/hc/en-us/articles/40012428081949-How-is-interest-on-my-cash-calculated-and-paid
- Esto hace plausible que parte de los 106 movimientos pendientes de conversiÃ³n sean abonos de interÃ©s sobre efectivo en divisas extranjeras, pero no se puede afirmar que los 106 sean intereses sin examinar los registros reales del historial. No se ha consultado la cuenta T212.
- Se aÃ±ade un resumen independiente de INTEREST_ON_FREE_CASH en la vista de rendimiento. Los importes en la divisa base se muestran solo si la conversiÃ³n estÃ¡ explÃ­cita o coincide la divisa; los importes extranjeros sin FX se desglosan por moneda, sin usar tipos actuales ni mezclarlos. LENDING_INTEREST se mantiene fuera de esta categorÃ­a.
- Los intereses no se suman todavÃ­a al resultado total conocido: antes debe verificarse si el P&L realizado del resumen T212 ya los incluye, para evitar doble contabilizaciÃ³n.
- Se aÃ±ade cobertura de pruebas para interÃ©s en EUR, interÃ©s extranjero sin conversiÃ³n, movimientos de otro tipo e importes/divisas ausentes. El service worker cambia a v1.12.7 para invalidar la cachÃ© estÃ¡tica anterior.

## Preview v1.12.7 â€” intereses de efectivo â€” 20-12-2026

- Se creÃ³ un nuevo deployment Preview desde la rama chatgpt/v1-12-free-position-parser y el commit a246450d45e91faa88e01340c6c44954707365ca.
- Deployment: dpl_BpK1oLpJY6PUP4sb32FNbE3u7Z9G. Alias: https://aetherterm-global-preview.vercel.app/. Estado Vercel: READY, regiÃ³n fra1. La protecciÃ³n SSO del proyecto sigue habilitada; no se ha cambiado.
- La comprobaciÃ³n de runtime logs de este deployment no devolviÃ³ errores ni advertencias; tampoco habÃ­a trÃ¡fico/logs de aplicaciÃ³n en la ventana consultada. El navegador web no pudo abrir el alias por la protecciÃ³n SSO, por lo que la inspecciÃ³n visual autenticada de la interfaz sigue pendiente. No se ha usado automatizaciÃ³n de navegador de pago.
- GitHub Actions en el mismo HEAD: run 1374 (push) y run 1375 (pull request), ambos success. Suite completa: **276/276 pruebas aprobadas, 0 fallos, 0 omitidas**; npm audit: **0 vulnerabilidades**; compilaciÃ³n CSS reproducible y sintaxis JS correcta.
- La diferencia de 0,88 EUR entre capturas no se ha corregido por cÃ³digo: se mantiene como discrepancia no reproducida, con la hipÃ³tesis de que las capturas comparadas no correspondÃ­an exactamente al mismo instante. No se debe declarar conciliada hasta comparar timestamps iguales.
- El deployment es Preview, no Production. No se ha fusionado el PR ni se ha modificado main. No se ha ejecutado SQL/migraciÃ³n en Neon ni se ha accedido a Trading 212.

## Guardas de API y divisa base del historial â€” 20-12-2026

- `api/snapshots.js` rechaza mÃ©todos HTTP distintos de GET/POST inmediatamente despuÃ©s de validar la sesiÃ³n de propietario y antes de cualquier consulta o DDL en Neon. La respuesta 405 incluye `Allow: GET, POST`. Se aÃ±ade una prueba que verifica que una peticiÃ³n PUT no provoca ninguna llamada a Neon.
- `api/t212.js` ya no sustituye una divisa base ausente o invÃ¡lida por EUR en `mapTransactions` ni `mapDividends`. Sin un cÃ³digo ISO de tres letras explÃ­cito, la conversiÃ³n queda pendiente y `baseCurrency` permanece null; tampoco se acepta `amountInEuro` como conversiÃ³n de cuenta cuando no se ha confirmado que la base sea EUR.
- Se aÃ±aden pruebas de regresiÃ³n para historial sin divisa base y para cÃ³digos de divisa invÃ¡lidos.
- HEAD de estas correcciones: `41afb6cec5957e5dedb2a77af135bdcfeba53a95`.
- GitHub Actions: run 1382 (push) y run 1383 (pull request), ambos completados con `success`. En el run 1383 finalizaron correctamente compilaciÃ³n CSS, verificaciÃ³n de reproducibilidad, auditorÃ­a de dependencias, sintaxis JavaScript y suite de pruebas.
- No se ha actualizado el Preview con estas correcciones posteriores al deployment documentado arriba. No se ha cambiado `main`, no se ha fusionado el PR, no se ha desplegado Production, no se ha ejecutado SQL en Neon ni se ha accedido a la cuenta Trading 212.


## Consistencia del resumen de cuenta y selecciÃ³n de divisa â€” 20-12-2026

- `api/portfolio-intelligence.js`: un resumen de cuenta no se clasifica como completo si falta el P&L no realizado. El valor explÃ­cito cero sigue siendo vÃ¡lido y se mantiene el fallback legacy `cash.ppl`.
- `api/cron-snapshots.js` y `api/portfolio-intelligence.js`: la divisa se selecciona ahora mediante validaciÃ³n individual de cada candidato. Un campo principal en blanco o invÃ¡lido ya no bloquea el fallback a `cash.currency`; una divisa principal vÃ¡lida conserva prioridad. No se introduce ningÃºn fallback implÃ­cito a EUR.
- Se amplÃ­a `tests/portfolio-intelligence-summary.test.js` para probar ambos mapeadores, valores primarios invÃ¡lidos (espacio y `EURO`), fallback a USD/GBP y precedencia de la divisa principal vÃ¡lida.
- Commits de la correcciÃ³n de P&L: `378ae30041b2afa5a77224bb22123e681e7e102e` y `5feb5da349b22fd67656777c29cda45d12d4db8c`. GitHub Actions runs 1388 (push) y 1389 (pull request): ambos `success`; **281/281 pruebas aprobadas**, 0 fallos.
- Commits de validaciÃ³n de divisa: `ed6c7c7b128fa5ddade75954705a0e5177323db6`, `57aef153959580455ec9d903a7aa641249bc717c` y `b619e628c41ea1a32d854a60d413397f8cb12979`.
- GitHub Actions runs 1392 (push) y 1393 (pull request): ambos `success`. Suite completa: **284/284 pruebas aprobadas, 0 fallos, 0 omitidas**; compilaciÃ³n Tailwind reproducible, auditorÃ­a de dependencias y comprobaciÃ³n de sintaxis JavaScript correctas.
- La revisiÃ³n de los mÃ³dulos de parser, composiciÃ³n, comparaciÃ³n, tendencia y persistencia de snapshots no ha identificado otra correcciÃ³n de cÃ³digo respaldada por evidencia que deba aÃ±adirse en esta tanda. Los datos no comparables continÃºan mostrÃ¡ndose como parciales/no disponibles; no se inventan conversiones histÃ³ricas.
- No se ha actualizado el Preview ni se ha accedido a Vercel/Neon/Trading 212 durante esta tanda. No se ha ejecutado la migraciÃ³n SQL, no se ha cambiado `main` y el PR #2 continÃºa abierto en borrador, sin fusionar.


## Ãšltimo refuerzo de integridad de divisas y datos opcionales â€” 20-12-2026

- Los tres mapeadores de resumen de cuenta (`api/t212.js`, `api/portfolio-intelligence.js` y `api/cron-snapshots.js`) eligen la primera divisa vÃ¡lida entre el campo principal y `cash.currency`. Un valor principal en blanco o invÃ¡lido ya no bloquea el fallback vÃ¡lido; si ambos son invÃ¡lidos, la divisa permanece null y el resumen parcial. No se presupone EUR.
- `api/t212.js`: los metadatos de divisa de dividendos se validan por separado. Un `tickerCurrency` invÃ¡lido no bloquea `instrument.currency` vÃ¡lido; un `grossCurrency` invÃ¡lido solo recurre a la divisa neta explÃ­cita cuando procede. La cantidad de un dividendo ausente permanece null, no se transforma en cero.
- Las ejecuciones histÃ³ricas no heredan la divisa de la cuenta cuando falta o es invÃ¡lida `walletImpact.currency`. El resumen de P&L por fills conserva divisa null en ese caso y la UI muestra Â«divisa no disponibleÂ», sin etiquetar el importe como EUR.
- `performance-summary.js`: el resumen de intereses sobre efectivo valida importe y divisa de forma independiente, puede recuperar un campo secundario vÃ¡lido cuando el principal estÃ¡ vacÃ­o/invalidado y no usa una divisa base de cuenta invÃ¡lida para sumar ingresos.
- `app.js`: se elimina la divisa EUR implÃ­cita como estado inicial de cuenta. Las conversiones histÃ³ricas requieren divisa de origen y divisa base explÃ­citas y vÃ¡lidas; sin ellas devuelven null. El mapa FX se inicializa solo con una divisa de cuenta vÃ¡lida; la valoraciÃ³n, el P&L diario y las exportaciones quedan no disponibles si no hay divisa base fiable. Los valores con sufijo `Eur` solo se reutilizan cuando la cuenta estÃ¡ expresamente denominada en EUR.
- La interfaz ya no muestra EUR/USD como divisa de cotizaciÃ³n inicial desconocida. El selector indica Â«Divisa â†’ cuentaÂ» y comienza en Â«â€”Â». Las etiquetas de snapshots y simulaciones no inventan EUR cuando la cuenta aÃºn no ha proporcionado una divisa.
- El service worker cambia a `aetherterm-v1.12.11-compiled-tailwind-static-assets-only` para invalidar el `app.js` y los recursos estÃ¡ticos anteriores. La polÃ­tica de no cachear documentos HTML protegidos ni rutas API se mantiene.
- Cobertura aÃ±adida para fallback de divisa en los tres resÃºmenes, divisa/importe ausentes en dividendos e intereses, fills sin divisa y controles de UI sin divisa base.
- HEAD de cÃ³digo y pruebas: `bb6db1cf22d525dfc285ca379c29f665946fe69f`. GitHub Actions runs 1460 (push) y 1461 (pull request): ambos `success`, con **296/296 pruebas aprobadas, 0 fallos**, `npm audit` con **0 vulnerabilidades**, CSS reproducible y sintaxis JavaScript correcta.
- No se ha actualizado el Preview, ni se ha accedido a Vercel, Neon o Trading 212 durante esta tanda. No se ha ejecutado la migraciÃ³n SQL, no se ha cambiado `main` y el PR #2 continÃºa abierto en borrador, sin fusionar.

## Cierre de la auditorÃ­a de cÃ³digo â€” 20-12-2026

- `app.js` deja la divisa base vacÃ­a hasta recibir un cÃ³digo vÃ¡lido de Trading 212. El mapa FX se construye solo con esa divisa explÃ­cita; si no estÃ¡ disponible, las valoraciones, el P&L diario y las conversiones quedan como no disponibles en vez de asumir EUR.
- `convertAmountToAccountCurrency` exige importe numÃ©rico presente, divisa de origen vÃ¡lida y divisa de cuenta vÃ¡lida. No convierte importes vacÃ­os como cero ni completa divisas desconocidas con la base de la cuenta o EUR.
- Las exportaciones de posiciones y dividendos se bloquean con un aviso claro si no se conoce la divisa base. Los importes con campos heredados `currentValueEur`/`valueEur` solo se tratan como valores de cuenta cuando la base confirmada es EUR.
- Los dividendos manuales usan la divisa de la posiciÃ³n si es vÃ¡lida; si no, recurren a la divisa vÃ¡lida de la cuenta. Si ninguna existe, guardan null.
- El control de cotizaciÃ³n arranca en Â«â€”Â» y la etiqueta indica Â«Divisa â†’ cuentaÂ». La polÃ­tica del service worker sigue excluyendo HTML protegido y APIs, con cachÃ© estÃ¡tica actualizada a `aetherterm-v1.12.11-compiled-tailwind-static-assets-only`.
- RevisiÃ³n funcional ampliada de cÃ³digo cerrada en el commit `3769c717366628002dab3675b0a48f374f1ee2dd`. AdemÃ¡s de la validaciÃ³n de base del commit anterior, se corrigiÃ³ `mapOrdersHistory` para conservar como `null` la cantidad, el precio y el importe neto ausentes en fills; las Ã³rdenes pendientes solo usan cantidad/precio de la orden, sin simular un fill. El diario de Ã³rdenes ya no presenta campos desconocidos como `0.00`, no infiere COMPRA/VENTA si falta la direcciÃ³n y exporta vacÃ­os en el CSV. Se aÃ±adieron pruebas para fills incompletos/Ã³rdenes pendientes.
- Se aÃ±adiÃ³ cobertura del contrato legacy de total de cuenta: si `summary.totalValue` es cero y `cash.total` contiene un valor positivo, los tres mapeadores (`api/t212.js`, `api/portfolio-intelligence.js` y `api/cron-snapshots.js`) priorizan el alias legacy positivo. No se modificÃ³ esa regla; se dejÃ³ fijada con una prueba de regresiÃ³n.
- GitHub Actions run 1468 (push) y run 1469 (pull request), commit `a24b29f6bd2e7e46dd6765c170574cf7f993fc14`: ambos `success`, **297/297 pruebas aprobadas**, 0 fallos, `npm audit` con 0 vulnerabilidades, CSS reproducible y sintaxis correcta. Runs 1470 (push) y 1471 (pull request), commit `3769c717366628002dab3675b0a48f374f1ee2dd`: ambos `success`, **298/298 pruebas aprobadas**, 0 fallos, `npm audit` con 0 vulnerabilidades, CSS reproducible y sintaxis correcta.
- No se ha actualizado el Preview ni se ha accedido a Vercel, Neon o Trading 212 durante esta tanda. No se ha ejecutado la migraciÃ³n SQL, no se ha cambiado `main`, no se ha fusionado el PR y no se ha desplegado Production.
- Pendiente fuera de cÃ³digo: revisiÃ³n del Preview actualizado, aplicaciÃ³n controlada de la migraciÃ³n Neon, conciliaciÃ³n de los 106 movimientos y comparaciÃ³n de las capturas que originaron la diferencia de 0,88 EUR. No se ha hecho ninguna de esas operaciones.

