export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowedOrigins = [
  "https://if-molndal-p2015.web.app",
  "https://if-molndal-p2015.firebaseapp.com",
  "https://if-molndal-p15.briola1980.workers.dev",
  "https://briola80.github.io",
  "http://localhost:5000",
  "http://127.0.0.1:5000"
];
    const origin = request.headers.get("Origin") || "";
    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    };

    if (url.pathname === "/api/ai") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }

      if (request.method !== "POST") {
        return new Response(JSON.stringify({ error: "Endast POST stöds" }), {
          status: 405,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      const authHeader = request.headers.get("Authorization") || "";
      if (!authHeader.startsWith("Bearer ") || authHeader.length < 20) {
        return new Response(JSON.stringify({ error: "Obehörigt anrop" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (!env.GEMINI_API_KEY) {
        return new Response(JSON.stringify({ error: "GEMINI_API_KEY saknas i Production" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      try {
        const body = await request.json();
        const promptText = [
          "Du hjälper en ungdomsfotbollstränare (P-2015) att dela in spelare i träningsgrupper eller matchlag.",
          "Svara ENDAST med giltig JSON utan markdown-kodblock.",
          "Struktur: {\"reasoning\":\"kort motivering\",\"teams\":[{\"name\":\"Lag 1\",\"avgLevel\":2.5,\"starters\":[{\"slot\":\"MV\",\"playerId\":1,\"name\":\"Spelare\"}],\"bench\":[]}]}",
          "Indata:",
          JSON.stringify(body)
        ].join("\n");

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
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
        const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
        const parsed = JSON.parse(rawText);

        return new Response(JSON.stringify(parsed), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: "Kunde inte hämta AI-förslag" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }
    }

    return env.ASSETS.fetch(request);
  }
};
