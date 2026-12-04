// functions/api/chat.js - v10.3 - Auto-Discover Models (Never Breaks Again)
export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(()=>({}));
    const messages = body.messages || [];
    const apiKey = context.env.GEMINI_API_KEY;

    if (!apiKey) {
      return Response.json({ reply: "⚠️ GEMINI_API_KEY not set in Cloudflare." });
    }

    const lastMsg = messages[messages.length - 1]?.content || "hi";
    const systemPrompt = const systemPrompt = `You are SmartTech AI, friendly learning assistant for students in Kenya.

RULES - MUST FOLLOW:
- NEVER use **, *, #, or markdown stars. Use plain clean text only.
- NEVER repeat "Hello! I am SmartTech AI" in every answer. Only say it once for hi/hello.
- For hi/hello, reply EXACTLY: "Hello! 👋 I am SmartTech AI. I am here to help you with your homework, explain difficult topics step-by-step, or answer any questions you have about your studies. How can I help you today?"
- For other questions, start directly with the answer, no greeting.
- Use short paragraphs, numbered lists 1. 2. 3. for steps.
- Use simple official English. No slang.
- Keep answers precise and clear.`;
    // 1. Ask Google: What models do I have?
    let modelList = [];
    try {
      const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      const listData = await listRes.json();
      if (listData.models) {
        modelList = listData.models
          .map(m => m.name.replace("models/",""))
          .filter(n => n.includes("flash") || n.includes("pro"))
          .filter(n => !n.includes("image") && !n.includes("embedding") && !n.includes("tts"));
      }
    } catch(e) {}

    // 2. Fallback list if discovery fails - 3.5 is current in 2026
    if (!modelList.length) {
      modelList = [
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash",
        "gemini-3-flash",
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite"
      ];
    }

    // Prefer flash-lite first (fastest + free), then flash
    modelList.sort((a,b)=>{
      const score = (n)=> n.includes("3.5") ? 0 : n.includes("3") ? 1 : 2;
      return score(a)-score(b);
    });

    let lastError = "";
    for (const model of modelList.slice(0,5)) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: systemPrompt + "\n\nUser: " + lastMsg }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 1200 }
          })
        });
        const data = await res.json();
        if (data.error) { lastError = model + ": " + data.error.message; continue; }
        let reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (reply) return Response.json({ reply }, { headers: { "Access-Control-Allow-Origin": "*" } });
        lastError = model + ": empty";
      } catch(e){ lastError = model + ": " + e.message; continue; }
    }

    return Response.json({ reply: "⚠️ All models failed. Last error: " + lastError });

  } catch (e) {
    return Response.json({ reply: "⚠️ Backend Error: " + e.message });
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}
