# AetherTerm GLOBAL v1.12 — guía de migración manual de Neon

> **Estado: pendiente de autorización.** Esta guía no ejecuta ninguna consulta ni modifica Neon. No apliques la migración hasta que la fase v1.12 esté cerrada y exista autorización expresa.

## Qué añade

El archivo `migrations/001_portfolio_position_snapshots.sql` crea únicamente:

- `public.portfolio_position_snapshots`: una cabecera diaria por cuenta y fecha, con divisa, valoración reportada, suma de posiciones, estado y conciliación.
- `public.portfolio_position_snapshot_items`: el detalle de instrumentos vinculado a la cabecera.
- `idx_position_snapshots_account_date`: índice para consultar el histórico por cuenta y fecha.

No modifica ni recrea las tablas históricas agregadas de v1.11. El SQL está dentro de una transacción y usa `IF NOT EXISTS` para tablas e índice.

## Antes de ejecutarla

1. Confirma cuál es el proyecto, la rama de base de datos y la base de datos exacta de Neon que corresponde al `DATABASE_URL` usado por el despliegue que se activará al final. No publiques ni pegues la URL de conexión en GitHub, chats ni capturas.
2. Comprueba que estás en el entorno previsto. No ejecutes el SQL en una rama de Preview o en una base distinta por error.
3. Conserva una copia de seguridad o un punto de restauración adecuado para esa base antes de hacer cambios de esquema.
4. Comprueba que el fichero versionado en la rama del PR es exactamente `migrations/001_portfolio_position_snapshots.sql`. No copies versiones antiguas ni reconstruyas las sentencias a mano.

## Aplicación manual

Cuando se autorice:

1. Abre el SQL Editor del proyecto y la rama de Neon que hayas confirmado.
2. Selecciona la base de datos correcta.
3. Copia el contenido completo del fichero `migrations/001_portfolio_position_snapshots.sql` desde el repositorio.
4. Revisa que el comentario inicial dice **MANUAL MIGRATION ONLY** y que el script contiene `BEGIN;` y `COMMIT;`.
5. Ejecuta el fichero completo una vez. No ejecutes fragmentos aislados ni modifiques las sentencias antes de hacerlo.

La aplicación web y el cron no ejecutan este DDL por su cuenta. Si hay un error, detente y conserva el mensaje exacto; no intentes compensarlo borrando tablas ni ejecutando comandos alternativos.

## Comprobaciones posteriores

En el mismo SQL Editor y en la misma base, ejecuta esta consulta de solo lectura:

```sql
SELECT
  to_regclass('public.portfolio_position_snapshots') AS header_table,
  to_regclass('public.portfolio_position_snapshot_items') AS items_table;
```

**Resultado esperado:** ambos campos devuelven el nombre de su tabla, no `NULL`.

Verifica también el índice:

```sql
SELECT indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'portfolio_position_snapshots'
  AND indexname = 'idx_position_snapshots_account_date';
```

**Resultado esperado:** una fila con `idx_position_snapshots_account_date`.

Y comprueba el estado inicial de las tablas:

```sql
SELECT COUNT(*) AS snapshot_headers
FROM public.portfolio_position_snapshots;

SELECT COUNT(*) AS snapshot_items
FROM public.portfolio_position_snapshot_items;
```

**Resultado esperado en una migración nueva:** ambas cuentas son cero. Si no lo son, no borres nada: podría existir información previa y habrá que revisar el entorno antes de continuar.

## Qué ocurre después

- El cron comprueba las dos tablas con `to_regclass` antes de llamar a `/equity/positions`. Si una falta, conserva el snapshot agregado existente, informa `schema_not_initialized` y omite la captura detallada; nunca crea las tablas.
- La lectura del histórico detallado es un GET privado protegido por sesión de propietario y no escribe en Neon.
- La migración por sí sola no despliega código ni activa llamadas nuevas a Trading 212. La funcionalidad empezará a usarse cuando la versión correspondiente se integre y despliegue de forma autorizada.
- La primera captura aparecerá cuando se ejecute el cron ya existente después de la activación del código. No se añade una programación nueva.

## No hacer

- No ejecutar el SQL en producción, Preview o una rama de Neon hasta confirmar expresamente cuál es el destino.
- No ejecutar `DROP TABLE`, `TRUNCATE` ni comandos de limpieza para intentar corregir errores.
- No introducir credenciales ni URLs de conexión en el repositorio.
- No activar despliegues ni cambiar variables de entorno como parte de esta migración sin autorización independiente.
