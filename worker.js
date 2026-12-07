const ALLOWED_ORIGINS = [
  "https://if-molndal-p2015.web.app",
  "https://if-molndal-p2015.firebaseapp.com",
  "https://if-molndal-p15.briola1980.workers.dev",
  "https://briola80.github.io",
  "http://localhost:5000",
  "http://127.0.0.1:5000"
];

function getCorsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization"
  };
}

function jsonResponse(payload, status, corsHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function extractGeminiJsonText(geminiData) {
  const parts = geminiData?.candidates?.[0]?.content?.parts || [];
  const textPart =
    parts.find((p) => typeof p.text === "string" && !p.thought) ||
    parts.find((p) => typeof p.text === "string");

  return (textPart?.text || "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = getCorsHeaders(request);

    if (url.pathname === "/api/ai") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }

      if (request.method !== "POST") {
        return jsonResponse({ error: "Endast POST stöds" }, 405, corsHeaders);
      }

      const authHeader = request.headers.get("Authorization") || "";
      if (!authHeader.startsWith("Bearer ") || authHeader.length < 20) {
        return jsonResponse({ error: "Obehörigt anrop" }, 401, corsHeaders);
      }

      if (!env.GEMINI_API_KEY) {
        return jsonResponse({ error: "GEMINI_API_KEY saknas i Production" }, 500, corsHeaders);
      }

      try {
        const body = await request.json();
        const promptText = [
          "Du hjälper en ungdomsfotbollstränare (P-2015) att dela in spelare i träningsgrupper eller matchlag.",
          "Svara ENDAST med giltig JSON utan markdown-kodblock.",
          'Struktur: {"reasoning":"kort motivering","teams":[{"name":"Lag 1","avgLevel":2.5,"starters":[{"slot":"MV","playerId":1,"name":"Spelare"}],"bench":[]}]}',
          "Indata:",
          JSON.stringify(body)
        ].join("\n");

        const geminiUrl = "[https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent](https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent)";
        const geminiRes = await fetch(
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
    encodeURIComponent(String(env.GEMINI_API_KEY).trim()),
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { responseMimeType: "application/json" }
    })
  }
);

        const geminiData = await geminiRes.json();
        if (!geminiRes.ok) {
          return jsonResponse(
            { error: geminiData?.error?.message || `Gemini API-fel (${geminiRes.status})` },
            502,
            corsHeaders
          );
        }

        const rawText = extractGeminiJsonText(geminiData);
        if (!rawText) {
          return jsonResponse(
            {
              error: "Gemini returnerade ett tomt svar.",
              debugFinishReason: geminiData?.candidates?.[0]?.finishReason || "unknown"
            },
            502,
            corsHeaders
          );
        }

        const parsed = JSON.parse(rawText);
        return jsonResponse(parsed, 200, corsHeaders);
      } catch (err) {
        return jsonResponse(
          { error: `Kunde inte hämta AI-förslag: ${err.message}` },
          500,
          corsHeaders
        );
      }
    }

    return env.ASSETS.fetch(request);
  }
};