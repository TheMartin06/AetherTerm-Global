import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const vercelConfig = JSON.parse(
  readFileSync(new URL("./vercel.json", import.meta.url), "utf8")
);

test("Vercel applies baseline security headers to every route", () => {
  assert.ok(Array.isArray(vercelConfig.headers));
  const globalRule = vercelConfig.headers.find((rule) => rule.source === "/(.*)");
  assert.ok(globalRule, "Debe existir una regla global para todas las rutas");

  const headers = Object.fromEntries(
    globalRule.headers.map(({ key, value }) => [key.toLowerCase(), value])
  );

  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(headers["x-frame-options"], "DENY");
  assert.equal(headers["referrer-policy"], "strict-origin-when-cross-origin");
  assert.equal(headers["strict-transport-security"], "max-age=31536000");
  assert.match(headers["permissions-policy"], /camera=\(\)/);
  assert.match(headers["permissions-policy"], /microphone=\(\)/);
  assert.match(headers["permissions-policy"], /geolocation=\(\)/);
});

test("CSP se entrega solo en Report-Only y no bloquea la aplicación durante la auditoría", () => {
  const globalRule = vercelConfig.headers.find((rule) => rule.source === "/(.*)");
  const headers = Object.fromEntries(
    globalRule.headers.map(({ key, value }) => [key.toLowerCase(), value])
  );
  const policy = headers["content-security-policy-report-only"];

  assert.equal(typeof policy, "string");
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /base-uri 'self'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.doesNotMatch(policy, /https:\/\/cdn\.tailwindcss\.com/);
  assert.match(policy, /https:\/\/s3\.tradingview\.com/);
  assert.match(policy, /https:\/\/fonts\.googleapis\.com/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
  assert.equal(headers["content-security-policy"], undefined);
});


test("La CSP contempla los orígenes externos que usa la aplicación", () => {
  const globalRule = vercelConfig.headers.find((rule) => rule.source === "/(.*)");
  const headers = Object.fromEntries(
    globalRule.headers.map(({ key, value }) => [key.toLowerCase(), value])
  );
  const policy = headers["content-security-policy-report-only"];
  const directive = (name) => policy.split(";").map((part) => part.trim()).find((part) => part.startsWith(name + " ")) || "";

  assert.ok(directive("script-src").includes("'self'"), "script-src debe permitir 'self'");
  assert.ok(directive("script-src").includes("https://s3.tradingview.com"), "script-src debe permitir TradingView");
  assert.doesNotMatch(directive("script-src"), /cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/, "script-src no debe depender de CDN de Three.js ni TopoJSON");
  assert.ok(directive("style-src").includes("https://fonts.googleapis.com"));
  assert.ok(directive("font-src").includes("https://fonts.gstatic.com"));
  assert.doesNotMatch(directive("connect-src"), /cdn\.jsdelivr\.net/, "connect-src no debe depender de jsDelivr");
  assert.ok(directive("connect-src").includes("https://*.tradingview.com"));
  assert.ok(directive("frame-src").includes("https://*.tradingview.com"));
  assert.ok(directive("img-src").includes("'self'"));
  assert.ok(directive("img-src").includes("https://*.tradingview-widget.com"));
  assert.doesNotMatch(policy, /https:\/\/cdn\.tailwindcss\.com/);
});

test("Los renderizadores dinámicos de cartera y noticias no generan manejadores inline", () => {
  const appSource = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const newsSource = readFileSync(new URL("./news.js", import.meta.url), "utf8");

  for (const [name, source] of [["app.js", appSource], ["news.js", newsSource]]) {
    assert.doesNotMatch(source, /\bon(?:click|input|change|submit|keydown|keyup|focus|blur)\s*=/i, name + " no debe generar atributos de evento inline");
    assert.doesNotMatch(source, /\.onclick\s*=/i, name + " debe registrar eventos con addEventListener");
  }
});

test("Tailwind se compila localmente y la aplicación no depende de su CDN", () => {
  const indexHtml = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const tailwindConfig = readFileSync(new URL("./tailwind.config.cjs", import.meta.url), "utf8");
  const tailwindInput = readFileSync(new URL("./tailwind.input.css", import.meta.url), "utf8");
  const compiledStyles = readFileSync(new URL("./tailwind.css", import.meta.url), "utf8");
  const serviceWorker = readFileSync(new URL("./sw.js", import.meta.url), "utf8");

  assert.match(indexHtml, /<link rel="stylesheet" href="tailwind\.css" \/>/);
  assert.ok(indexHtml.indexOf('href="tailwind.css"') < indexHtml.indexOf('href="styles.css"'), "Los estilos propios deben conservar prioridad sobre Tailwind");
  assert.doesNotMatch(indexHtml, /cdn\.tailwindcss\.com|tailwind\.config\.js/);
  assert.match(tailwindConfig, /darkMode:\s*"class"/);
  assert.match(tailwindConfig, /fontFamily:/);
  assert.match(tailwindConfig, /term:\s*\{/);
  assert.match(tailwindInput, /@tailwind base;/);
  assert.match(tailwindInput, /@tailwind components;/);
  assert.match(tailwindInput, /@tailwind utilities;/);
  assert.ok(compiledStyles.length > 10000, "El CSS compilado no debe estar vacío ni ser un stub");
  for (const selector of [
    ".bg-term-bg",
    ".md\\:flex",
    ".text-emerald-400",
    ".text-rose-400",
    ".bg-emerald-400",
    ".bg-rose-400",
    ".bg-slate-600",
    ".bg-emerald-" + "950\\/40"
  ]) {
    assert.ok(compiledStyles.includes(selector), "Falta una utilidad necesaria en el CSS: " + selector);
  }
  assert.match(serviceWorker, /"\.\/tailwind\.css"/);
  assert.doesNotMatch(serviceWorker, /tailwind\.config\.js/);
});

test("El HTML estático no contiene manejadores inline y todas sus acciones están registradas externamente", () => {
  const indexHtml = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const eventSource = readFileSync(new URL("./index-events.js", import.meta.url), "utf8");
  const serviceWorker = readFileSync(new URL("./sw.js", import.meta.url), "utf8");

  assert.doesNotMatch(indexHtml, /\bon(?:click|input|change|submit|keydown|keyup|focus|blur)\s*=/i);
  const scriptTags = [...indexHtml.matchAll(/<script\b([^>]*)>/gi)].map((match) => match[1]);
  assert.ok(scriptTags.every((attributes) => /\bsrc\s*=/.test(attributes)), "Todos los scripts del HTML deben cargarse desde archivos externos");
  assert.doesNotMatch(indexHtml, /\bstyle\s*=/i, "El HTML no debe introducir estilos inline");
  assert.match(indexHtml, /<script src="index-events\.js"><\/script>/);
  assert.match(serviceWorker, /"\.\/index-events\.js"/);
  assert.doesNotMatch(eventSource, /\beval\s*\(|new Function/);

  const htmlIds = new Set([...indexHtml.matchAll(/data-csp-action="(\d+)"/g)].map((match) => match[1]));
  const registryIds = new Set([...eventSource.matchAll(/^  "(\d+)": \{/gm)].map((match) => match[1]));

  assert.equal(htmlIds.size, 118, "Debe conservar las 110 acciones previas más las 8 acciones de temas/preferencias UI (112-119)");
  assert.deepEqual([...htmlIds].sort((a, b) => Number(a) - Number(b)), [...registryIds].sort((a, b) => Number(a) - Number(b)));
});


test("Los renderizadores dinámicos no generan atributos style inline", () => {
  const appSource = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const styles = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

  assert.doesNotMatch(appSource, /\bstyle\s*=\s*["']/i, "app.js no debe generar atributos style inline");
  assert.doesNotMatch(appSource, /\.style\.cssText\s*=|setAttribute\(\s*["']style["']/i, "No debe reconstruir estilos inline mediante CSSOM de texto");
  assert.match(appSource, /stroke-dasharray/);
  assert.match(appSource, /bar-width-\$\{barWidthClass\}/);
  assert.match(styles, /\.bar-width-0\s*\{\s*width:\s*0%/);
  assert.match(styles, /\.bar-width-100\s*\{\s*width:\s*100%/);
});


test("El service worker nunca cachea documentos HTML protegidos por sesión", () => {
  const serviceWorker = readFileSync(new URL("./sw.js", import.meta.url), "utf8");

  assert.match(serviceWorker, /request\.mode\s*===\s*"navigate"/);
  assert.match(serviceWorker, /request\.destination\s*===\s*"document"/);
  assert.match(serviceWorker, /function isCacheableStaticAsset\(request, url\)/);
  assert.match(serviceWorker, /aetherterm-v1\.15\.1/);
  assert.match(serviceWorker, /"\.\/position-snapshot-trend-browser\.js"/);
  assert.match(serviceWorker, /"\.\/lib\/position-snapshot-trend\.js"/);
  assert.match(serviceWorker, /"\.\/lib\/position-snapshot-comparison\.js"/);
  assert.match(serviceWorker, /"\.\/lib\/portfolio-analytics\.js"/);
  assert.match(serviceWorker, /"\.\/lib\/backup-import\.js"/);
  assert.match(serviceWorker, /"\.\/lib\/performance-ledger\.js"/);
  assert.match(serviceWorker, /"\.\/lib\/modified-dietz\.js"/);
  assert.match(serviceWorker, /"\.\/lib\/performance-attribution\.js"/);
  assert.match(serviceWorker, /!isCacheableStaticAsset\(req, url\)/);
  assert.match(serviceWorker, /\["script", "style", "image", "font"\]\.includes\(request\.destination\)/);
  assert.match(serviceWorker, /url\.pathname\s*===\s*"\/manifest\.json"/);
});


test("Three.js, TopoJSON y cartografía mundial se sirven localmente sin CDN externos", () => {
  const indexHtml = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const appSource = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const globeBrowser = readFileSync(new URL("./globe-dual-mode-browser.js", import.meta.url), "utf8");

  assert.doesNotMatch(indexHtml, /cdn\.tailwindcss\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/);
  assert.doesNotMatch(appSource, /cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|world-atlas@2/);
  assert.match(indexHtml, /src="assets\/three\.min\.js"/);
  assert.match(indexHtml, /src="assets\/topojson-client\.min\.js"/);
  assert.match(globeBrowser, /\.\/assets\/countries-110m\.json/);
  assert.doesNotMatch(globeBrowser, /\bon(?:click|input|change|submit|keydown|keyup|focus|blur)\s*=/i);
});


test("La página de cierre de sesión es pública y no introduce scripts ni estilos inline", () => {
  const loggedOutHtml = readFileSync(new URL("./logged-out.html", import.meta.url), "utf8");
  const loggedOutCss = readFileSync(new URL("./logged-out.css", import.meta.url), "utf8");
  const middleware = readFileSync(new URL("./middleware.js", import.meta.url), "utf8");

  assert.match(loggedOutHtml, /href="\/logged-out\.css"/);
  assert.match(loggedOutHtml, /href="\/api\/auth\/login"/);
  assert.doesNotMatch(loggedOutHtml, /<script\b|\bon[a-z]+\s*=|\bstyle\s*=/i);
  assert.match(middleware, /"\/logged-out\.html"/);
  assert.match(middleware, /"\/logged-out\.css"/);
  assert.doesNotMatch(loggedOutCss, /url\(\s*https?:/i);
});


test("El workflow CI fija acciones externas, limita permisos y valida el build CSS", () => {
  const workflow = readFileSync(new URL("./.github/workflows/tests.yml", import.meta.url), "utf8");

  assert.match(workflow, /permissions:\s*\n\s+contents:\s*read/);
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
  assert.match(workflow, /timeout-minutes:\s*10/);
  assert.match(workflow, /npm run build:css/);
  assert.match(workflow, /git diff --exit-code -- tailwind\.css/);
  assert.match(workflow, /npm audit --audit-level=high/);
});

test("Tailwind permanece fijado a la versión compilada y conserva dependencias de ejecución", () => {
  const packageJson = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  const packageLock = JSON.parse(readFileSync(new URL("./package-lock.json", import.meta.url), "utf8"));

  assert.equal(packageJson.devDependencies.tailwindcss, "3.4.17");
  assert.equal(packageJson.dependencies["@vercel/functions"], "3.13.0");
  assert.equal(packageLock.packages["node_modules/tailwindcss"].version, "3.4.17");
  assert.equal(packageLock.packages[""].dependencies["@vercel/functions"], "3.13.0");
});
