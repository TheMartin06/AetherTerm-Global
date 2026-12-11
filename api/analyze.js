export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido", items: [] });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(501).json({ error: "GEMINI_API_KEY no configurada en el servidor", items: [] });
  }

  const articles = Array.isArray(req.body?.articles) ? req.body.articles.slice(0, 10) : [];
  if (!articles.length) {
    return res.status(200).json({ items: [] });
  }

  const prompt = `Analiza estas noticias financieras. Para cada una devuelve un objeto JSON en un array con:
- idx: índice original
- titleEs: titular traducido/adaptado a español claro
- summaryEs: resumen de 1-2 frases en español sobre su efecto en el mercado
- region: bandera + ciudad y país principal (ej. "🇨🇳 Shanghái, China", "🇪🇸 Madrid, España", "🇺🇸 Washington, EE.UU.")
- lat: latitud numérica
- lng: longitud numérica
- hubKey: "SHANGHAI", "LONDON", "NEWYORK", "FRANKFURT", "TOKYO" o "SANTIAGO"
- impactLevel: "critical", "high" o "medium"
- asset: "ORO", "PLATA", "NDX", "INDRA", "EURUSD" o "BRENT"
- direction: "up", "down" o "neutral"
- impactLabel: etiqueta corta ej. "Oro XAU ↑ Alcista"
- tvSymbol: "OANDA:XAUUSD", "OANDA:XAGUSD", "NASDAQ:NDX", "BME:IDR", "FX:EURUSD" o "TVC:UKOIL"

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
    const parsed = raw ? JSON.parse(raw) : [];
    return res.status(200).json({ items: Array.isArray(parsed) ? parsed : [] });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error analizando noticias", items: [] });
  }
}
