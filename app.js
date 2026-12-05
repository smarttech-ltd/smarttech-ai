// app.js - SmartTech AI v17 - Fast, Location, Storage
let currentUser = JSON.parse(localStorage.getItem('st_user')||'null');
let userId = localStorage.getItem('st_userId');
if(!userId){ userId='user_'+Date.now()+'_'+Math.random().toString(36).slice(2,8); localStorage.setItem('st_userId',userId); }
let userLat=null, userLon=null, userTz=Intl.DateTimeFormat().resolvedOptions().timeZone||'Africa/Nairobi';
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
if(navigator.geolocation){ navigator.geolocation.getCurrentPosition(p=>{ userLat=p.coords.latitude; userLon=p.coords.longitude; loadWeatherPreview(); },()=>{ loadWeatherPreview(); }, {timeout:5000}); } else loadWeatherPreview();
function updateStorageInfo(){ let total=allChats.length+savedList.length+imageList.length+docList.length; document.getElementById('storageInfo').textContent='ID: '+userId.slice(0,12)+' • Saved: '+total+' items • Storage: This device'; }
function exportChats(){ let data={userId,exported:new Date().toISOString(),chats:allChats,saved:savedList,bookmarks:bookmarkList,images:imageList,docs:docList}; let blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}); let a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='smarttech-chats-'+userId.slice(0,8)+'.json'; a.click(); alert('Chats exported! Keep this file safe.'); }
function importChats(el){ let f=el.files[0]; if(!f) return; let r=new FileReader(); r.onload=e=>{ try{ let d=JSON.parse(e.target.result); if(d.chats) allChats=d.chats; if(d.saved) savedList=d.saved; if(d.bookmarks) bookmarkList=d.bookmarks; saveAllChats(); localStorage.setItem('st_saved',JSON.stringify(savedList)); localStorage.setItem('st_bookmarks',JSON.stringify(bookmarkList)); updateCounts(); renderHistory(''); alert('Chats imported!'); }catch(err){ alert('Invalid file'); } }; r.readAsText(f); }
async function loadWeatherPreview(){
  try{
    let lat=userLat||-0.0833, lon=userLon||34.25;
    let res=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
    let w=await res.json();
    document.getElementById('weatherNote').textContent=`🌤️ Now: ${w.current?.temperature_2m}°C • Today: ${w.daily?.temperature_2m_min?.[0]}°C - ${w.daily?.temperature_2m_max?.[0]}°C • Ask: Weather in Nambale?`;
  }catch(e){}
  let now=new Date(); document.getElementById('timeNote').textContent=`🕒 ${now.toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'})} • ${now.toLocaleDateString('en-KE',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}`;
  setInterval(()=>{ let n=new Date(); document.getElementById('timeNote').textContent=`🕒 ${n.toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'})} • ${n.toLocaleDateString('en-KE',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}`; }, 30000);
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
  if(type==='saved'){ if(!savedList.length) card.innerHTML=`<h3>⭐ Saved</h3><p style="color:#666;font-size:14px">No saved answers yet.</p><button onclick="closeModals()">Close</button>`; else card.innerHTML=`<h3>⭐ Saved (${savedList.length})</h3>`+savedList.slice().reverse().map((s,i)=>`<div class="panel-item" onclick="showSaved(${savedList.length-1-i})"><b>${s.title}</b><span>${new Date(s.time).toLocaleString()}</span><div style="font-size:13px;color:#333;white-space:pre-wrap;max-height:70px;overflow:hidden">${s.text.slice(0,160)}</div></div>`).join('')+`<button onclick="closeModals()">Close</button>`; }
  if(type==='images'){ if(!imageList.length) card.innerHTML=`<h3>🖼️ My Images</h3><p style="color:#666;font-size:14px">No images yet. Type: Create image of a fish</p><button onclick="closeModals()">Close</button>`; else card.innerHTML=`<h3>🖼️ My Images (${imageList.length})</h3>`+imageList.slice().reverse().map((im,i)=>`<div class="panel-item"><img src="${im.url}"><b>${im.topic}</b><span>${new Date(im.time).toLocaleString()}</span><div class="panel-row"><button onclick="window.open('${im.url}','_blank')">⬇️ Open</button><button onclick="deleteImage(${imageList.length-1-i})" style="background:#FF3B30!important">🗑️ Delete</button></div></div>`).join('')+`<button onclick="closeModals()">Close</button>`; }
  if(type==='docs'){ if(!docList.length) card.innerHTML=`<h3>📄 My Documents</h3><p style="color:#666;font-size:14px">No documents yet.</p><button onclick="closeModals()">Close</button>`; else card.innerHTML=`<h3>📄 My Documents (${docList.length})</h3>`+docList.slice().reverse().map((d,i)=>`<div class="panel-item"><b>📄 ${d.type} — ${d.topic}</b><span>${new Date(d.time).toLocaleString()}</span><div class="panel-row"><button onclick="downloadDoc(${docList.length-1-i})">⬇️ Download Again</button><button onclick="deleteDoc(${docList.length-1-i})" style="background:#FF3B30!important">🗑️ Delete</button></div></div>`).join('')+`<button onclick="closeModals()">Close</button>`; }
  if(type==='bookmarks'){ if(!bookmarkList.length) card.innerHTML=`<h3>🔖 Bookmarks</h3><p style="color:#666;font-size:14px">No bookmarks yet.</p><button onclick="closeModals()">Close</button>`; else card.innerHTML=`<h3>🔖 Bookmarks (${bookmarkList.length})</h3>`+bookmarkList.slice().reverse().map((s,i)=>`<div class="panel-item" onclick="showSaved(${bookmarkList.length-1-i},true)"><b>${s.title}</b><span>${new Date(s.time).toLocaleString()}</span><div style="font-size:13px;color:#333;white-space:pre-wrap;max-height:70px;overflow:hidden">${s.text.slice(0,160)}</div></div>`).join('')+`<button onclick="closeModals()">Close</button>`; }
  document.getElementById('panelModal').classList.add('open'); if(window.innerWidth<820) document.getElementById('sidebar').classList.add('hidden');
}
function showSaved(idx,isBm){ let list=isBm?bookmarkList:savedList; let s=list[idx]; if(!s) return; closeModals(); newChat(); document.getElementById('welcomeBox').style.display='none'; addMsg('user',s.title); addMsg('ai',s.text); chatHistory=[{role:'user',content:s.title},{role:'assistant',content:s.text}]; ensureCurrentChat(s.title); }
function deleteImage(idx){ if(!confirm('Delete image?')) return; imageList.splice(idx,1); localStorage.setItem('st_images',JSON.stringify(imageList)); updateCounts(); openPanel('images'); }
function deleteDoc(idx){ if(!confirm('Delete document?')) return; docList.splice(idx,1); localStorage.setItem('st_docs',JSON.stringify(docList)); updateCounts(); openPanel('docs'); }
function downloadDoc(idx){ let d=docList[idx]; if(!d) return; createDocFile(d.type,d.topic,true); }
function saveAnswer(btn){ let bubble=btn.closest('.bubble'); let text=bubble.textContent.replace('CopyImageDocumentShareSaveBookmark','').trim(); let title=chatHistory[chatHistory.length-2]?.content||text.slice(0,50); if(savedList.some(s=>s.text===text)){ alert('Already saved'); return; } savedList.push({title:title.slice(0,60),text,time:Date.now(),userId}); localStorage.setItem('st_saved',JSON.stringify(savedList)); updateCounts(); alert('✅ Saved!'); }
function bookmarkAnswer(btn){ let bubble=btn.closest('.bubble'); let text=bubble.textContent.replace('CopyImageDocumentShareSaveBookmark','').trim(); let title=chatHistory[chatHistory.length-2]?.content||text.slice(0,50); if(bookmarkList.some(s=>s.text===text)){ alert('Already bookmarked'); return; } bookmarkList.push({title:title.slice(0,60),text,time:Date.now(),userId}); localStorage.setItem('st_bookmarks',JSON.stringify(bookmarkList)); updateCounts(); alert('🔖 Bookmarked!'); }
function openAccount(){
  let card=document.getElementById('accountCard');
  if(currentUser){ card.innerHTML=`<h3>👤 My Account</h3><div style="text-align:center"><div class="avatar" style="width:60px;height:60px;font-size:24px;margin:0 auto">${currentUser.name[0].toUpperCase()}</div><p style="font-weight:700;margin-top:8px">${currentUser.name}</p><p style="color:#666;font-size:13px">${currentUser.email}</p><p style="font-size:12px;color:#666;margin-top:8px">User ID: ${userId.slice(0,12)} • Chats: ${allChats.length} • Saved: ${savedList.length}</p><p style="font-size:12px;color:#666">Your chats are stored on this device for you, with or without account.</p></div><button onclick="editAccount()">✏️ Edit Profile</button><button onclick="logoutAccount()" style="background:#FF3B30!important">🚪 Log Out</button><button onclick="closeModals()" style="background:#E9EEF3!important;color:#1A1A1A!important">Close</button>`; }
  else { card.innerHTML=`<h3>👤 Create Account</h3><p style="font-size:13px;color:#666">Save your chats and profile on this device. Your chats already save even without account.</p><input id="accName" placeholder="Your Name" style="width:100%;padding:12px;border:1px solid #ddd;border-radius:12px;margin:8px 0;outline:none"><input id="accEmail" placeholder="Your Email" style="width:100%;padding:12px;border:1px solid #ddd;border-radius:12px;margin:4px 0;outline:none"><button onclick="saveAccount()">Create Account</button><button onclick="closeModals()" style="background:#E9EEF3!important;color:#1A1A1A!important">Cancel</button>`; }
  document.getElementById('accountModal').classList.add('open');
}
function saveAccount(){ let n=document.getElementById('accName').value.trim(); let e=document.getElementById('accEmail').value.trim(); if(!n||!e){ alert('Enter Name and Email'); return; } currentUser={name:n,email:e}; localStorage.setItem('st_user',JSON.stringify(currentUser)); document.getElementById('userName').textContent=n; document.getElementById('userEmail').textContent=e; document.getElementById('avatar').textContent=n[0].toUpperCase(); closeModals(); alert('Welcome '+n); }
function editAccount(){ currentUser=null; localStorage.removeItem('st_user'); document.getElementById('userName').textContent='Guest User'; document.getElementById('userEmail').textContent='Tap to create account'; document.getElementById('avatar').textContent='G'; openAccount(); }
function logoutAccount(){ if(!confirm('Log out? Your chats stay on device.')) return; currentUser=null; localStorage.removeItem('st_user'); document.getElementById('userName').textContent='Guest User'; document.getElementById('userEmail').textContent='Tap to create account'; document.getElementById('avatar').textContent='G'; closeModals(); }
function toggleTheme(){ let dark=document.body.classList.toggle('dark'); localStorage.setItem('st_theme',dark?'dark':'light'); }
function toggleReadAloud(){ readAloudOn=!readAloudOn; localStorage.setItem('st_read',readAloudOn?'1':'0'); updateReadBtn(); if(!readAloudOn && 'speechSynthesis' in window) speechSynthesis.cancel(); }
function toggleUpload(){ let m=document.getElementById('uploadMenu'); m.style.display=m.style.display==='block'?'none':'block'; }
function openFile(type){ document.getElementById('uploadMenu').style.display='none'; if(type==='file') document.getElementById('fileInput').click(); if(type==='photo') document.getElementById('photoInput').click(); if(type==='camera') document.getElementById('camInput').click(); }
function handleFile(el){ if(el.files[0]){ document.getElementById('input').value='Explain this file: '+el.files[0].name; autoGrow(); sendMsg(); } }
function autoGrow(){ let t=document.getElementById('input'); t.style.height='auto'; t.style.height=Math.min(t.scrollHeight,100)+'px'; }
function openTips(){ document.getElementById('tipsCard').innerHTML=`<h3>How to use SmartTech AI</h3><ul><li>Type or Speak: Ask anything, or tap mic.</li><li>Time: Ask What is time? / What is date today? / What day is today?</li><li>Weather: Ask Weather in Nambale? / Will it rain today?</li><li>Scan: Tap camera to scan homework.</li><li>Create: Type Create image of... or Create Word / PDF / PPT / Excel...</li><li>History: All chats save for you, guest or account.</li><li>Flow: Chat continues until you tap New Chat.</li><li>Examples: Type give examples to get examples.</li></ul><button onclick="closeModals()">Got it</button>`; document.getElementById('tipsModal').classList.add('open'); }
function openWhatsNew(){ document.getElementById('tipsCard').innerHTML=`<h3>What's New - v17</h3><ul><li>Very Fast: Groq first, 8s timeout, race mode.</li><li>Real Time, Date, Day from your location.</li><li>Real Weather forecast for Nambale and anywhere.</li><li>Storage for everyone: Guest + Account, Export / Import.</li><li>Follow your instruction exactly: Define, State, Explain, 10 points in Roman.</li></ul><button onclick="closeModals()">Close</button>`; document.getElementById('tipsModal').classList.add('open'); }
async function openLens(){ document.getElementById('lensModal').classList.add('open'); try{ lensStream = await navigator.mediaDevices.getUserMedia({video:{facingMode: usingFront?'user':'environment'}}); document.getElementById('lensVideo').srcObject = lensStream; }catch(e){ alert('Please allow camera permission.'); closeLens(); } }
function closeLens(){ document.getElementById('lensModal').classList.remove('open'); if(lensStream){ lensStream.getTracks().forEach(t=>t.stop()); lensStream=null; } }
async function switchCam(){ usingFront=!usingFront; if(lensStream) lensStream.getTracks().forEach(t=>t.stop()); lensStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:usingFront?'user':'environment'}}); document.getElementById('lensVideo').srcObject=lensStream; }
function setLensMode(btn,m){ lensMode=m; document.querySelectorAll('.lens-modes button').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); }
function captureLens(){ let v=document.getElementById('lensVideo'); let c=document.createElement('canvas'); c.width=v.videoWidth; c.height=v.videoHeight; c.getContext('2d').drawImage(v,0,0); document.getElementById('lensImg').src=c.toDataURL('image/png'); closeLens(); document.getElementById('lensResult').classList.add('open'); }
function closeLensResult(){ document.getElementById('lensResult').classList.remove('open'); }
function askAboutScan(q){ closeLensResult(); document.getElementById('input').value='['+lensMode+'] '+q+' - I scanned an image, explain it'; autoGrow(); sendMsg(); }
function toggleMic(){ if(micOn) stopMic(); else startMic(); }
function startMic(){ if(!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)){ alert('Voice typing needs Chrome.'); return; } micOn=true; micBaseText=document.getElementById('input').value; document.getElementById('micBtn').classList.add('recording'); document.getElementById('voiceBar').classList.add('show'); let Rec=window.SpeechRecognition||window.webkitSpeechRecognition; recog=new Rec(); recog.lang = currentLang==='sw'?'sw-KE':currentLang==='fr'?'fr-FR':currentLang==='ln'?'ln-CD':'en-US'; recog.continuous=true; recog.interimResults=true; recog.onresult=e=>{ let spoken=''; for(let i=0;i<e.results.length;i++) spoken+=e.results[i][0].transcript; document.getElementById('input').value=(micBaseText?micBaseText+' ':'')+spoken; autoGrow(); }; recog.onend=()=>{ if(micOn){ try{recog.start()}catch(err){} } }; recog.start(); }
function stopMic(){ micOn=false; document.getElementById('micBtn').classList.remove('recording'); document.getElementById('voiceBar').classList.remove('show'); if(recog){ try{recog.stop()}catch(e){} recog=null; } document.getElementById('input').focus(); }
function escapeHtml(s){ return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function cleanStars(t){ return t.replace(/\*\*/g,'').replace(/__/g,'').replace(/^#{1,4}\s*/gm,'').replace(/(^|\n)#\s*/g,'$1').replace(/\*/g,'').trim(); }
function romanToInt(r){ let map={I:1,V:5,X:10,L:50,C:100,D:500,M:1000}; let total=0,prev=0; for(let i=r.length-1;i>=0;i--){ let v=map[r[i]]||0; if(v<prev) total-=v; else total+=v; prev=v; } return total; }
function formatAnswer(raw){
  let t = escapeHtml(cleanStars(raw));
  let paras = t.split(/\n\s*\n/);
  let html = paras.map(p=>{ p=p.trim(); if(!p) return ''; if(/^\d+\.\s/.test(p)){ let items=p.split(/\n/).map(line=>{ let m=line.match(/^\d+\.\s*(.*)/); return m?'<li>'+m[1]+'</li>':line; }).join(''); return '<ol>'+items+'</ol>'; } if(/^[IVX]+\.\s/.test(p)){ let items=p.split(/\n/).map(line=>{ let m=line.match(/^([IVX]+)\.\s*(.*)/); return m?'<li value="'+romanToInt(m[1])+'"><b>'+m[1]+'.</b> '+m[2]+'</li>':line; }).join(''); return '<ol style="list-style-type:upper-roman">'+items+'</ol>'; } if(p.startsWith('• ') || p.startsWith('- ')){ let items=p.split(/\n/).map(line=>'<li>'+line.replace(/^[•\-]\s*/,'')+'</li>').join(''); return '<ul>'+items+'</ul>'; } return '<p>'+p.replace(/\n/g,'<br>')+'</p>'; }).join('');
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
    const res = await fetch('/api/chat', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ messages: chatHistory, lang: currentLang, lat: userLat, lon: userLon, timezone: userTz, userId }), signal: controller.signal });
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
