# AetherTerm-Global

Terminal financiera personal desplegada en Vercel con integración de **Trading 212**, cotizaciones de mercado, globo terráqueo 3D con **Three.js**, radar de noticias y **PWA**.

## Arquitectura y stack
- **Frontend:** HTML (`index.html`), estilos editoriales (`styles.css`) y lógica de cliente (`app.js`, `news.js`, `calc.js`), con `localStorage` como caché/compatibilidad y **Neon PostgreSQL** para persistencia de fotografías históricas de cartera (`portfolio_snapshots`).
- **Backend / Serverless:** funciones en Vercel (`/api/quote`, `/api/t212`, `/api/analyze`, `/api/resolve`, `/api/news`, `/api/snapshots`, `/api/cron-snapshots`).
- **Cálculo puro y tests:** `calc.js` (con soporte CommonJS y `window.AetherCalc`) y `calc.test.js` (`node --test`).
- **PWA:** `manifest.json` y `sw.js` con precarga resiliente (`Promise.allSettled`) en activos estáticos y exclusión de `/api/`.

## Variables de entorno, Neon y Vercel Schedules (Plan Hobby)
- **`DATABASE_URL`** (en Vercel): cadena de conexión de **Neon PostgreSQL** (nunca se expone al navegador).
- **`T212_API_KEY`**, **`T212_API_SECRET`** (opcional), **`T212_ENV`** (`live` o `demo`) y **`CRON_SECRET`**: necesarias en Vercel para las ejecuciones programadas en servidor (`/api/cron-snapshots`).
- **`APP_TOKEN`**: protege endpoints de servidor cuando no se envía clave propia desde el navegador.
- **Cadencias y límites en plan gratuito (Vercel Hobby + Neon Free):**
  - En Vercel Hobby, los *Cron Jobs* clásicos se limitan a ejecución diaria, mientras que **Vercel Schedules** permite programaciones periódicas dentro de un cupo mensual incluido (5.000 ejecuciones/mes en beta pública).
  - Para cuidar el cupo y evitar escrituras vacías: entre semana se opera con cadencia de **15 minutos** en ventana horaria activa y en fin de semana cada **2 horas**, aplicando unicidad por `(account_id, bucket_at)`, sin fabricar ceros ante fallos/429 y compactando registros antiguos a resúmenes diarios.

## Modelo de datos en Neon (`portfolio_snapshots`)
```sql
CREATE TABLE IF NOT EXISTS portfolio_snapshots (
  id BIGSERIAL PRIMARY KEY,
  account_id TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL,
  bucket_at TIMESTAMPTZ NOT NULL,
  cadence_mode TEXT NOT NULL DEFAULT 'weekday_15m',
  base_currency TEXT NOT NULL DEFAULT 'EUR',
  portfolio_value NUMERIC(18, 4) NOT NULL,
  cash_balance NUMERIC(18, 4) NOT NULL DEFAULT 0,
  invested_value NUMERIC(18, 4) NOT NULL DEFAULT 0,
  unrealized_pnl NUMERIC(18, 4) NOT NULL DEFAULT 0,
  data_status TEXT NOT NULL DEFAULT 'complete',
  source TEXT NOT NULL DEFAULT 'schedule',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, bucket_at)
);
```

## Estado de versiones (`v1.11.0` — F01–F07)
- **F01–F05 (Integridad financiera):** paginación controlada con deduplicación y detección de historial truncado, separación de ingresos/retiradas con divisa base y marca de conversión pendiente, dividendos extranjeros con bruto/retención/neto, separación de P&L realizado/no realizado/FX con TIR/XIRR cuando hay fechas/flujos fiables e indicador de integridad.
- **F06–F07 (Evolución en Neon + Vercel Schedules):** endpoints `/api/snapshots` y `/api/cron-snapshots` con cadencia diferenciada (15 min entre semana, 2 h en fin de semana), unicidad por tramo, tolerancia a fallos sin ceros falsos, selectores `1D`, `1W`, `1M`, `3M`, `6M`, `1Y`, `TODO`, métricas de periodo/cierre previo/máx/mín y detección de huecos.
