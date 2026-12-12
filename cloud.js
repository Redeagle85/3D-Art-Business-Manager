const client=window.supabase?.createClient('https://cpuonnlocnsyvzyjnclk.supabase.co','sb_publishable_Ov99VcQqAcSf7-8sHZCK_Q_3PYjAoN6');
let workspaceId=null, user, busy=false, reader, cloudSpools=[], cloudCodes=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data};
const originalRender=baseRender, originalGo=baseGo;
const originalCard=stockCard;
stockCard=function(x){return originalCard(x).replace('</article>',page==='Filamenti'?` <button onclick="editFilament('${x.id}')">Modifica</button> <button onclick="personalQR('${x.id}')">QR personale</button></article>`:'</article>')};
function report(e){alert('Operazione non completata: '+e.message)}
async function load(){const [f,s,c,m,p]=await Promise.all(['filaments','spools','filament_codes','stock_movements','products'].map(t=>client.from(t).select('*').eq('user_id',workspaceId))).then(a=>a.map(check));cloudSpools=s;cloudCodes=c;db={stock:f.map(x=>({id:x.id,brand:x.brand,material:x.material,color:x.color,code:c.find(y=>y.filament_id===x.id)?.code||'',qty:s.filter(y=>y.filament_id===x.id&&y.status==='warehouse').length,min:x.minimum_stock,weight:x.nominal_g,cost:(s.find(y=>y.filament_id===x.id&&y.status==='warehouse')||s.find(y=>y.filament_id===x.id))?.purchase_price||0,photo:'',path:x.photo_path,archived:x.archived,temperature_notes:x.temperature_notes,nozzle_min:x.nozzle_min,nozzle_max:x.nozzle_max,bed_temp:x.bed_temp})),moves:m.map(x=>({date:new Date(x.created_at).toLocaleString('it-IT'),name:f.find(y=>y.id===s.find(z=>z.id===x.spool_id)?.filament_id)?.color||'Bobina',delta:x.new_status==='warehouse'?1:x.old_status==='warehouse'?-1:0})),products:p.map(x=>({...x,price:x.price_eur,cost:x.cost_eur})),orders:[]};await Promise.all(db.stock.filter(x=>x.path).map(async x=>{const r=await client.storage.from('filament-photos').createSignedUrl(x.path,3600);x.photo=r.data?.signedUrl||''}));}
async function action(fn){if(busy)return;busy=true;try{await fn();await load();render()}catch(e){report(e);try{await load();render()}catch{}}finally{busy=false}}
function authScreen(title, body){
 $('nav').hidden=true;
 $('main').innerHTML=`<section aria-labelledby="accessTitle"><h2 id="accessTitle">${title}</h2>${body}<p id="accessMessage" role="status" aria-live="polite"></p></section>`;
}
function authMessage(message){const el=$('accessMessage');if(el)el.textContent=message}
function bindAuthForm(id, fn){
 const form=$(id);
 form.onsubmit=async e=>{
  e.preventDefault();
  const submit=form.querySelector('button[type="submit"]');
  if(submit.disabled)return;
  submit.disabled=true;
  const values=Object.fromEntries(new FormData(form));
  authMessage('');
  try{await fn(values)}catch(e){if(form.isConnected)authMessage(e.message)}
  finally{submit.disabled=false}
 };
}
function login(message=''){
 authScreen('Accesso personale',`<form id="login">
 <label>Email<input name="email" type="email" autocomplete="username" required></label>
 <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
 <button type="submit">Accedi</button></form>
 <p><button id="openRegistration" type="button">Registrati</button></p>`);
 authMessage(message);
 $('openRegistration').onclick=registration;
 bindAuthForm('login',async ({email,password})=>{
  check(await client.auth.signInWithPassword({email:email.trim(),password}));
  await start();
 });
}
function registration(){
 authScreen('Registrazione collaboratori',`<p>Usa l’indirizzo email autorizzato dal titolare.</p>
 <form id="register">
 <label>Email<input name="email" type="email" autocomplete="username" required></label>
 <label>Password (almeno 12 caratteri)<input name="password" type="password" autocomplete="new-password" minlength="12" required></label>
 <label>Ripeti password<input name="repeat" type="password" autocomplete="new-password" minlength="12" required></label>
 <button type="submit">Registrati</button></form>
 <p><button id="backToLogin" type="button">Torna all’accesso</button></p>`);
 $('backToLogin').onclick=()=>login();
 bindAuthForm('register',async ({email,password,repeat})=>{
  if(password!==repeat)throw Error('Le password non coincidono.');
  const result=check(await client.auth.signUp({
   email:email.trim().toLowerCase(),password,
   options:{emailRedirectTo:location.origin+location.pathname}
  }));
  if(result.session){
   await logout();
   return login('Registrazione non disponibile: contatta il titolare per la conferma email.');
  }
  login('Se l’indirizzo è autorizzato e non è già registrato, riceverai un’email di conferma. Poi torna qui per accedere.');
 });
}
function authRetry(message){
 authScreen('Accesso non disponibile','<p><button type="button" id="authRetry">Riprova</button> <button type="button" id="authExit">Esci</button></p>');
 authMessage(message);
 $('authRetry').onclick=start;
 $('authExit').onclick=logout;
}
function mfaSetup(){
 authScreen('Attiva la verifica in due passaggi',`<p>Configura un’app di autenticazione per proteggere il tuo accesso.</p>
 <p><button type="button" id="newFactor">Genera codice QR</button> <button type="button" id="authExit">Esci</button></p>`);
 $('authExit').onclick=logout;
 $('newFactor').onclick=async e=>{
  const button=e.currentTarget;
  button.disabled=true;
  try{
   const factors=check(await client.auth.mfa.listFactors());
   if(factors.totp.length)return mfaCode(factors.totp[0]);
   // Rimuove solo le configurazioni TOTP interrotte, mai i fattori verificati.
   for(const f of factors.all.filter(f=>f.factor_type==='totp'&&f.status==='unverified')){
    check(await client.auth.mfa.unenroll({factorId:f.id}));
   }
   const data=check(await client.auth.mfa.enroll({factorType:'totp',issuer:'3D Art Business Manager',friendlyName:'3D Art Manager'}));
   if(button.isConnected)mfaCode({id:data.id},data.totp);
  }catch(e){if(button.isConnected)authMessage(e.message)}
  finally{button.disabled=false}
 };
}
function mfaCode(factor, setup){
 authScreen(setup?'Configura il secondo fattore':'Verifica in due passaggi',
 `${setup?`<p>Inquadra il QR con l’app di autenticazione. Se sei sullo stesso telefono, copia la chiave e inseriscila nell’app.</p>
 <img id="factorQR" alt="Codice QR per configurare il secondo fattore" style="width:180px;max-width:100%;height:auto;max-height:none;background:#fff">
 <p><label>Chiave manuale<input id="factorSecret" readonly autocomplete="off"></label> <button id="copyFactorSecret" type="button">Copia chiave</button></p>`:
 '<p>Apri l’app di autenticazione e inserisci il codice a 6 cifre.</p>'}
 <form id="verifyFactor"><label>Codice a 6 cifre<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
 <button type="submit">Verifica</button></form>
 <p><button type="button" id="authExit">Esci</button></p>`);
 if(setup){
  const qr=typeof setup.qr_code==='string'&&setup.qr_code.match(/^data:image\/svg\+xml(?:;utf-8|;charset=utf-8)?,([\s\S]+)$/i);
  if(qr) $('factorQR').src='data:image/svg+xml;charset=utf-8,'+(qr[1].trimStart().startsWith('<')?encodeURIComponent(qr[1]):qr[1]);
  else $('factorQR').hidden=true;
  $('factorSecret').value=setup.secret;
  $('copyFactorSecret').onclick=async ()=>{
   try{await navigator.clipboard.writeText(setup.secret);authMessage('Chiave copiata. Incollala nell’app di autenticazione.')}
   catch{$('factorSecret').select();authMessage('Copia la chiave selezionata.')}
  };
 }
 $('authExit').onclick=logout;
 bindAuthForm('verifyFactor',async ({code})=>{
  const result=await client.auth.mfa.challengeAndVerify({factorId:factor.id,code});
  if(result.error)throw Error('Verifica non riuscita. Riprova con il codice più recente dell’app.');
  await start();
 });
}
let accessGeneration=0;
function clearAccess(){
 accessGeneration++;
 reader?.reset();
 user=null;workspaceId=null;selectedMaterial=null;
 db={stock:[],moves:[],orders:[],products:[]};
 cloudSpools=[];cloudCodes=[];finished=[];historyFinished=[];selectedFinished=null;
 $('nav').hidden=true;
}
async function start(){
 clearAccess();
 const generation=accessGeneration;
 if(!client)return authRetry('Libreria Supabase non disponibile. Controlla Internet.');
 authScreen('Accesso personale','<p>Verifica dell’accesso in corso…</p>');
 try{
  const {session}=check(await client.auth.getSession());
  if(generation!==accessGeneration)return;
  if(!session)return login();
  const verified=check(await client.auth.getUser()).user;
  const level=check(await client.auth.mfa.getAuthenticatorAssuranceLevel());
  if(generation!==accessGeneration)return;
  if(!verified || verified.id!==session.user?.id)throw Error('Sessione non valida.');
  if(level.currentLevel!=='aal2'||level.nextLevel!=='aal2'){
   const factors=check(await client.auth.mfa.listFactors()).totp;
   if(generation!==accessGeneration)return;
   return factors.length?mfaCode(factors[0]):mfaSetup();
  }
  user=verified;
  workspaceId=check(await client.rpc("manager_workspace"));
  if(!workspaceId)throw Error("Account non autorizzato al magazzino. Contatta il titolare.");
  await load();
  if(generation!==accessGeneration)return;
  $('nav').hidden=false;render();
 }catch(e){if(generation===accessGeneration){clearAccess();authRetry(e.message)}}
}
function go(p){selectedMaterial=null;reader?.reset();originalGo(p)}
function render(){if(!user)return login();originalRender();$('main').insertAdjacentHTML('afterbegin',`<p><small>Cloud · ${esc(user.email)} · ${user.id===workspaceId?"Titolare":"Collaboratore"}</small> <button onclick="logout()">Esci</button> <button onclick="action(async()=>{})">Aggiorna</button></p>`);if(page==='Filamenti'){$('stockForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),x=Object.fromEntries(f);if(!Number.isInteger(+x.qty)||!Number.isInteger(+x.min)||+x.weight<=0)return alert('Controlla quantità e peso');if(!x.code.trim())return alert('Inserisci un codice identificativo');if(cloudCodes.some(c=>c.code===x.code.trim()))return alert('Codice già registrato');action(async()=>{let id=crypto.randomUUID(),path=null;const file=f.get('photo');if(file.size){path=workspaceId+'/'+id+'-'+crypto.randomUUID();check(await client.storage.from('filament-photos').upload(path,file))}check(await client.from('filaments').insert({id,user_id:workspaceId,brand:x.brand,material:x.material,color:x.color,nominal_g:+x.weight,minimum_stock:+x.min,photo_path:path,...tempValues(x)}));check(await client.from('filament_codes').insert({user_id:workspaceId,filament_id:id,code:x.code.trim()}));if(+x.qty)check(await client.from('spools').insert(Array.from({length:+x.qty},()=>({user_id:workspaceId,filament_id:id,remaining_g:+x.weight,purchase_price:+x.cost,status:'warehouse'}))))})}}if(page==='Prodotti')$('productForm').onsubmit=e=>{e.preventDefault();const x=Object.fromEntries(new FormData(e.target));action(async()=>check(await client.from('products').insert({user_id:workspaceId,name:x.name,price_eur:+x.price,cost_eur:+x.cost})))};if(page==='Backup'){$('main').innerHTML='<h2>Backup cloud</h2><p>Esporta una copia dei dati caricati. Il ripristino automatico della versione locale non è ancora disponibile.</p><button onclick="backup()">Esporta JSON</button>'};if(page==='Vinted / Ordini'){$('main').innerHTML='<h2>Vinted / Ordini</h2><p>Integrazione cloud ordini non ancora attiva: occorre verificare lo schema completo e le API autorizzate Vinted. Non inserire credenziali Vinted.</p><a href="https://www.vinted.it/" target="_blank" rel="noopener">Apri Vinted</a>'};if(page==='Dashboard'){$('main').insertAdjacentHTML('beforeend','<p>Il conteggio ordini non è ancora collegato al cloud.</p>')}}
function move(id,d){const x=db.stock.find(x=>x.id===id);if(!x||!confirm((d<0?'Prelevare':'Caricare')+' una bobina '+x.brand+' '+x.color+'?'))return;action(async()=>{if(d>0)check(await client.from('spools').insert({user_id:workspaceId,filament_id:id,remaining_g:x.weight,purchase_price:x.cost,status:'warehouse'}));else{const s=cloudSpools.find(y=>y.filament_id===id&&y.status==='warehouse');if(!s)throw Error('Nessuna bobina disponibile');const rows=check(await client.from('spools').update({status:'in_use'}).eq('id',s.id).eq('user_id',workspaceId).eq('status','warehouse').select('id'));if(!rows.length)throw Error('Bobina già prelevata: riprova')}})}
function lookup(){onlineSeq++;onlineDraft=null;const c=$('code').value.trim(),sp=cloudSpools.find(x=>x.personal_code===c),id=sp?.filament_id||cloudCodes.find(x=>x.code===c)?.filament_id,x=db.stock.find(x=>x.id===id);$('match').innerHTML=x?stockCard(x):(c?'<p>Codice non registrato.</p><button onclick="registerScanned()">+ Registra nuovo filamento</button>'+onlineControls(c):'Inserisci un codice.');if(sp){$('match').innerHTML=`<article>${esc(x?.brand)} ${esc(x?.color)} · ${esc(sp.status)} ${sp.status==='warehouse'?'<button onclick="takeSpecific(\''+sp.id+'\')">Preleva questa bobina</button>':''}</article>`}}
function takeSpecific(id){if(!confirm('Prelevare questa bobina?'))return;action(async()=>{const r=check(await client.from('spools').update({status:'in_use'}).eq('id',id).eq('user_id',workspaceId).eq('status','warehouse').select('id'));if(!r.length)throw Error('Bobina non disponibile')})}
async function scan(){if(!window.ZXing)return $('scanStatus').textContent='Scanner non disponibile: inserisci il codice manualmente.';try{reader?.reset();reader=new ZXing.BrowserMultiFormatReader();$('video').classList.add('active');await reader.decodeFromVideoDevice(undefined,'video',(r)=>{if(r&&page==='Scanner'){reader.reset();$('video').classList.remove('active');$('code').value=r.getText();lookup()}})}catch(e){$('scanStatus').textContent=e.message}}
function candidate(x){return `<article>${x.photo?`<img src="${esc(x.photo)}" alt="">`:''}<h3>${esc(x.brand)} ${esc(x.material)} · ${esc(x.color)}</h3><button onclick="chooseFilament('${x.id}')">Seleziona filamento</button></article>`}
function chooseFilament(id){const x=db.stock.find(v=>v.id===id);if(!x||!$('match'))return;$('match').innerHTML=stockCard(x);$('match').scrollIntoView({block:'center',behavior:'smooth'})}
let ocrRun=0, ocrDraft=null;
const oNorm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9+]+/g,' ').trim();
function oHas(text,value){const a=oNorm(text),b=oNorm(value);return !!b&&(' '+a+' ').includes(' '+b+' ')}
function oDistance(a,b){let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]!==b[j-1]));row=next}return row[b.length]}
function oBrand(text,brand){if(oHas(text,brand))return 2;const b=oNorm(brand).replace(/ /g,''),w=oNorm(text).split(' ');if(b.length<5)return 0;for(let i=0;i<w.length;i++)for(let n=1;n<=3;n++){const a=w.slice(i,i+n).join('');const limit=b.length>=10?2:1;if(Math.abs(a.length-b.length)<=limit&&oDistance(a,b)<=limit)return 1}return 0}
const oColors={Black:['black','nero'],White:['white','bianco'],Blue:['blue','blu'],Red:['red','rosso'],Green:['green','verde'],Yellow:['yellow','giallo'],Grey:['grey','gray','grigio'],Orange:['orange','arancione'],Purple:['purple','viola'],Pink:['pink','rosa'],Brown:['brown','marrone'],Transparent:['transparent','clear','trasparente']};
function oColor(v){return Object.keys(oColors).find(k=>oColors[k].includes(oNorm(v)))||v}
function oExtractBase(raw){const brands=[...new Set([...db.stock.map(x=>x.brand),'Bambu Lab','SUNLU','Professional Lab','Smart Print','eSUN','Polymaker','Elegoo','Overture'])];const found=brands.filter(b=>oBrand(raw,b)===2);const materials=[...new Set([...db.stock.map(x=>x.material),'PLA Basic','PLA+','PETG','PLA','ABS','ASA','TPU','PA','PC'])].sort((a,b)=>b.length-a.length);const mat=materials.filter(m=>oHas(raw,m)).filter(m=>!materials.some(n=>n.length>m.length&&oHas(n,m)&&oHas(raw,n)));const colors=Object.keys(oColors).filter(k=>oColors[k].some(v=>oHas(raw,v)));const weight=raw.match(/(?:net\s*(?:weight|wt)|peso\s*(?:netto)?)[\s:]*([0-9]+(?:[.,][0-9]+)?)\s*(kg|g)\b/i)||raw.match(/\b(1(?:[.,]0)?|0[.,]5|1000|500|750|250)\s*(kg|g)\b/i);const temp=[...raw.matchAll(/\b(\d{2,3})\s*(?:[-–~]\s*(\d{2,3})\s*)?°\s*C\b/gi)].map(m=>m[0]);return {brand:found.length===1?found[0]:'',material:mat.length===1?mat[0]:'',color:colors.length===1?colors[0]:'',weight:weight?Number(weight[1].replace(',','.'))*(weight[2].toLowerCase()==='kg'?1000:1):'',temp:[...new Set(temp)].join(', ')}}
function oExtract(raw){
 const d=oExtractBase(raw), brands=[...new Set([...db.stock.map(x=>x.brand),'Professional Lab','Smart Print','Bambu Lab','SUNLU','eSUN','Polymaker','Elegoo','Overture'])];
 const exact=brands.filter(b=>oBrand(raw,b)===2), fuzzy=brands.filter(b=>oBrand(raw,b)===1);
 if(!d.brand&&exact.length===0&&fuzzy.length===1)d.brand=fuzzy[0];
 const clean=raw.replace(/\bP[E3]T[6G]\b/gi,'PETG').replace(/\bP\s+E\s+T\s+G\b/gi,'PETG');
 const strong=[...new Set((clean.match(/\b(?:PETG|PLA\+?|ABS|ASA|TPU)\b/gi)||[]).map(x=>x.toUpperCase()))];
 if(strong.length===1&&(!d.material||['PA','PC'].includes(d.material)))d.material=strong[0];
 // Temperature: accept OCR variants of degree signs, ranges and Celsius.
 const temps=[];for(const m of raw.matchAll(/\b(\d{2,3})\s*(?:°|º|˚)?\s*[-–—~]\s*(\d{2,3})\s*(?:°|º|˚|o|0)?\s*[Cc]?\b/g)){const a=+m[1],b=+m[2];if(a>=40&&b<=320&&b>=a&&b-a<=100)temps.push(`${a}–${b} °C`)}
 d.temp=[...new Set([...temps,...(d.temp?d.temp.split(', '):[])])].join(', ');
 return d;
}
function mergeOCR(readings){
 const ordered=[...readings].sort((a,b)=>(b.confidence||0)-(a.confidence||0));
 const ds=ordered.map(r=>oExtract(r.text));const out={};
 for(const k of ['brand','material','color','weight']){const votes=new Map();ds.forEach((d,i)=>{if(d[k]){const v=String(d[k]);const q=votes.get(v)||{value:d[k],score:0,count:0};q.score+=Math.max(1,ordered[i].confidence||0);q.count++;votes.set(v,q)}});const a=[...votes.values()].sort((a,b)=>b.count-a.count||b.score-a.score);out[k]=a.length===1||a[0]?.count>a[1]?.count?a[0]?.value||'':'';}
 out.temp=[...new Set(ds.flatMap(d=>d.temp?d.temp.split(', '):[]))].join(', ');return out;
}
function extractProduct(raw){const d=oExtract(raw);const lines=raw.split(/\n/).map(x=>x.trim()).filter(Boolean);const explicit=lines.filter(x=>/^(?:colou?r|colore)\s*[:=]/i.test(x));const title=lines[0]||'';const relevant=explicit.length?explicit.join(' '):title.length<=180&&/\b(?:PETG|PLA|ABS|ASA|TPU|filamento|filament)\b/i.test(title)&&!/[()]/.test(title)?title:'';const colors=Object.keys(oColors).filter(k=>oColors[k].some(v=>oHas(relevant,v)));d.color=colors.length===1?colors[0]:'';return d;}
async function importProductURL(){const target=$('onlineResult'),code=$('code')?.value.trim(),input=$('productURL');let url;try{url=new URL(input.value);if(url.protocol!=='https:'||url.username||url.password)throw Error();}catch{return alert('Inserisci un indirizzo HTTPS valido');}const seq=++onlineSeq;onlineDraft=null;target.textContent='Lettura scheda pubblica…';const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);try{const r=await fetch(url.href,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('HTTP '+r.status);const doc=new DOMParser().parseFromString(await r.text(),'text/html');const products=[];function visit(x){if(!x||typeof x!=='object')return;if(Array.isArray(x))return x.forEach(visit);if([x['@type']].flat().includes('Product'))products.push(x);if(x['@graph'])visit(x['@graph']);}for(const tag of doc.querySelectorAll('script[type="application/ld+json"]'))try{visit(JSON.parse(tag.textContent))}catch{}const p=products.find(x=>[x.gtin,x.gtin13,x.gtin14,x.gtin12,x.gtin8,x.sku].some(v=>String(v||'')===code))||(products.length===1?products[0]:null);if(!p)throw Error('Scheda prodotto strutturata non trovata');if(seq!==onlineSeq||!target.isConnected||$('code')?.value.trim()!==code)return;const brand=typeof p.brand==='string'?p.brand:p.brand?.name;const raw=[p.name,brand,p.color?'Colore: '+p.color:'',p.description].filter(Boolean).join('\n');const d=extractProduct(raw);if(brand)d.brand=brand;onlineDraft={...d,code};target.innerHTML='<article><h3>Dati dalla scheda web — verifica prodotto e variante</h3>'+[['Marca',d.brand],['Materiale',d.material],['Colore',d.color],['Peso g',d.weight],['Temperature',d.temp]].map(([k,v])=>`<p>${k}: ${esc(v||'Non determinato')}</p>`).join('')+'<button onclick="registerOnline()">Usa dati proposti</button> <button onclick="modifyProposal(&quot;online&quot;)">Modifica dati</button></article>';}catch(e){if(seq===onlineSeq&&target.isConnected)target.textContent='Lettura diretta non disponibile (sito, rete o CORS). Incolla titolo e descrizione della scheda.';}finally{clearTimeout(timer)}}
function validGTIN(c){if(!/^(?:\d{8}|\d{12,14})$/.test(c))return false;return [...c].reverse().reduce((s,n,i)=>s+Number(n)*(i%2?3:1),0)%10===0}
let onlineDraft=null, onlineSeq=0;
async function onlineLookup(){
 const code=$('code')?.value.trim(),target=$('onlineResult');if(!target||!code)return;const seq=++onlineSeq;onlineDraft=null;
 if(!validGTIN(code)){target.textContent='Codice non GTIN valido: usa ricerca web o importa il testo della scheda.';return}
 target.textContent='Ricerca nei cataloghi pubblici…';
 const sources=[['Open Products Facts','https://world.openproductsfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json?fields=code,product_name,brands,quantity'],['UPCitemdb','https://api.upcitemdb.com/prod/trial/lookup?upc='+encodeURIComponent(code)]];
 const results=await Promise.allSettled(sources.map(async ([name,url])=>{const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),12000);try{const r=await fetch(url,{signal:ctl.signal});if(!r.ok&&r.status!==404)throw Error('HTTP '+r.status);const j=await r.json();if(name==='Open Products Facts'){if(j.status!==1||!j.product)return null;const p=j.product;return {name,title:p.product_name,brand:p.brands,extra:p.quantity}}const p=j.items?.find(v=>[v.ean,v.upc,v.gtin].some(k=>k&&String(k).replace(/^0+/,'')===code.replace(/^0+/,'')));return p?{name,title:p.title,brand:p.brand,extra:p.description}:null}finally{clearTimeout(t)}}));
 if(seq!==onlineSeq||!target.isConnected||$('code')?.value.trim()!==code)return;
 const found=results.map(r=>r.status==='fulfilled'?r.value:null).filter(Boolean);if(!found.length){target.textContent='Nessun risultato utilizzabile. '+(results.some(r=>r.status==='rejected')?'Servizi non raggiungibili: '+results.map((r,i)=>r.status==='rejected'?sources[i][0]:'').filter(Boolean).join(', ')+'. ':'')+'Usa ricerca web e importa il testo della scheda.';return}
 const p=found[0],d=extractProduct([p.title,p.brand,p.extra].filter(Boolean).join('\n'));if(!d.brand&&p.brand&&!p.brand.includes(','))d.brand=p.brand;onlineDraft={...d,code};target.innerHTML=`<article><h3>Risultato esterno da verificare</h3>${found.map(v=>`<p>${esc(v.name)}: ${esc(v.title||'')} · ${esc(v.brand||'')}</p>`).join('')}<button onclick="registerOnline()">Usa dati proposti</button> <button onclick="modifyProposal(&quot;online&quot;)">Modifica dati</button></article>`;
}
function importWebText(){const code=$('code')?.value.trim(),raw=$('webProductText')?.value.trim();if(!raw)return alert('Incolla il testo della scheda prodotto');const d=extractProduct(raw);onlineDraft={...d,code};$('onlineResult').innerHTML=`<article><h3>Dati estratti dal testo incollato — verifica</h3>${[['Marca',d.brand],['Materiale',d.material],['Colore',d.color],['Peso g',d.weight],['Temperature',d.temp]].map(([k,v])=>`<p>${k}: ${esc(v||'Non determinato')}</p>`).join('')}<button onclick="registerOnline()">Usa dati proposti</button> <button onclick="modifyProposal(&quot;online&quot;)">Modifica dati</button></article>`;}
function registerOnline(){if(!onlineDraft||$('code')?.value.trim()!==onlineDraft.code)return;ocrDraft=onlineDraft;registerOCR()}
function onlineControls(c){return `<button onclick="onlineLookup()">Cerca codice online</button> <a target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${encodeURIComponent(c+' 3D filament')}">Cerca nei cataloghi web</a><details><summary>Importa informazioni dalla scheda web</summary><label>URL della scheda prodotto<input id="productURL" type="url" placeholder="https://…"></label><button onclick="importProductURL()">Leggi scheda online</button><label>Incolla titolo e descrizione del prodotto<textarea id="webProductText" rows="5"></textarea></label><button onclick="importWebText()">Estrai dati dal testo</button></details><div id="onlineResult" role="status"></div>`}
function oCrop(canvas,x,y,w,h){const c=document.createElement('canvas');c.width=Math.round(canvas.width*w);c.height=Math.round(canvas.height*h);c.getContext('2d').drawImage(canvas,canvas.width*x,canvas.height*y,canvas.width*w,canvas.height*h,0,0,c.width,c.height);return c}
function oRank(raw,d){return db.stock.map(x=>{const brand=oBrand(raw,x.brand),material=d.material&&oNorm(d.material)===oNorm(x.material),color=d.color&&oColor(d.color)===oColor(x.color),code=cloudCodes.some(c=>c.filament_id===x.id&&String(c.code).length>=5&&raw.includes(c.code));return {x,score:(code?12:0)+brand*2+(material?3:0)+(color?3:0),why:[code?'codice':'',brand?'marca':'',material?'materiale':'',color?'colore':''].filter(Boolean).join(', ')}}).filter(v=>v.score>=3).sort((a,b)=>b.score-a.score)}
async function photoScan(el){const file=el.files[0];if(!file)return;const run=++ocrRun;ocrDraft=null;const status=$('ocrStatus'),matches=$('ocrMatches'),img=$('preview');if(img.src.startsWith('blob:'))URL.revokeObjectURL(img.src);img.src=URL.createObjectURL(file);matches.innerHTML='';$('match').innerHTML='';status.textContent='Preparazione fotografia…';let worker;try{if(!window.Tesseract)throw Error('Motore OCR non disponibile');let pass=1;worker=await Tesseract.createWorker('eng+ita',1,{logger:m=>{if(run===ocrRun&&status.isConnected&&m.status==='recognizing text')status.textContent=`Lettura ${pass}/4 · ${Math.round(m.progress*100)}%`}});const canvas=await prepareOCR(file);await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});const a=(await worker.recognize(canvas)).data;if(run!==ocrRun||!status.isConnected)return;pass=2;const enhanced=document.createElement('canvas');enhanced.width=canvas.width;enhanced.height=canvas.height;const ctx=enhanced.getContext('2d');ctx.drawImage(canvas,0,0);const im=ctx.getImageData(0,0,enhanced.width,enhanced.height),src=new Uint8ClampedArray(im.data),stride=enhanced.width*4;for(let y=1;y<enhanced.height-1;y++)for(let x=1;x<enhanced.width-1;x++){const i=y*stride+x*4,g=Math.max(0,Math.min(255,5*src[i]-src[i-4]-src[i+4]-src[i-stride]-src[i+stride]));im.data[i]=im.data[i+1]=im.data[i+2]=g}ctx.putImageData(im,0,0);await worker.setParameters({tessedit_pageseg_mode:'6'});const b=(await worker.recognize(enhanced)).data;if(run!==ocrRun||!status.isConnected)return;const best=(a.confidence||0)>=(b.confidence||0)?a:b,other=best===a?b:a;pass=3;await worker.setParameters({tessedit_pageseg_mode:'11'});const center=(await worker.recognize(oCrop(canvas,.04,.22,.92,.53))).data;if(run!==ocrRun||!status.isConnected)return;pass=4;const upper=(await worker.recognize(oCrop(canvas,.04,.20,.92,.34))).data;if(run!==ocrRun||!status.isConnected)return;const raw=best.text.trim(),combined=[raw,other.text,center.text,upper.text].join('\n'),d=mergeOCR([a,b,center,upper]);const ranked=oRank(combined,d);const hints=ranked.filter(v=>v.score>=6);ocrDraft=d;status.textContent='Lettura completata · affidabilità motore '+Math.round(Math.max(...[a,b,center,upper].map(r=>r.confidence||0)))+'% (non indica certezza del filamento).';matches.innerHTML=`<article><h3>Dati rilevati — da verificare</h3>${[['Marca',d.brand],['Materiale',d.material],['Colore',d.color],['Peso g',d.weight],['Temperature rilevate',d.temp]].map(([k,v])=>`<p>${k}: ${esc(v||'Non determinato')}</p>`).join('')}${!d.brand&&hints.length===1?`<p>Marca suggerita dal catalogo (non verificata): ${esc(hints[0].x.brand)}</p><button onclick="chooseFilament('${hints[0].x.id}')">Verifica filamento esistente</button>`:''}<details><summary>Testo OCR originale (4 letture)</summary><pre style="white-space:pre-wrap">${esc(combined)}</pre></details><button onclick="registerOCR()">+ Nuovo filamento dai dati rilevati</button> <button onclick="modifyProposal(&quot;ocr&quot;)">Modifica dati</button></article>`+(ranked.length?'<h3>Possibili corrispondenze — conferma manualmente</h3>'+ranked.slice(0,5).map(v=>`<p>Indizi: ${esc(v.why)}</p>`+candidate(v.x)).join(''):'<p>Nessuna corrispondenza affidabile. Usa il catalogo manuale.</p>')}catch(e){if(run===ocrRun&&status.isConnected)status.textContent='OCR non riuscito: '+e.message+'. Usa il catalogo manuale.'}finally{if(worker)await worker.terminate().catch(()=>{})}}
function registerOCR(){if(!ocrDraft)return;const d=ocrDraft;go('Filamenti');newFilament();const f=$('stockForm').elements;for(const k of ['brand','material','color','weight'])if(d[k])f[k].value=d[k];if(!d.weight)f.weight.value='';f.code.value=d.code||'';f.cost.value='';f.temperature_notes.value=d.temp||'';alert('Verifica tutti i dati, inserisci il codice e il prezzo. Conferma manualmente quali temperature appartengono a ugello e piano.');}
async function personalQR(id){if(busy)return;const x=db.stock.find(v=>v.id===id);if(!x)return;const code='3DART-'+id;busy=true;try{if(!window.qrcode)throw Error('Libreria QR non disponibile');const existing=cloudCodes.find(c=>c.code===code);if(existing&&existing.filament_id!==id)throw Error('Codice già utilizzato');if(!existing){check(await client.from('filament_codes').insert({user_id:workspaceId,filament_id:id,code}));await load()}$('qrPanel')?.remove();const qr=qrcode(0,'M');qr.addData(code);qr.make();$('stockList').insertAdjacentHTML('beforebegin',`<section id="qrPanel"><h3>${esc(x.brand)} ${esc(x.material)} · ${esc(x.color)}</h3><p>QR personale della tipologia (riutilizzabile)</p><canvas id="qrCanvas"></canvas><p>${esc(code)}</p><button onclick="window.print()">Stampa etichetta</button> <button onclick="downloadQR()">Scarica PNG</button> <button onclick="$('qrPanel').remove()">Chiudi</button></section>`);const canvas=$('qrCanvas'),n=qr.getModuleCount(),scale=8;canvas.width=canvas.height=(n+8)*scale;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='black';for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr.isDark(r,c))ctx.fillRect((c+4)*scale,(r+4)*scale,scale,scale);$('qrPanel').scrollIntoView()}catch(e){report(e)}finally{busy=false}}
function downloadQR(){const a=document.createElement('a');a.href=$('qrCanvas').toDataURL('image/png');a.download='3DART-QR.png';a.click()}
async function logout(){
 clearAccess();
 if(!client)return login();
 try{check(await client.auth.signOut({scope:'local'}));login()}
 catch{authRetry('Non è stato possibile chiudere la sessione. Riprova con «Esci».')}
}
function editFilament(id){
 if(busy)return;const x=db.stock.find(v=>v.id===id);if(!x)return;
 document.getElementById('editPanel')?.remove();
 const codes=cloudCodes.filter(c=>c.filament_id===id).map(c=>c.code);
 $('stockList').insertAdjacentHTML('beforebegin',`<section id="editPanel"><h3>Modifica filamento</h3><form id="editForm">${field('brand','Marca','text',x.brand)}${field('material','Materiale','text',x.material)}${field('color','Colore','text',x.color)}${field('min','Scorta minima','number',x.min)}${field('weight','Peso nominale g','number',x.weight)}${field('cost','Prezzo bobina €','number',x.cost)}${tempFields(x)}<label>Codice aggiuntivo (facoltativo)<input name="alias"></label><label>Nuova foto (facoltativa)<input name="photo" type="file" accept="image/*"></label><button>Salva modifiche</button><button type="button" onclick="$('editPanel').remove()">Annulla</button></form><p>Codici associati: ${esc(codes.join(', '))}</p><small>Il nuovo codice si aggiunge ai precedenti. Il prezzo aggiorna le bobine in magazzino; il peso residuo non cambia.</small></section>`);
 $('editPanel').scrollIntoView({block:'start'});
 $('editForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),v=Object.fromEntries(f),alias=v.alias.trim();
 if(!v.brand.trim()||!v.material.trim()||!v.color.trim()||!Number.isInteger(+v.min)||+v.min<0||!Number.isFinite(+v.cost)||+v.cost<0||!Number.isFinite(+v.weight)||+v.weight<=0)return alert('Controlla i valori');
 if(alias&&cloudCodes.some(c=>c.code===alias&&c.filament_id!==id))return alert('Codice già associato a un altro filamento');
 if(+v.cost!==Number(x.cost)&&!cloudSpools.some(z=>z.filament_id===id&&z.status==='warehouse'))return alert('Nessuna bobina in magazzino: prezzo non aggiornabile');
 if(+v.cost!==Number(x.cost)&&!confirm('Aggiornare il prezzo delle bobine attualmente in magazzino?'))return;
 action(async()=>{let path=x.path;const file=f.get('photo');if(file.size){path=workspaceId+'/'+id+'-'+crypto.randomUUID();check(await client.storage.from('filament-photos').upload(path,file))}
 const rows=check(await client.from('filaments').update({brand:v.brand.trim(),material:v.material.trim(),color:v.color.trim(),minimum_stock:+v.min,nominal_g:+v.weight,photo_path:path,...tempValues(v)}).eq('id',id).eq('user_id',workspaceId).select('id'));if(!rows.length)throw Error('Filamento non aggiornato');
 if(alias&&!cloudCodes.some(c=>c.code===alias&&c.filament_id===id))check(await client.from('filament_codes').insert({user_id:workspaceId,filament_id:id,code:alias}));
 if(+v.cost!==Number(x.cost)){if(!cloudSpools.some(z=>z.filament_id===id&&z.status==='warehouse'))throw Error('Nessuna bobina in magazzino: prezzo non aggiornabile');check(await client.from('spools').update({purchase_price:+v.cost}).eq('user_id',workspaceId).eq('filament_id',id).eq('status','warehouse'))}
 });};
}
function deleteFilament(id){const x=db.stock.find(v=>v.id===id);if(!x||busy)return;if(cloudSpools.some(z=>z.filament_id===id))return alert('Eliminazione bloccata: esistono bobine associate, anche fuori magazzino. Lo storico viene preservato.');if(!confirm('Eliminare la tipologia '+x.brand+' '+x.color+'?'))return;action(async()=>{const linked=check(await client.from('spools').select('id').eq('user_id',workspaceId).eq('filament_id',id).limit(1));if(linked.length)throw Error('Esistono bobine associate');const rows=check(await client.from('filaments').delete().eq('user_id',workspaceId).eq('id',id).select('id'));if(!rows.length)throw Error('Eliminazione non consentita');});}
async function prepareOCR(file){const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();const scale=Math.min(2,2200/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,canvas.width,canvas.height);const data=ctx.getImageData(0,0,canvas.width,canvas.height);const hist=new Uint32Array(256);for(let i=0;i<data.data.length;i+=4){const g=Math.round(.299*data.data[i]+.587*data.data[i+1]+.114*data.data[i+2]);data.data[i]=data.data[i+1]=data.data[i+2]=g;hist[g]++}let lo=0,hi=255,n=0;const cut=canvas.width*canvas.height*.02;while(lo<255&&(n+=hist[lo])<cut)lo++;n=0;while(hi>lo&&(n+=hist[hi])<cut)hi--;if(hi-lo>20){for(let i=0;i<data.data.length;i+=4){const g=Math.max(0,Math.min(255,(data.data[i]-lo)*255/(hi-lo)));data.data[i]=data.data[i+1]=data.data[i+2]=g}}ctx.putImageData(data,0,0);return canvas}finally{URL.revokeObjectURL(url)}}
function newFilament(code=''){const panel=$('newPanel'),form=$('stockForm');panel.hidden=false;if(code)form.elements.code.value=code;panel.scrollIntoView({block:'start'});form.elements.brand.focus()}
function cancelNew(){$('stockForm').reset();$('newPanel').hidden=true}
function registerScanned(){const code=$('code').value.trim();if(!code)return;go('Filamenti');newFilament(code)}
function modifyProposal(source){const d=source==='online'?onlineDraft:ocrDraft;if(!d)return;const target=$(source==='online'?'onlineResult':'ocrMatches');$('proposalEdit')?.remove();(target.querySelector('button[onclick^="modifyProposal"]')?.parentElement||target).insertAdjacentHTML('beforeend',`<form id="proposalEdit"><h3>Modifica dati</h3>${['brand','material','color','weight','temp'].map((k,i)=>`<label>${['Marca','Materiale','Colore','Peso g','Temperature'][i]}<input name="${k}" value="${esc(d[k])}"></label>`).join('')}<button>Usa dati corretti</button><button type="button" onclick="$('proposalEdit').remove()">Annulla</button></form>`);$('proposalEdit').scrollIntoView({block:'nearest'});$('proposalEdit').onsubmit=e=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.target));if(v.weight&&(!Number.isFinite(+v.weight)||+v.weight<=0))return alert('Peso non valido');ocrDraft={...d,...v};registerOCR()};}
let finished=[],historyFinished=[],finishedError='',selectedFinished=null;
const oldLoad209=load,oldRender209=render,oldLookup209=lookup;
load=async function(){await oldLoad209();finished=[];historyFinished=[];finishedError='';try{finished=check(await client.from('finished_products').select('*').eq('user_id',workspaceId));let offset=0;while(true){const rows=check(await client.from('finished_movements').select('*').eq('user_id',workspaceId).order('created_at',{ascending:false}).order('id').range(offset,offset+499));historyFinished.push(...rows);if(rows.length<500)break;offset+=500}await Promise.all(finished.filter(p=>p.photo_path).map(async p=>{const r=await client.storage.from('filament-photos').createSignedUrl(p.photo_path,3600);p.photo=r.data?.signedUrl||''}));}catch(e){finishedError=e.message}};
pages.push('Magazzino prodotti','Statistiche vendite');$('nav').innerHTML=pages.map(p=>`<button onclick="go('${p}')">${p}</button>`).join('');
function finishedCard(p){return `<article>${p.photo?`<img src="${esc(p.photo)}" alt="">`:''}<h3>${esc(p.name)}</h3><p>${esc(p.description)}</p><p>Costo ${money(p.cost)} · Prezzo ${money(p.price)}</p><h2>${p.qty} disponibili</h2><button onclick="finishedMove('${p.id}','deposit')">Deposita</button> <button ${p.qty<1?'disabled':''} onclick="finishedMove('${p.id}','withdraw')">Preleva</button> <button ${p.qty<1?'disabled':''} onclick="saleForm('${p.id}')">Vendi</button> <button onclick="finishedQR('${p.id}')">QR personale</button>${user?.id===workspaceId&&isTestProduct(p)?` <button onclick="deleteTestProduct('${p.id}')">Elimina prodotto di prova</button>`:''}<div id="sale-${p.id}"></div></article>`}
render=function(){if(!user)return login();if(!['Magazzino prodotti','Statistiche vendite'].includes(page)){oldRender209();if(page==='Scanner'&&selectedFinished){const p=finished.find(x=>x.id===selectedFinished);if(p){$('code').value='3DART-PROD-'+p.id;$('match').innerHTML=finishedCard(p)}}return} $('main').innerHTML=`<h2>${page}</h2><button onclick="logout()">Esci</button> <button onclick="action(async()=>{})">Aggiorna</button>`;if(finishedError){$('main').insertAdjacentHTML('beforeend',`<p>Magazzino prodotti non disponibile. Verifica la migrazione upgrade-2.0.10.sql su Supabase e aggiorna. ${esc(finishedError)}</p>`);return}if(page==='Magazzino prodotti'){$('main').insertAdjacentHTML('beforeend',`<p>Valore al costo: ${money(finished.reduce((s,p)=>s+p.qty*p.cost,0))}</p><button onclick="$('finishedForm').hidden=false">+ Nuovo prodotto</button><form id="finishedForm" hidden>${field('name','Nome')}${field('description','Descrizione')}${field('cost','Costo unitario €','number',0)}${field('price','Prezzo unitario €','number',0)}<label>Foto<input type="file" name="photo" accept="image/*"></label><button>Salva prodotto</button><button type="button" onclick="$('finishedForm').hidden=true">Annulla</button></form><div id="finishedList">${finished.map(finishedCard).join('')}</div><h3>Ultimi movimenti</h3>${historyFinished.slice(0,30).map(m=>`<p>${esc(new Date(m.created_at).toLocaleString('it-IT'))} · ${esc(m.name)} · ${({deposit:'Deposito',withdraw:'Prelievo',sale:'Vendita'})[m.kind]} · ${m.quantity||1} pz</p>`).join('')}`);$('finishedForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);action(async()=>{const id=crypto.randomUUID();let path=null;const file=f.get('photo');if(file.size){path=workspaceId+'/'+id+'-'+crypto.randomUUID();check(await client.storage.from('filament-photos').upload(path,file))}check(await client.from('finished_products').insert({id,user_id:workspaceId,name:f.get('name').trim(),description:f.get('description'),cost:+f.get('cost'),price:+f.get('price'),photo_path:path}))})}}else{$('main').insertAdjacentHTML('beforeend',`<label>Periodo<select id="salesPeriod" onchange="salesStats()"><option value="month">Mese corrente</option><option value="year">Anno corrente</option></select></label><div id="salesStats"></div>`);salesStats()}};
function salesStats(){const now=new Date(),month=$('salesPeriod').value==='month',start=new Date(now.getFullYear(),month?now.getMonth():0,1),end=new Date(now.getFullYear(),month?now.getMonth()+1:12,1),rows=historyFinished.filter(m=>m.kind==='sale'&&new Date(m.created_at)>=start&&new Date(m.created_at)<end),sum=k=>rows.reduce((s,m)=>s+Number(m[k]),0),counts={};for(const m of rows)counts[m.name]=(counts[m.name]||0)+1;$('salesStats').innerHTML=`<article>Vendite: ${rows.length}<p>Ricavi: ${money(sum('revenue'))}</p><p>Costi: ${money(sum('cost'))}</p><p>Commissioni: ${money(sum('fees'))}</p><h3>Margine prima delle imposte: ${money(sum('revenue')-sum('cost')-sum('fees'))}</h3></article><h3>Prodotti più venduti</h3>${Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([n,q])=>`<p>${esc(n)} · ${q}</p>`).join('')}<h3>Storico vendite</h3>${rows.map(m=>`<p>${esc(m.name)} · ${esc(m.channel)} · ${money(m.revenue)} · Margine ${money(m.revenue-m.cost-m.fees)}</p>`).join('')}`}
function finishedMove(id,kind){const p=finished.find(x=>x.id===id);if(!p)return;const el=$('sale-'+id);el.innerHTML=`<form><label>Quantità<input name="qty" type="number" min="1" max="${kind==='withdraw'?Math.min(p.qty,10000):10000}" step="1" value="1" required></label><button>Conferma ${kind==='deposit'?'deposito':'prelievo'}</button><button type="button" onclick="$('sale-${id}').innerHTML=''">Annulla</button></form>`;el.querySelector('form').onsubmit=e=>{e.preventDefault();const n=Number(new FormData(e.target).get('qty'));if(!Number.isInteger(n)||n<1||n>10000||(kind==='withdraw'&&n>p.qty))return alert('Quantità non valida');action(async()=>check(await client.rpc('finished_bulk',{p_id:id,p_kind:kind,p_quantity:n})))}}
function saleForm(id){const p=finished.find(x=>x.id===id);if(!p)return;const el=$('sale-'+id);el.innerHTML=`<form>${field('revenue','Ricavo effettivo €','number',p.price)}${field('fees','Commissioni e altri costi €','number',0)}<label>Canale<select name="channel"><option>Etsy</option><option>Vinted</option><option>Diretta</option><option>Altro</option></select></label><button>Conferma vendita</button><button type="button" onclick="$('sale-${id}').innerHTML=''">Annulla</button></form>`;el.querySelector('form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);if(!confirm('Registrare vendita e scalare un prodotto?'))return;action(async()=>check(await client.rpc('finished_move',{p_id:id,p_kind:'sale',p_revenue:+f.get('revenue'),p_fees:+f.get('fees'),p_channel:f.get('channel')})))}}
function finishedQR(id){const p=finished.find(x=>x.id===id);if(!p)return;if(!window.qrcode)return alert('Libreria QR non disponibile');$('qrPanel')?.remove();const code='3DART-PROD-'+id,qr=qrcode(0,'M');qr.addData(code);qr.make();$('main').insertAdjacentHTML('beforeend',`<section id="qrPanel"><h3>${esc(p.name)}</h3><canvas id="qrCanvas"></canvas><p>${esc(code)}</p><button onclick="downloadQR()">Scarica PNG</button><button onclick="window.print()">Stampa</button><button onclick="$('qrPanel').remove()">Chiudi</button></section>`);const c=$('qrCanvas'),n=qr.getModuleCount();c.width=c.height=(n+8)*8;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';for(let r=0;r<n;r++)for(let j=0;j<n;j++)if(qr.isDark(r,j))ctx.fillRect((j+4)*8,(r+4)*8,8,8);$('qrPanel').scrollIntoView()}
lookup=function(){selectedFinished=null;const code=$('code').value.trim();if(code.startsWith('3DART-PROD-')){const p=finished.find(x=>'3DART-PROD-'+x.id===code);selectedFinished=p?.id||null;$('match').innerHTML=p?finishedCard(p):'<p>Prodotto non trovato o magazzino non disponibile.</p>';return}oldLookup209()};
function tempFields(x={}){return `<label>Temperature rilevate / note<input name="temperature_notes" value="${esc(x.temperature_notes||'')}"></label>${[['nozzle_min','Ugello minimo °C'],['nozzle_max','Ugello massimo °C'],['bed_temp','Piano °C']].map(([k,l])=>`<label>${l}<input name="${k}" type="number" min="0" max="500" step="1" value="${esc(x[k]??'')}"></label>`).join('')}`}
function tempValues(x){const v={temperature_notes:x.temperature_notes||null};for(const k of ['nozzle_min','nozzle_max','bed_temp']){v[k]=x[k]===''||x[k]==null?null:Number(x[k]);if(v[k]!==null&&(!Number.isFinite(v[k])||v[k]<0||v[k]>500))throw Error('Temperatura non valida')}if(v.nozzle_min!==null&&v.nozzle_max!==null&&v.nozzle_min>v.nozzle_max)throw Error('Intervallo ugello non valido');return v}
function materialCategory(m){const t=String(m||'').trim().toUpperCase();if(/^(PLA\s*(\+|PLUS)|PLA-PLUS)/.test(t))return 'PLA+';if(/(?:[- ](?:CF|GF)|CARBON|GLASS|LEGNO|WOOD)/.test(t))return t;for(const k of ['PETG','PLA','ABS','ASA','TPU','TPE','PCTG','PET','PC','PVA','HIPS','PP','PEEK','PEI','PPS','POM'])if(t.startsWith(k))return k;if(/^(PA(?:\d|\b)|NYLON)/.test(t))return 'PA / Nylon';return t||'Altro'}
let showArchived=false;
const card210=stockCard;stockCard=function(x){if(page!=='Filamenti')return x.archived?'<p>Filamento archiviato. Ripristinalo dalla sezione Filamenti.</p>':card210(x);if(x.archived)return `<article><h3>${esc(x.brand)} ${esc(x.material)} · ${esc(x.color)}</h3><p>${x.qty} disponibili · Archiviato</p><button onclick="archiveFilament('${x.id}',false)">Ripristina</button></article>`;return card210(x).replace('</article>',`<p>Ugello: ${esc(x.nozzle_min??'—')} / ${esc(x.nozzle_max??'—')} °C · Piano: ${esc(x.bed_temp??'—')} °C</p><p>${esc(x.temperature_notes||'')}</p><button onclick="archiveFilament('${x.id}',true)">Archivia</button>${user?.id===workspaceId?` <button onclick="deleteTestFilament('${x.id}')">Elimina definitivamente</button>`:''}</article>`)};
let selectedMaterial=null;
function selectMaterial(k){selectedMaterial=k;stockList()}
stockList=function(q=''){const groups=new Map();for(const x of db.stock.filter(x=>!!x.archived===showArchived&&[x.brand,x.material,x.color,x.code].join(' ').toLowerCase().includes(q.toLowerCase()))){const k=materialCategory(x.material);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}const el=$('stockList');if(selectedMaterial!==null){const rows=groups.get(selectedMaterial)||[];el.innerHTML=`<button id="backMaterials">← Torna alle categorie</button><h2>${esc(selectedMaterial)}</h2><p>${rows.reduce((n,x)=>n+x.qty,0)} bobine · ${money(cloudSpools.filter(z=>z.status==='warehouse'&&rows.some(x=>x.id===z.filament_id)).reduce((n,z)=>n+Number(z.purchase_price||0),0))}</p>${rows.map(stockCard).join('')||'<p>Nessun filamento.</p>'}`;$('backMaterials').onclick=()=>selectMaterial(null);return}el.replaceChildren();for(const k of [...groups.keys()].sort((a,b)=>a.localeCompare(b))){const btn=document.createElement('button');btn.textContent=k;btn.style.cssText='display:block;width:100%;margin:8px 0;color:#d9b85d;text-align:left';btn.onclick=()=>selectMaterial(k);el.append(btn)}if(!groups.size)el.textContent='Nessun filamento.'};
const render210=render;render=function(){render210();if(page==='Filamenti'&&$('stockForm')){$('stockForm').querySelector('button').insertAdjacentHTML('beforebegin',tempFields());$('stockList').insertAdjacentHTML('beforebegin',`<label><input type="checkbox" ${showArchived?'checked':''} onchange="showArchived=this.checked;selectedMaterial=null;stockList()"> Mostra archiviati</label>`);stockList()}};
function archiveFilament(id,archived){if(archived&&db.stock.find(x=>x.id===id)?.qty>0)return alert('Prima azzera la scorta oppure conserva il filamento attivo');if(!confirm(archived?'Archiviare senza cancellare lo storico?':'Ripristinare il filamento?'))return;action(async()=>check(await client.from('filaments').update({archived}).eq('id',id).eq('user_id',workspaceId).select('id')))}
function deleteTestFilament(id){const x=db.stock.find(x=>x.id===id);if(!x||user?.id!==workspaceId)return;const answer=prompt(`Eliminare definitivamente ${x.brand} ${x.material} ${x.color}? Verranno cancellate anche le bobine e i movimenti associati (${x.qty} disponibili). Se esistono acquisti o lavori collegati, l’operazione sarà bloccata. Scrivi ELIMINA`);if(answer?.trim().toLowerCase()!=='elimina')return;action(async()=>check(await client.rpc('manager_delete_filament',{p_id:id,p_confirm:answer}))) }
function isTestProduct(p){return ['deck box test','deck box dest test'].includes(p.name.trim().toLowerCase())&&p.description.trim().toLowerCase()==='prodotto di collaudo'}
function deleteTestProduct(id){if(prompt('Eliminare il prodotto di prova e tutti i suoi movimenti, inclusa la vendita? Scrivi ELIMINA TEST')?.trim().toUpperCase()!=='ELIMINA TEST')return;action(async()=>check(await client.rpc('delete_test_product',{p_id:id,p_confirm:'ELIMINA TEST'})))}
client?.auth.onAuthStateChange((event,session)=>{
 if(event==='SIGNED_OUT'){clearAccess();login()}
 if(event==='SIGNED_IN' && user && session?.user?.id!==user.id){
  clearAccess();authScreen('Accesso personale','<p>Sessione aggiornata. Verifica in corso…</p>');
  setTimeout(start,0);
 }
});
installCalculator();
start();
