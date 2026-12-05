# SmartTech AI 📡 — Get Your Quick Responses!

Fast AI assistant for students. Ask homework, get real time, real weather, scan questions with Lens, create images and documents.

**Live Demo:** https://your-site.pages.dev
**Version:** v18.1 — Auto-Location, No Fixed Location

---

## ✨ Features — v18.1

### 1. Auto-Location — Works Anywhere, No Fixed City
- **GPS** → Most accurate city
- **IP Location** → If GPS denied, uses IP location automatically
- **Timezone** → If IP fails, uses phone timezone
- **Reverse-Geocode** → Gets real city name from coordinates
- **Cloudflare Fallback** → Backend uses `request.cf` (real user IP location)
- **NO fixed Nambale, NO fixed coordinates** — Works in Nambale, Nairobi, Kisumu, Mombasa, Kampala, London, anywhere.

### 2. Real Time, Date, Day
- Ask: `What is time?` / `What is date today?` / `What day is today?`
- Uses YOUR timezone, not server timezone.

### 3. Real Weather
- Ask: `Weather here?` / `Weather in Nairobi?` / `Will it rain tomorrow?`
- Uses YOUR lat/lon, not fixed coords. Supports any city via geocoding.

### 4. Fixed Double Numbering
- Before: `I. I. Continuity` ❌
- Now: `I. Continuity` ✅ — Cleaned in frontend + backend + system prompt.

### 5. Real File Reading
- Upload `.txt`, `.docx`, `.pdf`, photo — AI **actually reads** content.
- Before: `I cannot see files` ❌
- Now: Reads file text + OCR for images ✅

### 6. Real Images
- Ask: `Show image of menstrual cycle` / `Create image of fish`
- AI returns `IMAGE_URL::` and frontend shows real `<img>`, not just text description.

### 7. Google Lens Style Scanner
- Tap 📷 Lens → Point at question → Tap capture
- OCR reads text (Tesseract.js) → Auto-answers
- Modes: Search / Homework / Translate / Solve
- Modern corners + Google colors.

### 8. Modern Mic + Lens Buttons
- Google-style Lens gradient button + Blue Mic button.
- Voice typing with Google Speech Recognition.

### 9. Very Fast
- Groq `llama-3.1-8b-instant` first + HuggingFace race.
- 8s timeout. Time / Weather / Greetings answered instantly, no AI call.

### 10. Storage For Everyone
- Guest + Account both save chats.
- Saved / Bookmarks / Images / Documents.
- Export / Import chats as JSON.

---

## 📁 Files

| File | What It Does |
| --- | --- |
| `index.html` | Main app UI, Lens modal, Composer, Panels |
| `style.css` | All styling, Lens corners, Dark mode |
| `app.js` | Logic: Auto-Location, File Reading, Lens OCR, Single Numbering, Chat, Storage |
| `functions/api/chat.js` | Backend: Groq + HF, Time/Date/Weather, Single Numbering, Image URL |
| `sw.js` | PWA: Offline core, Never caches API/Weather/Location |
| `manifest.json` | Install as app, Shortcuts |
| `favicon.png` | App icon |
| `README.md` | This file |

---

## 🚀 Deploy — Cloudflare Pages

1. GitHub → Upload / Replace all 7 files above.
2. Cloudflare Pages → Your Project → Deployments → **Redeploy** (or push auto-deploys).
3. Settings → Environment Variables → Add:
   - `GROQ_API_KEY` = your Groq key (get free at console.groq.com)
   - `HF_API_KEY` = your HuggingFace key (optional, fallback)
4. Redeploy again after adding keys.

**Do NOT commit real API keys in `chat.js`.** The file has placeholders. Use Env Vars in Cloudflare.

---

## ✅ Test Checklist — v18.1

Test in this order after deploy:

| # | Test | Should Show |
| --- | --- | --- |
| 1 | Open app | `📍 Your City, Country` — NOT Nambale if you are elsewhere |
| 2 | `What is time?` | Real time in YOUR timezone, in <1 sec |
| 3 | `What is date today?` | Real date |
| 4 | `Weather here?` | Real weather for YOUR location |
| 5 | `Weather in Nairobi?` | Real weather for Nairobi (even if you are not there) |
| 6 | `Give me 10 points on Photosynthesis in roman numbers` | `I. ...` only once, NEVER `I. I.` |
| 7 | Upload `.docx` | AI reads it, NOT `I cannot see files` |
| 8 | `Show image of menstrual cycle` | Real image displayed, NOT just text |
| 9 | Tap Lens 📷 → Scan a question | OCR reads text → Auto answers |
| 10 | `Create image of a fish` | Opens image + Saves in My Images |
| 11 | Ask follow-up: `Explain number III more` | Explains III from previous answer |
| 12 | Refresh page | Chats still there (Storage) |

If any test fails, tell me which number.

---

## 🔧 Tech

- Frontend: Vanilla HTML/CSS/JS, no build step
- Backend: Cloudflare Pages Functions (`functions/api/chat.js`)
- AI: Groq Llama 3.1 8B Instant + HuggingFace fallback
- Weather: Open-Meteo (free, no key)
- Location: Browser Geolocation + ipapi.co + BigDataCloud + Cloudflare `request.cf`
- OCR: Tesseract.js (in-browser)
- Images: Pollinations.ai (free)
- PWA: Service Worker + Manifest

---

## 📝 License

SmartTech Ltd — For students. Made in Kenya, for the world.
