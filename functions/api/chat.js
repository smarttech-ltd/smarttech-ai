// functions/api/chat.js - v12 Premium - One Language, No Stars, Precise
export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(()=>({}));
    const messages = body.messages || [];
    const lang = body.lang || "en";
    const apiKey = context.env.GEMINI_API_KEY;

    if (!apiKey) {
      return Response.json({ reply: "GEMINI_API_KEY not set in Cloudflare." });
    }

    const lastMsg = messages[messages.length - 1]?.content || "hi";

    const LANGS = {
      en: "English",
      sw: "Swahili (Kiswahili)",
      fr: "French (Français)",
      ln: "Lingala"
    };
    const langName = LANGS[lang] || "English";

    const systemPrompt = `You are SmartTech AI, a premium professional assistant.

STRICT RULES - MUST FOLLOW ALL:
1. LANGUAGE: Reply ONLY in ${langName}. Never mix languages. Never translate unless user asks.
2. NO FORMATTING SYMBOLS: NEVER use **, *, #, ##, __, or markdown. Use plain clean text only.
3. NO REPEAT GREETING: Only say Hello for hi/hello. For other questions, start directly with the answer.
4. PRECISE PREMIUM STYLE:
   - Start with 1 clear definition sentence.
   - Then Key Points as numbered list: 1. 2. 3.
   - Then 1 real-life example.
   - Then 1 line: Why it matters.
   - Keep it short, clear, professional. No long paragraphs. No fluff.
5. For hi/hello, reply EXACTLY in ${langName}: "Hello! I am SmartTech AI. I am here to help you with your homework, explain difficult topics step-by-step, or answer any questions you have about your studies. How can I help you today?"
6. For homework, explain step-by-step, numbered.
7. If user asks for simpler, use simpler words, still in ${langName}.`;

    // Auto-discover models
    let modelList = [];
    try {
      const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      const listData = await listRes.json();
      if (listData.models) {
        modelList = listData.models
          .map(m => m.name.replace("models/",""))
          .filter(n => (n.includes("flash") || n.includes("pro")) && !n.includes("image") && !n.includes("embedding") && !n.includes("tts"));
      }
    } catch(e) {}
    if (!modelList.length) modelList = ["gemini-3.5-flash-lite","gemini-3.5-flash","gemini-3-flash","gemini-2.5-flash"];
    modelList.sort((a,b)=> (a.includes("3.5")?0:a.includes("3")?1:2) - (b.includes("3.5")?0:b.includes("3")?1:2));

    let lastError = "";
    for (const model of modelList.slice(0,5)) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: systemPrompt + "\n\nUser: " + lastMsg }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 900 }
          })
        });
        const data = await res.json();
        if (data.error) { lastError = data.error.message; continue; }
        let reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (reply) {
          // Clean any stars / hashtags Gemini still sends
          reply = reply.replace(/\*\*/g,"").replace(/(^|\s)\*/g,"$1").replace(/^#{1,4}\s*/gm,"").replace(/__/g,"").trim();
          return Response.json({ reply }, { headers: { "Access-Control-Allow-Origin": "*" } });
        }
      } catch(e){ lastError = e.message; continue; }
    }
    return Response.json({ reply: "All models failed. Last error: " + lastError });
  } catch (e) {
    return Response.json({ reply: "Backend Error: " + e.message });
  }
}
export async function onRequestOptions() {
  return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
}
