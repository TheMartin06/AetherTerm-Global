# AetherTerm-Global

Terminal financiera personal desplegada en Vercel con integración de **Trading 212**, cotizaciones de mercado, globo terráqueo 3D con **Three.js**, radar de noticias y **PWA**.

## Arquitectura y stack
- **Frontend:** HTML (`index.html`), estilos editoriales (`styles.css`) y lógica de cliente (`app.js`, `news.js`, `calc.js`), con `localStorage` por dispositivo para credenciales y ajustes de interfaz.
- **Backend / Serverless:** funciones en Vercel (`/api/quote`, `/api/t212`, `/api/analyze`, `/api/resolve`, `/api/news`).
- **Cálculo puro y tests:** `calc.js` (con soporte CommonJS y `window.AetherCalc`) y `calc.test.js` (`node --test`).
- **PWA:** `manifest.json` y `sw.js` con precarga resiliente (`Promise.allSettled`) en activos estáticos y exclusión de `/api/`.

## Variables de entorno y `APP_TOKEN`
- **`APP_TOKEN` solo es obligatorio si usas claves del servidor** (por ejemplo, `GEMINI_API_KEY` o `T212_API_KEY` configuradas en Vercel) sin enviar una clave propia desde el navegador.
- Si `GEMINI_API_KEY` está configurada en Vercel y no defines `APP_TOKEN` (o no lo guardas en el modal de la interfaz cuando se solicita), `/api/analyze` puede devolver `401`.
- Las credenciales guardadas en el modal de la web (`localStorage`) son locales a cada navegador y dispositivo (no se sincronizan automáticamente entre ordenador y móvil).

## Iconos PWA (/icons)
Se incluyen referencias en la interfaz y el *service worker* a los iconos en `icons/`:
- `icons/icon-192.png` (`192x192`)
- `icons/icon-512.png` (`512x512`)
- `icons/icon-maskable-512.png` (`512x512` con margen de seguridad para recorte adaptativo)

## Estado de versiones (`v1.10.0` — Fase A)
- **Fase A (Arreglos de base):**
  - Selector de capital `Libre / Total / Manual` en la calculadora de Trading 212.
  - Cálculo de variación diaria (`Hoy`) a partir del cierre previo diario (`prevClose`) y tipo de cambio válido a la divisa de cuenta.
  - Lista de exclusión de ruido (`NOISE_EXCLUSION_TERMS`) en noticias (`news.js` y `api/news.js`).
  - Referencias a iconos PWA y actualización de caché del *service worker* (`aetherterm-v1.10.0-fase-a`).
