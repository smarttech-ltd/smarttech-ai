
/* =========================================================
   SMARTTECH AI
   Main Application Engine
   Version 2.0
   =========================================================

   Features:
   - Five AI provider selection interface
   - Automatic / Manual model selection
   - Persistent guest chat history
   - Conversation search and management
   - Saved answers and bookmarks
   - Voice input and read aloud
   - Image scanner with OCR
   - Document and image uploads
   - Dark mode
   - Language preferences
   - PWA installation
   - Export and import conversations

   API: /api/chat
========================================================= */

"use strict";

/* =========================================================
   1. APPLICATION CONFIGURATION
========================================================= */

const ST = {
  version: "2.0",

  storage: {
    user: "st_user",
    userId: "st_userId",
    chats: "st_all_chats",
    saved: "st_saved",
    bookmarks: "st_bookmarks",
    images: "st_images",
    docs: "st_docs",
    language: "st_lang",
    theme: "st_theme",
    readAloud: "st_read",
    model: "st_model"
  },

  languages: {
    en: "English",
    sw: "Swahili",
    fr: "French",
    ln: "Lingala"
  },

  models: [
    { id: "auto", name: "Automatic selection", provider: "Automatic" },
    { id: "gemini", name: "Gemini", provider: "Google" },
    { id: "deepseek", name: "DeepSeek", provider: "DeepSeek" },
    { id: "groq", name: "Groq", provider: "Groq" },
    { id: "mistral", name: "Mistral", provider: "Mistral AI" },
    { id: "cohere", name: "Cohere", provider: "Cohere" }
  ],

  maxMessageLength: 20000,
  requestTimeout: 90000
};


/* =========================================================
   2. APPLICATION STATE
========================================================= */

function readJSON(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch (error) {
    console.warn("Storage read error:", key, error);
    return fallback;
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error("Storage error:", error);
    notify("Storage is full. Export your chats or remove old files.");
    return false;
  }
}

function createId(prefix = "st") {
  return prefix + "_" +
    Date.now() + "_" +
    Math.random().toString(36).slice(2, 9);
}

let currentUser = readJSON(ST.storage.user, null);

let userId = localStorage.getItem(ST.storage.userId);

if (!userId) {
  userId = createId("user");
  localStorage.setItem(ST.storage.userId, userId);
}

let currentLang = localStorage.getItem(ST.storage.language) || "en";

let selectedModel = localStorage.getItem(ST.storage.model) || "auto";

let currentChatId = null;

let chatHistory = [];

let allChats = readJSON(ST.storage.chats, []);

let savedList = readJSON(ST.storage.saved, []);

let bookmarkList = readJSON(ST.storage.bookmarks, []);

let imageList = readJSON(ST.storage.images, []);

let docList = readJSON(ST.storage.docs, []);

let readAloudOn = localStorage.getItem(ST.storage.readAloud) === "1";

let requestController = null;

let isSending = false;

let deferredPrompt = null;

let recognition = null;

let micOn = false;

let lensStream = null;

let lensMode = "Search";

let usingFront = false;


/* =========================================================
   3. DOM HELPERS
========================================================= */

const $ = id => document.getElementById(id);

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function show(id) {
  const element = $(id);
  if (element) element.style.display = "";
}

function hide(id) {
  const element = $(id);
  if (element) element.style.display = "none";
}

function notify(message) {
  let existing = $("stToast");

  if (!existing) {
    existing = document.createElement("div");
    existing.id = "stToast";

    Object.assign(existing.style, {
      position: "fixed",
      bottom: "100px",
      left: "50%",
      transform: "translateX(-50%)",
      background: "#172554",
      color: "#fff",
      padding: "12px 18px",
      borderRadius: "12px",
      zIndex: "9999",
      fontSize: "13px",
      maxWidth: "90%",
      textAlign: "center",
      boxShadow: "0 5px 20px #0002"
    });

    document.body.appendChild(existing);
  }

  existing.textContent = message;
  existing.style.display = "block";

  clearTimeout(existing._timer);

  existing._timer = setTimeout(() => {
    existing.style.display = "none";
  }, 3000);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function closeSidebarOnMobile() {
  if (window.innerWidth <= 850) {
    $("sidebar")?.classList.add("hidden");
  }
}


/* =========================================================
   4. STORAGE MANAGEMENT
========================================================= */

function saveAllChats() {
  return store(ST.storage.chats, allChats);
}

function saveCollections() {
  store(ST.storage.saved, savedList);
  store(ST.storage.bookmarks, bookmarkList);
  store(ST.storage.images, imageList);
  store(ST.storage.docs, docList);
}

function updateStorageInfo() {
  const total =
    allChats.length +
    savedList.length +
    bookmarkList.length +
    imageList.length +
    docList.length;

  setText(
    "storageInfo",
    "Guest/device storage • " + total + " saved items"
  );
}

function updateCounts() {
  setText("savedCount", savedList.length);
  setText("bmCount", bookmarkList.length);
  setText("imgCount", imageList.length);
  setText("docCount", docList.length);

  updateStorageInfo();
}


/* =========================================================
   5. ACCOUNT AND GUEST PROFILE
========================================================= */

function updateProfile() {
  const name = currentUser?.name || "Guest User";

  setText("userName", name);

  setText(
    "userEmail",
    currentUser?.email || "Tap to create account"
  );

  setText(
    "avatar",
    name.charAt(0).toUpperCase()
  );
}

function openAccount() {
  const card = $("accountCard");

  if (!card) return;

  if (currentUser) {
    card.innerHTML = `
      <h3>My Profile</h3>

      <div style="text-align:center;padding:15px">

        <div class="avatar"
          style="width:60px;height:60px;margin:auto;font-size:23px">
          ${escapeHTML(currentUser.name.charAt(0).toUpperCase())}
        </div>

        <h3>${escapeHTML(currentUser.name)}</h3>

        <p>${escapeHTML(currentUser.email)}</p>

        <p style="margin-top:15px;font-size:12px;color:gray">
          ${allChats.length} conversations
        </p>

        <p style="font-size:12px;color:gray">
          Current storage: This device
        </p>

      </div>

      <button onclick="editAccount()">Edit profile</button>

      <button onclick="logoutAccount()"
        style="background:#dc2626">
        Log out
      </button>

      <button onclick="closeModals()">Close</button>
    `;
  } else {
    card.innerHTML = `
      <h3>Create your SmartTech profile</h3>

      <p style="font-size:13px;color:gray">
        You can continue as a guest or create a local profile.
        Your guest conversations remain stored on this device.
      </p>

      <input id="accName"
        placeholder="Your name"
        maxlength="80"
        style="width:100%;padding:12px;margin:10px 0;border:1px solid #ddd;border-radius:10px">

      <input id="accEmail"
        type="email"
        placeholder="Your email"
        maxlength="150"
        style="width:100%;padding:12px;margin-bottom:12px;border:1px solid #ddd;border-radius:10px">

      <button onclick="saveAccount()">Create local profile</button>

      <button onclick="closeModals()">Continue as guest</button>

      <p style="font-size:11px;color:gray;margin-top:12px">
        This is a local profile, not a secure online account.
        Cloud synchronization requires a separate authentication service.
      </p>
    `;
  }

  $("accountModal")?.classList.add("open");
}

function saveAccount() {
  const name = $("accName")?.value.trim();
  const email = $("accEmail")?.value.trim();

  if (!name || !email) {
    notify("Enter your name and email.");
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    notify("Enter a valid email address.");
    return;
  }

  currentUser = { name, email };

  store(ST.storage.user, currentUser);

  updateProfile();

  closeModals();

  notify("Local profile created.");
}

function editAccount() {
  currentUser = null;

  localStorage.removeItem(ST.storage.user);

  updateProfile();

  openAccount();
}

function logoutAccount() {
  if (!confirm("Log out of this local profile?")) return;

  currentUser = null;

  localStorage.removeItem(ST.storage.user);

  updateProfile();

  closeModals();

  notify("You are now using guest mode.");
}


/* =========================================================
   6. MODEL SELECTOR
========================================================= */

function createModelSelector() {
  const topbar = document.querySelector(".topbar-right");

  if (!topbar || $("modelSelect")) return;

  const wrapper = document.createElement("div");

  wrapper.className = "model-selector";

  wrapper.style.display = "flex";
  wrapper.style.alignItems = "center";
  wrapper.style.gap = "5px";

  const select = document.createElement("select");

  select.id = "modelSelect";
  select.className = "language-select";
  select.setAttribute("aria-label", "Choose AI model");

  select.style.maxWidth = "155px";

  ST.models.forEach(model => {
    const option = document.createElement("option");

    option.value = model.id;

    option.textContent =
      model.id === "auto"
        ? "⚡ Auto"
        : model.name;

    select.appendChild(option);
  });

  select.value = ST.models.some(m => m.id === selectedModel)
    ? selectedModel
    : "auto";

  select.addEventListener("change", () => {
    selectedModel = select.value;

    localStorage.setItem(ST.storage.model, selectedModel);

    notify(
      selectedModel === "auto"
        ? "Automatic model selection selected."
        : ST.models.find(m => m.id === selectedModel).name + " selected."
    );
  });

  wrapper.appendChild(select);

  const language = $("langSelect");

  if (language) {
    topbar.insertBefore(wrapper, language);
  } else {
    topbar.prepend(wrapper);
  }
}

function getSelectedModel() {
  return selectedModel || "auto";
}


/* =========================================================
   7. LANGUAGE MANAGEMENT
========================================================= */

function updateLangNote() {
  setText(
    "langNote",
    "AI Language: " +
    (ST.languages[currentLang] || "English")
  );
}

function setLang(language) {
  if (!ST.languages[language]) return;

  currentLang = language;

  localStorage.setItem(ST.storage.language, language);

  if ($("langSelect")) {
    $("langSelect").value = language;
  }

  updateLangNote();

  notify("Language changed to " + ST.languages[language]);
}

function pickLang(language) {
  setLang(language);

  document.querySelectorAll(".lang-opt").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.lang === language
    );
  });

  closeModals();
}


/* =========================================================
   8. CHAT HISTORY
========================================================= */

function normalizeMessage(message) {
  return {
    role: message.role === "assistant" ||
          message.role === "ai"
      ? "assistant"
      : "user",

    content: String(message.content ?? "")
  };
}

function newChat() {
  if (isSending) {
    notify("Wait for the current response to finish.");
    return;
  }

  currentChatId = null;

  chatHistory = [];

  $("messages").innerHTML = "";

  show("welcomeBox");

  $("input").value = "";

  $("input").style.height = "auto";

  $("input").focus();

  renderHistory(
    $("searchInput")?.value || ""
  );

  closeSidebarOnMobile();
}

function ensureCurrentChat(title) {
  if (!currentChatId) {
    currentChatId = createId("chat");

    allChats.push({
      id: currentChatId,
      title: String(title || "New conversation").slice(0, 65),
      time: Date.now(),
      messages: [],
      userId
    });
  }

  const chat = allChats.find(
    item => item.id === currentChatId
  );

  if (chat) {
    chat.time = Date.now();

    chat.messages = chatHistory.map(normalizeMessage);

    if (!chat.title || chat.title === "New conversation") {
      chat.title = String(title || "New conversation").slice(0, 65);
    }
  }

  saveAllChats();

  renderHistory($("searchInput")?.value || "");
}

function renderHistory(filter = "") {
  const list = $("historyList");

  if (!list) return;

  const query = filter.toLowerCase();

  const filtered = allChats
    .filter(chat => {
      const title = String(chat.title || "").toLowerCase();

      const messages = (chat.messages || [])
        .map(message => String(message.content || ""))
        .join(" ")
        .toLowerCase();

      return !query ||
        title.includes(query) ||
        messages.includes(query);
    })
    .sort((a, b) => b.time - a.time);

  list.innerHTML = "";

  if (!filtered.length) {
    const empty = document.createElement("div");

    empty.className = "empty-hist";

    empty.textContent = query
      ? "No matching conversations."
      : "No conversations yet. Start chatting.";

    list.appendChild(empty);

    return;
  }

  filtered.forEach(chat => {
    const row = document.createElement("div");

    row.style.display = "flex";
    row.style.alignItems = "center";
    row.style.gap = "3px";

    const button = document.createElement("button");

    button.className =
      chat.id === currentChatId ? "active" : "";

    const title = document.createElement("span");

    title.textContent = "💬 " + chat.title;

    title.style.flex = "1";
    title.style.minWidth = "0";
    title.style.overflow = "hidden";
    title.style.textOverflow = "ellipsis";
    title.style.whiteSpace = "nowrap";

    button.appendChild(title);

    button.addEventListener("click", () => openChat(chat.id));

    const remove = document.createElement("button");

    remove.textContent = "×";
    remove.title = "Delete conversation";

    remove.style.width = "30px";
    remove.style.padding = "7px";
    remove.style.color = "#f87171";

    remove.addEventListener("click", event => {
      event.stopPropagation();
      deleteChat(chat.id);
    });

    row.appendChild(button);
    row.appendChild(remove);

    list.appendChild(row);
  });
}

function openChat(id) {
  if (isSending) return;

  const chat = allChats.find(item => item.id === id);

  if (!chat) return;

  currentChatId = id;

  chatHistory = (chat.messages || []).map(normalizeMessage);

  $("messages").innerHTML = "";

  hide("welcomeBox");

  chatHistory.forEach(message => {
    addMsg(
      message.role === "user" ? "user" : "ai",
      message.content
    );
  });

  renderHistory($("searchInput")?.value || "");

  closeSidebarOnMobile();
}

function deleteChat(id) {
  if (!confirm("Delete this conversation permanently from this device?")) {
    return;
  }

  allChats = allChats.filter(chat => chat.id !== id);

  saveAllChats();

  if (currentChatId === id) {
    newChat();
  }

  renderHistory($("searchInput")?.value || "");

  updateStorageInfo();
}


/* =========================================================
   9. MESSAGE FORMATTING
========================================================= */

function formatAnswer(raw) {
  let text = String(raw ?? "");

  text = text.replace(
    /^([IVX]+)\.\s+\1\.\s+/gm,
    "$1. "
  );

  text = text.replace(
    /^(\d+)\.\s+\1\.\s+/gm,
    "$1. "
  );

  const escaped = escapeHTML(text);

  return escaped
    .replace(/```([\s\S]*?)```/g, (_, code) =>
      "<pre><code>" + code + "</code></pre>"
    )
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.*?)\*/g, "<em>$1</em>")
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/^# (.*)$/gm, "<h1>$1</h1>")
    .replace(/\n/g, "<br>");
}

function addMsg(role, content) {
  const isAI = role === "ai";

  const wrap = document.createElement("div");

  wrap.className = "msg " + (isAI ? "ai" : "user");

  const avatar = document.createElement("div");

  avatar.className = "ava";

  avatar.textContent = isAI ? "S" : "Y";

  const contentBox = document.createElement("div");

  contentBox.className = "msg-content";

  const bubble = document.createElement("div");

  bubble.className = "bubble";

  if (isAI) {
    const top = document.createElement("div");

    top.className = "msg-top";

    const label = document.createElement("b");

    label.textContent = "SmartTech AI";

    top.appendChild(label);

    contentBox.appendChild(top);

    bubble.innerHTML = formatAnswer(content);
  } else {
    bubble.textContent = content;
  }

  contentBox.appendChild(bubble);

  if (isAI) {
    const actions = document.createElement("div");

    actions.className = "actions";

    const buttons = [
      ["📋 Copy", () => copyAnswer(content)],
      ["⭐ Save", () => saveAnswer(content)],
      ["🔖 Bookmark", () => bookmarkAnswer(content)],
      ["🔊 Read", () => speak(content)]
    ];

    buttons.forEach(([label, action]) => {
      const button = document.createElement("button");

      button.textContent = label;

      button.addEventListener("click", action);

      actions.appendChild(button);
    });

    contentBox.appendChild(actions);
  }

  wrap.appendChild(avatar);
  wrap.appendChild(contentBox);

  $("messages").appendChild(wrap);

  const chat = $("chat");

  chat.scrollTop = chat.scrollHeight;

  return wrap;
}


/* =========================================================
   10. MESSAGE ACTIONS
========================================================= */

async function copyAnswer(text) {
  try {
    await navigator.clipboard.writeText(text);

    notify("Answer copied.");
  } catch {
    notify("Clipboard access is unavailable.");
  }
}

function saveAnswer(text) {
  if (savedList.some(item => item.text === text)) {
    notify("This answer is already saved.");
    return;
  }

  const previous = chatHistory[chatHistory.length - 2];

  savedList.push({
    title: previous?.content?.slice(0, 70) || "Saved answer",
    text,
    time: Date.now(),
    userId
  });

  store(ST.storage.saved, savedList);

  updateCounts();

  notify("Answer saved.");
}

function bookmarkAnswer(text) {
  if (bookmarkList.some(item => item.text === text)) {
    notify("Already bookmarked.");
    return;
  }

  const previous = chatHistory[chatHistory.length - 2];

  bookmarkList.push({
    title: previous?.content?.slice(0, 70) || "Bookmark",
    text,
    time: Date.now(),
    userId
  });

  store(ST.storage.bookmarks, bookmarkList);

  updateCounts();

  notify("Bookmark added.");
}


/* =========================================================
   11. SAVED ANSWERS AND PANELS
========================================================= */

function openPanel(type) {
  const card = $("panelCard");

  if (!card) return;

  const collections = {
    saved: savedList,
    bookmarks: bookmarkList,
    images: imageList,
    docs: docList
  };

  const titles = {
    saved: "⭐ Saved answers",
    bookmarks: "🔖 Bookmarks",
    images: "🖼️ My images",
    docs: "📄 My documents"
  };

  const items = collections[type] || [];

  card.innerHTML = "";

  const heading = document.createElement("h3");

  heading.textContent = titles[type] + " (" + items.length + ")";

  card.appendChild(heading);

  if (!items.length) {
    const empty = document.createElement("p");

    empty.textContent = "Nothing saved here yet.";

    empty.style.color = "gray";

    card.appendChild(empty);
  }

  items.slice().reverse().forEach(item => {
    const entry = document.createElement("div");

    entry.className = "panel-item";

    if (type === "images") {
      const image = document.createElement("img");

      image.src = item.url;
      image.alt = item.topic || "Saved image";

      entry.appendChild(image);
    }

    const heading = document.createElement("b");

    heading.textContent =
      item.title || item.topic || item.type || "Saved item";

    entry.appendChild(heading);

    const details = document.createElement("span");

    details.textContent = new Date(item.time).toLocaleString();

    entry.appendChild(details);

    if (item.text) {
      const preview = document.createElement("p");

      preview.textContent = item.text.slice(0, 250);

      preview.style.marginTop = "8px";

      entry.appendChild(preview);
    }

    if (type === "docs") {
      const info = document.createElement("p");

      info.textContent =
        "Document generation records are stored locally.";

      entry.appendChild(info);
    }

    card.appendChild(entry);
  });

  const close = document.createElement("button");

  close.textContent = "Close";

  close.addEventListener("click", closeModals);

  card.appendChild(close);

  $("panelModal").classList.add("open");

  closeSidebarOnMobile();
}

function showSaved(index, isBookmark = false) {
  const list = isBookmark ? bookmarkList : savedList;

  const item = list[index];

  if (!item) return;

  closeModals();

  newChat();

  hide("welcomeBox");

  addMsg("user", item.title);

  addMsg("ai", item.text);

  chatHistory = [
    { role: "user", content: item.title },
    { role: "assistant", content: item.text }
  ];

  ensureCurrentChat(item.title);
}


/* =========================================================
   12. THEME
========================================================= */

function toggleTheme() {
  const dark = document.body.classList.toggle("dark");

  localStorage.setItem(
    ST.storage.theme,
    dark ? "dark" : "light"
  );

  notify(dark ? "Dark mode enabled." : "Light mode enabled.");
}


/* =========================================================
   13. MODALS AND HELP
========================================================= */

function closeModals() {
  [
    "tipsModal",
    "panelModal",
    "accountModal",
    "langModal",
    "lensResult"
  ].forEach(id => {
    $(id)?.classList.remove("open");
  });
}

function openTips() {
  $("tipsCard").innerHTML = `
    <h3>SmartTech AI Help</h3>

    <p>Welcome to SmartTech AI.</p>

    <ul>
      <li>Ask questions using the message box.</li>
      <li>Select automatic or manual AI model selection.</li>
      <li>Use the microphone for voice input.</li>
      <li>Use the scanner to capture printed text.</li>
      <li>Upload supported files for analysis.</li>
      <li>Save answers and bookmark important conversations.</li>
      <li>Export your chat history for backup.</li>
      <li>Switch between light and dark themes.</li>
    </ul>

    <p style="font-size:12px;color:gray">
      Guest conversations are stored locally on your device.
    </p>

    <button onclick="closeModals()">Close</button>
  `;

  $("tipsModal").classList.add("open");
}

function openWhatsNew() {
  $("tipsCard").innerHTML = `
    <h3>SmartTech AI — Version 2.0</h3>

    <ul>
      <li>Improved chat interface.</li>
      <li>Automatic and manual model selector interface.</li>
      <li>Improved conversation history.</li>
      <li>Better file handling.</li>
      <li>Voice and scanner controls.</li>
      <li>Improved mobile layout compatibility.</li>
    </ul>

    <button onclick="closeModals()">Close</button>
  `;

  $("tipsModal").classList.add("open");
}


/* =========================================================
   14. API COMMUNICATION
========================================================= */

async function callAI(messages, extra = {}) {
  if (requestController) {
    requestController.abort();
  }

  requestController = new AbortController();

  const timeout = setTimeout(() => {
    requestController.abort();
  }, ST.requestTimeout);

  try {
    const response = await fetch("/api/chat", {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify({
        messages: messages.map(normalizeMessage),

        lang: currentLang,

        model: getSelectedModel(),

        userId,

        timezone:
          Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",

        ...extra
      }),

      signal: requestController.signal
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error || data.reply || "AI service returned an error."
      );
    }

    if (!data.reply || typeof data.reply !== "string") {
      throw new Error("The AI returned an empty response.");
    }

    return data;

  } finally {
    clearTimeout(timeout);

    requestController = null;
  }
}


/* =========================================================
   15. SEND MESSAGE
========================================================= */

async function sendMsg() {
  if (isSending) return;

  const input = $("input");

  const question = input.value.trim();

  if (!question) return;

  if (question.length > ST.maxMessageLength) {
    notify("Your message is too long.");
    return;
  }

  if (micOn) stopMic();

  hide("welcomeBox");

  hide("uploadMenu");

  input.value = "";

  input.style.height = "auto";

  addMsg("user", question);

  chatHistory.push({
    role: "user",
    content: question
  });

  ensureCurrentChat(question);

  isSending = true;

  $("typingRow").style.display = "flex";

  $("send").disabled = true;

  try {
    const data = await callAI(chatHistory);

    const answer = data.reply.trim();

    chatHistory.push({
      role: "assistant",
      content: answer
    });

    addMsg("ai", answer);

    ensureCurrentChat(question);

    if (readAloudOn) speak(answer);

  } catch (error) {
    console.error("SmartTech AI request error:", error);

    const message =
      error.name === "AbortError"
        ? "The request took too long. Please try again."
        : error.message || "Unable to connect to SmartTech AI.";

    addMsg("ai", "Sorry, I couldn't complete that request.\n\n" + message);

  } finally {
    $("typingRow").style.display = "none";

    $("send").disabled = false;

    isSending = false;

    input.focus();
  }
}


/* =========================================================
   16. VOICE INPUT
========================================================= */

function toggleMic() {
  if (micOn) {
    stopMic();
  } else {
    startMic();
  }
}

function startMic() {
  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    notify("Voice recognition is not supported by this browser.");
    return;
  }

  recognition = new SpeechRecognition();

  recognition.lang = {
    en: "en-US",
    sw: "sw-KE",
    fr: "fr-FR",
    ln: "fr-FR"
  }[currentLang];

  recognition.continuous = true;

  recognition.interimResults = true;

  const input = $("input");

  const initialText = input.value.trim();

  micOn = true;

  $("micBtn").classList.add("recording");

  $("voiceBar").classList.add("show");

  recognition.onresult = event => {
    let transcript = "";

    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }

    input.value =
      initialText
        ? initialText + " " + transcript
        : transcript;

    autoGrow();
  };

  recognition.onerror = event => {
    console.warn("Microphone error:", event.error);

    if (event.error !== "no-speech") {
      stopMic();
    }
  };

  recognition.onend = () => {
    if (micOn) stopMic();
  };

  recognition.start();

  notify("Listening...");
}

function stopMic() {
  micOn = false;

  $("micBtn")?.classList.remove("recording");

  $("voiceBar")?.classList.remove("show");

  if (recognition) {
    try {
      recognition.stop();
    } catch {}

    recognition = null;
  }
}


/* =========================================================
   17. READ ALOUD
========================================================= */

function updateReadBtn() {
  const button = $("readBtn");

  if (button) {
    button.title = readAloudOn
      ? "Turn read aloud off"
      : "Turn read aloud on";

    button.textContent = readAloudOn ? "🔊" : "🔈";
  }
}

function toggleReadAloud() {
  readAloudOn = !readAloudOn;

  localStorage.setItem(
    ST.storage.readAloud,
    readAloudOn ? "1" : "0"
  );

  updateReadBtn();

  if (!readAloudOn && window.speechSynthesis) {
    speechSynthesis.cancel();
  }

  notify(readAloudOn ? "Read aloud enabled." : "Read aloud disabled.");
}

function speak(text) {
  if (!window.speechSynthesis) return;

  speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(
    String(text).slice(0, 5000)
  );

  utterance.lang = {
    en: "en-US",
    sw: "sw-KE",
    fr: "fr-FR",
    ln: "fr-FR"
  }[currentLang];

  speechSynthesis.speak(utterance);
}


/* =========================================================
   18. FILE UPLOAD MENU
========================================================= */

function toggleUpload() {
  const menu = $("uploadMenu");

  menu.style.display =
    menu.style.display === "block"
      ? "none"
      : "block";
}

function openFile(type) {
  hide("uploadMenu");

  const inputs = {
    file: "fileInput",
    photo: "photoInput",
    camera: "camInput"
  };

  if (inputs[type]) {
    $(inputs[type]).click();
  }
}

function autoGrow() {
  const input = $("input");

  input.style.height = "auto";

  input.style.height =
    Math.min(input.scrollHeight, 145) + "px";
}


/* =========================================================
   19. EXTERNAL LIBRARY LOADER
========================================================= */

const loadedScripts = new Map();

function loadScript(url) {
  if (loadedScripts.has(url)) {
    return loadedScripts.get(url);
  }

  const promise = new Promise((resolve, reject) => {
    const script = document.createElement("script");

    script.src = url;

    script.onload = resolve;

    script.onerror = () => {
      reject(new Error("Could not load required library."));
    };

    document.head.appendChild(script);
  });

  loadedScripts.set(url, promise);

  return promise;
}


/* =========================================================
   20. FILE TEXT EXTRACTION
========================================================= */

async function extractPDF(file) {
  await loadScript(
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"
  );

  const pdfjs = window.pdfjsLib;

  pdfjs.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const buffer = await file.arrayBuffer();

  const pdf = await pdfjs.getDocument({
    data: buffer
  }).promise;

  let output = "";

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);

    const content = await page.getTextContent();

    output += content.items
      .map(item => item.str)
      .join(" ") + "\n";
  }

  return output;
}

async function extractDOCX(file) {
  await loadScript(
    "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"
  );

  const zip = await JSZip.loadAsync(file);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error("Could not find document content.");
  }

  const xml = await documentFile.async("text");

  const parsed = new DOMParser().parseFromString(
    xml,
    "application/xml"
  );

  return Array.from(
    parsed.getElementsByTagName("w:t")
  ).map(node => node.textContent).join(" ");
}

async function extractImageText(file) {
  await loadScript(
    "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"
  );

  const result = await Tesseract.recognize(
    file,
    "eng"
  );

  return result.data.text || "";
}


/* =========================================================
   21. HANDLE UPLOADED FILES
========================================================= */

async function handleFile(inputElement) {
  const file = inputElement.files?.[0];

  if (!file) return;

  if (file.size > 12 * 1024 * 1024) {
    notify("File exceeds the 12 MB upload limit.");

    inputElement.value = "";

    return;
  }

  hide("welcomeBox");

  addMsg("user", "📎 Uploaded file: " + file.name);

  $("typingRow").style.display = "flex";

  $("send").disabled = true;

  isSending = true;

  try {
    let extracted = "";

    const extension = file.name.split(".").pop().toLowerCase();

    if (file.type.startsWith("image/")) {
      extracted = await extractImageText(file);

    } else if (extension === "pdf") {
      extracted = await extractPDF(file);

    } else if (extension === "docx") {
      extracted = await extractDOCX(file);

    } else if (
      ["txt", "md", "csv", "json"].includes(extension)
    ) {
      extracted = await file.text();

    } else {
      throw new Error(
        "Unsupported file format. Use PDF, DOCX, TXT, MD, CSV, JSON or an image."
      );
    }

    if (!extracted.trim()) {
      throw new Error(
        "No readable text was extracted from this file."
      );
    }

    const question =
      "Please analyse the uploaded file: " +
      file.name +
      "\n\nExtracted content:\n\n" +
      extracted.slice(0, 15000) +
      "\n\nExplain, summarize or answer its questions accurately.";

    chatHistory.push({
      role: "user",
      content: question
    });

    ensureCurrentChat(file.name);

    const data = await callAI(chatHistory);

    chatHistory.push({
      role: "assistant",
      content: data.reply
    });

    addMsg("ai", data.reply);

    ensureCurrentChat(file.name);

    if (readAloudOn) speak(data.reply);

  } catch (error) {
    console.error("File processing error:", error);

    addMsg(
      "ai",
      "I could not process this file.\n\n" +
      (error.message || "Please try another file.")
    );

  } finally {
    $("typingRow").style.display = "none";

    $("send").disabled = false;

    isSending = false;

    inputElement.value = "";
  }
}


/* =========================================================
   22. CAMERA SCANNER
========================================================= */

function openLens() {
  $("lensModal").classList.add("open");

  startCamera();
}

async function startCamera() {
  closeLensStream();

  try {
    lensStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: usingFront ? "user" : "environment"
      },
      audio: false
    });

    $("lensVideo").srcObject = lensStream;

  } catch (error) {
    notify("Camera permission denied or camera unavailable.");

    closeLens();
  }
}

function closeLensStream() {
  if (lensStream) {
    lensStream.getTracks().forEach(track => track.stop());

    lensStream = null;
  }

  if ($("lensVideo")) {
    $("lensVideo").srcObject = null;
  }
}

function closeLens() {
  closeLensStream();

  $("lensModal")?.classList.remove("open");
}

function switchCam() {
  usingFront = !usingFront;

  startCamera();
}

function setLensMode(button, mode) {
  lensMode = mode;

  document.querySelectorAll(".lens-modes button").forEach(item => {
    item.classList.remove("active");
  });

  button.classList.add("active");
}

async function captureLens() {
  const video = $("lensVideo");

  if (!video.videoWidth) {
    notify("Camera is not ready.");
    return;
  }

  const canvas = document.createElement("canvas");

  canvas.width = video.videoWidth;

  canvas.height = video.videoHeight;

  const context = canvas.getContext("2d");

  context.drawImage(video, 0, 0);

  closeLens();

  $("lensResult").classList.add("open");

  const card = document.querySelector(
    "#lensResult .modal-card"
  );

  card.innerHTML = `
    <h3>Processing scanned image...</h3>
    <p>Please wait while SmartTech reads the image.</p>
    <img id="scanPreview"
      src="${canvas.toDataURL("image/jpeg", 0.8)}"
      style="width:100%;border-radius:12px">
  `;

  try {
    await loadScript(
      "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"
    );

    const result = await Tesseract.recognize(
      canvas,
      "eng"
    );

    const text = result.data.text.trim();

    card.innerHTML = `
      <h3>Scan complete</h3>

      <p style="font-size:12px;color:gray">
        Review the extracted text before sending it.
      </p>

      <textarea id="scanText"
        style="width:100%;min-height:180px;padding:12px;border:1px solid #ddd;border-radius:10px"
      >${escapeHTML(text)}</textarea>

      <button onclick="sendScannedText()">
        Ask SmartTech AI
      </button>

      <button onclick="closeLensResult()">
        Cancel
      </button>
    `;

  } catch (error) {
    card.innerHTML = `
      <h3>Scanner error</h3>
      <p>Unable to read this image.</p>
      <button onclick="closeLensResult()">Close</button>
    `;
  }
}

function sendScannedText() {
  const text = $("scanText")?.value.trim();

  if (!text) {
    notify("No text was detected.");
    return;
  }

  closeLensResult();

  $("input").value =
    "Please analyse this scanned " +
    lensMode +
    ":\n\n" +
    text;

  sendMsg();
}

function closeLensResult() {
  $("lensResult")?.classList.remove("open");
}


/* =========================================================
   23. EXPORT AND IMPORT
========================================================= */

function exportChats() {
  const data = {
    version: ST.version,
    exported: new Date().toISOString(),
    userId,
    chats: allChats,
    saved: savedList,
    bookmarks: bookmarkList,
    images: imageList,
    docs: docList
  };

  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;

  link.download = "smarttech-backup.json";

  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);

  notify("Backup exported.");
}

function importChats(input) {
  const file = input.files?.[0];

  if (!file) return;

  const reader = new FileReader();

  reader.onload = event => {
    try {
      const data = JSON.parse(event.target.result);

      if (!Array.isArray(data.chats)) {
        throw new Error("Invalid backup.");
      }

      if (!confirm("Import backup? Existing conversations will be merged.")) {
        return;
      }

      const existing = new Set(
        allChats.map(chat => chat.id)
      );

      data.chats.forEach(chat => {
        if (!existing.has(chat.id)) {
          allChats.push(chat);
        }
      });

      if (Array.isArray(data.saved)) {
        savedList.push(...data.saved);
      }

      if (Array.isArray(data.bookmarks)) {
        bookmarkList.push(...data.bookmarks);
      }

      if (Array.isArray(data.images)) {
        imageList.push(...data.images);
      }

      if (Array.isArray(data.docs)) {
        docList.push(...data.docs);
      }

      saveAllChats();

      saveCollections();

      updateCounts();

      renderHistory();

      notify("Backup imported successfully.");

    } catch (error) {
      notify("Unable to import this backup.");
    }
  };

  reader.readAsText(file);

  input.value = "";
}


/* =========================================================
   24. PWA INSTALLATION
========================================================= */

function isInstalled() {
  return window.matchMedia(
    "(display-mode: standalone)"
  ).matches || window.navigator.standalone === true;
}

function updateInstallBtn() {
  const button = $("installBtn");

  if (!button) return;

  button.style.display = isInstalled() ? "none" : "";
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();

  deferredPrompt = event;

  updateInstallBtn();
});

async function installApp() {
  if (deferredPrompt) {
    deferredPrompt.prompt();

    const result = await deferredPrompt.userChoice;

    if (result.outcome === "accepted") {
      notify("SmartTech AI installation accepted.");
    }

    deferredPrompt = null;

  } else {
    notify(
      "Use your browser menu and select Install App or Add to Home Screen."
    );
  }
}

window.addEventListener("appinstalled", () => {
  deferredPrompt = null;

  updateInstallBtn();
});


/* =========================================================
   25. SIDEBAR
========================================================= */

function toggleSidebar() {
  const sidebar = $("sidebar");

  if (!sidebar) return;

  if (window.innerWidth <= 850) {
    sidebar.classList.toggle("hidden");
  } else {
    const collapsed = sidebar.dataset.collapsed === "true";

    if (collapsed) {
      sidebar.style.width = "";
      sidebar.style.minWidth = "";
      sidebar.dataset.collapsed = "false";
    } else {
      sidebar.style.width = "0";
      sidebar.style.minWidth = "0";
      sidebar.dataset.collapsed = "true";
    }
  }
}


/* =========================================================
   26. INITIAL APPLICATION SETUP
========================================================= */

function initializeApp() {
  console.log(
    "SmartTech AI initialized. Version:",
    ST.version
  );

  if (localStorage.getItem(ST.storage.theme) === "dark") {
    document.body.classList.add("dark");
  }

  updateProfile();

  updateCounts();

  updateStorageInfo();

  updateReadBtn();

  updateLangNote();

  if ($("langSelect")) {
    $("langSelect").value = currentLang;
  }

  createModelSelector();

  renderHistory();

  updateInstallBtn();

  const input = $("input");

  if (input) {
    input.addEventListener("input", autoGrow);

    input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();

        sendMsg();
      }
    });
  }

  document.addEventListener("click", event => {
    if (
      $("uploadMenu") &&
      !event.target.closest("#composer")
    ) {
      hide("uploadMenu");
    }

    if (
      ["tipsModal", "panelModal", "accountModal", "langModal"]
        .includes(event.target.id)
    ) {
      closeModals();
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (micOn) stopMic();

      closeModals();

      closeLens();

      if (window.speechSynthesis) {
        speechSynthesis.cancel();
      }
    }

    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();

      if (key === "k") {
        event.preventDefault();
        newChat();
      }

      if (key === "b") {
        event.preventDefault();
        toggleSidebar();
      }

      if (key === "m") {
        event.preventDefault();
        toggleMic();
      }

      if (key === "u") {
        event.preventDefault();
        toggleUpload();
      }

      if (key === "l") {
        event.preventDefault();
        input?.focus();
      }
    }

    if (
      event.key === "/" &&
      document.activeElement !== input &&
      !["INPUT", "TEXTAREA", "SELECT"].includes(
        document.activeElement.tagName
      )
    ) {
      event.preventDefault();
      input?.focus();
    }
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js")
        .catch(error => {
          console.warn("Service worker registration failed:", error);
        });
    });
  }
}


/* =========================================================
   27. START APPLICATION
========================================================= */

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp);
} else {
  initializeApp();
}

/* =========================================================
   END SMARTTECH AI APPLICATION
========================================================= */
