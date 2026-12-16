# Revisión de seguridad y plan de endurecimiento — AetherTerm GLOBAL v1.11

Estado: diagnóstico inicial. Este documento no implica que la autenticación segura esté implantada.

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
- El frontend actual no proporciona un mecanismo de sesión autenticada que sustituya de forma segura ese token.
- En modo cliente, ambas rutas pueden recibir credenciales desde el navegador.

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

## Decisiones y dependencias pendientes antes de implementar el login

- Elegir proveedor de identidad y comprobar compatibilidad/coste con Vercel Hobby y el dominio actual.
- Confirmar si el usuario acepta que el acceso privado se gestione con una cuenta externa (OIDC) o prefiere otra solución gestionada.
- Confirmar configuración real de Neon y el esquema desplegado; no se ha consultado ni modificado la base de datos.
- Definir cómo se almacenará la credencial T212 de propietario en servidor y cómo se rotará/revocará.
- Diseñar migración de identidad de snapshots sin perder histórico ni mezclar cuentas.

## Orden de trabajo y criterios de aceptación

### Fase A — Identidad y sesión
- Implementar login/logout y middleware común.
- Rechazar por defecto las rutas privadas sin sesión válida.
- Probar sesión ausente, inválida, expirada y revocada; cookies y CSRF.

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
- GitHub Actions: 9 pruebas, 9 correctas, 0 fallidas en la ejecución verificada.

### Riesgos que siguen abiertos

- La autenticación de propietario todavía no está implantada; la aplicación no debe considerarse privada solo por estar en una URL poco conocida.
- Las claves Gemini y Trading 212 todavía tienen rutas de uso/almacenamiento desde el navegador. La migración completa a credenciales de servidor depende de integrar primero una sesión segura.
- La identidad de snapshots sigue derivándose de credenciales/valores recibidos, no de una sesión autenticada. No habilitar multiusuario ni considerar terminado el aislamiento.
- No se ha probado la integración real con cuentas Trading 212 ni con una base Neon desplegada.
- No se ha activado ni probado la programación automática de snapshots en Vercel.
