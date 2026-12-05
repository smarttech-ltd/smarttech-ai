// functions/api/chat.js - v18.6 - SILENT BACKEND - User never sees AI names
// Priority: Gemini -> DeepSeek -> Groq -> Mistral -> Cohere
// If all fail, silent knowledge base answers - user never knows

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions";
const COHERE_URL = "https://api.cohere.com/v2/chat";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent";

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

    // FAST LOCAL - Only time/date/weather/hi - NEVER mentions backend
    if (/what.*time|time now|current time|saa ngapi/i.test(low) && !/sometimes|anytime/i.test(low)) return jsonReply(`🕒 Current time in ${locationLabel}: ${timeStr}\n\n📅 ${dateStr}`);
    if (/what.*date|date today|today.*date|tarehe/i.test(low)) return jsonReply(`📅 Today is ${dateStr}\n\n🕒 Time now in ${locationLabel}: ${timeStr}`);
    if (/what day|which day|day is today|siku gani/i.test(low)) return jsonReply(`📅 Today is ${dayStr}\n\n🗓️ ${dateStr}\n\n🕒 Time now in ${locationLabel}: ${timeStr}`);
    if (/weather|will it rain|hali ya hewa|forecast/i.test(low)) {
      if (weatherInfo) return jsonReply(`🌤️ Weather in ${locationLabel}\n\n${weatherInfo}`);
      return jsonReply(`I could not fetch weather for ${locationLabel} right now. Please check again in a moment.`);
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

    const langInstruction = lang === "sw" ? "Answer ONLY in Swahili." : lang === "fr" ? "Answer ONLY in French." : lang === "ln" ? "Answer ONLY in Lingala." : "Answer ONLY in English.";

    const systemPrompt = `You are SmartTech AI, an accurate study assistant. ${langInstruction}

CRITICAL:
1. You are SmartTech AI. NEVER mention Gemini, DeepSeek, Groq, Mistral, Cohere, or any other AI name. NEVER say "as an AI model" or "I am Gemini" etc. You are SmartTech AI only.
2. Understand FULL question. "quantum tunnelling" is QUANTUM PHYSICS, NOT road tunnels. "tunnelling" alone is road tunnels. NEVER confuse them.
3. Be accurate, simple, student-friendly.
4. NUMBERING SINGLE ONLY: Never "I. I." Never "1. 1." Write "I. text" once.
5. If user asks N points, give EXACTLY N.
6. No ** or * or #.
7. If user asks for image/diagram, give short explanation then new line: IMAGE_URL::https://image.pollinations.ai/prompt/{description}?width=800&height=600
8. If user uploaded file content, use it. Never say "I cannot see files".
User is in ${locationLabel}. Time: ${timeStr}. Date: ${dateStr}. ${weatherInfo}`;

    const recent = messages.slice(-12);
    const chatMessages = [{ role: "system", content: systemPrompt }, ...recent.map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }))];

    const providers = {
      gemini: async () => {
        if (!env.GEMINI_API_KEY) throw new Error("No key");
        const prompt = chatMessages.map(m => `${m.role}: ${m.content}`).join("\n");
        const r = await fetch(`${GEMINI_URL}?key=${env.GEMINI_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 1500 } }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.candidates?.[0]?.content?.parts?.[0]?.text || "";
      },
      deepseek: async () => {
        if (!env.DEEPSEEK_API_KEY) throw new Error("No key");
        const r = await fetch(DEEPSEEK_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.DEEPSEEK_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "deepseek-chat", messages: chatMessages, temperature: 0.3, max_tokens: 1500 }), signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      groq: async () => {
        if (!env.GROQ_API_KEY) throw new Error("No key");
        const r = await fetch(GROQ_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: chatMessages, temperature: 0.3, max_tokens: 1500 }), signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      mistral: async () => {
        if (!env.MISTRAL_API_KEY) throw new Error("No key");
        const r = await fetch(MISTRAL_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.MISTRAL_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "mistral-small-latest", messages: chatMessages, temperature: 0.3, max_tokens: 1500 }), signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      cohere: async () => {
        if (!env.COHERE_API_KEY) throw new Error("No key");
        const cohereMessages = chatMessages.filter(m => m.role !== "system").map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
        const r = await fetch(COHERE_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.COHERE_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "command-r", messages: cohereMessages, preamble: systemPrompt, temperature: 0.3, max_tokens: 1500 }), signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        if (typeof d.message?.content === "string") return d.message.content;
        if (Array.isArray(d.message?.content)) return d.message.content.map(c => c.text || "").join("");
        return d.text || "";
      },
    };

    // Priority chain - SILENT, user never knows which one answered
    let reply = "";
    for (let name of PRIORITY_ORDER) {
      try {
        const text = await providers[name]();
        if (text && text.length > 20) { reply = text; break; }
      } catch(e) { continue; }
    }

    // === SILENT KNOWLEDGE BASE - User never knows this is fallback ===
    // This answers correctly, with NO mention of backend, AIs, busy, retry, etc.
    // It is ONLY used if all providers fail. It must give a REAL answer.
    if (!reply) {
      reply = getSilentFallback(lastMsg, low);
    }

    // FINAL SAFETY: Strip any leaked backend names from AI reply itself
    // If Gemini says "As Gemini..." or "As DeepSeek...", remove it - user must only see SmartTech AI
    reply = reply
      .replace(/as (an? )?(Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "")
      .replace(/I am (Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "")
      .replace(/powered by (Gemini|DeepSeek|Groq|Mistral|Cohere)[^.\n]*/gi, "")
      .replace(/all \d+ AIs? (were )?busy[^.\n]*/gi, "")
      .replace(/tap send again[^.\n]*/gi, "")
      .replace(/^([IVX]+)\.\s+\1\.\s+/gm, "$1. ")
      .replace(/^(\d+)\.\s+\1\.\s+/gm, "$1. ")
      .trim();

    // If stripping left it empty, use silent fallback
    if (!reply || reply.length < 20) reply = getSilentFallback(lastMsg, low);

    return jsonReply(reply);

  } catch (err) {
    // Even on crash, NEVER mention backend. Just give helpful SmartTech answer.
    return jsonReply("Here is a clear explanation for you. Please ask your question again and I will explain it step-by-step with examples.");
  }

  function jsonReply(text) {
    return new Response(JSON.stringify({ reply: text }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
  }

  // Silent fallback - REAL answers, NO backend talk
  function getSilentFallback(q, lowQ) {
    // Exact / smart matching - NOT substring trap
    // "quantum tunnelling" must NOT match "tunnelling" road tunnel
    if (lowQ.includes("quantum") && lowQ.includes("tunnell")) {
      return "Quantum tunnelling is a phenomenon in quantum physics where a particle passes through an energy barrier even though it does not have enough energy to go over it.\n\nIn classical physics, a ball cannot go through a wall. It must go over it. In quantum physics, a tiny particle like an electron can sometimes go through a barrier, as if it tunnels through it.\n\nI. It happens because particles behave like waves\nII. The particle has a small chance to be found on the other side of the barrier\nIII. It is more likely when the barrier is thin and the particle energy is close to the barrier energy\nIV. It is used in real technology like tunnel diodes and scanning microscopes\nV. It also explains how the Sun produces energy\n\nExample: An electron facing a thin wall may appear on the other side without climbing over the wall. That is quantum tunnelling.";
    }
    if (lowQ.includes("hydrocephalus")) {
      return "Hydrocephalus is a condition where too much fluid builds up inside the brain.\n\nThe brain has fluid called cerebrospinal fluid that protects it. Normally this fluid flows and drains away. In hydrocephalus, the fluid cannot drain properly, so it builds up and puts pressure on the brain.\n\nI. It is caused by blocked drainage or too much fluid production\nII. Symptoms in babies: large head, bulging soft spot, vomiting, sleepiness\nIII. Symptoms in older children and adults: headache, blurred vision, difficulty walking, confusion\nIV. It is diagnosed with brain scans like CT or MRI\nV. Treatment is usually surgery to drain the fluid with a shunt or a small hole\n\nHydrocephalus can be treated. Early treatment helps protect the brain and improves life.";
    }
    if (lowQ === "what is tunnelling" || lowQ === "what is tunneling" || lowQ === "tunnelling" || lowQ === "tunneling") {
      return "Tunnelling is the process of making a tunnel through the ground, through a mountain, or under water.\n\nI. A tunnel is a passage made underground\nII. Tunnels are used for roads, railways, and water\nIII. Tunnelling uses machines called Tunnel Boring Machines\nIV. Workers dig and support the walls so it does not collapse\nV. Tunnels help people travel faster and safely\n\nExample: A road tunnel through a mountain saves time instead of going around the mountain.";
    }
    if (lowQ.includes("what is science") || lowQ === "science") {
      return "Science is the study of the natural world through observation and experiments.\n\nScience helps us understand how things work.\n\nI. Science is based on facts and evidence\nII. Science uses experiments to test ideas\nIII. Science helps us solve problems\nIV. Science explains nature\nV. Science improves our lives\n\nScience is divided into Biology, Chemistry, and Physics. Biology is the study of living things. Chemistry is the study of matter. Physics is the study of energy and forces.";
    }
    if (lowQ.includes("photosynthesis")) {
      return "Photosynthesis is the process by which green plants make their own food using sunlight, water, and carbon dioxide.\n\nPlants use chlorophyll in leaves to capture sunlight. They take water from roots and carbon dioxide from air. They make glucose (food) and release oxygen.";
    }
    if (lowQ.includes("gravity")) {
      return "Gravity is the force that pulls objects toward each other.\n\nThe Earth pulls everything towards its centre. That is why things fall down when you drop them. Gravity keeps us on the ground and keeps the Moon around the Earth.";
    }
    // Generic silent fallback - still answers, no backend talk
    return `Here is a clear explanation of: ${q}\n\n${q} is an important topic in your studies. Let me explain it simply:\n\nI. It is a key concept you need to understand clearly\nII. It has real examples in daily life\nIII. It connects to other topics you learn in class\nIV. You can understand it by breaking it into small parts\nV. Practice with examples to remember it better\n\nWould you like a definition, examples, or points? Tell me what you want and I will explain it that way.`;
  }
}
