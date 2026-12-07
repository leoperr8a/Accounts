"use strict";
{
const Q=[{k:"Grow",v:"High",e:"High",a:"Proactive expansion"},{k:"Retain",v:"High",e:"Low",a:"Regular touchpoints"},{k:"Adopt",v:"Low",e:"High",a:"Guided onboarding"},{k:"At Risk",v:"Low",e:"Low",a:"Recover or let go"}];
const STATI=["Attivo","In valutazione","In pausa","Chiuso"];
const BASE_OWNERS=["Luca C.","Luca G.","Leo P.","Mattia V.","Saul M.","TBD"];
const ROLE={admin:"Admin",editor:"Editor",viewer:"Viewer"};
const ND="Da definire";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const quad=a=>(Q.find(q=>q.v===a.value&&q.e===a.exp)||{}).k||"";
const act=k=>(Q.find(q=>q.k===k)||{}).a||"";
const cls=k=>"q-"+k.replace(/\s/g,"");
const tgt=a=>a.target||ND;
const fmtDate=t=>new Date(t).toLocaleString("it-IT",{dateStyle:"short",timeStyle:"short"});

let A=[],me=null,canWrite=false,editing=null,pickQ="",pickT="",fQ="",poll=null;
const st={q:"",owner:"",stato:"",target:""};

// ---------- API ----------
async function api(path,opts={}){
  const r=await fetch(path,{method:opts.method||"GET",headers:opts.body?{"Content-Type":"application/json"}:{},body:opts.body?JSON.stringify(opts.body):undefined,credentials:"same-origin"});
  let data={};try{data=await r.json()}catch{}
  if(r.status===401&&path!=="/api/login"){showLogin();throw Object.assign(new Error(data.error||"Sessione scaduta."),{status:401})}
  if(!r.ok)throw Object.assign(new Error(data.error||"Errore ("+r.status+")"),{status:r.status});
  return data;
}

// ---------- viste ----------
function showLogin(){
  me=null;clearInterval(poll);closeAll();
  $("appView").hidden=true;$("loginView").hidden=false;$("l_pass").value="";setTimeout(()=>$("l_user").focus(),30);
}
async function showApp(user){
  me=user;canWrite=user.role!=="viewer";
  $("loginView").hidden=true;$("appView").hidden=false;
  $("uName").textContent=user.name;$("uRole").textContent=ROLE[user.role]||user.role;
  $("usersBtn").hidden=user.role!=="admin";
  $("msg").textContent=canWrite?"":"Sola lettura: puoi consultare ma non modificare.";
  await load();
  clearInterval(poll);poll=setInterval(()=>{if(!document.hidden)load(true)},15000);
}
async function load(quiet){
  try{const d=await api("/api/accounts");A=d.accounts;render()}
  catch(e){if(!quiet&&e.status!==401)$("msg").textContent="Impossibile leggere i dati: "+e.message}
}

// ---------- rendering ----------
function owners(){const s=new Set(BASE_OWNERS);for(const a of A)for(const f of["prev","curr","future"])if(a[f])s.add(String(a[f]));return[...s].sort((x,y)=>x==="TBD"?1:y==="TBD"?-1:x.localeCompare(y))}
function live(){return A.filter(a=>a.stato!=="Chiuso")}
function render(){
  const L=live(),cnt=k=>L.filter(a=>quad(a)===k).length;
  const c=k=>{const q=Q.find(x=>x.k===k);return `<button type="button" class="cell ${cls(k)} ${fQ===k?"on":""}" data-q="${k}" aria-pressed="${fQ===k}"><span>${k}</span><b>${cnt(k)}</b><small>${q.a}</small></button>`};
  $("mx").innerHTML=`<div class="ax v">Expansion alta</div>${c("Adopt")}${c("Grow")}<div class="ax v">Expansion bassa</div>${c("At Risk")}${c("Retain")}<div></div><div class="ax">Value basso</div><div class="ax">Value alto</div>`;
  const tbd=L.filter(a=>a.future==="TBD").length,saul=L.filter(a=>quad(a)==="At Risk"&&a.prev==="Saul M.").length,closed=A.length-L.length;
  $("figs").innerHTML=`<div class="fg"><b>${L.length}</b><span>account attivi${closed?` · ${closed} chiusi`:""}</span></div>
  <div class="fg"><button type="button" data-f="tbd"><b>${tbd}</b><span>senza Future Owner (TBD)</span></button></div>
  <div class="fg"><b>${saul} di ${cnt("At Risk")}</b><span>At Risk ereditati da Saul M.</span></div>
  <div class="fg"><button type="button" data-f="tnd"><b>${L.filter(a=>!a.target).length}</b><span>con quadrante target da definire</span></button></div>`;
  const os=owners();
  $("fOwner").innerHTML=`<option value="">Tutti i future owner</option>`+os.map(o=>`<option ${st.owner===o?"selected":""}>${esc(o)}</option>`).join("");
  $("fQuad").innerHTML=`<option value="">Tutti i quadranti</option>`+["Grow","Retain","Adopt","At Risk"].map(k=>`<option ${fQ===k?"selected":""}>${k}</option>`).join("");
  $("fStato").innerHTML=`<option value="">Tutti gli stati</option>`+STATI.map(s=>`<option ${st.stato===s?"selected":""}>${s}</option>`).join("");
  $("fTarget").innerHTML=`<option value="">Tutti i target</option>`+[...Q.map(q=>q.k),ND].map(s=>`<option ${st.target===s?"selected":""}>${s}</option>`).join("");
  const t=st.q.toLowerCase();
  const rows=A.filter(a=>(!fQ||quad(a)===fQ)&&(!st.owner||a.future===st.owner)&&(!st.stato||a.stato===st.stato)&&(!st.target||tgt(a)===st.target)&&(!t||[a.name,a.sub,a.prev,a.curr,a.future,a.note].join(" ").toLowerCase().includes(t)))
    .sort((x,y)=>(x.n||999)-(y.n||999)||String(x.name).localeCompare(y.name));
  $("clr").hidden=!(fQ||st.owner||st.stato||st.target||st.q);
  $("tb").innerHTML=rows.length?rows.map(a=>{const k=quad(a);return `<tr tabindex="0" data-id="${esc(a.id)}" class="${a.stato==="Chiuso"?"closed":""}">
    <td class="sm c-n">${esc(a.n||"")}</td><td class="c-name"><span class="nm">${esc(a.name)}</span>${a.sub&&a.sub!=="-"&&a.sub!=="NA"?`<br><span class="sm">via ${esc(a.sub)}</span>`:""}</td>
    <td class="c-q">${k?`<span class="chip ${cls(k)}">${k}</span>`:""}</td><td class="sm c-act">${esc(act(k))}</td>
    <td class="c-t">${a.target&&Q.some(q=>q.k===a.target)?`<span class="chip ${cls(a.target)}">→ ${esc(a.target)}</span>`:`<span class="tgt">${ND}</span>`}</td>
    <td class="c-cur">${esc(a.curr)}</td><td class="c-fut">${a.future==="TBD"?`<span class="tbd">TBD</span>`:esc(a.future)}</td><td class="st c-st">${esc(a.stato||"Attivo")}</td></tr>`}).join("")
    :`<tr><td colspan="8" class="empty">${A.length?"Nessun account corrisponde ai filtri.":"Ancora nessun account."}</td></tr>`;
  $("addBtn").hidden=!canWrite;
}

// ---------- pannelli ----------
function openPanel(id){closeAll(true);$(id).classList.add("open");$(id).setAttribute("aria-hidden","false");document.body.classList.add("open")}
function closeAll(keepScrim){for(const d of document.querySelectorAll(".dr")){d.classList.remove("open");d.setAttribute("aria-hidden","true")}if(!keepScrim)document.body.classList.remove("open");editing=null}

function opt(sel,list,val){sel.innerHTML=list.map(o=>`<option ${o===val?"selected":""}>${esc(o)}</option>`).join("")}
function drawPickT(){$("pickT").innerHTML=["Adopt","Grow","At Risk","Retain"].map(k=>`<button type="button" class="${cls(k)} ${pickT===k?"on":""}" data-k="${k}" aria-pressed="${pickT===k}">${k}</button>`).join("")+`<button type="button" class="nd ${pickT===""?"on":""}" data-k="" aria-pressed="${pickT===""}">${ND}</button>`}
function drawPick(){$("pick").innerHTML=["Adopt","Grow","At Risk","Retain"].map(k=>{const q=Q.find(x=>x.k===k);return `<button type="button" class="${cls(k)} ${pickQ===k?"on":""}" data-k="${k}" aria-pressed="${pickQ===k}">${k}<small>Value ${q.v} · Exp. ${q.e}</small></button>`}).join("")}
async function drawHist(id){
  try{
    const {log}=await api(`/api/accounts/${encodeURIComponent(id)}/log`);
    if(!editing||editing.id!==id)return;
    $("hist").hidden=!log.length;
    $("histL").innerHTML=log.map(i=>`<li>${esc(fmtDate(i.at))} · ${esc(i.by)}: ${esc(i.msg)}</li>`).join("");
  }catch{}
}
function openDr(a){
  const x=a||{name:"",sub:"-",value:"High",exp:"High",prev:"TBD",curr:"TBD",future:"TBD",stato:"Attivo",note:""};
  openPanel("dr");editing=a||null;
  $("drT").textContent=a?"Modifica account":"Nuovo account";
  $("e_name").value=x.name||"";$("e_sub").value=x.sub||"";$("e_note").value=x.note||"";$("e_newOwner").value="";
  const os=owners();opt($("e_prev"),os,x.prev);opt($("e_curr"),os,x.curr);opt($("e_future"),os,x.future);opt($("e_stato"),STATI,x.stato||"Attivo");
  pickQ=quad(x);drawPick();pickT=Q.some(q=>q.k===x.target)?x.target:"";drawPickT();$("fmMsg").textContent="";
  for(const el of $("fm").elements)if(!el.hasAttribute("data-close"))el.disabled=!canWrite;
  if(!canWrite)$("fmMsg").textContent="Hai accesso in sola lettura: chiedi a un amministratore il ruolo Editor.";
  $("hist").hidden=true;if(a)drawHist(a.id);
  setTimeout(()=>$("e_name").focus(),60);
}
async function save(ev){
  ev.preventDefault();if(!canWrite)return;
  const name=$("e_name").value.trim();if(!name){$("fmMsg").textContent="Il nome del cliente è obbligatorio.";return}
  if(!pickQ){$("fmMsg").textContent="Scegli un quadrante.";return}
  const q=Q.find(x=>x.k===pickQ),no=$("e_newOwner").value.trim();
  const d={name,sub:$("e_sub").value.trim()||"-",value:q.v,exp:q.e,prev:$("e_prev").value,curr:$("e_curr").value,future:no||$("e_future").value,stato:$("e_stato").value,target:pickT,note:$("e_note").value.trim()};
  $("save").disabled=true;$("fmMsg").textContent="Salvataggio…";
  try{
    if(editing)await api(`/api/accounts/${encodeURIComponent(editing.id)}`,{method:"PUT",body:{...d,baseUpdatedAt:editing.updatedAt}});
    else await api("/api/accounts",{method:"POST",body:d});
    closeAll();await load();
  }catch(e){$("fmMsg").textContent=e.message;if(e.status===409)load(true)}
  finally{$("save").disabled=!canWrite}
}

function csv(){
  const h=["#","Cliente","Sub contractor","Value Realization","Expansion Potential","Account","Azione","Previous Account Owner","Current Account Owner","Future Account Owner (3 months)","Stato","Quadrante target","Note"];
  const c=v=>{v=String(v??"");return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const body=[...A].sort((x,y)=>(x.n||999)-(y.n||999)).map(a=>[a.n,a.name,a.sub,a.value,a.exp,quad(a),act(quad(a)),a.prev,a.curr,a.future,a.stato,tgt(a),a.note].map(c).join(";"));
  return [h.join(";"),...body].join("\n");
}

// ---------- utenti (admin) ----------
async function loadUsers(){
  try{
    const {users}=await api("/api/users");
    $("uList").innerHTML=users.map(u=>`<li data-uid="${u.id}"><span class="who"><b>${esc(u.name)}</b><br><span class="sm">${esc(u.username)}</span></span>
      <select data-act="role" aria-label="Ruolo di ${esc(u.username)}">${Object.keys(ROLE).map(r=>`<option value="${r}" ${u.role===r?"selected":""}>${ROLE[r]}</option>`).join("")}</select>
      <button class="btn sm2" type="button" data-act="pw">Reimposta password</button>
      ${u.username.toLowerCase()===me.username.toLowerCase()?"":`<button class="btn sm2 danger" type="button" data-act="del">Elimina</button>`}</li>`).join("");
  }catch(e){$("uMsg").textContent=e.message}
}

// ---------- eventi ----------
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();$("loginMsg").textContent="";
  try{const {user}=await api("/api/login",{method:"POST",body:{username:$("l_user").value.trim(),password:$("l_pass").value}});await showApp(user)}
  catch(err){$("loginMsg").textContent=err.message}
});
$("logoutBtn").addEventListener("click",async()=>{try{await api("/api/logout",{method:"POST",body:{}})}catch{}showLogin()});
$("pwBtn").addEventListener("click",()=>{$("pwForm").reset();$("pwMsg").textContent="";openPanel("pwDr");setTimeout(()=>$("pw_cur").focus(),60)});
$("pwForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if($("pw_new").value!==$("pw_new2").value){$("pwMsg").textContent="Le due password non coincidono.";return}
  try{await api("/api/password",{method:"POST",body:{current:$("pw_cur").value,next:$("pw_new").value}});$("pwForm").reset();$("pwMsg").textContent="Password aggiornata."}
  catch(err){$("pwMsg").textContent=err.message}
});
$("usersBtn").addEventListener("click",()=>{$("uForm").reset();$("uMsg").textContent="";openPanel("usDr");loadUsers()});
$("uForm").addEventListener("submit",async e=>{
  e.preventDefault();
  try{await api("/api/users",{method:"POST",body:{username:$("u_user").value.trim(),name:$("u_name").value.trim(),password:$("u_pass").value,role:$("u_role").value}});
    $("uMsg").textContent=`Utente "${$("u_user").value.trim()}" creato. Comunicagli la password iniziale.`;$("uForm").reset();loadUsers()}
  catch(err){$("uMsg").textContent=err.message}
});
$("uList").addEventListener("change",async e=>{
  const li=e.target.closest("[data-uid]");if(!li||e.target.dataset.act!=="role")return;
  try{await api(`/api/users/${li.dataset.uid}`,{method:"PUT",body:{role:e.target.value}});$("uMsg").textContent="Ruolo aggiornato."}
  catch(err){$("uMsg").textContent=err.message;loadUsers()}
});
$("uList").addEventListener("click",async e=>{
  const b=e.target.closest("[data-act]");const li=e.target.closest("[data-uid]");if(!b||!li||b.tagName!=="BUTTON")return;
  const who=li.querySelector(".sm").textContent;
  try{
    if(b.dataset.act==="pw"){const p=prompt(`Nuova password per ${who} (almeno 8 caratteri):`);if(!p)return;await api(`/api/users/${li.dataset.uid}`,{method:"PUT",body:{password:p}});$("uMsg").textContent=`Password di ${who} reimpostata.`}
    if(b.dataset.act==="del"){if(!confirm(`Eliminare l'utente ${who}? Lo storico delle sue modifiche resta.`))return;await api(`/api/users/${li.dataset.uid}`,{method:"DELETE"});loadUsers()}
  }catch(err){$("uMsg").textContent=err.message}
});

$("mx").addEventListener("click",e=>{const b=e.target.closest("[data-q]");if(!b)return;fQ=fQ===b.dataset.q?"":b.dataset.q;render()});
$("figs").addEventListener("click",e=>{if(e.target.closest("[data-f=tbd]")){st.owner=st.owner==="TBD"?"":"TBD";render()}if(e.target.closest("[data-f=tnd]")){st.target=st.target===ND?"":ND;render()}});
$("fQuad").addEventListener("change",e=>{fQ=e.target.value;render()});
$("fTarget").addEventListener("change",e=>{st.target=e.target.value;render()});
$("fOwner").addEventListener("change",e=>{st.owner=e.target.value;render()});
$("fStato").addEventListener("change",e=>{st.stato=e.target.value;render()});
$("q").addEventListener("input",e=>{st.q=e.target.value;render()});
$("clr").addEventListener("click",()=>{fQ="";st.q="";st.owner="";st.stato="";st.target="";$("q").value="";render()});
$("pickT").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(b&&canWrite){pickT=b.dataset.k;drawPickT()}});
$("pick").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(b&&canWrite){pickQ=b.dataset.k;drawPick()}});
const openRow=tr=>{const a=A.find(x=>x.id===tr.dataset.id);if(a)openDr(a)};
$("tb").addEventListener("click",e=>{const tr=e.target.closest("tr[data-id]");if(tr)openRow(tr)});
$("tb").addEventListener("keydown",e=>{const tr=e.target.closest("tr[data-id]");if(tr&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openRow(tr)}});
$("addBtn").addEventListener("click",()=>openDr(null));
$("fm").addEventListener("submit",save);
document.addEventListener("click",e=>{if(e.target.closest("[data-close]"))closeAll()});
$("scrim").addEventListener("click",()=>closeAll());
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&document.body.classList.contains("open"))closeAll()});
$("csv").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(csv());$("csvMsg").textContent="Copiato: incollalo in Excel (separatore ;)."}catch{$("csvMsg").textContent="Copia non consentita dal browser."}});

// avvio: se la sessione è valida si entra direttamente
fetch("/api/me",{credentials:"same-origin"}).then(r=>r.ok?r.json():null).then(d=>d?showApp(d.user):showLogin()).catch(showLogin);
}
