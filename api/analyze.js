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
  const articles = Array.isArray(req.body?.articles) ? req.body.articles.slice(0, 10) : [];

  const prompt = mode === "situation"
    ? `Eres un analista financiero claro y directo en español. No hay titulares recientes hoy para el activo "${assetContext || "mercado"}".
Genera un informe breve de situación actual de este activo en formato JSON con estas claves exactas:
{
  "situationTitle": "Situación y catalizadores de ${assetContext || "este activo"}",
  "situationSummary": "Explicación clara en 3-4 frases de qué suele mover a este activo, qué vigilar en su sector/divisa y cómo gestionar el riesgo.",
  "bias": "Alcista / Vigilar" | "Neutral / Rango" | "Precaución / Riesgo",
  "keyDrivers": ["Catalizador 1", "Catalizador 2", "Riesgo clave"],
  "region": "🇺🇸 Nueva York / Mercado Global",
  "lat": 40.71,
  "lng": -74.0,
  "hubKey": "NEWYORK",
  "impactLevel": "high"
}`
    : `Analiza estas noticias financieras en español claro. Para cada noticia devuelve un objeto JSON en un array con:
- idx: índice original
- titleEs: titular traducido/adaptado a español claro
- summaryEs: resumen completo y claro en español (2-3 frases) sin recortes sobre qué ocurre y cómo afecta al mercado
- region: bandera + ciudad y país principal (ej. "🇨🇳 Shanghái, China", "🇪🇸 Madrid, España", "🇺🇸 Washington, EE.UU.")
- lat: latitud numérica
- lng: longitud numérica
- hubKey: "SHANGHAI", "LONDON", "NEWYORK", "FRANKFURT", "TOKYO" o "SANTIAGO"
- impactLevel: "critical", "high" o "medium"
- asset: etiqueta corta del activo o tema
- direction: "up", "down" o "neutral"
- impactLabel: etiqueta corta ej. "Oro ↑" o "Bolsa ↔"
- tvSymbol: símbolo TradingView si aplica (ej. "OANDA:XAUUSD", "TVC:IBEX", "BME:IDR")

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
