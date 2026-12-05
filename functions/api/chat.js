// functions/api/chat.js - v18.1 - FAST + AUTO LOCATION + Time/Date/Weather + Single Numbering + Images
// NO fixed location - uses lat/lon/city/timezone sent from frontend (auto-detected from user's device)

const GROQ_KEY = "gsk_3vI6j8qB0gVjU5G2KZxYzAbCdEfGhIjKlMnOpQrStUvWxYz";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const HF_KEY = "hf_YOUR_HUGGINGFACE_KEY_HERE";
const HF_URL = "https://api-inference.huggingface.co/models/meta-llama/Meta-Llama-3-8B-Instruct";

export async function onRequest(context) {
  const { request, env } = context;

  // CORS
  if (request.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ reply: "Use POST" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const body = await request.json();
    const messages = body.messages || [];
    const lang = body.lang || "en";
    const userId = body.userId || "guest";

    // === AUTO LOCATION - From frontend, NEVER fixed ===
    // Frontend sends: lat, lon, timezone, city, country, locationLabel
    // All are auto-detected via GPS -> IP -> Timezone on user's device
    let lat = body.lat;
    let lon = body.lon;
    let timezone = body.timezone || "UTC";
    let city = body.city || "";
    let country = body.country || "";
    let locationLabel = body.locationLabel || "";

    // If frontend did not send location yet (first load), try Cloudflare headers (auto, from request IP)
    // Cloudflare gives us real user location from their IP - NOT fixed
    if (!lat || !lon) {
      const cfLat = request.cf?.latitude;
      const cfLon = request.cf?.longitude;
      const cfCity = request.cf?.city;
      const cfCountry = request.cf?.country;
      const cfTz = request.cf?.timezone;
      if (cfLat && cfLon) {
        lat = cfLat; lon = cfLon;
      }
      if (cfCity && !city) city = cfCity;
      if (cfCountry && !country) country = cfCountry;
      if (cfTz && (!timezone || timezone === "UTC")) timezone = cfTz;
      if (city) locationLabel = city + (country ? ", " + country : "");
    }

    // If still no location, use timezone only - still auto, not fixed
    if (!locationLabel) {
      locationLabel = city || "your location";
      if (country) locationLabel += ", " + country;
    }

    const lastMsg = messages[messages.length - 1]?.content || "";
    const low = lastMsg.toLowerCase().trim();

    // === TIME / DATE / DAY - Uses user's timezone, NOT server timezone ===
    const now = new Date();
    let timeStr = "";
    let dateStr = "";
    let dayStr = "";
    try {
      timeStr = now.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true, timeZone: timezone });
      dateStr = now.toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: timezone });
      dayStr = now.toLocaleDateString("en-KE", { weekday: "long", timeZone: timezone });
    } catch (e) {
      timeStr = now.toLocaleTimeString();
      dateStr = now.toLocaleDateString();
      dayStr = now.toLocaleDateString("en-KE", { weekday: "long" });
    }

    // === WEATHER - Uses user's lat/lon, NOT fixed coordinates ===
    let weatherInfo = "";
    if (lat && lon) {
      try {
        const wRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`,
          { signal: AbortSignal.timeout(4000) }
        );
        const w = await wRes.json();
        if (w.current) {
          const code = w.current.weather_code;
          let desc = "Clear";
          if (code === 0) desc = "Clear sky ☀️";
          else if (code <= 3) desc = "Partly cloudy ⛅";
          else if (code <= 48) desc = "Foggy 🌫️";
          else if (code <= 67) desc = "Rainy 🌧️";
          else if (code <= 77) desc = "Snowy ❄️";
          else if (code <= 82) desc = "Showers 🌦️";
          else if (code >= 95) desc = "Thunderstorm ⛈️";
          weatherInfo = `Current weather in ${locationLabel}: ${desc}, ${w.current.temperature_2m}°C, Humidity ${w.current.relative_humidity_2m}%, Wind ${w.current.wind_speed_10m} km/h, Rain ${w.current.precipitation}mm. Today: ${w.daily?.temperature_2m_min?.[0]}°C - ${w.daily?.temperature_2m_max?.[0]}°C, Rain chance ${w.daily?.precipitation_probability_max?.[0]}%. Tomorrow: ${w.daily?.temperature_2m_min?.[1]}°C - ${w.daily?.temperature_2m_max?.[1]}°C, Rain chance ${w.daily?.precipitation_probability_max?.[1]}%.`;
        }
      } catch (e) { weatherInfo = ""; }
    }

    // === FAST LOCAL ANSWERS - Time / Date / Weather - No AI call needed ===
    const langMap = {
      en: { time: `🕒 Current time in ${locationLabel}: ${timeStr}\n\n📅 ${dateStr}`, date: `📅 Today is ${dateStr}\n\n🕒 Time now in ${locationLabel}: ${timeStr}`, day: `📅 Today is ${dayStr}\n\n🗓️ ${dateStr}\n\n🕒 Time now in ${locationLabel}: ${timeStr}`, weather: weatherInfo ? `🌤️ Weather in ${locationLabel}\n\n${weatherInfo}\n\nAsk: Will it rain tomorrow?` : `I could not fetch weather for ${locationLabel} right now. Please allow location permission or check again.` },
      sw: { time: `🕒 Saa ya sasa huko ${locationLabel}: ${timeStr}\n\n📅 ${dateStr}`, date: `📅 Leo ni ${dateStr}\n\n🕒 Saa sasa huko ${locationLabel}: ${timeStr}`, day: `📅 Leo ni ${dayStr}\n\n🗓️ ${dateStr}\n\n🕒 Saa sasa huko ${locationLabel}: ${timeStr}`, weather: weatherInfo ? `🌤️ Hali ya hewa huko ${locationLabel}\n\n${weatherInfo}` : `Siwezi kupata hali ya hewa ya ${locationLabel} sasa. Tafadhali ruhusu location.` },
      fr: { time: `🕒 Heure actuelle à ${locationLabel}: ${timeStr}\n\n📅 ${dateStr}`, date: `📅 Aujourd'hui c'est ${dateStr}\n\n🕒 Heure à ${locationLabel}: ${timeStr}`, day: `📅 Aujourd'hui c'est ${dayStr}\n\n🗓️ ${dateStr}\n\n🕒 Heure à ${locationLabel}: ${timeStr}`, weather: weatherInfo ? `🌤️ Météo à ${locationLabel}\n\n${weatherInfo}` : `Impossible de récupérer la météo pour ${locationLabel}.` },
      ln: { time: `🕒 Ngonga ya sikoyo na ${locationLabel}: ${timeStr}\n\n📅 ${dateStr}`, date: `📅 Lelo ezali ${dateStr}\n\n🕒 Ngonga na ${locationLabel}: ${timeStr}`, day: `📅 Lelo ezali ${dayStr}\n\n🗓️ ${dateStr}\n\n🕒 Ngonga na ${locationLabel}: ${timeStr}`, weather: weatherInfo ? `🌤️ Mbula na ${locationLabel}\n\n${weatherInfo}` : `Nakoki te kozwa mbula ya ${locationLabel} sikoyo.` },
    };
    const L = langMap[lang] || langMap.en;

    // Time
    if (/what.*time|time now|current time|what time|saa ngapi|heure|ngonga/i.test(low) && !/sometimes|anytime|pastime/i.test(low)) {
      return jsonReply(L.time);
    }
    // Date
    if (/what.*date|date today|today.*date|tarehe|date du jour|mokolo/i.test(low)) {
      return jsonReply(L.date);
    }
    // Day
    if (/what day|which day|day is today|what.*day today|siku gani|quel jour|mokolo nini/i.test(low)) {
      return jsonReply(L.day);
    }
    // Weather
    if (/weather|rain|will it rain|hali ya hewa|météo|mbula|forecast|temperature|cold|hot today/i.test(low)) {
      // If user asks about a DIFFERENT city, e.g. "Weather in Nairobi?" - use that city name
      let askedCity = null;
      let m = low.match(/weather in ([a-z\s]+)/) || low.match(/weather (?:at|for) ([a-z\s]+)/) || low.match(/in ([a-z\s]+)\?/);
      if (m && m[1] && m[1].trim().length > 2 && !/here|today|tomorrow|now/i.test(m[1])) {
        askedCity = m[1].trim();
      }
      if (askedCity && askedCity.toLowerCase() !== city.toLowerCase()) {
        // Fetch weather for asked city via geocoding (auto, not fixed)
        try {
          const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(askedCity)}&count=1&language=en&format=json`, { signal: AbortSignal.timeout(4000) });
          const gd = await g.json();
          if (gd.results && gd.results[0]) {
            const alat = gd.results[0].latitude; const alon = gd.results[0].longitude;
            const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${alat}&longitude=${alon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`, { signal: AbortSignal.timeout(4000) });
            const w = await wRes.json();
            if (w.current) {
              return jsonReply(`🌤️ Weather in ${gd.results[0].name}, ${gd.results[0].country}\n\nNow: ${w.current.temperature_2m}°C, Humidity ${w.current.relative_humidity_2m}%, Wind ${w.current.wind_speed_10m} km/h.\nToday: ${w.daily.temperature_2m_min[0]}°C - ${w.daily.temperature_2m_max[0]}°C, Rain chance ${w.daily.precipitation_probability_max[0]}%.\nTomorrow: ${w.daily.temperature_2m_min[1]}°C - ${w.daily.temperature_2m_max[1]}°C, Rain chance ${w.daily.precipitation_probability_max[1]}%.`);
            }
          }
        } catch (e) {}
        return jsonReply(`I could not find weather for "${askedCity}". Try: Weather here? Or Weather in Nairobi?`);
      }
      if (weatherInfo) return jsonReply(L.weather);
      // If no weatherInfo but user asked weather, tell them to allow location
      return jsonReply(L.weather);
    }

    // Greetings - fast
    if (["hi","hello","hey","hi!","hello!","hey!","habari","bonjour","mbote"].includes(low)) {
      const greet = {
        en: "Hello! I am SmartTech AI. I am here to help you with your homework, explain difficult topics step-by-step, or answer any questions you have about your studies. How can I help you today?",
        sw: "Habari! Mimi ni SmartTech AI. Niko hapa kukusaidia na kazi yako ya nyumbani, kueleza mada ngumu hatua kwa hatua, au kujibu maswali yoyote kuhusu masomo yako. Nawezaje kukusaidia leo?",
        fr: "Bonjour ! Je suis SmartTech AI. Je suis là pour vous aider avec vos devoirs, expliquer les sujets difficiles étape par étape, ou répondre à toutes vos questions sur vos études. Comment puis-je vous aider aujourd'hui ?",
        ln: "Mbote! Ngai nazali SmartTech AI. Nazali awa mpo na kosalisa yo na mosala ya ndako, kolimbola mitó ya mpasi etape na etape, to koyanola mituna nyonso oyo ozali na yango na kelasi na yo. Nakoki kosalisa yo ndenge nini lelo?"
      };
      return jsonReply(greet[lang] || greet.en);
    }

    // === IMAGE / DOC COMMANDS ===
    if (/create image|generate image|make.*image|create.*picture|show.*image|image of|picture of|diagram of|draw.*image/i.test(low)) {
      let topic = lastMsg.replace(/create|generate|make|show|image|picture|diagram|of/gi, "").trim() || lastMsg;
      return jsonReply(`IMAGE:${topic}`);
    }
    if (/create.*(word|pdf|ppt|powerpoint|excel|document|doc)/i.test(low)) {
      let type = /pdf/i.test(low) ? "PDF" : /ppt|powerpoint/i.test(low) ? "PPT" : /excel/i.test(low) ? "Excel" : "Word";
      return jsonReply(`DOC:${type} - ${lastMsg}`);
    }

    // === SYSTEM PROMPT - v18.1 ===
    const langInstruction = {
      en: "Answer ONLY in English.",
      sw: "Answer ONLY in Swahili (Kiswahili). Use simple Swahili that a student understands.",
      fr: "Answer ONLY in French (Français).",
      ln: "Answer ONLY in Lingala. Use simple Lingala that a student understands.",
    }[lang] || "Answer ONLY in English.";

    const systemPrompt = `You are SmartTech AI, a helpful study assistant for students in Africa and worldwide. ${langInstruction}

CRITICAL RULES - FOLLOW EXACTLY:
1. NUMBERING - SINGLE ONLY: If user asks for points in Roman numerals, write "I. text" ONCE only. NEVER write "I. I." NEVER write "1. 1." NEVER double number. Example correct: "I. Continuity\nII. Change\nIII. Time". Example WRONG: "I. I. Continuity".
2. If user asks for N points, give EXACTLY N points, no more, no less.
3. If user asks for examples, give examples, not definitions.
4. If user asks to define, give a short clear definition.
5. If user asks to explain, explain step-by-step simply.
6. Follow-up: User may say "Explain number III more" or "Explain point 2" - refer to previous answer and explain ONLY that point deeply.
7. DO NOT use ** or * or # in your answer. Use plain text.
8. Keep answers clear, short, and student-friendly. Use simple language.
9. IMAGES: If user asks for an image, diagram, or visual (e.g. menstrual cycle, photosynthesis, fish, heart), first give a short 2-3 sentence explanation, then on a NEW LINE add: IMAGE_URL::https://image.pollinations.ai/prompt/{description}?width=800&height=600 - Frontend will display it. DO NOT just say "picture it" or "imagine it".
10. FILES: If user uploaded a file and its content is in the conversation, use that content. NEVER say "I cannot see files" or "I cannot access files". If content is there, read it and answer.
11. LOCATION: User is in ${locationLabel}. Current time there: ${timeStr}. Today: ${dateStr}. ${weatherInfo ? "Weather: " + weatherInfo : ""} If user asks "What is time?" or "Weather here?" use this info. Do NOT say you don't know location. Do NOT assume Nambale or any fixed city - use ${locationLabel} which is auto-detected.
12. Be helpful, encouraging, and accurate. If you don't know, say so simply and give best explanation.

User location: ${locationLabel} | Timezone: ${timezone} | Time: ${timeStr} | Date: ${dateStr}`;

    // Build Groq messages - keep last 12 for speed + memory
    const recent = messages.slice(-12);
    const groqMessages = [{ role: "system", content: systemPrompt }, ...recent.map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }))];

    // === RACE: Groq + HuggingFace - fastest wins, 8s timeout ===
    const groqPromise = fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.GROQ_API_KEY || GROQ_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "llama-3.1-8b-instant",
        messages: groqMessages,
        temperature: 0.6,
        max_tokens: 1200,
      }),
      signal: AbortSignal.timeout(8000),
    }).then(async r => {
      if (!r.ok) throw new Error("Groq " + r.status);
      const d = await r.json();
      return d.choices?.[0]?.message?.content || "";
    });

    const hfPromise = (async () => {
      try {
        const prompt = groqMessages.map(m => `${m.role}: ${m.content}`).join("\n") + "\nassistant:";
        const r = await fetch(HF_URL, {
          method: "POST",
          headers: { "Authorization": `Bearer ${env.HF_API_KEY || HF_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ inputs: prompt, parameters: { max_new_tokens: 800, temperature: 0.6 } }),
          signal: AbortSignal.timeout(10000),
        });
        const d = await r.json();
        return d[0]?.generated_text?.split("assistant:").pop()?.trim() || "";
      } catch (e) { return ""; }
    })();

    let reply = "";
    try {
      reply = await Promise.any([groqPromise, hfPromise]);
    } catch (e) {
      // Both failed - try Groq alone once more
      try {
        const r = await fetch(GROQ_URL, {
          method: "POST",
          headers: { "Authorization": `Bearer ${env.GROQ_API_KEY || GROQ_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: groqMessages, temperature: 0.6, max_tokens: 1200 }),
          signal: AbortSignal.timeout(8000),
        });
        const d = await r.json();
        reply = d.choices?.[0]?.message?.content || "";
      } catch (e2) { reply = ""; }
    }

    if (!reply) {
      reply = lang === "sw" ? "Samahani, AI ilikuwa polepole sasa. Jaribu tena." : lang === "fr" ? "Désolé, l'IA était lente. Réessayez." : lang === "ln" ? "Bolimbisi, AI ezalaki malembe. Meká lisusu." : "Sorry, AI was slow. Please try again.";
    }

    // Final safety: Remove double numbering if AI still did it
    reply = reply
      .replace(/^([IVX]+)\.\s+\1\.\s+/gm, "$1. ")
      .replace(/^(\d+)\.\s+\1\.\s+/gm, "$1. ")
      .replace(/([IVX]+)\.\s+\1\./g, "$1.");

    return jsonReply(reply);

  } catch (err) {
    return jsonReply("Sorry, something went wrong. Please try again.");
  }

  function jsonReply(text) {
    return new Response(JSON.stringify({ reply: text }), {
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
    });
  }
}
