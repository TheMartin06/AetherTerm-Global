# AetherTerm GLOBAL v1.13 — plan de atribución del rendimiento

**Estado:** documento de diseño y continuidad; no constituye una release ni autoriza cambios de producción.  
**Fecha de revisión:** 22 de diciembre de 2026.  
**Base publicada:** v1.12.0, merge commit `3dd4ded617622546baa9adb3e87b6ea07d43c4e4`.  
**Rama de trabajo v1.13:** `codex/v1-13-foundation-readme`.  
**PR de trabajo:** [#3 — incorporar ingresos por intereses comparables](https://github.com/TheMartin06/AetherTerm-Global/pull/3).

---

## 1. Objetivo de producto

La v1.13 debe permitir responder a una pregunta más útil que «¿cuánto vale mi cartera?»:

**¿De dónde procede el resultado de mi cartera, cuánto he aportado, qué parte corresponde a mercado, operaciones cerradas, dividendos, intereses y divisas, y con qué calidad se puede demostrar cada cifra?**

La meta inmediata no es añadir muchos indicadores ni construir una plataforma de brokers completa. Primero hay que crear una base financiera común, trazable y comprobable. La aplicación debe explicar las cifras y sus limitaciones, no ocultarlas tras un único porcentaje.

### Resultados que se persiguen

1. Separar capital aportado y retirado de la rentabilidad.
2. Conciliar P&L realizado y no realizado con los datos que devuelve Trading 212.
3. Distinguir dividendos brutos, retenciones y netos.
4. Incorporar intereses de efectivo e ingresos por préstamo de acciones cuando sean comparables y no estén duplicados en otra métrica.
5. Conservar la divisa original, la conversión usada y su procedencia.
6. Construir series de rendimiento basadas en snapshots válidos, sin tratar aportaciones como ganancias ni rellenar huecos con ceros.
7. Mostrar un estado de integridad: completo, parcial, no comparable o pendiente.

---

## 2. Estado de partida

### Base estable v1.12.0

- La release `v1.12.0` existe y apunta al merge commit indicado arriba.
- El PR #2 de v1.12 está fusionado.
- La migración de snapshots detallados se aplicó y verificó en Neon en el cierre de v1.12.
- La producción de v1.12 se publicó desde el merge commit documentado en la release.
- La v1.12 ya aporta historial de órdenes, dividendos y transacciones, snapshots agregados y detallados, comparación entre capturas y composición/concentración de cartera.

### Trabajo inicial v1.13

El PR #3 trabaja en:

- El resumen de ingresos por intereses sobre efectivo (`INTEREST_ON_FREE_CASH`).
- Los ingresos por préstamo de acciones (`LENDING_INTEREST`).
- Su inclusión en el rendimiento conocido solo cuando la cantidad se puede expresar en la divisa de cuenta.
- La presentación explícita de ingresos no convertidos o de historial incompleto.
- El ajuste de la documentación para que v1.12.0 figure como versión publicada.

La rama incorpora `lib/performance-ledger.js`, `xirr.js`, `lib/modified-dietz.js` y `lib/performance-attribution.js`, con pruebas dedicadas. El ledger es un **normalizador de solo lectura** de datos ya cargados. XIRR se ha extraído a un módulo compartido y ahora rechaza flujos no cero sin importe/fecha válida o posteriores a la valoración final; el orquestador admite una valoración terminal actual del broker para no utilizar un snapshot antiguo como valor final. Modified Dietz calcula intervalos y encadena periodos comparables, con ruptura ante huecos superiores al máximo configurado (2 días por defecto). La serie solo se considera apta cuando la paginación de snapshots del servidor confirma que no quedan páginas y la identidad de cuenta es estable. Cuando se facilita una valoración actual del broker, completa y en la misma divisa, el orquestador la añade en memoria como cierre del último intervalo Modified Dietz si su timestamp es posterior al último snapshot (o sustituye el registro del mismo instante); nunca modifica ni persiste el histórico. La interfaz solo acepta esa valoración en memoria si procede de una sincronización de cuenta de los últimos cinco minutos. Si falta o está caducada, no se fuerza una valoración actual; los flujos posteriores a la última captura bloquean XIRR/Modified Dietz en lugar de calcular con un saldo antiguo. La primera integración ya muestra XIRR desde el inicio y Modified Dietz para el periodo seleccionado en la vista de evolución, con estados independientes de calidad. Al cambiar el periodo, la vista invalida inmediatamente el cálculo Modified Dietz anterior y lo recalcula cuando termina la nueva paginación; la XIRR solo permanece disponible si la valoración terminal sigue dentro de su ventana de frescura. La atribución por componentes sigue separada: necesita órdenes y dividendos completos y mantiene visible cualquier dato incompleto, identidad no fiable o duplicado. Ninguno de estos módulos añade persistencia ni consulta Trading 212.

### Conciliación de movimientos de la cuenta Invest con extractos aportados

- Los extractos de actividad incluyen una sección «Cuenta Invest: transacciones y dividendos». En ella aparecen movimientos etiquetados como «Transferencia entre cuentas» con importes firmados; el signo permite distinguir efectivo que entra en Invest del que sale.
- Para una medición de la cuenta Invest, estas transferencias son internas al broker, pero cruzan el límite de la cuenta Invest. Por ello se incorporan al capital y a los flujos de XIRR/Modified Dietz, manteniéndolas separadas de los movimientos `DEPOSIT` y `WITHDRAW`. No se presentan como aportaciones bancarias.
- El ledger conserva el tipo, el importe original, el signo y la clasificación `internal_account_transfer`. El orquestador cuenta por separado `DEPOSIT/WITHDRAW` y `TRANSFER`, y solo mantiene el cálculo bloqueado cuando faltan importe, fecha, divisa/conversión o identidad verificable.
- Las filas «Cambio de divisa» son operaciones de conversión entre saldos en monedas distintas, no una aportación nueva a la cuenta. No se deben convertir en flujos de inversión externos ni volver a sumar sus dos patas como capital aportado.
- Las filas «Tasa de cambio de divisa» se conservan como costes. El extracto y la respuesta API no ofrecen una referencia común por fila para afirmar una conciliación uno a uno; no se resta una segunda vez un coste que ya esté incorporado al P&L del broker.
- El extracto de tarjeta explica que su financiación es Just-in-Time y que su resumen no incluye las transferencias hacia/desde Invest. Las compras aparecen también en la actividad de Invest; el extracto de tarjeta sirve como control de consistencia, no como una segunda fuente de flujos que deba importarse de nuevo.
- Los PDF contienen tipos, fechas, signos e importes, pero no proporcionan en todas las filas un identificador estable enlazable con `reference` de la API. No se emparejan filas por heurísticas de fecha/importe ni se presume que un movimiento con moneda extranjera tenga una conversión verificable.

### Última validación técnica y Preview (23-12-2026)

- GitHub Actions #1888, HEAD `1c980d282b487b57650619598837ff8eb91b9bd6`: **460/460 pruebas**, 0 fallos y 0 omitidas.
- `npm audit`: 0 vulnerabilidades; compilación Tailwind, reproducibilidad CSS y sintaxis JavaScript correctas.
- El bundle de la rama usa `app.js?v=1.13.20` y la caché `aetherterm-v1.13.20-history-bursts`.
- El cargador de historial recupera transacciones, dividendos y órdenes en paralelo; hace lotes de hasta seis páginas por endpoint, lee las cabeceras de rate-limit y espera al reset real. Si no recibe telemetría del cupo, se detiene tras la primera página y reintenta con margen conservador.
- La referencia oficial actual muestra 20 solicitudes por minuto para cada una de las rutas históricas revisadas; los límites se aplican por cuenta y no por API key/IP. La implementación no asume una cadencia fija: sigue el remanente/reset real comunicado por la API.
- La caché de historial completo dura 30 minutos. Las secciones incompletas mantienen el cursor y nunca se publican como completas.
- La carga en paralelo no infiere el cupo a partir de un temporizador local: cada ruta comprueba sus cabeceras de rate-limit y detiene su lote al agotarse el remanente comunicado. Dentro de cada sección, la paginación sigue siendo secuencial; el paralelismo solo separa las lecturas de las tres rutas.
- El ledger y la interfaz reconocen `TRANSFER` como una transferencia firmada que cruza el límite de la cuenta Invest: positiva si entra y negativa si sale. Se incluye en capital neto, XIRR y Modified Dietz, pero se presenta separada de `DEPOSIT/WITHDRAW`. Los tipos desconocidos siguen bloqueando la atribución.
- El gráfico de evolución separa muestras de Neon y de localStorage, informa de la cadencia mediana observada y escala el eje temporal con las marcas de tiempo reales.
- Si el primer snapshot disponible está demasiado lejos del inicio solicitado, la UI etiqueta la cifra como variación entre muestras y no como rendimiento completo del periodo.
- Modified Dietz exige una valoración inicial dentro de una tolerancia explícita de tres horas respecto al inicio solicitado. Un gráfico de 3M con solo unos días de datos queda como no comparable, en lugar de producir un falso rendimiento trimestral.
- Cuando no hay suficientes snapshots, el panel explica cuántos hay en Neon y cuántos en localStorage; las capturas locales sirven para el gráfico, pero no se mezclan en la rentabilidad persistida de Modified Dietz.
- XIRR exige el historial completo de flujos desde el inicio de la cuenta. Modified Dietz evalúa las incidencias de los movimientos que afectan al intervalo seleccionado: los movimientos fechados en o antes del snapshot inicial ya están incorporados en la valoración de apertura; las incidencias dentro del intervalo bloquean el resultado y un movimiento posterior a la última valoración impide usar un terminal obsoleto. La tarjeta antigua de rentabilidad absoluta también exige una valoración completa, reciente y en la divisa de cuenta; rechaza importes vacíos, booleanos, timestamps futuros y saldos caducados, pero conserva un saldo cero real como válido.
- Los extractos locales aportados respaldan la interpretación del signo de «Transferencia entre cuentas» para Invest. No se han incorporado al repositorio ni se han copiado importes o filas privadas a fixtures.
- El extracto de tarjeta indica que usa financiación Just-in-Time y que su resumen no incluye las transferencias hacia/desde Invest. Las compras que ya aparecen como movimientos de efectivo de Invest no se deben volver a importar desde el extracto de tarjeta.
- Las líneas de conversión y sus costes se mantienen distintas: `Cambio de divisa` representa movimiento entre monedas; `Tasa de cambio de divisa` es un coste. No se suman las patas de conversión como capital nuevo ni se vuelve a restar una comisión ya incorporada al P&L.
- Los PDF aportan tipo, fecha, signo e importe, pero no un identificador de referencia común con la API para todas las filas. No se han emparejado movimientos por fecha/importe ni se han inferido conversiones.
- El mapper conserva moneda e importe original y no utiliza `amountInEuro` de la transacción como conversión no documentada. El marcador de migración de caché permite reanudar una descarga interrumpida.
- El usuario ha revisado visualmente el Preview v1.13.20 el 23-12-2026. La captura confirma que las tres secciones del historial están descargadas y que los estados de conciliación/no comparabilidad se explican en la interfaz. Se observan 106 movimientos `DEPOSIT/WITHDRAW` sin importe válido o conversión histórica verificable a EUR; las 56 transferencias internas se identifican por separado y no como aportaciones bancarias. Modified Dietz informa de 0 snapshots de Neon y 3 muestras locales para el periodo mostrado. No aparece un error 429 ni un fallo de paginación en la captura. No se incluye una medición cronometrada de la carga, por lo que la mejora de velocidad no se cuantifica todavía.
- El Preview v1.13.20 está desplegado y `READY` en `aetherterm-global-preview.vercel.app`, desde el commit de código `c5d796e3c7a31c1f8f57308f16052245d5918ade`; el alias actualizado es exclusivamente el de Preview. La aplicación requiere iniciar sesión para acceder a la pantalla autenticada. Production, `main` y Neon no se han modificado.

### Evidencia pendiente para cerrar conciliación financiera

La [API de transacciones](https://docs.trading212.com/api/historical-events/transactions) documenta `amount` en la moneda de la transacción, `currency`, `dateTime`, `reference` y `type`; no documenta una tasa FX histórica por movimiento. Los extractos aportados permiten reconocer transferencias firmadas y separar conversiones de divisa de costes, pero sus tablas no proporcionan un identificador común para enlazar automáticamente todas las filas con la API. La [API de informes CSV](https://docs.trading212.com/api/historical-events/requestreport) permite solicitar un informe delimitado por fecha e incluir transacciones, órdenes, dividendos e intereses; se genera de forma asíncrona y el esquema de las columnas CSV se debe inspeccionar antes de implementar un importador.

Esta conciliación es una dependencia de **validación contable de los datos de esta cuenta**, no un fallo de descarga del historial ni una prueba de que el código de v1.13 esté incompleto. La v1.13 debe mantener los cálculos como «No comparable» mientras falte evidencia; no se debe forzar un total. Se puede cerrar la entrega técnica como una primera base de atribución con estas limitaciones declaradas. El CSV sigue siendo necesario antes de afirmar que el capital aportado y la rentabilidad real de esta cuenta están conciliados.

- Como siguiente comprobación de datos, solicitar desde Trading 212 un CSV anonimizado que cubra el periodo histórico disponible e incluya transacciones, órdenes, dividendos e intereses.
- Inspeccionar qué columnas trae realmente, en particular referencia/ID, tipo, fecha UTC, importe, moneda, importe convertido, tasa FX y notas. No asumir que todas existen antes de ver el archivo.
- Usar IDs y referencias originales para conciliar movimientos y costes. No emparejar solo por fecha e importe si falta identidad estable.
- Mantener las conversiones entre monedas separadas de los flujos de efectivo que cruzan el límite de Invest.
- No activar conversiones por FX spot ni estimaciones que no puedan enlazarse a un movimiento original.

### Lo que no debe confundirse

- Un test con fixtures sintéticos no equivale a una conciliación con la cuenta real.
- Un deployment READY no equivale a validación visual autenticada.
- Un valor de interés conocido no demuestra por sí solo que el P&L oficial no lo incluya ya.
- Una diferencia entre dos snapshots no es automáticamente rentabilidad: puede contener aportaciones, retiradas, compras, ventas, dividendos y efectos de divisa.

---

## 3. Principios contables y de datos

Estas reglas se consideran contratos del proyecto:

1. **Los datos desconocidos permanecen desconocidos.** No convertir `null`, cadena vacía o campo ausente en cero.
2. **Cada importe conserva moneda y fecha.** No sumar importes originales de monedas distintas.
3. **Nunca usar FX spot actual para revalorar movimientos históricos.**
4. **No convertir dos veces.** Si Trading 212 ya entrega un valor de posición en la moneda wallet/cuenta, no volver a convertirlo.
5. **No contar las operaciones internas como aportaciones externas.** Una compra o venta cambia la composición de la cartera; no es un depósito o retirada del inversor.
6. **No contar dos veces los ingresos.** Dividendos e intereses son componentes informativos; solo se suman al rendimiento total después de confirmar que no están ya incluidos en la cifra oficial usada.
7. **No confundir P&L con flujo de caja.** El ingreso de una venta no equivale al beneficio realizado de esa venta.
8. **No inferir signo, moneda ni tipo a partir del ticker o de una descripción libre.** Usar el tipo y los campos explícitos de la fuente.
9. **No inventar aperturas/cierres de posiciones desde capturas incompletas.**
10. **Clasificar el tipo del fill antes de atribuir P&L.** Solo `fill.type = TRADE` se considera ejecución de mercado para la conciliación del P&L realizado. Eventos como `STOCK_SPLIT` o `STOCK_DISTRIBUTION` se conservan como fills no comerciales; un tipo ausente o desconocido queda sin clasificar y bloquea la conciliación completa.
11. **Cada cifra agregada debe poder rastrearse hasta sus eventos y reglas de cálculo.**

---

## 4. Modelo de eventos financieros

### Fuentes actuales

| Fuente | Datos disponibles | Uso en el ledger |
|---|---|---|
| Transacciones T212 | Tipo, importe, moneda, fecha/hora, referencia y posible importe convertido | Depósitos, retiradas, comisiones, transferencias e ingresos por intereses |
| Órdenes / fills T212 | Identificador y tipo de fill, lado, ticker, cantidad, precio, impacto wallet, FX, impuestos y P&L realizado cuando existe | Distinguir ejecución de operaciones corporativas; solo los fills `TRADE` participan en la conciliación de P&L realizado; nunca son flujos externos |
| Dividendos T212 | Empresa/ticker, fecha de pago, neto, bruto, moneda, retención y conversión disponible | Ingreso por dividendo y detalle fiscal |
| Account summary T212 | Valor de cuenta, efectivo, invertido, P&L realizado y no realizado, moneda | Totales reportados por el broker y control de conciliación |
| Snapshots AetherTerm | Capturas agregadas y por instrumento con fecha y estado de calidad | Evolución histórica y cálculo de rendimiento ajustado por flujos |

### Contratos de la API de Trading 212 verificados

Consulta de documentación oficial realizada el 22 de diciembre de 2026:

- [Transacciones](https://docs.trading212.com/api/historical-events/transactions): `amount` está expresado en la moneda de la transacción; `currency` y `dateTime` deben conservarse; `reference` es su identificador. Los tipos documentados incluyen `WITHDRAW`, `DEPOSIT`, `FEE`, `TRANSFER`, `INTEREST_ON_FREE_CASH` y `LENDING_INTEREST`. Límite publicado en la referencia actual: **20 solicitudes por minuto**.
- [Órdenes históricas](https://docs.trading212.com/api/historical-events/orders_1): cada registro separa `order` y `fill`; el fill incluye `id`, `filledAt`, `quantity`, `price` y `walletImpact`, con `currency`, `fxRate`, `netValue` y `realisedProfitLoss`. El lado de la orden es `BUY` o `SELL`. Límite publicado en la referencia actual: **20 solicitudes por minuto**.
- [Dividendos pagados](https://docs.trading212.com/api/historical-events/dividends): `amount` y `currency` corresponden a la moneda primaria de la cuenta; `grossAmountPerShare` está en la moneda del instrumento y `amountInEuro` es un campo separado. Límite publicado en la referencia actual: **20 solicitudes por minuto**.
- Los tres endpoints usan paginación por cursor, con máximo de 50 registros por página. No asumir que una respuesta parcial contiene todo el historial.
- La documentación actual expone cabeceras `x-ratelimit-limit`, `x-ratelimit-period`, `x-ratelimit-remaining` y `x-ratelimit-reset`. Los límites se aplican por cuenta (no por clave ni IP), y las referencias actuales de transacciones, dividendos y órdenes muestran 20 solicitudes por minuto. El cargador no codifica ese límite como una cadencia fija: sigue el remanente y el instante de reset que devuelve cada respuesta.
- El cargador v1.13.20 agrupa hasta seis páginas por llamada del proxy, inspecciona el remanente/reset después de cada respuesta y conserva el cursor exacto al agotar el cupo. Si faltan cabeceras, se detiene tras una página y usa una espera conservadora de 60 segundos en vez de continuar a ciegas.
- Transacciones, dividendos y órdenes se recuperan en paralelo porque son tres endpoints con cuotas independientes; dentro de cada sección la paginación sigue siendo secuencial. El navegador coordina pestañas con Web Locks y guarda el cooldown por sección.
- La caché del historial completo pasa de 10 a 30 minutos para evitar volver a descargar miles de registros en cada visita. Los cursores y las filas parciales siguen persistidos en localStorage para reanudar descargas interrumpidas; una sección truncada no se etiqueta como completa.

Por tanto, el ledger conserva por separado la moneda de transacción, la moneda wallet y la moneda del instrumento cuando la fuente las distingue. No deriva moneda, sentido de flujo ni conversión a partir del ticker.

### Contrato canónico propuesto

Cada evento normalizado debe conservar, como mínimo:

- `id`: identidad interna compuesta por fuente e identificador de origen.
- `source` y `sourceId`: procedencia e identificador original.
- `sourceIdReliable`: indica si la fuente entregó una identidad estable o se usó un índice local.

En fills legacy sin `fill.id`, el mapper puede conservar una identidad sintética determinista basada en la orden y los campos de ejecución para evitar colapsar dos fills distintos. Esa identidad sirve para continuidad/deduplicación local, pero no se etiqueta como ID oficial del broker (`sourceIdReliable=false`) ni permite declarar completa la atribución por componentes. La fusión progresiva en el cliente también conserva cada fill con `sourceIdReliable=false`; no debe usar el ID sintético para deduplicar filas que solo parecen iguales. Solo un `fill.id` original del broker permite deduplicación fiable.
- `occurredAt`: fecha/hora normalizada, o `null` si falta o no es válida.
- `kind`: categoría financiera normalizada.
- `sourceType`: tipo original comunicado por Trading 212.
- `originalAmount` y `originalCurrency`.
- `accountAmount` y `accountCurrency`, solo cuando hay conversión explícita válida o la moneda ya coincide.
- `fxRate`, `fxSource` y, en la siguiente fase, `fxRateDate` y `fxMethod`.
- `dataStatus`: `complete` o `partial`.
- `conversionStatus`: `converted` o `missing`.
- Referencias adicionales: ticker, lado, cantidad, bruto, retención, neto, impacto de efectivo o P&L realizado, cuando existan.

El primer módulo implementado es intencionalmente conservador. Los eventos de transacción, dividendo y fill conservan los campos de su fuente; el resultado es una lista de hechos, no un total contable.

### Categorías

- `account_cash_inflow`: efectivo que entra en la cuenta medida, ya sea mediante `DEPOSIT` o una transferencia entrante.
- `account_cash_outflow`: efectivo que sale de la cuenta medida, ya sea mediante `WITHDRAW` o una transferencia saliente.
- `internal_account_transfer`: movimiento `TRANSFER` entre cuentas de Trading 212 que cruza el límite de la cuenta Invest.
- `trade_execution`: ejecución de compra o venta.
- `dividend_income`: dividendo.
- `cash_interest`: interés sobre efectivo.
- `securities_lending_income`: ingreso por préstamo de acciones.
- `fee`: comisión/coste identificado.
- `unclassified_transaction`: tipo no reconocido.

### Signos de los flujos de efectivo de la cuenta para XIRR

La convención se establece desde el punto de vista del inversor y del alcance de la cuenta Invest:

- Efectivo que entra en Invest (`DEPOSIT` o `TRANSFER` positivo): flujo negativo para XIRR.
- Efectivo que sale de Invest (`WITHDRAW` o `TRANSFER` negativo): flujo positivo para XIRR.
- Valor final de cartera: flujo positivo al final del periodo.
- Las conversiones entre monedas dentro de la misma cuenta no son aportaciones nuevas; sus patas no se suman como capital externo.

La normalización conserva el importe original tal y como llegó de la fuente. Los signos derivados para XIRR/Modified Dietz nunca sobrescriben el importe de origen.

Los fills no generan flujos de efectivo de cuenta. Los dividendos e intereses acreditados dentro de la cuenta tampoco se suman como flujos si el valor final ya conserva ese efectivo. Las salidas por tarjeta sí reducen el efectivo de Invest cuando están registradas como movimientos de salida en ese historial; no se importa además el extracto de tarjeta como una segunda salida.

---

## 5. Cómo separar los componentes del rendimiento

La interfaz debe distinguir conceptos que hoy pueden aparecer cerca unos de otros:

| Componente | Interpretación | Regla anti-duplicado |
|---|---|---|
| Capital neto aportado | Depósitos menos retiradas | No es beneficio ni rentabilidad |
| P&L realizado | Ganancias/pérdidas de posiciones cerradas reportadas por T212 | El subtotal de fills es conciliación, no sustituto automático |
| P&L no realizado | Resultado de posiciones que continúan abiertas | No sumar de nuevo su efecto de valoración |
| Dividendos brutos | Ingreso antes de retenciones | No sumar además el neto como si fueran dos ingresos |
| Retenciones | Impuesto retenido sobre dividendos | Mostrar por separado; no tratarlo como una segunda pérdida de mercado |
| Dividendos netos | Cantidad efectivamente abonada | Solo sumar una vez al rendimiento conocido |
| Interés sobre efectivo | Ingreso por efectivo no invertido | Confirmar que no está incluido ya en otra métrica de T212 |
| Préstamo de acciones | Ingreso por lending | Igual control de duplicidad que los intereses de efectivo |
| Comisiones | Costes identificados por el broker | Comprobar si ya están descontados del P&L informado |
| Efecto FX | Efecto de la moneda en la valoración | No sumarlo de nuevo si ya forma parte del P&L total del broker |
| Cambio de precio | Variación de mercado de las posiciones | No atribuir automáticamente toda variación entre snapshots al precio |

No se debe construir un total sumando todas las filas de esta tabla sin antes definir qué cifra es una fuente primaria y qué cifra es solo una explicación de esa fuente.

### Gate específico de intereses

El PR #3 añade ingresos comparables al rendimiento conocido. La documentación oficial consultada el 22 de diciembre de 2026 define `investments.realizedProfitLoss` como el P&L realizado histórico de las operaciones ejecutadas y enumera `INTEREST_ON_FREE_CASH` y `LENDING_INTEREST` como tipos distintos en el endpoint de transacciones. Esto respalda tratarlos como fuentes separadas, no como parte del P&L de operaciones, pero la documentación no contiene una declaración explícita de conciliación entre ambos endpoints.

Fuentes oficiales:
- [Account summary — `investments.realizedProfitLoss`](https://docs.trading212.com/api/accounts/getaccountsummary).
- [Historical transactions — tipos de transacción](https://docs.trading212.com/api/historical-events/transactions).

Antes de etiquetar el agregado como rendimiento total definitivo, aún hay que cotejar una muestra/exportación real autorizada y revisar dividendos, comisiones y ajustes. Por eso, el total combinado conserva el valor calculado, pero permanece marcado como parcial cuando hay dividendos o intereses incluidos y no se ha demostrado que no estén ya dentro del P&L del broker. Si el historial está completo y no existe ningún ingreso de esos tipos, el gate anti-duplicidad no bloquea por sí solo el total. La conciliación solo podrá habilitarse con evidencia real y comparable, nunca por asumir que los endpoints son independientes.

---

### Clasificación de transacciones

El endpoint histórico de transacciones documenta los tipos `DEPOSIT`, `WITHDRAW`, `FEE`, `TRANSFER`, `INTEREST_ON_FREE_CASH` y `LENDING_INTEREST`.

- `DEPOSIT` y `WITHDRAW`: movimientos de efectivo que entran o salen de la cuenta medida. Se conservan con importe original, divisa, conversión, fecha e identidad antes de usarlos como flujos.
- `TRANSFER`: transferencia entre cuentas de Trading 212. Para la vista Invest se clasifica como `internal_account_transfer`; el signo del importe determina si entra o sale de Invest. Se incluye como flujo de la cuenta Invest, pero no se etiqueta como depósito bancario.
- `INTEREST_ON_FREE_CASH` y `LENDING_INTEREST`: ingresos, sujetos a validación de moneda y a la comprobación anti-duplicidad con el P&L oficial.
- `FEE`: coste reconocido, pero la contribución al desglose sigue parcial hasta conciliarlo con los importes de P&L del broker. No se vuelve a restar automáticamente.
- Tipo ausente o no reconocido: se conserva como `unclassified_transaction` y bloquea la atribución completa.

### Clasificación de distribuciones

El endpoint de dividendos de Trading 212 puede devolver conceptos que no son dividendos ordinarios. El mapper conserva el `type` original; no infiere `DIVIDEND` cuando falta el campo:

- Tipos de ingreso reconocidos (por ejemplo, `ORDINARY`, `BONUS`, `PROPERTY_INCOME`, `INTEREST`, `DIVIDEND` y los componentes de ingresos/manufactured payments documentados): entran en la suma de ingresos solo si la conversión a moneda de cuenta es válida.
- Devoluciones de capital, desmembraciones y liquidaciones (`RETURN_OF_CAPITAL_*`, `DEMERGER*`, `INTERIM_LIQUIDATION*`): se conservan y se muestran separadas; no se suman a dividendos ni a rendimiento por ingresos. Si hay devoluciones de capital, el agregado conocido no se etiqueta como completo hasta conciliarlas con el P&L del broker, porque permanecen fuera de la suma de ingresos.
- Ajustes fiscales (`TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES`, `MULTIPLE_1042S_TAX_COMPONENTS` y sus variantes `_MANUFACTURED_PAYMENT`): se conservan por separado y no se tratan como ingreso.
- Tipos no reconocidos o ausentes: se conservan como `unclassified_distribution`, quedan fuera de ingresos/previsiones y marcan el desglose como parcial hasta clasificarlos.

La vista avanzada de dividendos calcula YTD, año anterior, TTM y previsiones solo con distribuciones clasificadas como ingreso. Muestra un aviso separado con el número e importe comparable en moneda de cuenta de devoluciones de capital y ajustes fiscales. No se descartan ni se mezclan con el rendimiento por ingresos. La clasificación desconocida o ausente no se rellena con una categoría por defecto.

### Clasificación de fills y conciliación de operaciones

`mapOrdersHistory` conserva el `fillEventType` original de Trading 212, el `walletImpact.fxRate` y los componentes de impuestos disponibles. El ledger clasifica de forma explícita:

- `TRADE`: ejecución de compra/venta. Puede aportar P&L realizado a la conciliación si la cantidad, moneda, timestamp y estado del historial son válidos.
- Tipos conocidos distintos de `TRADE` (`STOCK_SPLIT`, `STOCK_DISTRIBUTION`, `FOP`, `FOP_CORRECTION`, `CUSTOM_STOCK_DISTRIBUTION`, `EQUITY_RIGHTS`, `SCRIP_STOCK_DIVIDENDS`, `STOCK_DIVIDENDS`, `STOCK_ACQUISITION`, `CASH_AND_STOCK_ACQUISITION`, `SPIN_OFF`): se preservan como `non_trade_fill`; no se suman al P&L realizado de compraventa.
- Tipo ausente o desconocido: `unclassified_fill`; no se presume que sea una operación ordinaria y la conciliación se mantiene incompleta.

El desglose de impuestos se conserva como evidencia por fill, pero no se vuelve a restar del P&L hasta determinar si ya está incluido en `walletImpact.realisedProfitLoss`.

## 6. Conversión histórica de divisas

### Orden de preferencia

1. Conversión explícita del propio broker, cuando la fuente y la moneda base están identificadas.
2. Importe original cuando la moneda original coincide con la moneda de cuenta.
3. Si no existe ninguno de los anteriores, mantener el importe en origen y el convertido como `null`.

Para dividendos históricos, `amount` y `currency` son el importe y la divisa primaria de la cuenta según el contrato de Trading 212. `amountInEuro` se conserva en bruto para auditoría, pero no se trata como tasa de cambio ni como valor de cuenta alternativo: el endpoint no proporciona junto a ese campo una tasa FX y su interpretación no debe desplazar el importe autoritativo. El rendimiento en moneda de cuenta solo suma pagos cuya `currency` coincide con la divisa primaria. Si no coincide, se conservan como pendientes de conversión; no se utilizan FX actuales ni equivalentes implícitos. Los importes brutos en divisa del instrumento se mantienen separados y no se suman a netos de otra moneda.

No se utilizará el tipo de cambio actual para completar registros históricos.

### Evaluación de una referencia gratuita del BCE

Como línea técnica opcional, se puede evaluar el tipo de cambio de referencia diario del Banco Central Europeo:

- La API SDMX del portal de datos del BCE proporciona acceso programático a series estadísticas, incluidas las series diarias de tipos de cambio.  
  https://data.ecb.europa.eu/help/api/overview
- La serie diaria utiliza dimensiones de frecuencia, moneda, moneda de referencia y tipo de observación; el portal documenta consultas por periodo.  
  https://data.ecb.europa.eu/help/api/data
- El BCE publica sus referencias de moneda aproximadamente a las 16:00 CET, después de calcularlas alrededor de las 14:10 CET.  
  https://www.ecb.europa.eu/stats/pdf/exchange/Frameworkfortheeuroforeignexchangereferencerates.en.pdf

**Esto no es el tipo de cambio realmente ejecutado por Trading 212.** Si se aprueba su uso, debe etiquetarse como estimación de referencia, conservar fuente, fecha de tasa y método, y no reemplazar conversiones explícitas del broker.

Reglas que deben probarse antes de incorporarlo:

- No usar una tasa publicada después del evento como si hubiera estado disponible antes.
- No rellenar festivos o huecos sin documentar el último día de referencia y la antigüedad de la tasa.
- No convertir cuando falta la moneda de origen o la moneda de cuenta.
- No presentar estimaciones BCE al mismo nivel que conversiones ejecutadas por el broker.
- Si no hay serie para una moneda, mantener el importe sin convertir.

La integración del BCE no se considera aprobada ni implementada por este documento.

### Registros históricos pendientes

La v1.12 dejó identificada una discrepancia de 0,88 EUR entre referencias del periodo y movimientos sin conversión histórica explícita. Los recuentos que muestra ahora la interfaz pueden diferir porque el ledger clasifica tipos de evento y transferencias por separado. No deben cerrarse mediante FX spot actual ni mediante una diferencia calculada entre timestamps que no coincidan exactamente. La conciliación debe comparar las mismas fechas, horas, fuentes, monedas e identidades. El recuento de filas `FEE` no debe confundirse con el recuento histórico de flujos que falta convertir.

---

## 7. Métricas de rentabilidad y sus condiciones

### XIRR — rentabilidad ponderada por dinero

Mide la rentabilidad experimentada por el inversor teniendo en cuenta fechas e importes de aportaciones y retiradas.

- Utiliza movimientos de efectivo que cruzan el límite de la cuenta medida: `DEPOSIT`, `WITHDRAW` y transferencias `TRANSFER` con dirección firmada conocida.
- Convierte y fecha cada movimiento en la moneda de cuenta; una transferencia sin dirección, identidad o conversión verificable mantiene el cálculo no comparable.
- Añade el valor total final de la cartera como flujo terminal positivo.
- No incluye compras/ventas ni conversiones entre monedas dentro de la misma cuenta como aportaciones.
- No incluye dividendos/intereses abonados dentro de la cartera como flujos si ya forman parte del valor terminal.
- Si falta un movimiento de efectivo de la cuenta o su conversión, el resultado debe quedar como no disponible o explícitamente parcial; no calcular una XIRR definitiva con un historial truncado.
- Si los flujos tienen múltiples cambios de signo y puede haber múltiples raíces, no escoger una raíz arbitrariamente.

La función XIRR está extraída a `xirr.js` y la usa tanto la aplicación como el orquestador puro. La revisión de precisión debe mantener las pruebas de raíces múltiples, límites admitidos (-80 % y +200 %), flujos sin solución y flujos posteriores a la valoración terminal.

### TWR / Modified Dietz — rentabilidad ajustada por flujos

Los snapshots actuales son diarios y algunos días pueden faltar o ser parciales. La primera aproximación recomendable es Modified Dietz por intervalo:

\[
R = \frac{V_1 - V_0 - \sum CF_i}
{V_0 + \sum (w_i \cdot CF_i)}
\]

donde:

- \(V_0\): valor de cartera al inicio del intervalo.
- \(V_1\): valor de cartera al final.
- \(CF_i\): flujo hacia la cuenta medida, positivo para efectivo que entra (depósito o transferencia entrante) y negativo para efectivo que sale (retirada o transferencia saliente).
- \(w_i\): fracción del intervalo durante la que el flujo estuvo invertido.

Los intervalos solo se calculan cuando snapshots, flujos y moneda base son comparables. Los huecos en la serie no se interpolan. La primera vista ya lo etiqueta «Modified Dietz» y no como TWR exacto; se alimenta con snapshots agregados de cuenta y una valoración actual reciente cuando existe.

### Rendimiento absoluto

Se puede mostrar la diferencia entre valor actual y capital neto aportado, pero solo si ambos lados están completos, en la misma moneda y con el mismo alcance de cuenta. No es equivalente a XIRR ni a TWR.

---

## 8. Arquitectura de implementación por fases

### Fase A — Normalización y calidad de eventos

**Estado:** normalizador implementado, probado y usado por el orquestador de atribución integrado en la interfaz.

- Mantener `lib/performance-ledger.js` como función pura y de solo lectura; conserva importes originales y separa flujos desde la perspectiva del inversor y de la cartera.
- Completar pruebas de identificadores ausentes, fechas, signos, moneda, importes cero y negativos, conversiones explícitas y tipos desconocidos.
- Asegurar que un evento incompleto o sin timestamp no se convierta en flujo externo calculable.
- XIRR está extraída a `xirr.js`; rechaza importes/fechas inválidos y movimientos posteriores a la fecha de valoración final, y conserva la protección frente a múltiples raíces detectables.
- No persistir ni enviar eventos a servicios externos en esta fase.

### Fase B — Conciliación de fuentes

- Comparar el número y suma por tipo con la respuesta original de Trading 212.
- Reconciliar depósitos, retiradas, comisiones, dividendos e intereses por fecha y moneda.
- Conciliar P&L realizado oficial contra fills solo cuando el historial completo está disponible.
- Confirmar la inclusión/exclusión de intereses, dividendos y costes en el P&L que informa T212.
- Resolver o documentar los movimientos sin conversión histórica y la diferencia de 0,88 EUR con referencias de origen verificables.

### Fase C — Flujos externos y XIRR

**Estado:** integración inicial realizada en el panel de rendimiento; falta contrastar los resultados con una muestra/exportación real autorizada.

- `lib/performance-attribution.js` ya orquesta ledger, flujos externos, Modified Dietz y XIRR mediante inyección del calculador XIRR.
- Extraer movimientos de efectivo de la cuenta desde el ledger y exigir que la carga completa de transacciones esté confirmada.
- Clasificar `TRANSFER` firmado como transferencia interna entre cuentas de Trading 212 que cruza el límite de Invest; distinguirla de `DEPOSIT/WITHDRAW` y excluir las conversiones de divisa internas como nuevas aportaciones.
- Mantener tipos ausentes o desconocidos como `unclassified_transaction`; no presumir su efecto sobre el capital.
- No calcular una rentabilidad definitiva si un movimiento de efectivo carece de importe, fecha, moneda/conversión o identidad estable del broker; no deduplicar eventos por heurísticas que puedan borrar movimientos legítimos. El panel heredado aplica la misma protección: deduplica por ID estable, excluye movimientos duplicados del subtotal y mantiene la TIR/capital en parcial si falta identidad; los movimientos de importe cero no alteran los flujos.
- Añadir conversión explícita o aprobada con procedencia.
- Utilizar el valor total actual del broker (efectivo + inversión), no únicamente posiciones abiertas. El orquestador admite `terminalValuation` para XIRR; si falta, usa el último snapshot y no retrocede a una captura antigua cuando la más reciente está parcial.
- Mostrar claramente moneda base, fecha final, intervalo, número de flujos y estado de integridad.

### Fase D — Modified Dietz y serie histórica

**Estado:** calculador e integración inicial de interfaz realizados. El panel usa los snapshots agregados de la ventana seleccionada y una valoración viva reciente para cerrar el último intervalo cuando es válida.

- `lib/modified-dietz.js` calcula el retorno de un único intervalo con la fórmula Modified Dietz y encadena intervalos comparables mediante `buildModifiedDietzSeries`.
- Usa flujos desde la perspectiva de la cartera: aportaciones positivas y retiradas negativas; pondera por el tiempo restante hasta la valoración final.
- La serie asigna los flujos al intervalo `(inicio, fin]`: un flujo en el instante del snapshot inicial se considera ya reflejado en ese snapshot; un flujo en el instante final pertenece al intervalo que termina ahí. Así no se duplica un flujo en dos intervalos.
- Un intervalo no comparable rompe la cadena acumulada. Los segmentos siguientes pueden volver a calcularse, pero nunca se presenta un acumulado que cruce el hueco.
- Rechaza snapshots parciales, monedas diferentes, flujos no convertidos, fechas ausentes, historia incompleta y movimientos fuera del intervalo.
- `buildModifiedDietzSeries` usa 2 días como intervalo máximo predeterminado para snapshots diarios, configurable por el llamador. Un hueco superior rompe el segmento acumulado; no se interpola ni se enlaza el rendimiento a través de él.
- El orquestador no declara comparable una serie Modified Dietz si la paginación del historial de snapshots no está confirmada como completa. El cliente distingue explícitamente respuesta terminal (`hasMore=false`) de una respuesta sin metadatos o con páginas restantes, y exige identidad estable de cuenta.
- Validar los periodos 1D, 1W, 1M, 3M, 6M y 1Y con históricos reales completos antes de habilitar una lectura definitiva.
- No construir resultados a través de cambios de moneda base ni huecos largos.
- Permitir vistas mensual, anual y desde inicio solo cuando los intervalos correspondientes son válidos.
- Contrastar el resultado acumulado con XIRR; ambos pueden diferir legítimamente por ponderar el tiempo de forma distinta.

### Fase E — Atribución por componente y posición

- Exigir que el historial de transacciones, dividendos y órdenes esté completo antes de etiquetar la atribución por componentes como completa; una carga parcial de transacciones también puede ocultar intereses, comisiones o ajustes.
- Mantener la atribución por componentes en estado parcial mientras los dividendos o intereses no estén conciliados con su inclusión/exclusión en el P&L oficial; esto no invalida por sí solo XIRR o Modified Dietz, que no suman esos conceptos aparte.
- Desglosar contribución de P&L realizado y no realizado.
- Separar dividendos brutos, retenciones y netos. Las devoluciones de capital y los ajustes fiscales permanecen fuera del ingreso por dividendos y mantienen la atribución parcial hasta conciliar su efecto con el P&L y la base de coste del broker.
- Desglosar intereses de efectivo y lending. Los abonos se deduplican por ID de origen entre ambos tipos; los registros sin ID se conservan sin adivinar duplicados y se muestran como limitación de integridad.
- Mostrar comisiones y efecto de divisa con su procedencia.
- Atribuir variaciones por posición únicamente cuando las snapshots y unidades permiten distinguir cambios de cantidad de cambios de valoración.
- Evitar sumar como rendimiento componentes ya incluidos en el P&L total reportado.

### Fase F — Multiusuario y múltiples brokers

Es una línea de evolución posterior, no un requisito para cerrar la primera entrega de v1.13.

- Definir propietario, broker y cuenta como identidades independientes.
- Introducir una interfaz de adaptador de broker: resumen, posiciones, órdenes/fills, dividendos, transacciones y moneda base.
- Mantener Trading 212 como adaptador de referencia.
- Evaluar DEGIRO y Trade Republic solo con documentación oficial, permisos, disponibilidad real y costes verificados.
- No anunciar integración hasta tener un adaptador funcional, pruebas y aislamiento por cuenta.
- No almacenar credenciales en navegador, backups exportados o fixtures.

---

## 9. Persistencia y seguridad

La primera versión del ledger se calcula en memoria a partir de datos ya consultados, para validar contratos y resultados sin modificar Neon.

Una futura tabla persistente, si se demuestra necesaria, deberá tener:

- Identidad inequívoca de propietario, broker y cuenta.
- Clave de idempotencia basada en fuente e identificador externo.
- Restricción única que impida duplicar eventos reimportados.
- Importes originales inmutables.
- Campos de conversión separados y versionados.
- Estado parcial y procedencia por campo.
- Timestamps del evento, de importación y de actualización.
- Migración manual, revisión de backup y plan de compatibilidad.

No se ejecutará DDL ni se modificará la identidad actual de snapshots durante la fase inicial del ledger.

### Seguridad operativa

- No usar ni solicitar claves en texto dentro del repositorio o del chat.
- No usar datos de producción en fixtures.
- No realizar operaciones de compraventa.
- No añadir permisos de escritura al broker.
- No tocar `main`, no fusionar PR y no desplegar en Vercel como parte de pruebas automáticas de esta fase.
- No ejecutar migraciones Neon sin autorización expresa.

---

## 10. Criterios de aceptación para la primera entrega de v1.13

La primera entrega de rendimiento/ingresos no se considera lista hasta cumplir:

1. La suite completa de Node.js pasa; las pruebas cubren ledger, XIRR defensiva y Modified Dietz.
2. CI de push y pull request pasa en el SHA exacto que se revisará.
3. `npm audit` sin vulnerabilidades, sintaxis JS correcta y CSS reproducible.
4. No se convierte ningún importe histórico usando FX spot actual.
5. El ledger conserva el origen, fecha, cantidad y moneda de los eventos.
6. Los fills no se convierten en aportaciones/retiradas externas.
7. Los dividendos e intereses no se cuentan dos veces.
8. La XIRR no se presenta como definitiva con historial externo truncado o flujos sin convertir.
9. La atribución Modified Dietz respeta los huecos de snapshots.
10. README, plan, PR y código describen el mismo estado.

El merge, la release y el despliegue son decisiones posteriores e independientes.

---

## 11. Cierre propuesto de v1.13

**Recomendación técnica: candidata a cierre de alcance.** Se consideran completados el ledger de solo lectura, XIRR/Modified Dietz defensivos, la separación de transferencias Invest, los estados de integridad, el cargador histórico optimizado, la documentación y la batería de pruebas. La revisión manual de Preview confirma que las tres secciones descargan y que los cálculos no comparables no se disfrazan como rentabilidad.

Para la entrega técnica de v1.13 no queda una corrección de código conocida que deba bloquear el cierre. Quedan dos limitaciones de datos que deben declararse en las notas de versión:

1. Los 106 movimientos `DEPOSIT/WITHDRAW` sin importe o conversión histórica verificable mantienen el capital neto/XIRR como no comparable. Se necesita el CSV original de Trading 212 para investigar referencias y conversiones.
2. Modified Dietz no puede publicar el periodo mostrado porque no hay snapshots persistidos en Neon y solo existen tres muestras locales; hay que acumular cobertura histórica suficiente.

La diferencia anterior de 0,88 EUR sigue sin resolverse y no debe corregirse por aproximación. Si se aporta el CSV anonimizado, se podrá validar contablemente la cuenta y preparar una corrección de datos específica. Si no se aporta todavía, la aplicación seguirá indicando correctamente las limitaciones sin inventar cifras.

El merge del PR, la release de GitHub y cualquier despliegue a Production siguen siendo decisiones explícitas del propietario. El Preview ya está validado; no se debe tocar `main`, Production ni Neon como parte del cierre técnico.

**Conclusión:** v1.13 puede cerrarse como primera entrega de la infraestructura de atribución y de sus controles de integridad, no como certificación de que todos los importes históricos de esta cuenta estén conciliados. La siguiente versión debe centrarse en la visibilidad de los cuadrantes y en cubrir mejor los estados vacíos, parciales y no comparables.

## 12. Dirección de la siguiente versión: visibilidad de todos los cuadrantes

La revisión de Preview v1.13.20 confirma que la composición visual general es aceptable. La próxima evolución de interfaz (propuesta para v1.14, fuera del alcance de la release v1.13) debe evitar que un panel parezca «ciego» cuando en realidad no tiene datos, no está configurado o está bloqueado por integridad.

Cada cuadrante o tarjeta del dashboard debe adoptar un estado explícito y consistente:

- **Sin configurar:** el usuario aún no ha creado una alerta, regla o preferencia. Explicar la acción concreta para activarla.
- **Sin datos:** la fuente está disponible, pero no devuelve registros para el periodo/activo elegido.
- **Cargando:** indicar qué fuente o sección se está consultando y el progreso disponible.
- **Parcial:** hay datos, pero falta paginación, conversión, identidad o cobertura temporal.
- **Pendiente de conciliación:** los registros se han descargado, pero falta contrastarlos con otra fuente o confirmar su inclusión en el P&L.
- **No comparable:** se conoce el motivo matemático/contable por el que no puede publicarse una cifra.
- **Error:** mostrar el último error útil, la fuente afectada y si se conservaron los datos anteriores.

Para cada cuadrante financiero, la matriz de cobertura debe registrar: fuente, hora de última actualización, periodo cubierto, número de registros, divisa, estado de integridad, causa de ausencia y acción de recuperación disponible. No se deben rellenar estados desconocidos con ceros, ni presentar un panel vacío sin explicación.

La sección de alertas de precio no está rota en la captura: indica explícitamente que hay cero alertas configuradas y dirige a «Notas & Vigilancia». En cambio, XIRR y Modified Dietz muestran «No comparable» porque el historial real todavía tiene conversiones pendientes y el periodo seleccionado carece de snapshots históricos suficientes. La v1.14 debe hacer que esta diferencia sea visible de un vistazo, sin convertir un bloqueo correcto en una cifra inventada.

