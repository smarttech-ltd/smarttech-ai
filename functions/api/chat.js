
/**
 * SMARTTECH AI
 * Cloudflare Pages Backend
 * Version 2.0
 *
 * AI PROVIDERS:
 * 1. Google Gemini
 * 2. DeepSeek
 * 3. Groq
 * 4. Mistral
 * 5. Cohere
 *
 * MODES:
 * - Automatic provider selection
 * - Manual provider selection
 *
 * FEATURES:
 * - Conversation memory
 * - Web research
 * - Academic references
 * - Weather
 * - Date and time
 * - Language support
 *
 * Required Cloudflare secrets:
 * GEMINI_API_KEY
 * DEEPSEEK_API_KEY
 * GROQ_API_KEY
 * MISTRAL_API_KEY
 * COHERE_API_KEY
 */

const PROVIDERS = {
  gemini: {
    name: "gemini",
    key: "GEMINI_API_KEY",
    defaultModel: "gemini-2.0-flash",
  },

  deepseek: {
    name: "deepseek",
    key: "DEEPSEEK_API_KEY",
    url: "https://api.deepseek.com/v1/chat/completions",
    defaultModel: "deepseek-chat",
  },

  groq: {
    name: "groq",
    key: "GROQ_API_KEY",
    url: "https://api.groq.com/openai/v1/chat/completions",
    defaultModel: "llama-3.1-8b-instant",
  },

  mistral: {
    name: "mistral",
    key: "MISTRAL_API_KEY",
    url: "https://api.mistral.ai/v1/chat/completions",
    defaultModel: "mistral-small-latest",
  },

  cohere: {
    name: "cohere",
    key: "COHERE_API_KEY",
    url: "https://api.cohere.com/v2/chat",
    defaultModel: "command-r",
  },
};

const PROVIDER_NAMES = Object.keys(PROVIDERS);

const DEFAULT_TIMEOUT_MS = 15000;
const MAX_MESSAGES = 40;
const MAX_MESSAGE_LENGTH = 20000;
const MAX_TOTAL_HISTORY_LENGTH = 60000;


// ========================================================
// 1. HTTP AND SECURITY
// ========================================================

function getAllowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);
}

function getCorsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowedOrigins = getAllowedOrigins(env);

  const headers = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
  };

  if (origin && allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  } else if (!origin && allowedOrigins.length === 0) {
    headers["Access-Control-Allow-Origin"] = "*";
  }

  return headers;
}

function jsonResponse(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders,
    },
  });
}

function reply(text, status = 200, corsHeaders = {}, extra = {}) {
  return jsonResponse({
    reply: text,
    ...extra,
  }, status, corsHeaders);
}


// ========================================================
// 2. MESSAGE VALIDATION
// ========================================================

function validateMessages(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new Error("Please provide at least one message.");
  }

  if (input.length > MAX_MESSAGES) {
    throw new Error(
      `Conversation history cannot exceed ${MAX_MESSAGES} messages.`
    );
  }

  let totalLength = 0;

  const messages = input.map(message => {
    if (
      !message ||
      !["user", "assistant"].includes(message.role)
    ) {
      throw new Error(
        "Each message must have a valid user or assistant role."
      );
    }

    if (
      typeof message.content !== "string" ||
      !message.content.trim()
    ) {
      throw new Error(
        "Message content must be a non-empty string."
      );
    }

    if (message.content.length > MAX_MESSAGE_LENGTH) {
      throw new Error(
        "A message is too long. Please shorten it."
      );
    }

    totalLength += message.content.length;

    return {
      role: message.role,
      content: message.content.trim(),
    };
  });

  if (totalLength > MAX_TOTAL_HISTORY_LENGTH) {
    throw new Error(
      "Conversation history is too large. Please start a new conversation."
    );
  }

  if (messages[messages.length - 1].role !== "user") {
    throw new Error(
      "The latest message must be from the user."
    );
  }

  return messages;
}

function safeTimezone(value) {
  if (typeof value !== "string" || value.length > 80) {
    return "UTC";
  }

  try {
    new Intl.DateTimeFormat("en", {
      timeZone: value,
    });

    return value;
  } catch {
    return "UTC";
  }
}

function normalizeModel(value) {
  if (typeof value !== "string" || !value.trim()) {
    return "auto";
  }

  const model = value.trim().toLowerCase();

  return model === "automatic" ? "auto" : model;
}


// ========================================================
// 3. RESEARCH ENGINE
// ========================================================

function cleanResearchQuery(query) {
  return query
    .replace(
      /^(what is|what are|explain|define|describe|tell me about|give me.*about|give|full meaning of|meaning of)\s+/i,
      ""
    )
    .replace(/[?!.]+$/g, "")
    .trim() || query.trim();
}

async function fetchJson(url, timeoutMs = 5000, headers = {}) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) return null;

  return response.json();
}

function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== "object") {
    return "";
  }

  const words = [];

  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;

    for (const position of positions) {
      if (
        Number.isInteger(position) &&
        position >= 0
      ) {
        words[position] = word;
      }
    }
  }

  return words.filter(Boolean).join(" ").slice(0, 900);
}

async function getWikipediaSource(query) {
  try {
    const encoded = encodeURIComponent(
      query.replace(/ /g, "_")
    );

    let data = await fetchJson(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`,
      4500,
      {
        "User-Agent": "SmartTechAI/2.0 (educational assistant)",
      }
    );

    if (
      !data?.extract ||
      data.type === "disambiguation"
    ) {
      const search = await fetchJson(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=1`,
        4500
      );

      const title = search?.query?.search?.[0]?.title;

      if (!title) return null;

      data = await fetchJson(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`,
        4500
      );
    }

    if (
      !data?.extract ||
      data.type === "disambiguation"
    ) {
      return null;
    }

    return {
      source: "Wikipedia",
      title: data.title || query,
      text: data.extract,
      url: data.content_urls?.desktop?.page || "",
      authors: "Wikipedia contributors",
      year: data.timestamp
        ? new Date(data.timestamp).getFullYear()
        : null,
    };

  } catch {
    return null;
  }
}

async function getOpenAlexSources(query) {
  try {
    const params = new URLSearchParams({
      search: query,
      "per-page": "3",
      select: "title,doi,publication_year,authorships,primary_location,abstract_inverted_index",
    });

    const data = await fetchJson(
      `https://api.openalex.org/works?${params}`,
      5500
    );

    if (!Array.isArray(data?.results)) {
      return [];
    }

    return data.results.slice(0, 2).map(work => {
      const authors = (work.authorships || [])
        .slice(0, 3)
        .map(item => item.author?.display_name)
        .filter(Boolean)
        .join(", ");

      const doi = work.doi
        ? (
          work.doi.startsWith("http")
            ? work.doi
            : `https://doi.org/${work.doi}`
        )
        : "";

      return {
        source:
          work.primary_location?.source?.display_name ||
          "Academic publication",

        title: work.title || "Untitled academic work",

        text: reconstructAbstract(
          work.abstract_inverted_index
        ),

        url: doi,

        authors: authors || "Authors not listed",

        year: work.publication_year || null,
      };

    }).filter(source => source.text || source.url);

  } catch {
    return [];
  }
}

async function research(query) {
  const cleanedQuery = cleanResearchQuery(query);

  const results = await Promise.allSettled([
    getWikipediaSource(cleanedQuery),
    getOpenAlexSources(cleanedQuery),
  ]);

  const sources = [];

  for (const result of results) {
    if (
      result.status !== "fulfilled" ||
      !result.value
    ) {
      continue;
    }

    if (Array.isArray(result.value)) {
      sources.push(...result.value);
    } else {
      sources.push(result.value);
    }
  }

  return sources.slice(0, 3);
}


// ========================================================
// 4. ACADEMIC REFERENCES
// ========================================================

function wantsReferences(text) {
  return /reference|bibliography|citation|\bcite\b|apa|mla|harvard|chicago|vancouver|give.*source|show.*source/i.test(text);
}

function referenceFormat(text) {
  if (/\bmla\b/i.test(text)) return "MLA";
  if (/harvard/i.test(text)) return "HARVARD";
  if (/chicago/i.test(text)) return "CHICAGO";
  if (/vancouver/i.test(text)) return "VANCOUVER";

  return "APA";
}

function formatReferences(sources, format) {
  const labels = {
    APA: "References (APA style)",
    MLA: "Works Cited (MLA style)",
    HARVARD: "References (Harvard style)",
    CHICAGO: "Bibliography (Chicago style)",
    VANCOUVER: "References (Vancouver style)",
  };

  const entries = sources.map(source => {
    const author = source.authors || "Author not listed";
    const year = source.year || "n.d.";
    const title = source.title || "Untitled source";
    const publication = source.source || "";
    const url = source.url || "";

    if (format === "MLA") {
      return `${author}. “${title}.” ${publication}, ${year}${url ? `, ${url}` : ""}.`;
    }

    if (format === "HARVARD") {
      return `${author} (${year}) ${title}. ${publication}.${url ? ` Available at: ${url}.` : ""}`;
    }

    if (format === "CHICAGO") {
      return `${author}. “${title}.” ${publication}. ${year}.${url ? ` ${url}.` : ""}`;
    }

    if (format === "VANCOUVER") {
      return `${author}. ${title}. ${publication}. ${year}.${url ? ` Available from: ${url}` : ""}`;
    }

    return `${author}. (${year}). ${title}. ${publication}.${url ? ` ${url}` : ""}`;
  });

  return `\n\n${labels[format] || labels.APA}:\n${entries.map((entry, index) => `${index + 1}. ${entry}`).join("\n")}`;
}


// ========================================================
// 5. AUTOMATIC PROVIDER ROUTING
// ========================================================

function chooseProviderOrder(query) {
  const text = query.toLowerCase();

  let preferred = "groq";

  if (
    /\b(code|coding|program|javascript|python|debug|algorithm|sql)\b/.test(text)
  ) {
    preferred = "deepseek";

  } else if (
    /\b(essay|write|rewrite|story|email|letter|proposal|creative)\b/.test(text)
  ) {
    preferred = "mistral";

  } else if (
    /\b(research|academic|journal|paper|study|citation|reference)\b/.test(text)
  ) {
    preferred = "gemini";

  } else if (
    /\b(swahili|kiswahili|lingala|french|translate|translation)\b/.test(text)
  ) {
    preferred = "mistral";
  }

  return [
    preferred,
    ...PROVIDER_NAMES.filter(name => name !== preferred),
  ];
}

function getProviderModel(provider, env) {
  const envNames = {
    gemini: "GEMINI_MODEL",
    deepseek: "DEEPSEEK_MODEL",
    groq: "GROQ_MODEL",
    mistral: "MISTRAL_MODEL",
    cohere: "COHERE_MODEL",
  };

  const configured = env[envNames[provider.name]];

  return (
    typeof configured === "string" &&
    configured.trim()
  )
    ? configured.trim()
    : provider.defaultModel;
}


// ========================================================
// 6. GEMINI INTEGRATION
// ========================================================

async function callGemini(
  provider,
  env,
  model,
  apiKey,
  systemPrompt,
  history,
  timeout
) {
  const contents = history.map(message => ({
    role: message.role === "assistant" ? "model" : "user",

    parts: [
      {
        text: message.content,
      },
    ],
  }));

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: "POST",

    headers: {
      "Content-Type": "application/json",
    },

    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: systemPrompt,
          },
        ],
      },

      contents,

      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 3000,
      },
    }),

    signal: timeout,
  });

  if (!response.ok) {
    throw new Error(
      `gemini: HTTP ${response.status}`
    );
  }

  const data = await response.json();

  const answer = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("")
    .trim();

  if (!answer) {
    throw new Error("gemini: empty response");
  }

  return answer;
}


// ========================================================
// 7. COHERE INTEGRATION
// ========================================================

async function callCohere(
  provider,
  model,
  apiKey,
  systemPrompt,
  history,
  timeout
) {
  const response = await fetch(provider.url, {
    method: "POST",

    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },

    body: JSON.stringify({
      model,

      messages: [
        {
          role: "system",
          content: systemPrompt,
        },

        ...history.map(message => ({
          role: message.role,
          content: message.content,
        })),
      ],

      temperature: 0.2,
      max_tokens: 3000,
    }),

    signal: timeout,
  });

  if (!response.ok) {
    throw new Error(
      `cohere: HTTP ${response.status}`
    );
  }

  const data = await response.json();

  const content = data.message?.content;

  const answer = typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map(part => part.text || "").join("")
      : "";

  if (answer.trim().length < 2) {
    throw new Error("cohere: empty response");
  }

  return answer.trim();
}


// ========================================================
// 8. OPENAI-COMPATIBLE PROVIDERS
// DEEPSEEK, GROQ AND MISTRAL
// ========================================================

async function callCompatibleProvider(
  provider,
  model,
  apiKey,
  systemPrompt,
  history,
  timeout
) {
  const response = await fetch(provider.url, {
    method: "POST",

    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },

    body: JSON.stringify({
      model,

      messages: [
        {
          role: "system",
          content: systemPrompt,
        },

        ...history,
      ],

      temperature: 0.2,
      max_tokens: 3000,
    }),

    signal: timeout,
  });

  if (!response.ok) {
    throw new Error(
      `${provider.name}: HTTP ${response.status}`
    );
  }

  const data = await response.json();

  const answer = data.choices?.[0]?.message?.content;

  if (
    typeof answer !== "string" ||
    answer.trim().length < 2
  ) {
    throw new Error(
      `${provider.name}: empty response`
    );
  }

  return answer.trim();
}


// ========================================================
// 9. UNIFIED PROVIDER CONNECTION
// ========================================================

async function callProvider(
  provider,
  env,
  systemPrompt,
  history
) {
  const apiKey = env[provider.key];

  if (!apiKey) {
    throw new Error(
      `${provider.name}: API key is not configured`
    );
  }

  const model = getProviderModel(provider, env);

  const timeout = AbortSignal.timeout(
    DEFAULT_TIMEOUT_MS
  );

  if (provider.name === "gemini") {
    return callGemini(
      provider,
      env,
      model,
      apiKey,
      systemPrompt,
      history,
      timeout
    );
  }

  if (provider.name === "cohere") {
    return callCohere(
      provider,
      model,
      apiKey,
      systemPrompt,
      history,
      timeout
    );
  }

  return callCompatibleProvider(
    provider,
    model,
    apiKey,
    systemPrompt,
    history,
    timeout
  );
}


// ========================================================
// 10. AI ROUTING ENGINE
// ========================================================

async function askAI(
  env,
  requestedModel,
  query,
  systemPrompt,
  history
) {
  const mode = requestedModel || "auto";

  const order = mode === "auto"
    ? chooseProviderOrder(query)
    : [mode];

  const errors = [];

  for (const providerName of order) {
    const provider = PROVIDERS[providerName];

    if (!provider) {
      throw new Error("Invalid AI provider.");
    }

    try {
      const answer = await callProvider(
        provider,
        env,
        systemPrompt,
        history
      );

      if (!answer || !answer.trim()) {
        throw new Error("Empty AI response.");
      }

      return {
        answer: answer.trim(),
        provider: providerName,
        mode,
      };

    } catch (error) {
      console.error(
        `SmartTech AI provider failure (${providerName}):`,
        error?.message || "Unknown error"
      );

      errors.push(providerName);

      // Manual selection never switches providers.
      if (mode !== "auto") {
        throw error;
      }
    }
  }

  console.error(
    "SmartTech AI: all automatic provider attempts failed.",
    errors
  );

  throw new Error(
    "All configured AI providers are currently unavailable."
  );
}


// ========================================================
// 11. DATE AND TIME
// ========================================================

function getDateTime(timezone) {
  const now = new Date();

  return {
    time: now.toLocaleTimeString("en-KE", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: timezone,
    }),

    date: now.toLocaleDateString("en-KE", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: timezone,
    }),
  };
}


// ========================================================
// 12. WEATHER
// ========================================================

async function getWeather(latitude, longitude) {
  const url = new URL(
    "https://api.open-meteo.com/v1/forecast"
  );

  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),

    current:
      "temperature_2m,relative_humidity_2m,wind_speed_10m",

    daily:
      "temperature_2m_max,temperature_2m_min",

    timezone: "auto",
    forecast_days: "1",
  }).toString();

  const data = await fetchJson(
    url.toString(),
    5000
  );

  if (!data?.current) return null;

  return (
    `Weather: ${data.current.temperature_2m}°C, ` +
    `humidity ${data.current.relative_humidity_2m}%, ` +
    `wind ${data.current.wind_speed_10m} km/h. ` +
    `Today's temperature range: ` +
    `${data.daily?.temperature_2m_min?.[0]}°C to ` +
    `${data.daily?.temperature_2m_max?.[0]}°C.`
  );
}


// ========================================================
// 13. RESPONSE CLEANUP
// ========================================================

function stripUnwantedEnding(text) {
  return text
    .replace(/\n*Would you like.*$/is, "")
    .replace(/\n*Tell me.*$/is, "")
    .replace(/\n*Let me know.*$/is, "")
    .replace(/\n*Do you want.*$/is, "")

    .replace(
      /as (an? )?(Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^\.\n]*[\.\n]/gi,
      ""
    )

    .replace(
      /I am (Gemini|DeepSeek|Groq|Mistral|Cohere|Meta AI|ChatGPT|Claude)[^\.\n]*[\.\n]/gi,
      ""
    )

    .trim();
}


// ========================================================
// 14. MAIN CLOUDFLARE PAGES HANDLER
// ========================================================

export async function onRequest(context) {
  const { request, env } = context;

  const corsHeaders = getCorsHeaders(
    request,
    env
  );

  // OPTIONS
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  // POST ONLY
  if (request.method !== "POST") {
    return reply(
      "Method not allowed. Use POST.",
      405,
      corsHeaders,
      {
        error: "METHOD_NOT_ALLOWED",
      }
    );
  }

  // ORIGIN VALIDATION
  const origin = request.headers.get("Origin");

  const allowedOrigins = getAllowedOrigins(env);

  if (
    origin &&
    allowedOrigins.length > 0 &&
    !allowedOrigins.includes(origin)
  ) {
    return reply(
      "This origin is not permitted.",
      403,
      corsHeaders,
      {
        error: "ORIGIN_NOT_ALLOWED",
      }
    );
  }

  // PAYLOAD SIZE
  const contentLength = Number(
    request.headers.get("Content-Length") || 0
  );

  if (contentLength > 200000) {
    return reply(
      "Request is too large.",
      413,
      corsHeaders,
      {
        error: "PAYLOAD_TOO_LARGE",
      }
    );
  }

  try {
    const body = await request.json();

    const messages = validateMessages(
      body.messages
    );

    const language =
      typeof body.lang === "string"
        ? body.lang.toLowerCase()
        : "en";

    const lastMessage =
      messages[messages.length - 1].content;

    const normalizedMessage =
      lastMessage.toLowerCase().trim();

    const requestedModel = normalizeModel(
      body.model || body.provider
    );

    // MODEL VALIDATION
    if (
      requestedModel !== "auto" &&
      !PROVIDERS[requestedModel]
    ) {
      return reply(
        `Unknown AI model. Choose auto or one of: ${PROVIDER_NAMES.join(", ")}.`,
        400,
        corsHeaders,
        {
          error: "INVALID_MODEL",
        }
      );
    }

    // TIMEZONE
    const timezone = safeTimezone(
      body.timezone
    );

    const { time, date } = getDateTime(
      timezone
    );

    // DIRECT TIME RESPONSE
    if (
      /^(what.*time|time now|current time)/i.test(
        normalizedMessage
      )
    ) {
      return reply(
        `🕒 ${time}\n📅 ${date}`,
        200,
        corsHeaders,
        {
          mode: requestedModel,
        }
      );
    }

    // DIRECT DATE RESPONSE
    if (
      /^(what.*date|date today|today.*date)/i.test(
        normalizedMessage
      )
    ) {
      return reply(
        `📅 ${date}\n🕒 ${time}`,
        200,
        corsHeaders,
        {
          mode: requestedModel,
        }
      );
    }

    // GREETINGS
    if (
      /^(hi|hello|hey|habari)$/i.test(
        normalizedMessage
      )
    ) {
      const greeting = {
        en: "Hello! Welcome to SmartTech AI. How can I help you today?",
        sw: "Habari! Karibu SmartTech AI. Naweza kukusaidiaje leo?",
        fr: "Bonjour ! Bienvenue sur SmartTech AI. Comment puis-je vous aider ?",
        ln: "Mbote! Boyei malamu na SmartTech AI. Ndenge nini nakoki kosalisa yo?",
      };

      return reply(
        greeting[language] || greeting.en,
        200,
        corsHeaders,
        {
          mode: requestedModel,
        }
      );
    }

    // WEATHER
    if (
      /weather|will it rain|forecast/i.test(
        normalizedMessage
      )
    ) {
      const lat = Number(body.lat);
      const lon = Number(body.lon);

      if (
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        lat >= -90 &&
        lat <= 90 &&
        lon >= -180 &&
        lon <= 180
      ) {
        try {
          const weather = await getWeather(
            lat,
            lon
          );

          if (weather) {
            return reply(
              `🌤️ ${weather}`,
              200,
              corsHeaders,
              {
                mode: requestedModel,
              }
            );
          }

        } catch (error) {
          console.warn(
            "Weather lookup failed:",
            error?.message || "unknown error"
          );
        }
      }
    }

    // ====================================================
    // 15. RESEARCH
    // ====================================================

    let sources = [];

    try {
      sources = await Promise.race([
        research(lastMessage),

        new Promise(resolve =>
          setTimeout(() => resolve([]), 6500)
        ),
      ]);

    } catch {
      sources = [];
    }

    // ====================================================
    // 16. LANGUAGE INSTRUCTIONS
    // ====================================================

    const languageInstructions = {
      sw: "Answer only in Swahili.",
      fr: "Answer only in French.",
      ln: "Answer only in Lingala.",
      en: "Answer only in English.",
    };

    const languageInstruction =
      languageInstructions[language] ||
      languageInstructions.en;

    // ====================================================
    // 17. RESEARCH CONTEXT
    // ====================================================

    const researchContext = sources.length
      ? sources.map((source, index) =>
          `[${index + 1}] ${source.source} — ${source.title}\n${source.text}\nURL: ${source.url || "Not available"}`
        ).join("\n\n")

      : "No external research results were retrieved for this question.";

    // ====================================================
    // 18. SMARTTECH AI SYSTEM PROMPT
    // ====================================================

    const systemPrompt = `
You are SmartTech AI, a professional, accurate,
helpful and responsible study and general-purpose assistant.

${languageInstruction}

IDENTITY:
- Your name is SmartTech AI.
- Be professional, clear, friendly and informative.
- Never claim to be another AI assistant.
- Do not expose internal provider names or API details.

RESPONSE GUIDELINES:

1. Answer the user's actual question directly and accurately.

2. For simple definitions, normally use 1–2 sentences.

3. For short explanations, normally use 3–5 sentences.

4. Expand when the user requests detail, steps, examples or points.

5. Use conversation history to understand follow-up questions
   and references to earlier topics.

6. For academic questions, provide accurate explanations,
   relevant equations, calculations and examples.

7. For mathematical and physics problems, show the necessary
   formulas, substitutions, working and final answers.

8. For programming questions, provide clean, functional,
   well-organized code and explain important sections.

9. For research, distinguish verified information from
   uncertain or incomplete evidence.

10. Never invent statistics, quotations, publication details,
    dates or URLs.

11. Treat retrieved research as supporting material,
    not unquestionable truth.

12. Never claim to have browsed or verified something
    unless the supplied research supports that claim.

13. Use readable formatting. Use headings and lists
    when they improve clarity.

14. Do not add references unless the user asks for
    sources or citations.

15. Do not append generic invitations or repetitive
    follow-up questions.

16. If the user requests an image or document, do not
    fabricate a generated file or image URL.

RETRIEVED RESEARCH:

${researchContext}
`;

    // ====================================================
    // 19. CONVERSATION HISTORY
    // ====================================================

    const history = messages.slice(-12).map(
      message => ({
        role: message.role,
        content: message.content.slice(
          0,
          MAX_MESSAGE_LENGTH
        ),
      })
    );

    // ====================================================
    // 20. AI RESPONSE
    // ====================================================

    let result;

    try {
      result = await askAI(
        env,
        requestedModel,
        lastMessage,
        systemPrompt,
        history
      );

    } catch (error) {
      console.error(
        "SmartTech AI request failed:",
        error?.message || "unknown error"
      );

      return reply(
        "SmartTech AI is temporarily unable to reach the selected AI provider. Please try again shortly.",
        503,
        corsHeaders,
        {
          error: "AI_PROVIDERS_UNAVAILABLE",
          mode: requestedModel,
        }
      );
    }

    // ====================================================
    // 21. CLEAN RESPONSE
    // ====================================================

    let answer = stripUnwantedEnding(
      result.answer
    );

    if (!answer) {
      return reply(
        "I couldn't generate a complete answer. Please try again.",
        502,
        corsHeaders,
        {
          error: "EMPTY_AI_RESPONSE",
          provider: result.provider,
          mode: requestedModel,
        }
      );
    }

    // ====================================================
    // 22. REFERENCES
    // ====================================================

    if (wantsReferences(normalizedMessage)) {
      answer = answer
        .replace(/\n*References.*$/is, "")
        .replace(/\n*Sources:.*$/is, "")
        .trim();

      if (sources.length) {
        answer += formatReferences(
          sources,
          referenceFormat(normalizedMessage)
        );

      } else {
        answer +=
          "\n\nNo external references were retrieved for this response. Please verify sources before academic submission.";
      }

    } else {
      answer = answer
        .replace(/\n*📚 Sources:.*$/is, "")
        .replace(/\n*Sources:.*$/is, "")
        .replace(/\n*References.*$/is, "")
        .trim();
    }

    // ====================================================
    // 23. SUCCESS RESPONSE
    // ====================================================

    return reply(
      answer,
      200,
      corsHeaders,
      {
        provider: result.provider,
        mode: requestedModel,
      }
    );

  } catch (error) {

    console.error(
      "SmartTech AI handler error:",
      error?.message || "unknown error"
    );

    const message =
      error instanceof SyntaxError
        ? "Invalid JSON request body."
        : error?.message || "The request could not be processed.";

    return reply(
      message,
      400,
      corsHeaders,
      {
        error: "INVALID_REQUEST",
      }
    );
  }
}
