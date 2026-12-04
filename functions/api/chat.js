// functions/api/chat.js - FIXED v10.1
export async function onRequestPost(context) {
  try {
    const body = await context.request.json().catch(()=>({}));
    const messages = body.messages || [];
    const apiKey = context.env.GEMINI_API_KEY;

    if (!apiKey) {
      return Response.json({ reply: "⚠️ GEMINI_API_KEY not set in Cloudflare. Go to Pages > smarttech-ai > Settings > Environment variables > Add GEMINI_API_KEY" });
    }

    const lastMsg = messages[messages.length - 1]?.content || "hi";

    const systemPrompt = `You are SmartTech AI, friendly assistant for students in Kenya. Explain simply, with examples. Use simple English unless user asks Swahili/French/Lingala. For homework, explain step-by-step.`;

    // Try 1.5-flash first - most stable free model
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: systemPrompt + "\n\nUser: " + lastMsg }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 1000 }
      })
    });

    const data = await res.json();

    // If Gemini error, show it - so we know what to fix
    if (data.error) {
      return Response.json({ reply: "⚠️ Gemini Error: " + data.error.message + " (Code: " + data.error.code + ")" });
    }

    let reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!reply) {
      return Response.json({ reply: "⚠️ Gemini returned empty. Raw: " + JSON.stringify(data).slice(0, 300) });
    }

    return Response.json({ reply }, { headers: { "Access-Control-Allow-Origin": "*" } });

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
