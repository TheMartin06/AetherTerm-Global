# AetherTerm GLOBAL v1.15.1 — Lista de Validaciones del Propietario

Este documento recoge **únicamente** las verificaciones que requieren la intervención directa del propietario. No compartas nunca claves API, contraseñas, tokens, cookies ni extractos financieros sin anonimizar.

---

## 1. Validación interactiva de Preview (`v1.15.1`) y Auth0

**Dónde:** Navegador habitual (ordenador o móvil) en `https://aetherterm-global-preview.vercel.app/`

1. **Superar Vercel SSO:** abre `https://aetherterm-global-preview.vercel.app/` e inicia sesión en Vercel SSO si te lo solicita.
   - *Resultado esperado:* redirección automática a la pantalla de inicio de sesión de Auth0 sin errores `4xx`/`5xx`.
2. **Iniciar sesión en Auth0:** autentícate con tu cuenta de propietario autorizada.
   - *Resultado esperado:* vuelta limpia a `https://aetherterm-global-preview.vercel.app/` con la terminal cargada y sesión activa.
3. **Comprobar el banner de Preview:** observa la cabecera fija superior.
   - *Resultado esperado:* visible el distintivo **`PREVIEW · T212 LIVE (SOLO LECTURA)`** y el indicador de refresco en modo **`Manual`** (sin polling automático cada 60 s).
4. **Comprobar cartera, posiciones y rendimiento:** revisa valoración total, posiciones abiertas, dividendos, transacciones, XIRR y tarjeta de componentes de rendimiento.
   - *Resultado esperado:* cifras reales cargadas sin errores en consola ni mensajes técnicos internos; comprobar si la inclusión de `fill.taxes[]` modifica el residual histórico (`−4,48 EUR` en `dev37`), manteniendo el estado `Parcial` si persiste diferencia > `0,02 EUR`.
5. **Comprobar actualización manual:** pulsa el botón **`Actualizar`** en la cabecera (y opcionalmente vuelve a pulsarlo antes de 5 s).
   - *Resultado esperado:* respeta el enfriamiento de 5 s sin disparar ráfagas ni errores `500`; tras > 5 s actualiza correctamente.
   - *No solicites exportaciones CSV* desde el modal (en Preview están bloqueadas por defecto con `403`).
6. **Comprobar móvil y PWA (opcional):** abre la URL en pantalla estrecha o modo responsive del navegador.
   - *Resultado esperado:* pestañas móviles (`Gráfico`, `Noticias`, `Mapa 3D`, `Cartera`, `Análisis`) legibles y sin desbordes.
7. **Cerrar sesión y verificar invalidación:** pulsa **`Cerrar sesión`** en la cabecera.
   - *Resultado esperado:* redirección a `/logged-out.html`; al recargar `https://aetherterm-global-preview.vercel.app/` o intentar abrir `/api/auth/session` vuelve a exigir autenticación; en DevTools → Application → Local Storage han desaparecido `aetherterm_t212_history_progress_v1` y `aetherterm_daily_snapshots_v1` (manteniendo intactas tus notas/favoritos no sensibles).

---

## 2. Verificación de permisos (*scopes*) de la API Key de Trading 212

**Dónde:** Panel oficial de Trading 212 → **Settings → API (Beta)** (cuenta Live).

1. Revisa los permisos habilitados en la API Key configurada actualmente en Vercel.
   - *Resultado esperado:*
     - **Account data:** habilitado (lectura).
     - **History:** habilitado (lectura).
     - **Orders / Trading (ejecución, cancelación o modificación de órdenes):** **DESACTIVADO**.
2. *(Opcional, recomendado para `v1.15.2`)*: anotar si deseas crear una segunda API Key **solo lectura** dedicada exclusivamente al entorno `Preview` en Vercel para desacoplar completamente la rotación y auditoría frente a Production.
3. **No pegues ni compartas la clave ni el secreto en el chat ni en GitHub.** Confirma únicamente si *Orders* está desactivado.

---

## 3. Extractor T-05 (`v3.2.1`) y datos anonimizados para investigar `−4,48 EUR`

El archivo `t212_t05_diagnostic_extractor_v3_2_1.mjs` no se encuentra en el repositorio local ni en `Downloads` (estaba en la VM remota previa). Para explicar documentalmente cada céntimo del residual sin adivinar:

1. **Localizar el extractor:** recupera `t212_t05_diagnostic_extractor_v3_2_1.mjs` en un directorio local privado **fuera** del repositorio Git.
2. **Obtener los CSV oficiales de Trading 212:** descarga desde la app/web de Trading 212 los CSV históricos completos de la cuenta (mismo rango histórico que cubre el dashboard) en ese mismo directorio privado fuera de Git.
3. **Ejecutar el extractor en una shell temporal** (usando únicamente una API Key **solo lectura** — *Account data* + *History* — y sin pasar claves como argumentos CLI):
   - En PowerShell (variables solo en memoria de esa sesión):
     ```powershell
     $env:T212_ENV = "live"
     $env:T212_API_KEY = "<tu_api_key_solo_lectura>"
     $env:T212_API_SECRET = "<tu_api_secret>"
     node .\t212_t05_diagnostic_extractor_v3_2_1.mjs --csv "<ruta_csv>" --out .\v1_15_t05_anonymized_payload.json
     Remove-Item Env:T212_ENV, Env:T212_API_KEY, Env:T212_API_SECRET
     ```
   - *Resultado esperado:* se genera `v1_15_t05_anonymized_payload.json` (el extractor ejecuta `assertNoLeaks` antes de escribir y aborta si detecta fugas).
4. **Qué compartir:** revisa visualmente que `v1_15_t05_anonymized_payload.json` no contiene claves, correos ni identificadores personales y comparte **únicamente** ese archivo JSON anonimizado.
   - **Nunca compartas** los CSV originales sin anonimizar, `T212_API_KEY`, `T212_API_SECRET` ni cabeceras `Authorization`.

---

## 4. Decisiones reservadas exclusivamente al propietario

1. Confirmar el resultado de los puntos 1 y 2 para dar por validada `v1.15.1` en Preview.
2. Decidir si y cuándo pasar **PR `#7`** y **PR `#8`** de *Draft* a *Ready for review*, fusionar a `main` y promocionar a **Production** (actualmente intacta en `v1.14.0`, commit `eeca991`).
3. Autorizar expresamente qué bloques de [V1_15_2_TECHNICAL_ROADMAP.md](./V1_15_2_TECHNICAL_ROADMAP.md) (separación Auth0, clave T212 Preview, limpieza de `gitBranch`/alias demo en Vercel, migración `schedule/v1beta`) deseas ejecutar en `v1.15.2`.
