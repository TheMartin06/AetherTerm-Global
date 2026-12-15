# AetherTerm-Global

Terminal financiera personal desplegada en Vercel con integración de **Trading 212**, cotizaciones de mercado, globo terráqueo 3D con **Three.js**, radar de noticias y **PWA**.

## Arquitectura y stack
- **Frontend:** HTML (`index.html`), estilos editoriales (`styles.css`) y lógica de cliente (`app.js`, `news.js`, `calc.js`), con `localStorage` como caché/compatibilidad y **Neon PostgreSQL** para persistencia de fotografías históricas de cartera (`portfolio_snapshots`).
- **Backend / Serverless:** funciones en Vercel (`/api/quote`, `/api/t212`, `/api/analyze`, `/api/resolve`, `/api/news`, `/api/snapshots`, `/api/cron-snapshots`).
- **Cálculo puro y tests:** `calc.js` (con soporte CommonJS y `window.AetherCalc`) y `calc.test.js` (`node --test`).
- **PWA:** `manifest.json` y `sw.js` con precarga resiliente (`Promise.allSettled`) en activos estáticos y exclusión de `/api/`.

## Variables de entorno y migración en Neon + Vercel
- **En Neon (PostgreSQL):** crea el proyecto y copia la cadena `DATABASE_URL`. Ejecuta el script SQL de migración en el editor SQL de Neon (o deja que `/api/snapshots` lo cree si no existe, aunque se recomienda aplicar la migración explícita antes del primer uso):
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

CREATE INDEX IF NOT EXISTS idx_portfolio_snapshots_account_captured
  ON portfolio_snapshots (account_id, captured_at DESC);
```
- **En Vercel → Settings → Environment Variables:**
  - `DATABASE_URL` (secreto, solo en servidor; nunca se envía al navegador).
  - `APP_TOKEN` (secreto recomendado para proteger escrituras/lecturas autenticadas en `/api/snapshots` y endpoints de servidor).
  - `CRON_SECRET` (secreto para autorizar las ejecuciones programadas hacia `/api/cron-snapshots`).
  - `T212_API_KEY`, `T212_API_SECRET` (opcional) y `T212_ENV` (`live` o `demo`) para las capturas automáticas en servidor sin navegador abierto.
- **Programación en Vercel Schedules (Plan Hobby):**
  - Configura programaciones hacia `/api/cron-snapshots` enviando `Authorization: Bearer <CRON_SECRET>`, con cadencia cada **15 minutos** entre semana en horario activo de mercado y cada **2 horas** en fin de semana, cuidando el cupo mensual incluido en Hobby y evitando ceros falsos o duplicados.

## Estado de versiones (`v1.11.0` — Fase 2 / F06–F07)
- Persistencia en Neon con aislamiento por `account_id`, autenticación estricta de escrituras en `/api/snapshots`, protección para que capturas parciales/erróneas no sobrescriban capturas completas del mismo tramo, paginación de consultas (`limit`/`offset`/`hasMore`) y compactación diaria de tramos antiguos.

## Fase 3 (`v1.11.0` — Bloque F11: Dividendos Avanzados)
- **F11.1 Calendario de dividendos:** muestra próximos pagos estimados a partir de cadencia histórica recurrente de posiciones activas y eventos añadidos manualmente (`localStorage`), diferenciando explícitamente entre *Confirmado*, *Anunciado*, *Estimación* y *Proyección propia*.
- **F11.2 Previsión de ingresos:** desglose diario, mensual, trimestral y anual con filtro por empresa, divisa y modo bruto/neto.
- **F11.3 Calculadora de reinversión:** simulación aislada de interés compuesto con aportaciones mensuales, crecimiento del dividendo, frecuencia de pago, porcentaje de reinversión, horizonte temporal y retención fiscal.
- **F11.4 Comparativa histórica:** cobros YTD vs. año anterior, variación interanual, media mensual, estimación para el resto del año y rentabilidad por dividendo sobre valor de cartera.

## Fase 4 (`v1.11.0` — Bloque F08: Rediseño Progresivo de Rendimiento)
- **F08.1 Capital & Realizado:** añade explicaciones breves de cada métrica y etiquetas de estado (*Completo*, *Parcial*, *Sin datos*) sin alterar los cálculos de integridad de la Fase 1.
- **F08.2 Dividendos:** consolida las pestañas y herramientas de comparativa, previsión, calendario y calculadora de reinversión.
- **F08.3 Divisa & Mercado:** clarifica la lectura de exposición por divisa y bolsa sobre el valor valorado de cartera sin inferir mercados o países sin base fiable.
- **F08.4 Diario Órdenes:** incorpora filtros en vivo por ticker, sentido (Compra/Venta) y estado con hora local de Madrid y sin modificar el significado original de los datos de Trading 212.

## Fase 5 (`v1.11.0` — Bloques F09 y F10: Tests y Seguridad/Estabilidad)
- **F09 Batería de pruebas (`calc.test.js`):** cubre normalización de divisas/GBX, cálculo de XIRR/TIR con flujos fechados, filtrado por periodo y compactación histórica, simulador de reinversión de dividendos y comprobaciones estructurales de seguridad/integridad (`node --test`).
- **F10 Seguridad y estabilidad:** validación estricta de entrada en `/api/snapshots`, comparación en tiempo constante (`timingSafeEqual`) para secretos de tareas programadas en `/api/cron-snapshots`, aislamiento por `account_id` y ausencia de secretos en respuestas o logs.

## Fase 6 (`v1.11.0` — Preparación y Validación de Lanzamiento)
- **Versión y caché:** cabecera y modal de versiones actualizados a `v1.11.0`, y caché del Service Worker actualizada a `aetherterm-v1.11.0-fase6-release`.
- **Checklist antes de pasar a producción (tras validar en Preview):**
  1. Verificar en Neon que la tabla `portfolio_snapshots` y su índice `(account_id, captured_at DESC)` existen y reciben capturas sin duplicados.
  2. Comprobar en Vercel que `DATABASE_URL`, `APP_TOKEN`, `CRON_SECRET`, `T212_API_KEY` y `T212_ENV` están configuradas únicamente en servidor y sin secretos expuestos en el cliente.
  3. Confirmar en Vercel Schedules las ejecuciones periódicas (cada 15 minutos entre semana en ventana activa y cada 2 horas en fin de semana) hacia `/api/cron-snapshots`.
  4. Ejecutar `node --test calc.test.js` y revisar escritorio y móvil tras recarga sin caché antes de solicitar autorización para producción.

## Cierre Integral y Auditoría Final (`v1.11.0`)
- **Integración y versión:** versión visible `v1.11.0` en interfaz y modal de versiones; caché del Service Worker en `aetherterm-v1.11.0-final`.
- **Calculadora de reinversión:** soporta horizontes de 1 a 100 años (verificado en 1, 10, 20, 30, 40, 50, 60 y 70 años), separando capital aportado, cartera con/sin reinversión, efectivo acumulado y diferenciando crecimiento de dividendo y revalorización.
- **Dividendos y conversiones:** control de escala/tipo de cambio en divisas extranjeras para evitar importes desproporcionados, separación de bruto/retención/neto y distinción explícita entre *Confirmado*, *Anunciado*, *Estimación* y *Proyección propia*.
- **Persistencia y seguridad en Neon/Vercel:** autenticación estricta en escrituras de `/api/snapshots` y tareas programadas `/api/cron-snapshots` (`timingSafeEqual`), aislamiento opaco por cuenta en servidor, protección para que snapshots parciales o con error no sobrescriban capturas completas y paginación con `limit`/`offset`/`hasMore`.
