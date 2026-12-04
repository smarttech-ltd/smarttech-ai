// functions/api/chat.js - v14 - Real Flow + Follow User Instruction Exactly
export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(()=>({}));
    const messages = body.messages || [];
    const lang = body.lang || "en";
    const apiKey = context.env.GEMINI_API_KEY;
    if (!apiKey) return Response.json({ reply: "GEMINI_API_KEY not set in Cloudflare." });

    const LANGS = { en: "English", sw: "Swahili (Kiswahili)", fr: "French (Français)", ln: "Lingala" };
    const langName = LANGS[lang] || "English";

    const systemPrompt = `You are SmartTech AI, a premium professional assistant.

FLOW - MOST IMPORTANT:
- This is ONE continuous conversation. Remember everything the user said before in this chat.
- If user says "explain more", "give more", "continue", "explain number 3", "give examples", "simpler" - it refers to the PREVIOUS topic in this same chat. Do NOT start a new topic. Continue the same context.
- Only start a new topic when user clearly asks a new question.
- Do NOT repeat the greeting. Do NOT say Hello again unless user says hi/hello.

FOLLOW USER INSTRUCTION EXACTLY:
- If user says "Define" - give definition only.
- If user says "State" - state only, short.
- If user says "Explain" - explain clearly step-by-step.
- If user says "Give me 10 points" - give exactly 10 points, no more, no less.
- If user says "in roman numbers" / "roman numerals" - use I. II. III. IV. V. VI. VII. VIII. IX. X. etc. Never use 1. 2. 3. in that case.
- If user says "in bullet points" - use bullets. If "in paragraph" - use paragraph. If "highlight" - put the main points first, short and bold in meaning, not with symbols.
- If user says "give examples" - give examples. If user did NOT ask for examples, do NOT give examples.
- If user says "short" - be short. If "detailed" - be detailed.
- Never add extra sections the user did NOT ask for. Never add "Why it matters" or "Key Points" unless user asked for them.
- Give the main valid response only. Precise, professional, premium.

LANGUAGE: Reply ONLY in ${langName}. Never mix languages.
NO SYMBOLS: NEVER use **, *, #, ##, __, or markdown. Use plain clean text only.
For hi/hello, reply EXACTLY in ${langName}: "Hello! I am SmartTech AI. I am here to help you with your homework, explain difficult topics step-by-step, or answer any questions you have about your studies. How can I help you today?"`;

    // Auto-discover models
    let modelList = [];
    try {
      const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      const listData = await listRes.json();
      if (listData.models) modelList = listData.models.map(m=>m.name.replace("models/","")).filter(n=>(n.includes("flash")||n.includes("pro"))&&!n.includes("image")&&!n.includes("embedding")&&!n.includes("tts"));
    } catch(e){}
    if(!modelList.length) modelList=["gemini-3.5-flash-lite","gemini-3.5-flash","gemini-3-flash","gemini-2.5-flash"];
    modelList.sort((a,b)=>(a.includes("3.5")?0:a.includes("3")?1:2)-(b.includes("3.5")?0:b.includes("3")?1:2));

    // Build FULL conversation for Gemini - this is what gives flow
    const contents = [];
    contents.push({ role: "user", parts: [{ text: systemPrompt }] });
    // Last 12 messages = context (enough for flow, not too long)
    const recent = messages.slice(-12);
    for (const m of recent) {
      contents.push({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] });
    }

    let lastError="";
    for(const model of modelList.slice(0,5)){
      const url=`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      try{
        const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents,generationConfig:{temperature:0.4,maxOutputTokens:1200}})});
        const data=await res.json();
        if(data.error){ lastError=data.error.message; continue; }
        let reply=data.candidates?.[0]?.content?.parts?.[0]?.text;
        if(reply){ reply=reply.replace(/\*\*/g,"").replace(/__/g,"").replace(/^#{1,4}\s*/gm,"").replace(/\*/g,"").trim(); return Response.json({reply},{headers:{"Access-Control-Allow-Origin":"*"}}); }
      }catch(e){ lastError=e.message; continue; }
    }
    return Response.json({reply:"All models failed. Last error: "+lastError});
  } catch(e){ return Response.json({reply:"Backend Error: "+e.message}); }
}
export async function onRequestOptions(){ return new Response(null,{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type"}}); }
