// functions/api/chat.js - v15 - 7 AIs Auto-Fallback
export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(()=>({}));
    const messages = body.messages || [];
    const lang = body.lang || "en";
    const env = context.env;

    const LANGS = { en: "English", sw: "Swahili (Kiswahili)", fr: "French (Français)", ln: "Lingala" };
    const langName = LANGS[lang] || "English";

    const systemPrompt = `You are SmartTech AI, a premium professional assistant.
FLOW: This is ONE continuous conversation. Remember everything before in this chat. If user says "explain more", "continue", "explain number 3", "give examples", "simpler" - it refers to PREVIOUS topic. Do NOT start new topic.
FOLLOW USER INSTRUCTION EXACTLY: If user says Define - definition only. State - state only. Explain - explain. Give me 10 points - exactly 10. In roman numbers - use I. II. III. IV. V. VI. VII. VIII. IX. X. In bullets - bullets. In paragraph - paragraph. If user asks examples - give examples. If NOT asked, do NOT give examples. Never add "Why it matters" or "Key Points" unless user asked.
LANGUAGE: Reply ONLY in ${langName}. Never mix.
NO SYMBOLS: NEVER use **, *, #, ##, __, or markdown. Plain clean text only.
For hi/hello, reply EXACTLY in ${langName}: "Hello! I am SmartTech AI. I am here to help you with your homework, explain difficult topics step-by-step, or answer any questions you have about your studies. How can I help you today?"`;

    const clean = (t) => t.replace(/\*\*/g,"").replace(/__/g,"").replace(/^#{1,4}\s*/gm,"").replace(/\*/g,"").trim();

    // Build full conversation for OpenAI-style APIs
    const recent = messages.slice(-12);
    const openAImsgs = [{ role: "system", content: systemPrompt }, ...recent.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }))];
    const geminiContents = [{ role: "user", parts: [{ text: systemPrompt }] }, ...recent.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }))];

    let lastError = "";

    // --- 1. GEMINI ---
    if (env.GEMINI_API_KEY) {
      try {
        let modelList = [];
        try {
          const lr = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${env.GEMINI_API_KEY}`);
          const ld = await lr.json();
          if (ld.models) modelList = ld.models.map(m=>m.name.replace("models/","")).filter(n=>(n.includes("flash")||n.includes("pro"))&&!n.includes("image")&&!n.includes("embedding")&&!n.includes("tts"));
        } catch(e){}
        if(!modelList.length) modelList=["gemini-3.5-flash-lite","gemini-3.5-flash","gemini-3-flash"];
        for (const model of modelList.slice(0,3)) {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`, { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ contents: geminiContents, generationConfig:{temperature:0.4,maxOutputTokens:1200} }) });
          const data = await res.json();
          if (data.error) { lastError = "Gemini: "+data.error.message; continue; }
          let reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (reply) return Response.json({ reply: clean(reply), provider: "Gemini" }, { headers:{"Access-Control-Allow-Origin":"*"} });
        }
      } catch(e){ lastError = "Gemini: "+e.message; }
    }

    // --- Helper for OpenAI-compatible APIs ---
    async function tryOpenAICompat(name, url, key, model) {
      if (!key) return null;
      try {
        const res = await fetch(url, { method:"POST", headers:{"Content-Type":"application/json","Authorization":"Bearer "+key}, body: JSON.stringify({ model, messages: openAImsgs, temperature: 0.4, max_tokens: 1200 }) });
        const data = await res.json();
        if (data.error) { lastError = name+": "+(data.error.message||JSON.stringify(data.error)); return null; }
        let reply = data.choices?.[0]?.message?.content;
        if (reply) return clean(reply);
        return null;
      } catch(e){ lastError = name+": "+e.message; return null; }
    }

    // --- 2. GROQ (Llama - Fastest, Free) ---
    let r = await tryOpenAICompat("Groq", "https://api.groq.com/openai/v1/chat/completions", env.GROQ_API_KEY, "llama-3.3-70b-versatile");
    if (r) return Response.json({ reply: r, provider: "Groq" }, { headers:{"Access-Control-Allow-Origin":"*"} });

    // --- 3. DEEPSEEK ---
    r = await tryOpenAICompat("DeepSeek", "https://api.deepseek.com/v1/chat/completions", env.DEEPSEEK_API_KEY, "deepseek-chat");
    if (r) return Response.json({ reply: r, provider: "DeepSeek" }, { headers:{"Access-Control-Allow-Origin":"*"} });

    // --- 4. OPENAI ---
    r = await tryOpenAICompat("OpenAI", "https://api.openai.com/v1/chat/completions", env.OPENAI_API_KEY, "gpt-4o-mini");
    if (r) return Response.json({ reply: r, provider: "OpenAI" }, { headers:{"Access-Control-Allow-Origin":"*"} });

    // --- 5. MISTRAL ---
    r = await tryOpenAICompat("Mistral", "https://api.mistral.ai/v1/chat/completions", env.MISTRAL_API_KEY, "mistral-small-latest");
    if (r) return Response.json({ reply: r, provider: "Mistral" }, { headers:{"Access-Control-Allow-Origin":"*"} });

    // --- 6. COHERE ---
    if (env.COHERE_API_KEY) {
      try {
        const lastMsg = recent[recent.length-1]?.content || "hi";
        const res = await fetch("https://api.cohere.com/v2/chat", { method:"POST", headers:{"Content-Type":"application/json","Authorization":"Bearer "+env.COHERE_API_KEY}, body: JSON.stringify({ model:"command-a-03-2025", messages: openAImsgs }) });
        const data = await res.json();
        let reply = data.message?.content?.[0]?.text;
        if (reply) return Response.json({ reply: clean(reply), provider: "Cohere" }, { headers:{"Access-Control-Allow-Origin":"*"} });
        if (data.message) lastError = "Cohere: "+data.message;
      } catch(e){ lastError = "Cohere: "+e.message; }
    }

    // --- 7. CLAUDE (Anthropic) ---
    if (env.ANTHROPIC_API_KEY) {
      try {
        const claudeMsgs = recent.map(m => ({ role: m.role==="assistant"?"assistant":"user", content: m.content }));
        const res = await fetch("https://api.anthropic.com/v1/messages", { method:"POST", headers:{"Content-Type":"application/json","x-api-key":env.ANTHROPIC_API_KEY,"anthropic-version":"2023-06-01"}, body: JSON.stringify({ model:"claude-3-5-haiku-latest", max_tokens:1200, system: systemPrompt, messages: claudeMsgs }) });
        const data = await res.json();
        let reply = data.content?.[0]?.text;
        if (reply) return Response.json({ reply: clean(reply), provider: "Claude" }, { headers:{"Access-Control-Allow-Origin":"*"} });
        if (data.error) lastError = "Claude: "+data.error.message;
      } catch(e){ lastError = "Claude: "+e.message; }
    }

    return Response.json({ reply: "All AIs failed. Last error: "+lastError+". Add at least one key in Cloudflare: GEMINI_API_KEY, GROQ_API_KEY, DEEPSEEK_API_KEY." });
  } catch(e){ return Response.json({ reply: "Backend Error: "+e.message }); }
}
export async function onRequestOptions(){ return new Response(null,{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type"}}); }
