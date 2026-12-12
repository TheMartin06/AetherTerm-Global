# 🌐 AetherTerm Global

**AetherTerm Global** es una terminal financiera personal y panel de seguimiento de mercados desarrollada en JavaScript puro (sin paso de compilación/build) y desplegada en Vercel. Integra seguimiento de cartera real, gráficos en vivo, cálculo automático de gestión de riesgo y un globo terráqueo 3D interactivo sincronizado con noticias financieras analizadas por inteligencia artificial.

## ✨ Características principales

* **Globo Terráqueo 3D Interactivo (Three.js + TopoJSON):** Visualización de focos geográficos de noticias financieras y conexión con los principales centros financieros mundiales.
* **Gráficos en Vivo y Respaldo:** Integración con widgets de TradingView y gráfico de respaldo automático basado en datos históricos/intradía de Yahoo Finance para activos restringidos.
* **Sincronización con Trading 212:** Lectura en tiempo real del saldo disponible, capital invertido, P&L no realizado y posiciones abiertas.
* **Calculadora Automática de Riesgo (1,5 %):** Cálculo exacto de tamaño de posición, exposición en euros y Take Profit (ratio 1:2) tanto para cuentas *Invest (1:1)* como *CFD*, con conversión de divisa automática.
* **Radar de Noticias e IA (Gemini):** Agregación de titulares financieros (Google News RSS y Yahoo Finance) traducidos, resumidos y contextualizados por modelos Gemini con caché en sesión.
* **PWA (Progressive Web App):** Instalable en escritorio y móvil con soporte offline para recursos estáticos mediante Service Worker.

---

## ⚙️ Variables de Entorno (Vercel)

Para que las funciones serverless (`api/`) funcionen con tus credenciales en el servidor, configura las siguientes variables en **Vercel → Project Settings → Environment Variables**:

| Variable | Obligatoria | Descripción |
| :--- | :---: | :--- |
| `APP_TOKEN` | **Sí** | Token de seguridad propio. Protege los endpoints cuando usan las claves del servidor. |
| `T212_API_KEY` | Opcional* | API Key de Trading 212 (modo solo lectura). |
| `T212_API_SECRET` | Opcional | API Secret de Trading 212 (si tu clave lo requiere). |
| `T212_ENV` | Opcional | Entorno de Trading 212: `live` (por defecto) o `demo`. |
| `GEMINI_API_KEY` | Opcional* | Clave de API de Google AI Studio para el análisis de noticias. |

*\*Nota: Si no configuras `T212_API_KEY` o `GEMINI_API_KEY` en el servidor, puedes introducirlas directamente desde la interfaz web de la terminal (se guardan únicamente en el `localStorage` de tu navegador).*

---

## 🚀 Despliegue en Vercel

1. Sube este repositorio a tu cuenta de **GitHub**.
2. Inicia sesión en [Vercel](https://vercel.com) e importa el repositorio.
3. En **Framework Preset**, selecciona **Other** (no requiere comando de build ni carpeta de salida).
4. Añade las variables de entorno en la configuración del proyecto y pulsa **Deploy**.
5. Si modificas variables de entorno más adelante, recuerda ejecutar un **Redeploy** para aplicar los cambios.

---

## 🧪 Ejecutar los tests unitarios

El proyecto incluye pruebas unitarias para la lógica financiera utilizando el corredor nativo de Node.js (sin dependencias externas, requiere Node.js v18 o superior):

```bash
node --test calc.test.js
```

---

## ⚠️ Aviso Legal

**AetherTerm Global es una herramienta estrictamente informativa, educativa y de gestión personal.** Ningún dato, gráfico, cálculo de tamaño de posición ni análisis generado por inteligencia artificial constituye asesoramiento financiero, recomendación de inversión ni incitación a la compra o venta de activos financieros. Opera bajo tu propia responsabilidad.
