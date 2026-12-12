export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido", items: [] });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(501).json({ error: "GEMINI_API_KEY no configurada en el servidor", items: [] });
  }

  const mode = req.body?.mode || "news";
  const assetContext = String(req.body?.assetContext || "").trim().slice(0, 140);
  const symbolContext = String(req.body?.symbolContext || "").trim().slice(0, 60);
  const marketData = String(req.body?.marketData || "").trim().slice(0, 220);
  const headlinesText = String(req.body?.headlinesText || "").trim().slice(0, 1200);
  const dateContext = String(req.body?.dateContext || new Date().toISOString().slice(0, 10)).slice(0, 40);
  const articles = Array.isArray(req.body?.articles) ? req.body.articles.slice(0, 10) : [];

  const prompt = mode === "situation"
    ? `Eres un analista financiero experto en renta variable global, ETFs, divisas y materias primas. Responde en español natural, directo y sin frases hechas.
Fecha actual: ${dateContext}.
Activo: "${assetContext}" | Símbolo/Bolsa: ${symbolContext || "Global"} | Datos de cotización hoy: ${marketData || "sin dato intradía"}.
Titulares reales encontrados hoy:
${headlinesText || "(Sin titulares directos en RSS; analiza la empresa/ETF, su exposición geográfica, sectorial, divisa y catalizadores reales actuales)."}

Devuelve un JSON válido con estas claves exactas:
{
  "situationTitle": "Análisis ${assetContext}: claves y contexto actual (${dateContext})",
  "situationSummary": "4 a 5 frases concretas explicando qué hace exactamente este activo/empresa/ETF, qué factores macro o sectoriales le afectan ahora mismo, cómo influye su bolsa/divisa y qué niveles o riesgos vigilar hoy.",
  "bias": "Alcista" | "Neutral / Consolidación" | "Volátil / Cautela",
  "keyDrivers": ["Catalizador concreto 1", "Factor divisa/sector 2", "Riesgo clave 3"],
  "region": "🌍 Ciudad/País principal del activo",
  "lat": 40.71,
  "lng": -74.0,
  "hubKey": "NEWYORK",
  "impactLevel": "high"
}`
    : `Traduce y analiza estas noticias financieras en español claro (${dateContext}). Para cada noticia devuelve un objeto JSON en un array con:
- idx: índice original
- titleEs: titular traducido y claro en español
- summaryEs: resumen completo de 2-3 frases en español explicando qué ha pasado y por qué importa al inversor
- region: bandera + ciudad y país principal
- lat: latitud numérica
- lng: longitud numérica
- hubKey: "SHANGHAI", "LONDON", "NEWYORK", "FRANKFURT", "TOKYO" o "SANTIAGO"
- impactLevel: "critical", "high" o "medium"
- asset: etiqueta corta del activo
- direction: "up", "down" o "neutral"
- impactLabel: etiqueta corta ej. "Alcista ↑" o "Bajista ↓"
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
