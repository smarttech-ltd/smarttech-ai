// functions/api/chat.js - v18.5 - ACCURACY FIRST - Gemini 1st, DeepSeek 2nd
// Priority: Gemini -> DeepSeek -> Groq -> Mistral -> Cohere
// NO local dictionary for science questions - prevents "quantum tunnelling = road tunnel" bug

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions";
const COHERE_URL = "https://api.cohere.com/v2/chat";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent";

// FIXED PRIORITY - NEVER re-sorted by speed. Accuracy > Speed.
// Gemini = most accurate, DeepSeek = best for science/math, Groq = fast backup
const PRIORITY_ORDER = ["gemini", "deepseek", "groq", "mistral", "cohere"];

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "POST") return jsonReply("Use POST");

  try {
    const body = await request.json();
    const messages = body.messages || [];
    const lang = body.lang || "en";
    let lat = body.lat, lon = body.lon;
    let timezone = body.timezone || "UTC";
    let city = body.city || "", country = body.country || "";
    let locationLabel = body.locationLabel || "";

    if (!lat || !lon) {
      if (request.cf?.latitude) { lat = request.cf.latitude; lon = request.cf.longitude; }
      if (request.cf?.city && !city) city = request.cf.city;
      if (request.cf?.country && !country) country = request.cf.country;
      if (request.cf?.timezone && timezone === "UTC") timezone = request.cf.timezone;
      if (city) locationLabel = city + (country ? ", " + country : "");
    }
    if (!locationLabel) locationLabel = city || "your location";

    const lastMsg = messages[messages.length - 1]?.content || "";
    const low = lastMsg.toLowerCase().trim();
    const now = new Date();
    let timeStr = "", dateStr = "", dayStr = "";
    try {
      timeStr = now.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true, timeZone: timezone });
      dateStr = now.toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: timezone });
      dayStr = now.toLocaleDateString("en-KE", { weekday: "long", timeZone: timezone });
    } catch(e){ timeStr = now.toLocaleTimeString(); dateStr = now.toLocaleDateString(); dayStr = "Today"; }

    let weatherInfo = "";
    if (lat && lon) {
      try {
        const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`, { signal: AbortSignal.timeout(5000) });
        const w = await wRes.json();
        if (w.current) weatherInfo = `Current weather in ${locationLabel}: ${w.current.temperature_2m}°C, Humidity ${w.current.relative_humidity_2m}%, Wind ${w.current.wind_speed_10m} km/h. Today: ${w.daily?.temperature_2m_min?.[0]}°C - ${w.daily?.temperature_2m_max?.[0]}°C, Rain chance ${w.daily?.precipitation_probability_max?.[0]}%.`;
      } catch(e){}
    }

    // FAST LOCAL - ONLY for time/date/weather/hi - NEVER for science questions
    if (/what.*time|time now|current time|saa ngapi/i.test(low) && !/sometimes|anytime/i.test(low)) return jsonReply(`🕒 Current time in ${locationLabel}: ${timeStr}\n\n📅 ${dateStr}`);
    if (/what.*date|date today|today.*date|tarehe/i.test(low)) return jsonReply(`📅 Today is ${dateStr}\n\n🕒 Time now in ${locationLabel}: ${timeStr}`);
    if (/what day|which day|day is today|siku gani/i.test(low)) return jsonReply(`📅 Today is ${dayStr}\n\n🗓️ ${dateStr}\n\n🕒 Time now in ${locationLabel}: ${timeStr}`);
    if (/weather|will it rain|hali ya hewa|forecast/i.test(low)) {
      if (weatherInfo) return jsonReply(`🌤️ Weather in ${locationLabel}\n\n${weatherInfo}`);
      return jsonReply(`I could not fetch weather for ${locationLabel} right now.`);
    }
    if (["hi","hello","hey","hi!","hello!","hey!","habari","bonjour","mbote"].includes(low)) return jsonReply("Hello! I am SmartTech AI. I am here to help you with your homework, explain difficult topics step-by-step, or answer any questions you have about your studies. How can I help you today?");
    if (/create image|generate image|make.*image|image of|picture of|diagram of/i.test(low)) {
      let topic = lastMsg.replace(/create|generate|make|show|image|picture|diagram|of/gi,"").trim() || lastMsg;
      return jsonReply(`IMAGE:${topic}`);
    }
    if (/create.*(word|pdf|ppt|powerpoint|excel|document|doc)/i.test(low)) {
      let type = /pdf/i.test(low) ? "PDF" : /ppt|powerpoint/i.test(low) ? "PPT" : /excel/i.test(low) ? "Excel" : "Word";
      return jsonReply(`DOC:${type} - ${lastMsg}`);
    }

    // === NO LOCAL SCIENCE DICTIONARY ANYMORE ===
    // Deleted: "science", "tunnelling", "fish" etc.
    // Reason: "quantum tunnelling" matched "tunnelling" and gave wrong road-tunnel answer.
    // All real questions MUST go to Gemini / DeepSeek, never local.

    const langInstruction = lang === "sw" ? "Answer ONLY in Swahili." : lang === "fr" ? "Answer ONLY in French." : lang === "ln" ? "Answer ONLY in Lingala." : "Answer ONLY in English.";

    // STRONG ACCURACY PROMPT - Especially for science
    const systemPrompt = `You are SmartTech AI, an accurate study assistant. ${langInstruction}

CRITICAL ACCURACY RULES:
1. Understand the FULL question, not just one word. Example: "quantum tunnelling" is QUANTUM PHYSICS, NOT road tunnels. "tunnelling" alone is road tunnels. "quantum tunnelling" is particles passing through energy barriers. NEVER confuse them.
2. If question has "quantum", "photo", "electro", "bio", "thermo" prefix, answer that specific science, not the general word.
3. Be accurate first, simple second. Do NOT guess. If unsure, explain what you know clearly.
4. NUMBERING SINGLE ONLY: Never write "I. I." Never write "1. 1." Write "I. text" once.
5. If user asks N points, give EXACTLY N.
6. If user asks examples, give examples.
7. No ** or * or #.
8. If user asks for image/diagram, give short explanation then new line: IMAGE_URL::https://image.pollinations.ai/prompt/{description}?width=800&height=600
9. If user uploaded file content, use it. Never say "I cannot see files".
User is in ${locationLabel}. Time: ${timeStr}. Date: ${dateStr}. ${weatherInfo}`;

    const recent = messages.slice(-12);
    const chatMessages = [{ role: "system", content: systemPrompt }, ...recent.map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }))];

    const providers = {
      gemini: async () => {
        if (!env.GEMINI_API_KEY) throw new Error("No Gemini key");
        const prompt = chatMessages.map(m => `${m.role}: ${m.content}`).join("\n");
        const r = await fetch(`${GEMINI_URL}?key=${env.GEMINI_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 1500 } }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("Gemini " + r.status);
        const d = await r.json();
        return d.candidates?.[0]?.content?.parts?.[0]?.text || "";
      },
      deepseek: async () => {
        if (!env.DEEPSEEK_API_KEY) throw new Error("No DeepSeek key");
        const r = await fetch(DEEPSEEK_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.DEEPSEEK_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "deepseek-chat", messages: chatMessages, temperature: 0.3, max_tokens: 1500 }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("DeepSeek " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      groq: async () => {
        if (!env.GROQ_API_KEY) throw new Error("No Groq key");
        const r = await fetch(GROQ_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: chatMessages, temperature: 0.3, max_tokens: 1500 }), signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error("Groq " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      mistral: async () => {
        if (!env.MISTRAL_API_KEY) throw new Error("No Mistral key");
        const r = await fetch(MISTRAL_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.MISTRAL_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "mistral-small-latest", messages: chatMessages, temperature: 0.3, max_tokens: 1500 }), signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error("Mistral " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      cohere: async () => {
        if (!env.COHERE_API_KEY) throw new Error("No Cohere key");
        const cohereMessages = chatMessages.filter(m => m.role !== "system").map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
        const r = await fetch(COHERE_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.COHERE_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "command-r", messages: cohereMessages, preamble: systemPrompt, temperature: 0.3, max_tokens: 1500 }), signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error("Cohere " + r.status);
        const d = await r.json();
        if (typeof d.message?.content === "string") return d.message.content;
        if (Array.isArray(d.message?.content)) return d.message.content.map(c => c.text || "").join("");
        return d.text || "";
      },
    };

    // === PRIORITY CHAIN: Gemini FIRST, then DeepSeek, then others - SEQUENTIAL, NOT RACE ===
    // We try Gemini first and WAIT for it. Only if Gemini fails / times out do we go to DeepSeek.
    // This guarantees accuracy: Gemini answer is used even if Groq is faster.
    let reply = "";
    let winner = "";
    for (let name of PRIORITY_ORDER) {
      try {
        console.log(`SmartTech Trying: ${name} (priority)`);
        const start = Date.now();
        const text = await providers[name]();
        const ms = Date.now() - start;
        if (text && text.length > 20) {
          reply = text;
          winner = name;
          console.log(`SmartTech Winner: ${winner} in ${ms}ms`);
          break; // STOP - we have accurate answer, don't try others
        } else {
          console.log(`SmartTech ${name} returned empty, trying next...`);
        }
      } catch(e) {
        console.log(`SmartTech ${name} failed: ${e.message}, trying next...`);
        continue; // Auto-switch to next in priority
      }
    }

    // === LAST RESORT - ONLY if ALL 5 fail ===
    // This is NOT a dictionary. It tells user to retry, and does NOT give a wrong science answer.
    if (!reply) {
      reply = `I could not get an accurate answer for: "${lastMsg}" right now because all 5 AIs were busy.\n\nPlease tap Send again in a few seconds — Gemini will answer it accurately.\n\nTip: Try asking with more detail, e.g. "Explain quantum tunnelling in physics with examples"`;
    }

    reply = reply.replace(/^([IVX]+)\.\s+\1\.\s+/gm, "$1. ").replace(/^(\d+)\.\s+\1\.\s+/gm, "$1. ");
    return jsonReply(reply);

  } catch (err) {
    return jsonReply("I had a small problem, but I am here. Please ask your question again — Gemini will answer it.");
  }

  function jsonReply(text) {
    return new Response(JSON.stringify({ reply: text }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
  }
}
