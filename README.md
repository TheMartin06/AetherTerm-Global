# AetherTerm GLOBAL

Terminal financiera personal, desplegada en Vercel, con integración de Trading 212, cotizaciones, cartera, dividendos, noticias, gráficos y PWA.

## Versión actual: v1.11.0

Publicada en producción el 17 de diciembre de 2026 tras fusionar la PR #1.

### Funcionalidad financiera
- Integración de Trading 212 Live/Demo con selección explícita de entorno; las credenciales se mantienen en el servidor.
- Cartera e historial con paginación progresiva, reanudación ante errores transitorios y tratamiento específico de HTTP 429.
- Calendario y previsión de dividendos con distinción entre importes brutos, retenciones y netos, y soporte mult divisa.
- Calculadora de reinversión de 1 a 70 años, con porcentaje de reinversión configurable, aportaciones, crecimiento del dividendo, revalorización del precio y retención fiscal.
- Métricas que conservan como desconocidos los datos financieros ausentes; no se sustituyen por cero.

### Seguridad e identidad
- Acceso de propietario mediante Auth0 y sesión de servidor con cookie HttpOnly, Secure y SameSite.
- Validación OIDC, PKCE, state, nonce, firma/JWKS, issuer, audience y correo autorizado.
- Claves de Gemini y Trading 212 exclusivamente en variables de entorno de servidor; nunca se envían ni guardan en el navegador.
- Trading 212 exige `T212_ENV=live` o `T212_ENV=demo`; no hay un valor predeterminado implícito.
- Snapshots con identidad estable por entorno y propietario cuando están configurados `SNAPSHOTS_ACCOUNT_ID` y `SNAPSHOTS_ACCOUNT_SALT`; identidad y buckets compartidos entre API y cron.
- Las respuestas privadas y las API financieras usan caché privada/no-store. El service worker almacena solo recursos estáticos, no documentos HTML protegidos ni respuestas API.
- Cabeceras de seguridad en Vercel. La CSP se mantiene en modo Report-Only para permitir revisar compatibilidad antes de activar bloqueo.

### Arquitectura
- Frontend: HTML, CSS y JavaScript sin framework, con estilos Tailwind compilados localmente.
- Funciones Node.js en Vercel para Auth0, Trading 212, cotizaciones, noticias, Gemini, snapshots y tareas programadas.
- Persistencia histórica en Neon PostgreSQL mediante `DATABASE_URL`.
- `vercel.json` configura las capturas programadas con zona horaria `Europe/Madrid`: cada 15 minutos entre semana y cada 2 horas durante el fin de semana. El endpoint `/api/cron-snapshots` exige `CRON_SECRET` o `SCHEDULE_SECRET`.

### Variables de entorno principales
- Auth0: `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_BASE_URL`, `AUTH0_ALLOWED_EMAIL` y `AUTH_SESSION_SECRET`.
- Trading 212: `T212_API_KEY`, `T212_API_SECRET` (cuando corresponda) y `T212_ENV`.
- Gemini: `GEMINI_API_KEY`.
- Snapshots: `DATABASE_URL`, `CRON_SECRET` o `SCHEDULE_SECRET`, `SNAPSHOTS_ACCOUNT_ID` y `SNAPSHOTS_ACCOUNT_SALT`.

Los valores secretos no deben copiarse a archivos del repositorio ni compartirse en el navegador.

### Validación del cierre v1.11.0
- Login Auth0 real comprobado en Preview y producción.
- Cartera Live de Trading 212 validada con 30 posiciones en Preview.
- Noticias reales cargadas correctamente.
- GitHub Actions en el head de la versión: **114 pruebas correctas, 0 fallidas**; sintaxis correcta, CSS reproducible y `npm audit` sin vulnerabilidades.
- Despliegue de producción Vercel: READY.

### Incidencia externa conocida: Gemini

Durante la validación final, Google Gemini devolvió HTTP 503 por alta demanda tanto en `gemini-3.5-flash-lite` como en `gemini-3.7-flash`. La aplicación distingue la clave configurada de la disponibilidad efectiva, limita los tiempos de espera y muestra el motivo del error. No se debe interpretar el 503 como prueba de clave inválida ni de cuota agotada; la generación de análisis queda pendiente de la recuperación del proveedor.

### Enlaces
- Producción: https://aetherterm-global.vercel.app/
- Repositorio: https://github.com/TheMartin06/AetherTerm-Global
- PR de estabilización v1.11: https://github.com/TheMartin06/AetherTerm-Global/pull/1

---

v1.11.0 · 17 de diciembre de 2026