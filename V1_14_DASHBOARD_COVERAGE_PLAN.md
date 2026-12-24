# AetherTerm GLOBAL v1.14 — Cobertura de datos y estados de los paneles

**Estado:** planificación y auditoría inicial  
**Rama:** `feat/v1-14-dashboard-coverage`  
**Base:** release v1.13.0, `main` en `37f5f59349b79373490f399e3f028aa1b5613215`  
**Objetivo:** que ningún panel parezca vacío, roto o disponible cuando no hay datos suficientes. Cada bloque debe explicar qué sabe, de dónde procede, cuándo se actualizó, qué limitación tiene y qué puede hacer el usuario.

## 1. Principios de producto

1. **No inventar datos.** Un dato ausente nunca se sustituye por cero, un porcentaje estimado o un texto de éxito.
2. **Separar ausencia de error.** «No hay posiciones» no significa lo mismo que «no se ha podido consultar Trading 212».
3. **Separar estado de frescura.** Un panel puede contener datos válidos pero antiguos. La antigüedad se comunica sin borrar una lectura útil.
4. **Preservar la última lectura válida.** Un fallo de actualización no debe vaciar el panel ni ocultar la fecha de la última información disponible.
5. **Explicar el siguiente paso.** Cuando el usuario pueda actuar, la explicación debe indicar una acción concreta; no debe mostrar botones ficticios.
6. **Mantener el alcance actual.** Conservar mapa, velas, gráficos, diario, dividendos, alertas y análisis. v1.14 es una mejora de cobertura, coherencia y claridad, no una eliminación de funciones.
7. **Sin costes nuevos por defecto.** Reutilizar fuentes existentes y no introducir proveedores de pago para rellenar huecos.
8. **Aislar entornos.** Desarrollo en PR/Preview; ninguna migración Neon, escritura en Trading 212 ni despliegue Production sin una decisión explícita.

## 2. Auditoría inicial del dashboard

La inspección de `index.html`, `app.js`, `news.js` y los endpoints de snapshots identifica estas áreas:

| Área / cuadrante | Fuente principal | Comportamiento ya existente | Mejora v1.14 |
|---|---|---|---|
| Cartera / posiciones | Trading 212 | Mensaje inicial para conectar y mensaje de cuenta sin posiciones | Diferenciar sin configurar, cargando, cero posiciones confirmado, parcial y error; conservar última cartera |
| Rendimiento / capital | T212 histórico + resumen de cuenta | Banner global de integridad, estados de capital y rentabilidad | Añadir cobertura específica por métrica; no heredar el estado global a cifras que sí están disponibles |
| XIRR | Transacciones Invest + valoración terminal | Estado de cálculo y causas de integridad | Explicar cobertura desde el inicio de cuenta, divisa, valoración terminal y motivo concreto de no comparabilidad |
| Modified Dietz | Snapshots + flujos del periodo | Cobertura inicial y diagnósticos de flujos | Mostrar fechas cubiertas, origen Neon/Local, número de capturas y requisito que falta |
| Dividendos | Historial T212 + clasificación | Clasificación fiscal y conversiones pendientes | Separar «sin dividendos» de «historial no descargado»; exponer divisa, rango temporal y conversiones pendientes |
| Diario de órdenes | Órdenes/fills T212 | Estado compartido del historial | Mostrar cero órdenes confirmadas, descarga pendiente, historial parcial y errores de forma independiente |
| Divisa y mercado | Posiciones + metadatos/FX | Breakdown de composición | Diferenciar exposición cero real, metadatos no disponibles y valoración no comparable |
| Inteligencia de cartera | Endpoint `/api/portfolio-intelligence` | Mensajes de pendiente, parcial, diferencia, éxito y error | Normalizar estados, fuente, hora, número de posiciones y conservar última respuesta |
| Histórico diario por instrumento | Neon / `/api/position-snapshots` | Estado de carga, migración pendiente, capturas vacías, completas/parciales/erróneas | Diferenciar Neon no configurado, esquema pendiente, cero capturas, consulta fallida y captura seleccionada parcial |
| Evolución de cartera | Neon + localStorage | Origen por muestra, cobertura temporal y cadencia observada | Hacer visible cuándo el rango solo tiene muestras locales o no cubre el periodo |
| Alertas de precio | localStorage | «0 configuradas» y explicación de cómo crear una | Convertirlo en estado explícito «Sin configurar» y mostrar el activo y umbral cuando existan alertas |
| Horarios de mercado | Calendario/sesión local | Rejilla de mercados | Diferenciar mercado cerrado, festivo/desconocido y error del reloj; no inferir festivos no disponibles |
| Noticias / radar / globo | Proveedores de noticias y metadatos geográficos | Feed y distintivo de carga de cartografía | Separar sin titulares, filtrado sin resultados, proveedor caído, ubicación desconocida y cartografía aún cargando |
| Gemini / análisis IA | Gemini y caché de sesión | Errores/ausencia de clave en avisos parciales | Distinguir servicio no configurado, análisis no solicitado, caché antigua, cuota/error y resultado actualizado |
| Copias / exportación | Navegador | Estado de exportación y restauración | Explicar cuándo no hay datos exportables y qué incluye cada copia |

**Hallazgos de diseño relevantes:**

- La app ya dispone de lógica útil en `renderIntegrityIndicator`, `renderPortfolioIntelligence`, `renderPositionSnapshotHistory` y `renderSnapshotsAndEvolutionChart`. No se debe reemplazar ni duplicar esa lógica financiera.
- `renderPortfolioSectionCards` recibe un array vacío y lo presenta como cuenta sin posiciones; el estado de conexión debe conocerse antes para que un array vacío por defecto no se confunda con un cero confirmado.
- El banner de integridad de Rendimiento cubre varias subsecciones. v1.14 debe añadir estados por cuadrante sin hacer que una incidencia de XIRR inutilice, por ejemplo, el diario de órdenes.
- Los módulos históricos ya distinguen `complete`, `partial` y `error` en snapshots; hay que mapearlos a una presentación uniforme sin borrar los motivos originales.
- En la evolución se mezclan intencionadamente fuentes para el gráfico, pero no para calcular Modified Dietz. La UI debe seguir declarando esa diferencia.

## Estado de implementación — 24-12-2026

**PR #5:** [feat(v1.14): cobertura de datos y estados coherentes en los cuadrantes](https://github.com/TheMartin06/AetherTerm-Global/pull/5) · Draft, abierta, sin merge.

- **F0 — contrato común:** implementado en `lib/dashboard-coverage.js`. Los nueve estados canónicos están cubiertos por pruebas, junto con prioridad de estados, etiquetas en español, recuentos, divisas, fuentes, periodos y frescura separada.
- **F1 — Cartera e Inteligencia:** la cuadrícula de posiciones distingue sin consultar, cargando, cero posiciones confirmado, parcial por valoración incompleta, divisa no comparable y error. Los fallos conservan la última cartera válida. Inteligencia distingue diferencias de conciliación, cero posiciones, resultado completo, análisis parcial/no comparable, carga, límites temporales y errores de refresco conservando la lectura previa.
- **Histórico de posiciones:** diferencia sin capturas, Neon no configurado, esquema/migración manual pendiente, carga, captura completa/parcial/errónea y error de lectura. No se ejecutan migraciones.
- **Vigilancia y Evolución:** cero alertas queda etiquetado como «Sin configurar» y no como fallo; alertas sin cotización actual generan un estado parcial. Evolución identifica cobertura por periodo, origen Neon/Local y recuento.
- **F2 — Rendimiento, primera integración:** estados independientes para Capital & Realizado, Dividendos, Divisa & Mercado y Diario de Órdenes. XIRR y Modified Dietz exponen además su estado canónico en las etiquetas existentes. Las incidencias de una sección no se etiquetan como error de otra sección; la integridad global continúa disponible como resumen.
- **Contrato de frescura:** si una fuente no define un umbral de antigüedad, su frescura queda como desconocida, no se declara fresca por defecto.
- **Activos modificados:** módulo común, adaptador de navegador, service worker, app, HTML y pruebas UI/contrato; sin cambios en fórmulas financieras ni contratos de Trading 212.
- **GitHub Actions #1903**, HEAD `13d52023922bad54e773e2148b79d3382aa190ad`: **481/481 pruebas**, 0 fallos y 0 omitidas. `npm audit`: 0 vulnerabilidades; CSS reproducible y sintaxis JavaScript correctos.
- El CSS reproducible se conserva reutilizando utilidades Tailwind ya existentes; la fase no introduce un rebuild visual ni una dependencia nueva.
- Production sigue en v1.13.0. No se ha desplegado Preview/Production, no hay cambios de Neon y no se han realizado operaciones de escritura en Trading 212.

**Siguiente foco:** revisar métricas individuales dentro de Capital & Realizado (capital neto, P&L, dividendos, intereses y FX); después Noticias, Gemini, cartografía, horarios y revisión de escritorio. Mantener el PR en Draft hasta que la integración y revisión de escritorio estén completas.

## 3. Contrato común de cobertura

Cada bloque deberá poder describir, cuando sea relevante:

- `id`: identificador estable del cuadrante.
- `status`: estado de disponibilidad.
- `source`: fuente real (por ejemplo, Trading 212, Neon, almacenamiento local, proveedor de noticias o Gemini).
- `updatedAt`: última lectura válida, no la hora de render.
- `period`: rango temporal cubierto o solicitado.
- `recordCount`: número de registros recibidos; cero solo cuando el origen haya confirmado un resultado vacío.
- `currency`: divisa válida de la valoración cuando aplique.
- `reason`: causa concreta de ausencia, parcialidad o no comparabilidad.
- `nextStep`: acción humana viable; vacío cuando el usuario no pueda resolverlo desde la UI.
- `hasUsableData`: permite mantener la última lectura aunque la actualización haya fallado.
- `freshness`: frescura independiente del estado (fresca, antigua o desconocida).

### Estados canónicos

| Estado | Significado |
|---|---|
| `not_loaded` | No se ha consultado todavía. |
| `not_configured` | Falta una integración o configuración necesaria. |
| `loading` | Consulta en curso; puede conservar datos anteriores. |
| `no_data` | Consulta correcta y completa, pero el resultado está vacío para ese ámbito. |
| `partial` | Hay datos, pero falta paginación, campos, conversión, identidad o cobertura. |
| `reconciliation_pending` | Los registros están cargados, pero falta conciliación con otra fuente o P&L. |
| `not_comparable` | Hay datos, pero no cumplen los requisitos matemáticos/contables para publicar la métrica. |
| `error` | La consulta falló. Si existe una lectura anterior, se conserva y se fecha. |
| `ready` | Datos disponibles, completos, comparables y dentro de la frescura definida para ese bloque. |

La frescura no es un décimo estado: se presenta aparte. Así, una lectura puede estar «Parcial · antigua» o «Actualizada · no comparable» sin mezclar conceptos.

### Reglas de prioridad

1. Configuración ausente -> `not_configured`.
2. Sin consulta inicial -> `not_loaded`.
3. Consulta en curso -> `loading`, conservando `hasUsableData` y `updatedAt`.
4. Error de la consulta -> `error`, conservando la última lectura utilizable.
5. Conciliación necesaria -> `reconciliation_pending`.
6. Requisitos de cálculo incumplidos -> `not_comparable`.
7. Resultado vacío confirmado -> `no_data`.
8. Datos con cobertura incompleta -> `partial`.
9. Datos completos y comparables -> `ready`.

Los adaptadores de cada fuente pueden especificar un estado explícito cuando la prioridad genérica no represente el contrato de esa API. Nunca se deducirá `no_data` de un array inicial vacío sin confirmar que la consulta terminó correctamente.

## 4. Fases propuestas

### F0 — Inventario y contrato común
- Completar la matriz de fuentes, tiempos de actualización, periodos y campos que necesita cada panel.
- Añadir módulo puro y testeable de normalización de estados y metadatos.
- Documentar las reglas de prioridad y los estados válidos.
- No tocar cálculos financieros ni contratos de API.

### F1 — Cartera e Inteligencia
- Estados de conexión y posiciones confirmadas.
- Inteligencia: sin consultar, cargando, sin posiciones, parcial, diferencia de conciliación, no comparable, error con caché anterior y actualizado.
- Métricas que no se puedan calcular se muestran como no disponibles con causa concreta, no como ceros.

### F2 — Rendimiento y sus subcuadrantes
- Estado independiente para capital neto, rentabilidad absoluta, P&L, dividendos, intereses, FX, XIRR y Modified Dietz.
- Conservar el banner global, pero no propagar automáticamente una incidencia a todos los bloques.
- Exponer el rango de cobertura y la última valoración utilizada en XIRR/Modified Dietz.

### F3 — Histórico, dividendos, órdenes y snapshots
- Diferenciar cero registros confirmado de historial no consultado/parcial.
- Mostrar origen, periodo, recuento y actualización.
- Tratar esquema Neon pendiente como configuración/requisito, nunca como error genérico ni como cero capturas.

### F4 — Vigilancia, noticias, radar y Gemini
- Estados separados para alertas locales, evolución, horarios, feed de noticias, cartografía y análisis Gemini.
- Distinguir ausencia de titulares de fallo del proveedor y filtro sin resultados.
- No rellenar ubicaciones ausentes con coordenadas inventadas.

### F5 — Consistencia y accesibilidad
- Revisión visual en escritorio (prioridad) y comportamiento responsive básico.
- Mensajes breves, coherentes, con fecha/hora local y acciones útiles.
- `role=status`, `aria-live` y contraste suficientes, sin que los anuncios repetitivos distraigan.
- Pruebas de estados normales, vacíos, antiguos, parciales, errores y datos anteriores conservados.

## 5. Criterios de aceptación

- Ningún cuadrante principal muestra únicamente guiones cuando se conoce por qué falta el dato.
- Cero real y ausencia de datos son estados diferentes.
- «Sin configurar», «sin consultar», «sin datos», «parcial», «no comparable» y «error» se distinguen en texto.
- Un fallo de refresco no borra una lectura anterior válida ni cambia su hora de actualización.
- Cada dato tiene una fuente identificable; cuando existan varias fuentes, se declaran separadas.
- Las métricas financieras mantienen exactamente sus reglas de integridad de v1.13.
- Ningún estado parcial o no comparable se presenta como «Listo».
- Los estados son independientes por cuadrante: una incidencia no bloquea secciones no relacionadas.
- Cobertura de tests para todos los estados y transiciones principales.
- CI, auditoría de dependencias, sintaxis y CSS reproducible en verde.
- Revisión manual en Preview antes de considerar una release.
- Sin migraciones, cambios de credenciales, Trading 212 de escritura o Production como parte del desarrollo ordinario.

## 6. Fuera de alcance de v1.14

- Nuevos brokers o proveedores de datos de pago.
- Cambios al cálculo de XIRR, Modified Dietz, divisa histórica o ledger salvo que una prueba detecte un defecto real.
- Migraciones Neon por anticipado.
- Rediseño integral del dashboard o eliminación de gráficos/funciones existentes.
- Alertas automáticas en servidor o nuevas escrituras en Trading 212.
- Publicación en Production sin autorización específica.

## 7. Decisiones pendientes de la revisión visual

La auditoría inicial es de código. La prioridad de escritorio y el conjunto de funciones a conservar están definidos, pero la jerarquía visual final de los cuadrantes se debe comprobar en Preview. No se debe reconstruir un diseño a partir de una captura antigua ni asumir que todos los huecos actuales son fallos: algunos son estados válidos sin configuración o sin datos.

**Siguiente foco técnico:** F0 + F1. Implementar el contrato puro, los tests y su primera integración en Cartera/Inteligencia; después ampliar a Rendimiento e Histórico.