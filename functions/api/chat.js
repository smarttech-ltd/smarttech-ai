// functions/api/chat.js - FIXED v10.2 - Auto Model Fallback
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

    // Try models in order - first one that works wins
    const models = [
      "gemini-2.5-flash",
      "gemini-2.0-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.0-flash-lite"
    ];

    let lastError = "";

    for (const model of models) {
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
        if (data.error) {
          lastError = model + ": " + data.error.message;
          continue; // Try next model
        }
        let reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (reply) {
          return Response.json({ reply }, { headers: { "Access-Control-Allow-Origin": "*" } });
        }
        lastError = model + ": empty reply";
      } catch (e) {
        lastError = model + ": " + e.message;
        continue;
      }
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
