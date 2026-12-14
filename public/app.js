"use strict";
{
const Q=[{k:"Grow",v:"High",e:"High",a:"Proactive expansion"},{k:"Retain",v:"High",e:"Low",a:"Regular touchpoints"},{k:"Adopt",v:"Low",e:"High",a:"Guided onboarding"},{k:"At Risk",v:"Low",e:"Low",a:"Recover or let go"}];
const STATI=["Attivo","In valutazione","In pausa","Chiuso"];
const BASE_OWNERS=["Luca C.","Luca G.","Leo P.","Mattia V.","Saul M.","TBD"];
const ND="Da definire";
const FASI=["Qualificato","Primo incontro","Proposta inviata","Negoziazione","Vinto","Perso"];
const APERTE=FASI.slice(0,4);
const PROB={"Qualificato":10,"Primo incontro":25,"Proposta inviata":50,"Negoziazione":75,"Vinto":100,"Perso":0};
const FONTI=["Evento","Referral","Inbound","Outbound","Sub contractor","Altro"];
const SUB={clienti:"Techstar · Value Realization × Expansion Potential",prospect:"Techstar · pipeline dei lead qualificati, non ancora clienti"};
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const quad=a=>(Q.find(q=>q.v===a.value&&q.e===a.exp)||{}).k||"";
const act=k=>(Q.find(q=>q.k===k)||{}).a||"";
const cls=k=>"q-"+k.replace(/\s/g,"");
const tgt=a=>a.target||ND;
const fmtK=v=>v==null||v===""?"":Number(v).toLocaleString("it-IT",{maximumFractionDigits:1});
const fmtDate=t=>new Date(t).toLocaleString("it-IT",{dateStyle:"short",timeStyle:"short"});

let A=[],P=[],editing=null,pEditing=null,pickQ="",pickT="",pickF="",fQ="",poll=null,tab="clienti";
const st={q:"",owner:"",stato:"",target:""};
const pst={q:"",fase:"open",owner:"",fonte:"",due:false};
const fcls=f=>"f-"+f.replace(/\s/g,"");
const isOpen=p=>APERTE.includes(p.fase);
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const fmtDay=s=>{if(!s)return"";const[y,m,d]=s.split("-");return `${d}/${m}/${y.slice(2)}`};
const probOf=p=>p.prob??PROB[p.fase]??0;
const weighted=p=>(Number(p.valore)||0)*probOf(p)/100;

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
  clearInterval(poll);closeAll();
  $("appView").hidden=true;$("loginView").hidden=false;$("l_pass").value="";setTimeout(()=>$("l_user").focus(),30);
}
async function showApp(){
  $("loginView").hidden=true;$("appView").hidden=false;$("msg").textContent="";
  await load();
  clearInterval(poll);poll=setInterval(()=>{if(!document.hidden)load(true)},15000);
}
async function load(quiet){
  try{const [a,p]=await Promise.all([api("/api/accounts"),api("/api/prospects")]);A=a.accounts;P=p.prospects;render()}
  catch(e){if(!quiet&&e.status!==401)$("msg").textContent="Impossibile leggere i dati: "+e.message}
}

// ---------- rendering ----------
function owners(){const s=new Set(BASE_OWNERS);for(const a of A)for(const f of["prev","curr","future"])if(a[f])s.add(String(a[f]));for(const p of P)if(p.owner)s.add(String(p.owner));return[...s].sort((x,y)=>x==="TBD"?1:y==="TBD"?-1:x.localeCompare(y))}
function live(){return A.filter(a=>a.stato!=="Chiuso")}
function render(){renderTabs();renderClienti();renderProspect()}
function renderTabs(){
  for(const b of document.querySelectorAll(".tabs [data-tab]")){const on=b.dataset.tab===tab;b.setAttribute("aria-selected",on);b.tabIndex=on?0:-1}
  $("vClienti").hidden=tab!=="clienti";$("vProspect").hidden=tab!=="prospect";
  $("nClienti").textContent=`(${live().length})`;$("nProspect").textContent=`(${P.filter(isOpen).length})`;
  $("sub").textContent=SUB[tab];$("addBtn").textContent=tab==="prospect"?"+ Nuovo prospect":"+ Nuovo account";
}
function renderClienti(){
  const L=live(),cnt=k=>L.filter(a=>quad(a)===k).length;
  const c=k=>{const q=Q.find(x=>x.k===k);return `<button type="button" class="cell ${cls(k)} ${fQ===k?"on":""}" data-q="${k}" aria-pressed="${fQ===k}"><span>${k}</span><b>${cnt(k)}</b><small>${q.a}</small></button>`};
  $("mx").innerHTML=`<div class="ax v">Expansion alta</div>${c("Adopt")}${c("Grow")}<div class="ax v">Expansion bassa</div>${c("At Risk")}${c("Retain")}<div></div><div class="ax">Value basso</div><div class="ax">Value alto</div>`;
  const tbd=L.filter(a=>a.future==="TBD").length,fcTot=A.reduce((s,a)=>s+(Number(a.forecast)||0),0),closed=A.length-L.length;
  $("figs").innerHTML=`<div class="fg"><b>${L.length}</b><span>account attivi${closed?` · ${closed} chiusi`:""}</span></div>
  <div class="fg"><button type="button" data-f="tbd"><b>${tbd}</b><span>senza Future Owner (TBD)</span></button></div>
  <div class="fg"><b>${fmtK(fcTot)} k€</b><span>forecast ricavi 2027 (totale)</span></div>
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
    <td class="c-cur">${esc(a.curr)}</td><td class="c-fut">${a.future==="TBD"?`<span class="tbd">TBD</span>`:esc(a.future)}</td><td class="st c-st">${esc(a.stato||"Attivo")}</td><td class="num c-fc">${a.forecast!=null?fmtK(a.forecast):`<span class="sm">—</span>`}</td></tr>`}).join("")
    :`<tr><td colspan="9" class="empty">${A.length?"Nessun account corrisponde ai filtri.":"Ancora nessun account."}</td></tr>`;
}

// ---------- finestra di conferma ----------
// Restituisce true solo se l'utente conferma. Il pulsante già selezionato è "Annulla":
// premere Invio o Esc per distrazione non elimina niente.
function confirmBox({title,html,ok,danger}){
  return new Promise(res=>{
    const d=$("cfm");$("cfmT").textContent=title;$("cfmX").innerHTML=html;
    $("cfmYes").textContent=ok;$("cfmYes").className="btn "+(danger?"danger solid":"pri");
    d.returnValue="";d.addEventListener("close",()=>res(d.returnValue==="yes"),{once:true});
    d.showModal();$("cfmNo").focus();
  });
}

// ---------- pannelli ----------
function openPanel(id){closeAll(true);$(id).classList.add("open");$(id).setAttribute("aria-hidden","false");document.body.classList.add("open")}
function closeAll(keepScrim){for(const d of document.querySelectorAll(".dr")){d.classList.remove("open");d.setAttribute("aria-hidden","true")}if(!keepScrim)document.body.classList.remove("open");editing=null;pEditing=null}

function opt(sel,list,val){sel.innerHTML=list.map(o=>`<option ${o===val?"selected":""}>${esc(o)}</option>`).join("")}
function drawPickT(){$("pickT").innerHTML=["Adopt","Grow","At Risk","Retain"].map(k=>`<button type="button" class="${cls(k)} ${pickT===k?"on":""}" data-k="${k}" aria-pressed="${pickT===k}">${k}</button>`).join("")+`<button type="button" class="nd ${pickT===""?"on":""}" data-k="" aria-pressed="${pickT===""}">${ND}</button>`}
function drawPick(){$("pick").innerHTML=["Adopt","Grow","At Risk","Retain"].map(k=>{const q=Q.find(x=>x.k===k);return `<button type="button" class="${cls(k)} ${pickQ===k?"on":""}" data-k="${k}" aria-pressed="${pickQ===k}">${k}<small>Value ${q.v} · Exp. ${q.e}</small></button>`}).join("")}
function openDr(a){
  const x=a||{name:"",sub:"-",value:"High",exp:"High",prev:"TBD",curr:"TBD",future:"TBD",stato:"Attivo",note:""};
  openPanel("dr");editing=a||null;
  $("drT").textContent=a?"Modifica account":"Nuovo account";
  $("e_name").value=x.name||"";$("e_sub").value=x.sub||"";$("e_note").value=x.note||"";$("e_fc").value=x.forecast??"";$("e_newOwner").value="";
  const os=owners();opt($("e_prev"),os,x.prev);opt($("e_curr"),os,x.curr);opt($("e_future"),os,x.future);opt($("e_stato"),STATI,x.stato||"Attivo");
  pickQ=quad(x);drawPick();pickT=Q.some(q=>q.k===x.target)?x.target:"";drawPickT();$("fmMsg").textContent="";
  $("lastMod").textContent=a&&a.updatedAt?"Ultima modifica: "+fmtDate(a.updatedAt):"";
  $("del").hidden=!a;
  setTimeout(()=>$("e_name").focus(),60);
}
async function save(ev){
  ev.preventDefault();
  const name=$("e_name").value.trim();if(!name){$("fmMsg").textContent="Il nome del cliente è obbligatorio.";return}
  if(!pickQ){$("fmMsg").textContent="Scegli un quadrante.";return}
  const q=Q.find(x=>x.k===pickQ),no=$("e_newOwner").value.trim(),fcRaw=$("e_fc").value.trim();
  if(fcRaw!==""&&!(Number(fcRaw)>=0)){$("fmMsg").textContent="Il forecast deve essere un numero in k€ (es. 120).";return}
  const d={name,sub:$("e_sub").value.trim()||"-",value:q.v,exp:q.e,prev:$("e_prev").value,curr:$("e_curr").value,future:no||$("e_future").value,stato:$("e_stato").value,target:pickT,note:$("e_note").value.trim(),forecast:fcRaw===""?null:Number(fcRaw)};
  $("save").disabled=true;$("fmMsg").textContent="Salvataggio…";
  try{
    if(editing)await api(`/api/accounts?id=${encodeURIComponent(editing.id)}`,{method:"PUT",body:{...d,baseUpdatedAt:editing.updatedAt}});
    else await api("/api/accounts",{method:"POST",body:d});
    closeAll();await load();
  }catch(e){$("fmMsg").textContent=e.message;if(e.status===409)load(true)}
  finally{$("save").disabled=false}
}

function csv(){
  const h=["#","Cliente","Sub contractor","Value Realization","Expansion Potential","Account","Azione","Previous Account Owner","Current Account Owner","Future Account Owner (3 months)","Stato","Quadrante target","Forecast ricavi 2027 (k€)","Note"];
  const c=v=>{v=typeof v==="number"?v.toLocaleString("it-IT",{useGrouping:false}):String(v??"");return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const body=[...A].sort((x,y)=>(x.n||999)-(y.n||999)).map(a=>[a.n,a.name,a.sub,a.value,a.exp,quad(a),act(quad(a)),a.prev,a.curr,a.future,a.stato,tgt(a),a.forecast,a.note].map(c).join(";"));
  return [h.join(";"),...body].join("\n");
}

// ---------- eventi ----------
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();$("loginMsg").textContent="";
  try{await api("/api/login",{method:"POST",body:{username:$("l_user").value.trim(),password:$("l_pass").value}});await showApp()}
  catch(err){$("loginMsg").textContent=err.message}
});
$("logoutBtn").addEventListener("click",async()=>{try{await api("/api/logout",{method:"POST",body:{}})}catch{}showLogin()});

$("mx").addEventListener("click",e=>{const b=e.target.closest("[data-q]");if(!b)return;fQ=fQ===b.dataset.q?"":b.dataset.q;render()});
$("figs").addEventListener("click",e=>{if(e.target.closest("[data-f=tbd]")){st.owner=st.owner==="TBD"?"":"TBD";render()}if(e.target.closest("[data-f=tnd]")){st.target=st.target===ND?"":ND;render()}});
$("fQuad").addEventListener("change",e=>{fQ=e.target.value;render()});
$("fTarget").addEventListener("change",e=>{st.target=e.target.value;render()});
$("fOwner").addEventListener("change",e=>{st.owner=e.target.value;render()});
$("fStato").addEventListener("change",e=>{st.stato=e.target.value;render()});
$("q").addEventListener("input",e=>{st.q=e.target.value;render()});
$("clr").addEventListener("click",()=>{fQ="";st.q="";st.owner="";st.stato="";st.target="";$("q").value="";render()});
$("pickT").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(b){pickT=b.dataset.k;drawPickT()}});
$("pick").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(b){pickQ=b.dataset.k;drawPick()}});
const openRow=tr=>{const a=A.find(x=>x.id===tr.dataset.id);if(a)openDr(a)};
$("tb").addEventListener("click",e=>{const tr=e.target.closest("tr[data-id]");if(tr)openRow(tr)});
$("tb").addEventListener("keydown",e=>{const tr=e.target.closest("tr[data-id]");if(tr&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openRow(tr)}});
$("addBtn").addEventListener("click",()=>tab==="prospect"?openPr(null):openDr(null));
$("fm").addEventListener("submit",save);
document.addEventListener("click",e=>{if(e.target.closest("[data-close]"))closeAll()});
$("scrim").addEventListener("click",()=>closeAll());
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&document.body.classList.contains("open")&&!$("cfm").open)closeAll()});
$("csv").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(csv());$("csvMsg").textContent="Copiato: incollalo in Excel (separatore ;)."}catch{$("csvMsg").textContent="Copia non consentita dal browser."}});

// ---------- prospect ----------
function renderProspect(){
  const O=P.filter(isOpen),t0=today();
  const tot=O.reduce((s,p)=>s+(Number(p.valore)||0),0),w=O.reduce((s,p)=>s+weighted(p),0);
  const due=O.filter(p=>p.nextDate&&p.nextDate<t0).length,noNext=O.filter(p=>!p.nextDate).length;
  const won=P.filter(p=>p.fase==="Vinto");
  $("pFigs").innerHTML=`<div class="fg"><b>${fmtK(tot)} k€</b><span>pipeline 2027 · ${O.length} prospect aperti</span></div>
  <div class="fg"><b>${fmtK(Math.round(w*10)/10)} k€</b><span>pipeline pesata (valore × probabilità)</span></div>
  <div class="fg"><button type="button" data-f="due"><b class="${due?"due":""}">${due}</b><span>prossime azioni scadute${noNext?` · ${noNext} senza data`:""}</span></button></div>
  <div class="fg"><b>${won.length}</b><span>vinti · ${fmtK(won.reduce((s,p)=>s+(Number(p.valore)||0),0))} k€</span></div>`;
  $("pPhases").innerHTML=FASI.map(f=>{const L=P.filter(p=>p.fase===f),v=L.reduce((s,p)=>s+(Number(p.valore)||0),0);
    return `<button type="button" class="${fcls(f)} ${pst.fase===f?"on":""}" data-fase="${f}" aria-pressed="${pst.fase===f}"><span>${f}</span><b>${L.length}</b><small>${fmtK(v)||0} k€</small></button>`}).join("");
  const os=owners();
  $("pFase").innerHTML=[["open","Aperti (pipeline)"],["","Tutte le fasi"],...FASI.map(f=>[f,f])].map(([v,l])=>`<option value="${v}" ${pst.fase===v?"selected":""}>${l}</option>`).join("");
  $("pOwner").innerHTML=`<option value="">Tutti gli owner</option>`+os.map(o=>`<option ${pst.owner===o?"selected":""}>${esc(o)}</option>`).join("");
  $("pFonte").innerHTML=`<option value="">Tutte le fonti</option>`+FONTI.map(f=>`<option ${pst.fonte===f?"selected":""}>${f}</option>`).join("");
  const t=pst.q.toLowerCase();
  const rows=P.filter(p=>(pst.fase==="open"?isOpen(p):!pst.fase||p.fase===pst.fase)&&(!pst.owner||p.owner===pst.owner)&&(!pst.fonte||p.fonte===pst.fonte)
      &&(!pst.due||(isOpen(p)&&p.nextDate&&p.nextDate<t0))&&(!t||[p.name,p.contact,p.role,p.owner,p.nextAction,p.note,p.lostReason].join(" ").toLowerCase().includes(t)))
    .sort((x,y)=>(isOpen(y)-isOpen(x))||(isOpen(x)?((x.nextDate||"9999")<(y.nextDate||"9999")?-1:(x.nextDate||"9999")>(y.nextDate||"9999")?1:0):(y.updatedAt||0)-(x.updatedAt||0))||String(x.name).localeCompare(y.name));
  $("pClr").hidden=!(pst.fase!=="open"||pst.owner||pst.fonte||pst.due||pst.q);
  $("ptb").innerHTML=rows.length?rows.map(p=>{const o=isOpen(p),late=o&&p.nextDate&&p.nextDate<t0,tod=o&&p.nextDate===t0;
    return `<tr tabindex="0" data-id="${esc(p.id)}" class="${o?"":"done"}">
    <td class="c-pn"><span class="nm">${esc(p.name)}</span>${p.contact?`<br><span class="sm">${esc(p.contact)}${p.role?` · ${esc(p.role)}`:""}</span>`:""}</td>
    <td class="c-f"><span class="chip ${fcls(p.fase)}">${esc(p.fase)}</span></td>
    <td class="c-own">${esc(p.owner)}</td><td class="sm c-src">${esc(p.fonte)}</td>
    <td class="num c-val">${p.valore!=null?fmtK(p.valore):""}</td><td class="num sm c-prob">${p.valore!=null||p.prob!=null?probOf(p)+"%":""}</td>
    <td class="num sm c-w">${p.valore!=null?fmtK(Math.round(weighted(p)*10)/10):""}</td>
    <td class="c-nx">${p.fase==="Perso"?`<span class="sm">${esc(p.lostReason||"Perso")}</span>`:p.fase==="Vinto"?`<span class="sm">${p.convertedTo?"Convertito in cliente":"Vinto, da convertire"}</span>`:`${esc(p.nextAction)}${p.nextDate?` <span class="${late?"late":tod?"today":"sm"}">${late?"scaduta ":tod?"oggi ":"entro "}${fmtDay(p.nextDate)}</span>`:p.nextAction?"":`<span class="sm">—</span>`}`}</td>
    <td class="sm c-close">${fmtDay(p.closeDate)}</td></tr>`}).join("")
    :`<tr><td colspan="9" class="empty">${P.length?"Nessun prospect corrisponde ai filtri.":"Ancora nessun prospect: aggiungi il primo con \"+ Nuovo prospect\"."}</td></tr>`;
}
function drawPickF(){$("pPick").innerHTML=FASI.map(f=>`<button type="button" class="${fcls(f)} ${pickF===f?"on":""}" data-k="${f}" aria-pressed="${pickF===f}">${f}</button>`).join("");$("p_lostWrap").hidden=pickF!=="Perso"}
function openPr(p){
  const x=p||{name:"",fase:"Qualificato",owner:"TBD",fonte:"",prob:null};
  openPanel("prDr");pEditing=p||null;
  $("prT").textContent=p?"Modifica prospect":"Nuovo prospect";
  for(const[k,f]of[["p_name","name"],["p_contact","contact"],["p_role","role"],["p_lost","lostReason"],["p_next","nextAction"],["p_nextDate","nextDate"],["p_close","closeDate"],["p_note","note"]])$(k).value=x[f]||"";
  $("p_val").value=x.valore??"";$("p_prob").value=x.prob??PROB[x.fase]??"";$("p_newOwner").value="";
  opt($("p_owner"),owners(),x.owner||"TBD");
  $("p_fonte").innerHTML=`<option value="">—</option>`+FONTI.map(f=>`<option ${x.fonte===f?"selected":""}>${f}</option>`).join("");
  pickF=x.fase||"Qualificato";drawPickF();$("pfmMsg").textContent="";
  const acc=p&&p.convertedTo?A.find(a=>a.id===p.convertedTo):null;
  $("pConv").hidden=!(p&&p.convertedTo);
  $("pConv").innerHTML=p&&p.convertedTo?`Convertito in cliente${p.convertedAt?" il "+esc(fmtDate(p.convertedAt)):""}. ${acc?`<button type="button" class="lnkb" id="pGoAcc">Apri l'account ${esc(acc.name)}</button>`:""}`:"";
  $("pConvert").hidden=!p||!!p.convertedTo||p.fase==="Perso";
  $("pLastMod").textContent=p&&p.updatedAt?"Ultima modifica: "+fmtDate(p.updatedAt):"";
  $("pDel").hidden=!p;
  setTimeout(()=>$("p_name").focus(),60);
}
function readPr(){
  const name=$("p_name").value.trim();if(!name)throw new Error("Il nome dell'azienda è obbligatorio.");
  const v=$("p_val").value.trim(),pr=$("p_prob").value.trim();
  if(v!==""&&!(Number(v)>=0))throw new Error("Il valore deve essere un numero in k€ (es. 60).");
  if(pr!==""&&!(Number(pr)>=0&&Number(pr)<=100))throw new Error("La probabilità deve essere tra 0 e 100.");
  return {name,contact:$("p_contact").value.trim(),role:$("p_role").value.trim(),fase:pickF,owner:$("p_newOwner").value.trim()||$("p_owner").value,fonte:$("p_fonte").value,
    valore:v===""?null:Number(v),prob:pr===""?null:Number(pr),nextAction:$("p_next").value.trim(),nextDate:$("p_nextDate").value,closeDate:$("p_close").value,
    lostReason:pickF==="Perso"?$("p_lost").value.trim():"",note:$("p_note").value.trim()};
}
// Salva il prospect; restituisce l'id, oppure null se qualcosa non va (il messaggio è già nel pannello).
async function savePr(){
  let d;try{d=readPr()}catch(e){$("pfmMsg").textContent=e.message;return null}
  $("pSave").disabled=$("pConvert").disabled=true;$("pfmMsg").textContent="Salvataggio…";
  try{
    if(pEditing){await api(`/api/prospects?id=${encodeURIComponent(pEditing.id)}`,{method:"PUT",body:{...d,baseUpdatedAt:pEditing.updatedAt}});return pEditing.id}
    return (await api("/api/prospects",{method:"POST",body:d})).id;
  }catch(e){$("pfmMsg").textContent=e.message;if(e.status===409)load(true);return null}
  finally{$("pSave").disabled=$("pConvert").disabled=false}
}
function pCsv(){
  const h=["Azienda","Referente","Ruolo","Fase","Owner","Fonte","Valore stimato 2027 (k€)","Probabilità %","Pesato (k€)","Prossima azione","Entro il","Chiusura prevista","Motivo perso","Note"];
  const c=v=>{v=typeof v==="number"?v.toLocaleString("it-IT",{useGrouping:false}):String(v??"");return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  return [h.join(";"),...P.map(p=>[p.name,p.contact,p.role,p.fase,p.owner,p.fonte,p.valore,probOf(p),p.valore!=null?Math.round(weighted(p)*10)/10:"",p.nextAction,fmtDay(p.nextDate),fmtDay(p.closeDate),p.lostReason,p.note].map(c).join(";"))].join("\n");
}

function setTab(t,push){tab=t==="prospect"?"prospect":"clienti";closeAll();if(push&&location.hash!=="#"+tab)history.replaceState(null,"","#"+tab);renderTabs()}
$("appView").querySelector(".tabs").addEventListener("click",e=>{const b=e.target.closest("[data-tab]");if(b)setTab(b.dataset.tab,true)});
$("appView").querySelector(".tabs").addEventListener("keydown",e=>{if(e.key==="ArrowRight"||e.key==="ArrowLeft"){setTab(tab==="clienti"?"prospect":"clienti",true);document.querySelector(`[data-tab=${tab}]`).focus()}});
window.addEventListener("hashchange",()=>setTab(location.hash.slice(1)));
tab=location.hash==="#prospect"?"prospect":"clienti";

$("pFigs").addEventListener("click",e=>{if(e.target.closest("[data-f=due]")){pst.due=!pst.due;if(pst.due)pst.fase="open";renderProspect()}});
$("pPhases").addEventListener("click",e=>{const b=e.target.closest("[data-fase]");if(!b)return;pst.fase=pst.fase===b.dataset.fase?"open":b.dataset.fase;renderProspect()});
$("pFase").addEventListener("change",e=>{pst.fase=e.target.value;renderProspect()});
$("pOwner").addEventListener("change",e=>{pst.owner=e.target.value;renderProspect()});
$("pFonte").addEventListener("change",e=>{pst.fonte=e.target.value;renderProspect()});
$("pq").addEventListener("input",e=>{pst.q=e.target.value;renderProspect()});
$("pClr").addEventListener("click",()=>{Object.assign(pst,{q:"",fase:"open",owner:"",fonte:"",due:false});$("pq").value="";renderProspect()});
const openPRow=tr=>{const p=P.find(x=>x.id===tr.dataset.id);if(p)openPr(p)};
$("ptb").addEventListener("click",e=>{const tr=e.target.closest("tr[data-id]");if(tr)openPRow(tr)});
$("ptb").addEventListener("keydown",e=>{const tr=e.target.closest("tr[data-id]");if(tr&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openPRow(tr)}});
$("pPick").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(!b)return;pickF=b.dataset.k;$("p_prob").value=PROB[pickF];drawPickF()});
$("pfm").addEventListener("submit",async e=>{e.preventDefault();if(await savePr()){closeAll();await load()}});
$("pConvert").addEventListener("click",async()=>{
  const name=$("p_name").value.trim()||"questo prospect";
  if(!await confirmBox({title:"Convertire in cliente?",ok:"Converti in cliente",
    html:`Viene creato un nuovo account <b>${esc(name)}</b> nella vista Clienti (quadrante iniziale Adopt, da rivedere) e il prospect passa a Vinto.`}))return;
  const id=await savePr();if(!id)return;
  try{const {accountId}=await api(`/api/prospects?id=${encodeURIComponent(id)}&action=convert`,{method:"POST",body:{}});
    await load();setTab("clienti",true);const a=A.find(x=>x.id===accountId);if(a)openDr(a);$("fmMsg").textContent="Account creato dal prospect: controlla quadrante, owner e forecast, poi salva.";}
  catch(e){$("pfmMsg").textContent=e.message}
});
$("pConv").addEventListener("click",e=>{if(e.target.id==="pGoAcc"){const a=A.find(x=>x.id===pEditing?.convertedTo);if(a){setTab("clienti",true);openDr(a)}}});
$("pCsv").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(pCsv());$("pCsvMsg").textContent="Copiato: incollalo in Excel (separatore ;)."}catch{$("pCsvMsg").textContent="Copia non consentita dal browser."}});

// ---------- notifiche ----------
let nInfo=null;
// Caselle delle preferenze (eventi + fasi). Usate sia nell'iscrizione sia nella modifica di un iscritto.
function prefsHTML(p){
  const ck=on=>on?" checked":"";const evs=p?.events||nInfo.events,fs=p?.fasi||nInfo.fasi,faseOn=evs.includes("fase");
  return nInfo.events.map(e=>`<label><input type="checkbox" data-ev="${e}"${ck(evs.includes(e))}> ${esc(nInfo.labels[e])}</label>`+(e==="fase"?
    `<div class="fasi" aria-disabled="${!faseOn}"><small>solo quando passa a:</small>${nInfo.fasi.map(f=>`<label><input type="checkbox" data-fase="${esc(f)}"${ck(fs.includes(f))}${faseOn?"":" disabled"}> ${esc(f)}</label>`).join("")}</div>`:"")).join("");
}
function readPrefs(box){
  const events=[...box.querySelectorAll("[data-ev]:checked")].map(i=>i.dataset.ev),fasi=[...box.querySelectorAll("[data-fase]:checked")].map(i=>i.dataset.fase);
  if(!events.length)throw new Error("Scegli almeno un evento.");
  if(events.includes("fase")&&!fasi.length)throw new Error("Per il cambio fase scegli almeno una fase.");
  return {events,fasi};
}
function sumPrefs(p){return p.events.map(e=>e==="fase"&&p.fasi.length<nInfo.fasi.length?`${nInfo.labels.fase} → ${p.fasi.join(", ")}`:nInfo.labels[e]).join(" · ")}
// Spuntare o togliere "Cambio fase" attiva o disattiva le caselle delle fasi.
document.addEventListener("change",e=>{const i=e.target.closest(".prefs [data-ev=fase]");if(!i)return;const box=i.closest(".prefs").querySelector(".fasi");box.setAttribute("aria-disabled",!i.checked);box.querySelectorAll("input").forEach(x=>x.disabled=!i.checked)});
async function loadSubs(){
  try{nInfo=await api("/api/notify");
    $("nState").hidden=nInfo.enabled&&!nInfo.dry;
    $("nState").textContent=nInfo.missingFrom?"Le notifiche non sono ancora attive: su Vercel manca NOTIFY_FROM, l'indirizzo mittente (vedi README).":!nInfo.enabled?"Le notifiche non sono ancora attive: manca la configurazione dell'invio email su Vercel (vedi README).":nInfo.dry?"Modalità prova in locale: le email vengono stampate nel terminale, non inviate.":"";
    $("nVia").textContent=nInfo.provider?`Invio tramite ${nInfo.provider==="sendgrid"?"SendGrid":"Resend"}${nInfo.from?` · mittente ${nInfo.from}`:""}`:"";
    $("nSub").disabled=!nInfo.enabled;
    if(!$("nPrefs").childElementCount)$("nPrefs").innerHTML=prefsHTML(null);$("n_email").placeholder=`nome.cognome@${nInfo.domain}`;
    $("nList").innerHTML=nInfo.subscribers.length?nInfo.subscribers.map(s=>`<li data-sub="${esc(s.email)}"><span class="em">${esc(s.email)}</span>${s.confirmed?"":`<span class="pend">in attesa di conferma</span>`}<button class="btn sm2" type="button" data-pedit>Modifica</button><button class="btn sm2 danger" type="button" data-email="${esc(s.email)}">Rimuovi</button><span class="sum">${esc(sumPrefs(s.prefs))}</span></li>`).join("")
      :`<li class="sm">Ancora nessun iscritto.</li>`;
  }catch(e){$("nMsg").textContent=e.message}
}
$("nBtn").addEventListener("click",()=>{$("nMsg").textContent="";openPanel("nDr");loadSubs();setTimeout(()=>$("n_email").focus(),60)});
$("nForm").addEventListener("submit",async e=>{
  e.preventDefault();const email=$("n_email").value.trim().toLowerCase();
  if(nInfo&&!email.endsWith("@"+nInfo.domain)){$("nMsg").textContent=`Sono ammessi solo indirizzi @${nInfo.domain}.`;return}
  $("nSub").disabled=true;$("nMsg").textContent="Invio…";
  let prefs;try{prefs=readPrefs($("nPrefs"))}catch(err){$("nMsg").textContent=err.message;return}
  try{const r=await api("/api/notify",{method:"POST",body:{email,prefs}});
    $("nMsg").textContent=r.status==="already"?`${email} è già iscritto.`:`Fatto: ho inviato a ${email} un'email per confermare l'iscrizione. Controlla la posta (anche lo spam).`;
    $("n_email").value="";loadSubs()}
  catch(err){$("nMsg").textContent=err.message}
  finally{$("nSub").disabled=!(nInfo&&nInfo.enabled)}
});
$("nList").addEventListener("click",async e=>{
  const li=e.target.closest("[data-sub]");
  if(li&&e.target.closest("[data-pedit]")){
    const open=li.querySelector(".edit");if(open){open.remove();return}
    const s=nInfo.subscribers.find(x=>x.email===li.dataset.sub);
    li.insertAdjacentHTML("beforeend",`<div class="edit"><div class="prefs">${prefsHTML(s.prefs)}</div><div class="acts" style="position:static;background:none;padding:8px 0 0"><button class="btn sm2 pri" type="button" data-psave>Salva preferenze</button></div></div>`);return}
  if(li&&e.target.closest("[data-psave]")){
    try{const prefs=readPrefs(li.querySelector(".prefs"));await api(`/api/notify?e=${encodeURIComponent(li.dataset.sub)}`,{method:"PUT",body:{prefs}});$("nMsg").textContent=`Preferenze di ${li.dataset.sub} salvate.`;loadSubs()}
    catch(err){$("nMsg").textContent=err.message}
    return}
  const b=e.target.closest("[data-email]");if(!b)return;const email=b.dataset.email;
  if(!await confirmBox({title:"Rimuovere dalle notifiche?",ok:"Rimuovi",danger:true,html:`<b>${esc(email)}</b> non riceverà più le email sui prospect. Potrà iscriversi di nuovo quando vuole.`}))return;
  try{await api(`/api/notify?e=${encodeURIComponent(email)}`,{method:"DELETE",body:{}});$("nMsg").textContent=`${email} rimosso.`;loadSubs()}
  catch(err){$("nMsg").textContent=err.message}
});

// ---------- eliminazione ----------
async function removeItem(kind,item,msgEl){
  const isAcc=kind==="accounts";
  const extra=isAcc?(P.some(p=>p.convertedTo===item.id)?"\nIl prospect da cui è nato resta nella vista Prospect, come Vinto.":"")
    :(item.convertedTo?"\nL'account cliente creato dalla conversione non viene toccato.":"");
  if(!await confirmBox({title:isAcc?"Eliminare questo account?":"Eliminare questo prospect?",ok:"Elimina definitivamente",danger:true,
    html:`Stai per eliminare <b>${esc(item.name)}</b>. L'operazione non si può annullare: i dati spariscono per tutti.${extra}`}))return;
  try{await api(`/api/${kind}?id=${encodeURIComponent(item.id)}`,{method:"DELETE",body:{}});closeAll();await load();
    $("msg").textContent=`"${item.name}" è stato eliminato.`;setTimeout(()=>{if($("msg").textContent.endsWith("è stato eliminato."))$("msg").textContent=""},6000)}
  catch(e){msgEl.textContent=e.message;if(e.status===404){closeAll();load(true)}}
}
$("del").addEventListener("click",()=>{if(editing)removeItem("accounts",editing,$("fmMsg"))});
$("pDel").addEventListener("click",()=>{if(pEditing)removeItem("prospects",pEditing,$("pfmMsg"))});

// avvio: se la sessione è valida si entra direttamente
fetch("/api/me",{credentials:"same-origin"}).then(r=>r.ok?r.json():null).then(d=>d?showApp():showLogin()).catch(showLogin);
}
