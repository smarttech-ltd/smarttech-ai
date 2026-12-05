// functions/api/chat.js - v19.0 - DIRECT + CONTINUOUS
// Direct: Short, accurate, no noise. Continuous: Follow-ups stay on same topic.
// Sources hidden unless user asks. Backend names never shown.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions";
const COHERE_URL = "https://api.cohere.com/v2/chat";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent";
const PRIORITY = { gemini: 0, deepseek: 1, groq: 2, mistral: 3, cohere: 4 };

function fixTypos(q) {
  let s = q.toLowerCase();
  const fixes = { "mater": "matter", "matters": "matter", "scince": "science", "sciense": "science", "explan": "explain", "explian": "explain", "photosyntesis": "photosynthesis", "hydrocephlus": "hydrocephalus", "tunneling": "tunnelling", "gravty": "gravity", "chemestry": "chemistry", "biolgy": "biology", "physcs": "physics", "what is mater": "what is matter", "explain the science": "explain science" };
  for (let k in fixes) if (s.includes(k)) s = s.replaceAll(k, fixes[k]);
  return s;
}

// Is this a FOLLOW-UP? -> Use previous topic, do NOT search new topic
function isFollowUp(lowQ) {
  return /^(give|show|tell|explain|make|summar|short|brief|more|again|continue|and|also|what about|in points|in roman|examples?|definition|meaning|causes?|symptoms?|types?|why|how)/i.test(lowQ) && lowQ.split(" ").length <= 8 && !/what is (?!.*(it|that|this|them)).+/i.test(lowQ) || /^(summarized?|summarised?|summarize|summarise|short definition|brief definition|give.*definition|give.*summary|explain more|more detail|in points|give examples?|in roman numbers?)$/i.test(lowQ) || lowQ === "give summarized definition" || lowQ === "summarize" || lowQ === "explain more" || lowQ === "in points" || lowQ === "give examples";
}

// Get last real topic from conversation history (last user question that was NOT a follow-up)
function getLastTopic(messages) {
  for (let i = messages.length - 2; i >= 0; i--) {
    let c = String(messages[i]?.content || "").toLowerCase().trim();
    if (!c || c.length < 3) continue;
    if (isFollowUp(c)) continue;
    // Strip "what is", "explain", etc to get topic
    let topic = c.replace(/^(what is|what are|explain|define|describe|tell me about|give me.*about)\s+/i, "").replace(/[?!.]+$/g, "").trim();
    if (topic.length > 2) return topic;
  }
  return "";
}

function wantsReferences(lowQ) { return /reference|bibliography|citation|cite|sources?|apa|mla|harvard|chicago|vancouver|give.*source|show.*source/i.test(lowQ); }
function getCitationFormat(lowQ) {
  if (/apa/i.test(lowQ)) return "APA";
  if (/mla/i.test(lowQ)) return "MLA";
  if (/harvard/i.test(lowQ)) return "HARVARD";
  if (/chicago/i.test(lowQ)) return "CHICAGO";
  if (/vancouver/i.test(lowQ)) return "VANCOUVER";
  return "APA";
}
function formatReferences(sources, format, query) {
  if (!sources || sources.length === 0) return "";
  let lines = [];
  if (format === "APA") lines = sources.map(s => `${s.authors || "Wikipedia contributors"}. (${s.year || new Date().getFullYear()}). ${s.title || query}. ${s.name}. ${s.url}`);
  else if (format === "MLA") lines = sources.map(s => `"${s.title || query}." ${s.name}, ${s.year || new Date().getFullYear()}, ${s.url}.`);
  else if (format === "HARVARD") lines = sources.map(s => `${s.authors || "Wikipedia contributors"} (${s.year || new Date().getFullYear()}) ${s.title || query}. Available at: ${s.url}.`);
  else if (format === "CHICAGO") lines = sources.map(s => `${s.authors || "Wikipedia contributors"}. "${s.title || query}." ${s.name}. ${s.year || new Date().getFullYear()}. ${s.url}.`);
  else lines = sources.map(s => `${s.authors || "Wikipedia contributors"}. ${s.title || query}. ${s.name}. ${s.year || new Date().getFullYear()}. Available from: ${s.url}`);
  let label = format === "MLA" ? "Works Cited (MLA 9th Edition)" : format === "HARVARD" ? "References (Harvard)" : format === "CHICAGO" ? "Bibliography (Chicago)" : format === "VANCOUVER" ? "References (Vancouver)" : "References (APA 7th Edition)";
  return `\n\n${label}:\n${lines.map((l,i) => `${i+1}. ${l}`).join("\n")}`;
}

// Research - with relevance filter, throws away irrelevant papers like SCOTUS law paper for "matter"
async function doResearch(searchQuery) {
  const encoded = encodeURIComponent(searchQuery);
  let sources = [];
  let researchText = "";
  // Keywords for relevance check
  let keywords = searchQuery.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  function isRelevant(title, text) {
    if (!title) return false;
    let t = (title + " " + (text||"")).toLowerCase();
    // At least one keyword must appear in title/text, OR it's Wikipedia exact match
    if (t.includes(searchQuery.toLowerCase())) return true;
    let matches = keywords.filter(k => t.includes(k)).length;
    return matches >= 1;
  }
  const results = await Promise.allSettled([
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
            // Relevance: Wikipedia search title must contain a keyword
            if (!isRelevant(title, "")) return null;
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
    (async () => {
      try {
        const r = await fetch(`https://api.openalex.org/works?search=${encoded}&per-page=5&select=title,doi,publication_year,authorships,primary_location,cited_by_count,abstract_inverted_index`, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) return null;
        const d = await r.json();
        if (!d.results?.length) return null;
        // FILTER: Only keep papers where title contains topic keyword. This kills SCOTUS law paper for "matter"
        let filtered = d.results.filter(w => isRelevant(w.title, ""));
        if (filtered.length === 0) return null;
        return filtered.slice(0,2).map(w => {
          let words = [];
          if (w.abstract_inverted_index) for (let word in w.abstract_inverted_index) for (let pos of w.abstract_inverted_index[word]) words[pos] = word;
          let authors = (w.authorships||[]).slice(0,3).map(a => a.author?.display_name).filter(Boolean).join(", ");
          return { name: `${w.primary_location?.source?.display_name || "Academic Journal"}`, title: w.title, text: words.join(" ").slice(0,500), url: w.doi ? `https://doi.org/${w.doi}` : "", authors: authors || "Unknown", year: w.publication_year || new Date().getFullYear() };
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
  if (sources.length > 0) researchText = sources.slice(0,3).map((s,i) => `[SOURCE ${i+1} - ${s.name} - ${s.title}]\n${s.text}`).join("\n\n");
  return { researchText, sources: sources.slice(0,3) };
}

function getKnowledge(lowQ) {
  if (lowQ.includes("matter")) return "Matter is anything that has mass and takes up space. It is made of atoms and exists as solid, liquid, or gas.";
  if (lowQ.includes("science")) return "Science is the study of the natural world through observation and experiments.";
  if (lowQ.includes("quantum") && lowQ.includes("tunnell")) return "Quantum tunnelling is when a particle passes through an energy barrier it does not have enough energy to go over, because particles behave like waves.";
  if (lowQ.includes("hydrocephalus")) return "Hydrocephalus is a condition where too much cerebrospinal fluid builds up inside the brain, increasing pressure.";
  if (lowQ === "what is tunnelling" || lowQ === "tunnelling") return "Tunnelling is making a tunnel through ground, a mountain, or under water for roads, railways, or water.";
  if (lowQ.includes("photosynthesis")) return "Photosynthesis is how green plants make food using sunlight, water, and carbon dioxide, and release oxygen.";
  if (lowQ.includes("gravity")) return "Gravity is the force that pulls objects toward each other. Earth's gravity pulls everything toward its centre.";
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

    if (/what.*time|time now|current time|saa ngapi/i.test(low) && !/sometimes|anytime/i.test(low)) return jsonReply(`🕒 ${timeStr} in ${locationLabel}\n📅 ${dateStr}`);
    if (/what.*date|date today|today.*date|tarehe/i.test(low)) return jsonReply(`📅 ${dateStr}\n🕒 ${timeStr} in ${locationLabel}`);
    if (/what day|which day|day is today|siku gani/i.test(low)) return jsonReply(`📅 ${dayStr}\n🗓️ ${dateStr}`);
    if (/weather|will it rain|hali ya hewa|forecast/i.test(low)) {
      if (weatherInfo) return jsonReply(`🌤️ Weather in ${locationLabel}\n${weatherInfo}`);
      return jsonReply(`I could not fetch weather for ${locationLabel} right now.`);
    }
    if (["hi","hello","hey","hi!","hello!","hey!","habari","bonjour","mbote"].includes(low)) return jsonReply("Hello! I am SmartTech AI. How can I help you today?");
    if (/create image|generate image|make.*image|image of|picture of|diagram of/i.test(low)) {
      let topic = lastMsg.replace(/create|generate|make|show|image|picture|diagram|of/gi,"").trim() || lastMsg;
      return jsonReply(`IMAGE:${topic}`);
    }
    if (/create.*(word|pdf|ppt|powerpoint|excel|document|doc)/i.test(low)) {
      let type = /pdf/i.test(low) ? "PDF" : /ppt|powerpoint/i.test(low) ? "PPT" : /excel/i.test(low) ? "Excel" : "Word";
      return jsonReply(`DOC:${type} - ${lastMsg}`);
    }

    // === CONTINUOUS CHAT LOGIC ===
    const followUp = isFollowUp(low);
    const lastTopic = getLastTopic(messages);
    // Effective topic: if follow-up, use last topic. If new question, use current question.
    let effectiveTopic = lastTopic;
    if (!followUp) {
      effectiveTopic = lastMsg.replace(/^(what is|what are|explain|define|describe|tell me about|give me.*about)\s+/i, "").replace(/[?!.]+$/g, "").trim() || lastMsg;
    }
    // If user asks for references for a topic, keep that topic
    const userWantsRefs = wantsReferences(low);
    const citationFormat = getCitationFormat(low);

    // Research ONLY if new topic, NOT for follow-ups (follow-up uses conversation history)
    // For "give summarized definition" -> NO new research, use previous Matter research from history
    let research = { researchText: "", sources: [] };
    if (!followUp && effectiveTopic.length > 2) {
      try { research = await Promise.race([doResearch(effectiveTopic), new Promise(r => setTimeout(() => r({ researchText: "", sources: [] }), 4000))]); } catch(e){}
    } else if (followUp && lastTopic) {
      // For follow-up, research the LAST topic (not the follow-up words) - so "give summarized definition" researches "matter"
      try { research = await Promise.race([doResearch(lastTopic), new Promise(r => setTimeout(() => r({ researchText: "", sources: [] }), 4000))]); } catch(e){}
    }

    const langInstruction = lang === "sw" ? "Answer ONLY in Swahili." : lang === "fr" ? "Answer ONLY in French." : lang === "ln" ? "Answer ONLY in Lingala." : "Answer ONLY in English.";

    // === DIRECT STYLE PROMPT - NO NOISE ===
    const systemPrompt = `You are SmartTech AI. ${langInstruction}

DIRECT & ACCURATE RULES - FOLLOW STRICTLY:
1. BE DIRECT. Answer the exact question, nothing extra.
2. LENGTH: Default = SHORT. Definition = 1-2 sentences max. Explanation = 3-5 sentences max. ONLY go longer if user explicitly asks "in points", "10 points", "explain in detail", "examples".
3. NO FILLER. NEVER end with "Would you like me to explain more?", "Tell me if you want...", "Would you like examples?", "Let me know...". Just stop after answer.
4. NO NOISE. No intro like "Great question!" No "Here is a clear explanation". Just answer.
5. CONTINUOUS CHAT: This is ONE continuous conversation. User may ask follow-ups like "summarize", "in points", "examples", "explain more" - they refer to PREVIOUS topic: "${lastTopic || effectiveTopic}". Do NOT treat follow-up as new topic. Use conversation history.
6. If user says "give summarized definition" after Matter, answer: "Matter is..." in 1 sentence. Do NOT search for "give summarized definition" as a topic.
7. If user says "in points" / "give 5 points", give EXACTLY that many points, each 1 short line. No intro, no outro.
8. If user says "examples", give 2-3 short examples only.
9. ACCURACY: Use RESEARCH below if provided. Do not invent numbers/dates. "quantum tunnelling" = quantum physics, NOT road tunnels. "tunnelling" alone = road tunnels.
10. You are SmartTech AI ONLY. NEVER mention Gemini, DeepSeek, Groq, Mistral, Cohere.
11. NUMBERING SINGLE ONLY: Never "I. I."
12. No ** or * or #.
13. DO NOT add Sources/References unless user asked. System adds them.
14. If image/diagram: short explanation then new line: IMAGE_URL::https://image.pollinations.ai/prompt/{description}?width=800&height=600
User in ${locationLabel}. Time: ${timeStr}. Date: ${dateStr}. ${weatherInfo}

${research.researchText ? `=== RESEARCH FOR "${effectiveTopic}" (TRUSTED) ===\n${research.researchText}\n=== END RESEARCH ===\nSummarize ONLY what is needed for the user's CURRENT question. Keep it short.` : `=== NO RESEARCH - Answer from reliable knowledge, short, do not invent. ===`}

CONVERSATION SO FAR (use for follow-ups):
${messages.slice(-8).map(m => `${m.role}: ${String(m.content).slice(0,500)}`).join("\n")}`;

    const recent = messages.slice(-12);
    const chatMessages = [{ role: "system", content: systemPrompt }, ...recent.map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }))];

    const providers = {
      gemini: async () => {
        if (!env.GEMINI_API_KEY) throw new Error("No key");
        const prompt = chatMessages.map(m => `${m.role}: ${m.content}`).join("\n");
        const r = await fetch(`${GEMINI_URL}?key=${env.GEMINI_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 800 } }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.candidates?.[0]?.content?.parts?.[0]?.text || "";
      },
      deepseek: async () => {
        if (!env.DEEPSEEK_API_KEY) throw new Error("No key");
        const r = await fetch(DEEPSEEK_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.DEEPSEEK_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "deepseek-chat", messages: chatMessages, temperature: 0.2, max_tokens: 800 }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      groq: async () => {
        if (!env.GROQ_API_KEY) throw new Error("No key");
        const r = await fetch(GROQ_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: chatMessages, temperature: 0.2, max_tokens: 800 }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      mistral: async () => {
        if (!env.MISTRAL_API_KEY) throw new Error("No key");
        const r = await fetch(MISTRAL_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.MISTRAL_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "mistral-small-latest", messages: chatMessages, temperature: 0.2, max_tokens: 800 }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        return d.choices?.[0]?.message?.content || "";
      },
      cohere: async () => {
        if (!env.COHERE_API_KEY) throw new Error("No key");
        const cohereMessages = chatMessages.filter(m => m.role !== "system").map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
        const r = await fetch(COHERE_URL, { method: "POST", headers: { "Authorization": `Bearer ${env.COHERE_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "command-r", messages: cohereMessages, preamble: systemPrompt, temperature: 0.2, max_tokens: 800 }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error("Status " + r.status);
        const d = await r.json();
        if (typeof d.message?.content === "string") return d.message.content;
        if (Array.isArray(d.message?.content)) return d.message.content.map(c => c.text || "").join("");
        return d.text || "";
      },
    };

    let reply = "";
    try {
      const raced = Object.keys(providers).map(name => (async () => {
        const text = await providers[name]();
        if (!text || text.length < 10) throw new Error("Empty");
        return { name, text, pri: PRIORITY[name] };
      })());
      const results = await Promise.allSettled(raced);
      const successes = results.filter(r => r.status === "fulfilled").map(r => r.value).sort((a,b) => a.pri - b.pri);
      if (successes.length > 0) reply = successes[0].text;
    } catch(e){}

    if (!reply && research.sources.length > 0) {
      // Direct from research, but SHORT - first 2 sentences only, not full Wikipedia dump
      let first = research.sources[0];
      let sentences = first.text.split(/\. /).slice(0,2).join(". ");
      if (!sentences.endsWith(".")) sentences += ".";
      reply = sentences;
    }
    if (!reply) {
      let k = getKnowledge(low);
      if (k) reply = k;
    }
    if (!reply) {
      reply = `I need a bit more detail. What do you want to know about ${effectiveTopic || "this topic"} — definition, examples, or points?`;
    }

    // Strip noisy endings AI still adds
    reply = reply
      .replace(/\n*Would you like.*$/is, "")
      .replace(/\n*Tell me.*$/is, "")
      .replace(/\n*Let me know.*$/is, "")
      .replace(/\n*Do you want.*$/is, "")
      .replace(/\n*Want me to.*$/is, "")
      .replace(/\n*Feel free.*$/is, "")
      .trim();

    if (userWantsRefs) {
      reply = reply.replace(/\n*References.*$/is, "").replace(/\n*Sources:.*$/is, "").replace(/\n*Works Cited.*$/is, "").trim();
      if (research.sources.length > 0) reply += formatReferences(research.sources, citationFormat, lastMsgRaw);
      else reply += `\n\nI could not find specific references for this topic. Tell me the exact topic and format — APA, MLA, Harvard, or Chicago — and I will list them.`;
    } else {
      reply = reply.replace(/\n*📚 Sources:.*$/is, "").replace(/\n*Sources:.*$/is, "").replace(/\n*References.*$/is, "").trim();
    }

    reply = reply
      .replace(/as (an? )?(Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "")
      .replace(/I am (Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "")
      .replace(/powered by (Gemini|DeepSeek|Groq|Mistral|Cohere)[^.\n]*/gi, "")
      .replace(/^([IVX]+)\.\s+\1\.\s+/gm, "$1. ")
      .replace(/^(\d+)\.\s+\1\.\s+/gm, "$1. ")
      .trim();

    return jsonReply(reply);
  } catch (err) {
    return jsonReply("Please ask your question again and I will explain it step-by-step.");
  }
  function jsonReply(text) {
    return new Response(JSON.stringify({ reply: text }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
  }
}
