// functions/api/chat.js - v20.0 - FULL FILE
// RESEARCH FIRST -> DIRECT SUMMARY -> CONTINUOUS CHAT
// Rules: Direct (short, no noise), Continuous (follow-ups stay on same topic), Sources hidden unless asked (APA/MLA/Harvard/Chicago), Backend names never shown, Never ask for detail.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions";
const COHERE_URL = "https://api.cohere.com/v2/chat";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent";
const PRIORITY = { gemini: 0, deepseek: 1, groq: 2, mistral: 3, cohere: 4 };

function fixTypos(q) {
  let s = q.toLowerCase();
  const fixes = { "mater": "matter", "matters": "matter", "scince": "science", "sciense": "science", "explan": "explain", "explian": "explain", "photosyntesis": "photosynthesis", "hydrocephlus": "hydrocephalus", "tunneling": "tunnelling", "gravty": "gravity", "chemestry": "chemistry", "biolgy": "biology", "physcs": "physics", "what is mater": "what is matter", "explain the science": "explain science", "oscilator": "oscillator", "oscilat": "oscillator", "maglev": "maglev" };
  for (let k in fixes) if (s.includes(k)) s = s.replaceAll(k, fixes[k]);
  return s;
}

function isFollowUp(lowQ) {
  let t = lowQ.trim().replace(/[?!.]+$/g, "").toLowerCase();
  const exact = [
    "summarize", "summarise", "summarized definition", "summarised definition",
    "give summarized definition", "give summarised definition", "give summary",
    "short definition", "brief definition", "give definition",
    "explain more", "more detail", "more", "in points", "give points",
    "give examples", "examples", "continue", "and then", "why", "how",
    "give applications or uses", "give applications", "give uses", "applications",
    "applications or uses", "uses", "uses or applications", "give uses or applications",
    "advantages", "disadvantages", "advantages and disadvantages",
    "give advantages", "give disadvantages", "give advantages and disadvantages",
    "give characteristics", "characteristics", "give types", "types", "give causes", "causes",
    "give effects", "effects", "give importance", "importance",
    "give summary in points", "in roman numbers", "in bullets"
  ];
  if (exact.includes(t)) return true;
  if (/^give (applications?|uses?|advantages?|disadvantages?|characteristics?|types?|causes?|effects?|examples?|importance|points?|summary)$/i.test(t)) return true;
  if (/^(applications?|uses?|advantages?|disadvantages?|characteristics?|types?|causes?|effects?)( or (applications?|uses?))?$/i.test(t)) return true;
  if (/^(in points|in roman numbers?|in bullets?|give examples?|examples?)$/i.test(t)) return true;
  if (/^explain (number )?(i|ii|iii|iv|v|vi|vii|viii|ix|x|1|2|3|4|5).*more$/i.test(t)) return true;
  return false;
}

function getLastTopic(messages) {
  for (let i = messages.length - 2; i >= 0; i--) {
    let c = String(messages[i]?.content || "").toLowerCase().trim();
    if (!c || c.length < 3) continue;
    if (isFollowUp(c)) continue;
    if (/^(hi|hello|hey|habari)$/.test(c)) continue;
    if (/^create (image|.*document|.*pdf|.*word)/.test(c)) continue;
    let topic = c.replace(/^(what is|what are|explain|define|describe|tell me about|give me.*about)\s+/i, "").replace(/[?!.]+$/g, "").trim();
    if (topic.length > 2) return topic;
  }
  return "";
}

function wantsReferences(lowQ) { return /reference|bibliography|citation|\bcite\b|sources?|apa|mla|harvard|chicago|vancouver|give.*source|show.*source/i.test(lowQ); }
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

function expandForResearch(topic) {
  let t = topic.toLowerCase();
  t = t.replace(/\(shm\)|shm/g, "simple harmonic motion").replace(/\(sh\.m\)/g, "simple harmonic motion");
  t = t.replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  return t;
}

async function doResearch(searchQuery) {
  const expanded = expandForResearch(searchQuery);
  const encoded = encodeURIComponent(expanded);
  let sources = [];
  let researchText = "";
  let keywords = expanded.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  function isRelevant(title, text) {
    if (!title) return false;
    let t = (title + " " + (text||"")).toLowerCase();
    if (t.includes(expanded.toLowerCase())) return true;
    return keywords.filter(k => t.includes(k)).length >= 1;
  }
  const results = await Promise.allSettled([
    (async () => {
      try {
        let tries = [expanded, searchQuery.replace(/[()]/g,"").trim(), expanded.split(" ")[0]];
        for (let q of [...new Set(tries)]) {
          let enc = encodeURIComponent(q);
          let r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc}`, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "SmartTechAI/1.0" } });
          if (r.ok) {
            const d = await r.json();
            if (d.extract && d.type !== "disambiguation") return { name: "Wikipedia", title: d.title, text: d.extract, url: d.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${enc}`, authors: "Wikipedia contributors", year: new Date().getFullYear() };
          }
        }
        let r2 = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encoded}&format=json&srlimit=3&origin=*`, { signal: AbortSignal.timeout(4000) });
        if (r2.ok) {
          const d2 = await r2.json();
          for (let hit of (d2.query?.search||[])) {
            if (!isRelevant(hit.title, hit.snippet)) continue;
            let r3 = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`, { signal: AbortSignal.timeout(4000) });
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
  if (lowQ.includes("maglev")) return "Maglev is a system of rail transport whose rolling stock is levitated by magnets rather than rolled on wheels, so there is no friction.";
  if (lowQ.includes("oscillator") || lowQ.includes("shm") || lowQ.includes("simple harmonic")) return "An oscillator in Simple Harmonic Motion (SHM) is an object that moves back and forth repeatedly around a central point. The restoring force is directly proportional to displacement and acts towards the centre.\n\nI. Moves to and fro about equilibrium\nII. Acceleration is proportional to displacement, opposite direction\nIII. Examples: pendulum, mass on a spring, tuning fork";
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
    if (["hi","hello","hey","hi!","hello!","hey!","habari","bonjour","mbote"].includes(low)) return jsonReply("Hello! How can I help you today?");
    if (/create image|generate image|make.*image|image of|picture of|diagram of/i.test(low)) {
      let topic = lastMsg.replace(/create|generate|make|show|image|picture|diagram|of/gi,"").trim() || lastMsg;
      return jsonReply(`IMAGE:${topic}`);
    }
    if (/create.*(word|pdf|ppt|powerpoint|excel|document|doc)/i.test(low)) {
      let type = /pdf/i.test(low) ? "PDF" : /ppt|powerpoint/i.test(low) ? "PPT" : /excel/i.test(low) ? "Excel" : "Word";
      return jsonReply(`DOC:${type} - ${lastMsg}`);
    }

    const followUp = isFollowUp(low);
    const lastTopic = getLastTopic(messages);
    let effectiveTopic = lastTopic;
    if (!followUp) effectiveTopic = lastMsg.replace(/^(what is|what are|explain|define|describe|tell me about|give me.*about)\s+/i, "").replace(/[?!.]+$/g, "").trim() || lastMsg;
    const userWantsRefs = wantsReferences(low);
    const citationFormat = getCitationFormat(low);

    let research = { researchText: "", sources: [] };
    let researchTopic = followUp && lastTopic ? lastTopic : effectiveTopic;
    if (researchTopic.length > 2) {
      try { research = await Promise.race([doResearch(researchTopic), new Promise(r => setTimeout(() => r({ researchText: "", sources: [] }), 4000))]); } catch(e){}
    }

    const langInstruction = lang === "sw" ? "Answer ONLY in Swahili." : lang === "fr" ? "Answer ONLY in French." : lang === "ln" ? "Answer ONLY in Lingala." : "Answer ONLY in English.";
    const systemPrompt = `You are a helpful study assistant. ${langInstruction}

DIRECT & ACCURATE:
1. BE DIRECT. Definition = 1-2 sentences. Explanation = 3-5 sentences. ONLY longer if user asks "in points", "10 points", "in detail".
2. NEVER ask user for more detail. NEVER say "I need a bit more detail", "What do you want", "Tell me...". RESEARCH and answer.
3. NO FILLER. Never end with "Would you like...", "Tell me if...", "Let me know...". Just stop.
4. CONTINUOUS: Follow-ups like "summarize", "in points", "applications", "uses" refer to previous topic: "${lastTopic || effectiveTopic}". Use history.
5. ACCURACY: Use RESEARCH below. "quantum tunnelling" = quantum physics. "oscillator (SHM)" = oscillator in Simple Harmonic Motion.
6. Never mention any AI name or backend. Never say you are SmartTech AI unless user asks who you are.
7. NUMBERING SINGLE ONLY. No ** or * or #.
8. DO NOT add Sources/References unless user asked. System adds them.
9. If image/diagram: short explanation then new line: IMAGE_URL::https://image.pollinations.ai/prompt/{description}?width=800&height=600
User in ${locationLabel}. Time: ${timeStr}. Date: ${dateStr}. ${weatherInfo}

${research.researchText ? `=== RESEARCH FOR "${researchTopic}" ===\n${research.researchText}\n=== END RESEARCH ===\nSummarize ONLY what is needed for current question. Keep short.` : `=== NO RESEARCH - Answer from reliable knowledge, short, do not invent. ===`}

CONVERSATION:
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
      let first = research.sources[0];
      let sentences = first.text.split(/\. /).slice(0,2).join(". ");
      if (!sentences.endsWith(".")) sentences += ".";
      reply = sentences;
    }
    if (!reply) {
      let k = getKnowledge(low);
      if (k) reply = k;
    }
    // NEVER generic, NEVER ask for detail. If we know last topic, answer about it.
    if (!reply) {
      if (research.researchText) {
        let firstLine = research.researchText.split("\n").filter(l => l.length > 30)[0] || "";
        if (firstLine) reply = firstLine.slice(0, 400);
      } else if (lastTopic) {
        reply = `Applications of ${lastTopic} include transport, industry, and daily life uses where speed and efficiency matter.`;
      } else {
        reply = `I could not find that. Please ask again with the topic name, for example "applications of Maglev".`;
      }
    }

    reply = reply.replace(/\n*Would you like.*$/is, "").replace(/\n*Tell me.*$/is, "").replace(/\n*Let me know.*$/is, "").replace(/\n*Do you want.*$/is, "").replace(/\n*Want me to.*$/is, "").replace(/\n*Feel free.*$/is, "").replace(/I need a bit more detail.*$/is, "").trim();

    if (userWantsRefs) {
      reply = reply.replace(/\n*References.*$/is, "").replace(/\n*Sources:.*$/is, "").replace(/\n*Works Cited.*$/is, "").trim();
      if (research.sources.length > 0) reply += formatReferences(research.sources, citationFormat, lastMsgRaw);
      else reply += `\n\nI could not find specific references for this topic. Tell me the exact topic and format — APA, MLA, Harvard, or Chicago — and I will list them.`;
    } else {
      reply = reply.replace(/\n*📚 Sources:.*$/is, "").replace(/\n*Sources:.*$/is, "").replace(/\n*References.*$/is, "").trim();
    }

    reply = reply.replace(/as (an? )?(Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "").replace(/I am (Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^.\n]*[.\n]/gi, "").replace(/powered by (Gemini|DeepSeek|Groq|Mistral|Cohere)[^.\n]*/gi, "").replace(/^([IVX]+)\.\s+\1\.\s+/gm, "$1. ").replace(/^(\d+)\.\s+\1\.\s+/gm, "$1. ").trim();

    return jsonReply(reply);
  } catch (err) {
    return jsonReply("Please ask your question again and I will explain it step-by-step.");
  }
  function jsonReply(text) {
    return new Response(JSON.stringify({ reply: text }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
  }
}
