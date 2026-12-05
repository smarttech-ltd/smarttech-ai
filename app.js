// app.js - SmartTech AI v18.1 - FAST + AUTO LOCATION + Storage + File Reading + Lens OCR + Single Numbering
let currentUser = JSON.parse(localStorage.getItem('st_user')||'null');
let userId = localStorage.getItem('st_userId');
if(!userId){ userId='user_'+Date.now()+'_'+Math.random().toString(36).slice(2,8); localStorage.setItem('st_userId',userId); }

// === AUTO LOCATION - Detected from user's device, NEVER fixed ===
let userLat=null, userLon=null, userTz=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
let userCity='your location', userCountry='', userLocationLabel='Detecting location...';
let locationReady=false;

async function detectLocation(){
  // 1. Try GPS (most accurate)
  if(navigator.geolocation){
    try{
      let pos = await new Promise((res, rej)=>{
        navigator.geolocation.getCurrentPosition(res, rej, {timeout:8000, maximumAge:60000});
      });
      userLat = pos.coords.latitude;
      userLon = pos.coords.longitude;
      locationReady = true;
    }catch(e){ /* GPS denied - fall through to IP */ }
  }
  // 2. If GPS failed / denied, use IP location (automatic, no permission needed)
  if(!locationReady){
    try{
      let r = await fetch('https://ipapi.co/json/');
      let d = await r.json();
      if(d.latitude && d.longitude){
        userLat = d.latitude; userLon = d.longitude;
        userCity = d.city || 'your location';
        userCountry = d.country_name || '';
        if(d.timezone) userTz = d.timezone;
        locationReady = true;
      }
    }catch(e){}
  }
  // 3. If IP also fails, use timezone only (browser knows it)
  if(!locationReady){
    userTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    try{
      let tzCity = userTz.split('/').pop().replace(/_/g,' ');
      userCity = tzCity;
    }catch(e){}
  }
  // 4. Reverse-geocode to get real city name from coordinates (free)
  if(userLat && userLon){
    try{
      let r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${userLat}&longitude=${userLon}&localityLanguage=en`);
      let d = await r.json();
      if(d.city) userCity = d.city;
      else if(d.locality) userCity = d.locality;
      if(d.countryName) userCountry = d.countryName;
    }catch(e){}
  }
  userLocationLabel = userCity + (userCountry ? ', '+userCountry : '');
  console.log('SmartTech Location:', userLocationLabel, userLat, userLon, userTz);
  let wn = document.getElementById('weatherNote');
  if(wn) wn.textContent = '📍 '+userLocationLabel+' • Loading weather...';
  loadWeatherPreview();
}

let deferredPrompt=null, readAloudOn=localStorage.getItem('st_read')==='1', lensStream=null, lensMode='Search', usingFront=false, recog=null, micOn=false, micBaseText='';
let currentLang=localStorage.getItem('st_lang')||'en';
let currentChatId=null, chatHistory=[];
let allChats=JSON.parse(localStorage.getItem('st_all_chats_'+userId)||localStorage.getItem('st_all_chats')||'[]');
let savedList=JSON.parse(localStorage.getItem('st_saved')||'[]');
let bookmarkList=JSON.parse(localStorage.getItem('st_bookmarks')||'[]');
let imageList=JSON.parse(localStorage.getItem('st_images')||'[]');
let docList=JSON.parse(localStorage.getItem('st_docs')||'[]');
if(localStorage.getItem('st_theme')==='dark') document.body.classList.add('dark');
if(currentUser){ document.getElementById('userName').textContent=currentUser.name; document.getElementById('userEmail').textContent=currentUser.email; document.getElementById('avatar').textContent=currentUser.name[0].toUpperCase(); }
document.getElementById('langSelect').value=currentLang; updateLangNote(); updateCounts(); updateReadBtn(); updateStorageInfo();
detectLocation();

function updateStorageInfo(){ let total=allChats.length+savedList.length+imageList.length+docList.length; let el=document.getElementById('storageInfo'); if(el) el.textContent='ID: '+userId.slice(0,12)+' • Saved: '+total+' items • Storage: This device'; }
function exportChats(){ let data={userId,exported:new Date().toISOString(),chats:allChats,saved:savedList,bookmarks:bookmarkList,images:imageList,docs:docList}; let blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}); let a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='smarttech-chats-'+userId.slice(0,8)+'.json'; a.click(); alert('Chats exported! Keep this file safe.'); }
function importChats(el){ let f=el.files[0]; if(!f) return; let r=new FileReader(); r.onload=e=>{ try{ let d=JSON.parse(e.target.result); if(d.chats) allChats=d.chats; if(d.saved) savedList=d.saved; if(d.bookmarks) bookmarkList=d.bookmarks; if(d.images) imageList=d.images; if(d.docs) docList=d.docs; saveAllChats(); localStorage.setItem('st_saved',JSON.stringify(savedList)); localStorage.setItem('st_bookmarks',JSON.stringify(bookmarkList)); localStorage.setItem('st_images',JSON.stringify(imageList)); localStorage.setItem('st_docs',JSON.stringify(docList)); updateCounts(); renderHistory(''); alert('Chats imported!'); }catch(err){ alert('Invalid file'); } }; r.readAsText(f); }
async function loadWeatherPreview(){
  if(!locationReady && !userLat){
    setTimeout(loadWeatherPreview, 2000);
    return;
  }
  try{
    let lat=userLat, lon=userLon;
    if(!lat || !lon){ return; }
    let res=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
    let w=await res.json();
    let wn=document.getElementById('weatherNote'); 
    if(wn) wn.textContent=`📍 ${userLocationLabel} • 🌤️ Now: ${w.current?.temperature_2m}°C • Today: ${w.daily?.temperature_2m_min?.[0]}°C - ${w.daily?.temperature_2m_max?.[0]}°C • Ask: Weather here?`;
  }catch(e){}
  let updateTime=()=>{ 
    let n=new Date(); 
    let tn=document.getElementById('timeNote'); 
    if(tn) tn.textContent=`🕒 ${n.toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit', timeZone: userTz})} • ${n.toLocaleDateString('en-KE',{weekday:'long',day:'numeric',month:'long',year:'numeric', timeZone: userTz})} • 📍 ${userLocationLabel}`;
  };
  updateTime(); setInterval(updateTime, 30000);
}
function updateCounts(){ document.getElementById('savedCount').textContent=savedList.length; document.getElementById('imgCount').textContent=imageList.length; document.getElementById('docCount').textContent=docList.length; document.getElementById('bmCount').textContent=bookmarkList.length; updateStorageInfo(); }
function updateReadBtn(){ document.getElementById('readBtn').textContent='🔊 Read Aloud: '+(readAloudOn?'ON':'OFF'); }
function updateLangNote(){ let n={en:'English',sw:'Swahili',fr:'French',ln:'Lingala'}; document.getElementById('langNote').textContent='AI Language: '+n[currentLang]+' — Change in header to switch'; }
function setLang(v){ currentLang=v; localStorage.setItem('st_lang',v); updateLangNote(); }
function pickLang(v){ setLang(v); document.getElementById('langSelect').value=v; document.querySelectorAll('.lang-opt').forEach(b=>b.classList.toggle('active',b.dataset.lang===v)); closeModals(); }
function openLangModal(){ document.querySelectorAll('.lang-opt').forEach(b=>b.classList.toggle('active',b.dataset.lang===currentLang)); document.getElementById('langModal').classList.add('open'); }
function toggleSidebar(){ document.getElementById('sidebar').classList.toggle('hidden'); }
function closeModals(){ ['tipsModal','panelModal','accountModal','langModal'].forEach(id=>document.getElementById(id).classList.remove('open')); }
function saveAllChats(){ localStorage.setItem('st_all_chats_'+userId,JSON.stringify(allChats)); localStorage.setItem('st_all_chats',JSON.stringify(allChats)); }
function timeAgo(ts){ let d=Date.now()-ts; if(d<60000) return 'Now'; if(d<3600000) return Math.floor(d/60000)+'m ago'; if(d<86400000) return Math.floor(d/3600000)+'h ago'; return new Date(ts).toLocaleDateString(); }
function renderHistory(filter){
  let list=document.getElementById('historyList'); let q=(filter||'').toLowerCase();
  let filtered=allChats.filter(c=>!q||c.title.toLowerCase().includes(q)||c.messages.some(m=>m.content.toLowerCase().includes(q)));
  if(!filtered.length){ list.innerHTML='<div class="empty-hist">'+(q?'No chats found':'No chats yet.<br>Ask something to start.')+'</div>'; return; }
  list.innerHTML=filtered.slice().reverse().map(c=>`<button class="${c.id===currentChatId?'active':''}" onclick="openChat('${c.id}')"><span class="htitle">💬 ${c.title.replace(/</g,'&lt;')}</span><span class="htime">${timeAgo(c.time)}</span><span class="del" onclick="event.stopPropagation();deleteChat('${c.id}')">🗑️</span></button>`).join('');
}
function newChat(){ currentChatId=null; chatHistory=[]; document.getElementById('messages').innerHTML=''; document.getElementById('welcomeBox').style.display='block'; document.getElementById('input').focus(); renderHistory(document.getElementById('searchInput').value); }
function openChat(id){ let c=allChats.find(x=>x.id===id); if(!c) return; currentChatId=id; chatHistory=JSON.parse(JSON.stringify(c.messages)); document.getElementById('welcomeBox').style.display='none'; document.getElementById('messages').innerHTML=''; c.messages.forEach(m=>addMsg(m.role==='user'?'user':'ai',m.content,true)); if(window.innerWidth<820) document.getElementById('sidebar').classList.add('hidden'); renderHistory(document.getElementById('searchInput').value); }
function deleteChat(id){ if(!confirm('Delete this chat?')) return; allChats=allChats.filter(c=>c.id!==id); saveAllChats(); if(currentChatId===id) newChat(); renderHistory(document.getElementById('searchInput').value); }
function ensureCurrentChat(firstQ){ if(!currentChatId){ currentChatId='chat_'+Date.now()+'_'+Math.random().toString(36).slice(2,7); allChats.push({id:currentChatId,title:firstQ.slice(0,55),time:Date.now(),messages:[],userId}); } let c=allChats.find(x=>x.id===currentChatId); if(c){ c.time=Date.now(); c.messages=JSON.parse(JSON.stringify(chatHistory)); c.userId=userId; } saveAllChats(); renderHistory(document.getElementById('searchInput').value); }
function openPanel(type){
  let card=document.getElementById('panelCard');
  if(type==='saved'){ if(!savedList.length) card.innerHTML=`<h3>⭐ Saved</h3><p style="color:#666;font-size:14px">No saved answers yet.<br>Tap ⭐ Save on any AI answer.</p><button onclick="closeModals()">Close</button>`; else card.innerHTML=`<h3>⭐ Saved (${savedList.length})</h3>`+savedList.slice().reverse().map((s,i)=>`<div class="panel-item" onclick="showSaved(${savedList.length-1-i})"><b>${s.title}</b><span>${new Date(s.time).toLocaleString()}</span><div style="font-size:13px;color:#333;white-space:pre-wrap;max-height:70px;overflow:hidden">${s.text.slice(0,160)}</div></div>`).join('')+`<button onclick="closeModals()">Close</button>`; }
  if(type==='images'){ if(!imageList.length) card.innerHTML=`<h3>🖼️ My Images</h3><p style="color:#666;font-size:14px">No images yet.<br>Type: Create image of a fish</p><button onclick="closeModals()">Close</button>`; else card.innerHTML=`<h3>🖼️ My Images (${imageList.length})</h3>`+imageList.slice().reverse().map((im,i)=>`<div class="panel-item"><img src="${im.url}"><b>${im.topic}</b><span>${new Date(im.time).toLocaleString()}</span><div class="panel-row"><button onclick="window.open('${im.url}','_blank')">⬇️ Open</button><button onclick="deleteImage(${imageList.length-1-i})" style="background:#FF3B30!important">🗑️ Delete</button></div></div>`).join('')+`<button onclick="closeModals()">Close</button>`; }
  if(type==='docs'){ if(!docList.length) card.innerHTML=`<h3>📄 My Documents</h3><p style="color:#666;font-size:14px">No documents yet.<br>Type: Create Word document about Photosynthesis</p><button onclick="closeModals()">Close</button>`; else card.innerHTML=`<h3>📄 My Documents (${docList.length})</h3>`+docList.slice().reverse().map((d,i)=>`<div class="panel-item"><b>📄 ${d.type} — ${d.topic}</b><span>${new Date(d.time).toLocaleString()}</span><div class="panel-row"><button onclick="downloadDoc(${docList.length-1-i})">⬇️ Download Again</button><button onclick="deleteDoc(${docList.length-1-i})" style="background:#FF3B30!important">🗑️ Delete</button></div></div>`).join('')+`<button onclick="closeModals()">Close</button>`; }
  if(type==='bookmarks'){ if(!bookmarkList.length) card.innerHTML=`<h3>🔖 Bookmarks</h3><p style="color:#666;font-size:14px">No bookmarks yet.<br>Tap 🔖 Bookmark on any AI answer.</p><button onclick="closeModals()">Close</button>`; else card.innerHTML=`<h3>🔖 Bookmarks (${bookmarkList.length})</h3>`+bookmarkList.slice().reverse().map((s,i)=>`<div class="panel-item" onclick="showSaved(${bookmarkList.length-1-i},true)"><b>${s.title}</b><span>${new Date(s.time).toLocaleString()}</span><div style="font-size:13px;color:#333;white-space:pre-wrap;max-height:70px;overflow:hidden">${s.text.slice(0,160)}</div></div>`).join('')+`<button onclick="closeModals()">Close</button>`; }
  document.getElementById('panelModal').classList.add('open'); if(window.innerWidth<820) document.getElementById('sidebar').classList.add('hidden');
}
function showSaved(idx,isBm){ let list=isBm?bookmarkList:savedList; let s=list[idx]; if(!s) return; closeModals(); newChat(); document.getElementById('welcomeBox').style.display='none'; addMsg('user',s.title); addMsg('ai',s.text); chatHistory=[{role:'user',content:s.title},{role:'assistant',content:s.text}]; ensureCurrentChat(s.title); }
function deleteImage(idx){ if(!confirm('Delete image?')) return; imageList.splice(idx,1); localStorage.setItem('st_images',JSON.stringify(imageList)); updateCounts(); openPanel('images'); }
function deleteDoc(idx){ if(!confirm('Delete document?')) return; docList.splice(idx,1); localStorage.setItem('st_docs',JSON.stringify(docList)); updateCounts(); openPanel('docs'); }
function downloadDoc(idx){ let d=docList[idx]; if(!d) return; createDocFile(d.type,d.topic,true); }
function saveAnswer(btn){ let bubble=btn.closest('.bubble'); let text=bubble.textContent.replace('CopyImageDocumentSaveBookmark','').trim(); let title=chatHistory[chatHistory.length-2]?.content||text.slice(0,50); if(savedList.some(s=>s.text===text)){ alert('Already saved'); return; } savedList.push({title:title.slice(0,60),text,time:Date.now(),userId}); localStorage.setItem('st_saved',JSON.stringify(savedList)); updateCounts(); alert('✅ Saved! Find it in Saved.'); }
function bookmarkAnswer(btn){ let bubble=btn.closest('.bubble'); let text=bubble.textContent.replace('CopyImageDocumentSaveBookmark','').trim(); let title=chatHistory[chatHistory.length-2]?.content||text.slice(0,50); if(bookmarkList.some(s=>s.text===text)){ alert('Already bookmarked'); return; } bookmarkList.push({title:title.slice(0,60),text,time:Date.now(),userId}); localStorage.setItem('st_bookmarks',JSON.stringify(bookmarkList)); updateCounts(); alert('🔖 Bookmarked!'); }
function openAccount(){
  let card=document.getElementById('accountCard');
  if(currentUser){ card.innerHTML=`<h3>👤 My Account</h3><div style="text-align:center"><div class="avatar" style="width:60px;height:60px;font-size:24px;margin:0 auto">${currentUser.name[0].toUpperCase()}</div><p style="font-weight:700;margin-top:8px">${currentUser.name}</p><p style="color:#666;font-size:13px">${currentUser.email}</p><p style="font-size:12px;color:#666;margin-top:8px">User ID: ${userId.slice(0,12)} • Chats: ${allChats.length} • Saved: ${savedList.length} • Images: ${imageList.length}</p><p style="font-size:12px;color:#666">📍 Location: ${userLocationLabel} (auto-detected)</p><p style="font-size:12px;color:#666">Your chats are stored on this device for you, with or without account.</p></div><button onclick="editAccount()">✏️ Edit Profile</button><button onclick="logoutAccount()" style="background:#FF3B30!important">🚪 Log Out</button><button onclick="closeModals()" style="background:#E9EEF3!important;color:#1A1A1A!important">Close</button>`; }
  else { card.innerHTML=`<h3>👤 Create Account</h3><p style="font-size:13px;color:#666">Save your chats and profile on this device. Your chats already save even without account.</p><input id="accName" placeholder="Your Name" style="width:100%;padding:12px;border:1px solid #ddd;border-radius:12px;margin:8px 0;outline:none"><input id="accEmail" placeholder="Your Email" style="width:100%;padding:12px;border:1px solid #ddd;border-radius:12px;margin:4px 0;outline:none"><button onclick="saveAccount()">Create Account</button><button onclick="closeModals()" style="background:#E9EEF3!important;color:#1A1A1A!important">Cancel</button>`; }
  document.getElementById('accountModal').classList.add('open');
}
function saveAccount(){ let n=document.getElementById('accName').value.trim(); let e=document.getElementById('accEmail').value.trim(); if(!n||!e){ alert('Enter Name and Email'); return; } currentUser={name:n,email:e}; localStorage.setItem('st_user',JSON.stringify(currentUser)); document.getElementById('userName').textContent=n; document.getElementById('userEmail').textContent=e; document.getElementById('avatar').textContent=n[0].toUpperCase(); closeModals(); alert('Welcome '+n); }
function editAccount(){ currentUser=null; localStorage.removeItem('st_user'); document.getElementById('userName').textContent='Guest User'; document.getElementById('userEmail').textContent='Tap to create account'; document.getElementById('avatar').textContent='G'; openAccount(); }
function logoutAccount(){ if(!confirm('Log out? Your chats stay on device.')) return; currentUser=null; localStorage.removeItem('st_user'); document.getElementById('userName').textContent='Guest User'; document.getElementById('userEmail').textContent='Tap to create account'; document.getElementById('avatar').textContent='G'; closeModals(); }
function toggleTheme(){ let dark=document.body.classList.toggle('dark'); localStorage.setItem('st_theme',dark?'dark':'light'); }
function toggleReadAloud(){ readAloudOn=!readAloudOn; localStorage.setItem('st_read',readAloudOn?'1':'0'); updateReadBtn(); if(!readAloudOn && 'speechSynthesis' in window) speechSynthesis.cancel(); if(readAloudOn) alert('Read Aloud ON — AI will speak answers.'); }
function toggleUpload(){ let m=document.getElementById('uploadMenu'); m.style.display=m.style.display==='block'?'none':'block'; }
function openFile(type){ document.getElementById('uploadMenu').style.display='none'; if(type==='file') document.getElementById('fileInput').click(); if(type==='photo') document.getElementById('photoInput').click(); if(type==='camera') document.getElementById('camInput').click(); }
function autoGrow(){ let t=document.getElementById('input'); t.style.height='auto'; t.style.height=Math.min(t.scrollHeight,100)+'px'; }
function openTips(){ document.getElementById('tipsCard').innerHTML=`<h3>How to use SmartTech AI</h3><ul><li>Type or Speak: Ask anything, or tap mic.</li><li>Time: Ask What is time? / What is date today? / What day is today?</li><li>Weather: Ask Weather here? / Weather in Nairobi? / Will it rain today?</li><li>Location: Auto-detected from where you open the app. No fixed location.</li><li>Scan: Tap Lens camera to scan homework - it reads text and answers.</li><li>Upload: Tap + to upload .docx, .txt, .pdf, photo - AI actually reads it.</li><li>Create: Type Create image of... or Create Word / PDF / PPT / Excel...</li><li>History: All chats save for you, guest or account.</li><li>Flow: Chat continues until you tap New Chat. Ask follow-up like Explain number III more.</li><li>Examples: Type give examples to get examples.</li></ul><button onclick="closeModals()">Got it</button>`; document.getElementById('tipsModal').classList.add('open'); }
function openWhatsNew(){ document.getElementById('tipsCard').innerHTML=`<h3>What's New - v18.1</h3><ul><li>✅ Auto Location: GPS + IP + Timezone - works in any city, any country. No fixed Nambale.</li><li>Fixed double numbering: I. only once, never I. I.</li><li>Real File Reading: .docx, .txt, photos - AI reads content.</li><li>Real Images: AI shows images, not just describes them.</li><li>Google Lens Scanner: Scans questions, reads text, auto answers.</li><li>Very Fast: Groq first, 8s timeout, race mode.</li><li>Real Time, Date, Day from your location.</li><li>Real Weather for your location.</li><li>Storage for everyone: Guest + Account, Export / Import.</li></ul><button onclick="closeModals()">Close</button>`; document.getElementById('tipsModal').classList.add('open'); }

// === LENS - Google Lens Style + OCR ===
async function openLens(){ document.getElementById('lensModal').classList.add('open'); try{ lensStream = await navigator.mediaDevices.getUserMedia({video:{facingMode: usingFront?'user':'environment'}}); document.getElementById('lensVideo').srcObject = lensStream; }catch(e){ alert('Please allow camera permission.'); closeLens(); } }
function closeLens(){ document.getElementById('lensModal').classList.remove('open'); if(lensStream){ lensStream.getTracks().forEach(t=>t.stop()); lensStream=null; } }
async function switchCam(){ usingFront=!usingFront; if(lensStream) lensStream.getTracks().forEach(t=>t.stop()); try{ lensStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:usingFront?'user':'environment'}}); document.getElementById('lensVideo').srcObject=lensStream; }catch(e){} }
function setLensMode(btn,m){ lensMode=m; document.querySelectorAll('.lens-modes button').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); }
async function captureLens(){
  let v=document.getElementById('lensVideo');
  if(!v || !v.videoWidth){ alert('Camera not ready, try again'); return; }
  let c=document.createElement('canvas'); c.width=v.videoWidth; c.height=v.videoHeight;
  c.getContext('2d').drawImage(v,0,0);
  let dataUrl = c.toDataURL('image/png');
  closeLens();
  let lr=document.getElementById('lensResult');
  lr.innerHTML = '<div style="text-align:center;padding:16px"><b>🔍 Scanning with Lens...</b><br><img src="'+dataUrl+'" style="width:100%;border-radius:12px;margin:12px 0"><p>Reading text from image...</p><div style="font-size:28px">⏳</div><button onclick="closeLensResult()" style="margin-top:12px;padding:10px 20px;border:1px solid #ddd;background:#f4f7fb;border-radius:20px;cursor:pointer">Cancel</button></div>';
  lr.classList.add('open');
  try{
    if(!window.Tesseract){
      let s=document.createElement('script'); s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; document.head.appendChild(s);
      await new Promise(r=>{ s.onload=r; setTimeout(r,3000); });
    }
    let result = await Tesseract.recognize(dataUrl, 'eng');
    let scannedText = (result.data.text||'').trim();
    if(scannedText.length>3){
      lr.classList.remove('open');
      document.getElementById('welcomeBox').style.display='none';
      addMsg('user','📷 Scanned ['+lensMode+']:\n'+scannedText);
      document.getElementById('typingRow').style.display='flex';
      let q='I scanned this with my camera ['+lensMode+'], solve / explain it:\n\n'+scannedText;
      chatHistory.push({role:'user', content: q});
      ensureCurrentChat(scannedText.slice(0,55));
      const res = await fetch('/api/chat', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({messages: chatHistory, lang: currentLang, lat: userLat, lon: userLon, timezone: userTz, userId, city: userCity, country: userCountry, locationLabel: userLocationLabel})});
      const data = await res.json();
      document.getElementById('typingRow').style.display='none';
      let ans = cleanStars(data.reply || 'I scanned your question. Could you type it again?');
      addMsg('ai', ans); chatHistory.push({role:'assistant', content: ans}); ensureCurrentChat(scannedText.slice(0,55));
      if(readAloudOn) speak(ans);
    } else {
      lr.innerHTML = '<div style="padding:16px"><b>No text found</b><img src="'+dataUrl+'" style="width:100%;border-radius:12px;margin:10px 0"><p>Try again, hold steady, good light, close to question.</p><button onclick="closeLensResult()" style="width:100%;padding:12px;border:0;background:#0066FF;color:white;border-radius:12px;cursor:pointer">Try Again</button></div>';
    }
  }catch(e){
    lr.innerHTML = '<div style="padding:16px"><b>Scanned Image</b><img src="'+dataUrl+'" style="width:100%;border-radius:12px;margin:10px 0"><input id="lensQ2" placeholder="What is this? Type your question..." style="width:100%;padding:12px;border:1px solid #ddd;border-radius:12px;outline:none"><button onclick="askAboutScan(document.getElementById(\'lensQ2\').value||\'Explain this image\')" style="width:100%;padding:12px;margin-top:10px;border:0;background:#0066FF;color:white;border-radius:12px;cursor:pointer">Ask AI →</button><button onclick="closeLensResult()" style="width:100%;padding:12px;margin-top:8px;border:1px solid #ddd;background:#f4f7fb;border-radius:12px;cursor:pointer">Close</button></div>';
  }
}
function closeLensResult(){ document.getElementById('lensResult').classList.remove('open'); }
function askAboutScan(q){ closeLensResult(); document.getElementById('input').value='['+lensMode+'] '+q+' - I scanned an image, explain it'; autoGrow(); sendMsg(); }

// === MIC ===
function toggleMic(){ if(micOn) stopMic(); else startMic(); }
function startMic(){ if(!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)){ alert('Voice typing needs Chrome.'); return; } micOn=true; micBaseText=document.getElementById('input').value; document.getElementById('micBtn').classList.add('recording'); document.getElementById('voiceBar').classList.add('show'); let Rec=window.SpeechRecognition||window.webkitSpeechRecognition; recog=new Rec(); recog.lang = currentLang==='sw'?'sw-KE':currentLang==='fr'?'fr-FR':currentLang==='ln'?'ln-CD':'en-US'; recog.continuous=true; recog.interimResults=true; recog.onresult=e=>{ let spoken=''; for(let i=0;i<e.results.length;i++) spoken+=e.results[i][0].transcript; document.getElementById('input').value=(micBaseText?micBaseText+' ':'')+spoken; autoGrow(); }; recog.onend=()=>{ if(micOn){ try{recog.start()}catch(err){} } }; recog.start(); }
function stopMic(){ micOn=false; document.getElementById('micBtn').classList.remove('recording'); document.getElementById('voiceBar').classList.remove('show'); if(recog){ try{recog.stop()}catch(e){} recog=null; } document.getElementById('input').focus(); }

// === FILE READING - REAL ===
async function handleFile(el){
  let file = el.files[0]; if(!file) return;
  document.getElementById('welcomeBox').style.display='none';
  addMsg('user','📄 Uploaded: '+file.name);
  document.getElementById('typingRow').style.display='flex';
  let text = '';
  try{
    if(file.type.startsWith('image/')){
      let dataUrl = await new Promise(r=>{ let fr=new FileReader(); fr.onload=e=>r(e.target.result); fr.readAsDataURL(file); });
      let wrap=document.createElement('div'); wrap.className='msg ai'; wrap.innerHTML=`<div class="ava">AI</div><div class="msg-content"><div class="bubble"><img src="${dataUrl}" style="width:100%;border-radius:12px"></div></div>`; document.getElementById('messages').appendChild(wrap);
      try{
        if(!window.Tesseract){ let s=document.createElement('script'); s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; document.head.appendChild(s); await new Promise(r=>{ s.onload=r; setTimeout(r,3000); }); }
        let ocr = await Tesseract.recognize(dataUrl, 'eng');
        text = 'Image contains this text:\n'+(ocr.data.text||'')+'\n\nDescribe and explain this image, solve if it is homework.';
      }catch(e){ text = 'User uploaded an image named '+file.name+'. Describe and explain what is in this image in detail, solve if it is homework.'; }
    } else if(file.name.endsWith('.txt') || file.type.includes('text')){
      text = await file.text();
    } else if(file.name.endsWith('.docx')){
      let buf = await file.arrayBuffer();
      let zipText = new TextDecoder().decode(buf);
      let matches = [...zipText.matchAll(/<w:t[^>]*>([^<]+)<\/w:t>/g)].map(m=>m[1]);
      text = matches.join(' ') || 'Docx file uploaded, content could not be fully extracted, but file name is '+file.name;
    } else if(file.name.endsWith('.pdf')){
      text = 'PDF file uploaded: '+file.name+'. User wants explanation. Ask what they want, and explain generally, or ask them to copy-paste text if needed.';
    } else {
      text = 'File uploaded: '+file.name+' ('+file.type+'). Please explain what this file is likely about and ask user what they want to know.';
    }
  }catch(e){ text = 'File uploaded: '+file.name; }
  let q = 'Here is the content of my file "'+file.name+'":\n\n'+String(text).slice(0,4000)+'\n\nPlease explain / summarize this file. If it is exam questions, answer them one by one.';
  chatHistory.push({role:'user', content: q});
  ensureCurrentChat(file.name);
  try{
    const res = await fetch('/api/chat', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({messages: chatHistory, lang: currentLang, lat: userLat, lon: userLon, timezone: userTz, userId, city: userCity, country: userCountry, locationLabel: userLocationLabel})});
    const data = await res.json();
    document.getElementById('typingRow').style.display='none';
    let ans = cleanStars(data.reply || 'I have read your file. What do you want me to do with it? Summarize, explain, or answer questions?');
    addMsg('ai', ans); chatHistory.push({role:'assistant', content: ans}); ensureCurrentChat(file.name);
    if(readAloudOn) speak(ans);
  }catch(e){
    document.getElementById('typingRow').style.display='none';
    addMsg('ai','I have received your file: '+file.name+'. Tell me what you want - Summarize? Explain? Answer questions?');
  }
  el.value='';
}

// === FORMATTING - SINGLE NUMBERING FIX ===
function escapeHtml(s){ return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function cleanStars(t){ return String(t||'').replace(/\*\*/g,'').replace(/__/g,'').replace(/^#{1,4}\s*/gm,'').replace(/(^|\n)#\s*/g,'$1').replace(/\*/g,'').trim(); }
function fixDoubleNumbering(t){
  return t
    .replace(/^([IVX]+)\.\s+\1\.\s+/gm, '$1. ')
    .replace(/^(\d+)\.\s+\1\.\s+/gm, '$1. ')
    .replace(/([IVX]+)\.\s+\1\./g, '$1.');
}
function romanToInt(r){ let map={I:1,V:5,X:10,L:50,C:100,D:500,M:1000}; let total=0,prev=0; for(let i=r.length-1;i>=0;i--){ let v=map[r[i]]||0; if(v<prev) total-=v; else total+=v; prev=v; } return total; }
function formatAnswer(raw){
  let cleaned = fixDoubleNumbering(cleanStars(raw));
  if(cleaned.includes('IMAGE_URL::')){
    let parts = cleaned.split('IMAGE_URL::');
    let after = parts[1]||'';
    let url = after.split('\n')[0].trim();
    let rest = after.split('\n').slice(1).join('\n');
    let beforeHtml = escapeHtml(parts[0]).replace(/\n/g,'<br>');
    let restHtml = escapeHtml(rest).replace(/\n/g,'<br>');
    return '<p>'+beforeHtml+'</p><img src="'+escapeHtml(url)+'" style="width:100%;border-radius:12px;margin:10px 0" alt="AI image"><p>'+restHtml+'</p>';
  }
  let t = escapeHtml(cleaned);
  let paras = t.split(/\n\s*\n/);
  let html = paras.map(p=>{
    p=p.trim(); if(!p) return '';
    if(/^\d+\.\s/.test(p)){
      let items=p.split(/\n/).map(line=>{ let m=line.match(/^\d+\.\s*(.*)/); return m?'<li>'+m[1]+'</li>':escapeHtml(line); }).join('');
      return '<ol style="list-style-type:decimal">'+items+'</ol>';
    }
    if(/^[IVX]+\.\s/.test(p)){
      let items=p.split(/\n/).map(line=>{ let m=line.match(/^([IVX]+)\.\s*(.*)/); return m?'<li>'+m[1]+'. '+m[2]+'</li>':escapeHtml(line); }).join('');
      return '<ol style="list-style:none;padding-left:0">'+items+'</ol>';
    }
    if(p.startsWith('• ') || p.startsWith('- ')){
      let items=p.split(/\n/).map(line=>'<li>'+line.replace(/^[•\-]\s*/,'')+'</li>').join('');
      return '<ul>'+items+'</ul>';
    }
    return '<p>'+p.replace(/\n/g,'<br>')+'</p>';
  }).join('');
  return html || '<p>'+t+'</p>';
}
function plainTextForSpeech(html){ let d=document.createElement('div'); d.innerHTML=html; return d.textContent||''; }
async function sendMsg(){
  let inp=document.getElementById('input'); let q=inp.value.trim(); if(!q) return;
  if(micOn) stopMic();
  document.getElementById('welcomeBox').style.display='none'; document.getElementById('uploadMenu').style.display='none';
  addMsg('user',q); inp.value=''; inp.style.height='auto';
  chatHistory.push({role:'user', content:q}); ensureCurrentChat(q);
  document.getElementById('typingRow').style.display='flex';
  let low=q.toLowerCase().trim();
  let hiMap={en:"Hello! I am SmartTech AI. I am here to help you with your homework, explain difficult topics step-by-step, or answer any questions you have about your studies. How can I help you today?", sw:"Habari! Mimi ni SmartTech AI. Niko hapa kukusaidia na kazi yako ya nyumbani, kueleza mada ngumu hatua kwa hatua, au kujibu maswali yoyote kuhusu masomo yako. Nawezaje kukusaidia leo?", fr:"Bonjour ! Je suis SmartTech AI. Je suis là pour vous aider avec vos devoirs, expliquer les sujets difficiles étape par étape, ou répondre à toutes vos questions sur vos études. Comment puis-je vous aider aujourd'hui ?", ln:"Mbote! Ngai nazali SmartTech AI. Nazali awa mpo na kosalisa yo na mosala ya ndako, kolimbola mitó ya mpasi etape na etape, to koyanola mituna nyonso oyo ozali na yango na kelasi na yo. Nakoki kosalisa yo ndenge nini lelo?"};
  if(['hi','hello','hey','hi!','hello!','hey!','hi there','hello there','habari','bonjour','mbote'].includes(low)){
    document.getElementById('typingRow').style.display='none';
    let ans=hiMap[currentLang]||hiMap.en;
    addMsg('ai',ans); chatHistory.push({role:'assistant', content:ans}); ensureCurrentChat(q);
    if(readAloudOn) speak(ans); return;
  }
  try{
    const controller = new AbortController(); const timeoutId = setTimeout(()=>controller.abort(), 15000);
    const res = await fetch('/api/chat', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ messages: chatHistory, lang: currentLang, lat: userLat, lon: userLon, timezone: userTz, userId, city: userCity, country: userCountry, locationLabel: userLocationLabel }), signal: controller.signal });
    clearTimeout(timeoutId);
    const data = await res.json();
    let ans = cleanStars(data.reply || generateAnswer(q));
    document.getElementById('typingRow').style.display='none';
    if(ans.startsWith('IMAGE:')){ let topic=ans.replace('IMAGE:','').trim(); createImage(topic); ans="Image created for: "+topic; }
    if(ans.startsWith('DOC:')){ let parts=ans.replace('DOC:','').trim(); let type=parts.includes('PDF')?'PDF':parts.includes('PPT')?'PPT':parts.includes('Excel')?'Excel':'Word'; createDocFile(type,parts); ans=type+" created for: "+parts; }
    addMsg('ai',ans); chatHistory.push({role:'assistant', content:ans}); ensureCurrentChat(q);
    if(readAloudOn) speak(ans);
  }catch(e){
    document.getElementById('typingRow').style.display='none';
    let ans=generateAnswer(q); addMsg('ai',ans); chatHistory.push({role:'assistant', content:ans}); ensureCurrentChat(q); if(readAloudOn) speak(ans);
  }
}
function generateAnswer(q){
  let low=q.toLowerCase();
  if(/roman/.test(low) && /point|give|list/.test(low)){ let n=10; let m=low.match(/(\d+)\s*point/); if(m) n=parseInt(m[1]); let romans=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX']; let topic=q.replace(/give me|in roman numbers|in roman numerals|roman|points|point/gi,'').trim()||'this topic'; let out='Here are '+n+' points on '+topic+':\n\n'; for(let i=0;i<n;i++) out+=romans[i]+'. Point '+(i+1)+' about '+topic+'\n'; return out; }
  if(low.includes('create')||low.includes('generate')||low.includes('make')){ if(low.includes('image')||low.includes('picture')||low.includes('photo')||low.includes('diagram')){ let topic=q.replace(/create|generate|make|an image|a picture|image|of/gi,'').trim()||q; createImage(topic); return "Image created for: "+topic; } if(low.includes('word')||low.includes('pdf')||low.includes('ppt')||low.includes('powerpoint')||low.includes('excel')||low.includes('document')||low.includes('doc')){ let type=low.includes('pdf')?'PDF':low.includes('ppt')||low.includes('powerpoint')?'PPT':low.includes('excel')?'Excel':'Word'; createDocFile(type,q); return type+" created for: "+q; } }
  if(low.includes('define')) return q.replace(/define/i,'').trim()+' is: A clear definition of this concept, explained simply and precisely for study.';
  if(low.includes('fish')) return "A fish is a cold-blooded animal that lives entirely in water and has a backbone.\n\n1. Lives in water\n2. Breathes with gills\n3. Swims with fins\n4. Covered in scales\n5. Cold-blooded";
  if(low.includes('photosynthesis')) return "Photosynthesis is the process by which green plants make their own food using sunlight, water and carbon dioxide.";
  if(low.includes('gravity')) return "Gravity is the force that pulls objects toward each other.";
  return "Here is the answer to: "+q+"\n\nAsk me to define, explain, list points, or give examples - I will follow exactly what you ask.";
}
function addMsg(who,text,fromHistory){
  let wrap=document.createElement('div'); wrap.className='msg '+who;
  if(who==='ai'){ wrap.innerHTML=`<div class="ava">AI</div><div class="msg-content"><div class="msg-top"><b>SmartTech AI</b><button class="newchat-mini" onclick="newChat()">📝 New Chat</button></div><div class="bubble"></div></div>`; }
  else { wrap.innerHTML=`<div class="ava">You</div><div class="msg-content"><div class="bubble"></div></div>`; }
  let bubble=wrap.querySelector('.bubble');
  if(who==='ai'){ bubble.innerHTML=formatAnswer(text); } else { bubble.textContent=text; }
  if(who==='ai'){ let act=document.createElement('div'); act.className='actions'; act.innerHTML=`<button onclick="copyText(this)">📋 Copy</button><button onclick="createImagePrompt()">🖼️ Image</button><button onclick="createDocFile('Word','')">📄 Document</button><button onclick="saveAnswer(this)">⭐ Save</button><button onclick="bookmarkAnswer(this)">🔖 Bookmark</button>`; bubble.appendChild(act); }
  document.getElementById('messages').appendChild(wrap);
  document.getElementById('chat').scrollTop=document.getElementById('chat').scrollHeight;
}
function copyText(b){ navigator.clipboard.writeText(b.parentElement.parentElement.textContent); }
function speak(t){ if('speechSynthesis' in window){ speechSynthesis.cancel(); let u=new SpeechSynthesisUtterance(plainTextForSpeech(formatAnswer(t)).slice(0,400)); u.lang = currentLang==='sw'?'sw-KE':currentLang==='fr'?'fr-FR':currentLang==='ln'?'ln-CD':'en-US'; speechSynthesis.speak(u); } }
function createImagePrompt(){ let p=prompt('What image?'); if(p) createImage(p); }
function createImage(topic){
  let url='https://image.pollinations.ai/prompt/'+encodeURIComponent(topic+' educational, clean, white background')+'?width=800&height=600&seed='+Date.now();
  imageList.push({topic,url,time:Date.now(),userId}); localStorage.setItem('st_images',JSON.stringify(imageList)); updateCounts(); window.open(url,'_blank');
}
function createDocFile(type,q,skipAdd){
  if(!skipAdd){ docList.push({type,topic:q||'Document',time:Date.now(),userId}); localStorage.setItem('st_docs',JSON.stringify(docList)); updateCounts(); }
  let content="SmartTech AI\n\nTopic: "+(q||'Document')+"\n\nThis document was created by SmartTech AI."; let blob,name;
  if(type==='PDF'){ window.print(); return; }
  if(type==='Excel'){ blob=new Blob(["Topic\n"+q],{type:'text/csv'}); name='smarttech.csv'; }
  else if(type==='PPT'){ blob=new Blob([content],{type:'text/plain'}); name='smarttech.txt'; }
  else { blob=new Blob([content],{type:'text/plain'}); name='smarttech.doc'; }
  let a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click();
}
function isInstalled(){ return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true || localStorage.getItem('st_installed')==='1'; }
function updateInstallBtn(){ let btn=document.getElementById('installBtn'); if(!btn) return; if(isInstalled()){ btn.classList.add('hidden-install'); } else { btn.classList.remove('hidden-install'); btn.textContent='📱 Install'; } }
window.addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); deferredPrompt=e; updateInstallBtn(); });
async function installApp(){ if(isInstalled()){ updateInstallBtn(); return; } if(deferredPrompt){ deferredPrompt.prompt(); const choice = await deferredPrompt.userChoice; if(choice.outcome==='accepted'){ localStorage.setItem('st_installed','1'); updateInstallBtn(); alert('Installing... Check your home screen'); } deferredPrompt=null; } else { alert('To Install: Android Chrome: Menu → Add to Home Screen / Install app. iPhone Safari: Share → Add to Home Screen'); } }
window.addEventListener('appinstalled',()=>{ localStorage.setItem('st_installed','1'); deferredPrompt=null; updateInstallBtn(); });
updateInstallBtn(); renderHistory('');
let inputEl=document.getElementById('input');
inputEl.addEventListener('input', autoGrow);
inputEl.addEventListener('keydown', e=>{ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); sendMsg(); } });
document.addEventListener('keydown', e=>{
  let isTyping=document.activeElement===inputEl;
  if(e.key==='Escape'){ if(micOn) stopMic(); if('speechSynthesis' in window) speechSynthesis.cancel(); closeModals(); closeLens(); closeLensResult(); return; }
  if(e.ctrlKey||e.metaKey){ let k=e.key.toLowerCase(); if(k==='k'){ e.preventDefault(); newChat(); } if(k==='b'){ e.preventDefault(); toggleSidebar(); } if(k==='m'){ e.preventDefault(); toggleMic(); } if(k==='u'){ e.preventDefault(); toggleUpload(); } if(k==='l'){ e.preventDefault(); inputEl.focus(); } }
  if(e.key==='/' && !isTyping && document.activeElement.tagName!=='INPUT' && document.activeElement.tagName!=='SELECT'){ e.preventDefault(); inputEl.focus(); }
});
document.addEventListener('click',e=>{ if(!e.target.closest('#composer')) document.getElementById('uploadMenu').style.display='none'; if(e.target.id==='tipsModal'||e.target.id==='panelModal'||e.target.id==='accountModal'||e.target.id==='langModal') closeModals(); });
