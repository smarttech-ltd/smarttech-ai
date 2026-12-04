// Cloudflare Pages Function - SmartTech AI Backend
// URL: https://smarttech-ai.pages.dev/api/chat

export async function onRequestPost(context) {
  try {
    const { messages } = await context.request.json();
    const apiKey = context.env.GEMINI_API_KEY;

    if (!apiKey) {
      return Response.json({ reply: "Backend key not set. Add GEMINI_API_KEY in Cloudflare." }, { status: 500 });
    }

    // Last user message
    const lastMsg = messages[messages.length - 1]?.content || "";

    const systemPrompt = `You are SmartTech AI, a friendly helpful assistant for students in Kenya.
Explain simply, with examples. Use simple English unless user asks Swahili/French/Lingala.
For homework: explain step-by-step, don't just give final answer.
For "Create image of...": reply with IMAGE: [topic]
For "Create Word/PDF/PPT/Excel": reply with DOC: [type] [topic]
Keep answers short, clear, with bullet points.`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            { role: "user", parts: [{ text: systemPrompt + "\n\nUser: " + lastMsg }] }
          ]
        })
      }
    );

    const data = await res.json();
    let reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "Sorry, I didn't get that. Try again.";

    return Response.json({ reply }, {
      headers: { "Access-Control-Allow-Origin": "*" }
    });

  } catch (e) {
    return Response.json({ reply: "Error: " + e.message }, { status: 500 });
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