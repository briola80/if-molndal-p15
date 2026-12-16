export default {
  async fetch(request, env, ctx) {
    const allowedOrigins = [
      ["https:", "", "if-molndal-p2015.web.app"].join("/"),
      ["https:", "", "if-molndal-p2015.firebaseapp.com"].join("/"),
      ["https:", "", "briola80.github.io"].join("/"),
      ["http:", "", "localhost:5173"].join("/"),
      ["http:", "", "localhost:3000"].join("/"),
      ["http:", "", "127.0.0.1:5500"].join("/")
    ];

    const origin = request.headers.get("Origin") || "";
    const corsOrigin = allowedOrigins.includes(origin) ? origin : allowedOrigins[0];

    const corsHeaders = {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "86400"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/api/ai" && url.pathname !== "/api/player-files") {
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    if (url.pathname === "/api/ai" && request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    if (url.pathname === "/api/player-files" && !["GET", "POST", "DELETE"].includes(request.method)) {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    try {
      const authHeader = request.headers.get("Authorization") || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

      if (!token) {
        return new Response(JSON.stringify({ error: "Saknar inloggningstoken." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      const expectedProjectId = String(env.FIREBASE_PROJECT_ID || "if-molndal-p2015").trim();
      const decodedToken = await verifyFirebaseIdToken(token, expectedProjectId);
      if (!decodedToken) {
        return new Response(JSON.stringify({ error: "Ogiltig eller utgången inloggning." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (url.pathname === "/api/player-files") {
        const bucket = env.PLAYER_FILES;
        if (!bucket) {
          return new Response(JSON.stringify({ error: "R2-bindningen PLAYER_FILES saknas i worker-miljön." }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }

        if (request.method === "POST") {
          const formData = await request.formData();
          const file = formData.get("file");
          const playerId = String(formData.get("playerId") || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_");
          if (!file || typeof file.arrayBuffer !== "function") {
            return new Response(JSON.stringify({ error: "Ingen fil skickades med." }), {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
          }
          const maxBytes = 10 * 1024 * 1024;
          if (file.size > maxBytes) {
            return new Response(JSON.stringify({ error: "Filen får vara max 10 MB." }), {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
          }
          const safeName = String(file.name || "bilaga").replace(/[^a-zA-Z0-9._-]/g, "_");
          const key = `players/${playerId}/${Date.now()}_${safeName}`;
          const buf = await file.arrayBuffer();
          await bucket.put(key, buf, {
            httpMetadata: { contentType: file.type || "application/octet-stream" },
            customMetadata: { uploadedBy: decodedToken.email || decodedToken.sub, originalName: file.name || safeName }
          });
          return new Response(JSON.stringify({ ok: true, key }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }

        const key = (url.searchParams.get("key") || "").trim();
        if (!key || !key.startsWith("players/")) {
          return new Response(JSON.stringify({ error: "Ogiltig filnyckel." }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }

        if (request.method === "GET") {
          const obj = await bucket.get(key);
          if (!obj) {
            return new Response(JSON.stringify({ error: "Filen hittades inte." }), {
              status: 404,
              headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
          }
          return new Response(obj.body, {
            status: 200,
            headers: {
              ...corsHeaders,
              "Content-Type": obj.httpMetadata?.contentType || "application/octet-stream"
            }
          });
        }

        if (request.method === "DELETE") {
          await bucket.delete(key);
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }
      }

      const body = await request.json();
      const {
        mode = "training_groups",
        format = "7v7",
        count = 2,
        balanceType = "balanced",
        criterion = "weighted",
        criterionStrength = 65,
        instruction = "",
        locked = [],
        currentProposal = null,
        players = [],
        duration = 90,
        focuses = [],
        exercises = []
      } = body || {};

      const apiKey = env.GEMINI_API_KEY;
      if (!apiKey) {
        return new Response(JSON.stringify({ error: "GEMINI_API_KEY saknas i worker-miljön." }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
      const googleApiHost = ["generativelanguage", "googleapis", "com"].join(".");
      const geminiBase = ["https:", "", googleApiHost, "v1beta", "models"].join("/");
      const geminiUrl = geminiBase + "/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(apiKey);

      if (mode === "workout_plan") {
        const safeDuration = Math.max(30, Math.min(180, Number(duration) || 90));
        const safePlayerCount = Math.max(1, Math.min(60, Number(body?.playerCount) || (Array.isArray(players) ? players.length : 20)));
        const safeGroupCount = Math.max(1, Math.min(8, Number(count) || 3));
        const safeFocuses = Array.isArray(focuses) && focuses.length > 0 ? focuses : ["Uppspel & Ytor", "Spelvändningar"];

        const levelSummary = Array.isArray(players) && players.length > 0
          ? (() => {
              const avgs = players.map(p => Number(p.avgLevel ?? p.weightedIndex ?? 2.5)).filter(n => Number.isFinite(n));
              const techs = players.map(p => Number(p.tech ?? 2.5)).filter(n => Number.isFinite(n));
              const tacts = players.map(p => Number(p.tact ?? 2.5)).filter(n => Number.isFinite(n));
              const physList = players.map(p => Number(p.phys ?? 2.5)).filter(n => Number.isFinite(n));
              const mean = arr => arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2) : "2.50";
              return {
                sampleSize: players.length,
                avgLevel: mean(avgs),
                avgTech: mean(techs),
                avgTact: mean(tacts),
                avgPhys: mean(physList)
              };
            })()
          : { sampleSize: safePlayerCount, avgLevel: "2.50" };

        const compactExercises = Array.isArray(exercises)
          ? exercises.slice(0, 80).map(ex => ({
              id: ex.id ?? null,
              name: ex.name || "",
              category: ex.category || "",
              focus: ex.focus || "",
              time: ex.time || 15,
              format: ex.format || "",
              minP: ex.minP || 1,
              desc: ex.desc || "",
              sourceUrl: ex.sourceUrl || ""
            }))
          : [];

        const workoutSystemPrompt = [
          "Du är en erfaren ungdomsfotbollstränare och planeringsassistent för IF Mölndal P-2015 (pojkar födda 2015).",
          "Du bygger genomtänkta, engagerande träningspass på svenska med tydlig röd tråd, stegring i intensitet, bollkontakt och anpassning efter närvarande spelares nivå samt vald spelform (7v7, 9v9 eller 11v11).",
          "Prioritera i första hand övningar som finns i den skickade övningsbanken (exercises) och matcha namn, kategori, fokus och sourceUrl exakt när en övning därifrån används.",
          "Summan av blockens minuter (minutes) ska motsvara den begärda passlängden (durationMinutes).",
          "Svara ENDAST med giltig JSON utan markdown-kodblock."
        ].join(" ");

        const workoutUserPrompt = JSON.stringify({
          task: "Skapa ett strukturerat träningspass med röd tråd",
          durationMinutes: safeDuration,
          matchFormat: format,
          playerCount: safePlayerCount,
          suggestedGroupCount: safeGroupCount,
          focusAreas: safeFocuses,
          playerLevelSummary: levelSummary,
          coachInstruction: instruction || "Ingen extra instruktion.",
          previousProposalToRefine: currentProposal,
          availableExercises: compactExercises,
          outputSchema: {
            reasoning: "Kort motivering på svenska (2-4 meningar) om röd tråd, tidsfördelning och nivåanpassning.",
            sessionOverview: {
              totalMinutes: safeDuration,
              format,
              playerCount: safePlayerCount,
              coachingFocus: "Kort sammanfattning av vad tränarna ska coacha mest på idag."
            },
            blocks: [
              {
                title: "Del 1: Uppvärmning",
                phase: "Uppvärmning",
                minutes: 15,
                exerciseName: "Namn på övning (från övningsbanken om lämplig)",
                category: "Uppvärmning",
                focus: "Fokusområde",
                sourceUrl: "",
                description: "Kort och konkret beskrivning av hur övningen genomförs.",
                levelAndGroupTip: "Hur övningen anpassas efter nivån eller delas upp i grupper/stationer."
              }
            ]
          }
        }, null, 2);

        const geminiRes = await fetch(geminiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: workoutSystemPrompt }]
            },
            contents: [
              {
                role: "user",
                parts: [{ text: workoutUserPrompt }]
              }
            ],
            generationConfig: {
              temperature: 0.45,
              responseMimeType: "application/json"
            }
          })
        });

        const geminiJson = await geminiRes.json();
        if (!geminiRes.ok) {
          const errMsg = geminiJson?.error?.message || "Fel från Gemini API.";
          return new Response(JSON.stringify({ error: errMsg }), {
            status: 502,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }

        const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const parsed = safeParseJson(rawText);

        if (!parsed || !Array.isArray(parsed.blocks)) {
          return new Response(JSON.stringify({ error: "AI returnerade ogiltigt träningsupplägg.", raw: rawText }), {
            status: 502,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }

        return new Response(JSON.stringify(parsed), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (!Array.isArray(players) || players.length < 2) {
        return new Response(JSON.stringify({ error: "Minst 2 spelare krävs." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      const safeCount = Math.max(1, Math.min(8, Number(count) || 2));
      const safeStrength = Math.max(0, Math.min(100, Number(criterionStrength) || 0));
      const criterionMeta = getCriterionMeta(criterion);
      const strengthGuidance = getStrengthGuidance(safeStrength, balanceType);

      const formatGuidance = format === "9v9"
        ? "Aktuell spelform är 9v9 (8 utespelare + 1 målvakt enligt vald formation i instruktionen, t.ex. 3-3-2 eller 1-3-2-3)."
        : format === "11v11"
          ? "Aktuell spelform är 11v11 (10 utespelare + 1 målvakt enligt vald formation i instruktionen, t.ex. 4-3-3 eller 4-4-2)."
          : "Grundspelform är 7v7 (6 utespelare + 1 målvakt i formation 2-3-1: MV, VB, HB, VM, MM, HM, Anf), 3x20 min matchtid och jämna byten/rotationer var 10:e minut.";

      const systemPrompt = [
        "Du är en erfaren ungdomsfotbollstränare och planeringsassistent för IF Mölndal P-2015 (pojkar födda 2015).",
        formatGuidance,
        "I match och cup ska alla få likvärdig speltid och trygghet, och du skiljer tydligt på startspelare (starters) och ersättare (bench).",
        "I träning utgår du från 90-minuters pass, spelglädje, trygghet och anpassad nivå/dragkraft utan att någon spelare hamnar i en otrygg miljö.",
        "Du ska ALDRIG hitta på spelare eller ändra spelarnamn/id som inte finns i indata, och alla skickade spelare ska placeras utan dubbletter.",
        "Svara ENDAST med giltig JSON utan markdown-kodblock."
      ].join(" ");

      const userPrompt = JSON.stringify({
        task: mode === "match_teams" ? "Skapa match-/cuplag" : "Skapa träningsgrupper",
        mode,
        format,
        groupOrTeamCount: safeCount,
        balanceType,
        balanceDescription: balanceType === "stratified"
          ? "Gruppera spelare med liknande nivå ihop (nivåindelade grupper/lag)"
          : "Blanda nivåerna så att varje grupp/lag blir så jämn och balanserad som möjligt",
        criterion: {
          key: criterionMeta.key,
          label: criterionMeta.label,
          description: criterionMeta.description
        },
        criterionStrength: {
          percent: safeStrength,
          guidance: strengthGuidance
        },
        coachInstruction: instruction || "Ingen extra instruktion.",
        lockedPlayers: locked,
        previousProposalToRefine: currentProposal,
        players: players.map(p => ({
          id: p.id,
          name: p.name,
          avgLevel: p.avgLevel,
          weightedIndex: p.weightedIndex ?? p.avgLevel,
          tact: p.tact,
          tech: p.tech,
          ment: p.ment,
          phys: p.phys,
          preferredPositions: p.preferredPositions || []
        })),
        outputSchema: {
          reasoning: "Kort, tydlig motivering på svenska (2-4 meningar) som förklarar hur valt kriterium, dragkraft (%) och eventuella ledarönskemål har vägt in.",
          groups: [
            {
              name: "Grupp 1",
              avgLevel: 2.5,
              players: [
                { id: 1, name: "Spelarnamn", level: 2.5, position: "MM" }
              ]
            }
          ],
          teams: [
            {
              name: "Lag 1",
              avgLevel: 2.5,
              starters: [
                { id: 1, name: "Spelarnamn", level: 2.5, position: "MM" }
              ],
              bench: [
                { id: 2, name: "Spelarnamn", level: 2.0, position: "ERSATTARE" }
              ]
            }
          ]
        }
      }, null, 2);

      const geminiRes = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }]
          },
          contents: [
            {
              role: "user",
              parts: [{ text: userPrompt }]
            }
          ],
          generationConfig: {
            temperature: safeStrength <= 25 ? 0.65 : 0.35,
            responseMimeType: "application/json"
          }
        })
      });

      const geminiJson = await geminiRes.json();
      if (!geminiRes.ok) {
        const errMsg = geminiJson?.error?.message || "Fel från Gemini API.";
        return new Response(JSON.stringify({ error: errMsg }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const parsed = safeParseJson(rawText);

      if (!parsed) {
        return new Response(JSON.stringify({ error: "AI returnerade ogiltigt JSON-format.", raw: rawText }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (mode === "match_teams" && Array.isArray(parsed.teams) && !Array.isArray(parsed.groups)) {
        parsed.groups = parsed.teams.map((t, idx) => ({
          name: t.name || "Lag " + (idx + 1),
          avgLevel: t.avgLevel,
          players: [...(t.starters || []), ...(t.bench || [])]
        }));
      }

      if (mode === "training_groups" && Array.isArray(parsed.groups) && !Array.isArray(parsed.teams)) {
        parsed.teams = parsed.groups.map((g, idx) => ({
          name: g.name || "Grupp " + (idx + 1),
          avgLevel: g.avgLevel,
          starters: g.players || [],
          bench: []
        }));
      }

      return new Response(JSON.stringify(parsed), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err?.message || "Internt workerfel." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }
  }
};

function getCriterionMeta(criterion) {
  switch (criterion) {
    case "tech":
      return {
        key: "tech",
        label: "Teknik",
        description: "Bollkontroll, mottagning, passningar och skott (fältet 'tech', 1-5)."
      };
    case "tact":
      return {
        key: "tact",
        label: "Taktik / Spelförståelse",
        description: "Speluppfattning, ytor, positionering och anpassning (fältet 'tact', 1-5)."
      };
    case "phys":
      return {
        key: "phys",
        label: "Fysik / Speltempo",
        description: "Snabbhet, uthållighet, styrka och ork i tempo (fältet 'phys', 1-5)."
      };
    case "ment":
      return {
        key: "ment",
        label: "Mentalitet / Coachbarhet",
        description: "Trygghet, coachbarhet, fokus och laganda (fältet 'ment', 1-5)."
      };
    case "weighted":
    default:
      return {
        key: "weighted",
        label: "Viktat helhetsindex",
        description: "Viktat index baserat på 35% Teknik, 35% Taktik, 20% Fysik och 10% Mentalitet (fältet 'weightedIndex')."
      };
  }
}

function getStrengthGuidance(strengthPercent, balanceType) {
  if (strengthPercent <= 15) {
    return "Dragkraften är mycket låg (" + strengthPercent + "%): låt kriteriet styra minimalt och prioritera variation, social trygghet och ledarens fritextinstruktioner.";
  }
  if (strengthPercent <= 45) {
    return "Dragkraften är måttlig (" + strengthPercent + "%): väg in valt kriterium i rimlig utsträckning (" + (balanceType === "stratified" ? "liknande nivåer ihop" : "jämn spridning") + ") men låt positioner och fritextinstruktioner väga tungt.";
  }
  if (strengthPercent <= 75) {
    return "Dragkraften är tydlig (" + strengthPercent + "%): låt valt kriterium styra fördelningen markant (" + (balanceType === "stratified" ? "tydligt nivåindelade grupper/lag" : "tydligt utjämnat kriteriesnitt mellan grupper/lag") + ") samtidigt som positioner beaktas.";
  }
  return "Dragkraften är mycket hög (" + strengthPercent + "%): låt valt kriterium styra hårt och prioriterat i fördelningen (" + (balanceType === "stratified" ? "strikt nivåindelning efter valt kriterium" : "maximal utjämning av valt kriterium mellan lag/grupper") + ").";
}

function safeParseJson(text) {
  if (!text) return null;
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch (e) {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch (e2) {
        return null;
      }
    }
    return null;
  }
}

async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]));
    const payload = JSON.parse(base64UrlDecode(parts[1]));

    const now = Math.floor(Date.now() / 1000);
    if (!header.kid || header.alg !== "RS256") {
      console.error("Bad header:", header);
      return null;
    }
    if (payload.aud !== projectId) {
      console.error("Bad aud:", JSON.stringify(payload.aud), "expected:", JSON.stringify(projectId));
      return null;
    }
    const expectedIss = ["https:", "", "securetoken.google.com", projectId].join("/");
    if (payload.iss !== expectedIss) {
      console.error("Bad iss:", JSON.stringify(payload.iss), "expected:", JSON.stringify(expectedIss));
      return null;
    }
    if (!payload.sub || typeof payload.sub !== "string") return null;
    if (typeof payload.exp !== "number" || payload.exp <= now) return null;
    if (typeof payload.iat !== "number" || payload.iat > now + 60) return null;

    const certsHost = ["www", "googleapis", "com"].join(".");
    const jwksUrl = ["https:", "", certsHost, "service_accounts", "v1", "jwk", "securetoken@system.gserviceaccount.com"].join("/");
    const jwksRes = await fetch(jwksUrl);
    if (!jwksRes.ok) return null;
    const jwks = await jwksRes.json();
    const jwk = Array.isArray(jwks?.keys) ? jwks.keys.find(k => k.kid === header.kid) : null;
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const dataToVerify = new TextEncoder().encode(parts[0] + "." + parts[1]);
    const signature = base64UrlToUint8Array(parts[2]);

    const valid = await crypto.subtle.verify(
      { name: "RSASSA-PKCS1-v1_5" },
      cryptoKey,
      signature,
      dataToVerify
    );

    return valid ? payload : null;
  } catch (e) {
    console.error("Token verify error:", e?.message || e);
    return null;
  }
}

function base64UrlDecode(str) {
  const bytes = base64UrlToUint8Array(str);
  return new TextDecoder().decode(bytes);
}

function base64UrlToUint8Array(str) {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}