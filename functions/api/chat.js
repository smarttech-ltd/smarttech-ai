/**
 * SMARTTECH AI - Cloudflare Pages Backend
 * Version 2.1 - All 5 AIs in parallel
 * Fixes: ai->assistant, parallel providers, Gemini model, follow-up research
 */

const PROVIDERS = {
  gemini: { name: "gemini", key: "GEMINI_API_KEY", defaultModel: "gemini-1.5-flash" },
  deepseek: { name: "deepseek", key: "DEEPSEEK_API_KEY", url: "https://api.deepseek.com/v1/chat/completions", defaultModel: "deepseek-chat" },
  groq: { name: "groq", key: "GROQ_API_KEY", url: "https://api.groq.com/openai/v1/chat/completions", defaultModel: "llama-3.1-8b-instant" },
  mistral: { name: "mistral", key: "MISTRAL_API_KEY", url: "https://api.mistral.ai/v1/chat/completions", defaultModel: "mistral-small-latest" },
  cohere: { name: "cohere", key: "COHERE_API_KEY", url: "https://api.cohere.com/v2/chat", defaultModel: "command-r" },
};
const PROVIDER_NAMES = Object.keys(PROVIDERS);
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_MESSAGES = 40;
const MAX_MESSAGE_LENGTH = 20000;
const MAX_TOTAL_HISTORY_LENGTH = 60000;

// ---------- CORS / JSON ----------
function getAllowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
}
function getCorsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = getAllowedOrigins(env);
  const h = { "Vary": "Origin", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "86400" };
  if (origin && allowed.includes(origin)) h["Access-Control-Allow-Origin"] = origin;
  else if (!origin && allowed.length === 0) h["Access-Control-Allow-Origin"] = "*";
  return h;
}
function reply(text, status = 200, corsHeaders = {}, extra = {}) {
  return new Response(JSON.stringify({ reply: text, ...extra }), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders } });
}

// ---------- Validation - FIX 1: ai -> assistant ----------
function validateMessages(input) {
  if (!Array.isArray(input) || input.length === 0) throw new Error("Please provide at least one message.");
  if (input.length > MAX_MESSAGES) throw new Error(`Conversation history cannot exceed ${MAX_MESSAGES} messages.`);
  let total = 0;
  const messages = input.map(m => {
    let role = m?.role;
    if (role === "ai") role = "assistant"; // FIX: frontend sends "ai"
    if (!["user", "assistant"].includes(role)) throw new Error("Each message must have a valid user or assistant role.");
    if (typeof m.content !== "string" || !m.content.trim()) throw new Error("Message content must be a non-empty string.");
    if (m.content.length > MAX_MESSAGE_LENGTH) throw new Error("A message is too long. Please shorten it.");
    total += m.content.length;
    return { role, content: m.content.trim() };
  });
  if (total > MAX_TOTAL_HISTORY_LENGTH) throw new Error("Conversation history is too large. Please start a new conversation.");
  if (messages[messages.length - 1].role !== "user") throw new Error("The latest message must be from the user.");
  return messages;
}
function safeTimezone(v) {
  if (typeof v !== "string" || v.length > 80) return "UTC";
  try { new Intl.DateTimeFormat("en", { timeZone: v }); return v; } catch { return "UTC"; }
}
function normalizeModel(v) {
  if (typeof v !== "string" || !v.trim()) return "auto";
  const m = v.trim().toLowerCase();
  return m === "automatic" ? "auto" : m;
}

// ---------- Research ----------
function cleanResearchQuery(q) {
  return q.replace(/^(what is|what are|explain|define|describe|tell me about|give me.*about|give|full meaning of|meaning of)\s+/i, "").replace(/[?!.]+$/g, "").trim() || q.trim();
}
async function fetchJson(url, timeoutMs = 5000, headers = {}) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) return null;
  return r.json();
}
function reconstructAbstract(idx) {
  if (!idx || typeof idx !== "object") return "";
  const words = [];
  for (const [w, pos] of Object.entries(idx)) {
    if (!Array.isArray(pos)) continue;
    for (const p of pos) if (Number.isInteger(p) && p >= 0) words[p] = w;
  }
  return words.filter(Boolean).join(" ").slice(0, 900);
}
async function getWikipediaSource(query) {
  try {
    const enc = encodeURIComponent(query.replace(/ /g, "_"));
    let data = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc}`, 4500, { "User-Agent": "SmartTechAI/2.0 (educational assistant)" });
    if (!data?.extract || data.type === "disambiguation") {
      const s = await fetchJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=1`, 4500);
      const title = s?.query?.search?.[0]?.title;
      if (!title) return null;
      data = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`, 4500);
    }
    if (!data?.extract || data.type === "disambiguation") return null;
    return { source: "Wikipedia", title: data.title || query, text: data.extract, url: data.content_urls?.desktop?.page || "", authors: "Wikipedia contributors", year: data.timestamp ? new Date(data.timestamp).getFullYear() : null };
  } catch { return null; }
}
async function getOpenAlexSources(query) {
  try {
    const params = new URLSearchParams({ search: query, "per-page": "3", select: "title,doi,publication_year,authorships,primary_location,abstract_inverted_index" });
    const data = await fetchJson(`https://api.openalex.org/works?${params}`, 5500);
    if (!Array.isArray(data?.results)) return [];
    return data.results.slice(0, 2).map(w => {
      const authors = (w.authorships || []).slice(0, 3).map(a => a.author?.display_name).filter(Boolean).join(", ");
      const doi = w.doi ? (w.doi.startsWith("http") ? w.doi : `https://doi.org/${w.doi}`) : "";
      return { source: w.primary_location?.source?.display_name || "Academic publication", title: w.title || "Untitled academic work", text: reconstructAbstract(w.abstract_inverted_index), url: doi, authors: authors || "Authors not listed", year: w.publication_year || null };
    }).filter(s => s.text || s.url);
  } catch { return []; }
}
async function research(query) {
  const q = cleanResearchQuery(query);
  const results = await Promise.allSettled([getWikipediaSource(q), getOpenAlexSources(q)]);
  const sources = [];
  for (const r of results) {
    if (r.status !== "fulfilled" || !r.value) continue;
    if (Array.isArray(r.value)) sources.push(...r.value); else sources.push(r.value);
  }
  return sources.slice(0, 3);
}

// ---------- References ----------
function wantsReferences(t) { return /reference|bibliography|citation|\bcite\b|apa|mla|harvard|chicago|vancouver|give.*source|show.*source/i.test(t); }
function referenceFormat(t) {
  if (/\bmla\b/i.test(t)) return "MLA";
  if (/harvard/i.test(t)) return "HARVARD";
  if (/chicago/i.test(t)) return "CHICAGO";
  if (/vancouver/i.test(t)) return "VANCOUVER";
  return "APA";
}
function formatReferences(sources, format) {
  const labels = { APA: "References (APA style)", MLA: "Works Cited (MLA style)", HARVARD: "References (Harvard style)", CHICAGO: "Bibliography (Chicago style)", VANCOUVER: "References (Vancouver style)" };
  const entries = sources.map(s => {
    const a = s.authors || "Author not listed", y = s.year || "n.d.", ti = s.title || "Untitled source", p = s.source || "", u = s.url || "";
    if (format === "MLA") return `${a}. “${ti}.” ${p}, ${y}${u ? `, ${u}` : ""}.`;
    if (format === "HARVARD") return `${a} (${y}) ${ti}. ${p}.${u ? ` Available at: ${u}.` : ""}`;
    if (format === "CHICAGO") return `${a}. “${ti}.” ${p}. ${y}.${u ? ` ${u}.` : ""}`;
    if (format === "VANCOUVER") return `${a}. ${ti}. ${p}. ${y}.${u ? ` Available from: ${u}` : ""}`;
    return `${a}. (${y}). ${ti}. ${p}.${u ? ` ${u}` : ""}`;
  });
  return `\n\n${labels[format] || labels.APA}:\n${entries.map((e, i) => `${i + 1}. ${e}`).join("\n")}`;
}

// ---------- Providers ----------
function getProviderModel(provider, env) {
  const names = { gemini: "GEMINI_MODEL", deepseek: "DEEPSEEK_MODEL", groq: "GROQ_MODEL", mistral: "MISTRAL_MODEL", cohere: "COHERE_MODEL" };
  const c = env[names[provider.name]];
  return (typeof c === "string" && c.trim()) ? c.trim() : provider.defaultModel;
}
async function callGemini(provider, env, model, apiKey, systemPrompt, history, timeout) {
  const contents = history.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt }] }, contents, generationConfig: { temperature: 0.2, maxOutputTokens: 3000 } }), signal: timeout });
  if (!r.ok) throw new Error(`gemini: HTTP ${r.status}`);
  const d = await r.json();
  const ans = d.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
  if (!ans) throw new Error("gemini: empty response");
  return ans;
}
async function callCohere(provider, model, apiKey, systemPrompt, history, timeout) {
  const r = await fetch(provider.url, { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, messages: [{ role: "system", content: systemPrompt }, ...history.map(m => ({ role: m.role, content: m.content }))], temperature: 0.2, max_tokens: 3000 }), signal: timeout });
  if (!r.ok) throw new Error(`cohere: HTTP ${r.status}`);
  const d = await r.json();
  const c = d.message?.content;
  const ans = typeof c === "string" ? c : Array.isArray(c) ? c.map(p => p.text || "").join("") : "";
  if (ans.trim().length < 2) throw new Error("cohere: empty response");
  return ans.trim();
}
async function callCompatibleProvider(provider, model, apiKey, systemPrompt, history, timeout) {
  const r = await fetch(provider.url, { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, messages: [{ role: "system", content: systemPrompt }, ...history], temperature: 0.2, max_tokens: 3000 }), signal: timeout });
  if (!r.ok) throw new Error(`${provider.name}: HTTP ${r.status}`);
  const d = await r.json();
  const ans = d.choices?.[0]?.message?.content;
  if (typeof ans !== "string" || ans.trim().length < 2) throw new Error(`${provider.name}: empty response`);
  return ans.trim();
}
async function callProvider(provider, env, systemPrompt, history) {
  const apiKey = env[provider.key];
  if (!apiKey) throw new Error(`${provider.name}: API key is not configured`);
  const model = getProviderModel(provider, env);
  const timeout = AbortSignal.timeout(DEFAULT_TIMEOUT_MS);
  if (provider.name === "gemini") return callGemini(provider, env, model, apiKey, systemPrompt, history, timeout);
  if (provider.name === "cohere") return callCohere(provider, model, apiKey, systemPrompt, history, timeout);
  return callCompatibleProvider(provider, model, apiKey, systemPrompt, history, timeout);
}

// ---------- FIX 2: All 5 in parallel, fastest wins ----------
async function askAI(env, requestedModel, query, systemPrompt, history) {
  const mode = requestedModel || "auto";
  const order = mode === "auto" ? PROVIDER_NAMES : [mode];
  const jobs = order.map(name => (async () => {
    const answer = await callProvider(PROVIDERS[name], env, systemPrompt, history);
    if (!answer?.trim()) throw new Error("empty");
    return { answer: answer.trim(), provider: name, mode };
  })());
  if (mode !== "auto") return await jobs[0];
  return await Promise.any(jobs); // only throws if ALL 5 fail
}

// ---------- Date / Weather ----------
function getDateTime(tz) {
  const now = new Date();
  return {
    time: now.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: tz }),
    date: now.toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz }),
  };
}
async function getWeather(lat, lon) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({ latitude: String(lat), longitude: String(lon), current: "temperature_2m,relative_humidity_2m,wind_speed_10m", daily: "temperature_2m_max,temperature_2m_min", timezone: "auto", forecast_days: "1" }).toString();
  const data = await fetchJson(url.toString(), 5000);
  if (!data?.current) return null;
  return `Weather: ${data.current.temperature_2m}°C, humidity ${data.current.relative_humidity_2m}%, wind ${data.current.wind_speed_10m} km/h. Today's range: ${data.daily?.temperature_2m_min?.[0]}°C to ${data.daily?.temperature_2m_max?.[0]}°C.`;
}
function stripUnwantedEnding(text) {
  return text.replace(/\n*Would you like.*$/is, "").replace(/\n*Tell me.*$/is, "").replace(/\n*Let me know.*$/is, "").replace(/\n*Do you want.*$/is, "")
    .replace(/as (an? )?(Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^\.\n]*[\.\n]/gi, "")
    .replace(/I am (Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^\.\n]*[\.\n]/gi, "").trim();
}

// ---------- Main ----------
export async function onRequest(context) {
  const { request, env } = context;
  const corsHeaders = getCorsHeaders(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return reply("Method not allowed. Use POST.", 405, corsHeaders, { error: "METHOD_NOT_ALLOWED" });
  const origin = request.headers.get("Origin");
  const allowed = getAllowedOrigins(env);
  if (origin && allowed.length > 0 && !allowed.includes(origin)) return reply("This origin is not permitted.", 403, corsHeaders, { error: "ORIGIN_NOT_ALLOWED" });
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > 200000) return reply("Request is too large.", 413, corsHeaders, { error: "PAYLOAD_TOO_LARGE" });

  try {
    const body = await request.json();
    const messages = validateMessages(body.messages);
    const language = typeof body.lang === "string" ? body.lang.toLowerCase() : "en";
    const lastMessage = messages[messages.length - 1].content;
    const normalized = lastMessage.toLowerCase().trim();
    const requestedModel = normalizeModel(body.model || body.provider);
    if (requestedModel !== "auto" && !PROVIDERS[requestedModel]) return reply(`Unknown AI model. Choose auto or one of: ${PROVIDER_NAMES.join(", ")}.`, 400, corsHeaders, { error: "INVALID_MODEL" });
    const timezone = safeTimezone(body.timezone);
    const { time, date } = getDateTime(timezone);

    if (/^(what.*time|time now|current time)/i.test(normalized)) return reply(`🕒 ${time}\n📅 ${date}`, 200, corsHeaders, { mode: requestedModel });
    if (/^(what.*date|date today|today.*date)/i.test(normalized)) return reply(`📅 ${date}\n🕒 ${time}`, 200, corsHeaders, { mode: requestedModel });
    if (/^(hi|hello|hey|habari)$/i.test(normalized)) {
      const g = { en: "Hello! Welcome to SmartTech AI. How can I help you today?", sw: "Habari! Karibu SmartTech AI. Naweza kukusaidiaje leo?", fr: "Bonjour ! Bienvenue sur SmartTech AI. Comment puis-je vous aider ?", ln: "Mbote! Boyei malamu na SmartTech AI. Ndenge nini nakoki kosalisa yo?" };
      return reply(g[language] || g.en, 200, corsHeaders, { mode: requestedModel });
    }
    if (/weather|will it rain|forecast/i.test(normalized)) {
      const lat = Number(body.lat), lon = Number(body.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        try { const w = await getWeather(lat, lon); if (w) return reply(`🌤️ ${w}`, 200, corsHeaders, { mode: requestedModel }); } catch {}
      }
    }

    // FIX 3: Follow-up research - use real topic, not "applications"
    let researchQuery = lastMessage;
    if (/^(give|full meaning|applications|uses|advantages|disadvantages|examples|in points|summary|explain more|more)/i.test(normalized)) {
      for (let i = messages.length - 2; i >= 0; i--) {
        const c = messages[i].content;
        if (c.length > 3 && !/^(give|full meaning|applications|uses|advantages|examples|in points|summary)/i.test(c.toLowerCase())) { researchQuery = c; break; }
      }
    }
    let sources = [];
    try { sources = await Promise.race([research(researchQuery), new Promise(r => setTimeout(() => r([]), 6500))]); } catch { sources = []; }

    const langMap = { sw: "Answer only in Swahili.", fr: "Answer only in French.", ln: "Answer only in Lingala.", en: "Answer only in English." };
    const langInst = langMap[language] || langMap.en;
    const researchContext = sources.length
      ? sources.map((s, i) => `[${i + 1}] ${s.source} — ${s.title}\n${s.text}\nURL: ${s.url || "Not available"}`).join("\n\n")
      : "No external research results were retrieved for this question.";

    const systemPrompt = `
You are SmartTech AI, a professional, accurate, helpful study assistant.
${langInst}
IDENTITY: Your name is SmartTech AI. Never claim to be another AI. Do not expose provider names.
1. Answer the actual question directly. Definition = 1-2 sentences. Explanation = 3-5 sentences. Expand only if user asks for detail, steps, examples or points.
2. This is one continuous conversation. Use full history. "full meaning", "applications", "uses", "in points" refer to previous topic. Do not treat as new topic.
3. For academic questions, give accurate explanations, equations, working, final answers.
4. For programming, give clean functional code and explain key parts.
5. Never invent statistics, quotes, dates or URLs. Use research below. Treat research as supporting, not absolute truth.
6. Do not add references unless user asks for sources/citations. Do not append generic invitations.
7. If user requests image/document, do not fabricate a file URL.
RETRIEVED RESEARCH:
${researchContext}
`;
    const history = messages.slice(-12).map(m => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_LENGTH) }));

    let result;
    try { result = await askAI(env, requestedModel, lastMessage, systemPrompt, history); }
    catch (e) {
      console.error("All providers failed:", e?.message);
      return reply("SmartTech AI is temporarily unable to reach the AI providers. Please try again shortly.", 503, corsHeaders, { error: "AI_PROVIDERS_UNAVAILABLE", mode: requestedModel });
    }

    let answer = stripUnwantedEnding(result.answer);
    if (!answer) return reply("I couldn't generate a complete answer. Please try again.", 502, corsHeaders, { error: "EMPTY_AI_RESPONSE", provider: result.provider, mode: requestedModel });

    if (wantsReferences(normalized)) {
      answer = answer.replace(/\n*References.*$/is, "").replace(/\n*Sources:.*$/is, "").trim();
      if (sources.length) answer += formatReferences(sources, referenceFormat(normalized));
      else answer += "\n\nNo external references were retrieved for this response. Please verify sources before academic submission.";
    } else {
      answer = answer.replace(/\n*📚 Sources:.*$/is, "").replace(/\n*Sources:.*$/is, "").replace(/\n*References.*$/is, "").trim();
    }
    return reply(answer, 200, corsHeaders, { provider: result.provider, mode: requestedModel });
  } catch (error) {
    console.error("Handler error:", error?.message);
    const msg = error instanceof SyntaxError ? "Invalid JSON request body." : error?.message || "The request could not be processed.";
    return reply(msg, 400, corsHeaders, { error: "INVALID_REQUEST" });
  }
}
