(() => {
  const host = window.location.hostname;
  if (!host.startsWith("aetherterm-global-git-demo-full-app-public-") || !host.endsWith(".vercel.app")) return;
  window.AETHERTERM_DEMO_MODE = true;
  document.documentElement.dataset.demoMode = "true";
  const style = document.createElement("style");
  style.textContent = `
    #aetherterm-demo-ribbon{position:relative;z-index:60;display:flex;align-items:center;justify-content:center;gap:9px;flex-wrap:wrap;padding:8px 12px;background:#302512;border-bottom:1px solid #806125;color:#ffe2a1;font:600 11px ui-monospace,monospace;text-align:center}
    #aetherterm-demo-ribbon strong{color:#ffd05c;letter-spacing:.08em}
    #aetherterm-demo-ribbon span{color:#e8d9b8;font-weight:400}
  `;
  document.head.appendChild(style);
  const ribbon = document.createElement("div");
  ribbon.id = "aetherterm-demo-ribbon";
  ribbon.innerHTML = '<strong>DEMO PÚBLICA</strong><span>Datos ficticios · Sin conexión a brokers ni cuentas privadas · Las operaciones están desactivadas</span>';
  document.body.prepend(ribbon);
  const subtitle = document.querySelector("header p");
  if (subtitle) subtitle.textContent = "Modo demostración · Datos de cartera simulados · Mercados y gráficos";
  const liveBadge = Array.from(document.querySelectorAll("header span")).find(el => el.textContent.trim() === "En vivo");
  if (liveBadge) liveBadge.textContent = "Demo";
  const t212Label = document.getElementById("t212-btn-label");
  if (t212Label) t212Label.textContent = "Cartera demo";
})();
