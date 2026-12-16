# Revisión de seguridad y plan de endurecimiento — AetherTerm GLOBAL v1.11

Estado: revisión activa. La integración inicial de Auth0 está añadida a esta rama, pero todavía no está configurada ni validada en Vercel Preview.

## Alcance y garantías de esta revisión

- Revisado sobre la rama `chatgpt/v1-11-stabilization`.
- No se han modificado `main`, la configuración de Vercel, Neon ni secretos.
- No se han probado credenciales reales de Gemini o Trading 212.
- No se debe considerar el despliegue actual como una aplicación con acceso privado hasta completar la autenticación y desplegarla en Preview para validación.

## Hallazgos confirmados

### S1. Credenciales almacenadas en el navegador

- `app.js` persiste la API Key de Gemini en `localStorage`.
- `app.js` persiste API Key y API Secret de Trading 212 en `localStorage`.
- `news.js` también lee la clave de Gemini del almacenamiento local.
- `news.js` conserva una lectura heredada de `aetherterm_app_token_v1`; `app.js` ya no guarda el token de aplicación y su getter devuelve una cadena vacía.

Riesgo: cualquier script que se ejecute en el mismo origen, incluido un script de terceros comprometido o una vulnerabilidad XSS, podría leer esos valores. Cambiar a `sessionStorage` no resolvería el problema.

### S2. Autorización de Gemini y Trading 212 no integrada con una sesión de usuario

- `api/analyze.js` permite usar la clave de servidor solo si recibe `x-app-token` coincidente con `APP_TOKEN`.
- `api/t212.js` aplica una comprobación equivalente cuando utiliza credenciales de servidor.
- Se ha añadido una sesión de propietario Auth0 en esta rama y se exige también dentro de las rutas API privadas.
- La migración de las credenciales de Gemini y Trading 212 al servidor sigue pendiente; hasta completarla, algunas rutas aún aceptan credenciales enviadas desde el navegador.

Riesgo: la configuración de una clave en Vercel, por sí sola, no crea un acceso privado ni una sesión de usuario. No se debe eliminar la comprobación de token ni abrir estas rutas para "hacer que funcionen".

### S3. Reglas de acceso de snapshots necesitan un modelo de identidad único

- `api/snapshots.js` admite varias vías de autorización para lectura/escritura.
- La identidad de cuenta se deriva actualmente de valores de credenciales/secretos de entorno.
- En GET existe una vía de lectura basada en la clave T212 enviada por el cliente cuando no hay token de lectura configurado; con token de lectura configurado, esa vía también se evalúa de forma distinta a la autenticación por token.

Riesgo/limitación: el diseño está ligado a la credencial de broker y no a una identidad de usuario autenticada. Antes de hacerlo multiusuario, la autorización debe comprobarse contra un identificador de usuario derivado de una sesión validada en servidor, nunca contra un identificador enviado libremente por el navegador.

### S4. Dependencias JavaScript de terceros

`index.html` carga scripts de terceros (incluidos Tailwind CDN, Three.js, TopoJSON y TradingView) en el contexto de la aplicación. La revisión inicial no encontró una política CSP aplicada desde el HTML.

Riesgo: scripts ejecutados en el mismo origen pueden acceder al almacenamiento web. Antes de activar CSP/SRI hay que inventariar scripts, estilos, conexiones y evaluar compatibilidad; aplicar una política restrictiva a ciegas puede romper gráficos y widgets.

### S5. Caché de la PWA

`sw.js` indica que no almacena respuestas de API y aplica una estrategia de caché a recursos estáticos. Debe mantenerse esta separación y probarse que endpoints autenticados nunca entren en caché, ni por el service worker ni por cabeceras HTTP.

## Arquitectura objetivo recomendada

1. **Acceso privado de un propietario inicialmente.** Usar un proveedor de identidad OIDC gestionado, con cuenta/invitación única, en lugar de implementar contraseñas y sesiones criptográficas propias.
2. **Sesión web segura.** El servidor valida la identidad y emite/acepta una cookie de sesión `HttpOnly`, `Secure`, `SameSite` y con expiración/revocación apropiadas. Las operaciones que cambian estado deben incluir protección CSRF y validación de origen.
3. **Autorización en servidor.** Cada endpoint privado valida sesión antes de leer credenciales o datos. El ID de usuario se obtiene de la identidad validada, nunca de un parámetro controlado por el cliente.
4. **Credenciales de integración.** Gemini y Trading 212 se mantienen en el servidor. Para Trading 212, decidir si las credenciales serán exclusivamente de servidor (propietario único) o se cifrarán por usuario en una futura versión multiusuario. Nunca devolverlas al navegador ni registrarlas en logs.
5. **Aislamiento de datos.** Añadir una clave estable de propietario/usuario a las tablas y consultas de Neon; todas las lecturas, escrituras, exportaciones y tareas programadas deben estar limitadas por esa identidad. Revisar la migración de snapshots antes de ejecutarla.
6. **Protección contra abuso.** Límites de peticiones, límites de tamaño, validación de entradas, errores sin secretos, y controles específicos en endpoints que consumen servicios de pago o datos privados.
7. **Defensa del frontend.** Revisar dependencias externas, reducir scripts de terceros, aplicar CSP y SRI cuando sea compatible, y mantener fuera de caché cualquier respuesta privada.

## Configuración y validación pendientes de Auth0

- Auth0 ha sido elegido y aprobado como proveedor OIDC para el acceso privado de propietario.
- Falta crear la aplicación Auth0 y registrar las URL exactas de callback y cierre de sesión para Preview y Producción.
- Confirmar configuración real de Neon y el esquema desplegado; no se ha consultado ni modificado la base de datos.
- Definir cómo se almacenará la credencial T212 de propietario en servidor y cómo se rotará/revocará.
- Diseñar migración de identidad de snapshots sin perder histórico ni mezclar cuentas.

## Orden de trabajo y criterios de aceptación

### Fase A — Identidad y sesión
- [x] Añadidos login/logout, callback OIDC, comprobación de sesión y middleware común en la rama.
- [x] Rechazo por defecto de rutas privadas sin sesión válida; las API privadas vuelven a validar la cookie en servidor.
- [x] Cookie de sesión HttpOnly/Secure/SameSite=Lax, duración de 8 horas; transacción OAuth de 10 minutos.
- [x] Flujo Authorization Code + PKCE, state, nonce y validación de firma RS256/JWKS, issuer, audience, expiración y correo verificado del propietario.
- [ ] Configurar Auth0/Vercel y validar login, logout, sesión ausente, inválida y caducada en Preview.

### Fase B — Integraciones
- Eliminar almacenamiento de claves Gemini/T212 en navegador.
- Eliminar la lectura heredada de tokens desde `localStorage`.
- Verificar que claves de servidor no se devuelven en respuestas, HTML, logs ni errores.
- Probar Gemini y T212 en Preview con credenciales configuradas solo en variables de entorno.

### Fase C — Neon y snapshots
- Migrar la identidad de cuenta al ID autenticado.
- Verificar aislamiento con dos identidades de prueba.
- Probar GET/POST/DELETE (si aplica), cron y fallos de base de datos.

### Fase D — Endurecimiento y regresión
- Revisar límites de uso, validación, CSP/SRI y service worker.
- Ejecutar pruebas automatizadas y pruebas manuales de regresión de cartera, dividendos, historial y exportaciones.

## Regla de despliegue

No añadir variables nuevas, ejecutar migraciones, modificar Neon/Vercel, fusionar el PR ni desplegar a producción hasta que el diseño esté cerrado, las pruebas estén preparadas y el usuario autorice expresamente los pasos operativos.


## Auditoría complementaria — 16 de diciembre de 2026

### Correcciones aplicadas en la rama de revisión

- Se eliminó de `news.js` la lectura y el envío del antiguo token de aplicación desde `localStorage`; además, se elimina del navegador cualquier copia residual de esa clave heredada.
- El historial progresivo de Trading 212 recibe ahora la divisa base real de la cuenta. Los campos `amountInEuro` solo se interpretan como importes en la divisa base cuando esta es EUR. En cuentas con otra divisa, los importes nativos se conservan y las conversiones que no pueden demostrarse quedan pendientes, en lugar de etiquetarse incorrectamente.
- `api/snapshots.js` envía cabeceras explícitas `private, no-store` y `Pragma: no-cache` para el histórico financiero.
- `api/t212.js` queda limitado a solicitudes GET, coherente con su función de lectura de la cuenta e historial.

### Pruebas añadidas y resultado

- Casos de dividendos y transacciones en cuentas EUR y USD, incluidos importes extranjeros sin conversión válida.
- Comprobación de que el histórico privado no se cachea.
- Comprobación de que el proxy de Trading 212 rechaza métodos distintos de GET.
- Comprobación de que el historial progresivo transmite la divisa de cuenta.
- GitHub Actions: 12 pruebas, 12 correctas, 0 fallidas en la última ejecución verificada (commit 68455dd).

### Riesgos que siguen abiertos

- La autenticación de propietario todavía no está implantada; la aplicación no debe considerarse privada solo por estar en una URL poco conocida.
- Las claves Gemini y Trading 212 todavía tienen rutas de uso/almacenamiento desde el navegador. La migración completa a credenciales de servidor depende de integrar primero una sesión segura.
- La identidad de snapshots sigue derivándose de credenciales/valores recibidos, no de una sesión autenticada. No habilitar multiusuario ni considerar terminado el aislamiento.
- No se ha probado la integración real con cuentas Trading 212 ni con una base Neon desplegada.
- No se ha activado ni probado la programación automática de snapshots en Vercel.


## Evaluación del proveedor de identidad — decisión aprobada

Se han comparado las opciones teniendo en cuenta que el frontend actual es HTML/JavaScript sin framework, las API son funciones Node.js de Vercel y la base de datos existente es Neon.

### Auth0 — opción recomendada para esta arquitectura

- El plan gratuito publicado incluye hasta 25.000 usuarios activos mensuales. El dominio propio de Auth0 requiere verificación de tarjeta, pero no es necesario contratar un dominio de autenticación personalizado: se puede usar el dominio estándar del tenant.
- Permite implementar un flujo OIDC Authorization Code en el servidor y mantener una sesión propia cifrada en cookie `HttpOnly; Secure; SameSite=Lax`, sin guardar tokens de identidad en `localStorage`.
- Encaja con las funciones Node.js ya usadas por el proyecto. La aplicación puede validar la identidad en servidor y permitir solo el identificador/correo del propietario.
- No requiere trasladar Neon ni los datos financieros a Auth0.

Referencias oficiales: [precios Auth0](https://auth0.com/pricing), [guía Auth0 para Node/Express](https://developer.auth0.com/resources/get-started/web-app/express), [validación OIDC de issuer, audience, firma, expiración y nonce](https://auth0.com/intro-to-iam/what-is-openid-connect-oidc).

### Supabase Auth — viable, pero no mi primera elección aquí

- El plan gratuito publica 50.000 usuarios activos mensuales.
- El flujo SSR usa cookies y PKCE, pero el paquete `@supabase/ssr` figura como beta y está orientado a integraciones SSR; el proyecto actual es una web estática con funciones serverless.
- Los proyectos gratuitos pueden pausarse tras una semana de inactividad. Añadiría otro proveedor/plataforma aunque Neon seguiría siendo la base de datos principal.

Referencias oficiales: [precios Supabase](https://supabase.com/pricing), [sesiones SSR en cookies](https://supabase.com/docs/guides/auth/server-side), [pausa de proyectos gratuitos](https://supabase.com/docs/guides/platform/billing-on-supabase).

### Clerk — descartado como primera opción por el requisito de cookie HttpOnly

- Su plan Hobby publica 50.000 usuarios retenidos mensuales.
- Sin embargo, la documentación de Clerk explica que la cookie `__session` no es HttpOnly porque su SDK cliente necesita leerla. Esto no encaja con el objetivo de reducir la exposición de la sesión a JavaScript/XSS.

Referencias oficiales: [precios Clerk](https://clerk.com/pricing), [modelo de cookie de sesión](https://clerk.com/docs/guides/how-clerk-works/overview).

### Diseño recomendado si se aprueba Auth0

1. Crear una aplicación Auth0 de tipo Web Application, usando el dominio estándar del tenant.
2. Implementar Authorization Code + PKCE, `state` y `nonce`, validación de firma/JWKS, issuer, audience y expiración.
3. Tras el callback, emitir una sesión propia cifrada y breve en cookie HttpOnly/Secure/SameSite; nunca persistir tokens de Auth0 en almacenamiento web.
4. Restringir el acceso al propietario mediante identidad verificada y correo verificado; denegar por defecto el resto.
5. Proteger tanto la página estática como las API privadas; mantener `/api/cron-snapshots` protegido exclusivamente por su secreto de tarea programada.
6. Aplicar protección CSRF/validación de Origin a operaciones que cambien datos.
7. Migrar Gemini y Trading 212 al servidor y retirar las claves del navegador solo después de comprobar el flujo completo en Preview.
8. Mantener Neon y migrar snapshots únicamente cuando se haya demostrado que la identidad autenticada coincide con la cuenta histórica correcta.

**Estado de la decisión:** Auth0 aprobado por el propietario el 16 de diciembre de 2026. La integración inicial está implementada en la rama de revisión; no se han creado cuentas, añadido variables ni modificado Vercel/Neon. Falta la configuración operativa y la validación en Preview.


### Endurecimiento adicional de endpoints públicos

- `api/quote.js`, `api/resolve.js` y `api/news.js` aceptan ahora únicamente GET.
- Se limitan las longitudes de símbolo/ticker, consulta de activo y consulta de noticias para evitar entradas desproporcionadas y llamadas externas innecesariamente grandes.
- Estas medidas no sustituyen un rate limit distribuido. Los endpoints públicos siguen necesitando límites de uso/abuso antes de abrir la aplicación a más usuarios.


### Compatibilidad de la protección con Vercel Hobby

- La documentación de Vercel confirma que Routing Middleware está disponible en todos los planes y puede usarse con cualquier framework, por lo que puede proteger el HTML estático y redirigir a login sin reescribir ahora toda la aplicación.
- La protección de despliegues de Vercel en Hobby cubre Preview y URLs de despliegue, pero no protege el dominio de producción. Por tanto, no sustituye al login de la aplicación.
- La sesión y autorización deben seguir validándose también dentro de las API privadas; no basta con ocultar la interfaz.

Referencias oficiales: [Routing Middleware](https://vercel.com/docs/routing-middleware), [Deployment Protection](https://vercel.com/docs/deployment-protection).


### Hallazgo crítico corregido: cursor de paginación Trading 212

La revisión detectó que el parámetro `cursor` de `/api/t212?section=history` podía llegar a la función que construye la URL de la siguiente página. La implementación anterior aceptaba URLs absolutas y enviaba las cabeceras autenticadas de Trading 212 a esa URL. Un cursor manipulado podía, por tanto, intentar desviar una petición autenticada a un servidor externo.

**Corrección aplicada en esta rama:**
- Se valida cada URL de paginación contra el origen HTTPS exacto del entorno Trading 212 seleccionado.
- El cursor solo puede continuar exactamente la misma ruta de historial que inició la petición (órdenes, dividendos o transacciones); no puede cambiar a otro endpoint de Trading 212.
- Se rechazan credenciales incrustadas en la URL y destinos externos.
- Las peticiones de paginación usan `redirect: "error"` para no seguir redirecciones.
- La validación se aplica tanto a la paginación progresiva como a la carga por lotes.

Se han añadido pruebas para URL válida, URL externa, URL con host parecido, ruta fuera del API, esquema no HTTPS y credenciales incrustadas. Esta corrección está en la rama del PR; no está en producción mientras el PR no se fusione.


## Integración inicial Auth0 — 16 de diciembre de 2026

### Cambios incorporados en la rama chatgpt/v1-11-stabilization

- lib/auth.js: configuración estricta, cookies firmadas, sesión de propietario, comprobación de origen en peticiones no GET, generación PKCE y validación criptográfica del ID token mediante JWKS.
- middleware.js: bloquea el acceso a la web y a las rutas API privadas si no hay sesión válida. Si la configuración de autenticación no está completa, responde con 503 y mantiene el acceso cerrado.
- api/auth/login.js, callback.js, logout.js y session.js: inicio/cierre de sesión, callback OIDC y consulta del estado de sesión.
- Las rutas privadas api/analyze.js, api/t212.js, api/snapshots.js, api/quote.js, api/resolve.js y api/news.js verifican la sesión también dentro de cada función.
- /api/cron-snapshots queda fuera del middleware de usuario porque es una tarea de servidor; conserva su comprobación independiente y obligatoria de CRON_SECRET/SCHEDULE_SECRET.
- Se ha añadido un control visible de «Cerrar sesión» en la cabecera.
- El service worker deja de guardar en caché el documento HTML principal, para evitar que la aplicación privada reaparezca desde una copia offline después de cerrar sesión.
- package.json fija @vercel/functions en la versión 3.13.0, usada por el middleware de Vercel.

### Variables que habrá que configurar más adelante

No se han creado ni modificado todavía. Se necesitarán estas variables de entorno:

| Variable | Finalidad |
|---|---|
| AUTH0_DOMAIN | Dominio estándar del tenant Auth0, sin https:// |
| AUTH0_CLIENT_ID | Identificador de la aplicación Auth0 |
| AUTH0_CLIENT_SECRET | Secreto de la aplicación Auth0 |
| AUTH0_BASE_URL | Origen HTTPS exacto de la aplicación en ese entorno |
| AUTH0_ALLOWED_EMAIL | Correo verificado autorizado como propietario |
| AUTH_SESSION_SECRET | Secreto aleatorio de al menos 32 caracteres para firmar las cookies |

En Auth0 se debe crear una aplicación de tipo Regular Web Application y mantener el método de autenticación del token endpoint en Post (client_secret_post), que es el método usado por el intercambio implementado. Habrá que permitir como callback la URL exacta de AUTH0_BASE_URL seguida de /api/auth/callback y como URL de cierre de sesión el origen exacto seguido de /. Preview y Producción necesitarán sus respectivos orígenes HTTPS exactos; no se debe usar una URL abierta con comodín sin una evaluación específica.

### Limitaciones y pruebas pendientes

- La integración todavía no está configurada con un tenant Auth0 real.
- No se ha probado el intercambio real de código con Auth0 ni el comportamiento de cookies en un navegador.
- Hasta añadir todas las variables requeridas, la web responderá 503 de forma deliberada; no es un error que deba resolverse abriendo las rutas.
- Las claves Gemini y Trading 212 aún no se han migrado por completo desde el navegador al servidor.
- La identidad de snapshots y la autorización de Neon aún deben migrarse a la identidad Auth0 antes de considerar terminado el aislamiento.
- El cierre de sesión elimina la cookie de servidor y redirige a Auth0; queda por validar también el comportamiento del service worker en navegadores instalados.
- GitHub Actions en el commit 560012a5adc31616e6a7526f011d907f307fd323: comprobación sintáctica de todos los archivos JavaScript y 20 pruebas correctas, 0 fallidas.
- Vercel confirma que el despliegue Preview de ese commit ha terminado correctamente; no se ha hecho una prueba manual de navegador ni se ha podido validar el login real porque Auth0 aún no está configurado.
- No se ha modificado Vercel, Neon, secretos, main ni producción.
