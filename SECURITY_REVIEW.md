# Revisión de seguridad y plan de endurecimiento — AetherTerm GLOBAL v1.11

Estado: revisión activa. La integración inicial de Auth0 está añadida a esta rama, pero todavía no está configurada ni validada en Vercel Preview.

## Alcance y garantías de esta revisión

- Revisado sobre la rama `chatgpt/v1-11-stabilization`.
- No se han modificado `main`, la configuración de Vercel, Neon ni secretos.
- No se han probado credenciales reales de Gemini o Trading 212.
- No se debe considerar el despliegue actual como una aplicación con acceso privado hasta completar la autenticación y desplegarla en Preview para validación.

## Hallazgos confirmados

### S1. Credenciales almacenadas en el navegador

- Se han eliminado los accesos de ejecución a las claves Gemini y Trading 212 desde `localStorage`; `app.js` borra las claves heredadas que pudieran quedar guardadas en el navegador.
- `news.js` ya no lee ni utiliza claves Gemini locales ni llama directamente a Google desde el navegador.
- `news.js` conserva una lectura heredada de `aetherterm_app_token_v1`; `app.js` ya no guarda el token de aplicación y su getter devuelve una cadena vacía.

Riesgo: cualquier script que se ejecute en el mismo origen, incluido un script de terceros comprometido o una vulnerabilidad XSS, podría leer esos valores. Cambiar a `sessionStorage` no resolvería el problema.

### S2. Autorización de Gemini y Trading 212 no integrada con una sesión de usuario

- `api/analyze.js` utiliza exclusivamente `GEMINI_API_KEY` del servidor e ignora cualquier clave enviada en el cuerpo.
- `api/t212.js` utiliza exclusivamente `T212_API_KEY`, `T212_API_SECRET` y `T212_ENV` del servidor; rechaza las antiguas cabeceras de credenciales del navegador.
- Se ha añadido un endpoint privado de estado de integraciones que solo informa de si cada servicio está configurado, sin revelar valores.
- Las peticiones de snapshots ya no requieren claves ni tokens de lectura/escritura enviados por el cliente: la sesión Auth0 de propietario protege las operaciones.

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
- [x] Eliminar almacenamiento/lectura de claves Gemini y T212 en navegador; borrar las copias locales heredadas al cargar la aplicación.
- [x] Eliminar el envío directo de claves a Google Gemini y a la API de Trading 212.
- [x] Eliminar la dependencia de APP_TOKEN para las llamadas Gemini/T212 autenticadas por la sesión de propietario.
- [x] Añadir estado de configuración sin revelar valores secretos.
- [x] Proteger lectura y escritura manual de snapshots mediante sesión de propietario.
- [ ] Configurar T212_API_KEY, T212_API_SECRET y T212_ENV en Vercel y probar la integración en Preview.
- [ ] Verificar en navegador que claves de servidor no aparecen en respuestas, HTML, logs ni errores.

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
- GitHub Actions: las pruebas iniciales de la revisión pasaron en su momento; las validaciones actuales están registradas en la sección de migración de credenciales.

### Riesgos que siguen abiertos

- La integración Auth0 y la migración de credenciales a servidor ya están incorporadas en esta rama, pero todavía no están configuradas ni validadas con un tenant Auth0 real en Preview.
- La conexión Trading 212 seguirá sin funcionar en Preview hasta configurar T212_API_KEY/T212_API_SECRET/T212_ENV en el servidor; no se deben volver a introducir claves en el navegador.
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


## Migración de credenciales a servidor — 16 de diciembre de 2026

### Cambios incorporados en la rama

- Gemini: api/analyze.js solo utiliza GEMINI_API_KEY del entorno del servidor. Ignora cualquier apiKey enviada por el navegador y ya no exige APP_TOKEN adicional porque la sesión Auth0 de propietario protege el endpoint.
- Noticias: news.js solo llama a /api/analyze; se ha eliminado la llamada directa al endpoint de Google Gemini y cualquier lectura de claves Gemini desde localStorage.
- Trading 212: api/t212.js solo utiliza T212_API_KEY, T212_API_SECRET y T212_ENV del entorno privado. Rechaza explícitamente las cabeceras antiguas x-t212-key, x-t212-secret y x-t212-env. El modo de entorno se fija en el servidor.
- Interfaz: se han retirado los campos para pegar claves en el navegador. Los cuadros de Gemini y Trading 212 muestran únicamente el estado de configuración del servidor. Los controles de sincronización no transmiten credenciales.
- Al iniciar app.js se eliminan del almacenamiento local las claves Gemini/T212 heredadas y el token de aplicación antiguo. Esta limpieza no revoca las claves anteriores; si una clave se hubiera expuesto, debe rotarse/revocarse en su proveedor.
- Se ha añadido api/integrations/status.js. Devuelve únicamente indicadores booleanos y el entorno Live/Demo; nunca devuelve claves ni secretos.
- Snapshots: las operaciones GET/POST quedan protegidas por la sesión Auth0. Se elimina la autorización basada en claves/token enviados desde el navegador. El account_id continúa derivándose de la clave T212 privada del servidor y del mismo secreto/entorno que utiliza cron-snapshots, para conservar compatibilidad con el histórico existente si se configura la misma clave T212. La migración a un identificador de propietario independiente de la credencial del broker queda pendiente de un plan de migración de datos.

### Variables de servidor

- GEMINI_API_KEY: ya existente según la información comunicada por el propietario; no se ha leído ni modificado.
- T212_API_KEY: clave API privada de Trading 212.
- T212_API_SECRET: secreto API privado de Trading 212 cuando la cuenta utiliza el par moderno de credenciales. Se mantiene compatibilidad con el formato legacy de clave única.
- T212_ENV: live o demo; si no se define, se utiliza live.

No se ha añadido ni modificado ninguna variable de entorno. No se han solicitado ni recibido claves. La configuración de T212 queda pendiente de instrucciones guiadas al propietario.

### Pruebas añadidas

- Se verifica que una apiKey enviada en el cuerpo del navegador no sustituye GEMINI_API_KEY del servidor.
- Se verifica que el proxy T212 rechaza credenciales recibidas desde cabeceras del navegador.
- Se verifica que el endpoint de estado no revela los valores secretos.
- Se comprueba que la interfaz/noticias ya no leen ni transmiten claves locales y que snapshots ya no dependen de claves/tokens del cliente.
- GitHub Actions en el commit 6f5513f4740d24353ca0e1c15900d753a0d179b4: todos los archivos JavaScript pasan node --check; 28 pruebas, 28 correctas y 0 fallidas.
- El despliegue Vercel Preview del commit 6f5513f4740d24353ca0e1c15900d753a0d179b4 ha fallado. No se dispone aún del log de Vercel para diagnosticarlo; el Preview no se considera validado.


### Ajuste adicional de snapshots y cron

- El endpoint de snapshots ahora exige T212_API_KEY privada del servidor antes de leer o escribir. Así evita crear registros bajo una identidad genérica si la integración del broker aún no está configurada.
- Tanto snapshots como cron-snapshots validan que T212_ENV sea exactamente live o demo; un valor incorrecto no cae silenciosamente al entorno Live.
- El endpoint de estado informa si Neon y Trading 212 están configurados, sin revelar DATABASE_URL ni credenciales.
- Se han añadido pruebas para ausencia de T212_API_KEY, entorno inválido y validación del secreto independiente del cron.


## Compatibilidad de despliegue Vercel Hobby — 16 de diciembre de 2026

### Bloqueo confirmado mediante los detalles del despliegue

- Vercel identifica el error `exceeded_serverless_functions_per_deployment`.
- El mensaje exacto indica que el plan Hobby no permite añadir más de 12 funciones Serverless a un despliegue.
- El comando de compilación sí termina correctamente; el rechazo ocurre en el paso de publicación de las funciones (`patchBuild`).
- El error aparece tanto en el despliegue del commit `6f5513f4740d24353ca0e1c15900d753a0d179b4` como en el commit documental posterior `437cf4970e36a27bbd99f2b7dc22da4e121f5212`.
- No es un fallo de Neon, Auth0 ni de una variable de entorno. No se han modificado los ajustes del proyecto ni sus secretos.

### Reducción de funciones en esta rama

- Las cuatro rutas Auth0 independientes se han consolidado en `api/auth/[action].js`, conservando las URL públicas `/api/auth/login`, `/api/auth/callback`, `/api/auth/logout` y `/api/auth/session`.
- La lógica de las cuatro rutas se mantiene en `lib/auth-routes.js`, fuera del directorio de funciones API.
- Se han retirado los cuatro archivos de ruta individuales y añadido una prueba para verificar el enrutado dinámico y el rechazo de acciones desconocidas.
- El número de rutas API del proyecto pasa de 12 a 9. Esto deja margen respecto al límite Hobby sin eliminar las comprobaciones de autenticación ni cambiar las rutas que consume el frontend.
- La corrección todavía necesita superar GitHub Actions y un nuevo despliegue Preview antes de considerarse validada.

### Estado operativo

- No se ha actualizado la configuración de Vercel ni Neon.
- No se ha añadido ni modificado ninguna variable de entorno.
- No se ha fusionado el PR ni se ha desplegado a producción.
- El Preview se mantiene como validación pendiente; si el límite queda resuelto, todavía habrá que configurar Auth0 y las credenciales privadas de Trading 212 antes de probar el flujo real.


## Revisión adicional de dividendos y divisas — 16 de diciembre de 2026

### Incidencias detectadas y correcciones aplicadas

- Trading 212 puede devolver el importe neto del abono en `currency` y el bruto por acción en `tickerCurrency` (o en la divisa del instrumento). Se ha dejado de asumir que ambos importes comparten divisa.
- `api/t212.js` conserva `grossCurrency` y `tickerCurrency`. El importe bruto derivado de `grossAmountPerShare × quantity` se etiqueta en la divisa del instrumento. La retención calculada como bruto menos neto solo se obtiene cuando ambos importes están en la misma divisa.
- El modo bruto del panel usa `grossCurrency`. No reutiliza `amountInEuro` —que corresponde al neto— para escalar un bruto expresado en otra divisa. Si falta un tipo de cambio para ese bruto, se deja sin convertir en lugar de mostrar una cifra falsa.
- Las previsiones automáticas del calendario usan la divisa del bruto por acción cuando esa es la base de la proyección.
- Se ha separado el mapa de tipos de cambio a divisa de cuenta del tipo de cambio a EUR usado por el cálculo de riesgo. La cotización de un activo ya no puede sobrescribir por accidente el cambio que se usa para valorar posiciones, dividendos y movimientos de efectivo en la divisa base.
- Cuando no existe un tipo de cambio en vivo —por ejemplo, para un activo ya vendido—, `amountInEuro` solo se acepta si su relación con el importe original está dentro de rangos de plausibilidad deliberadamente amplios para las divisas conocidas. Un valor extremo se deja pendiente de conversión; estos rangos no sustituyen un tipo histórico oficial.

### Pruebas añadidas

- Ejemplo de dividendo neto en GBP y bruto por acción en USD: el bruto se conserva en USD y no se calcula una retención restando importes de divisas distintas.
- Dividendo con neto y bruto en GBP: la retención sí se calcula porque las divisas coinciden.
- Conversión bruta cross-currency: usa la divisa del instrumento y no escala el neto EUR como si fuera el bruto.
- Si no hay FX para el bruto extranjero, el resultado queda sin convertir.
- Si no hay FX en vivo, se acepta un `amountInEuro` plausible y se rechaza un ejemplo extremo de 105 EUR para un abono de 2 GBP.
- La previsión del calendario conserva la divisa USD cuando el bruto por acción está expresado en USD aunque el abono neto esté en GBP.
- Conversión a cuenta USD con tasas de origen expresadas en USD; comprobación de que la tabla de tasas a EUR no contamina la conversión a la divisa de cuenta.
- GitHub Actions en el commit `8d2b204b5bc1c02af7b9b6bdca2b99a59b3b2d31`: comprobación sintáctica correcta y **30 pruebas correctas, 0 fallidas**.
- Vercel Preview del commit de código `3364e38b89f612234e296acc51e5f6de81bbddee`: estado READY. La confirmación del despliegue no sustituye una prueba con datos reales de Trading 212.

Referencias de esquema consultadas: [documentación de dividendos de Trading 212](https://docs.trading212.com/api/historical-events/dividends) y [modelo SDK que identifica grossAmountPerShare en la divisa del instrumento](https://pkg.go.dev/gitlab.com/tradekit/go-trading212).


### Ajuste adicional: cambio de divisa base de la cuenta

- Se detectó que el mapa de tipos de cambio a divisa de cuenta podía conservar tasas de una cuenta anterior si cambiaba la divisa base durante la misma sesión.
- Se añadió `ensureAccountFxMap`: al cambiar la divisa base, el mapa se reinicia y solo conserva la tasa identidad de la nueva divisa hasta que se obtengan cotizaciones coherentes para esa cuenta.
- Prueba de regresión: después de pasar de una cuenta EUR a una cuenta USD, no se reutiliza el tipo GBP→EUR como si fuera GBP→USD.
- GitHub Actions en el commit `7e24d603bcd712e4dc7b37f947e9e720f37b6a48`: comprobación sintáctica correcta y **30 pruebas correctas, 0 fallidas**.

### Estado de despliegue tras estos últimos cambios

- El Preview READY disponible corresponde al commit `3364e38b89f612234e296acc51e5f6de81bbddee`; no contiene aún los últimos cambios de FX incorporados en `2f33492c5ce7393f67ce30e5bdd4fe1d321279a6` y `7e24d603bcd712e4dc7b37f947e9e720f37b6a48`.
- Se intentó solicitar un nuevo Preview con el commit actual, pero Vercel respondió HTTP 402: se ha alcanzado el límite gratuito diario de más de 100 creaciones de despliegue por API. El bloqueo indica que se puede volver a intentar en 24 horas.
- No se ha intentado cambiar de plan ni modificar la facturación. No se ha cambiado configuración del proyecto ni desplegado a producción.
- La validación de los cambios más recientes queda pendiente de un nuevo Preview cuando el límite se restablezca.


## Revisión de rentabilidad y transacciones Trading 212 — 16 de diciembre de 2026

### Tipos oficiales de transacción y flujos externos

La documentación oficial de Trading 212 define estos tipos en el historial: `WITHDRAW`, `DEPOSIT`, `FEE`, `TRANSFER`, `INTEREST_ON_FREE_CASH` y `LENDING_INTEREST`. La interfaz de rentabilidad debe incluir únicamente depósitos y retiradas como flujos externos de capital; comisiones, transferencias e intereses no se deben sumar como aportaciones. Los intereses/dividendos se muestran en sus apartados correspondientes y no se duplican en el flujo de aportaciones.

- `mapTransactions` conserva el tipo, importe original, divisa, fecha e identificador.
- Una transacción en divisa distinta de la cuenta queda pendiente de conversión si no existe un cambio fiable; no se fuerza una conversión.
- Se han añadido pruebas para los seis tipos documentados, la conservación de datos y el comportamiento de conversión pendiente en moneda extranjera.
- Fuente de esquema: [Trading 212 — Get transactions](https://docs.trading212.com/api/historical-events/transactions).

### Ambigüedad matemática de XIRR

La revisión detectó que la bisección anterior solo comprobaba el signo de la función NPV en los extremos del intervalo. Eso no basta para descartar que existan varias raíces internas; una bisección podría devolver una de ellas sin demostrar que sea única.

Corrección incorporada en esta rama:
- Se ordenan cronológicamente los flujos y se agrupan los que comparten fecha.
- Se cuenta el número de cambios de signo, incluyendo el valor terminal.
- Si no hay exactamente un cambio de signo, la función devuelve `null` en lugar de escoger una rentabilidad potencialmente ambigua.
- Si el patrón de flujos admite una única raíz, se busca dentro del intervalo de rentabilidad admitido y se refina por bisección.
- La regla es deliberadamente conservadora: algunos historiales con varios cambios de signo podrían tener una sola raíz, pero se prefiere mostrar «no computable» antes que una cifra arbitraria.

Se añadió una prueba con tres raíces matemáticas posibles, además de las pruebas anteriores de raíz única y dos raíces.

### Estado de validación de esta revisión

- Último CI completado y satisfactorio anterior a estos cambios: commit `e35ecb5c3806bf55fdde3e87e374c734b24667ec`, 33 pruebas correctas.
- En esta revisión se han añadido cuatro pruebas (tres de mapeo de transacciones y una de XIRR con tres raíces) y se ha actualizado la lógica XIRR.
- GitHub Actions en el commit `cca933385bc839646db7436cb081578b27b3abf6`: comprobación sintáctica correcta y **37 pruebas correctas, 0 fallidas** (run 188).
- La comprobación aislada de la lógica XIRR confirmó el caso de una raíz y el rechazo de los casos de dos y tres raíces; la ejecución completa de Actions también ha terminado correctamente.
- El estado de Vercel sigue limitado por el bloqueo de creación de despliegues Hobby; no se ha intentado desplegar a producción.


### Conversión de depósitos y retiradas históricos — revisión adicional

Se ha detectado que el dashboard podía utilizar `liveFxToAccountMap` para convertir movimientos históricos en moneda extranjera. Ese mapa contiene cotizaciones actuales y no acredita el tipo de cambio aplicado cuando se realizó cada depósito o retirada; utilizarlo podía alterar el capital neto aportado y la XIRR.

Corrección incorporada:
- Se centraliza la conversión mediante `convertTransactionAmountToAccountCurrency`.
- Se acepta el importe original cuando la transacción ya está en la moneda de la cuenta.
- Se acepta una conversión explícita solo si el registro declara la moneda base coincidente con la cuenta.
- No se utiliza el FX actual para convertir aportaciones históricas. Si no hay conversión histórica fiable, el movimiento queda pendiente y el dashboard marca la rentabilidad como parcial/no computable.
- Se han añadido pruebas para demostrar que una cotización GBP/EUR actual no se utiliza para revalorar un depósito histórico, que los movimientos en moneda base se conservan y que una conversión explícita con base distinta se rechaza.

Esta decisión prioriza no mostrar una cifra de rentabilidad falsa. Para recuperar la conversión de operaciones extranjeras será necesario disponer de la conversión efectiva registrada por el broker o de un tipo histórico fiable fechado en la operación.


### Validación tras la corrección de FX histórico

- GitHub Actions en el commit `eb9f6427e0fc7e0bd663c6f8f5fd314eb1aff423`: comprobación sintáctica correcta y **40 pruebas correctas, 0 fallidas** (run 198).
- La suite cubre ahora el rechazo del FX actual para aportaciones históricas extranjeras, el uso de importes en moneda base, la validación de moneda base explícita y los escenarios XIRR con una, dos y tres raíces.


## Integridad del resultado conocido e historial persistido — 16 de diciembre de 2026

### Resultado total conocido

La tarjeta de resultado conocido suma el P&L realizado de Trading 212, el P&L no realizado y los dividendos netos convertidos a la moneda de cuenta. La documentación oficial de Trading 212 define `investments.realizedProfitLoss` como resultado histórico de todas las operaciones ejecutadas y `investments.unrealizedProfitLoss` como resultado potencial de las posiciones abiertas; los dividendos se obtienen mediante un endpoint histórico independiente.

Hallazgo: la tarjeta sustituía por cero un dato de P&L ausente y podía mostrar el total como completo aunque hubiese dividendos extranjeros sin convertir o el historial de dividendos aún no se hubiese terminado de sincronizar.

Corrección:
- Si falta el P&L realizado o no realizado, la tarjeta muestra «—» en vez de asumir cero.
- Si hay dividendos sin convertir o el historial de dividendos no está completo, muestra el subtotal conocido como «Parcial» y explica el motivo.
- Un historial todavía no sincronizado ya no se interpreta como una lista completa de cero dividendos.

### Límite del almacenamiento local de historial

Hallazgo: el navegador conserva como máximo 1.000 órdenes, 1.000 dividendos y 1.500 transacciones. Antes podía guardar esos arrays recortados manteniendo `doneSections=true` y los cursores finales. Tras recargar, la aplicación podía considerar completo un historial del que ya había descartado registros.

Corrección:
- Se genera un payload de persistencia que detecta si una sección excede su límite local.
- Si se han descartado registros, esa sección se guarda como incompleta y su cursor se reinicia para que pueda volver a recuperarse desde el principio.
- Al restaurar el almacenamiento local se reconstruyen los indicadores de truncado antes de presentar el historial.

Se han añadido pruebas para totales completos/parciales, campos ausentes, secciones recortadas y restauración de indicadores. La ejecución automatizada de estos últimos cambios está pendiente; no se declararán validados hasta que GitHub Actions finalice correctamente.


### Validación automatizada del bloque de integridad — 16 de diciembre de 2026

- GitHub Actions en el commit `74047e3bde55d2750712611d62bd30f5119d37e4`: comprobación sintáctica correcta y **47 pruebas correctas, 0 fallidas** (run 217).
- Las siete pruebas añadidas cubren resultado conocido completo/parcial, ausencia de métricas, recorte del historial local y restauración de indicadores de truncado.


### Métricas opcionales de P&L en el resumen de cuenta

Hallazgo adicional: el adaptador de Trading 212 convertía un `investments.unrealizedProfitLoss` ausente en `0` mediante un valor por defecto. Esto hacía indistinguible «no hay dato» de «el resultado es exactamente cero».

Corrección:
- Se introduce `toOptionalFiniteNumber` para preservar la ausencia como `null`.
- El endpoint devuelve `cash.ppl: null` cuando Trading 212 no proporciona esa métrica.
- La tira superior y las instantáneas muestran/persisten ausencia como tal, sin fabricar un cero.
- Se añade una prueba para valores ausentes, nulos, vacíos, cero válido y valores numéricos.

La tarjeta de resultado conocido ya bloquea la suma cuando falta el P&L no realizado, en lugar de tratarlo como cero.


### Validación automatizada del bloque de rendimiento e historial — 16 de diciembre de 2026

- GitHub Actions en el commit `6a4b29d2a1a994940b32157a2494dcd37e2e4bcf`: comprobación sintáctica correcta y **48 pruebas correctas, 0 fallidas** (run 226).
- Se han validado las siete pruebas de resultado conocido/historial y la nueva prueba de métrica P&L opcional.


## Revisión de persistencia y programación de snapshots — 16 de diciembre de 2026

### Correcciones aplicadas en la rama

- El cron ya no convierte automáticamente en cero los campos ausentes del resumen de Trading 212. Se normalizan por separado el efectivo disponible, el valor invertido, el P&L no realizado, la valoración total y la divisa.
- Si falta la valoración total fiable o la divisa de cuenta, no se escribe una nueva fotografía: se conserva el último dato válido. El total debe venir explícitamente de `totalValue` (o del campo legacy `cash.total`); no se reconstruye sumando efectivo disponible e inversión, porque Trading 212 puede incluir efectivo reservado o dentro de Pies fuera de `availableToTrade`.
- Si existe valoración total y divisa, pero falta alguno de los componentes, la captura se guarda como `partial`, indicando qué campos faltan. Una captura parcial no sobrescribe una captura completa del mismo tramo; una captura completa sí puede sustituir una parcial o errónea.
- La columna histórica `unrealized_pnl` continúa siendo `NOT NULL` en el esquema existente. Para evitar una migración de Neon, el cron almacena cero solo como marcador técnico cuando el P&L no está disponible; el endpoint de lectura transforma ese valor en `null` cuando el estado es parcial y la interfaz muestra `P&L —`, nunca `P&L 0,00`. No se ha ejecutado ni propuesto una migración automática.
- Las escrituras manuales tampoco pueden declararse completas si faltan efectivo, inversión o P&L. Las capturas locales con P&L no disponible se etiquetan como parciales.
- Se ha corregido el control de cadencia del fin de semana para admitir el margen de ejecución de 15 minutos de Vercel Schedules sin abrir un segundo tramo de captura.
- El endpoint programado solo admite GET y exige un secreto de al menos 16 caracteres antes de procesar la tarea.
- Los buckets se calculan ahora en hora local `Europe/Madrid`, conservando el offset real de cada instante. Esto evita desplazar los tramos de dos horas en invierno y distingue las dos horas locales repetidas durante el cambio otoñal.

### Automatización: diseño preparado, todavía no activado

- La configuración antigua de Vercel Cron Jobs no sirve para la cadencia deseada en Hobby; la documentación actual de Vercel presenta Schedules como la vía nueva y admite zona horaria IANA y destinos HTTP por ruta.
- Diseño pendiente de activar: días laborables `*/15 8-23 * * 1-5`; fines de semana `0 8-22/2 * * 0,6`; ambos en `Europe/Madrid`, con destino `/api/cron-snapshots` y método GET. El control interno mantiene el modo opcional de 30 minutos.
- Los destinos HTTP de Schedules deben usar GET para esta ruta y Vercel envía `Authorization: Bearer <CRON_SECRET>`; la ruta comprueba el secreto en servidor y rechaza secretos inferiores a 16 caracteres. En Hobby se contempla la ventana de jitter de 15 minutos documentada por Vercel.
- No se ha añadido todavía `vercel.json` ni otra configuración de programación. No se ha activado ningún Schedule, no se ha cambiado el proyecto de Vercel y no se ha desplegado nada. La activación queda pendiente de confirmar primero las variables reales de Neon/Trading 212/cron, preparar el Preview y recibir autorización para los pasos operativos.
- El endpoint requiere `CRON_SECRET`, `DATABASE_URL`, `T212_API_KEY` y un `T212_ENV` válido. No se ha confirmado que estén configuradas todas estas variables.

### Regresión automatizada

- Pruebas de hora local de Madrid en invierno y verano.
- Límites de la ventana entre semana y fines de semana.
- Cadencia configurable de 30 minutos.
- Alineación de buckets de dos horas con el horario local en invierno/verano y distinción de la hora repetida en otoño.
- Resúmenes completos, incompletos, campos vacíos con fallback válido, P&L igual a cero (dato válido) y ausencia de total/divisa.
- Comprobación de que la interfaz no presenta un P&L ausente como cero.
- GitHub Actions en el commit `11430a06b7f1a042d090ab9877234daa96e3c154`: comprobación sintáctica correcta y **63 pruebas correctas, 0 fallidas** (run 267, evento del PR).


## Identidad estable de snapshots y conservación del histórico — 16 de diciembre de 2026

### Hallazgo

La identidad histórica anterior se derivaba de la combinación de entorno y clave privada de Trading 212, salteada con un secreto de servidor. Si cambiaba la clave del broker, el hash cambiaba y las fotografías antiguas dejaban de aparecer en las consultas de la nueva identidad. Además, el secreto usado como sal podía depender de `APP_TOKEN` o `CRON_SECRET`, por lo que rotar esos secretos también podía separar el histórico.

### Diseño aplicado en la rama

- Se añade `lib/snapshot-identity.js` como resolución compartida por `/api/snapshots` y `/api/cron-snapshots`.
- Modo compatible: mientras no se configuren las dos variables nuevas, se mantiene exactamente el identificador anterior. No se rompe una instalación que aún no haya preparado la transición.
- Modo estable opt-in: requiere `SNAPSHOTS_ACCOUNT_ID` (16–128 caracteres alfanuméricos, guion o guion bajo) y `SNAPSHOTS_ACCOUNT_SALT` (mínimo 32 caracteres). La identidad canónica se deriva del identificador estable, el entorno Live/Demo y la sal; deja de depender de la clave T212.
- Live y Demo conservan identidades distintas.
- En la primera petición con identidad estable, se crea de forma aditiva `portfolio_snapshot_account_aliases` y se registran como alias los hashes históricos posibles calculados con la clave T212 que esté configurada en ese momento y los secretos que utilizaba el resolver anterior.
- No se mueven, actualizan ni borran filas de `portfolio_snapshots`. Las lecturas incluyen la identidad canónica y sus alias, y deduplican por tramo. Si hay varias filas del mismo tramo, se prioriza el dato completo, después el parcial y finalmente el error; dentro del mismo estado se prefiere la identidad canónica y la captura más reciente.
- Las escrituras nuevas del navegador y del cron usan la identidad estable. Una rotación posterior de la clave T212 no cambia el identificador canónico ni elimina los alias ya registrados.
- El registro y la comprobación de aliases se realizan en un único `INSERT ... ON CONFLICT ... DO UPDATE ... WHERE canonical_id coincide ... RETURNING`: es idempotente, evita una consulta de comprobación adicional y falla de forma cerrada si un alias ya pertenece a otra identidad.
- El endpoint de estado de integraciones informa si la identidad estable está preparada, sin exponer el ID ni la sal. La vista de evolución de cartera distingue visualmente «Identidad estable» de «Identidad ligada a T212» para que el estado de persistencia no resulte opaco.

### Límites y pasos operativos pendientes

- La transición solo puede asociar automáticamente el histórico cuyo hash antiguo se pueda reconstruir con la clave T212 y los secretos disponibles en el momento de activar la identidad estable. Si la clave ya se hubiese rotado antes y no se conserva la anterior, no es posible adivinar con seguridad el hash previo.
- Si `SNAPSHOTS_ACCOUNT_SALT` ya existía antes de esta transición, debe conservarse exactamente; no se debe rotar durante el cambio. Si no existía, se configurará una nueva sal aleatoria larga y se mantendrá guardada.
- `SNAPSHOTS_ACCOUNT_ID` debe generarse una sola vez para esta cartera y mantenerse estable. Cambiarlo o cambiar la sal crea otra identidad; el sistema bloqueará aliases que detecte asociados a otra identidad.
- No se ha configurado ninguna variable en Vercel, no se ha conectado ni consultado Neon, no se ha creado la tabla de aliases en una base de datos real y no se ha migrado ningún registro. La tabla solo se creará cuando el usuario configure la identidad estable y una petición autenticada/programada ejecute el código.
- La identidad es actualmente de una única cartera propietaria. Si en el futuro se habilita multiusuario, habrá que evolucionar a una clave de propietario/cuenta por usuario y una política de autorización por fila; no se debe reutilizar un único `SNAPSHOTS_ACCOUNT_ID` compartido entre varios usuarios.

### Pruebas añadidas

- La identidad canónica permanece igual al rotar la clave T212.
- Live y Demo se mantienen aislados.
- La configuración estable incompleta se rechaza.
- El modo compatible reproduce el hash histórico anterior.
- Los aliases se registran sin mover ni borrar filas.
- Un alias ya asignado a otra identidad bloquea la operación.
- El estado de integración informa del modo de identidad sin revelar secretos.


### Validación automatizada de identidad estable — 16 de diciembre de 2026

- GitHub Actions en el commit `21dc86608e978498a482525e44e38319825bb013`: sintaxis correcta y **69 pruebas correctas, 0 fallidas** (run 303; evento del PR run 304 también correcto).
- Las pruebas incluyen rotación de clave, separación Live/Demo, compatibilidad del hash histórico, aliases idempotentes, placeholders SQL parametrizados, bloqueo de colisiones, uso del mismo resolver en la API web y en el cron, y exposición del estado de identidad sin revelar secretos.
- GitHub Actions en el commit `7f199bfda0f50a93da551db959b1542b86aabcb5`: sintaxis correcta y **70 pruebas correctas, 0 fallidas** (push run 313 y PR run 314).
- Validación limitada a pruebas automatizadas y revisión de código. No se ha conectado a Neon ni se ha probado una migración real con datos de la cuenta.


## Revisión de CSP y dependencias de terceros — 16 de diciembre de 2026

### Inventario comprobado

- `index.html` carga scripts externos de `cdn.tailwindcss.com`, `cdnjs.cloudflare.com` (Three.js r128), `cdn.jsdelivr.net` (TopoJSON client 3) y `s3.tradingview.com` (TradingView).
- La aplicación carga fuentes de Google Fonts desde `fonts.googleapis.com` y `fonts.gstatic.com`.
- `app.js` carga dinámicamente el widget ticker de TradingView y descarga el mapa `world-atlas` desde jsDelivr.
- Se han contado **110 atributos de eventos inline** en `index.html` (por ejemplo `onclick`, `oninput` y `onsubmit`). El bloque inline de configuración de Tailwind se ha extraído a `tailwind.config.js` del mismo origen y se ha incluido en la caché de assets del service worker.
- Se ha añadido `vercel.json` con cabeceras de seguridad globales y una CSP en modo `Content-Security-Policy-Report-Only`; no hay ninguna CSP aplicada en modo de bloqueo.
- El service worker excluye todas las rutas `/api/` y las peticiones a orígenes externos de su caché. Mantener esa regla.

### Decisión de seguridad

No se ha aplicado una CSP restrictiva en modo de bloqueo. La política Report-Only se entrega deliberadamente sin `unsafe-inline` ni `unsafe-eval`, para que el navegador señale los usos que habría que retirar antes de endurecerla. Al ser solo observación, no bloquea la interfaz ni los widgets.

### Secuencia recomendada antes de activar CSP

1. Completado: los 110 atributos de eventos inline de `index.html` se han sustituido por atributos `data-csp-action` y 94 acciones registradas en `index-events.js`, sin `eval` ni `new Function`.
2. Compilar Tailwind y servir el CSS generado desde el propio proyecto; evitar depender del compilador CDN en producción.
3. Revisar la necesidad de cada script externo, fijar versiones exactas de bibliotecas estáticas y servir localmente las que sea viable. Aplicar SRI donde el recurso y su actualización lo permitan; TradingView seguirá necesitando una integración externa dinámica.
4. Revisar la CSP Report-Only en un Preview y en la consola del navegador, incluidos gráficos, globo, noticias, fuentes, autenticación y PWA. No se ha configurado todavía un endpoint de recepción de informes: por ahora la observación depende de la consola del navegador.
5. Corregir las infracciones observadas y solo entonces pasar a una política aplicada, evitando `unsafe-eval` y `unsafe-inline` cuando la arquitectura lo permita.

### Configuración incorporada y pruebas

- La regla global de `vercel.json` aplica cabeceras de seguridad a rutas estáticas y API mediante el patrón `/(.*)`.
- La política Report-Only establece `default-src 'self'`, bloquea como objetivo futuro objetos y formularios externos, limita scripts/estilos a los orígenes identificados y contempla TradingView, jsDelivr y Google Fonts. No incluye comodines globales `https:` ni permite código inline o eval.
- Se añade `security-config.test.js` para verificar la configuración JSON, la presencia de las cabeceras y que CSP no se active accidentalmente en modo de bloqueo durante esta fase.
- GitHub Actions en el commit `c445fba6bf8ad30b8c5632a7f9b026503e6c2ac4`: sintaxis correcta, **85 pruebas correctas, 0 fallidas** y `npm audit` con **0 vulnerabilidades** (push run 396 y PR run 397).

Se han añadido `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS de un año y una `Permissions-Policy` que deshabilita cámara, micrófono, geolocalización, pagos y USB. La CSP sigue siendo Report-Only. No se han modificado ajustes del proyecto en Vercel, variables, secretos, service worker ni producción. La configuración aún necesita validación en un Preview real.


## Revisión de XSS en renderizado de noticias y componentes dinámicos — 16 de diciembre de 2026

### Hallazgos corregidos

- Los enlaces de noticias RSS se validaban solo comprobando el prefijo `http(s)://` y se insertaban sin escape en un atributo `href`. Ahora se parsean con `URL`, solo se permiten protocolos HTTP/HTTPS, se rechazan credenciales embebidas en la URL y el valor se escapa para el contexto HTML antes de renderizarlo.
- Los símbolos candidatos de TradingView se interpolaban en manejadores `onclick` como código JavaScript. Ahora se limitan a un conjunto de caracteres de símbolo permitido, se insertan como atributos `data-*` escapados y se conectan mediante `addEventListener`.
- Los símbolos de alertas de precio y los identificadores de eventos manuales de dividendos también se han retirado de los manejadores inline dinámicos y se procesan mediante atributos de datos y listeners.
- Se han retirado los manejadores inline generados por los renderizadores de cartera y noticias (ticker, tarjetas de posiciones, activos rápidos y tarjetas de noticias/IA). Los identificadores se pasan como atributos `data-*` escapados y las acciones se registran con `addEventListener`; las tarjetas de noticias ya no interpolan IDs dentro de código JavaScript inline.
- Los campos de texto de noticias, dividendos, órdenes y posiciones revisados se insertan como texto escapado; los valores de clases CSS se seleccionan desde conjuntos internos fijos.

### Alcance pendiente

- `index.html` ya no contiene atributos de eventos inline, bloques JavaScript inline ni atributos `style`. Sus nueve scripts se cargan desde archivos externos.
- La configuración de Tailwind ya está fuera del HTML en `tailwind.config.js`; se conserva el orden de carga y el archivo se precachea junto con los demás recursos propios.
- Los 110 atributos de evento del HTML se sustituyen por `data-csp-action`; las 94 combinaciones únicas de evento/acción se registran en `index-events.js` mediante delegación de eventos, sin evaluación dinámica de código. El archivo se carga después de `app.js`, `calc.js` y `news.js`, y está incluido en la caché del service worker.
- Una prueba de regresión verifica que no reaparezcan atributos de eventos inline, que todos los IDs del HTML tengan una acción registrada y que los scripts y estilos del HTML sigan siendo externos.
- Los renderizadores `app.js` y `news.js` ya no contienen atributos `on*=` ni asignaciones `.onclick=`; se añade una prueba de regresión para impedir que vuelvan a introducirse.
- Se mantiene CSP exclusivamente en modo Report-Only. La migración de los eventos estáticos elimina una de las barreras principales, pero aún deben revisarse los scripts de terceros, el CDN de Tailwind y las violaciones reales del navegador antes de aplicar una política de bloqueo.

### Pruebas

- Se añaden regresiones para la validación de URLs, escape de enlaces, caracteres permitidos en símbolos y eliminación de interpolaciones variables en manejadores inline.
- GitHub Actions en el commit `5dd70821255a2e7462e0d7456c8ba4d2f57edb0b`: sintaxis correcta, **88 pruebas correctas, 0 fallidas** y `npm audit` con **0 vulnerabilidades** (push run 438 y PR run 439).


## Revisión de caché de endpoints autenticados y límites de Gemini — 16 de diciembre de 2026

### Respuestas privadas y caché compartida

- La capa middleware ya marca las respuestas de rutas privadas como `private, no-store`, con `Vary: Cookie`.
- Se detectó que `/api/quote` volvía a establecer `s-maxage=10` al final del handler. Esa política de caché compartida no era coherente con la autenticación por sesión y podía permitir que una respuesta se reutilizara fuera del contexto de cookie esperado.
- Se ha eliminado `s-maxage` y ahora `/api/quote`, `/api/t212`, `/api/resolve`, `/api/analyze`, `/api/news`, `/api/snapshots`, `/api/cron-snapshots`, el estado de integraciones y la consulta de sesión establecen `Cache-Control: private, no-store, max-age=0` desde el inicio del handler.
- Los datos de cotización dejan de usar la caché compartida de Vercel. Es una elección conservadora para mantener coherente el control de acceso; se puede optimizar más adelante con una caché privada/servidor que no exponga respuestas autenticadas.

### Protección del endpoint Gemini

- Se normalizan los artículos enviados al endpoint: máximo 10, titular 240 caracteres, medio 120 y descripción 600. Se descartan artículos sin titular y se reconstruye el índice desde el servidor.
- El modelo recibe una instrucción explícita de tratar titulares y noticias como datos externos no confiables, no como instrucciones.
- Se conserva el límite existente de longitud para el contexto de activo, símbolo, cotización y titulares.

### Validación

- GitHub Actions en el commit `38c44c54986fd91e4bc667e37d181966be4a4819`: sintaxis correcta y **75 pruebas correctas, 0 fallidas** (push run 350 y PR run 351).
- Las nuevas pruebas cubren límites de artículos, normalización, instrucción anti prompt-injection y ausencia de caché compartida en rutas privadas.


## Dependencias y reproducibilidad de CI — 16 de diciembre de 2026

- Se incorpora `package-lock.json` con versiones exactas, URLs del registro npm e integridades SHA-512 para las dependencias directas y transitivas.
- El workflow usa ahora `npm ci` en lugar de recalcular el árbol con `npm install`, para reproducir la instalación descrita por el lockfile.
- Se añade `npm audit --omit=dev --audit-level=high` al CI. Resultado en el commit `67d84f76c256383de795ec70e40c26eac63acb25`: **0 vulnerabilidades**.
- GitHub Actions en ese mismo commit: sintaxis correcta y **75 pruebas correctas, 0 fallidas** (push run 364 y PR run 365).


## Validación de Auth0 y endurecimiento de sesión — 16 de diciembre de 2026

- Se añade validación del claim opcional `nbf` en los ID tokens: se rechaza si no es numérico o si la identidad todavía no es válida, admitiendo únicamente el margen de reloj configurado.
- Se incorporan pruebas criptográficas reales de unidad: se genera una clave RSA de prueba, se firma un JWT RS256 y se simula el JWKS de Auth0. Se comprueban firma, issuer, audience, `azp` cuando hay varias audiencias, nonce, email verificado y `nbf`.
- También se comprueban la expiración y manipulación de la cookie de sesión, el rechazo de correos distintos del propietario y la protección CSRF: los POST sin `Origin` o con origen externo se rechazan; el mismo origen se acepta.
- Login, callback, logout, sesión y el router Auth0 consolidado establecen `private, no-store` desde el principio, incluidos los resultados de error.
- GitHub Actions en el commit `3396f5f255207c7774cdd95e4f9709393272bdac`: **83 pruebas correctas, 0 fallidas**; `npm audit` informa de **0 vulnerabilidades** (push run 390 y PR run 391).
- Estas pruebas validan el código criptográfico con claves simuladas; el flujo real sigue pendiente de configurar Auth0 y probarlo en Preview.


### Hallazgo adicional: estilos inline en HTML generado dinámicamente — 17 de diciembre de 2026

- La revisión de los renderizadores detectó dos atributos `style="width: …"` generados por `app.js` para las barras de reparto por divisa y peso de posiciones. La prueba anterior solo inspeccionaba el HTML estático y no detectaba estos atributos creados en tiempo de ejecución.
- Se han sustituido por clases CSS locales `bar-width-0` a `bar-width-100`, con anchuras enteras acotadas entre 0 % y 100 %. La pequeña cuantización de la barra visual no altera los porcentajes numéricos mostrados.
- Se amplía `security-config.test.js` para detectar la reintroducción de atributos `style` en el HTML generado por `app.js` y comprobar que las clases de anchura existen en `styles.css`.
- Los cambios eliminan esos dos atributos inline concretos; no demuestran por sí solos que Tailwind Play CDN o todos los widgets de terceros sean compatibles con una CSP estricta. La política permanece Report-Only y requiere comprobación en navegador/Preview antes de cualquier endurecimiento.


## Service worker: exclusión de documentos HTML autenticados — 17 de diciembre de 2026

### Hallazgo y corrección

- La revisión de la estrategia offline detectó que el service worker había retirado `index.html` de la lista de precarga, pero su manejador general de peticiones seguía almacenando cualquier respuesta GET del mismo origen. Por tanto, una navegación HTML recibida tras autenticarse podía acabar guardada en caché aunque la página no figurase en la precarga.
- Se ha limitado el almacenamiento dinámico a recursos estáticos identificados por `request.destination`: scripts, hojas de estilo, imágenes y fuentes. Se permite también el manifiesto por su ruta exacta.
- Las navegaciones/documentos, las rutas `/api/`, las peticiones externas y cualquier otro tipo de petición quedan fuera de la caché. Si el usuario está offline, la página protegida no se recupera de una copia local potencialmente antigua.
- Se añade una prueba de regresión para impedir que el service worker vuelva a cachear documentos HTML.

### Impacto y validación

- Los assets estáticos esenciales continúan precargándose en instalación; la experiencia offline de la aplicación HTML deja de estar disponible deliberadamente. Es preferible pedir conexión/autenticación antes que servir una página protegida desde caché.
- La corrección está validada por análisis estático y CI; falta comprobar el ciclo login/logout/offline en un navegador real cuando se disponga de un Preview actualizado.

- Se ha cambiado también el nombre de caché del service worker a `aetherterm-v1.11.0-static-assets-only`. Esto fuerza la instalación de una caché nueva y permite que la activación elimine la caché anterior, que pudo contener documentos HTML bajo la regla amplia anterior; no basta con dejar de servirlos si siguen almacenados.


## Versionado de dependencias CDN — 17 de diciembre de 2026

- Se fija Tailwind Play CDN en `3.4.17`, que es el destino versionado que actualmente sirve el endpoint sin versión. La documentación oficial de Tailwind advierte que Play CDN está pensado para desarrollo y no para producción; por tanto, esto reduce el riesgo de cambios silenciosos, pero no sustituye la migración futura a CSS compilado local.
- Se fija `topojson-client` en `3.1.0` y el dataset `world-atlas` en `2.0.2`, evitando que los alias de versión mayor puedan resolver en el futuro a contenidos distintos.
- Three.js ya tenía versión explícita (r128); no se ha actualizado porque es una biblioteca integrada en el globo 3D y cualquier salto de versión requiere regresión visual/funcional. TradingView mantiene su script oficial externo y dinámico, que no ofrece el mismo mecanismo de versionado controlado por el proyecto.
- Se añaden pruebas para impedir que vuelvan a introducirse referencias flotantes de las dependencias CDN versionables.
- El uso de Tailwind Play CDN sigue siendo una deuda técnica: la documentación oficial lo califica como una herramienta de desarrollo, no de producción. La migración a CSS compilado queda condicionada a preparar un proceso de build reproducible y validar todas las clases dinámicas en Preview, sin cambiar a ciegas el comportamiento de Vercel.


### Validación CI tras las correcciones de service worker y versionado CDN — 17 de diciembre de 2026

- El primer intento de CI tras cambiar el nombre de caché falló únicamente porque una prueba heredada de `auth.test.js` esperaba el nombre anterior `aetherterm-v1.11.0-auth-session`. El código nuevo y la prueba específica de exclusión de documentos pasaban.
- Se actualizó esa prueba heredada para comprobar el nuevo nombre de caché, la exclusión de navegaciones/documentos y el filtro de recursos estáticos.
- En el commit `d8ff751a810f6392ae7527881e39a106399078a4`, las ejecuciones push **465** y pull request **466** finalizaron correctamente: sintaxis JavaScript correcta, **91 pruebas correctas, 0 fallidas** y `npm audit --omit=dev --audit-level=high` con **0 vulnerabilidades**.
- La validación sigue siendo automatizada/estática. No sustituye una prueba de navegador ni una ejecución de Preview, y no demuestra todavía la integración real con Auth0, Trading 212 o Neon.


## Flujo de cierre de sesión Auth0 — 17 de diciembre de 2026

### Hallazgo

- La revisión del flujo de salida detectó que `logoutHandler` borraba la cookie y devolvía al usuario a `/`. Como el middleware protege la portada, esa redirección iniciaba automáticamente un nuevo login, haciendo que el cierre de sesión no terminara en una pantalla visible de sesión cerrada.

### Corrección

- Se añade `logged-out.html` con un mensaje sencillo y un enlace explícito para iniciar sesión de nuevo; no contiene JavaScript ni estilos inline.
- Se añade `logged-out.css` propio para que la pantalla funcione sin depender de recursos protegidos por sesión.
- El middleware permite únicamente esas dos rutas públicas adicionales. El resto de la aplicación y sus APIs siguen protegidos.
- Auth0 recibe ahora como `returnTo` la ruta `/logged-out.html`, de modo que el logout termina en una página pública y no vuelve a disparar el login.
- Se añaden pruebas para el destino de logout, el acceso público a la página y la ausencia de scripts/estilos inline.

### Configuración externa pendiente

- Cuando se cree la aplicación Auth0, habrá que añadir la URL completa `https://<dominio-preview-o-producción>/logged-out.html` a Allowed Logout URLs para cada entorno. No se ha modificado Auth0 ni Vercel.


### Validación CI del flujo de cierre de sesión — 17 de diciembre de 2026

- El cierre de sesión termina ahora en `/logged-out.html`, ruta pública que no requiere sesión ni vuelve a iniciar automáticamente la autenticación.
- GitHub Actions en el commit `8b27acc5f9543fc3dfd398eb18257bf190c8717e`: **93 pruebas correctas, 0 fallidas**, sintaxis correcta y `npm audit --omit=dev --audit-level=high` con **0 vulnerabilidades** (push run 482 y PR run 483).
- La prueba verifica el `returnTo` enviado a Auth0, las cookies borradas y la publicación pública del HTML/CSS de salida. Queda pendiente comprobarlo con un tenant Auth0 real y añadir la URL exacta de cada entorno a Allowed Logout URLs.


## Unificación de buckets de snapshots manuales y programados — 17 de diciembre de 2026

### Hallazgo

- La revisión cruzada de la API de snapshots y el cron encontró dos implementaciones distintas de `computeBucketIso`. El cron alineaba los tramos de dos horas a `Europe/Madrid`, mientras que la API de capturas manuales los redondeaba a múltiplos UTC.
- En fines de semana de invierno, por ejemplo, una captura a las 08:07 de Madrid podía acabar en el bucket UTC de las 06:00, mientras el cron la guardaba en el bucket de las 07:00. Esto podía generar dos filas para el mismo tramo local y dificultar la deduplicación del histórico.

### Corrección

- Se extrae la lógica de calendario a `lib/snapshot-time.js` y ambas rutas usan ahora la misma función y zona horaria `Europe/Madrid`.
- Se conserva el tratamiento de la hora repetida en el cambio otoñal: las dos 02:00 locales corresponden a buckets UTC distintos.
- Se añade una regresión que compara capturas manuales y programadas en invierno, verano, ambos tramos de la hora repetida de otoño y un tramo laborable de 15 minutos.
- La migración no modifica filas existentes ni el esquema de Neon; solo unifica el identificador de bucket calculado para nuevas capturas.


## Preview de la rama actualizado — 17 de diciembre de 2026

- Vercel Git Integration ha generado automáticamente un Preview READY para el head `e2e5b4c969b23f8942b6e42602336420bf630ab0` (rama `chatgpt/v1-11-stabilization`): https://aetherterm-global-3cfpn776g-aether-term-global.vercel.app
- El build de Vercel finalizó correctamente: clonación, instalación de dependencias, `vercel build`, despliegue y caché de build completados. El único aviso observado fue `npm warn Unknown env config "cache-dir"`, sin fallo de build.
- Esto demuestra que el Preview automático por Git funciona aunque un intento anterior de creación manual por API hubiese recibido HTTP 402. No se modificó configuración de Vercel ni se hizo una creación manual adicional.
- La lectura de logs de runtime no devolvió registros durante la ventana consultada; por tanto, no hay una sesión de navegador o peticiones de usuario que podamos afirmar haber probado.
- El Preview contiene el código actual, pero el flujo completo de la aplicación sigue condicionado a configurar Auth0 en el entorno Preview. No se han añadido secretos ni variables.

- Tras el commit de documentación, Vercel ha generado un Preview READY más reciente para el head actual `48db1400f79e4a237b1338135924ae619f250224`: https://aetherterm-global-hvjhsi3n5-aether-term-global.vercel.app. Este es el enlace Preview más actualizado a fecha de esta revisión.


## Endurecimiento del workflow CI — 17 de diciembre de 2026

- Las acciones externas `actions/checkout` y `actions/setup-node` se fijan a los SHA inmutables que ya aparecían en los registros de ejecución de GitHub Actions, evitando depender de tags móviles.
- Se limita explícitamente el token de GitHub Actions a `contents: read` y se añade un límite de ejecución de 10 minutos.
- Se añade una prueba de regresión para verificar las referencias SHA, el permiso mínimo y el timeout.
- El workflow no recibe secretos de Vercel/Neon ni tiene permisos de escritura en el repositorio.


### Datos de URL para la futura configuración Auth0 (sin secretos)

- Dominio estable de Preview para esta rama: `https://aetherterm-global-git-chatpt-v1-11-s-34ed16-aether-term-global.vercel.app`. Es preferible usar este alias de rama en `AUTH0_BASE_URL` del entorno Preview, en vez de la URL única de cada despliegue, que cambia con cada commit.
- Preview Allowed Callback URL: `https://aetherterm-global-git-chatpt-v1-11-s-34ed16-aether-term-global.vercel.app/api/auth/callback`.
- Preview Allowed Logout URL: `https://aetherterm-global-git-chatpt-v1-11-s-34ed16-aether-term-global.vercel.app/logged-out.html`.
- Producción `AUTH0_BASE_URL`: `https://aetherterm-global.vercel.app`.
- Producción Allowed Callback URL: `https://aetherterm-global.vercel.app/api/auth/callback`.
- Producción Allowed Logout URL: `https://aetherterm-global.vercel.app/logged-out.html`.
- Estos valores son referencias de configuración, no se han aplicado en Auth0 ni en Vercel. No incluir aquí client secret ni `AUTH_SESSION_SECRET`.


### Validación CI tras fijar las acciones — 17 de diciembre de 2026

- El workflow endurecido, con acciones fijadas por SHA, permisos `contents: read` y timeout de 10 minutos, ha pasado tanto en push como en pull request.
- Commit `9ce801fbb3dfde0e5b4c42534b28f345d771ae57`: **95 pruebas correctas, 0 fallidas**, sintaxis correcta y `npm audit --omit=dev --audit-level=high` con **0 vulnerabilidades** (push run 506 y PR run 507).


## Entorno Live/Demo explícito para Trading 212 — 17 de diciembre de 2026

### Hallazgo

- Las rutas de Trading 212, snapshots y cron interpretaban la ausencia de `T212_ENV` como `live`. Aunque la cadena era válida, podía dirigir accidentalmente las credenciales al entorno real si el propietario olvidaba declarar si la clave correspondía a Live o Demo.

### Corrección

- `api/t212.js`, `api/snapshots.js` y `api/cron-snapshots.js` ya no asumen Live cuando falta la variable. Solo aceptan `T212_ENV=live` o `T212_ENV=demo` explícitamente.
- `lib/snapshot-identity.js` rechaza también un entorno ausente, para que la identidad histórica nunca se derive silenciosamente en el entorno equivocado.
- `api/integrations/status.js` informa de Trading 212 como no configurado si falta `T212_ENV`; no muestra un falso estado Live.
- Se mantiene el valor por defecto histórico de `deriveCanonicalAccountId` para compatibilidad con cálculos antiguos, pero los endpoints operativos ya validan el entorno antes de invocarlo.
- Se añaden pruebas que verifican el rechazo de entorno ausente en conexión, snapshots, cron y resolver de identidad, sin realizar llamadas externas ni tocar Neon.


### Cobertura de Preview tras exigir T212_ENV explícito — 17 de diciembre de 2026

- El head de código `38833580d454234f7018613ef19928b655b23ef7` exige ahora `T212_ENV` explícito. GitHub Actions push run 521 y PR run 522: **96 pruebas correctas, 0 fallidas**, sintaxis correcta y `npm audit` con **0 vulnerabilidades**.
- La consulta de despliegues Vercel no encontró un Preview para ese head. El último Preview READY sigue siendo el commit `48db1400f79e4a237b1338135924ae619f250224`, anterior a esta última protección de entorno.
- Por tanto, el Preview existente sirve para revisar el resto de cambios, pero no debe usarse para validar la nueva regla Live/Demo ni para conectar Trading 212 real. Hace falta un Preview actualizado cuando Git Integration vuelva a generar uno o se autorice un nuevo intento de despliegue.


## Validación adicional del claim azp en Auth0 — 17 de diciembre de 2026

- La revisión de la validación OIDC detectó que `azp` solo se comprobaba cuando el ID token contenía varias audiencias. Si Auth0 incluía `azp` con una sola audiencia y un valor distinto del Client ID, se aceptaba.
- Ahora se rechaza cualquier `azp` presente que no coincida con el Client ID, además de seguir exigiéndolo cuando hay varias audiencias.
- Se añade una prueba criptográfica RS256 con un token firmado válido en todo lo demás, pero con `azp` incorrecto y audiencia única; debe rechazarse.


### Validación CI de la revisión Auth0 `azp` — 17 de diciembre de 2026

- El commit `a36e6a8cd2f3cf86e80ca3cf80a0d5e1faa887ca` ha pasado en push run 529 y PR run 530: **96 pruebas correctas, 0 fallidas**, sintaxis correcta y `npm audit --omit=dev --audit-level=high` con **0 vulnerabilidades**.
- El Preview READY conocido (`48db1400f79e4a237b1338135924ae619f250224`) también es anterior a esta comprobación de `azp` y a la exigencia de `T212_ENV`; no contiene esas dos últimas protecciones.

## Migración de Tailwind a CSS compilado local — 17 de diciembre de 2026

- Se elimina Tailwind Play CDN del HTML y se deja de ejecutar la configuración de Tailwind en el navegador.
- Se fija `tailwindcss` en la versión exacta `3.4.17` como dependencia de desarrollo. `package-lock.json` incluye el árbol de dependencias con versiones e integridades, manteniendo `@vercel/functions` como dependencia de ejecución.
- Se añade `tailwind.config.cjs` compatible con la CLI y `tailwind.input.css` como entrada de compilación. El CSS generado se conserva como `tailwind.css`, de modo que el despliegue estático puede servirlo sin depender de un CDN ni requerir una compilación durante el despliegue.
- `index.html` carga `tailwind.css` antes de `styles.css`, preservando la precedencia de los estilos propios de AetherTerm.
- El service worker precarga el CSS compilado y cambia el nombre de caché para invalidar los recursos anteriores.
- Se retira el origen de Tailwind CDN de `script-src` en CSP. La política continúa en `Report-Only`; no se ha activado todavía el bloqueo estricto.
- CI ejecuta `npm ci`, reconstruye el CSS y comprueba que el resultado coincide con el archivo versionado. También audita dependencias de producción y desarrollo.
- GitHub Actions en el commit `e876ece9217bf41cbe7f14e717f1eb10df44ecc3`: **96 pruebas correctas, 0 fallidas**, CSS reproducible y auditoría npm con **0 vulnerabilidades** (push run 50002516381 y PR run 50002523408).

### Validación todavía pendiente

- No se ha hecho una comprobación visual en navegador tras retirar el CDN. Debe revisarse en la futura Preview, especialmente el diseño responsive, los modales, los gráficos y los componentes que se renderizan dinámicamente.
- No se ha activado CSP en modo enforcement. Antes hay que recopilar y revisar los reportes de scripts, fuentes, estilos, conexiones y widgets de terceros.
- No se ha usado Vercel para esta migración; la validación de despliegue queda reservada para la versión candidata final.

## Inventario estático de orígenes CSP tras retirar Tailwind CDN — 17 de diciembre de 2026

- Se ha contrastado el inventario de recursos del cliente con la CSP actual:
  - Scripts: Three.js desde cdnjs, TopoJSON desde jsDelivr y widgets TradingView desde `s3.tradingview.com`.
  - Datos geográficos: dataset World Atlas desde jsDelivr mediante `connect-src`.
  - Tipografías: hoja de estilos desde Google Fonts y fuentes desde `fonts.gstatic.com`.
  - TradingView utiliza además frames, imágenes y conexiones a sus dominios de widgets.
- Los orígenes identificados están contemplados en las directivas correspondientes de la política Report-Only. Se añade una prueba de regresión para evitar que futuros cambios de recursos externos queden fuera del inventario estático.
- Esta comprobación no acredita el comportamiento de red de todos los widgets en ejecución: TradingView puede utilizar subdominios o recursos adicionales. La CSP permanece deliberadamente en Report-Only hasta revisar informes reales de navegador.
