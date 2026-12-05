// SmartTech AI - Clean Rebuild
// Flow: history -> research -> LLM summarizes -> answer
// No hardcoded answers. No follow-up lists. No typo lists. No generic fallbacks.

const PROVIDERS = [
  { name: "gemini", url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent", key: "GEMINI_API_KEY" },
  { name: "deepseek", url: "https://api.deepseek.com/v1/chat/completions", key: "DEEPSEEK_API_KEY" },
  { name: "groq", url: "https://api.groq.com/openai/v1/chat/completions", key: "GROQ_API_KEY" },
  { name: "mistral", url: "https://api.mistral.ai/v1/chat/completions", key: "MISTRAL_API_KEY" },
  { name: "cohere", url: "https://api.cohere.com/v2/chat", key: "COHERE_API_KEY" },
];

// ---------- Research ----------
async function research(query) {
  const q = query.replace(/^(what is|what are|explain|define|describe|tell me about|give me.*about|give|full meaning of|meaning of)\s+/i, "").replace(/[?!.]+$/g, "").trim() || query;
  const enc = encodeURIComponent(q);
  const out = [];

  const jobs = [
    // Wikipedia
    (async () => {
      try {
        const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc}`, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "SmartTech/1.0" } });
        if (r.ok) {
          const d = await r.json();
          if (d.extract && d.type !== "disambiguation") return { source: "Wikipedia", title: d.title, text: d.extract, url: d.content_urls?.desktop?.page, authors: "Wikipedia contributors", year: new Date().getFullYear() };
        }
        const s = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc}&format=json&srlimit=1&origin=*`, { signal: AbortSignal.timeout(4000) });
        if (s.ok) {
          const d = await s.json();
          const hit = d.query?.search?.[0];
          if (hit) {
            const r2 = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`, { signal: AbortSignal.timeout(4000) });
            if (r2.ok) {
              const d2 = await r2.json();
              if (d2.extract) return { source: "Wikipedia", title: d2.title, text: d2.extract, url: d2.content_urls?.desktop?.page, authors: "Wikipedia contributors", year: new Date().getFullYear() };
            }
          }
        }
        return null;
      } catch { return null; }
    })(),
    // OpenAlex - journals
    (async () => {
      try {
        const r = await fetch(`https://api.openalex.org/works?search=${enc}&per-page=3&select=title,doi,publication_year,authorships,primary_location,abstract_inverted_index`, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) return null;
        const d = await r.json();
        if (!d.results?.length) return null;
        return d.results.slice(0, 2).map(w => {
          const words = [];
          if (w.abstract_inverted_index) for (const word in w.abstract_inverted_index) for (const pos of w.abstract_inverted_index[word]) words[pos] = word;
          const authors = (w.authorships || []).slice(0, 3).map(a => a.author?.display_name).filter(Boolean).join(", ");
          return { source: w.primary_location?.source?.display_name || "Academic Journal", title: w.title, text: words.join(" ").slice(0, 500), url: w.doi ? `https://doi.org/${w.doi}` : "", authors: authors || "Unknown", year: w.publication_year || new Date().getFullYear() };
        });
      } catch { return null; }
    })(),
  ];

  const results = await Promise.allSettled(jobs);
  for (const r of results) {
    if (r.status === "fulfilled" && r.value) {
      if (Array.isArray(r.value)) out.push(...r.value);
      else out.push(r.value);
    }
  }
  return out.slice(0, 3);
}

// ---------- References ----------
function wantsRefs(text) {
  return /reference|bibliography|citation|\bcite\b|apa|mla|harvard|chicago|vancouver|give.*source|show.*source/i.test(text);
}
function refFormat(text) {
  if (/apa/i.test(text)) return "APA";
  if (/mla/i.test(text)) return "MLA";
  if (/harvard/i.test(text)) return "HARVARD";
  if (/chicago/i.test(text)) return "CHICAGO";
  if (/vancouver/i.test(text)) return "VANCOUVER";
  return "APA";
}
function formatRefs(sources, format) {
  const label = format === "MLA" ? "Works Cited (MLA 9th Edition)" : format === "HARVARD" ? "References (Harvard)" : format === "CHICAGO" ? "Bibliography (Chicago)" : format === "VANCOUVER" ? "References (Vancouver)" : "References (APA 7th Edition)";
  const lines = sources.map(s => {
    if (format === "APA") return `${s.authors}. (${s.year}). ${s.title}. ${s.source}. ${s.url}`;
    if (format === "MLA") return `"${s.title}." ${s.source}, ${s.year}, ${s.url}.`;
    if (format === "HARVARD") return `${s.authors} (${s.year}) ${s.title}. Available at: ${s.url}.`;
    if (format === "CHICAGO") return `${s.authors}. "${s.title}." ${s.source}. ${s.year}. ${s.url}.`;
    return `${s.authors}. ${s.title}. ${s.source}. ${s.year}. Available from: ${s.url}`;
  });
  return `\n\n${label}:\n${lines.map((l, i) => `${i + 1}. ${l}`).join("\n")}`;
}

// ---------- LLM ----------
async function askLLM(env, system, history) {
  const jobs = PROVIDERS.map(p => (async () => {
    const key = env[p.key];
    if (!key) throw new Error("no key");
    if (p.name === "gemini") {
      const prompt = `${system}\n\n${history.map(m => `${m.role}: ${m.content}`).join("\n")}`;
      const r = await fetch(`${p.url}?key=${key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 1000 } }), signal: AbortSignal.timeout(9000) });
      if (!r.ok) throw new Error("gemini " + r.status);
      const d = await r.json();
      const t = d.candidates?.[0]?.content?.parts?.[0]?.text || "";
      if (t.length < 10) throw new Error("empty");
      return t;
    }
    if (p.name === "cohere") {
      const r = await fetch(p.url, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "command-r", messages: history.filter(m => m.role !== "system").map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content })), preamble: system, temperature: 0.2, max_tokens: 1000 }), signal: AbortSignal.timeout(9000) });
      if (!r.ok) throw new Error("cohere " + r.status);
      const d = await r.json();
      const t = typeof d.message?.content === "string" ? d.message.content : Array.isArray(d.message?.content) ? d.message.content.map(c => c.text || "").join("") : d.text || "";
      if (t.length < 10) throw new Error("empty");
      return t;
    }
    const model = p.name === "deepseek" ? "deepseek-chat" : p.name === "groq" ? "llama-3.1-8b-instant" : "mistral-small-latest";
    const r = await fetch(p.url, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, messages: [{ role: "system", content: system }, ...history], temperature: 0.2, max_tokens: 1000 }), signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error(p.name + " " + r.status);
    const d = await r.json();
    const t = d.choices?.[0]?.message?.content || "";
    if (t.length < 10) throw new Error("empty");
    return t;
  })());
  return Promise.any(jobs);
}

// ---------- Handler ----------
export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (request.method !== "POST") return reply("Use POST");

  try {
    const body = await request.json();
    const messages = body.messages || [];
    const lang = body.lang || "en";
    const last = messages[messages.length - 1]?.content || "";
    const low = last.toLowerCase().trim();

    // Time / date / weather - direct, no LLM needed
    const tz = body.timezone || "UTC";
    const now = new Date();
    let timeStr = "", dateStr = "";
    try {
      timeStr = now.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: tz });
      dateStr = now.toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz });
    } catch { timeStr = now.toLocaleTimeString(); dateStr = now.toLocaleDateString(); }

    if (/^(what.*time|time now|current time)/i.test(low)) return reply(`🕒 ${timeStr}\n📅 ${dateStr}`);
    if (/^(what.*date|date today|today.*date)/i.test(low)) return reply(`📅 ${dateStr}\n🕒 ${timeStr}`);
    if (/^(hi|hello|hey|habari)$/i.test(low)) return reply("Hello! How can I help you today?");
    if (/create image|generate image|image of|picture of|diagram of/i.test(low)) {
      const topic = last.replace(/create|generate|make|show|image|picture|diagram|of/gi, "").trim() || last;
      return reply(`IMAGE:${topic}`);
    }
    if (/create.*(word|pdf|ppt|powerpoint|excel|document|doc)/i.test(low)) {
      const type = /pdf/i.test(low) ? "PDF" : /ppt|powerpoint/i.test(low) ? "PPT" : /excel/i.test(low) ? "Excel" : "Word";
      return reply(`DOC:${type} - ${last}`);
    }
    if (/weather|will it rain|forecast/i.test(low) && body.lat && body.lon) {
      try {
        const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${body.lat}&longitude=${body.lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`, { signal: AbortSignal.timeout(4000) })).json();
        if (w.current) return reply(`🌤️ Weather: ${w.current.temperature_2m}°C, Humidity ${w.current.relative_humidity_2m}%, Wind ${w.current.wind_speed_10m} km/h. Today: ${w.daily?.temperature_2m_min?.[0]}°C - ${w.daily?.temperature_2m_max?.[0]}°C.`);
      } catch {}
    }

    // Research - for the current question, using full history for context
    let sources = [];
    try {
      sources = await Promise.race([
        research(last),
        new Promise(r => setTimeout(() => r([]), 4000))
      ]);
    } catch { sources = []; }

    const langLine = lang === "sw" ? "Answer ONLY in Swahili." : lang === "fr" ? "Answer ONLY in French." : lang === "ln" ? "Answer ONLY in Lingala." : "Answer ONLY in English.";

    const system = `You are a helpful study assistant. ${langLine}

Rules:
- Be direct and accurate. Definition = 1-2 sentences. Explanation = 3-5 sentences. Only longer if user asks for points, detail, or examples.
- This is one continuous conversation. Use the full history. If user says "full meaning", "applications", "uses", "in points", "examples", they mean the previous topic. Do not treat it as a new topic.
- Use the research below if it matches the question. Do not invent numbers, dates, or facts.
- Never mention any AI name or backend. Never say you are SmartTech AI unless asked who you are.
- No ** or * or #. Numbering: write "I. text" once, never "I. I."
- Do not add Sources or References unless asked. Do not end with "Would you like...", "Tell me...", "Let me know...". Just stop after the answer.
- If user asks for image/diagram, give short explanation then new line: IMAGE_URL::https://image.pollinations.ai/prompt/{description}?width=800&height=600

${sources.length ? `Research:\n${sources.map((s, i) => `[${i + 1}] ${s.source} - ${s.title}\n${s.text}`).join("\n\n")}` : "No research found. Answer from reliable general knowledge, short, do not invent."}`;

    const history = messages.slice(-12).map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }));

    let answer = "";
    try {
      answer = await askLLM(env, system, history);
    } catch {
      // All LLMs failed: use research directly, still a real answer
      if (sources.length) {
        const first = sources[0];
        answer = first.text.split(". ").slice(0, 2).join(". ") + ".";
      } else {
        answer = "Please try again.";
      }
    }

    // Strip noise
    answer = answer
      .replace(/\n*Would you like.*$/is, "")
      .replace(/\n*Tell me.*$/is, "")
      .replace(/\n*Let me know.*$/is, "")
      .replace(/\n*Do you want.*$/is, "")
      .replace(/\n*I need.*detail.*$/is, "")
      .replace(/as (an? )?(Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "")
      .replace(/I am (Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "")
      .trim();

    // Sources: only if user asked
    if (wantsRefs(low)) {
      answer = answer.replace(/\n*References.*$/is, "").replace(/\n*Sources:.*$/is, "").trim();
      if (sources.length) answer += formatRefs(sources, refFormat(low));
    } else {
      answer = answer.replace(/\n*📚 Sources:.*$/is, "").replace(/\n*Sources:.*$/is, "").replace(/\n*References.*$/is, "").trim();
    }

    return reply(answer);
  } catch {
    return reply("Please try again.");
  }

  function reply(text) {
    return new Response(JSON.stringify({ reply: text }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
  }
}
