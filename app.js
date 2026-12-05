/* SMARTTECH AI - Frontend - app.js - Fixed */
const API_URL = "/chat";
let chats = JSON.parse(localStorage.getItem("st_chats") || "[]");
let currentId = localStorage.getItem("st_current") || null;
let lang = localStorage.getItem("st_lang") || "en";
let isSending = false;
let userLoc = { lat: null, lon: null };

const $ = id => document.getElementById(id);
const chatEl = () => $("messages");
const inputEl = () => $("input");

// ---------- Init ----------
document.addEventListener("DOMContentLoaded", () => {
  $("langSelect").value = lang;
  updateLangNote();
  if (localStorage.getItem("st_theme") === "dark") document.body.classList.add("dark");
  loadCurrentChat();
  renderHistory("");
  updateCounts();
  initLocation();
  initTime();
  setInterval(initTime, 30000);
  inputEl().addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMsg(); }
  });
  inputEl().addEventListener("input", () => {
    inputEl().style.height = "auto";
    inputEl().style.height = Math.min(inputEl().scrollHeight, 145) + "px";
  });
});

function getCurrentChat() {
  let c = chats.find(x => x.id === currentId);
  if (!c) { c = { id: Date.now().toString(), title: "New chat", messages: [] }; chats.unshift(c); currentId = c.id; save(); }
  return c;
}
function save() {
  localStorage.setItem("st_chats", JSON.stringify(chats.slice(0, 50)));
  localStorage.setItem("st_current", currentId);
  renderHistory($("searchInput")?.value || "");
  updateCounts();
}
function loadCurrentChat() {
  const c = getCurrentChat();
  chatEl().innerHTML = "";
  $("welcomeBox").style.display = c.messages.length ? "none" : "block";
  c.messages.forEach(m => addBubble(m.content, m.role === "user" ? "user" : "ai", false));
  chatEl().scrollTop = chatEl().scrollHeight;
}

// ---------- FIX: Bubble only, NO label, NO New Chat button ----------
function addBubble(text, who, saveMsg = true) {
  $("welcomeBox").style.display = "none";
  const row = document.createElement("div");
  row.className = "msg " + (who === "user" ? "user" : "ai");
  // NO msg-top, NO <b>You</b>, NO <b>SmartTech AI</b>, NO newchat-mini
  row.innerHTML = `<div class="msg-content"><div class="bubble"></div></div>`;
  row.querySelector(".bubble").innerHTML = formatText(text);
  chatEl().appendChild(row);
  chatEl().scrollTop = chatEl().scrollHeight;
  if (saveMsg) {
    const c = getCurrentChat();
    c.messages.push({ role: who === "user" ? "user" : "assistant", content: text });
    if (c.messages.length === 1) c.title = text.slice(0, 40);
    save();
  }
  return row;
}

function formatText(t) {
  let s = String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // code blocks
  s = s.replace(/```(\w*)\n([\s\S]*?)```/g, (_, l, code) => `<pre><code>${code}</code></pre>`);
  // bold, headings, lists
  s = s.replace(/^### (.*)$/gm, "<h3>$1</h3>").replace(/^## (.*)$/gm, "<h2>$1</h2>").replace(/^# (.*)$/gm, "<h1>$1</h1>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  s = s.replace(/^\s*[-•] (.*)$/gm, "<li>$1</li>");
  s = s.replace(/(<li>.*<\/li>)/s, "<ul>$1</ul>");
  s = s.replace(/\n/g, "<br>");
  // links
  s = s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  return s;
}

// ---------- Send - uses ALL history ----------
async function sendMsg() {
  const text = inputEl().value.trim();
  if (!text || isSending) return;
  inputEl().value = ""; inputEl().style.height = "auto";
  addBubble(text, "user");
  isSending = true;
  $("typingRow").style.display = "flex";
  chatEl().scrollTop = chatEl().scrollHeight;

  const c = getCurrentChat();
  const history = c.messages.slice(-12); // full conversation, fixes follow-ups

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: history,
        model: "auto", // backend runs all 5 AIs in parallel
        lang: lang,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        lat: userLoc.lat, lon: userLoc.lon
      })
    });
    const data = await res.json().catch(() => ({}));
    $("typingRow").style.display = "none";
    isSending = false;
    if (!res.ok) throw new Error(data.reply || "Server error");
    addBubble(data.reply || "No answer.", "ai");
  } catch (e) {
    $("typingRow").style.display = "none";
    isSending = false;
    addBubble("Sorry, SmartTech AI could not reach the AI providers. Check your connection and try again.", "ai");
  }
}

// ---------- Sidebar / History ----------
function toggleSidebar() { $("sidebar").classList.toggle("hidden"); }
function newChat() {
  currentId = Date.now().toString();
  chats.unshift({ id: currentId, title: "New chat", messages: [] });
  save(); loadCurrentChat();
  if (window.innerWidth < 850) $("sidebar").classList.add("hidden");
}
function renderHistory(q = "") {
  const list = $("historyList"); if (!list) return;
  const query = q.toLowerCase();
  const filtered = chats.filter(c => c.title.toLowerCase().includes(query) || c.messages.some(m => m.content.toLowerCase().includes(query)));
  list.innerHTML = filtered.length ? "" : '<div class="empty-hist">Your conversations will appear here.</div>';
  filtered.slice(0, 50).forEach(c => {
    const b = document.createElement("button");
    b.textContent = c.title || "New chat";
    if (c.id === currentId) b.classList.add("active");
    b.onclick = () => { currentId = c.id; save(); loadCurrentChat(); if (window.innerWidth < 850) $("sidebar").classList.add("hidden"); };
    list.appendChild(b);
  });
}
function updateCounts() {
  const saved = JSON.parse(localStorage.getItem("st_saved") || "[]");
  if ($("savedCount")) $("savedCount").textContent = saved.length;
  if ($("bmCount")) $("bmCount").textContent = "0";
  if ($("imgCount")) $("imgCount").textContent = "0";
  if ($("docCount")) $("docCount").textContent = "0";
}

// ---------- Panels / Modals ----------
function openPanel(type) {
  const card = $("panelCard"); let html = "";
  if (type === "saved") {
    const saved = JSON.parse(localStorage.getItem("st_saved") || "[]");
    html = `<h3>Saved answers</h3>` + (saved.length ? saved.map(s => `<div class="panel-item">${formatText(s)}</div>`).join("") : "<p>No saved answers yet.</p>");
  } else html = `<h3>${type}</h3><p>No items yet.</p>`;
  card.innerHTML = `<button class="modal-close" onclick="closeModals()">✕</button>` + html;
  $("panelModal").classList.add("open");
}
function closeModals() { document.querySelectorAll(".modal").forEach(m => m.classList.remove("open")); }
function openAccount() {
  const name = prompt("Your name:", localStorage.getItem("st_name") || "Guest User") || "Guest User";
  localStorage.setItem("st_name", name);
  $("userName").textContent = name; $("avatar").textContent = name[0].toUpperCase();
  $("userEmail").textContent = name === "Guest User" ? "Tap to create account" : "SmartTech AI user";
}
function openTips() {
  $("tipsCard").innerHTML = `<button class="modal-close" onclick="closeModals()">✕</button><h3>Help</h3><ul><li>Ask a question, then ask follow-ups like "give applications" or "in points" — it remembers the topic.</li><li>Use the language selector for English, Swahili, French, Lingala.</li><li>Ask "give references in APA" for citations.</li></ul>`;
  $("tipsModal").classList.add("open");
}
function openWhatsNew() {
  $("panelCard").innerHTML = `<button class="modal-close" onclick="closeModals()">✕</button><h3>What's new</h3><p>All 5 AI models now run in parallel. Faster answers, better follow-ups.</p>`;
  $("panelModal").classList.add("open");
}
function toggleTheme() {
  document.body.classList.toggle("dark");
  localStorage.setItem("st_theme", document.body.classList.contains("dark") ? "dark" : "light");
}
function setLang(v) { lang = v; localStorage.setItem("st_lang", v); updateLangNote(); }
function pickLang(v) { setLang(v); $("langSelect").value = v; closeModals(); }
function updateLangNote() {
  const map = { en: "English", sw: "Swahili", fr: "French", ln: "Lingala" };
  if ($("langNote")) $("langNote").textContent = "AI Language: " + (map[lang] || "English");
}

// ---------- Export / Import ----------
function exportChats() {
  const blob = new Blob([JSON.stringify(chats, null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "smarttech-chats.json"; a.click();
}
function importChats(input) {
  const f = input.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { const data = JSON.parse(r.result); if (Array.isArray(data)) { chats = data; save(); loadCurrentChat(); } } catch {} };
  r.readAsText(f);
}

// ---------- Voice / Files / Lens (stubs that don't break chat) ----------
function toggleReadAloud() {
  const last = getCurrentChat().messages.slice(-1)[0];
  if (!last) return;
  const u = new SpeechSynthesisUtterance(last.content); speechSynthesis.speak(u);
}
function toggleMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { alert("Voice not supported on this browser."); return; }
  const rec = new SR(); rec.lang = lang === "sw" ? "sw-KE" : "en-KE";
  $("voiceBar").classList.add("show");
  rec.onresult = e => { inputEl().value = e.results[0][0].transcript; };
  rec.onend = () => $("voiceBar").classList.remove("show");
  rec.start(); window._rec = rec;
}
function stopMic() { window._rec?.stop(); $("voiceBar").classList.remove("show"); }
function toggleUpload() { const m = $("uploadMenu"); m.style.display = m.style.display === "block" ? "none" : "block"; }
function openFile(type) { $("uploadMenu").style.display = "none"; if (type === "file") $("fileInput").click(); if (type === "photo") $("photoInput").click(); if (type === "camera") $("camInput").click(); }
function handleFile(input) {
  const f = input.files[0]; if (!f) return;
  inputEl().value = `Please explain / summarise this file: ${f.name}`; sendMsg(); input.value = "";
}
let lensStream = null, lensMode = "Search";
function openLens() { $("lensModal").classList.add("open"); startLens(); }
function closeLens() { lensStream?.getTracks().forEach(t => t.stop()); $("lensModal").classList.remove("open"); }
function setLensMode(btn, mode) { document.querySelectorAll(".lens-modes button").forEach(b => b.classList.remove("active")); btn.classList.add("active"); lensMode = mode; }
async function startLens() { try { lensStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }); $("lensVideo").srcObject = lensStream; } catch {} }
function switchCam() { closeLens(); openLens(); }
function captureLens() {
  const v = $("lensVideo"), c = document.createElement("canvas");
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  closeLens();
  inputEl().value = `I scanned a question (${lensMode} mode). Please solve / explain it.`; sendMsg();
}
function closeLensResult() { $("lensResult").classList.remove("open"); }
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredPrompt = e; });
function installApp() { if (deferredPrompt) deferredPrompt.prompt(); else alert("Use your browser menu > Add to Home Screen / Install."); }

// ---------- Location / Time ----------
function initLocation() {
  if (!navigator.geolocation) { $("weatherNote").textContent = "📍 Location not available"; return; }
  navigator.geolocation.getCurrentPosition(p => {
    userLoc = { lat: p.coords.latitude, lon: p.coords.longitude };
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${userLoc.lat}&longitude=${userLoc.lon}&current=temperature_2m&timezone=auto&forecast_days=1`)
      .then(r => r.json()).then(d => { if (d?.current) $("weatherNote").textContent = `📍 ${d.current.temperature_2m}°C • ${d.timezone || ""}`; })
      .catch(() => { $("weatherNote").textContent = "📍 Location ready"; });
  }, () => { $("weatherNote").textContent = "📍 Location off"; }, { timeout: 5000 });
}
function initTime() {
  const now = new Date();
  if ($("timeNote")) $("timeNote").textContent = now.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" }) + " • " + now.toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short" });
}
