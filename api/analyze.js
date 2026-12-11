export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido", items: [] });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(501).json({ error: "GEMINI_API_KEY no configurada en el servidor", items: [] });
  }

  const mode = req.body?.mode || "news";
  const assetContext = String(req.body?.assetContext || "").trim().slice(0, 120);
  const symbolContext = String(req.body?.symbolContext || "").trim().slice(0, 60);
  const dateContext = String(req.body?.dateContext || new Date().toISOString().slice(0, 10)).slice(0, 30);
  const articles = Array.isArray(req.body?.articles) ? req.body.articles.slice(0, 10) : [];

  const prompt = mode === "situation"
    ? `Eres un analista financiero claro y directo en español. Hoy es ${dateContext}.
Analiza el estado actual del activo "${assetContext || "mercado"}" (símbolo/mercado: ${symbolContext || "global"}) teniendo en cuenta su sector, geografía, ciclo actual y factores que lo mueven hoy.
Devuelve un objeto JSON con estas claves exactas:
{
  "situationTitle": "Situación y claves hoy para ${assetContext || "este activo"}",
  "situationSummary": "Análisis claro y específico en 3-5 frases sobre qué mueve hoy a este activo, su contexto de mercado/bolsa y qué vigilar.",
  "bias": "Alcista / Vigilar" | "Neutral / Rango" | "Precaución / Riesgo",
  "keyDrivers": ["Catalizador 1", "Catalizador 2", "Riesgo clave"],
  "region": "🇺🇸 Nueva York / Mercado Global",
  "lat": 40.71,
  "lng": -74.0,
  "hubKey": "NEWYORK",
  "impactLevel": "high"
}`
    : `Analiza estas noticias financieras en español claro (fecha de referencia: ${dateContext}). Para cada noticia devuelve un objeto JSON en un array con:
- idx: índice original
- titleEs: titular traducido/adaptado a español claro
- summaryEs: resumen claro y completo en español (2-3 frases) sin recortes sobre qué ocurre y cómo afecta al mercado
- region: bandera + ciudad y país principal (ej. "🇨🇳 Shanghái, China", "🇪🇸 Madrid, España", "🇺🇸 Washington, EE.UU.")
- lat: latitud numérica
- lng: longitud numérica
- hubKey: "SHANGHAI", "LONDON", "NEWYORK", "FRANKFURT", "TOKYO" o "SANTIAGO"
- impactLevel: "critical", "high" o "medium"
- asset: etiqueta corta del activo o tema
- direction: "up", "down" o "neutral"
- impactLabel: etiqueta corta ej. "Oro ↑" o "Bolsa ↔"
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
