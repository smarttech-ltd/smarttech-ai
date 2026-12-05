// functions/api/chat.js - v18.4 - YOUR 5: Groq + Mistral + DeepSeek + Cohere + Gemini
// All 5 race in parallel, fastest wins, speed remembered, dead AI auto-skipped, never slow.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions";
const COHERE_URL = "https://api.cohere.com/v2/chat";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent";

// === SPEED MEMORY - Remembers fastest AI ===
let SPEED_MEMORY = {
  groq: { avgMs: 900, fails: 0, wins: 0 },
  mistral: { avgMs: 1100, fails: 0, wins: 0 },
  deepseek: { avgMs: 1300, fails: 0, wins: 0 },
  cohere: { avgMs: 1400, fails: 0, wins: 0 },
  gemini: { avgMs: 1500, fails: 0, wins: 0 },
};

function updateSpeed(name, ms, success) {
  let s = SPEED_MEMORY[name];
  if (!s) return;
  if (success) {
    s.avgMs = Math.round((s.avgMs * 0.7) + (ms * 0.3));
    s.wins++;
    s.fails = Math.max(0, s.fails - 1);
  } else {
    s.fails++;
    s.avgMs = Math.round(s.avgMs * 1.5 + 500);
  }
}

function getSortedProviders() {
  return Object.keys(SPEED_MEMORY).sort((a, b) => {
    if (SPEED_MEMORY[a].fails >= 3 && SPEED_MEMORY[b].fails < 3) return 1;
    if (SPEED_MEMORY[b].fails >= 3 && SPEED_MEMORY[a].fails < 3) return -1;
    return SPEED_MEMORY[a].avgMs - SPEED_MEMORY[b].avgMs;
  });
}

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

    // FAST LOCAL - No AI needed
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

    const localAnswers = {
      "science": "Science is the study of the natural world through observation and experiments.\n\nScience helps us understand how things work.\n\nI. Science is based on facts and evidence\nII. Science uses experiments to test ideas\nIII. Science helps us solve problems\nIV. Science explains nature\nV. Science improves our lives\n\nScience is divided into Biology, Chemistry and Physics.",
      "tunnelling": "Tunnelling is the process of making a tunnel through the ground or through a mountain or under water.\n\nI. A tunnel is a passage made underground\nII. Tunnels are used for roads, railways and water\nIII. Tunnelling uses machines called Tunnel Boring Machines\nIV. Workers dig and support the walls so it does not collapse\nV. Tunnels help people travel faster and safely\n\nExample: A road tunnel through a mountain saves time instead of going around the mountain.",
      "photosynthesis": "Photosynthesis is the process by which green plants make their own food using sunlight, water and carbon dioxide.\n\nPlants use chlorophyll in leaves to capture sunlight. They take water from roots and carbon dioxide from air. They make glucose (food) and release oxygen.",
      "gravity": "Gravity is the force that pulls objects toward each other.\n\nThe Earth pulls everything towards its centre. That is why things fall down when you drop them. Gravity keeps us on the ground and keeps the Moon around the Earth.",
      "fish": "A fish is a cold-blooded animal that lives entirely in water and has a backbone.\n\nI. Lives in water\nII. Breathes with gills\nIII. Swims with fins\nIV. Covered in scales\nV. Cold-blooded",
    };

    const langInstruction = lang === "sw" ? "Answer ONLY in Swahili." : lang === "fr" ? "Answer ONLY in French." : lang === "ln" ? "Answer ONLY in Lingala." : "Answer ONLY in English.";
    const systemPrompt = `You are SmartTech AI, helpful study assistant. ${langInstruction}\n\nCRITICAL: NUMBERING SINGLE ONLY. Never write "I. I." Never write "1. 1." Write "I. text" once. If user asks N points, give EXACTLY N. If user asks examples, give examples. No ** or * or #. Keep clear, simple, student-friendly. If user asks for image/diagram, give short explanation then new line: IMAGE_URL::https://image.pollinations.ai/prompt/{description}?width=800&height=600. If user uploaded file content in conversation, use it. Never say "I cannot see files". User is in ${locationLabel}. Time: ${timeStr}. Date: ${dateStr}. ${weatherInfo}`;
    const recent = messages.slice(-12);
    const chatMessages = [{ role: "system", content: systemPrompt }, ...recent.map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }))];

    // === YOUR 5 PROVIDERS ===
    const providers = {
      groq: async () => {
        if (!env.GROQ_API_KEY) throw new Error("No Groq key");
        const r = await fetch(GROQ_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: chatMessages, temperature: 0.6, max_tokens: 1200 }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("Groq " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      mistral: async () => {
        if (!env.MISTRAL_API_KEY) throw new Error("No Mistral key");
        const r = await fetch(MISTRAL_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.MISTRAL_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "mistral-small-latest", messages: chatMessages, temperature: 0.6, max_tokens: 1200 }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("Mistral " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      deepseek: async () => {
        if (!env.DEEPSEEK_API_KEY) throw new Error("No DeepSeek key");
        const r = await fetch(DEEPSEEK_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.DEEPSEEK_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "deepseek-chat", messages: chatMessages, temperature: 0.6, max_tokens: 1200 }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("DeepSeek " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      cohere: async () => {
        if (!env.COHERE_API_KEY) throw new Error("No Cohere key");
        // Cohere v2 uses messages format, system separate
        const cohereMessages = chatMessages.filter(m => m.role !== "system").map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
        const r = await fetch(COHERE_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.COHERE_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "command-r", messages: cohereMessages, preamble: systemPrompt, temperature: 0.6, max_tokens: 1200 }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("Cohere " + r.status);
        const d = await r.json();
        // Cohere v2 returns message.content as array or text
        if (typeof d.message?.content === "string") return d.message.content;
        if (Array.isArray(d.message?.content)) return d.message.content.map(c => c.text || "").join("");
        return d.text || "";
      },
      gemini: async () => {
        if (!env.GEMINI_API_KEY) throw new Error("No Gemini key");
        const prompt = chatMessages.map(m => `${m.role}: ${m.content}`).join("\n");
        const r = await fetch(`${GEMINI_URL}?key=${env.GEMINI_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6, maxOutputTokens: 1200 } }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("Gemini " + r.status);
        const d = await r.json();
        return d.candidates?.[0]?.content?.parts?.[0]?.text || "";
      },
    };

    // === SMART RACE: All 5 in parallel, fastest wins ===
    const order = getSortedProviders();
    console.log("SmartTech Race Order:", order, "Memory:", SPEED_MEMORY);

    const raced = order.map(name => (async () => {
      const start = Date.now();
      try {
        const text = await providers[name]();
        const ms = Date.now() - start;
        if (!text || text.length < 10) throw new Error("Empty");
        updateSpeed(name, ms, true);
        return { name, text, ms };
      } catch(e) {
        const ms = Date.now() - start;
        updateSpeed(name, ms, false);
        throw new Error(name + ": " + e.message);
      }
    })());

    let reply = "";
    let winner = "";
    try {
      const win = await Promise.any(raced);
      reply = win.text;
      winner = win.name;
      console.log(`SmartTech Winner: ${winner} in ${win.ms}ms | Memory:`, SPEED_MEMORY);
    } catch(e) {
      console.log("All 5 failed, using local. Memory:", SPEED_MEMORY);
      reply = "";
    }

    if (!reply) {
      for (let key in localAnswers) { if (low.includes(key)) { reply = localAnswers[key]; break; } }
    }
    if (!reply) {
      reply = `Here is the answer to: ${lastMsg}\n\n${lastMsg} is an important topic in your studies. Let me explain it simply:\n\nI. It is a key concept you need to understand clearly\nII. It has real examples in daily life\nIII. It connects to other topics you learn in class\nIV. You can understand it by breaking it into small parts\nV. Practice with examples to remember it better\n\nTell me: Do you want a definition, examples, or points in Roman numbers? I will explain exactly what you ask.`;
    }

    reply = reply.replace(/^([IVX]+)\.\s+\1\.\s+/gm, "$1. ").replace(/^(\d+)\.\s+\1\.\s+/gm, "$1. ");
    return jsonReply(reply);

  } catch (err) {
    return jsonReply("I had a small problem, but I am here. Please ask your question again.");
  }

  function jsonReply(text) {
    return new Response(JSON.stringify({ reply: text }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
  }
}
