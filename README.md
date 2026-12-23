# AetherTerm GLOBAL

Terminal web de análisis financiero y cartera. La versión publicada integra Trading 212, consulta de cotizaciones y noticias, vistas de dividendos y rendimiento, inteligencia de cartera, snapshots históricos y PWA.

## Estado

- **Versión publicada:** [v1.12.0](https://github.com/TheMartin06/AetherTerm-Global/releases/tag/v1.12.0)
- **Producción:** [aetherterm-global.vercel.app](https://aetherterm-global.vercel.app/)
- **Repositorio:** [TheMartin06/AetherTerm-Global](https://github.com/TheMartin06/AetherTerm-Global)
- **v1.13:** en desarrollo en [PR #3](https://github.com/TheMartin06/AetherTerm-Global/pull/3). La rama incorpora la atribución con XIRR y Modified Dietz, transferencias firmadas de la cuenta Invest y controles de integridad diferenciados para el historial completo y el periodo seleccionado, cobertura real de snapshots y cadencia observada, además de carga del historial en paralelo y por lotes que respeta el cupo documentado de Trading 212. La validación automática actual pasa **460/460 pruebas**; falta la revisión visual de la versión de la rama en Preview y la conciliación contable final con los registros originales. No está publicada ni desplegada en producción.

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

La migración `migrations/001_portfolio_position_snapshots.sql` crea las tablas `portfolio_position_snapshots` y `portfolio_position_snapshot_items`. En el cierre de v1.12 se verificaron las tablas y su índice en Neon; estaban vacías al inicializarse, como se esperaba.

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

## Dirección de v1.13

La línea propuesta en la planificación es explicar mejor el rendimiento a través del tiempo y preparar el producto para más usuarios y brokers. Antes de anunciar conectores o resultados financieros como completos, hay que definir el modelo de eventos, conciliarlo con los datos originales y verificar límites, permisos y aislamiento. DEGIRO y Trade Republic están en evaluación; no se anuncian como integraciones disponibles.

El alcance técnico y los criterios de aceptación están documentados en [V1_13_PERFORMANCE_ATTRIBUTION_PLAN.md](V1_13_PERFORMANCE_ATTRIBUTION_PLAN.md). La PR de trabajo permanece abierta y no está publicada.

