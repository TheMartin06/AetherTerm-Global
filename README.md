# AetherTerm-Global

Terminal financiera personal desplegada en Vercel con integración de **Trading 212**, cotizaciones de mercado, globo terráqueo 3D con **Three.js**, radar de noticias y **PWA**.

## Arquitectura y stack
- **Frontend:** HTML, CSS (Tailwind CSS) y JavaScript en navegador, con `localStorage` por dispositivo para credenciales y ajustes de interfaz.
- **Backend / Serverless:** funciones en Vercel (`/api/quote`, `/api/t212`, `/api/analyze`, `/api/resolve`).
- **Cálculo puro y tests:** `calc.js` (con soporte CommonJS y `window.AetherCalc`) y `calc.test.js` (`node --test`).
- **PWA:** `manifest.json` y `sw.js` con estrategia *stale-while-revalidate* en activos estáticos y exclusión de `/api/`.

## Variables de entorno y `APP_TOKEN`
- **`APP_TOKEN` solo es obligatorio si usas claves del servidor** (por ejemplo, `GEMINI_API_KEY` o `T212_API_KEY` configuradas en Vercel) sin enviar una clave propia desde el navegador.
- Si `GEMINI_API_KEY` está configurada en Vercel y no defines `APP_TOKEN` (o no lo guardas en el modal de la interfaz cuando se solicita), `/api/analyze` puede devolver `401`.
- Las credenciales guardadas en el modal de la web (`localStorage`) son locales a cada navegador y dispositivo (no se sincronizan automáticamente entre ordenador y móvil).

## Iconos PWA pendientes (/icons)
Cuando quieras añadir los iconos definitivos de la aplicación, crea la carpeta `icons/` en la raíz con estos tres archivos PNG:
- `icons/icon-192.png` (`192x192`)
- `icons/icon-512.png` (`512x512`)
- `icons/icon-maskable-512.png` (`512x512` con margen de seguridad para recorte adaptativo)

## Estado de versiones y fases (`v1.8.0-beta.dev`)
- **Fase 1A:** unificación de `calc.js`, `calc.test.js` y manejo de `actualRiskEur`, `tpPrice`, `actualRewardEur` y `"Error de cálculo"` en `index.html`.
- **Fase 1B:** eliminación de `_t` en `/api/quote` y carga resiliente con `Promise.allSettled` en `sw.js`.
- **Fase 1C:** retirada temporal de iconos inexistentes en `manifest.json` y `sw.js` hasta crear `/icons`, junto con este `README.md`.
- **Siguientes fases:** corrección de la zona asiática en el globo 3D (Fase 2), amplitud visual y tono de interfaz (Fase 3), funciones extra en activos (Fase 4) y cierre + Release en GitHub (Fase 5).
