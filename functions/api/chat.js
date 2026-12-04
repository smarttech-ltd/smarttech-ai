// functions/api/chat.js - v17 - FAST + Time/Date/Weather + Storage
export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(()=>({}));
    const messages = body.messages || [];
    const lang = body.lang || "en";
    const userLat = body.lat || null;
    const userLon = body.lon || null;
    const userTz = body.timezone || "Africa/Nairobi";
    const userId = body.userId || "guest";
    const env = context.env;

    const LANGS = { en: "English", sw: "Swahili (Kiswahili)", fr: "French (Français)", ln: "Lingala" };
    const langName = LANGS[lang] || "English";
    const lastMsg = (messages[messages.length-1]?.content || "").toLowerCase();

    // === TIME / DATE / DAY - REAL, FROM USER LOCATION ===
    if (/(what.*time|time now|what.*date|date today|what day|day today|saa ngapi|tarehe|leo ni siku)/i.test(lastMsg)) {
      try {
        const now = new Date(new Date().toLocaleString("en-US", { timeZone: userTz }));
        const timeStr = now.toLocaleTimeString("en-KE", { timeZone: userTz, hour: '2-digit', minute: '2-digit' });
        const dateStr = now.toLocaleDateString("en-KE", { timeZone: userTz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const dayStr = now.toLocaleDateString("en-KE", { timeZone: userTz, weekday: 'long' });
        let reply = "";
        if (lang === "sw") reply = `Sasa ni ${timeStr}.\n\nTarehe ya leo ni ${dateStr}.\n\nSiku ya leo ni ${dayStr}.`;
        else if (lang === "fr") reply = `Il est ${timeStr}.\n\nAujourd'hui c'est ${dateStr}.\n\nJour: ${dayStr}.`;
        else if (lang === "ln") reply = `Sikoyo ezali ${timeStr}.\n\nLelo ezali ${dateStr}.\n\nMokolo: ${dayStr}.`;
        else reply = `Current time: ${timeStr}.\n\nToday's date: ${dateStr}.\n\nDay: ${dayStr}.`;
        return Response.json({ reply, provider: "System-Time", fast: true }, { headers:{"Access-Control-Allow-Origin":"*"} });
      } catch(e){}
    }

    // === WEATHER - REAL, FREE Open-Meteo ===
    if (/(weather|rain|forecast|mvua|hali ya hewa|météo|pluie)/i.test(lastMsg)) {
      try {
        const lat = userLat || -0.0833; // Nambale default
        const lon = userLon || 34.25;
        const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`);
        const w = await wRes.json();
        const codeMap = {0:"Clear sky",1:"Mainly clear",2:"Partly cloudy",3:"Overcast",45:"Fog",48:"Fog",51:"Light drizzle",61:"Light rain",63:"Moderate rain",65:"Heavy rain",71:"Light snow",80:"Rain showers",95:"Thunderstorm"};
        const cond = codeMap[w.current?.weather_code] || "Partly cloudy";
        const reply = lang==="sw"
          ? `Hali ya hewa sasa hivi:\n\nI. Joto: ${w.current?.temperature_2m}°C\nII. Hali: ${cond}\nIII. Mvua: ${w.current?.precipitation} mm\nIV. Upepo: ${w.current?.wind_speed_10m} km/h\nV. Kesho: Joto la juu ${w.daily?.temperature_2m_max?.[1]}°C, chini ${w.daily?.temperature_2m_min?.[1]}°C, nafasi ya mvua ${w.daily?.precipitation_probability_max?.[1]}%`
          : `Weather right now:\n\nI. Temperature: ${w.current?.temperature_2m}°C\nII. Condition: ${cond}\nIII. Rain: ${w.current?.precipitation} mm\nIV. Wind: ${w.current?.wind_speed_10m} km/h\nV. Tomorrow: High ${w.daily?.temperature_2m_max?.[1]}°C, Low ${w.daily?.temperature_2m_min?.[1]}°C, Rain chance ${w.daily?.precipitation_probability_max?.[1]}%`;
        return Response.json({ reply, provider: "Weather-Live", fast: true }, { headers:{"Access-Control-Allow-Origin":"*"} });
      } catch(e){}
    }

    const systemPrompt = `You are SmartTech AI, a premium professional assistant.
FLOW: ONE continuous conversation. Remember everything before. If user says explain more, continue, explain number 3, give examples, simpler - it refers to PREVIOUS topic. Do NOT start new topic.
FOLLOW USER EXACTLY: Define = definition only. State = state only. Explain = explain. Give me 10 points = exactly 10. In roman numbers = I. II. III. IV. V. VI. VII. VIII. IX. X. In bullets = bullets. In paragraph = paragraph. If user asks examples - give examples. If NOT asked, do NOT give examples. Never add Why it matters or Key Points unless asked.
LANGUAGE: Reply ONLY in ${langName}. Never mix.
NO SYMBOLS: NEVER use **, *, #, ##, __, markdown. Plain clean text only.
For hi/hello, reply EXACTLY in ${langName}: "Hello! I am SmartTech AI. I am here to help you with your homework, explain difficult topics step-by-step, or answer any questions you have about your studies. How can I help you today?"`;

    const clean = (t) => t.replace(/\*\*/g,"").replace(/__/g,"").replace(/^#{1,4}\s*/gm,"").replace(/\*/g,"").trim();
    const recent = messages.slice(-8); // Shorter = Faster
    const openAImsgs = [{ role: "system", content: systemPrompt }, ...recent.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }))];
    const geminiContents = [{ role: "user", parts: [{ text: systemPrompt }] }, ...recent.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }))];

    // Fetch with timeout = SPEED
    async function fetchTimeout(url, opts, ms=8000){
      const ctrl = new AbortController();
      const t = setTimeout(()=>ctrl.abort(), ms);
      try { const r = await fetch(url, {...opts, signal: ctrl.signal}); clearTimeout(t); return r; } catch(e){ clearTimeout(t); throw e; }
    }
    async function tryGroq(){
      if(!env.GROQ_API_KEY) return null;
      try{
        const res = await fetchTimeout("https://api.groq.com/openai/v1/chat/completions", {method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+env.GROQ_API_KEY},body:JSON.stringify({model:"llama-3.3-70b-versatile",messages:openAImsgs,temperature:0.4,max_tokens:800})}, 8000);
        const d = await res.json(); let r = d.choices?.[0]?.message?.content; return r?clean(r):null;
      }catch(e){ return null; }
    }
    async function tryGemini(){
      if(!env.GEMINI_API_KEY) return null;
      try{
        const res = await fetchTimeout(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${env.GEMINI_API_KEY}`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:geminiContents,generationConfig:{temperature:0.4,maxOutputTokens:800}})}, 8000);
        const d = await res.json(); let r = d.candidates?.[0]?.content?.parts?.[0]?.text; return r?clean(r):null;
      }catch(e){ return null; }
    }
    async function tryCompat(name, url, key, model){
      if(!key) return null;
      try{
        const res = await fetchTimeout(url, {method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify({model,messages:openAImsgs,temperature:0.4,max_tokens:800})}, 8000);
        const d = await res.json(); let r = d.choices?.[0]?.message?.content; return r?clean(r):null;
      }catch(e){ return null; }
    }

    // SPEED RACE: Groq vs Gemini - first wins
    let fast = await Promise.any([tryGroq().then(r=>r?{r,p:"Groq"}:Promise.reject()), tryGemini().then(r=>r?{r,p:"Gemini"}:Promise.reject())]).catch(()=>null);
    if(fast) {
      // STORAGE: Save to KV if you bind it later (optional)
      if(env.CHAT_KV){ try{ await env.CHAT_KV.put(`chat:${userId}:${Date.now()}`, JSON.stringify({q: lastMsg, a: fast.r, t: Date.now()})); }catch(e){} }
      return Response.json({ reply: fast.r, provider: fast.p }, { headers:{"Access-Control-Allow-Origin":"*"} });
    }
    let r = await tryCompat("DeepSeek","https://api.deepseek.com/v1/chat/completions", env.DEEPSEEK_API_KEY, "deepseek-chat");
    if(r) return Response.json({ reply: r, provider: "DeepSeek" }, { headers:{"Access-Control-Allow-Origin":"*"} });
    r = await tryCompat("Mistral","https://api.mistral.ai/v1/chat/completions", env.MISTRAL_API_KEY, "mistral-small-latest");
    if(r) return Response.json({ reply: r, provider: "Mistral" }, { headers:{"Access-Control-Allow-Origin":"*"} });
    if(env.COHERE_API_KEY){
      try{
        const res = await fetchTimeout("https://api.cohere.com/v2/chat", {method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+env.COHERE_API_KEY},body:JSON.stringify({model:"command-a-03-2025",messages:openAImsgs})}, 8000);
        const d = await res.json(); let reply = d.message?.content?.[0]?.text;
        if(reply) return Response.json({ reply: clean(reply), provider: "Cohere" }, { headers:{"Access-Control-Allow-Origin":"*"} });
      }catch(e){}
    }
    return Response.json({ reply: "All AIs busy. Try again in 5 seconds." });
  } catch(e){ return Response.json({ reply: "Backend Error: "+e.message }); }
}
export async function onRequestOptions(){ return new Response(null,{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type"}}); }
