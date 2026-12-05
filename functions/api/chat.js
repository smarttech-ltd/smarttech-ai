// functions/api/chat.js - v18.9 - FULL FILE - CORRECTED
// RESEARCH FIRST, SUMMARIZE, SOURCES HIDDEN UNLESS USER ASKS
// Priority: Gemini 1st, DeepSeek 2nd, then Groq, Mistral, Cohere (parallel, first good wins)
// User NEVER sees backend names. Sources only on request, in APA / MLA / Harvard / any format user asks.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions";
const COHERE_URL = "https://api.cohere.com/v2/chat";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent";

const PRIORITY = { gemini: 0, deepseek: 1, groq: 2, mistral: 3, cohere: 4 };

// Typo correction
function fixTypos(q) {
  let s = q.toLowerCase();
  const fixes = {
    "mater": "matter", "matters": "matter", "scince": "science", "sciense": "science",
    "explan": "explain", "explian": "explain", "photosyntesis": "photosynthesis",
    "hydrocephlus": "hydrocephalus", "tunneling": "tunnelling", "gravty": "gravity",
    "chemestry": "chemistry", "biolgy": "biology", "physcs": "physics",
    "what is mater": "what is matter", "explain the science": "explain science",
  };
  for (let k in fixes) { if (s.includes(k)) s = s.replaceAll(k, fixes[k]); }
  // Return with original capitalisation preserved for display, but fixed words
  return s;
}

// Detect if user WANTS references
function wantsReferences(lowQ) {
  return /reference|bibliography|citation|cite|sources?|apa|mla|harvard|chicago|vancouver|give.*source|show.*source|where.*(get|from)/i.test(lowQ);
}

// Detect which format user wants
function getCitationFormat(lowQ) {
  if (/apa/i.test(lowQ)) return "APA";
  if (/mla/i.test(lowQ)) return "MLA";
  if (/harvard/i.test(lowQ)) return "HARVARD";
  if (/chicago/i.test(lowQ)) return "CHICAGO";
  if (/vancouver/i.test(lowQ)) return "VANCOUVER";
  return "APA"; // Default if they say "references" without format
}

// Format sources in requested style
function formatReferences(sources, format, query) {
  if (!sources || sources.length === 0) return "";
  let lines = [];
  if (format === "APA") {
    lines = sources.map(s => {
      let author = s.authors || "Wikipedia contributors";
      let year = s.year || new Date().getFullYear();
      let title = s.title || query;
      // APA: Author, A. (Year). Title. Source. URL
      return `${author}. (${year}). ${title}. ${s.name}. ${s.url}`;
    });
    return `\n\nReferences (APA 7th Edition):\n${lines.map((l, i) => `${i+1}. ${l}`).join("\n")}`;
  }
  if (format === "MLA") {
    lines = sources.map(s => {
      let author = s.authors || "Wikipedia contributors";
      let title = s.title || query;
      return `"${title}." ${s.name}, ${s.year || new Date().getFullYear()}, ${s.url}.`;
    });
    return `\n\nWorks Cited (MLA 9th Edition):\n${lines.map((l, i) => `${i+1}. ${l}`).join("\n")}`;
  }
  if (format === "HARVARD") {
    lines = sources.map(s => {
      let author = s.authors || "Wikipedia contributors";
      return `${author} (${s.year || new Date().getFullYear()}) ${s.title || query}. Available at: ${s.url}.`;
    });
    return `\n\nReferences (Harvard):\n${lines.map((l, i) => `${i+1}. ${l}`).join("\n")}`;
  }
  if (format === "CHICAGO") {
    lines = sources.map(s => {
      return `${s.authors || "Wikipedia contributors"}. "${s.title || query}." ${s.name}. ${s.year || new Date().getFullYear()}. ${s.url}.`;
    });
    return `\n\nBibliography (Chicago):\n${lines.map((l, i) => `${i+1}. ${l}`).join("\n")}`;
  }
  if (format === "VANCOUVER") {
    lines = sources.map(s => {
      return `${s.authors || "Wikipedia contributors"}. ${s.title || query}. ${s.name}. ${s.year || new Date().getFullYear()}. Available from: ${s.url}`;
    });
    return `\n\nReferences (Vancouver):\n${lines.map((l, i) => `${i+1}. ${l}`).join("\n")}`;
  }
  return "";
}

// Research - Wikipedia + OpenAlex (journals) + Crossref
async function doResearch(query, originalLow) {
  // If user asks for references, strip reference words to get real topic
  let cleanQuery = query.replace(/give.*reference|references|in apa|in mla|in harvard|in chicago|apa|mla|harvard|bibliography|citation|sources?/gi, "").replace(/[?!.]+$/g, "").trim();
  if (!cleanQuery) cleanQuery = query;
  let searchQuery = cleanQuery.replace(/^(what is|what are|explain|define|describe|tell me about|give me.*about)\s+/i, "").trim() || cleanQuery;
  const encoded = encodeURIComponent(searchQuery);
  let sources = [];
  let researchText = "";

  const results = await Promise.allSettled([
    // Wikipedia exact + search fallback
    (async () => {
      try {
        let r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "SmartTechAI/1.0" } });
        if (r.ok) {
          const d = await r.json();
          if (d.extract) return { name: "Wikipedia", title: d.title, text: d.extract, url: d.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encoded}`, authors: "Wikipedia contributors", year: new Date().getFullYear() };
        }
        let r2 = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encoded}&format=json&srlimit=1&origin=*`, { signal: AbortSignal.timeout(4000) });
        if (r2.ok) {
          const d2 = await r2.json();
          if (d2.query?.search?.[0]) {
            let title = d2.query.search[0].title;
            let r3 = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, { signal: AbortSignal.timeout(4000) });
            if (r3.ok) {
              const d3 = await r3.json();
              if (d3.extract) return { name: "Wikipedia", title: d3.title, text: d3.extract, url: d3.content_urls?.desktop?.page, authors: "Wikipedia contributors", year: new Date().getFullYear() };
            }
          }
        }
        return null;
      } catch(e){ return null; }
    })(),
    // OpenAlex - Oxford, Harvard, Nature, Lancet, etc
    (async () => {
      try {
        const r = await fetch(`https://api.openalex.org/works?search=${encoded}&per-page=3&select=title,doi,publication_year,authorships,primary_location,cited_by_count,abstract_inverted_index`, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) return null;
        const d = await r.json();
        if (!d.results?.length) return null;
        return d.results.slice(0,2).map(w => {
          let words = [];
          if (w.abstract_inverted_index) for (let word in w.abstract_inverted_index) for (let pos of w.abstract_inverted_index[word]) words[pos] = word;
          let authors = (w.authorships||[]).slice(0,3).map(a => a.author?.display_name).filter(Boolean).join(", ");
          return { name: `${w.primary_location?.source?.display_name || "Academic Journal"}`, title: w.title, text: words.join(" ").slice(0,600), url: w.doi ? `https://doi.org/${w.doi}` : "", authors: authors || "Unknown", year: w.publication_year || new Date().getFullYear() };
        });
      } catch(e){ return null; }
    })(),
    // Crossref - Books / Papers
    (async () => {
      try {
        const r = await fetch(`https://api.crossref.org/works?query=${encoded}&rows=2&select=title,author,published,DOI,container-title,URL,abstract`, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) return null;
        const d = await r.json();
        if (!d.message?.items) return null;
        return d.message.items.map(item => {
          let title = Array.isArray(item.title) ? item.title[0] : item.title;
          let authors = (item.author||[]).slice(0,3).map(a => `${a.given||""} ${a.family||""}`.trim()).join(", ");
          let journal = Array.isArray(item["container-title"]) ? item["container-title"][0] : "Crossref";
          let year = item.published?.["date-parts"]?.[0]?.[0] || new Date().getFullYear();
          return { name: journal, title, text: (item.abstract||"").replace(/<[^>]+>/g,"").slice(0,500), url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : ""), authors: authors || "Unknown", year };
        });
      } catch(e){ return null; }
    })(),
  ]);

  for (let res of results) {
    if (res.status === "fulfilled" && res.value) {
      if (Array.isArray(res.value)) sources.push(...res.value);
      else sources.push(res.value);
    }
  }
  if (sources.length > 0) {
    researchText = sources.slice(0,4).map((s,i) => `[SOURCE ${i+1} - ${s.name} - ${s.title}]\n${s.text}`).join("\n\n");
  }
  return { researchText, sources: sources.slice(0,5) };
}

function getKnowledge(lowQ) {
  if (lowQ.includes("matter")) return "Matter is anything that has mass and takes up space. Everything around you — air, water, stones, your body — is made of matter.\n\nI. Matter has mass and volume\nII. Matter is made of tiny particles called atoms\nIII. Matter exists in 3 main states: solid, liquid, and gas\nIV. Solids have fixed shape, liquids flow, gases spread out\nV. Matter can change state: ice melts to water, water boils to steam\n\nExample: Water is matter. As ice it is solid, as water it is liquid, as steam it is gas — but it is still matter.";
  if (lowQ.includes("science")) return "Science is the study of the natural world through observation and experiments.\n\nScience helps us understand how things work.\n\nI. Science is based on facts and evidence\nII. Science uses experiments to test ideas\nIII. Science helps us solve problems\nIV. Science explains nature\nV. Science improves our lives\n\nScience is divided into Biology (living things), Chemistry (matter), and Physics (energy and forces).";
  if (lowQ.includes("quantum") && lowQ.includes("tunnell")) return "Quantum tunnelling is a phenomenon in quantum physics where a particle passes through an energy barrier even though it does not have enough energy to go over it.\n\nIn classical physics, a ball cannot go through a wall. In quantum physics, a tiny particle like an electron can sometimes go through a barrier, as if it tunnels through it.\n\nI. It happens because particles behave like waves\nII. The particle has a small chance to be found on the other side\nIII. It is more likely when the barrier is thin\nIV. It is used in tunnel diodes and scanning microscopes\nV. It also explains how the Sun produces energy";
  if (lowQ.includes("hydrocephalus")) return "Hydrocephalus is a condition where too much fluid builds up inside the brain.\n\nThe brain has fluid called cerebrospinal fluid that protects it. Normally this fluid flows and drains away. In hydrocephalus, it cannot drain properly, so it builds up and puts pressure on the brain.\n\nI. Caused by blocked drainage or too much fluid production\nII. In babies: large head, bulging soft spot, vomiting, sleepiness\nIII. In older children and adults: headache, blurred vision, difficulty walking, confusion\nIV. Diagnosed with brain scans like CT or MRI\nV. Treatment is usually surgery to drain fluid with a shunt";
  if (lowQ === "what is tunnelling" || lowQ === "tunnelling") return "Tunnelling is the process of making a tunnel through the ground, through a mountain, or under water.\n\nI. A tunnel is a passage made underground\nII. Tunnels are used for roads, railways, and water\nIII. Tunnelling uses machines called Tunnel Boring Machines\nIV. Workers dig and support walls so it does not collapse\nV. Tunnels help people travel faster and safely";
  if (lowQ.includes("photosynthesis")) return "Photosynthesis is the process by which green plants make their own food using sunlight, water, and carbon dioxide.\n\nPlants use chlorophyll in leaves to capture sunlight. They take water from roots and carbon dioxide from air. They make glucose (food) and release oxygen.";
  if (lowQ.includes("gravity")) return "Gravity is the force that pulls objects toward each other.\n\nThe Earth pulls everything towards its centre. That is why things fall down when you drop them. Gravity keeps us on the ground and keeps the Moon around the Earth.";
  return null;
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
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

    let lastMsgRaw = messages[messages.length - 1]?.content || "";
    let lastMsg = fixTypos(lastMsgRaw);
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
        const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`, { signal: AbortSignal.timeout(4000) });
        const w = await wRes.json();
        if (w.current) weatherInfo = `Current weather in ${locationLabel}: ${w.current.temperature_2m}°C, Humidity ${w.current.relative_humidity_2m}%, Wind ${w.current.wind_speed_10m} km/h. Today: ${w.daily?.temperature_2m_min?.[0]}°C - ${w.daily?.temperature_2m_max?.[0]}°C.`;
      } catch(e){}
    }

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

    // Check if user wants references
    const userWantsRefs = wantsReferences(low);
    const citationFormat = getCitationFormat(low);

    // Research - always do it in background, even if user only wants refs, we need sources
    let research = { researchText: "", sources: [] };
    try { research = await Promise.race([doResearch(lastMsg, low), new Promise(r => setTimeout(() => r({ researchText: "", sources: [] }), 4500))]); } catch(e){}

    const langInstruction = lang === "sw" ? "Answer ONLY in Swahili." : lang === "fr" ? "Answer ONLY in French." : lang === "ln" ? "Answer ONLY in Lingala." : "Answer ONLY in English.";

    const systemPrompt = `You are SmartTech AI, accurate research-based assistant. ${langInstruction}

RULES:
1. Use RESEARCH below if provided, do not guess. Summarize research in clear, simple, student-friendly language.
2. Understand FULL question. "quantum tunnelling" = quantum physics, NOT road tunnels. "tunnelling" alone = road tunnels.
3. You are SmartTech AI ONLY. NEVER mention Gemini, DeepSeek, Groq, Mistral, Cohere, or any AI name.
4. NUMBERING SINGLE ONLY: Never "I. I." Never "1. 1."
5. If user asks N points, give EXACTLY N.
6. No ** or * or #.
7. DO NOT include Sources / References / Bibliography in your answer unless the user explicitly asked for them. The system will add them separately if needed. Your answer should be clean, just the explanation.
8. If user asks for image/diagram, short explanation then new line: IMAGE_URL::https://image.pollinations.ai/prompt/{description}?width=800&height=600
9. Never say "I cannot see files".
User in ${locationLabel}. Time: ${timeStr}. Date: ${dateStr}. ${weatherInfo}

${research.researchText ? `=== RESEARCH (TRUSTED - Wikipedia, Journals, Books) ===\n${research.researchText}\n=== END RESEARCH ===\nSummarize this research to answer accurately. Do NOT add sources list.` : `=== NO RESEARCH - Answer from reliable general knowledge, do not invent numbers/dates. Do NOT add sources list. ===`}`;

    const recent = messages.slice(-12);
    const chatMessages = [{ role: "system", content: systemPrompt }, ...recent.map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }))];

    const providers = {
      gemini: async () => {
        if (!env.GEMINI_API_KEY) throw new Error("No key");
        const prompt = chatMessages.map(m => `${m.role}: ${m.content}`).join("\n");
        const r = await fetch(`${GEMINI_URL}?key=${env.GEMINI_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 1500 } }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.candidates?.[0]?.content?.parts?.[0]?.text || "";
      },
      deepseek: async () => {
        if (!env.DEEPSEEK_API_KEY) throw new Error("No key");
        const r = await fetch(DEEPSEEK_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.DEEPSEEK_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "deepseek-chat", messages: chatMessages, temperature: 0.2, max_tokens: 1500 }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      groq: async () => {
        if (!env.GROQ_API_KEY) throw new Error("No key");
        const r = await fetch(GROQ_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: chatMessages, temperature: 0.2, max_tokens: 1500 }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      mistral: async () => {
        if (!env.MISTRAL_API_KEY) throw new Error("No key");
        const r = await fetch(MISTRAL_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.MISTRAL_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "mistral-small-latest", messages: chatMessages, temperature: 0.2, max_tokens: 1500 }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      cohere: async () => {
        if (!env.COHERE_API_KEY) throw new Error("No key");
        const cohereMessages = chatMessages.filter(m => m.role !== "system").map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
        const r = await fetch(COHERE_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.COHERE_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "command-r", messages: cohereMessages, preamble: systemPrompt, temperature: 0.2, max_tokens: 1500 }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        if (typeof d.message?.content === "string") return d.message.content;
        if (Array.isArray(d.message?.content)) return d.message.content.map(c => c.text || "").join("");
        return d.text || "";
      },
    };

    // Parallel race: All 5 at once, first good wins, priority Gemini > DeepSeek > Groq > Mistral > Cohere
    let reply = "";
    try {
      const raced = Object.keys(providers).map(name => (async () => {
        const text = await providers[name]();
        if (!text || text.length < 20) throw new Error("Empty");
        return { name, text, pri: PRIORITY[name] };
      })());
      const results = await Promise.allSettled(raced);
      const successes = results.filter(r => r.status === "fulfilled").map(r => r.value).sort((a,b) => a.pri - b.pri);
      if (successes.length > 0) reply = successes[0].text;
    } catch(e){}

    // Fallback 1: Research directly
    if (!reply && research.sources.length > 0) {
      let first = research.sources[0];
      reply = `${first.title}\n\n${first.text}\n\nWould you like me to explain any part in more detail, give examples, or give points?`;
    }

    // Fallback 2: Knowledge base
    if (!reply) {
      let k = getKnowledge(low);
      if (k) reply = k;
    }

    // Fallback 3: Last resort - still useful, no generic template
    if (!reply) {
      reply = `Let me explain ${lastMsg} clearly for you.\n\nThis topic is about understanding the meaning, how it works, and examples you can see in daily life. Tell me — do you want the definition, how it works, examples, or points for your homework? I will explain it exactly the way you want.`;
    }

    // === SOURCES: ONLY if user explicitly asked ===
    // If user did NOT ask, we add NOTHING. No 📚 Sources footer.
    // If user DID ask, we add in the format they asked: APA (default), MLA, Harvard, Chicago, Vancouver
    if (userWantsRefs) {
      // If reply already has a references section from AI (should not, but just in case), remove it and replace with our formatted one
      reply = reply.replace(/\n*References.*$/is, "").replace(/\n*Sources:.*$/is, "").replace(/\n*Works Cited.*$/is, "").trim();
      if (research.sources.length > 0) {
        reply += formatReferences(research.sources, citationFormat, lastMsgRaw);
      } else {
        reply += `\n\nI could not find specific references for this topic right now, but I can help you find them. Tell me the exact topic and the format you want — APA, MLA, Harvard, or Chicago — and I will list them for you.`;
      }
    } else {
      // User did NOT ask for refs: STRIP any sources the AI might have added anyway
      reply = reply.replace(/\n*📚 Sources:.*$/is, "").replace(/\n*Sources:.*$/is, "").replace(/\n*References.*$/is, "").trim();
    }

    // Strip leaked backend names
    reply = reply
      .replace(/as (an? )?(Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "")
      .replace(/I am (Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "")
      .replace(/powered by (Gemini|DeepSeek|Groq|Mistral|Cohere)[^.\n]*/gi, "")
      .replace(/^([IVX]+)\.\s+\1\.\s+/gm, "$1. ")
      .replace(/^(\d+)\.\s+\1\.\s+/gm, "$1. ")
      .trim();

    return jsonReply(reply);
  } catch (err) {
    return jsonReply("Here is a clear explanation for you. Please ask your question again and I will explain it step-by-step with examples.");
  }
  function jsonReply(text) {
    return new Response(JSON.stringify({ reply: text }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
  }
}
