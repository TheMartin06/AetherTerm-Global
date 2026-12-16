# AetherTerm-Global

Terminal financiera personal desplegada en Vercel con integración de **Trading 212**, cotizaciones de mercado, globo terráqueo 3D con **Three.js**, radar de noticias y **PWA**.

## Arquitectura de la versión `v1.11.0`
- **Frontend:** HTML (`index.html`), estilos editoriales (`styles.css`) y lógica de cliente (`app.js`, `news.js`, `calc.js`), con `localStorage` como caché/compatibilidad y **Neon PostgreSQL** para persistencia histórica de cartera (`portfolio_snapshots`).
- **Funciones Serverless en Vercel:** `/api/quote`, `/api/t212`, `/api/analyze`, `/api/resolve`, `/api/news`, `/api/snapshots` y `/api/cron-snapshots`.
- **Pruebas:** `calc.test.js` ejecutable mediante `node --test calc.test.js`.
- **PWA:** `manifest.json` y `sw.js` con caché `aetherterm-v1.11.0-release-verified`, precarga resiliente (`Promise.allSettled`) y exclusión de `/api/`.

## Seguridad, identidad de cuenta y persistencia en Neon
- **Identidad de cuenta unificada:** tanto el endpoint de consulta/escritura (`/api/snapshots`) como el proceso programado (`/api/cron-snapshots`) derivan el `account_id` mediante `deriveCanonicalAccountId` (hash SHA-256 salteado con secreto de servidor sobre entorno y clave), garantizando que navegador y automatización lean y escriban los mismos registros aislados sin permitir que el cliente elija libremente el identificador de otra cuenta.
- **Protección de tokens y secretos:** no se persiste `APP_TOKEN` ni credenciales privadas en `localStorage` ni en el navegador; las escrituras en `/api/snapshots` y ejecuciones en `/api/cron-snapshots` exigen autenticación en servidor con comparación en tiempo constante (`timingSafeEqual`).
- **Integridad de fotografías (`portfolio_snapshots`):** restricción `UNIQUE (account_id, bucket_at)`, soporte de cadencias `weekday_15m` (15 min entre semana), `intraday_30m` (30 min configurable) y `weekend_2h` (2 h en fin de semana), y regla estricta para que capturas parciales o con error nunca sobrescriban una captura completa del mismo tramo.

## Dividendos avanzados y calculadora de reinversión (`v1.11.0`)
- **Conversión y divisas:** normalización de importes a la divisa de la cuenta (incluyendo soporte de `GBX`/`GBp` a escala de libra y contraste frente al tipo de cambio disponible), separando importes brutos, retenciones e importes netos.
- **Calendario y previsión:** distingue entre *Confirmado*, *Anunciado*, *Estimación* y *Proyección propia*, conserva eventos manuales y desglosa estimaciones diaria, mensual, trimestral y anual con filtros por empresa, divisa y régimen bruto/neto.
- **Calculadora de reinversión:** simulación de 1 a 100 años que separa capital aportado, cartera con reinversión, cartera sin reinversión y efectivo acumulado, permitiendo configurar porcentaje de reinversión, crecimiento del dividendo y revalorización anual de la acción.

## Variables de entorno y programación en Vercel / Neon
- **Variables de entorno en servidor (Vercel):** `DATABASE_URL`, `APP_TOKEN` (o `SNAPSHOTS_WRITE_TOKEN` / `SNAPSHOTS_READ_TOKEN`), `CRON_SECRET` (o `SCHEDULE_SECRET`), `T212_API_KEY`, `T212_API_SECRET` (opcional), `T212_ENV` (`live` o `demo`) y `SNAPSHOT_CADENCE_MODE` (`weekday_15m` o `intraday_30m`).
- **Programación en Vercel Schedules:** requiere configurar en tu proyecto de Vercel las programaciones hacia `/api/cron-snapshots` enviando la cabecera `Authorization: Bearer <CRON_SECRET>`, respetando los límites del plan en uso.
