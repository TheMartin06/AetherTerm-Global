export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido", items: [] });
  }

  const clientKey = String(req.body?.apiKey || "").trim();
  const usingServerKey = !clientKey;

  if (usingServerKey) {
    const expectedToken = (process.env.APP_TOKEN || "").trim();
    const sentToken = (req.headers["x-app-token"] || "").toString().trim();
    if (!expectedToken || sentToken !== expectedToken) {
      return res.status(401).json({ error: "No autorizado: token de aplicación inválido o ausente.", items: [] });
    }
  }

  const apiKey = (clientKey || process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(501).json({ error: "GEMINI_API_KEY no configurada", items: [] });
  }

  const mode = req.body?.mode || "news";
  const assetContext = String(req.body?.assetContext || "").trim().slice(0, 140);
  const symbolContext = String(req.body?.symbolContext || "").trim().slice(0, 60);
  const marketData = String(req.body?.marketData || "").trim().slice(0, 220);
  const headlinesText = String(req.body?.headlinesText || "").trim().slice(0, 1200);
  const dateContext = String(req.body?.dateContext || new Date().toISOString().slice(0, 10)).slice(0, 40);
  const articles = Array.isArray(req.body?.articles) ? req.body.articles.slice(0, 10) : [];

  const prompt = mode === "situation"
    ? `Eres un analista financiero senior. Responde en español natural, directo y concreto, sin frases hechas ni avisos genéricos.
Fecha actual: ${dateContext}.
Activo: "${assetContext}" | Símbolo/Bolsa: ${symbolContext || "Global"} | Cotización hoy: ${marketData || "dato intradía en curso"}.
Titulares recientes:
${headlinesText || "(Sin titulares directos en este instante; analiza el negocio real de esta empresa/ETF/índice, su exposición geográfica, sectorial, divisa y catalizadores actuales)."}

Devuelve un JSON válido con estas claves exactas:
{
  "situationTitle": "Claves y análisis de ${assetContext} (${dateContext})",
  "situationSummary": "4 a 5 frases concretas explicando el modelo de negocio o composición de este activo, qué factores macro, de tipos o sectoriales le afectan hoy, el papel de su divisa y qué niveles o riesgos vigilar.",
  "bias": "Alcista" | "Neutral / Consolidación" | "Volátil / Cautela",
  "keyDrivers": ["Catalizador real 1", "Factor divisa/sector 2", "Riesgo clave 3"],
  "region": "🌍 País/Ciudad sede principal del activo",
  "lat": 40.71,
  "lng": -74.0,
  "hubKey": "NEWYORK",
  "impactLevel": "high"
}`
    : `Traduce al español y analiza estas noticias financieras (${dateContext}).
Para CADA noticia devuelve un objeto JSON en un array con:
- idx: índice original
- titleEs: titular traducido al español de forma natural
- summaryEs: explicación clara en español (2-3 frases distintas al titular, explicando el contexto y su posible efecto en bolsa/sector, SIN repetir el titular)
- region: bandera + ciudad y país REAL de la noticia (ej. "🇵🇹 Lisboa / Europa", "🇪🇸 Madrid, España", "🇺🇸 Nueva York, EE.UU.", "🇬🇧 Londres, Reino Unido", "🇩🇪 Fráncfort, Alemania")
- lat: latitud numérica del lugar real de la noticia
- lng: longitud numérica del lugar real de la noticia
- hubKey: "SHANGHAI", "LONDON", "NEWYORK", "FRANKFURT", "TOKYO" o "SANTIAGO"
- impactLevel: "critical", "high" o "medium"
- asset: etiqueta corta (máx 10 caracteres, ej. "BANCA EU", "IBEX 35", "ADC", "ORO") acorde al contenido real de esa noticia
- direction: "up", "down" o "neutral"
- impactLabel: etiqueta corta ej. "Banca EU ↔" o "IBEX 35 ↔"
- tvSymbol: símbolo TradingView si aplica

Noticias:
${JSON.stringify(articles)}`;

  try {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });

    if (!response.ok) {
      return res.status(502).json({ error: `Gemini HTTP ${response.status}`, items: [] });
    }

    const data = await response.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = raw ? JSON.parse(raw) : null;

    if (mode === "situation") {
      return res.status(200).json({ situation: parsed || null });
    }
    return res.status(200).json({ items: Array.isArray(parsed) ? parsed : [] });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error analizando", items: [] });
  }
}
