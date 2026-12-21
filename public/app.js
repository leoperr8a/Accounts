"use strict";
{
const Q=[{k:"Grow",v:"High",e:"High",a:"Proactive expansion"},{k:"Retain",v:"High",e:"Low",a:"Regular touchpoints"},{k:"Adopt",v:"Low",e:"High",a:"Guided onboarding"},{k:"At Risk",v:"Low",e:"Low",a:"Recover or let go"}];
const STATI=["Attivo","In valutazione","In pausa","Chiuso"];
// Cause standard di perdita (come lib/validate.js): la causa da elenco è obbligatoria, i dettagli facoltativi.
const CAUSE_PERSO=["Status quo","Budget","Scelto un concorrente","Decisore contrario"],CAUSE_CHIUSO=["Budget","Esperienza negativa","Bassa adozione","Perdita del champion"];
const causeOpts=(L,v)=>`<option value="">— scegli —</option>`+L.map(c=>`<option ${c===v?"selected":""}>${c}</option>`).join("");
const causeTxt=x=>[x.lostCause,x.lostReason].filter(Boolean).join(" · ");
const BASE_OWNERS=["Luca C.","Luca G.","Leo P.","Mattia V.","Saul M.","TBD"];
const ND="Da definire";
const FASI=["Qualificato","Primo incontro","Proposta inviata","Negoziazione","Vinto","Perso"];
const APERTE=FASI.slice(0,4);
const PROB={"Qualificato":10,"Primo incontro":25,"Proposta inviata":50,"Negoziazione":75,"Vinto":100,"Perso":0};
const LEAD_STATI=["Da contattare","Primo contatto","Secondo contatto","Non interessato","Nessuna risposta"],LAPERTI=LEAD_STATI.slice(0,3),lOpen=x=>LAPERTI.includes(x.stato);
const PRODOTTI=["Training AR/VR","Field Intelligence","Digital Twin","Laboratori Virtuali"];
const FONTI=["Evento","Referral","Inbound","Outbound","Sub contractor","HubSpot","Altro"];
const TITLE={todo:"Da fare",lead:"Lead",prospect:"Prospect",clienti:"Clienti",dashboard:"Dashboard"};
const SUB={todo:"Le cose urgenti e importanti da fare, calcolate dai dati di prospect e lead",lead:"Lead da qualificare: opportunità che possono diventare prospect",clienti:"Strategia e ricavi anno firmati / in the pocket",prospect:"Pipeline dei lead qualificati con forecast ricavi (non firmati)",dashboard:"Burn down del budget ricavi e pipeline pesata"};
const TABS=["todo","lead","prospect","clienti","dashboard"];
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const quad=a=>(Q.find(q=>q.v===a.value&&q.e===a.exp)||{}).k||"";
const act=k=>(Q.find(q=>q.k===k)||{}).a||"";
const cls=k=>"q-"+k.replace(/\s/g,"");
const tgt=a=>a.target||ND;
// Numeri all'italiana: punto per le migliaia (anche 1.135), virgola e sempre due cifre sui decimali (12,50).
// dec=0 arrotonda all'intero (titoli dei grafici). Scritto a mano: non tutti i browser mettono il punto sotto 10.000.
const numIt=(v,dec)=>{let n=Number(v);if(!Number.isFinite(n))return"";n=dec===0?Math.round(n):Math.round(n*100)/100;
  const[i,f]=Math.abs(n).toFixed(Number.isInteger(n)?0:2).split(".");return(n<0?"-":"")+i.replace(/\B(?=(\d{3})+(?!\d))/g,".")+(f?","+f:"")};
const fmtK=v=>v==null||v===""?"":numIt(v);
const fmtDate=t=>new Date(t).toLocaleString("it-IT",{dateStyle:"short",timeStyle:"short"});

let A=[],P=[],L=[],lEditing=null,pickL="",editing=null,pEditing=null,pickQ="",pickT="",pickF="",poll=null,tab="prospect";
// Filtri: ogni filtro è l'elenco dei valori scelti (vuoto = nessun filtro). Solo la fase dei prospect ha
// un valore di partenza: le 4 fasi aperte. sort = colonna scelta ("" = ordine predefinito), dir = 1 crescente / -1 decrescente.
// Filtri e ordinamento non vengono salvati: ricaricando la pagina si riparte da zero.
const st={q:"",quad:[],owner:[],stato:[],target:[],n:[],name:[],sub:[],act:[],curr:[],close:[],rev:[],sort:"",dir:1};
const pst={q:"",fase:[...APERTE],owner:[],fonte:[],name:[],valore:[],prob:[],w:[],next:[],close:[],due:false,special:"",sort:"",dir:1};
const lst={q:"",name:[],contact:[],role:[],email:[],prodotti:[],owner:[],fonte:[],stato:[...LAPERTI],sort:"",dir:1};
let BUD={},dYear=null,dSel=null,cWork=[],cView="clienti",cOpen=new Set(),cSortK="close",cSortDir=-1;
const fcls=f=>"f-"+f.replace(/\s/g,"");
const isOpen=p=>APERTE.includes(p.fase);
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const fmtDay=s=>{if(!s)return"";const[y,m,d]=s.split("-");return `${d}/${m}/${y.slice(2)}`};
const probOf=p=>p.prob??PROB[p.fase]??0;
const weighted=p=>(Number(p.valore)||0)*probOf(p)/100;
const r1=v=>Math.round(v*10)/10;
const fmtD=(v,d=0)=>numIt(v,d===0?0:undefined)+" k€";
const curYear=()=>String(new Date().getFullYear());
// Ricavi (contratti firmati) di un cliente in un anno, in k€. Si inseriscono per anno (REV_YEARS);
// i vecchi dati per quarter valgono la somma dell'anno, il vecchio valore "forecast" vale come ricavi 2027.
const REV_YEARS=["2026","2027","2028","2029"];
function revY(a,y){const v=a.rev&&a.rev[y];
  if(Array.isArray(v))return v.some(x=>x!=null&&x!=="")?r1(v.reduce((s,x)=>s+(Number(x)||0),0)):null;
  if(v!=null&&v!=="")return Number(v);
  return y==="2027"&&a.forecast!=null&&!(a.rev&&Object.keys(a.rev).length)?Number(a.forecast):null}
const revTot=revY;
// Contratti di un cliente: ognuno con nome, data di chiusura e ricavi per anno (il cliente ne porta la somma in rev).
// Clienti salvati prima dei contratti: un unico contratto con i loro ricavi e la loro data.
function contractsOf(a){if(Array.isArray(a.contracts))return a.contracts;
  const rev={};for(const y of new Set([...Object.keys(a.rev||{}),...(a.forecast!=null?["2027"]:[])])){const v=revY(a,y);if(v!=null)rev[y]=v}
  return Object.keys(rev).length||a.closeDate?[{id:"c0",name:a.name,closeDate:a.closeDate||"",rev,from:"",note:""}]:[]}
const cRev=(c,y)=>{const v=c.rev&&c.rev[y];if(Array.isArray(v))return v.some(x=>x!=null&&x!=="")?r1(v.reduce((s,x)=>s+(Number(x)||0),0)):null;return v!=null&&v!==""?Number(v):null};
const cYears=c=>[...new Set([...REV_YEARS,...Object.keys(c.rev||{})])].sort();
function years(){const s=new Set([curYear(),String(+curYear()+1),String(+curYear()+2),"2027",...REV_YEARS,...Object.keys(BUD)]);for(const a of A)for(const y of Object.keys(a.rev||{}))s.add(y);for(const p of P)if(isOpen(p)&&p.closeDate)s.add(p.closeDate.slice(0,4));return [...s].filter(y=>/^20\d\d$/.test(y)).sort()}
function defaultYear(){const c=curYear(),n=String(+c+1);return BUD[c]?c:BUD[n]?n:c}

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
  $("appView").hidden=true;$("loginView").hidden=false;$("l_pass").value="";
  if(ssoKnown===null)fetch("/api/me",{credentials:"same-origin"}).then(r=>r.json()).then(d=>{if(d&&"sso"in d){setSso(!!d.sso);if(d.sso)$("ssoBtn").focus()}}).catch(()=>{});
  setTimeout(()=>($("sharedBox").open?$("l_user"):$("ssoBtn")).focus(),30);
}
// Accesso con Microsoft: il pulsante compare solo se il server lo dice attivo (/api/me → sso).
// Con l'SSO attivo l'accesso condiviso resta, chiuso sotto "Accesso con utente condiviso".
let ssoKnown=null;
function setSso(on){
  ssoKnown=on;
  $("loginView").classList.toggle("has-sso",on);$("ssoBox").hidden=!on;$("ssoNote").hidden=!on;
  $("sharedBox").open=!on;
  $("loginSub").textContent=on?"Accedi con il tuo account Techstar":"Accedi con il tuo utente";
}
const SSO_ERR={annullato:"Accesso con Microsoft annullato.",scaduto:"La richiesta di accesso è scaduta: riprova.",
  dominio:"L'account Microsoft usato non è un account Techstar (@techstar.it). Riprova con il tuo indirizzo Techstar.",
  errore:"Accesso con Microsoft non riuscito. Riprova o usa l'utente condiviso.",spento:"L'accesso con Microsoft non è attivo."};
// Chi è collegato: nome e mail per gli account Microsoft, "Utente condiviso" per l'accesso unico.
function setUser(u){
  const name=u?u.name:"Utente condiviso",ini=u?(name.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join("")||"?").toUpperCase():"TS";
  $("sideWho").hidden=false;$("sideWho").classList.toggle("shared",!u);$("sideWho").title=u?name+" · "+u.email:"Utente condiviso (non nominativo)";
  $("whoAv").textContent=ini;$("whoName").textContent=name;$("whoMail").textContent=u?u.email:"non nominativo";
  $("uName").textContent=u?name:"";mnMe=u?String(u.email).split("@")[0].toLowerCase():"";
  // backup solo per chi è entrato con Microsoft
  $("sideBk").hidden=$("uMenu").hidden=!u;for(const b of document.querySelectorAll("[data-olk]"))b.hidden=!u;olkMe=u?u.email:"";$("logoutBtn").hidden=$("uName").hidden=!!u;$("uMenu").open=false;
  $("umName").textContent=u?name:"";$("umMail").textContent=u?u.email:"";
}
// Experience Portal: link solo se su Vercel c'è PORTAL_URL (arriva da /api/me dopo l'accesso).
async function loadLinks(){try{const r=await fetch("/api/me",{credentials:"same-origin"});if(!r.ok)return;const u=((await r.json()).links||{}).portal||"";
  for(const id of ["sPortal","uPortal"]){const a=$(id);if(!a)continue;if(u){a.href=u;a.hidden=false}else{a.removeAttribute("href");a.hidden=true}}}catch{}}
async function showApp(){loadLinks();
  $("loginView").hidden=true;$("appView").hidden=false;$("msg").textContent="";
  await load();
  if(deep){const[t,i]=deep;deep=null;openDeep(t,i)}
  clearInterval(poll);poll=setInterval(()=>{if(!document.hidden)load(true)},15000);
}
async function load(quiet){
  try{const [a,p,b,l,o,mn,at]=await Promise.all([api("/api/accounts"),api("/api/prospects"),api("/api/budget").catch(()=>null),api("/api/leads").catch(()=>null),api("/api/online").catch(()=>null),api("/api/mentions").catch(()=>null),api("/api/mentions?r=att").catch(()=>null)]);A=a.accounts;P=p.prospects;if(b)BUD=b.budget||{};if(l)L=l.leads||[];if(at){ACT=at.items||[];atRefresh()}render();if(o)renderOnline(o.users||[]);if(mn){MZ=mn;renderBell()}}
  catch(e){if(!quiet&&e.status!==401)$("msg").textContent="Impossibile leggere i dati: "+e.message}
}

// ---------- rendering ----------
function owners(){const s=new Set(BASE_OWNERS);for(const a of A)for(const f of["prev","curr","future"])if(a[f])s.add(String(a[f]));for(const p of P)if(p.owner)s.add(String(p.owner));for(const x of L)if(x.owner)s.add(String(x.owner));return[...s].sort((x,y)=>x==="TBD"?1:y==="TBD"?-1:x.localeCompare(y))}
function live(){return A.filter(a=>a.stato!=="Chiuso")}
function render(){if(!dYear)dYear=defaultYear();renderTabs();renderLead();renderClienti();renderProspect();renderDash();renderTodo()}
function renderTabs(){
  for(const b of document.querySelectorAll(".tabs [data-tab]")){const on=b.dataset.tab===tab;b.setAttribute("aria-selected",on);b.tabIndex=on?0:-1}
  $("vLead").hidden=tab!=="lead";$("vClienti").hidden=tab!=="clienti";$("vProspect").hidden=tab!=="prospect";$("vDash").hidden=tab!=="dashboard";$("vTodo").hidden=tab!=="todo";$("addBtn").hidden=tab==="dashboard"||tab==="todo";
  $("nLead").textContent=L.filter(lOpen).length;$("nClienti").textContent=live().length;$("nProspect").textContent=P.filter(isOpen).length;
  $("sub").textContent=SUB[tab];$("pageT").textContent=TITLE[tab];
  // sopra il titolo: il percorso con la tappa attuale evidenziata (la Dashboard è un riepilogo)
  $("crumb").innerHTML=tab==="dashboard"?"Analisi":tab==="todo"?"Priorità":[["lead","Lead"],["prospect","Prospect"],["clienti","Clienti"]].map(([k,l])=>k===tab?`<b>${l}</b>`:`<span>${l}</span>`).join(`<i aria-hidden="true">›</i>`);$("addBtn").textContent=tab==="lead"?"+ Nuovo lead":tab==="prospect"?"+ Nuovo prospect":"+ Nuovo account";
}
const CS=a=>contractsOf(a);
// Vista Contratti: tutti i contratti di tutti i clienti, con ricerca, anno di chiusura e ordinamento per colonna.
const CCOLS=[["name","Contratto",x=>x.c.name.toLowerCase()],["client","Cliente",x=>x.a.name.toLowerCase()],["close","Firma contratto",x=>x.c.closeDate||null],
  ...REV_YEARS.map(y=>[y,`Ricavi ${y} (k€)`,x=>cRev(x.c,y)]),["tcv","TCV (k€)",x=>cTcv(x.c)]];
// TCV (total contract value): somma dei ricavi del contratto su tutti gli anni
function cTcv(c){const v=REV_YEARS.map(y=>cRev(c,y)).filter(v=>v!=null);return v.length?r1(v.reduce((s,x)=>s+x,0)):null}
function renderContratti(){
  const all=A.flatMap(a=>CS(a).map(c=>({a,c}))),t=st.q.toLowerCase(),yf=$("cYear").value;
  const ys=[...new Set(all.map(x=>x.c.closeDate.slice(0,4)).filter(Boolean))].sort();
  $("cYear").innerHTML=`<option value="">tutti gli anni</option>`+ys.map(y=>`<option ${y===yf?"selected":""}>${y}</option>`).join("")+(all.some(x=>!x.c.closeDate)?`<option value="none" ${yf==="none"?"selected":""}>senza data</option>`:"");
  const rows=all.filter(({a,c})=>(!yf||(yf==="none"?!c.closeDate:c.closeDate.slice(0,4)===yf))&&(!t||[a.name,c.name,a.sub,a.curr,a.future,c.note].join(" ").toLowerCase().includes(t)));
  const col=CCOLS.find(x=>x[0]===cSortK)||CCOLS[2];
  SHOWN.clienti=[...new Set(rows.map(r=>r.a))];
  rows.sort((x,y)=>{const u=col[2](x),v=col[2](y);if(u==null&&v==null)return 0;if(u==null)return 1;if(v==null)return -1;return(u<v?-1:u>v?1:0)*cSortDir});
  $("cCount").textContent=`${rows.length} di ${all.length} contratti`;
  $("cTable").tHead.innerHTML=`<tr>${CCOLS.map(([k,l])=>`<th class="${/^20|tcv/.test(k)?"num":""}" aria-sort="${k===cSortK?(cSortDir>0?"ascending":"descending"):"none"}"><button type="button" data-csort="${k}">${l}<span class="ar" aria-hidden="true">${k===cSortK?(cSortDir>0?" ▲":" ▼"):""}</span></button></th>`).join("")}</tr>`;
  const tot=REV_YEARS.map(y=>r1(rows.reduce((s,x)=>s+(cRev(x.c,y)||0),0)));
  $("ctb").innerHTML=rows.length?rows.map(({a,c})=>`<tr tabindex="0" data-id="${esc(a.id)}" data-c="${esc(c.id)}"><td><b>${esc(c.name)}</b></td><td>${esc(a.name)}</td><td>${c.closeDate?esc(fmtDay(c.closeDate)):`<span class="sm">—</span>`}</td>
    ${REV_YEARS.map(y=>`<td class="num">${cRev(c,y)!=null?fmtK(cRev(c,y)):`<span class="sm">—</span>`}</td>`).join("")}<td class="num"><b>${cTcv(c)!=null?fmtK(cTcv(c)):`<span class="sm">—</span>`}</b></td></tr>`).join("")
    +`<tr class="tot"><td colspan="3">Totale</td>${tot.map(v=>`<td class="num">${fmtK(v)}</td>`).join("")}<td class="num">${fmtK(r1(tot.reduce((s,x)=>s+x,0)))}</td></tr>`
    :`<tr><td colspan="${CCOLS.length}" class="empty">${all.length?"Nessun contratto corrisponde alla ricerca.":"Ancora nessun contratto: si aggiungono dalla scheda del cliente o convertendo un prospect vinto."}</td></tr>`;
}
function renderClienti(){
  const L=live(),cnt=k=>L.filter(a=>quad(a)===k).length;
  const c=k=>{const q=Q.find(x=>x.k===k);return `<button type="button" class="cell ${cls(k)} ${st.quad.includes(k)?"on":""}" data-q="${k}" aria-pressed="${st.quad.includes(k)}"><span>${k}</span><b>${cnt(k)}</b><small>${q.a}</small></button>`};
  $("mx").innerHTML=`<div class="ax v">Expansion alta</div>${c("Adopt")}${c("Grow")}<div class="ax v">Expansion bassa</div>${c("At Risk")}${c("Retain")}<div></div><div class="ax">Value basso</div><div class="ax">Value alto</div>`;
  const tbd=L.filter(a=>a.future==="TBD").length,fcTot=r1(A.reduce((s,a)=>s+(revTot(a,dYear)||0),0)),closed=A.length-L.length;
  $("figs").innerHTML=`<div class="fg"><b>${L.length}</b><span>account attivi${closed?` · ${closed} chiusi`:""}</span></div>
  <div class="fg"><button type="button" data-f="tbd"><b>${tbd}</b><span>senza Future Owner (TBD)</span></button></div>
  <div class="fg"><b>${fmtK(fcTot)} k€</b><span>ricavi ${dYear} (totale, contratti firmati)</span></div>
  <div class="fg"><button type="button" data-f="tnd"><b>${L.filter(a=>!a.target).length}</b><span>con quadrante target da definire</span></button></div>`;
  $("thFc").textContent=`Ricavi ${dYear} (k€)`;
  // vista Clienti (una riga per cliente, contratti apribili) o Contratti (una riga per contratto)
  for(const b of document.querySelectorAll("[data-cview]"))b.setAttribute("aria-pressed",b.dataset.cview===cView);
  const cv=cView==="contratti";$("aTable").hidden=cv;$("cSort").hidden=cv;$("cBox").hidden=!cv;
  document.querySelector('[data-fp="clienti"]').classList.toggle("cv-off",cv);
  if(cv){renderContratti();$("clr").hidden=!st.q;return}
  for(const id of FIDS.clienti)msDraw(id);
  const t=st.q.toLowerCase();
  const rows=A.filter(a=>msPass(FIDS.clienti,a)&&(!t||[a.name,a.sub,a.prev,a.curr,a.future,a.note].join(" ").toLowerCase().includes(t)))
    .sort((x,y)=>(x.n||999)-(y.n||999)||String(x.name).localeCompare(y.name));
  sortRows(rows,"clienti");SHOWN.clienti=rows;drawSort("clienti",rows.length,A.length);
  $("clr").hidden=!(anyF("clienti")||st.q);
  $("tb").innerHTML=rows.length?rows.map(a=>{const k=quad(a);return `<tr tabindex="0" data-id="${esc(a.id)}" class="${a.stato==="Chiuso"?"closed":""}">
    <td class="sm c-n">${esc(a.n||"")}</td><td class="c-name">${CS(a).length>1?`<button type="button" class="cexp" data-exp="${esc(a.id)}" aria-expanded="${cOpen.has(a.id)}" aria-label="${cOpen.has(a.id)?"Chiudi":"Apri"} i ${CS(a).length} contratti di ${esc(a.name)}">${cOpen.has(a.id)?"▾":"▸"}</button>`:""}<span class="nm">${esc(a.name)}</span>${CS(a).length>1?` <span class="ccount">${CS(a).length} contratti</span>`:""}${a.sub&&a.sub!=="-"&&a.sub!=="NA"?`<br><span class="sm">via ${esc(a.sub)}</span>`:""}</td>
    <td class="c-q">${k?`<span class="chip ${cls(k)}">${k}</span>`:""}</td><td class="sm c-act">${esc(act(k))}</td>
    <td class="c-t">${a.target&&Q.some(q=>q.k===a.target)?`<span class="chip ${cls(a.target)}">→ ${esc(a.target)}</span>`:`<span class="tgt">${ND}</span>`}</td>
    <td class="c-cur">${esc(a.curr)}</td><td class="c-fut">${a.future==="TBD"?`<span class="tbd">TBD</span>`:esc(a.future)}</td><td class="st c-st">${esc(a.stato||"Attivo")}${a.stato==="Chiuso"&&a.lostCause?`<small class="cz">${esc(a.lostCause)}</small>`:""}</td><td class="c-cl">${a.closeDate?esc(fmtDay(a.closeDate)):`<span class="sm">—</span>`}</td><td class="num c-fc">${revTot(a,dYear)!=null?fmtK(revTot(a,dYear)):`<span class="sm">—</span>`}</td></tr>`
    +(cOpen.has(a.id)&&CS(a).length>1?[...CS(a)].sort((x,y)=>(y.closeDate||"").localeCompare(x.closeDate||"")).map(c=>`<tr class="csub" tabindex="0" data-id="${esc(a.id)}" data-c="${esc(c.id)}"><td class="c-n"></td><td class="c-sname" colspan="7"><span aria-hidden="true">↳ </span>${esc(c.name)}${c.from?` <span class="sm">· da prospect</span>`:""}</td><td class="c-cl">${c.closeDate?esc(fmtDay(c.closeDate)):`<span class="sm">—</span>`}</td><td class="num c-fc">${cRev(c,dYear)!=null?fmtK(cRev(c,dYear)):`<span class="sm">—</span>`}</td></tr>`).join(""):"")}).join("")
    :`<tr><td colspan="10" class="empty">${A.length?"Nessun account corrisponde ai filtri.":"Ancora nessun account."}</td></tr>`;
}

// ---------- filtri multi valore e ordinamento ----------
const QUADS=["Grow","Retain","Adopt","At Risk"];
const same=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
const VUOTO="(vuoto)";
// valori distinti di una colonna, in ordine alfabetico (o numerico), con "(vuoto)" e TBD in fondo
function uVals(all,fn,num){const s=new Set(all.map(fn).map(v=>v==null||v===""?VUOTO:String(v)));
  return[...s].sort((a,b)=>a===VUOTO?1:b===VUOTO?-1:a==="TBD"?1:b==="TBD"?-1:num?parseFloat(a)-parseFloat(b):a.localeCompare(b,"it",{sensitivity:"base"}))}
// solo le voci di un elenco ordinato che compaiono davvero nei dati
const inOrder=(list,all,fn)=>{const s=new Set(all.map(fn));return list.filter(x=>s.has(x))};
const KB=["fino a 50 k€","50–100 k€","100–250 k€","250–500 k€","oltre 500 k€"];
const kBand=v=>v==null||v===""||isNaN(+v)?VUOTO:+v<=50?KB[0]:+v<=100?KB[1]:+v<=250?KB[2]:+v<=500?KB[3]:KB[4];
const subV=a=>a.sub&&a.sub!=="-"&&a.sub!=="NA"?a.sub:VUOTO;
const pProbV=p=>p.valore!=null||p.prob!=null?probOf(p)+"%":VUOTO;
const pWV=p=>p.valore!=null?kBand(weighted(p)):VUOTO;
const NEXTB=["Scaduta","Oggi","Entro 7 giorni","Oltre 7 giorni","Senza data","Chiuso (vinto o perso)"];
const plus7=()=>{const d=new Date();d.setDate(d.getDate()+7);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const pNextV=p=>{if(!isOpen(p))return NEXTB[5];if(!p.nextDate)return NEXTB[4];const t=today();return p.nextDate<t?NEXTB[0]:p.nextDate===t?NEXTB[1]:p.nextDate<=plus7()?NEXTB[2]:NEXTB[3]};
const aCloseV=a=>!a.closeDate?VUOTO:`Q${Math.floor((+a.closeDate.slice(5,7)-1)/3)+1} ${a.closeDate.slice(0,4)}`;
const pCloseV=p=>!p.closeDate?VUOTO:isOpen(p)&&p.closeDate<today()?"Scaduta":`Q${Math.floor((+p.closeDate.slice(5,7)-1)/3)+1} ${p.closeDate.slice(0,4)}`;
// riporta i filtri di una vista ai valori di partenza
function resetF(view){for(const id of FIDS[view]){const m=MS[id];m.o[m.k]=m.def?[...m.def]:[]}}
const anyF=view=>FIDS[view].some(id=>{const m=MS[id],s=m.o[m.k];return m.def?!same(s,m.def):s.length})
// Per ogni menu a tendina: dove sta la scelta (o.k), le opzioni e il valore della riga da confrontare.
const MS={
  fQuad:{o:st,k:"quad",l:"Quadrante",opts:()=>QUADS,v:a=>quad(a),all:()=>A},
  fOwner:{o:st,k:"owner",l:"Future owner",opts:owners,v:a=>a.future,all:()=>A},
  fStato:{o:st,k:"stato",l:"Stato",opts:()=>STATI,v:a=>a.stato||"Attivo",all:()=>A},
  fTarget:{o:st,k:"target",l:"Target",opts:()=>[...QUADS,ND],v:tgt,all:()=>A},
  pFase:{o:pst,k:"fase",l:"Fase",opts:()=>FASI,v:p=>p.fase,all:()=>P,def:APERTE,quick:[["Aperti",APERTE],["Tutte",FASI],["Nessuna",[]]]},
  pOwner:{o:pst,k:"owner",l:"Owner",opts:owners,v:p=>p.owner,all:()=>P},
  pFonte:{o:pst,k:"fonte",l:"Fonte",opts:()=>FONTI,v:p=>p.fonte,all:()=>P},
  // ogni altra colonna ha il suo filtro: testi come elenco di valori, importi a fasce, date a periodi
  pName:{o:pst,k:"name",l:"Azienda",opts:()=>uVals(P,p=>p.name),v:p=>p.name,all:()=>P},
  pVal:{o:pst,k:"valore",l:"Valore stimato",opts:()=>inOrder([...KB,VUOTO],P,p=>kBand(p.valore)),v:p=>kBand(p.valore),all:()=>P},
  pProb:{o:pst,k:"prob",l:"Probabilità",opts:()=>uVals(P,pProbV,true),v:pProbV,all:()=>P},
  pW:{o:pst,k:"w",l:"Pesato",opts:()=>inOrder([...KB,VUOTO],P,pWV),v:pWV,all:()=>P},
  pNext:{o:pst,k:"next",l:"Prossima azione",opts:()=>inOrder(NEXTB,P,pNextV),v:pNextV,all:()=>P},
  pClose:{o:pst,k:"close",l:"Chiusura prevista",opts:()=>{const s=new Set(P.map(pCloseV));return["Scaduta",...[...s].filter(x=>/^Q/.test(x)).sort((a,b)=>a.slice(3)-b.slice(3)||a[1]-b[1]),VUOTO].filter(x=>s.has(x))},v:pCloseV,all:()=>P},
  fN:{o:st,k:"n",l:"#",opts:()=>uVals(A,a=>a.n?String(a.n):VUOTO,true),v:a=>a.n?String(a.n):VUOTO,all:()=>A},
  fName:{o:st,k:"name",l:"Cliente",opts:()=>uVals(A,a=>a.name),v:a=>a.name,all:()=>A},
  fSub:{o:st,k:"sub",l:"Sub contractor",opts:()=>uVals(A,subV),v:subV,all:()=>A},
  fAct:{o:st,k:"act",l:"Azione",opts:()=>inOrder([...Q.map(q=>q.a),VUOTO],A,a=>act(quad(a))||VUOTO),v:a=>act(quad(a))||VUOTO,all:()=>A},
  fCurr:{o:st,k:"curr",l:"Owner attuale",opts:()=>uVals(A,a=>a.curr||VUOTO),v:a=>a.curr||VUOTO,all:()=>A},
  fClose:{o:st,k:"close",l:"Firma contratto",opts:()=>{const s=new Set(A.map(aCloseV));return[...[...s].filter(x=>/^Q/.test(x)).sort((a,b)=>a.slice(3)-b.slice(3)||a[1]-b[1]),VUOTO].filter(x=>s.has(x))},v:aCloseV,all:()=>A},
  fRev:{o:st,k:"rev",l:"Ricavi",opts:()=>inOrder([...KB,VUOTO],A,a=>kBand(revTot(a,dYear))),v:a=>kBand(revTot(a,dYear)),all:()=>A},
  // lead: un filtro per colonna; i valori vuoti si filtrano come "(vuoto)"
  lName:{o:lst,k:"name",l:"Azienda",opts:()=>lOpts("name"),v:x=>x.name,all:()=>L},
  lContact:{o:lst,k:"contact",l:"Referente",opts:()=>lOpts("contact"),v:x=>x.contact||VUOTO,all:()=>L},
  lRole:{o:lst,k:"role",l:"Ruolo",opts:()=>lOpts("role"),v:x=>x.role||VUOTO,all:()=>L},
  lEmail:{o:lst,k:"email",l:"Mail referente",opts:()=>lOpts("email"),v:x=>x.email||VUOTO,all:()=>L},
  lProd:{o:lst,k:"prodotti",l:"Prodotto di interesse",opts:()=>lOpts("prodotti"),vs:x=>x.prodotti&&x.prodotti.length?x.prodotti:[VUOTO],all:()=>L},
  lOwner:{o:lst,k:"owner",l:"Owner",opts:()=>lOpts("owner"),v:x=>x.owner||"TBD",all:()=>L},
  lFonte:{o:lst,k:"fonte",l:"Fonte",opts:()=>lOpts("fonte"),v:x=>x.fonte||VUOTO,all:()=>L},
  lStato:{o:lst,k:"stato",l:"Stato",opts:()=>LEAD_STATI,v:x=>x.stato||"Da contattare",all:()=>L,def:LAPERTI,quick:[["Aperti",LAPERTI],["Tutti",LEAD_STATI],["Nessuno",[]]],defLabel:"Aperti"}
};
const LMS=["lName","lContact","lRole","lEmail","lProd","lOwner","lFonte","lStato"];
const msVals=(m,r)=>m.vs?m.vs(r):[m.v(r)];
function lOpts(k){const id=LMS.find(i=>MS[i].k===k),m=MS[id],s=new Set();for(const x of L)for(const v of msVals(m,x))s.add(v);
  if(k==="prodotti")PRODOTTI.forEach(p=>s.add(p));
  return[...s].sort((a,b)=>a===VUOTO?1:b===VUOTO?-1:a==="TBD"?1:b==="TBD"?-1:a.localeCompare(b,"it",{sensitivity:"base"}))}
let msOpen="";
// Dentro lo stesso filtro vale "o", tra filtri diversi vale "e". La fase si confronta sempre con l'elenco scelto.
const msPass=(ids,r)=>ids.every(id=>{const m=MS[id],s=m.o[m.k],v=msVals(m,r);return m.def?v.some(x=>s.includes(x)):!s.length||v.some(x=>s.includes(x))});
function msLabel(m){const s=m.o[m.k];
  if(m.def){const lead=!!m.defLabel;if(same(s,m.def))return"Aperti";if(!s.length)return lead?"Nessuno":"Nessuna";if(same(s,m.opts()))return lead?"Tutti":"Tutte"}
  else if(!s.length)return"Tutti";
  return s.length<=2?s.join(", "):`${s.length} selezionati`}
function msDraw(id){
  const m=MS[id],s=m.o[m.k],on=m.def?!same(s,m.def):s.length>0,open=msOpen===id,box=$(id);if(!box)return;
  box.innerHTML=`<button type="button" class="${on?"on":""}" data-ms aria-haspopup="true" aria-expanded="${open}" title="${esc(m.l)}: ${esc(msLabel(m))}"><span>${esc(m.l)}: <b>${esc(msLabel(m))}</b></span></button>`
    +(open?`<div class="pop" role="group" aria-label="Filtra per ${esc(m.l.toLowerCase())}">${msBody(id)}</div>`:"");
  if(open)popFit(box.querySelector(".pop"),box);
}
// contenuto del menu di un filtro (scelte rapide, ricerca, valori): usato dai pulsanti e dai menu delle intestazioni
function msBody(id){
  const m=MS[id],s=m.o[m.k],cnt=o=>m.all().filter(r=>msVals(m,r).includes(o)).length,O=m.opts(),long=O.length>8;
  return `<div class="qa">${(m.quick||[["Togli filtro (tutti)",[]]]).map(([l],i)=>`<button type="button" data-quick="${i}">${l}</button>`).join("")}</div>
      ${long?`<input type="search" class="ps" placeholder="Cerca in ${esc(m.l.toLowerCase())}…" aria-label="Cerca tra i valori">`:""}
      ${O.map(o=>`<label><input type="checkbox" value="${esc(o)}" ${s.includes(o)?"checked":""}><span>${esc(o)}</span><small>${cnt(o)}</small></label>`).join("")}`}
// tiene il menu dentro lo schermo a destra
function popFit(pop,anchor){const r=pop.getBoundingClientRect(),w=document.documentElement.clientWidth;if(r.right>w-8)pop.style.left=Math.max(8-anchor.getBoundingClientRect().left,w-8-r.right)+"px"}
// il riquadro del filtro aperto: il menu dell'intestazione se c'è, altrimenti il pulsante nella barra
const mid=box=>box.dataset.mid||box.id;
const msBox=id=>document.querySelector(`.msx[data-mid="${id}"]`)||$(id);
function msRefresh(id){const o=MS[id].o;o===st?renderClienti():o===lst?renderLead():renderProspect()}
function msClose(focus){if(!msOpen)return;const id=msOpen;msOpen="";msDraw(id);if(focus)$(id).querySelector("[data-ms]").focus()}
document.addEventListener("click",e=>{
  if(hm&&e.target.isConnected&&!e.target.closest(".hpop,th[data-s]"))hmClose();
  const box=e.target.closest(".ms,.msx");
  if(!box){if(e.target.isConnected)msClose();return}
  const m=MS[mid(box)];if(!m)return;
  if(e.target.closest("[data-ms]")){const was=msOpen;msOpen=was===box.id?"":box.id;if(was&&was!==box.id)msDraw(was);msDraw(box.id);box.querySelector(".pop input")?.focus();return}
  if(e.target.closest(".pop .ps"))return;
  const q=e.target.closest("[data-quick]");
  if(q){const i=q.dataset.quick,id=mid(box);m.o[m.k]=[...(m.quick||[[0,[]]])[+i][1]];msRefresh(id);msBox(id).querySelector(`[data-quick="${i}"]`)?.focus()}
});
document.addEventListener("change",e=>{
  const box=e.target.closest(".ms,.msx");if(!box||e.target.type!=="checkbox")return;
  const id=mid(box),m=MS[id],v=[...box.querySelectorAll(".pop input[type=checkbox]:checked")].map(i=>i.value),val=e.target.value;
  m.o[m.k]=!m.def&&v.length===m.opts().length?[]:v;   // tutte spuntate = nessun filtro
  const q=box.querySelector(".pop .ps")?.value||"";
  msRefresh(id);
  const nb=msBox(id),ps=nb.querySelector(".pop .ps");if(ps&&q){ps.value=q;msSearch(ps)}
  [...nb.querySelectorAll(".pop input[type=checkbox]")].find(i=>i.value===val)?.focus();
});
document.addEventListener("keydown",e=>{if(e.key!=="Escape")return;if(hm){e.stopPropagation();hmClose(true)}else if(msOpen){e.stopPropagation();msClose(true)}},true);
// ricerca dentro un menu lungo: nasconde le voci che non corrispondono (le scelte restano)
function msSearch(inp){const q=inp.value.trim().toLowerCase();for(const l of inp.closest(".msx,.pop").querySelectorAll("label"))l.hidden=!!q&&!l.textContent.toLowerCase().includes(q)}
document.addEventListener("input",e=>{if(e.target.matches(".pop .ps"))msSearch(e.target)});

// Colonne ordinabili: etichetta e valore da confrontare (null = vuoto, sempre in fondo).
// Quadrante, target, stato e fase seguono il loro ordine logico, non quello alfabetico.
const idx=(L,v)=>{const i=L.indexOf(v);return i<0?null:i};
const who=v=>v&&v!=="TBD"?v:null;
const SORT={
  clienti:{o:st,def:"Predefinito (#)",th:"#vClienti thead",cols:{
    n:["#",a=>a.n||null],name:["Cliente",a=>a.name],quad:["Quadrante",a=>idx(QUADS,quad(a))],target:["Quadrante target",a=>idx(QUADS,a.target)],
    act:["Azione",a=>act(quad(a))||null],curr:["Owner attuale",a=>who(a.curr)],future:["Future owner",a=>who(a.future)],stato:["Stato",a=>idx(STATI,a.stato||"Attivo")],close:["Firma contratto",a=>a.closeDate||null],rev:[()=>`Ricavi ${dYear}`,a=>revTot(a,dYear)]}},
  lead:{o:lst,def:"Predefinito (Azienda A→Z)",th:"#lTable thead",bar:"lSort",unit:"lead",cols:{
    name:["Azienda",x=>x.name],contact:["Referente",x=>x.contact],role:["Ruolo",x=>x.role],email:["Mail referente",x=>x.email],
    prodotti:["Prodotto di interesse",x=>(x.prodotti||[]).join(", ")],owner:["Owner",x=>who(x.owner)],fonte:["Fonte",x=>x.fonte||null],stato:["Stato",x=>idx(LEAD_STATI,x.stato)]}},
  prospect:{o:pst,def:"Predefinito (prossima azione)",th:"#pTable thead",cols:{
    name:["Azienda",p=>p.name],fase:["Fase",p=>idx(FASI,p.fase)],owner:["Owner",p=>who(p.owner)],fonte:["Fonte",p=>p.fonte||null],
    valore:["Valore stimato",p=>p.valore],prob:["Probabilità",p=>p.valore!=null||p.prob!=null?probOf(p):null],w:["Pesato",p=>p.valore!=null?weighted(p):null],
    next:["Prossima azione",p=>isOpen(p)&&p.nextDate||null],close:["Chiusura prevista",p=>p.closeDate||null]}}
};
const colLabel=c=>typeof c[0]==="function"?c[0]():c[0];
// Riordina sul posto; a parità resta l'ordine predefinito (il sort di JavaScript è stabile).
function sortRows(rows,view){
  const S=SORT[view],c=S.cols[S.o.sort];if(!c)return rows;
  const val=r=>{const v=c[1](r);return v===""||v==null?null:v};
  return rows.sort((a,b)=>{const x=val(a),y=val(b);if(x===null||y===null)return x===y?0:x===null?1:-1;
    return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),"it",{sensitivity:"base",numeric:true}))*S.o.dir});
}
// Filtri nelle intestazioni (stile Excel): colonna → filtro; colonne di testo ordinate "dalla A alla Z"
const FIDS={clienti:["fN","fName","fSub","fQuad","fAct","fTarget","fCurr","fOwner","fStato","fClose","fRev"],lead:LMS,prospect:["pName","pFase","pOwner","pFonte","pVal","pProb","pW","pNext","pClose"]};
const COLF={clienti:{n:"fN",name:["fName","fSub"],quad:"fQuad",act:"fAct",target:"fTarget",curr:"fCurr",future:"fOwner",stato:"fStato",close:"fClose",rev:"fRev"},lead:{name:"lName",contact:"lContact",role:"lRole",email:"lEmail",prodotti:"lProd",owner:"lOwner",fonte:"lFonte",stato:"lStato"},
  prospect:{name:"pName",fase:"pFase",owner:"pOwner",fonte:"pFonte",valore:"pVal",prob:"pProb",w:"pW",next:"pNext",close:"pClose"}};
const TXT={clienti:["name","act","curr","future"],lead:["name","contact","role","email","prodotti","owner","fonte"],prospect:["name","owner","fonte"]};
// un filtro restringe davvero se non mostra tutto (lo stato dei lead parte già da "Aperti")
const msActive=id=>{const m=MS[id],s=m.o[m.k];return m.def?!same(s,m.opts()):s.length>0};
let hm=null;   // menu di intestazione aperto: {view,k}
const CNT={};   // righe mostrate per vista, per "Mostra N" del pannello

// ---------- pannello Filtri (Kanban e tabelle da telefono) ----------
let fpView="";
const UNIT={lead:"lead",prospect:"prospect",clienti:"account"};
// nel Kanban le fasi sono già le colonne: niente filtro Fase
const fpIds=view=>FIDS[view].filter(id=>!(id==="pFase"&&pView==="kanban")&&!(id==="lStato"&&lView==="kanban"));
function fpDraw(){
  const d=$("fp"),view=fpView,b=d.querySelector(".fp-b"),top=b?b.scrollTop:0,
    qs=Object.fromEntries([...d.querySelectorAll("[data-fs]")].map(i=>[i.dataset.fs,i.value])),foc=document.activeElement,fk=d.contains(foc)?(foc.dataset.fv!=null?`[data-fid="${foc.closest("[data-fid]").dataset.fid}"] [data-fv="${CSS.escape(foc.dataset.fv)}"]`:foc.dataset.fs?`[data-fs="${foc.dataset.fs}"]`:foc.matches("[data-fq]")?`[data-fid="${foc.closest("[data-fid]").dataset.fid}"] [data-fq="${foc.dataset.fq}"]`:""):"";
  d.innerHTML=`<div class="fp-h"><h2 id="fpT">Filtri</h2><button type="button" class="fp-x" data-fclose aria-label="Chiudi">✕</button></div>
  <div class="fp-b">${fpIds(view).map(id=>{const m=MS[id],s=m.o[m.k],O=m.opts(),cnt=o=>m.all().filter(r=>msVals(m,r).includes(o)).length,long=O.length>12;
    return `<section class="fp-g" data-fid="${id}"><h3>${esc(m.l)}<span class="qa">${(m.quick||[["Tutti",[]]]).map(([l],i)=>`<button type="button" data-fq="${i}">${l}</button>`).join("")}</span></h3>
    ${long?`<input type="search" data-fs="${id}" placeholder="Cerca in ${esc(m.l.toLowerCase())}…" aria-label="Cerca in ${esc(m.l.toLowerCase())}">`:""}
    <div class="fp-v${long?" long":""}">${O.map(o=>`<button type="button" data-fv="${esc(o)}" aria-pressed="${s.includes(o)}">${esc(o)}<em>${cnt(o)}</em></button>`).join("")}</div></section>`}).join("")}</div>
  <div class="fp-f"><button type="button" class="lnk" data-fclr>Azzera tutto</button><button type="button" class="btn pri" data-fclose>Mostra ${CNT[view]??0} ${UNIT[view]}</button></div>`;
  for(const [k,v] of Object.entries(qs)){const i=d.querySelector(`[data-fs="${k}"]`);if(i&&v){i.value=v;fpSearch(i)}}
  d.querySelector(".fp-b").scrollTop=top;if(fk)d.querySelector(fk)?.focus();
}
function fpSearch(i){const q=i.value.trim().toLowerCase();for(const b of i.closest(".fp-g").querySelectorAll("[data-fv]"))b.hidden=!!q&&!b.dataset.fv.toLowerCase().includes(q)}
function fpOpen(view){fpView=view;msClose();hm=null;fpDraw();$("fp").showModal();$("fp").querySelector(".fp-x").focus()}
document.addEventListener("click",e=>{const b=e.target.closest("[data-fp]");if(b)fpOpen(b.dataset.fp)});
$("fp").addEventListener("click",e=>{
  const d=$("fp");if(e.target===d){d.close();return}   // clic sullo sfondo
  if(e.target.closest("[data-fclose]")){d.close();return}
  if(e.target.closest("[data-fclr]")){resetF(fpView);sortRefresh(fpView);return}
  const g=e.target.closest("[data-fid]");if(!g)return;const id=g.dataset.fid,m=MS[id];
  const q=e.target.closest("[data-fq]");if(q){m.o[m.k]=[...(m.quick||[[0,[]]])[+q.dataset.fq][1]];msRefresh(id);return}
  const v=e.target.closest("[data-fv]");if(!v)return;const val=v.dataset.fv,s=m.o[m.k];
  let nx=s.includes(val)?s.filter(x=>x!==val):[...s,val];
  if(!m.def&&nx.length===m.opts().length)nx=[];   // tutti scelti = nessun filtro
  m.o[m.k]=nx;msRefresh(id);
});
$("fp").addEventListener("input",e=>{if(e.target.matches("[data-fs]"))fpSearch(e.target)});
$("fp").addEventListener("close",()=>{const v=fpView;fpView="";document.querySelector(`[data-fp="${v}"]`)?.focus()});
function hmClose(focus){if(!hm)return;const {view,k}=hm;hm=null;sortRefresh(view);if(focus)document.querySelector(`${SORT[view].th} [data-sort="${k}"]`)?.focus()}
function drawSort(view,n,tot){
  const S=SORT[view],o=S.o,bar=$(S.bar||(view==="clienti"?"cSort":"pSort"));
  for(const th of document.querySelectorAll(`${S.th} th[data-s]`)){const k=th.dataset.s,on=o.sort===k,fids=[].concat(COLF[view][k]||[]),b=th.querySelector("[data-sort]");
    th.setAttribute("aria-sort",on?(o.dir>0?"ascending":"descending"):"none");th.querySelector(".ar").textContent=on?(o.dir>0?"▲":"▼"):"";
    if(!b.querySelector(".fi"))b.insertAdjacentHTML("beforeend",`<span class="fi" aria-hidden="true">▾</span>`);
    th.classList.toggle("flt",fids.some(msActive));
    const open=!!hm&&hm.view===view&&hm.k===k;b.setAttribute("aria-haspopup","true");b.setAttribute("aria-expanded",String(open));
    th.querySelector(".hpop")?.remove();
    if(open){const t=TXT[view].includes(k),lab=colLabel(S.cols[k]);
      th.insertAdjacentHTML("beforeend",`<div class="pop hpop" role="group" aria-label="Ordina e filtra ${esc(lab)}">
        <div class="tt">Ordina</div>
        <button type="button" class="hs${on&&o.dir>0?" on":""}" data-hs="1">↑ ${t?"Dalla A alla Z":"Crescente"}</button>
        <button type="button" class="hs${on&&o.dir<0?" on":""}" data-hs="-1">↓ ${t?"Dalla Z alla A":"Decrescente"}</button>
        ${on?`<button type="button" class="hs" data-hs="0">Ordine predefinito</button>`:""}
        ${fids.map(id=>`<div class="msx" data-mid="${id}"><div class="tt sep">Filtra ${esc(MS[id].l.toLowerCase())}</div>${msBody(id)}</div>`).join("")}</div>`);
      popFit(th.querySelector(".hpop"),th)}
  }
  CNT[view]=n;
  const fb=document.querySelector(`[data-fp="${view}"]`),nAct=fpIds(view).filter(msActive).length;
  fb.innerHTML=`⚲ Filtri${nAct?` <b>${nAct}</b>`:""}`;fb.classList.toggle("on",nAct>0);
  if(fpView===view&&$("fp").open)fpDraw();
  const chips=fpIds(view).filter(msActive).map(id=>{const m=MS[id];return `<span class="fchip">${esc(m.l)}: <b>${esc(msLabel(m))}</b><button type="button" data-chip="${id}" aria-label="Togli il filtro ${esc(m.l)}">×</button></span>`}).join("");
  bar.innerHTML=`<span class="fchips">${chips?`<span class="sm">Filtri:</span>${chips}`:`<span class="sm fhint">Clicca un'intestazione per ordinare o filtrare</span>`}</span><label>Ordina per <select data-sk aria-label="Ordina per"><option value="">${S.def}</option>${Object.entries(S.cols).map(([k,c])=>`<option value="${k}" ${o.sort===k?"selected":""}>${esc(colLabel(c))}</option>`).join("")}</select></label>
    <button type="button" class="dir" data-sd ${o.sort?"":"disabled"} aria-label="Direzione: ${o.sort&&o.dir<0?"decrescente":"crescente"}">${o.sort&&o.dir<0?"▼ Decrescente":"▲ Crescente"}</button>
    <span class="cnt">${n} di ${tot} ${S.unit||(view==="clienti"?"account":"prospect")}</span>`;
}
function sortRefresh(view){view==="clienti"?renderClienti():view==="lead"?renderLead():renderProspect()}
for(const view of["lead","clienti","prospect"]){
  const S=SORT[view],o=S.o;
  document.querySelector(S.th).addEventListener("click",e=>{
    const h=e.target.closest("[data-hs]");
    if(h){const k=hm.k,d=+h.dataset.hs;if(d){o.sort=k;o.dir=d}else o.sort="";hmClose(true);return}
    const b=e.target.closest("[data-sort]");if(!b)return;const k=b.dataset.sort;
    msClose();const was=hm&&hm.view===view&&hm.k===k;hm=was?null:{view,k};sortRefresh(view);
    if(!was)document.querySelector(`${S.th} .hpop button`)?.focus();else document.querySelector(`${S.th} [data-sort="${k}"]`).focus()});
  const bar=$(S.bar||(view==="clienti"?"cSort":"pSort"));
  bar.addEventListener("change",e=>{if(e.target.matches("[data-sk]")){o.sort=e.target.value;o.dir=1;sortRefresh(view);bar.querySelector("[data-sk]").focus()}});
  bar.addEventListener("click",e=>{if(e.target.closest("[data-sd]")){o.dir*=-1;sortRefresh(view);bar.querySelector("[data-sd]").focus()}
    const c=e.target.closest("[data-chip]");if(c){const m=MS[c.dataset.chip];m.o[m.k]=m.def?[...m.opts()]:[];sortRefresh(view)}});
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
function closeAll(keepScrim){for(const d of document.querySelectorAll(".dr")){d.classList.remove("open");d.setAttribute("aria-hidden","true")}if(!keepScrim)document.body.classList.remove("open");editing=null;pEditing=null;lEditing=null}

// ---------- Lista per Outlook ----------
// Le mail dei contatti delle aziende in vista (filtri e ricerca compresi) arrivano alla mail di chi è entrato con
// Microsoft, pronte da incollare in Ccn. Qui si contano soltanto: la lista vera la costruisce il server dai dati salvati.
const SHOWN={lead:[],prospect:[],clienti:[]},OLK_L={lead:"Lead",prospect:"Prospect",clienti:"Clienti"};
let olkKind="",olkMe="";
const olkCts=x=>Array.isArray(x.contacts)?x.contacts:(x.contact||x.email)?[{name:x.contact||"",role:x.role||"",email:x.email||"",primary:true}]:[];
function olkFiltri(k){
  const f=[];
  if(k==="clienti"&&cView==="contratti"){if($("cYear").value)f.push(`contratti firmati nel ${$("cYear").value==="none"?"(senza data)":$("cYear").value}`)}
  else f.push(...fpIds(k).filter(msActive).map(id=>`${MS[id].l}: ${msLabel(MS[id])}`));
  const q=(k==="clienti"?st.q:k==="lead"?lst.q:pst.q).trim();if(q)f.push(`ricerca “${q}”`);
  if(k==="prospect"){if(pArch)f.push("convertiti in cliente");if(pst.due)f.push("prossima azione scaduta");if(pst.special)f.push(pst.special==="late"?"chiusura scaduta":"senza data di chiusura")}
  return f.join(" · ");
}
// Persone scelte (per mail, minuscola): la stessa mail in due aziende si spunta una volta sola.
let olkPick=new Set();
const olkMail=c=>(c.email||"").trim().toLowerCase();
function olkSum(){
  const items=SHOWN[olkKind],all=new Set(),no=[];
  for(const x of items)for(const c of olkCts(x))c.email?all.add(olkMail(c)):no.push(`${c.name||c.phone} – ${x.name}`);
  const n=[...olkPick].filter(e=>all.has(e)).length;
  for(const i of $("olkB").querySelectorAll("input[data-m]"))i.checked=olkPick.has(i.dataset.m);
  for(const g of $("olkB").querySelectorAll("[data-co]")){const ms=[...g.parentNode.querySelectorAll(`input[data-m][data-g="${g.dataset.co}"]`)].map(i=>i.dataset.m),k=ms.filter(m=>olkPick.has(m)).length,cb=g.querySelector("input");
    cb.disabled=!ms.length;cb.checked=!!ms.length&&k===ms.length;cb.indeterminate=k>0&&k<ms.length}
  $("olkS").innerHTML=all.size?`<b>${n} ${n===1?"indirizzo":"indirizzi"}</b> ${n===1?"scelto":"scelti"} su ${all.size} con la mail`
    +(no.length?`<br><span class="w">${no.length} ${no.length===1?"contatto senza mail":"contatti senza mail"}</span> (${esc(no.slice(0,6).join(", "))}${no.length>6?"…":""})`:"")
    :`<b>Nessun indirizzo</b>: ${items.length?"i contatti di queste aziende non hanno la mail.":"non ci sono aziende in vista."} Aggiungi le mail nella scheda Contatti o cambia i filtri.`;
  $("olkSend").disabled=!n;$("olkSend").textContent=n?`✉ Invia ${n} ${n===1?"indirizzo":"indirizzi"}`:"✉ Invia la lista";
}
function olkOpen(k){
  olkKind=k;const items=[...SHOWN[k]].sort((a,b)=>String(a.name).localeCompare(b.name,"it")),f=olkFiltri(k);
  olkPick=new Set(items.flatMap(x=>olkCts(x).filter(c=>c.email).map(olkMail)));
  const ex=k==="prospect"?x=>x.fase:x=>x.stato;
  const list=items.filter(x=>olkCts(x).length).map((x,gi)=>`<div class="co" data-co="${gi}"><label><input type="checkbox" aria-label="Tutte le persone di ${esc(x.name)}">${esc(x.name)}</label><small>${esc(ex(x)||"")}</small></div>`
    +olkCts(x).map(c=>`<label class="pr ${c.email?"":"off"}" data-q="${esc([c.name,c.role,c.email,x.name].join(" ").toLowerCase())}"><input type="checkbox" ${c.email?`data-m="${esc(olkMail(c))}" data-g="${gi}"`:"disabled"}>
      <span><b>${esc(c.name||c.email||c.phone)}</b>${c.primary?`<span class="pp">★ Principale</span>`:""}${c.role?` <i>· ${esc(c.role)}</i>`:""}</span><em>${c.email?esc(c.email):"senza mail: non si può aggiungere"}</em></label>`).join("")).join("");
  $("olkB").innerHTML=`<p class="sub">Da <b>${OLK_L[k]}</b> come li vedi ora: <b>${items.length} ${items.length===1?"azienda":"aziende"}</b> · ${f?esc(f):"senza filtri"}</p>
    <fieldset><legend>Scegli le persone</legend>
    ${list?`<div class="ols"><div class="bar"><input type="search" id="olkQ" placeholder="Cerca nome, ruolo, mail…" aria-label="Cerca tra le persone">
      <span class="qs"><button type="button" class="lnkb" data-sel="all">Tutti</button><button type="button" class="lnkb" data-sel="pri">Solo principali</button><button type="button" class="lnkb" data-sel="none">Nessuno</button></span></div>${list}</div>`:""}</fieldset>
    <div class="sum" id="olkS"></div>
    <fieldset><legend>Arriva a</legend><div class="to"><span>A:</span><b>${esc(olkMe)}</b><i>la tua mail</i></div>
    <p class="sm">Nella mail trovi gli indirizzi da incollare in <b>Ccn</b> su Outlook, la tabella dei contatti e un file CSV per Excel.</p></fieldset>`;
  $("olkMsg").textContent="";olkSum();$("olk").showModal();
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-olk]");if(b)olkOpen(b.dataset.olk)});
$("olkB").addEventListener("change",e=>{
  const i=e.target;if(i.dataset.m){i.checked?olkPick.add(i.dataset.m):olkPick.delete(i.dataset.m)}
  else if(i.closest("[data-co]")){const g=i.closest("[data-co]").dataset.co;
    for(const m of $("olkB").querySelectorAll(`input[data-m][data-g="${g}"]`))i.checked?olkPick.add(m.dataset.m):olkPick.delete(m.dataset.m)}
  olkSum();
});
$("olkB").addEventListener("click",e=>{const b=e.target.closest("[data-sel]");if(!b)return;const a=b.dataset.sel;
  olkPick=new Set(a==="none"?[]:SHOWN[olkKind].flatMap(x=>olkCts(x).filter(c=>c.email&&(a==="all"||c.primary)).map(olkMail)));olkSum()});
$("olkB").addEventListener("input",e=>{if(e.target.id!=="olkQ")return;const q=e.target.value.trim().toLowerCase();
  for(const l of $("olkB").querySelectorAll("[data-q]"))l.hidden=!!q&&!l.dataset.q.includes(q);
  for(const g of $("olkB").querySelectorAll("[data-co]")){let n=g.nextElementSibling,any=false;while(n&&!n.dataset.co){if(n.dataset.q&&!n.hidden)any=true;n=n.nextElementSibling}g.hidden=!any}});
$("olkB").addEventListener("keydown",e=>{if(e.target.id==="olkQ"&&e.key==="Enter")e.preventDefault()});
$("olkSend").addEventListener("click",async()=>{
  $("olkSend").disabled=true;$("olkMsg").textContent="Invio…";
  try{const r=await api("/api/backup?action=lista",{method:"POST",body:{kind:olkKind,ids:SHOWN[olkKind].map(x=>x.id),emails:[...olkPick],filtri:olkFiltri(olkKind)}});
    $("olk").close();toast(`Lista mandata a ${r.to}: ${r.sent} ${r.sent===1?"indirizzo":"indirizzi"}.`,false)}
  catch(e){$("olkMsg").textContent=e.message;$("olkSend").disabled=false}
});

// ---------- Contatti: più persone per azienda (cliente, prospect, lead) ----------
// Ogni pannello lavora su una copia dei contatti, salvata con il pulsante Salva del pannello.
// In prospect e lead, Referente / Ruolo / Mail della scheda Dati sono il contatto principale.
const CC_COL=["#2A47C6","#7a4fb3","#c2571a","#2f855a","#b83280","#14263D"];
const ccOk=e=>!e||/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
function ctBox(pfx,legacy){
  const tabs=$(pfx+"Tabs"),form=tabs.closest("form"),box=$(pfx+"Ct");
  const L=legacy&&legacy.map(id=>$(id));
  let list=[],edit=null,fresh=false,pane="dati";
  const prim=()=>list.find(c=>c.primary);
  const ini=n=>String(n||"").replace(/@.*/,"").split(/[\s._-]+/).filter(Boolean).slice(0,2).map(w=>w[0]).join("").toUpperCase()||"?";
  const col=t=>CC_COL[[...String(t||"")].reduce((h,ch)=>(h*31+ch.charCodeAt(0))>>>0,7)%CC_COL.length];
  const fix=()=>{if(list.length&&!prim())list[0].primary=true};
  function fromLegacy(){
    if(!L)return;const v={name:L[0].value.trim(),role:L[1].value.trim(),email:L[2].value.trim()};let p=prim();
    if(!p){if(!v.name&&!v.role&&!v.email)return;p={phone:"",primary:true};list.unshift(p)}
    Object.assign(p,v);
    if(!p.name&&!p.email&&!p.phone){list=list.filter(c=>c!==p);fix();toLegacy()}
  }
  function toLegacy(){if(!L)return;const p=prim()||{};L[0].value=p.name||"";L[1].value=p.role||"";L[2].value=p.email||""}
  const card=(c,i)=>`<div class="cc" data-i="${i}"><span class="av" style="background:${col(c.name||c.email)}" aria-hidden="true">${esc(ini(c.name||c.email))}</span>
    <div class="ccb"><div class="n">${esc(c.name||c.email||c.phone)}</div>${c.role?`<div class="r">${esc(c.role)}</div>`:""}
    <div class="l">${c.email?`<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`:""}${c.email&&c.phone?" · ":""}${c.phone?`<a href="tel:${esc(c.phone.replace(/[^\d+]/g,""))}">${esc(c.phone)}</a>`:""}</div>
    <div class="cca"><button type="button" class="lnkb" data-ct="edit">Modifica</button>${c.primary?"":`<button type="button" class="lnkb" data-ct="prim">Rendi principale</button>`}<button type="button" class="lnkb" data-ct="del">Rimuovi</button></div></div>
    ${c.primary?`<span class="ccp">★ Principale</span>`:""}</div>`;
  const form1=(c,i)=>`<div class="cc ced" data-i="${i}"><div class="ccb">
    <div class="row2"><label class="f"><span>Nome e cognome</span><input data-f="name" maxlength="60" value="${esc(c.name||"")}" placeholder="es. Marco Bianchi"></label>
      <label class="f"><span>Ruolo</span><input data-f="role" maxlength="60" value="${esc(c.role||"")}" placeholder="es. IT Manager"></label></div>
    <div class="row2"><label class="f"><span>Mail</span><input data-f="email" type="text" inputmode="email" autocomplete="off" maxlength="120" value="${esc(c.email||"")}" placeholder="es. m.bianchi@azienda.it"></label>
      <label class="f"><span>Telefono</span><input data-f="phone" type="tel" maxlength="40" value="${esc(c.phone||"")}" placeholder="es. +39 335 123 4567"></label></div>
    <p class="msg" data-ccmsg></p>
    <div class="cca"><button type="button" class="btn pri" data-ct="ok">Fatto</button><button type="button" class="btn" data-ct="cancel">Annulla</button></div></div></div>`;
  function draw(){
    $(pfx+"CtN").textContent=list.length;
    box.innerHTML=`<div class="cch"><span>Persone · ${list.length}</span><button type="button" class="lnkb" data-ct="add"${edit!=null?" disabled":""}>+ Aggiungi contatto</button></div>`
      +(list.map((c,i)=>i===edit?form1(c,i):card(c,i)).join("")||`<p class="sm">Nessun contatto: aggiungi le persone con cui parlate in questa azienda.</p>`)
      +`<p class="sm">${pfx==="p"?"Il contatto principale è il Referente della scheda Dati. Convertendo il prospect in contratto, i contatti passano al cliente."
        :pfx==="l"?"Il contatto principale è il Referente della scheda Dati. Passando il lead a prospect, i contatti vanno con lui."
        :"Qui arrivano anche i contatti dei prospect convertiti in contratto."}</p>`;
  }
  // Chiude il contatto in modifica: false (con messaggio) se i dati non vanno.
  function commit(){
    if(edit==null)return true;
    const el=box.querySelector(".ced"),v={};for(const i of el.querySelectorAll("[data-f]"))v[i.dataset.f]=i.value.trim();
    const msg=t=>{el.querySelector("[data-ccmsg]").textContent=t;return false};
    if(!v.name&&!v.email&&!v.phone)return msg("Scrivi almeno il nome, la mail o il telefono.");
    if(!ccOk(v.email))return msg("La mail non è valida.");
    Object.assign(list[edit],v);edit=null;fresh=false;fix();toLegacy();draw();return true;
  }
  function cancel(){if(fresh)list.splice(edit,1);edit=null;fresh=false;fix();toLegacy();draw()}
  function show(p){
    if(p!=="ct"&&!commit())return;
    if(p==="ct"){fromLegacy();draw()}
    pane=p;form.classList.toggle("ctOn",p==="ct");form.classList.toggle("atOn",p==="at");form.classList.toggle("mdOn",p==="md");if(p==="at")atList(pfx);if(p==="md")mdDraw(pfx);
    for(const b of tabs.querySelectorAll("[data-pane]")){const on=b.dataset.pane===p;b.classList.toggle("on",on);b.setAttribute("aria-selected",on)}
  }
  function openEdit(i){edit=i;draw();box.querySelector(".ced [data-f]")?.focus()}
  tabs.addEventListener("click",e=>{const b=e.target.closest("[data-pane]");if(b)show(b.dataset.pane)});
  box.addEventListener("click",e=>{
    const b=e.target.closest("[data-ct]");if(!b)return;const a=b.dataset.ct,i=+(b.closest("[data-i]")?.dataset.i);
    if(a==="add"){if(!commit())return;list.push({name:"",role:"",email:"",phone:"",primary:!list.length});fresh=true;openEdit(list.length-1)}
    else if(a==="ok")commit();
    else if(a==="cancel")cancel();
    else if(edit!=null&&!commit())return;
    else if(a==="edit")openEdit(i);
    else if(a==="prim"){list.forEach((c,j)=>c.primary=j===i);toLegacy();draw()}
    else if(a==="del"){const c=list[i];list.splice(i,1);fix();toLegacy();draw();
      toast(`Contatto “${c.name||c.email||c.phone}” rimosso: si salva con Salva.`,()=>{list.forEach(x=>x.primary=x.primary&&!c.primary);list.splice(i,0,c);fix();toLegacy();draw()})}
  });
  box.addEventListener("keydown",e=>{
    if(!e.target.closest(".ced"))return;
    if(e.key==="Enter"){e.preventDefault();commit()}
    else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel()}
  });
  return {
    show,
    load(x){x=x||{};
      list=Array.isArray(x.contacts)?JSON.parse(JSON.stringify(x.contacts)):(x.contact||x.role||x.email)?[{name:x.contact||"",role:x.role||"",email:x.email||"",phone:"",primary:true}]:[];
      edit=null;fresh=false;fix();show("dati");$(pfx+"CtN").textContent=list.length;box.innerHTML="";atOpen(pfx,x.id?x:null);
    },
    // Contatti da salvare; se uno è ancora in modifica e non va bene, mostra la scheda Contatti e lancia l'errore.
    read(){
      if(edit!=null&&!commit()){show("ct");throw new Error("Controlla il contatto in modifica nella scheda Contatti.")}
      if(L&&!ccOk(L[2].value.trim()))throw new Error("La mail del referente non è valida.");
      fromLegacy();if(pane==="ct")draw();
      return list.map(({id,...c})=>id?{id,...c}:c);
    },
  };
}
const ctE=ctBox("e"),ctP=ctBox("p",["p_contact","p_role","p_email"]),ctL=ctBox("l",["l_contact","l_role","l_email"]);

// ---------- Attività: chiamate, incontri, mail, note e cose da fare di clienti, prospect e lead ----------
// Ogni voce si salva subito (non con Salva). Per i prospect "Prossima azione / Entro il" è il primo Da fare aperto:
// il server li tiene allineati e restituisce il nuovo updatedAt del prospect, che qui si aggiorna per non avere conflitti.
let ACT=[];
const AT_KIND={e:"account",p:"prospect",l:"lead"},AT_PFX={account:"e",prospect:"p",lead:"l"};
const AT_TY=[["call","📞","Chiamata"],["meet","🤝","Incontro"],["mail","✉","Mail"],["note","📝","Nota"],["todo","☐","Da fare"]];
const AT_ICO={call:"📞",meet:"🤝",mail:"✉",note:"📝",todo:"☐",sys:"⇢"},AT_LBL={call:"Chiamata",meet:"Incontro",mail:"Mail",note:"Nota",todo:"Da fare"};
const atSt={e:{ref:null,type:"call",edit:null},p:{ref:null,type:"call",edit:null},l:{ref:null,type:"call",edit:null}};
const atMine=a=>!!a.by&&a.type!=="sys"&&(a.by.e||"")===String(olkMe||"").toLowerCase();
const atOf=(kind,ref)=>ACT.filter(a=>a.kind===kind&&a.ref===ref);
const atOpenTodos=(kind,ref)=>atOf(kind,ref).filter(a=>a.type==="todo"&&!a.done).sort((x,y)=>(x.due||"9999")<(y.due||"9999")?-1:(x.due||"9999")>(y.due||"9999")?1:x.createdAt-y.createdAt);
const atTxt=t=>esc(t).replace(/(^|[^\w.@])@([\w.-]*\w)/g,'$1<span class="mz">@$2</span>').replace(/\n/g,"<br>");
const atWhen=ms=>{const d=new Date(ms);return d.toLocaleDateString("it-IT",{day:"2-digit",month:"2-digit",year:"2-digit"})+" "+d.toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"})};
const atDue=s=>{if(!s)return"";const n=dayN(s)-dayN(today());
  return n<0?`<span class="late">scaduta da ${ggTxt(-n)}</span> · ${fmtDay(s).slice(0,5)}`:n===0?"entro oggi":n===1?"entro domani":n<7?"entro "+WD[new Date(s+"T12:00").getDay()].slice(0,3)+" "+fmtDay(s).slice(0,5):"entro il "+fmtDay(s)};
// Il compositore è fisso nel pannello (così il campo ha le menzioni con @); le liste si ridisegnano.
for(const pfx of "epl")$(pfx+"At").innerHTML=`<div class="cmp"><div class="ty" role="radiogroup" aria-label="Tipo di attività">${AT_TY.map(([k,i,l])=>`<button type="button" role="radio" data-ty="${k}">${i} ${l}</button>`).join("")}</div>
  <div class="mnf"><textarea id="${pfx}Atx" maxlength="2000" aria-label="Testo dell'attività"></textarea></div><p class="mhint" id="${pfx}AtxH"></p>
  <div class="rw"><label data-w="date">Quando <input type="date" data-f="date"></label><label data-w="due">Entro il <input type="date" data-f="due"></label>
  <label data-w="due">Assegnata a <select data-f="assignee"></select></label>
  <span class="sp"></span><button type="button" class="btn" data-at="cancel" hidden>Annulla</button><button type="button" class="btn pri" data-at="save">Registra</button></div>
  <p class="msg" data-atmsg role="status"></p></div><div class="atl"></div><div class="atn"></div>`;
const atBox=pfx=>$(pfx+"At"),atCmp=pfx=>atBox(pfx).querySelector(".cmp");
function atOwner(pfx){const x=atSt[pfx].ref;return !x?"":pfx==="e"?x.curr||x.future||"":x.owner||""}
function atSetType(pfx,t){const st=atSt[pfx],c=atCmp(pfx);st.type=t;
  for(const b of c.querySelectorAll("[data-ty]")){const on=b.dataset.ty===t;b.classList.toggle("on",on);b.setAttribute("aria-checked",on);b.disabled=!!st.edit&&!on}
  for(const w of c.querySelectorAll("[data-w]"))w.hidden=(w.dataset.w==="due")!==(t==="todo");
  $(pfx+"Atx").placeholder=t==="todo"?"Cosa c'è da fare? (es. inviare offerta aggiornata)":"Cosa è successo? Puoi taggare un collega con @";
  c.querySelector('[data-at="save"]').textContent=st.edit?"Salva modifica":t==="todo"?"Aggiungi":"Registra";
  c.querySelector('[data-at="cancel"]').hidden=!st.edit}
function atReset(pfx,keepType){const st=atSt[pfx],c=atCmp(pfx);st.edit=null;$(pfx+"Atx").value="";
  c.querySelector('[data-f="date"]').value=today();c.querySelector('[data-f="due"]').value="";
  const me=tMe[0]||"",os=owners().filter(o=>o!=="TBD"),own=atOwner(pfx),def=own&&own!=="TBD"?own:me;if(def&&!os.includes(def))os.unshift(def);
  c.querySelector('[data-f="assignee"]').innerHTML=`<option value="">—</option>`+os.map(o=>`<option ${o===def?"selected":""}>${esc(o)}</option>`).join("");
  c.querySelector("[data-atmsg]").textContent="";atSetType(pfx,keepType?st.type:"call");mnReset(pfx+"Atx")}
// All'apertura della scheda (anche nuova: lì le attività si aggiungono dopo il primo salvataggio).
function atOpen(pfx,x){atSt[pfx].ref=x||null;atReset(pfx);atCount(pfx);atList(pfx)}
function atCount(pfx){const x=atSt[pfx].ref,n=x?atOpenTodos(AT_KIND[pfx],x.id).length:0,i=$(pfx+"AtN");i.textContent=n;i.hidden=!n}
function atList(pfx){
  const x=atSt[pfx].ref,box=atBox(pfx);atCount(pfx);
  box.querySelector(".cmp").hidden=!x;
  if(!x){box.querySelector(".atl").innerHTML=`<p class="sm">Salva prima la scheda: poi qui potrai registrare chiamate, incontri, mail, note e cose da fare.</p>`;box.querySelector(".atn").innerHTML="";return}
  const all=atOf(AT_KIND[pfx],x.id),todo=atOpenTodos(AT_KIND[pfx],x.id),st=atSt[pfx];
  const tl=all.filter(a=>a.type!=="chg"&&(a.type!=="todo"||a.done)).sort((a,b)=>(b.type==="todo"?b.doneAt||b.updatedAt:b.createdAt)-(a.type==="todo"?a.doneAt||a.updatedAt:a.createdAt));
  const act=a=>atMine(a)&&st.edit!==a.id?`<span class="x"><button type="button" class="lnkb" data-at="edit" data-id="${esc(a.id)}">Modifica</button> <button type="button" class="lnkb" data-at="del" data-id="${esc(a.id)}">Elimina</button></span>`:"";
  const ev=a=>{
    if(a.type==="sys")return `<div class="ev sys"><span class="dot" aria-hidden="true">⇢</span><div class="h">Automatico · ${esc(atWhen(a.createdAt))}</div><p>${esc(a.text)}${a.by&&a.by.n?` <span class="wh">(${esc(a.by.n)})</span>`:""}</p></div>`;
    if(a.type==="todo")return `<div class="ev done"><span class="dot" aria-hidden="true">✔</span><div class="h"><b>${esc(a.doneBy||"")}</b> · Da fare completato · ${esc(atWhen(a.doneAt||a.updatedAt))}${act(a)}</div><p><label class="undo"><input type="checkbox" checked data-at="tick" data-id="${esc(a.id)}" aria-label="Riapri"> ${atTxt(a.text)}</label></p></div>`;
    const day=a.date&&a.date!==new Date(a.createdAt).toISOString().slice(0,10)?fmtDay(a.date):atWhen(a.createdAt);
    return `<div class="ev"><span class="dot" aria-hidden="true">${AT_ICO[a.type]||"•"}</span><div class="h"><b>${esc(a.by?a.by.n:"")}</b> · ${AT_LBL[a.type]||""} · ${esc(day)}${act(a)}</div><p>${atTxt(a.text)}</p></div>`};
  const td=a=>`<div class="td"><input type="checkbox" data-at="tick" data-id="${esc(a.id)}" aria-label="Fatto: ${esc(a.text)}"><div class="tx">${atTxt(a.text)}<div class="m">${[atDue(a.due),a.by?"da "+esc(a.by.n):""].filter(Boolean).join(" · ")}${act(a)}</div></div>${a.assignee?`<span class="who">${esc(a.assignee)}</span>`:""}</div>`;
  box.querySelector(".atl").innerHTML=`<div class="ah">Da fare · ${todo.length}</div>${todo.length?todo.map(td).join(""):`<p class="sm">Niente da fare in sospeso.</p>`}
    <div class="ah">Cronologia</div>${tl.length?`<div class="tline">${tl.map(ev).join("")}</div>`:`<p class="sm">Nessuna attività registrata.</p>`}`;
  box.querySelector(".atn").innerHTML=`<p class="sm">Ogni voce si salva subito, senza premere Salva. Si modifica o cancella solo la propria.${pfx==="p"?" Il primo Da fare aperto è la Prossima azione della scheda Dati.":""}</p>`;
}
// ---------- Modifiche: chi ha cambiato cosa in questa scheda (registrate dal server a ogni Salva) ----------
function mdDraw(pfx){
  const x=atSt[pfx].ref,box=$(pfx+"Md");
  if(!x){box.innerHTML=`<p class="sm">Le modifiche si registrano dal primo salvataggio della scheda.</p>`;return}
  const list=atOf(AT_KIND[pfx],x.id).filter(a=>a.type==="chg").sort((a,b)=>b.createdAt-a.createdAt);
  const long=c=>c.l==="Note"||/\n/.test(c.a+c.b)||c.a.length+c.b.length>90;
  const row=c=>long(c)?`<li class="lg"><span class="k">${esc(c.l)}</span><div class="pd"><div><small>Prima</small><p>${c.a?esc(c.a).replace(/\n/g,"<br>"):"<i>vuoto</i>"}</p></div><div><small>Dopo</small><p>${c.b?esc(c.b).replace(/\n/g,"<br>"):"<i>vuoto</i>"}</p></div></div></li>`
    :`<li><span class="k">${esc(c.l)}</span><span class="v">${c.a&&c.b?`<s>${esc(c.a)}</s> → <b>${esc(c.b)}</b>`:c.b?(/aggiunto$/.test(c.l)?"":`<i>vuoto</i> → `)+`<b>${esc(c.b)}</b>`:`<s>${esc(c.a)}</s>`+(/tolto$/.test(c.l)?"":` → <i>vuoto</i>`)}</span></li>`;
  box.innerHTML=`<div class="ah">Modifiche · ${list.length}</div>`+(list.length?`<div class="tline">${list.map(a=>`<div class="ev chg"><span class="dot" aria-hidden="true">✎</span><div class="h"><b>${esc(a.by?a.by.n:"")}</b> · ${esc(atWhen(a.createdAt))}</div><ul>${(a.changes||[]).map(row).join("")}</ul></div>`).join("")}</div>`
    :`<p class="sm">Nessuna modifica registrata. Da ora, a ogni Salva qui compare chi ha cambiato cosa, con il valore di prima e di dopo.</p>`)
    +`<p class="sm">Si registrano da sole a ogni Salva della scheda: non si modificano e non si cancellano.</p>`;
}
// Dopo il polling: ridisegna le schede aperte (non mentre si sta modificando una voce).
function atRefresh(){for(const pfx of "epl"){const x=atSt[pfx].ref;if(!x||!$(pfx==="e"?"dr":pfx==="p"?"prDr":"leDr").classList.contains("open"))continue;atCount(pfx);if(!atSt[pfx].edit)atList(pfx);if(atBox(pfx).closest("form").classList.contains("mdOn"))mdDraw(pfx)}}
// Il prospect è cambiato sul server (Prossima azione allineata): aggiorna campi e versione senza toccare il resto.
function atSyncPr(updatedAt){
  if(!updatedAt||!pEditing)return;const f=atOpenTodos("prospect",pEditing.id)[0];
  const na=f?String(f.text).slice(0,200):"",nd=f?f.due||"":"";
  for(const o of[pEditing,P.find(p=>p.id===pEditing.id)])if(o){o.updatedAt=updatedAt;o.nextAction=na;o.nextDate=nd;o.naTodo=f?f.id:""}
  $("p_next").value=na;$("p_nextDate").value=nd;
}
async function atCall(pfx,path,opt,msgEl){
  try{return await api("/api/mentions?r=att"+path,opt)}
  catch(e){(msgEl||atCmp(pfx).querySelector("[data-atmsg]")).textContent=e.message;return null}
}
function atPut(it){const i=ACT.findIndex(a=>a.id===it.id);if(i<0)ACT.push(it);else ACT[i]=it}
for(const pfx of "epl"){
  const box=atBox(pfx),c=atCmp(pfx);
  c.querySelector(".ty").addEventListener("click",e=>{const b=e.target.closest("[data-ty]");if(b&&!b.disabled){atSetType(pfx,b.dataset.ty);$(pfx+"Atx").focus()}});
  c.querySelector('[data-at="cancel"]').addEventListener("click",()=>{atReset(pfx);atList(pfx)});
  const save=async()=>{
    const st=atSt[pfx],x=st.ref;if(!x)return;const t=$(pfx+"Atx").value.trim(),m=c.querySelector("[data-atmsg]");
    if(!t){m.textContent=st.type==="todo"?"Scrivi cosa c'è da fare.":"Scrivi cosa è successo.";$(pfx+"Atx").focus();return}
    const v={text:t,date:c.querySelector('[data-f="date"]').value,due:c.querySelector('[data-f="due"]').value,assignee:c.querySelector('[data-f="assignee"]').value};
    const b=c.querySelector('[data-at="save"]');b.disabled=true;m.textContent="Salvataggio…";
    const r=st.edit?await atCall(pfx,"&id="+encodeURIComponent(st.edit),{method:"PUT",body:v}):await atCall(pfx,"",{method:"POST",body:{kind:AT_KIND[pfx],ref:x.id,type:st.type,...v}});
    b.disabled=false;if(!r)return;
    atPut(r.item);if(pfx==="p")atSyncPr(r.updatedAt);
    const was=st.edit;atReset(pfx,!was);atList(pfx);render();
    toast(was?"Attività modificata.":st.type==="todo"?"Da fare aggiunto.":"Attività registrata.",false);
  };
  c.querySelector('[data-at="save"]').addEventListener("click",save);
  $(pfx+"Atx").addEventListener("keydown",e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();save()}});
  box.addEventListener("change",async e=>{const i=e.target.closest('[data-at="tick"]');if(!i)return;
    i.disabled=true;const r=await atCall(pfx,`&id=${encodeURIComponent(i.dataset.id)}&done=${i.checked?1:0}`,{method:"PUT",body:{}},box.querySelector("[data-atmsg]"));
    if(!r){i.checked=!i.checked;i.disabled=false;return}
    atPut(r.item);if(pfx==="p")atSyncPr(r.updatedAt);atList(pfx);render();
    if(r.item.done)toast("Da fare completato.",async()=>{const u=await atCall(pfx,`&id=${encodeURIComponent(r.item.id)}&done=0`,{method:"PUT",body:{}});if(u){atPut(u.item);if(pfx==="p")atSyncPr(u.updatedAt);atList(pfx);render()}})});
  box.addEventListener("click",async e=>{const b=e.target.closest('[data-at="edit"],[data-at="del"]');if(!b)return;
    const a=ACT.find(z=>z.id===b.dataset.id);if(!a)return;const st=atSt[pfx];
    if(b.dataset.at==="edit"){atReset(pfx);st.edit=a.id;$(pfx+"Atx").value=a.text;mnReset(pfx+"Atx");
      c.querySelector('[data-f="date"]').value=a.date||"";c.querySelector('[data-f="due"]').value=a.due||"";
      const s=c.querySelector('[data-f="assignee"]');if(a.assignee&&![...s.options].some(o=>o.value===a.assignee))s.insertAdjacentHTML("beforeend",`<option>${esc(a.assignee)}</option>`);s.value=a.assignee||"";
      atSetType(pfx,a.type);atList(pfx);c.scrollIntoView({block:"nearest",behavior:"smooth"});$(pfx+"Atx").focus();return}
    if(!await confirmBox({title:"Eliminare l'attività?",html:`<p>“${esc(String(a.text).slice(0,120))}” verrà cancellata. Non si può annullare.</p>`,ok:"Elimina",danger:true}))return;
    const r=await atCall(pfx,"&id="+encodeURIComponent(a.id),{method:"DELETE",body:{}});if(!r)return;
    ACT=ACT.filter(z=>z.id!==a.id);if(st.edit===a.id)atReset(pfx);if(pfx==="p")atSyncPr(r.updatedAt);atList(pfx);render();toast("Attività eliminata.",false)});
}

function opt(sel,list,val){sel.innerHTML=list.map(o=>`<option ${o===val?"selected":""}>${esc(o)}</option>`).join("")}
function drawPickT(){$("pickT").innerHTML=["Adopt","Grow","At Risk","Retain"].map(k=>`<button type="button" class="${cls(k)} ${pickT===k?"on":""}" data-k="${k}" aria-pressed="${pickT===k}">${k}</button>`).join("")+`<button type="button" class="nd ${pickT===""?"on":""}" data-k="" aria-pressed="${pickT===""}">${ND}</button>`}
function drawPick(){$("pick").innerHTML=["Adopt","Grow","At Risk","Retain"].map(k=>{const q=Q.find(x=>x.k===k);return `<button type="button" class="${cls(k)} ${pickQ===k?"on":""}" data-k="${k}" aria-pressed="${pickQ===k}">${k}<small>Value ${q.v} · Exp. ${q.e}</small></button>`}).join("")}
function openDr(a,cid){
  const x=a||{name:"",sub:"-",value:"High",exp:"High",prev:"TBD",curr:"TBD",future:"TBD",stato:"Attivo",note:""};
  openPanel("dr");editing=a||null;
  $("drT").textContent=a?"Modifica account":"Nuovo account";
  $("e_name").value=x.name||"";$("e_sub").value=x.sub||"";$("e_note").value=x.note||"";mnReset("e_note");$("e_newOwner").value="";
  const os=owners();opt($("e_prev"),os,x.prev);opt($("e_curr"),os,x.curr);opt($("e_future"),os,x.future);opt($("e_stato"),STATI,x.stato||"Attivo");$("e_cause").innerHTML=causeOpts(CAUSE_CHIUSO,x.lostCause||"");$("e_lost").value=x.lostReason||"";$("e_lostWrap").hidden=$("e_stato").value!=="Chiuso";
  cWork=JSON.parse(JSON.stringify(a?contractsOf(a):[]));drawC();ctE.load(a);
  pickQ=quad(x);drawPick();pickT=Q.some(q=>q.k===x.target)?x.target:"";drawPickT();$("fmMsg").textContent="";
  $("lastMod").textContent=a&&a.updatedAt?"Ultima modifica: "+fmtDate(a.updatedAt):"";
  $("del").hidden=!a;
  setTimeout(()=>{const card=cid&&$("e_cs").querySelector(`[data-cid="${CSS.escape(cid)}"]`);
    if(card){card.scrollIntoView({block:"center"});card.classList.add("hl");card.querySelector("input").focus()}else $("e_name").focus()},60);
}
// Contratti nella scheda cliente: si lavora su una copia (cWork), una scheda per contratto.
// Ricavi dei contratti: nella scheda si scrivono in euro (es. 12.345,67), salvati in k€ al centesimo.
const eurIn=k=>k==null?"":(Math.round(k*1e5)/100).toLocaleString("it-IT",{minimumFractionDigits:0,maximumFractionDigits:2});
function eurParse(s){s=String(s).trim().replace(/\s|€/g,"");if(!s)return null;
  if(s.includes(","))s=s.replace(/\./g,"").replace(",",".");else if(/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,"");
  return /^\d+(\.\d{1,2})?$/.test(s)?Number(s):NaN}
function drawC(){
  $("e_cs").innerHTML=cWork.map((c,i)=>{const src=c.from&&P.find(p=>p.id===c.from);
    return `<div class="ec" data-i="${i}" data-cid="${esc(c.id||"")}">
    <div class="ec-h"><input class="ec-n" data-f="name" value="${esc(c.name||"")}" maxlength="100" aria-label="Nome del contratto ${i+1}" placeholder="Nome del contratto (es. Rinnovo canoni 2027)"><button type="button" class="lnkb" data-cdel="${i}">Rimuovi</button></div>
    <div class="d-q">${cYears(c).map(y=>`<label>${y}<span class="eur"><input type="text" inputmode="decimal" data-y="${y}" value="${eurIn(cRev(c,y))}" placeholder="—" aria-label="Ricavi ${y} in euro"><i aria-hidden="true">€</i></span></label>`).join("")}</div>
    <label class="ec-d"><span>Firma contratto</span><input type="date" data-f="closeDate" value="${esc(c.closeDate||"")}"></label>
    ${c.from?`<p class="sm">Da prospect${src?` “${esc(src.name)}”`:""}</p>`:""}</div>`}).join("")||`<p class="sm">Nessun contratto: aggiungine uno con il pulsante qui sotto.</p>`;
  cTotal();
}
function readC(){
  $("e_cs").querySelectorAll(".ec").forEach(el=>{const c=cWork[+el.dataset.i];
    c.name=el.querySelector('[data-f="name"]').value.trim();c.closeDate=el.querySelector('[data-f="closeDate"]').value;c.rev={};
    for(const i of el.querySelectorAll("input[data-y]")){const n=eurParse(i.value);if(n===null)continue;
      if(!(n>=0))throw new Error(`Contratto “${c.name||+el.dataset.i+1}”: i ricavi ${i.dataset.y} devono essere un importo in euro (es. 12.345,67).`);c.rev[i.dataset.y]=Math.round(n*100)/1e5}});
  return cWork;
}
function cTotal(){
  try{readC()}catch{}
  const r2=x=>Math.round(x*100)/100,t=r2(cWork.reduce((s,c)=>s+Object.values(c.rev||{}).reduce((u,v)=>u+(Number(v)||0),0),0)),t27=r2(cWork.reduce((s,c)=>s+(cRev(c,"2027")||0),0));
  $("e_qTot").textContent=cWork.length?`${cWork.length} ${cWork.length===1?"contratto":"contratti"} · totale ${fmtD(t,1)} · ricavi 2027 ${fmtD(t27,1)}`:"";
}
async function save(ev){
  ev.preventDefault();
  const name=$("e_name").value.trim();if(!name){$("fmMsg").textContent="Il nome del cliente è obbligatorio.";return}
  if(!pickQ){$("fmMsg").textContent="Scegli un quadrante.";return}
  const q=Q.find(x=>x.k===pickQ),no=$("e_newOwner").value.trim();
  if($("e_stato").value==="Chiuso"&&!$("e_cause").value){$("fmMsg").textContent="Scegli la causa della chiusura.";$("e_cause").focus();return}
  let contacts;try{readC();contacts=ctE.read()}catch(e){$("fmMsg").textContent=e.message;return}
  const d={contacts,name,sub:$("e_sub").value.trim()||"-",value:q.v,exp:q.e,prev:$("e_prev").value,curr:$("e_curr").value,future:no||$("e_future").value,stato:$("e_stato").value,lostCause:$("e_stato").value==="Chiuso"?$("e_cause").value:"",lostReason:$("e_stato").value==="Chiuso"?$("e_lost").value.trim():"",target:pickT,note:$("e_note").value.trim(),contracts:cWork.map(({id,...c})=>id?{id,...c}:c)};
  $("save").disabled=true;$("fmMsg").textContent="Salvataggio…";
  try{
    if(editing)await api(`/api/accounts?id=${encodeURIComponent(editing.id)}`,{method:"PUT",body:{...d,baseUpdatedAt:editing.updatedAt}});
    else await api("/api/accounts",{method:"POST",body:d});
    closeAll();await load();
  }catch(e){$("fmMsg").textContent=e.message;if(e.status===409)load(true)}
  finally{$("save").disabled=false}
}

function csv(){
  const h=["#","Cliente","Sub contractor","Value Realization","Expansion Potential","Account","Azione","Previous Account Owner","Current Account Owner","Future Account Owner (3 months)","Stato","Quadrante target","Firma contratto",...REV_YEARS.map(y=>`Ricavi ${y} (k€)`),"Note"];
  const c=v=>{v=typeof v==="number"?v.toLocaleString("it-IT",{useGrouping:false}):String(v??"");return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const body=[...A].sort((x,y)=>(x.n||999)-(y.n||999)).map(a=>[a.n,a.name,a.sub,a.value,a.exp,quad(a),act(quad(a)),a.prev,a.curr,a.future,a.stato,tgt(a),a.closeDate?fmtDay(a.closeDate):"",...REV_YEARS.map(y=>revY(a,y)??""),a.note].map(c).join(";"));
  return [h.join(";"),...body].join("\n");
}

// ---------- eventi ----------
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();$("loginMsg").textContent="";
  try{await api("/api/login",{method:"POST",body:{username:$("l_user").value.trim(),password:$("l_pass").value}});setUser(null);$("ssoMsg").textContent="";await showApp()}
  catch(err){$("loginMsg").textContent=err.message}
});
// Backup: file Excel con tutti i dati, generato dal server (solo con accesso Microsoft)
async function backup(){
  $("uMenu").open=false;
  const nc=A.reduce((n,a)=>n+contractsOf(a).length,0),by=Object.keys(BUD).filter(y=>BUD[y]!=null).sort();
  if(!await confirmBox({title:"Scaricare il backup?",ok:"Scarica",html:`Un file Excel con <b>tutti i dati</b> dell'app, oggi:<ul class="bk-l"><li>${A.length} clienti (${nc} contratti)</li><li>${P.length} prospect · ${L.length} lead</li><li>budget ${by.join(", ")||"—"} · iscritti alle notifiche</li></ul><p class="sm">Il file contiene dati riservati: conservalo in un posto sicuro (es. OneDrive aziendale), non mandarlo per mail.</p>`}))return;
  try{const r=await fetch("/api/backup",{credentials:"same-origin"});
    if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||"Backup non riuscito.")}
    const name=(r.headers.get("Content-Disposition")||"").match(/filename="([^"]+)"/)?.[1]||"techstar-portfolio-backup.xlsx";
    const u=URL.createObjectURL(await r.blob()),a=document.createElement("a");a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000);
    toast("Backup scaricato: "+name,false)}
  catch(e){toast(e.message,false)}
}
for(const id of["sideBk","mBackup"])$(id).addEventListener("click",backup);
$("mOut").addEventListener("click",()=>{$("uMenu").open=false;$("logoutBtn").click()});
document.addEventListener("click",e=>{if($("uMenu").open&&!e.target.closest("#uMenu"))$("uMenu").open=false});
for(const id of["logoutBtn","sideOut"])$(id).addEventListener("click",async()=>{try{await api("/api/logout",{method:"POST",body:{}})}catch{}showLogin()});
// barra laterale (PC): estesa all'apertura, ridotta a icone se l'utente l'ha chiesto (ricordato nel browser)
function sideMini(on){$("appView").classList.toggle("mini",on);$("sideColl").setAttribute("aria-pressed",String(on));
  $("sideColl").querySelector(".lbl").textContent=on?"Espandi la barra":"Riduci la barra";$("sideColl").dataset.tip=on?"Espandi la barra":"Riduci la barra";
  try{localStorage.setItem("sideMini",on?"1":"")}catch{}}
try{sideMini(localStorage.getItem("sideMini")==="1")}catch{}
$("sideColl").addEventListener("click",()=>sideMini(!$("appView").classList.contains("mini")));

// clic sulla matrice o sui riquadri: filtra solo quel valore; un secondo clic toglie il filtro
const only=(L,v)=>same(L,[v])?[]:[v];
$("mx").addEventListener("click",e=>{const b=e.target.closest("[data-q]");if(!b)return;st.quad=only(st.quad,b.dataset.q);render()});
$("figs").addEventListener("click",e=>{if(e.target.closest("[data-f=tbd]")){st.owner=only(st.owner,"TBD");render()}if(e.target.closest("[data-f=tnd]")){st.target=only(st.target,ND);render()}});
$("q").addEventListener("input",e=>{st.q=e.target.value;render()});
$("clr").addEventListener("click",()=>{resetF("clienti");st.q="";$("q").value="";render()});
$("pickT").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(b){pickT=b.dataset.k;drawPickT()}});
$("pick").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(b){pickQ=b.dataset.k;drawPick()}});
const openRow=tr=>{const a=A.find(x=>x.id===tr.dataset.id);if(a)openDr(a,tr.dataset.c)};
$("tb").addEventListener("click",e=>{const x=e.target.closest("[data-exp]");if(x){const id=x.dataset.exp;cOpen.has(id)?cOpen.delete(id):cOpen.add(id);renderClienti();$("tb").querySelector(`[data-exp="${CSS.escape(id)}"]`)?.focus();return}
  const tr=e.target.closest("tr[data-id]");if(tr)openRow(tr)});
$("ctb").addEventListener("click",e=>{const tr=e.target.closest("tr[data-id]");if(tr)openRow(tr)});
$("ctb").addEventListener("keydown",e=>{const tr=e.target.closest("tr[data-id]");if(tr&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openRow(tr)}});
$("cTable").addEventListener("click",e=>{const b=e.target.closest("[data-csort]");if(!b)return;const k=b.dataset.csort;
  if(cSortK===k)cSortDir=-cSortDir;else{cSortK=k;cSortDir=/^20|close|tcv/.test(k)?-1:1}renderContratti();$("cTable").querySelector(`[data-csort="${k}"]`)?.focus()});
$("cYear").addEventListener("change",renderContratti);
document.querySelector('[data-cview]').parentElement.addEventListener("click",e=>{const b=e.target.closest("[data-cview]");if(!b)return;cView=b.dataset.cview;hm=null;renderClienti()});
$("tb").addEventListener("keydown",e=>{if(e.target.closest("[data-exp]"))return;const tr=e.target.closest("tr[data-id]");if(tr&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openRow(tr)}});
$("addBtn").addEventListener("click",()=>tab==="lead"?openLe(null):tab==="prospect"?openPr(null):openDr(null));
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
  const won=P.filter(p=>p.fase==="Vinto"&&!conv(p)),nArch=P.filter(conv).length;
  $("pFigs").innerHTML=`<div class="fg"><b>${fmtK(tot)} k€</b><span>pipeline totale · ${O.length} prospect aperti</span></div>
  <div class="fg"><b>${fmtK(w)} k€</b><span>pipeline pesata (valore × probabilità)</span></div>
  <div class="fg"><button type="button" data-f="due"><b class="${due?"due":""}">${due}</b><span>prossime azioni scadute${noNext?` · ${noNext} senza data`:""}</span></button></div>
  <div class="fg"><b>${won.length}</b><span>vinti da convertire · ${fmtK(won.reduce((s,p)=>s+(Number(p.valore)||0),0))||0} k€</span></div>`;
  $("pPhases").innerHTML=FASI.map(f=>{const L=P.filter(p=>p.fase===f&&!conv(p)),v=L.reduce((s,p)=>s+(Number(p.valore)||0),0);
    return `<button type="button" class="${fcls(f)} ${same(pst.fase,[f])?"on":""}" data-fase="${f}" aria-pressed="${same(pst.fase,[f])}"><span>${f}</span><b>${L.length}</b><small>${fmtK(v)||0} k€</small></button>`}).join("");
  for(const id of FIDS.prospect)msDraw(id);
  const t=pst.q.toLowerCase();
  const rows=P.filter(p=>conv(p)===pArch&&msPass(pArch?FIDS.prospect.filter(id=>id!=="pFase"):FIDS.prospect,p)
      &&(!pst.due||(isOpen(p)&&p.nextDate&&p.nextDate<t0))&&(!pst.special||(isOpen(p)&&(pst.special==="late"?!!p.closeDate&&p.closeDate<t0:!p.closeDate)))&&(!t||[p.name,p.contact,p.role,p.email,...(p.prodotti||[]),p.owner,p.nextAction,p.note,p.lostCause,p.lostReason].join(" ").toLowerCase().includes(t)))
    .sort((x,y)=>(isOpen(y)-isOpen(x))||(isOpen(x)?((x.nextDate||"9999")<(y.nextDate||"9999")?-1:(x.nextDate||"9999")>(y.nextDate||"9999")?1:0):(y.updatedAt||0)-(x.updatedAt||0))||String(x.name).localeCompare(y.name));
  sortRows(rows,"prospect");SHOWN.prospect=rows;
  $("pClr").hidden=!(anyF("prospect")||pst.due||pst.q||pst.special);
  $("pSpec").hidden=!pst.special;$("pSpec").textContent=pst.special==="late"?"Solo con chiusura scaduta ✕":"Solo senza data di chiusura ✕";
  $("ptb").innerHTML=rows.length?rows.map(p=>{const o=isOpen(p),late=o&&p.nextDate&&p.nextDate<t0,tod=o&&p.nextDate===t0;
    return `<tr tabindex="0" data-id="${esc(p.id)}" class="${o?"":"done"}">
    <td class="c-pn"><span class="nm">${esc(p.name)}</span>${p.contact?`<br><span class="sm">${esc(p.contact)}${p.role?` · ${esc(p.role)}`:""}</span>`:""}</td>
    <td class="c-f"><span class="chip ${fcls(p.fase)}">${esc(p.fase)}</span></td>
    <td class="c-own">${esc(p.owner)}</td><td class="sm c-src">${esc(p.fonte)}</td>
    <td class="num c-val">${p.valore!=null?fmtK(p.valore):""}</td><td class="num sm c-prob">${p.valore!=null||p.prob!=null?probOf(p)+"%":""}</td>
    <td class="num sm c-w">${p.valore!=null?fmtK(weighted(p)):""}</td>
    <td class="c-nx">${p.fase==="Perso"?`<span class="sm">${esc(causeTxt(p)||"Perso")}</span>`:p.fase==="Vinto"?`<span class="sm">${p.convertedTo?"Convertito in cliente":"Vinto, da convertire"}</span>`:`${esc(p.nextAction)}${p.nextDate?` <span class="${late?"late":tod?"today":"sm"}">${late?"scaduta ":tod?"oggi ":"entro "}${fmtDay(p.nextDate)}</span>`:p.nextAction?"":`<span class="sm">—</span>`}`}</td>
    <td class="sm c-close">${fmtDay(p.closeDate)}</td></tr>`}).join("")
    :`<tr><td colspan="9" class="empty">${pArch?"Nessun prospect convertito corrisponde ai filtri.":P.length?"Nessun prospect corrisponde ai filtri.":"Ancora nessun prospect: aggiungi il primo con \"+ Nuovo prospect\"."}</td></tr>`;
  $("pArch").hidden=!pArch&&!nArch;$("pArch").classList.toggle("on",pArch);$("pArch").setAttribute("aria-pressed",String(pArch));
  $("pArch").textContent=pArch?"✕ Esci dall'archivio":`🗄 Archivio: ${nArch} ${nArch===1?"convertito":"convertiti"} in cliente`;
  $("pArchMsg").hidden=!pArch;$("pArchMsg").textContent=`Archivio · ${nArch} ${nArch===1?"prospect convertito":"prospect convertiti"} in cliente. Clic su una riga per aprirla: dalla scheda vai al cliente e al contratto.`;
  $("pFigs").hidden=pArch;
  const kv=renderKanban();drawSort("prospect",kv??rows.length,P.filter(p=>conv(p)===pArch).length);
}
function drawPickF(){$("pPick").innerHTML=FASI.map(f=>`<button type="button" class="${fcls(f)} ${pickF===f?"on":""}" data-k="${f}" aria-pressed="${pickF===f}">${f}</button>`).join("");$("p_lostWrap").hidden=pickF!=="Perso"}
function openPr(p){
  const x=p||{name:"",fase:"Qualificato",owner:"TBD",fonte:"",prob:null};
  openPanel("prDr");pEditing=p||null;
  $("prT").textContent=p?"Modifica prospect":"Nuovo prospect";
  for(const[k,f]of[["p_name","name"],["p_contact","contact"],["p_role","role"],["p_lost","lostReason"],["p_next","nextAction"],["p_nextDate","nextDate"],["p_close","closeDate"],["p_note","note"]])$(k).value=x[f]||"";mnReset("p_note");
  $("p_email").value=x.email||"";drawProds("pProds","p_prodAltro",x.prodotti);ctP.load(p);
  $("p_val").value=x.valore??"";$("p_prob").value=x.prob??PROB[x.fase]??"";$("p_newOwner").value="";
  opt($("p_owner"),owners(),x.owner||"TBD");
  $("p_fonte").innerHTML=`<option value="">—</option>`+FONTI.map(f=>`<option ${x.fonte===f?"selected":""}>${f}</option>`).join("");
  $("p_cause").innerHTML=causeOpts(CAUSE_PERSO,x.lostCause||"");pickF=x.fase||"Qualificato";drawPickF();$("pfmMsg").textContent="";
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
  if(pickF==="Perso"&&!$("p_cause").value)throw new Error("Scegli la causa (perso).");
  const v=$("p_val").value.trim(),pr=$("p_prob").value.trim();
  if(v!==""&&!(Number(v)>=0))throw new Error("Il valore deve essere un numero in k€ (es. 60).");
  if(pr!==""&&!(Number(pr)>=0&&Number(pr)<=100))throw new Error("La probabilità deve essere tra 0 e 100.");
  const contacts=ctP.read();
  return {name,contacts,contact:$("p_contact").value.trim(),role:$("p_role").value.trim(),email:$("p_email").value.trim(),prodotti:readProds("pProds","p_prodAltro"),fase:pickF,owner:$("p_newOwner").value.trim()||$("p_owner").value,fonte:$("p_fonte").value,
    valore:v===""?null:Number(v),prob:pr===""?null:Number(pr),nextAction:$("p_next").value.trim(),nextDate:$("p_nextDate").value,closeDate:$("p_close").value,
    lostCause:pickF==="Perso"?$("p_cause").value:"",lostReason:pickF==="Perso"?$("p_lost").value.trim():"",note:$("p_note").value.trim()};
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
  const h=["Azienda","Referente","Ruolo","Mail referente","Prodotto di interesse","Fase","Owner","Fonte","Valore stimato (k€)","Probabilità %","Pesato (k€)","Prossima azione","Entro il","Chiusura prevista","Motivo perso","Note"];
  const c=v=>{v=typeof v==="number"?v.toLocaleString("it-IT",{useGrouping:false}):String(v??"");return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  return [h.join(";"),...P.map(p=>[p.name,p.contact,p.role,p.email,(p.prodotti||[]).join(", "),p.fase,p.owner,p.fonte,p.valore,probOf(p),p.valore!=null?Math.round(weighted(p)*10)/10:"",p.nextAction,fmtDay(p.nextDate),fmtDay(p.closeDate),p.lostReason,p.note].map(c).join(";"))].join("\n");
}

function setTab(t,push){const prev=tab;tab=TABS.includes(t)?t:"prospect";closeAll();hideTip();if(push&&location.hash!=="#"+tab)history.replaceState(null,"","#"+tab);renderTabs();if(tab==="dashboard"&&prev!=="dashboard")renderDash();if(tab==="todo")renderTodo();
  if(tab==="prospect"&&prev!=="prospect"&&(pView!=="kanban"||pArch)){pView="kanban";pArch=false;renderProspect()}
  if(tab==="lead"&&prev!=="lead"&&lView!=="kanban"){lView="kanban";renderLead()}}
$("appView").querySelector(".tabs").addEventListener("click",e=>{const b=e.target.closest("[data-tab]");if(b)setTab(b.dataset.tab,true)});
$("appView").querySelector(".tabs").addEventListener("keydown",e=>{if(["ArrowRight","ArrowLeft","ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();const i=TABS.indexOf(tab)+(e.key==="ArrowRight"||e.key==="ArrowDown"?1:-1);setTab(TABS[(i+TABS.length)%TABS.length],true);document.querySelector(`[data-tab=${tab}]`).focus()}});
// Link diretto a una scheda (dalle mail delle menzioni): #prospect/<id>, #clienti/<id>, #lead/<id>.
// Se serve l'accesso con Microsoft, il link viene ricordato nella scheda del browser e riaperto al ritorno.
window.addEventListener("hashchange",()=>{const[t,i]=location.hash.slice(1).split("/");if(i&&!$("appView").hidden)openDeep(t,decodeURIComponent(i));else setTab(t)});
let deep=null;{const h=location.hash.slice(1)||(sessionStorage.getItem("deep")||"").slice(1),[t,i]=h.split("/");sessionStorage.removeItem("deep");if(i&&TABS.includes(t))deep=[t,decodeURIComponent(i)]}
tab=TABS.includes(location.hash.slice(1).split("/")[0])?location.hash.slice(1).split("/")[0]:"prospect";
$("ssoBtn").addEventListener("click",()=>{if(deep)sessionStorage.setItem("deep",`#${deep[0]}/${encodeURIComponent(deep[1])}`)});

$("pFigs").addEventListener("click",e=>{if(e.target.closest("[data-f=due]")){pst.due=!pst.due;if(pst.due)pst.fase=[...APERTE];renderProspect()}});
$("pPhases").addEventListener("click",e=>{const b=e.target.closest("[data-fase]");if(!b)return;pst.fase=same(pst.fase,[b.dataset.fase])?[...APERTE]:[b.dataset.fase];renderProspect()});
$("pq").addEventListener("input",e=>{pst.q=e.target.value;renderProspect()});
$("pSpec").addEventListener("click",()=>{pst.special="";renderProspect()});
$("pArch").addEventListener("click",()=>{pArch=!pArch;renderProspect();$("pArch").focus()});
$("pClr").addEventListener("click",()=>{resetF("prospect");Object.assign(pst,{q:"",due:false,special:""});$("pq").value="";renderProspect()});
const openPRow=tr=>{const p=P.find(x=>x.id===tr.dataset.id);if(p)openPr(p)};
$("ptb").addEventListener("click",e=>{const tr=e.target.closest("tr[data-id]");if(tr)openPRow(tr)});
$("ptb").addEventListener("keydown",e=>{const tr=e.target.closest("tr[data-id]");if(tr&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openPRow(tr)}});
$("pPick").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(!b)return;pickF=b.dataset.k;$("p_prob").value=PROB[pickF];drawPickF()});
$("pfm").addEventListener("submit",async e=>{e.preventDefault();if(await savePr()){closeAll();await load()}});
// Conversione: il prospect vinto diventa un contratto, in un cliente nuovo o in uno esistente (proposto se il nome corrisponde).
function convGuess(name){
  const n=" "+hsNorm(name)+" ";let best=null,bl=0;
  for(const a of A){const k=hsNorm(a.name);if(k.length<3)continue;
    if((n.includes(" "+k+" ")||(" "+k+" ").includes(n))&&k.length>bl){best=a;bl=k.length}}
  return best;
}
async function convAsk(name){
  const g=convGuess(name);
  const r=await askBox({title:"Convertire in contratto?",
    html:`<b>${esc(name)}</b> diventa un contratto firmato. Scegli se aggiungerlo a un cliente che c'è già o creare un nuovo cliente (quadrante iniziale Adopt, da rivedere); il prospect passa a Vinto.`,
    select:{label:"Cliente",value:g?g.id:"",options:[["",`Nuovo cliente “${name}”`],...[...A].sort((x,y)=>x.name.localeCompare(y.name,"it")).map(a=>[a.id,`Aggiungi a: ${a.name}`])]},
    actions:[["no","Annulla"],["ok","Converti","pri"]]});
  return r.v==="ok"?{accountId:r.sel}:null;
}
async function convDo(pid,choice){
  const {accountId}=await api(`/api/prospects?id=${encodeURIComponent(pid)}&action=convert`,{method:"POST",body:choice.accountId?{accountId:choice.accountId}:{}});
  await load();setTab("clienti",true);const a=A.find(x=>x.id===accountId);
  if(a){const c=contractsOf(a).find(x=>x.from===pid);openDr(a,c?.id)}
  $("fmMsg").textContent=choice.accountId?"Contratto aggiunto dal prospect: controlla ricavi per anno e data, poi salva.":"Cliente creato dal prospect: controlla quadrante, owner, ricavi per anno e data del contratto, poi salva.";
}
$("pConvert").addEventListener("click",async()=>{
  const ch=await convAsk($("p_name").value.trim()||"questo prospect");if(!ch)return;
  const id=await savePr();if(!id)return;
  try{await convDo(id,ch)}catch(e){$("pfmMsg").textContent=e.message}
});
$("pConv").addEventListener("click",e=>{if(e.target.id==="pGoAcc"){const a=A.find(x=>x.id===pEditing?.convertedTo);if(a){setTab("clienti",true);openDr(a,contractsOf(a).find(c=>c.from===pEditing.id)?.id)}}});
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
$("nWkTest").addEventListener("click",async()=>{const b=$("nWkTest");b.disabled=true;$("nMsg").textContent="Invio del report di prova…";
  try{const r=await api("/api/notify?action=weekly-test",{method:"POST",body:{}});$("nMsg").textContent=`Fatto: report di prova inviato a ${r.to}. Controlla la posta (anche lo spam).`}
  catch(err){$("nMsg").textContent=err.message}finally{b.disabled=false}});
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

// ---------- Kanban dei prospect ----------
// Stessi dati e filtri della tabella; si cambia fase trascinando la scheda.
// Entrando nel tab Prospect si parte sempre dal Kanban; la Tabella scelta vale finché si resta nel tab.
// Archivio: i prospect convertiti in contratto escono da Kanban, Tabella e conteggi; si rivedono con il pulsante "Archivio".
let pArch=false;
const conv=p=>!!p.convertedTo;
let pView="kanban",kDrag=null,kPending=false,kLast=null,kTmr=null,kNoClick=0;
try{localStorage.removeItem("prospectView")}catch{}   // la scelta non viene più ricordata
function setView(v){pView=v==="kanban"?"kanban":"table";renderProspect()}
function kVisible(p,t0){
  const t=pst.q.toLowerCase();
  return msPass(FIDS.prospect.filter(id=>id!=="pFase"),p)&&(!pst.due||(isOpen(p)&&p.nextDate&&p.nextDate<t0))
    &&(!pst.special||(isOpen(p)&&(pst.special==="late"?!!p.closeDate&&p.closeDate<t0:!p.closeDate)))
    &&(!t||[p.name,p.contact,p.role,p.email,...(p.prodotti||[]),p.owner,p.nextAction,p.note,p.lostCause,p.lostReason].join(" ").toLowerCase().includes(t));
}
function kCard(p,t0){
  const lc=p.closeDate&&p.closeDate<t0,ln=p.nextDate&&p.nextDate<t0;
  return `<article class="k-card" tabindex="0" data-id="${esc(p.id)}" aria-label="${esc(p.name)}, ${esc(p.fase)}. Invio per aprire, frecce per spostare.">
    <div class="nm">${esc(p.name)}</div><div class="ow">${esc(p.owner)}</div>
    ${p.valore!=null?`<div class="val"><span>${fmtK(p.valore)} k€ × ${probOf(p)}%</span><b>${fmtK(weighted(p))} k€</b></div>`:`<div class="val"><span class="sm">valore non indicato</span></div>`}
    <div class="meta">${p.closeDate?`<span class="${lc?"late":""}">Chiusura ${lc?"scaduta ":""}${fmtDay(p.closeDate)}</span>`:`<span class="late">Senza data di chiusura</span>`}
    ${p.nextAction?`<span class="${ln?"late":""}">→ ${esc(p.nextAction)}${p.nextDate?` · ${ln?"scaduta ":"entro "}${fmtDay(p.nextDate)}`:""}</span>`:""}</div>
  </article>`;
}
function renderKanban(){
  const kb=pView==="kanban"&&!pArch;
  $("board").hidden=$("kInfo").hidden=!kb;$("vProspect").classList.toggle("xl",!kb);$("pTable").hidden=$("pNote").hidden=kb;$("pPhases").hidden=kb||pArch;document.querySelector("#vProspect .k-seg").hidden=pArch;
  document.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===pView)));
  if(!kb)return null;
  const t0=today(),V=P.filter(p=>!conv(p)&&kVisible(p,t0));SHOWN.prospect=V;
  if(kDrag&&kDrag.on){kPending=true;return V.length}
  const sumV=L=>fmtK(r1(L.reduce((s,p)=>s+(Number(p.valore)||0),0))),sumW=L=>fmtK(L.reduce((s,p)=>s+weighted(p),0));
  let h=APERTE.map(f=>{
    const L=V.filter(p=>p.fase===f).sort((a,b)=>(a.closeDate||"9999")<(b.closeDate||"9999")?-1:(a.closeDate||"9999")>(b.closeDate||"9999")?1:String(a.name).localeCompare(b.name));
    sortRows(L,"prospect");
    return `<section class="k-col" data-col="${f}" aria-label="${f}: ${L.length} prospect">
      <h3>${f}<span class="n">${L.length}</span></h3><div class="k-bar ${fcls(f)}"></div>
      <div class="k-sum"><b>${sumV(L)} k€</b> · pesato <b>${sumW(L)} k€</b></div>
      <div class="k-cards">${L.map(p=>kCard(p,t0)).join("")||`<p class="sm k-empty">Nessun prospect</p>`}</div></section>`}).join("");
  const zone=(f,cl,hint)=>{const L=V.filter(p=>p.fase===f).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)),M=8;
    return `<section class="k-zone ${cl}" data-col="${f}" aria-label="${f}: ${L.length} prospect"><h3>${f}<span>${L.length}</span></h3><p>${hint}</p>
      <ul>${L.slice(0,M).map(p=>`<li><button type="button" data-kopen="${esc(p.id)}">${esc(p.name)}${f==="Perso"?(causeTxt(p)?` · ${esc(causeTxt(p))}`:""):` · ${fmtK(p.valore)||0} k€${p.convertedTo?"":" · da convertire"}`}</button></li>`).join("")}${L.length>M?`<li class="sm">+ altri ${L.length-M} (vedi la Tabella)</li>`:""}</ul></section>`};
  h+=`<div class="k-closed">${zone("Vinto","win","Trascina qui per convertirlo in cliente. Poi va in Archivio.")}${zone("Perso","lost","Trascina qui: ti chiedo il motivo.")}</div>`;
  const f=document.activeElement?.closest?.(".k-card")?.dataset.id;
  $("board").innerHTML=h;
  if(f)$("board").querySelector(`.k-card[data-id="${CSS.escape(f)}"]`)?.focus({preventScroll:true});
  return V.length;
}
// finestra con più scelte; restituisce {v, text}
function askBox({title,html,input,select,cause,actions}){
  return new Promise(res=>{
    const d=$("ask");$("askT").textContent=title;$("askX").innerHTML=html;
    $("askIn").innerHTML=cause?`<label class="f"><span>Causa</span><select id="askC">${causeOpts(cause,"")}</select></label><label class="f"><span>Dettagli (facoltativo)</span><input id="askI" maxlength="300" placeholder="${esc(input||"")}"></label>`:
      input?`<label class="f"><span>Motivo</span><input id="askI" maxlength="300" placeholder="${esc(input)}"></label>`:
      select?`<label class="f"><span>${esc(select.label)}</span><select id="askS">${select.options.map(([v,l])=>`<option value="${esc(v)}" ${v===select.value?"selected":""}>${esc(l)}</option>`).join("")}</select></label>`:"";
    $("askA").innerHTML=actions.map(([v,l,c])=>`<button class="btn ${c||""}" value="${v}">${l}</button>`).join("");
    if(cause){const ok=$("askA").querySelector('[value="ok"]'),sync=()=>{ok.disabled=!$("askC").value};sync();$("askC").addEventListener("change",sync)}
    $("askI")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();if(!cause||$("askC").value)d.close(actions[actions.length-1][0])}});
    d.returnValue="";d.addEventListener("close",()=>res({v:d.returnValue,text:$("askI")?.value||"",sel:$("askS")?.value??"",cause:$("askC")?.value||""}),{once:true});
    d.showModal();(cause?$("askC"):input?$("askI"):select?$("askS"):$("askA").querySelector("button")).focus();
  });
}
function toast(msg,undo){
  $("tMsg").textContent=msg;$("tUndo").hidden=!undo;$("toast").classList.add("on");
  clearTimeout(kTmr);kTmr=setTimeout(()=>{$("toast").classList.remove("on");kLast=null},8000);
}
// Salva solo i campi cambiati, rimandando il resto della scheda così com'è (il server riceve sempre il prospect intero).
async function kSave(p,ch){
  const before={...p};Object.assign(p,ch);render();
  try{const r=await api(`/api/prospects?id=${encodeURIComponent(p.id)}`,{method:"PUT",body:{...before,...ch,baseUpdatedAt:before.updatedAt}});p.updatedAt=r.updatedAt;return true}
  catch(e){Object.assign(p,before);render();toast(e.message,false);if(e.status===409||e.status===404)load(true);return false}
}
async function kMove(id,to){
  const p=P.find(x=>x.id===id);if(!p||p.fase===to||!FASI.includes(to))return;
  let lost="",cause="";
  if(to==="Perso"){
    const r=await askBox({title:"Segnare come perso?",html:`<b>${esc(p.name)}</b> esce dalla pipeline. Qual è la causa?`,cause:CAUSE_PERSO,input:"es. scelto il fornitore X",actions:[["no","Annulla"],["ok","Segna come perso","danger solid"]]});
    if(r.v!=="ok")return;lost=r.text.trim();cause=r.cause;
  }
  if(to==="Vinto"&&!p.convertedTo){
    const r=await askBox({title:"Vinto! 🎉",html:`<b>${esc(p.name)}</b> passa a Vinto. Vuoi convertirlo subito in contratto (di un cliente nuovo o già esistente)?`,actions:[["no","Annulla"],["later","Solo Vinto, converto dopo"],["conv","Vinto e converti in contratto","pri"]]});
    if(r.v==="conv")return kConvert(p);
    if(r.v!=="later")return;
  }
  // la probabilità resta quella attuale; solo Vinto/Perso la portano a 100/0, e chi esce da Vinto/Perso riprende quella standard della fase
  const prev={fase:p.fase,prob:p.prob??null,lostCause:p.lostCause||"",lostReason:p.lostReason||""};
  const prob=to==="Vinto"?100:to==="Perso"?0:isOpen(p)?probOf(p):PROB[to];
  if(!await kSave(p,{fase:to,prob,lostCause:cause,lostReason:to==="Perso"?lost:""}))return;
  kLast={id,prev};toast(`${p.name} → ${to} · salvato`,true);
}
async function kConvert(p){
  const ch=await convAsk(p.name);if(!ch)return;
  try{await convDo(p.id,ch)}catch(e){toast(e.message,false)}
}
$("tUndo").addEventListener("click",async()=>{
  const u=kLast;kLast=null;$("toast").classList.remove("on");if(!u)return;
  if(u.lead){const x=L.find(v=>v.id===u.id);if(x&&await lSave(x,u.prev))toast(`Spostamento annullato: ${x.name} è di nuovo in ${u.prev.stato}`,false);return}
  const p=P.find(x=>x.id===u.id);if(p&&await kSave(p,u.prev))toast(`Spostamento annullato: ${p.name} è di nuovo in ${u.prev.fase}`,false);
});
document.querySelector("[data-view]").parentElement.addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(b)setView(b.dataset.view)});
// trascinamento con il puntatore: mouse subito, touch dopo una pressione di 300 ms (così lo scorrimento della pagina resta libero)
const kColAt=(x,y)=>{const c=document.elementFromPoint(x,y)?.closest(".k-board [data-col]");return c&&kDrag&&!kDrag.bd.contains(c)?null:c};
const kClear=()=>document.querySelectorAll(".k-board .over").forEach(x=>x.classList.remove("over"));
function kHover(){const c=kColAt(kDrag.lx,kDrag.ly);kClear();if(c)c.classList.add("over")}
function kAutoScroll(){
  if(!kDrag||!kDrag.on||kDrag.raf)return;
  const step=()=>{if(!kDrag||!kDrag.on)return;kDrag.raf=0;const bd=kDrag.bd,r=bd.getBoundingClientRect(),m=48;
    const v=kDrag.lx<r.left+m?-14:kDrag.lx>r.right-m?14:0,max=bd.scrollWidth-bd.clientWidth;
    if(v&&((v<0&&bd.scrollLeft>0)||(v>0&&bd.scrollLeft<max))){bd.scrollLeft+=v;kHover();kDrag.raf=requestAnimationFrame(step)}};
  kDrag.raf=requestAnimationFrame(step);
}
const kDown=e=>{
  const c=e.target.closest(".k-card");if(!c||e.button>0)return;
  const touch=e.pointerType!=="mouse";
  kDrag={c,bd:e.currentTarget,id:c.dataset.id,x0:e.clientX,y0:e.clientY,on:false,touch,ready:!touch,pid:e.pointerId};
  if(touch)kDrag.t=setTimeout(()=>{if(kDrag&&!kDrag.on){kDrag.ready=true;c.classList.add("press");navigator.vibrate?.(15)}},300);
};
$("board").addEventListener("pointerdown",kDown);$("lBoard").addEventListener("pointerdown",kDown);
document.addEventListener("pointermove",e=>{
  if(!kDrag)return;const d=Math.hypot(e.clientX-kDrag.x0,e.clientY-kDrag.y0);
  if(!kDrag.on){
    if(!kDrag.ready){if(d>8){clearTimeout(kDrag.t);kDrag=null}return}
    if(d<5)return;
    const r=kDrag.c.getBoundingClientRect();kDrag.dx=e.clientX-r.left;kDrag.dy=e.clientY-r.top;
    kDrag.g=kDrag.c.cloneNode(true);kDrag.g.classList.add("k-ghost");kDrag.g.removeAttribute("tabindex");kDrag.g.style.width=r.width+"px";document.body.append(kDrag.g);
    kDrag.c.classList.add("dragging");document.body.classList.add("k-dragging");kDrag.on=true;
    try{kDrag.c.setPointerCapture(kDrag.pid)}catch{}
  }
  e.preventDefault();kDrag.lx=e.clientX;kDrag.ly=e.clientY;
  kDrag.g.style.left=(e.clientX-kDrag.dx)+"px";kDrag.g.style.top=(e.clientY-kDrag.dy)+"px";kHover();kAutoScroll();
},{passive:false});
document.addEventListener("touchmove",e=>{if(kDrag&&(kDrag.on||kDrag.ready))e.preventDefault()},{passive:false});
function kEnd(e,cancel){
  if(!kDrag)return;const d=kDrag;kDrag=null;clearTimeout(d.t);cancelAnimationFrame(d.raf);kClear();
  document.body.classList.remove("k-dragging");d.c.classList.remove("press","dragging");d.g?.remove();
  // un tocco/clic breve apre la scheda tramite l'evento click (vedi sotto); dopo un trascinamento il click va ignorato
  const lead=d.bd.id==="lBoard";
  if(d.on){kNoClick=Date.now();if(!cancel){const c=d.bd.contains(document.elementFromPoint(e.clientX,e.clientY))?document.elementFromPoint(e.clientX,e.clientY).closest("[data-col]"):null;if(c)(lead?lMove:kMove)(d.id,c.dataset.col)}}
  else if(d.ready&&d.touch)kNoClick=Date.now();
  if(kPending){kPending=false;lead?renderLead():renderKanban()}
}
document.addEventListener("pointerup",e=>kEnd(e,false));
document.addEventListener("pointercancel",e=>kEnd(e,true));
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&kDrag)kEnd(e,true)});
$("board").addEventListener("click",e=>{
  if(Date.now()-kNoClick<400)return;
  const b=e.target.closest("[data-kopen]")||e.target.closest(".k-card");if(!b)return;
  const p=P.find(x=>x.id===(b.dataset.kopen||b.dataset.id));if(p)openPr(p);
});
$("board").addEventListener("keydown",e=>{
  const c=e.target.closest(".k-card");if(!c)return;const p=P.find(x=>x.id===c.dataset.id);if(!p)return;const i=FASI.indexOf(p.fase);
  if(e.key==="Enter"||e.key===" "){e.preventDefault();openPr(p)}
  else if(e.key==="ArrowRight"&&i<FASI.length-1){e.preventDefault();kMove(p.id,FASI[i+1])}
  else if(e.key==="ArrowLeft"&&i>0){e.preventDefault();kMove(p.id,FASI[i-1])}
});

// ---------- eliminazione ----------
async function removeItem(kind,item,msgEl){
  const isAcc=kind==="accounts",isLead=kind==="leads";
  const extra=isAcc?(P.some(p=>p.convertedTo===item.id)?"\nIl prospect da cui è nato resta nell'Archivio dei prospect.":"")
    :(item.convertedTo?"\nL'account cliente creato dalla conversione non viene toccato.":"");
  if(!await confirmBox({title:isAcc?"Eliminare questo account?":isLead?"Eliminare questo lead?":"Eliminare questo prospect?",ok:"Elimina definitivamente",danger:true,
    html:`Stai per eliminare <b>${esc(item.name)}</b>. L'operazione non si può annullare: i dati spariscono per tutti.${extra}`}))return;
  try{await api(`/api/${kind}?id=${encodeURIComponent(item.id)}`,{method:"DELETE",body:{}});closeAll();await load();
    $("msg").textContent=`"${item.name}" è stato eliminato.`;setTimeout(()=>{if($("msg").textContent.endsWith("è stato eliminato."))$("msg").textContent=""},6000)}
  catch(e){msgEl.textContent=e.message;if(e.status===404){closeAll();load(true)}}
}
$("del").addEventListener("click",()=>{if(editing)removeItem("accounts",editing,$("fmMsg"))});
$("pDel").addEventListener("click",()=>{if(pEditing)removeItem("prospects",pEditing,$("pfmMsg"))});

$("e_cs").addEventListener("input",cTotal);
$("e_stato").addEventListener("change",()=>{$("e_lostWrap").hidden=$("e_stato").value!=="Chiuso"});
$("e_cs").addEventListener("click",e=>{const b=e.target.closest("[data-cdel]");if(!b)return;try{readC()}catch{}
  const c=cWork[+b.dataset.cdel];if((c.name||Object.keys(c.rev||{}).length)&&!confirm(`Rimuovere il contratto “${c.name||"senza nome"}”? Viene tolto quando salvi.`))return;
  cWork.splice(+b.dataset.cdel,1);drawC()});
$("e_cAdd").addEventListener("click",()=>{try{readC()}catch{}cWork.push({name:"",closeDate:"",rev:{},from:"",note:""});drawC();
  const n=$("e_cs").querySelectorAll(".ec-n");n[n.length-1]?.focus()});

// ---------- dashboard ----------
const QN=["Q1","Q2","Q3","Q4"];
const qOf=d=>Math.floor((Number(d.slice(5,7))-1)/3);
const sumA=a=>r1(a.reduce((s,x)=>s+x,0));
const pct=(a,b)=>b>0?Math.round(a/b*100)+"%":"—";
const MN=["Gen","Feb","Mar","Apr","Mag","Giu","Lug","Ago","Set","Ott","Nov","Dic"],MNL=["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];
// Burn down (per mese) e pipeline pesata (per quarter) di un anno.
// Ogni contratto scala i suoi ricavi dell'anno nel mese della sua data di chiusura; chiusure degli anni
// precedenti e clienti senza data contano a gennaio; chiusure di anni successivi restano fuori (con avviso).
// La pipeline pesata dei prospect aperti va nel mese/quarter della chiusura prevista.
function dashData(y){
  const sig=Array(12).fill(0),sIt=[...Array(12)].map(()=>[]),pm=Array(12).fill(0),pmIt=[...Array(12)].map(()=>[]);
  const pipe=[0,0,0,0],tot=[0,0,0,0],pIt=[[],[],[],[]],later=[];let noDate=0;
  // ogni contratto entra nel mese della sua data di chiusura (chiuso prima dell'anno o senza data → gennaio)
  for(const a of A){const cs=contractsOf(a);for(const c of cs){const v=cRev(c,y);if(!(v>0))continue;
    const cy=c.closeDate?c.closeDate.slice(0,4):"",name=cs.length>1?`${a.name} · ${c.name}`:a.name;
    if(cy>y){later.push({a,c,name});continue}
    const m=cy===y?+c.closeDate.slice(5,7)-1:0;if(!cy)noDate++;
    sig[m]+=v;sIt[m].push({kind:"a",id:a.id,cid:c.id,name,v,when:c.closeDate?fmtDay(c.closeDate):"senza data"})}}
  for(const p of P){
    if(!isOpen(p)||!p.closeDate||p.closeDate.slice(0,4)!==y)continue;
    const i=qOf(p.closeDate),m=+p.closeDate.slice(5,7)-1,w=weighted(p),it={kind:"p",id:p.id,name:p.name,v:w,valore:Number(p.valore)||0,prob:probOf(p),fase:p.fase};
    pipe[i]+=w;tot[i]+=Number(p.valore)||0;pIt[i].push(it);pm[m]+=w;pmIt[m].push(it);
  }
  return {sig:sig.map(r1),sIt,pm:pm.map(r1),pmIt,pipe:pipe.map(r1),tot:tot.map(r1),pIt,bud:BUD[y]??null,noDate,later};
}
// Primi elementi di un quarter per il tooltip, più "+ altri N".
function topList(items,row,max=5){
  const s=[...items].sort((a,b)=>b.v-a.v),rest=s.slice(max);
  return s.slice(0,max).map(row).join("")+(rest.length?`<div class="more">+ altri ${rest.length} (${fmtD(sumA(rest.map(x=>x.v)),1)})</div>`:"");
}
const tipRow=x=>`<div class="it"><span>${esc(x.name)}${x.kind==="p"?`<small>${esc(x.fase)} · ${fmtD(x.valore,1)} × ${x.prob}%</small>`:""}</span><span>${fmtD(x.v,1)}</span></div>`;
function niceMax(v){
  if(!(v>0))return {max:100,step:25};
  for(const s of [5,10,20,25,50,100,200,250,500,1000,2000,2500,5000,10000,20000,25000,50000,100000]){const n=Math.ceil(v*1.1/s);if(n<=5)return {max:n*s,step:s}}
  const s=Math.pow(10,Math.ceil(Math.log10(v/4)));return {max:Math.ceil(v*1.1/s)*s,step:s};
}
// Istogramma per quarter (barre impilate se più serie) con linea del budget opzionale.
function bars(svg,{key,series,target,label,aria}){
  const W=520,H=280,L=48,R=8,T=18,B=30,ph=H-T-B,pw=W-L-R,bw=56,step=pw/4;
  const top=Math.max(...[0,1,2,3].map(i=>series.reduce((s,se)=>s+se.data[i],0)),...(target||[0]));
  const {max,step:ts}=niceMax(top),y=v=>T+ph-v/max*ph;let s="";
  for(let t=0;t<=max+1e-9;t+=ts)s+=`<line class="g" x1="${L}" x2="${W-R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L-8}" y="${y(t)+4}" text-anchor="end">${fmtK(t)}</text>`;
  QN.forEach((q,i)=>{
    const cx=L+step*i+step/2,x=cx-bw/2,segs=series.filter(se=>se.data[i]>0);let base=0;
    segs.forEach((se,k)=>{
      const v=se.data[i],bot=y(base)-(k?2:0),tp=y(base+v),r=k===segs.length-1?Math.max(0,Math.min(4,(bot-tp)/2)):0;
      if(bot-tp>0.5)s+=`<path d="M${x},${bot} V${tp+r} q0,-${r} ${r},-${r} H${x+bw-r} q${r},0 ${r},${r} V${bot} Z" fill="${se.color}"/>`;
      base+=v;
    });
    // l'etichetta del valore non deve finire sotto la linea del budget
    let ly=y(base)-6;if(target&&Math.abs(ly-y(target[i]))<14)ly=Math.min(ly,y(target[i])-6);
    s+=`<text class="val" x="${cx}" y="${ly}" text-anchor="middle">${fmtK(Math.round(base))}</text>`;
    if(target)s+=`<line class="bud" x1="${x-10}" x2="${x+bw+10}" y1="${y(target[i])}" y2="${y(target[i])}"/>`;
    s+=`<text x="${cx}" y="${H-10}" text-anchor="middle">${q} ${dYear}</text>`;
    const on=!!(dSel&&dSel.key===key&&dSel.i===i);
    s+=`<rect class="hit${on?" on":""}" x="${L+step*i+4}" y="${T}" width="${step-8}" height="${ph}" rx="6" data-key="${key}" data-i="${i}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${esc(aria(i))}"/>`;
  });
  svg.innerHTML=s;svg._label=label;
}
function detailHTML(key,i,D){
  const isRev=key==="rev",its=[...(isRev?[...D.sIt[i],...D.pmIt[i]]:D.pIt[i])].sort((a,b)=>(a.kind>b.kind)-(a.kind<b.kind)||b.v-a.v);
  const per=isRev?`${MN[i]} ${dYear}`:`${QN[i]} ${dYear}`,nA=isRev?D.sIt[i].length:0;
  const head=`<div class="d-lh"><b>${per} · ${isRev?`Contratti firmati (${nA}) · ${fmtD(D.sig[i],1)}${D.pmIt[i].length?` · prospect aperti (${D.pmIt[i].length}) · pesato ${fmtD(D.pm[i],1)}`:""}`:`Prospect aperti (${its.length}) · ${fmtD(sumA(its.map(x=>x.v)),1)}`}</b><button type="button" class="d-lnk" data-dclose>Chiudi elenco</button></div>`;
  if(!its.length)return head+`<p class="sm">${isRev?"Nessun contratto e nessun prospect in questo mese.":"Nessun prospect aperto con chiusura in questo quarter."}</p>`;
  return head+`<ul>${its.map(x=>`<li><button type="button" data-${x.kind}="${esc(x.id)}"${x.cid?` data-c="${esc(x.cid)}"`:""}><span>${esc(x.name)}${x.kind==="p"?`<small>prospect · ${esc(x.fase)} · ${fmtD(x.valore,1)} × ${x.prob}%</small>`:`<small>chiusura contratto: ${esc(x.when)}</small>`}</span><span class="n">${fmtD(x.v,1)}</span></button></li>`).join("")}</ul>`;
}
// Burn down: budget residuo mese per mese (contratti firmati), ritmo ideale, proiezione con pipeline pesata, oggi.
function burn(svg,D,y){
  // stessa scala dell'altro grafico (viewBox 520 di larghezza): così testi, linee e punti hanno la stessa grandezza a schermo
  const k=($("c1").getBoundingClientRect().width||520)/520,sw=svg.getBoundingClientRect().width;
  const W=sw>0?Math.max(420,Math.round(sw/k)):760,H=W<640?420:330;svg.setAttribute("viewBox",`0 0 ${W} ${H}`);
  const L=64,R=14,T=16,B=30,pw=W-L-R,ph=H-T-B,b=D.bud;
  const res=[b],pr=[b];D.sig.forEach((v,m)=>{res.push(r1(res[m]-v));pr.push(r1(pr[m]-v-D.pm[m]))});
  const lo=Math.min(0,...res,...pr),{max:hiN,step}=niceMax(Math.max(b,1)-lo),hi=lo+hiN,x=i=>L+pw*i/12,yy=v=>T+ph*(1-(v-lo)/(hi-lo));
  const pts=a=>a.map((v,i)=>`${x(i).toFixed(1)},${yy(v).toFixed(1)}`).join(" ");let s="";
  for(let t=Math.ceil(lo/step)*step;t<=hi+1e-9;t+=step)s+=`<line class="g" x1="${L}" x2="${W-R}" y1="${yy(t)}" y2="${yy(t)}"/><text x="${L-8}" y="${yy(t)+4}" text-anchor="end">${fmtK(t)}</text>`;
  if(lo<0)s+=`<line class="zero" x1="${L}" x2="${W-R}" y1="${yy(0)}" y2="${yy(0)}"/>`;
  MN.forEach((m,i)=>s+=`<text x="${(x(i)+x(i+1))/2}" y="${H-10}" text-anchor="middle">${m}</text>`);
  // ritmo ideale anticipato: residuo = budget × (1 − mese/12)², cioè 44% firmato a marzo, 75% a giugno, 94% a settembre
  const idl=[...Array(13)].map((_,m)=>r1(b*(1-m/12)**2));
  s+=`<polyline class="ideal" points="${pts(idl)}"/>`;
  if(D.pm.some(v=>v>0))s+=`<polyline class="pipe" points="${pts(pr)}"/>`;
  s+=`<polyline class="act" points="${pts(res)}"/>`+res.map((v,i)=>`<circle class="dot" cx="${x(i)}" cy="${yy(v)}" r="3.5"/>`).join("");
  const t0=today(),ty=t0.slice(0,4);
  if(ty<=y){const f=ty<y?0:(+t0.slice(5,7)-1+(+t0.slice(8,10)-1)/31)/12,tx=x(12*f);
    s+=`<line class="today" x1="${tx}" x2="${tx}" y1="${T}" y2="${T+ph}"/><text class="tl" x="${tx+5}" y="${T+11}">oggi${ty<y?` (${MNL[+t0.slice(5,7)-1].slice(0,3)} ${ty})`:""}</text>`}
  const last=res[12];s+=`<text class="end" x="${x(12)-4}" y="${yy(last)+(yy(last)>T+30?-9:18)}" text-anchor="end">${last>=0?`${fmtK(last)} k€ da firmare`:`budget superato di ${fmtK(-last)} k€`}</text>`;
  for(let i=0;i<12;i++){const on=!!(dSel&&dSel.key==="rev"&&dSel.i===i);
    s+=`<rect class="hit${on?" on":""}" x="${x(i)+1}" y="${T}" width="${pw/12-2}" height="${ph}" rx="4" data-key="rev" data-i="${i}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${esc(`${MNL[i]} ${y}: firmati ${fmtD(D.sig[i],1)}, budget residuo a fine mese ${fmtD(res[i+1],1)}. Premi Invio per l'elenco.`)}"/>`}
  svg.innerHTML=s;
  svg._label=i=>`<b>${MN[i]} ${y}</b><br>Firmati nel mese: ${fmtD(D.sig[i],1)}<br>Budget residuo a fine mese: ${fmtD(res[i+1],1)}<br>Ritmo ideale: residuo ${fmtD(idl[i+1],1)} (${Math.round(100-idl[i+1]/Math.max(b,1e-9)*100)}% firmato)`
    +(D.pm[i]?`<br>Pipeline pesata nel mese: ${fmtD(D.pm[i],1)}<br>Residuo con pipeline: ${fmtD(pr[i+1],1)}`:"")
    +(D.sIt[i].length?`<div class="hd">Contratti</div>`+topList(D.sIt[i],tipRow):"")+(D.pmIt[i].length?`<div class="hd">Prospect (pesato)</div>`+topList(D.pmIt[i],tipRow,3):"")+`<div class="more">Clic per l'elenco completo</div>`;
  return {res,pr};
}
function renderDash(){
  if(!dYear)return;
  const y=dYear,D=dashData(y),t0=today(),b=D.bud;
  $("dYear").innerHTML=years().map(v=>`<option ${v===y?"selected":""}>${v}</option>`).join("");
  $("budBtn").textContent=b!=null?`Modifica budget (${fmtD(b)})`:"Imposta budget";
  const rT=sumA(D.sig),pT=sumA(D.pipe),n=D.pIt.flat().length;
  const kpi=(l,v,d,c="")=>`<div class="d-kpi"><div class="l">${l}</div><div class="v ${c}">${v}</div><div class="d">${d}</div></div>`;
  $("dKpi").innerHTML=kpi(`Ricavi ${y} firmati`,fmtD(rT),b?`<b>${pct(rT,b)}</b> del budget di ${fmtD(b)}`:`budget ${y} non impostato`)
    +(b!=null?kpi("Ancora da firmare",rT>b?"+"+fmtD(r1(rT-b)):fmtD(r1(b-rT)),rT>b?"budget superato":"budget − ricavi firmati",rT>b?"d-up":"d-down"):kpi("Ancora da firmare","—","imposta il budget dell'anno"))
    +kpi(`Pipeline pesata ${y}`,fmtD(pT),`su ${fmtD(sumA(D.tot))} di pipeline totale · ${n} prospect`)
    +kpi("Copertura budget",b?pct(rT+pT,b):"—","(ricavi + pipeline pesata) / budget");
  // avvisi: valgono per tutti gli anni
  const O=P.filter(isOpen),nd=O.filter(p=>!p.closeDate),late=O.filter(p=>p.closeDate&&p.closeDate<t0).sort((a,b)=>a.closeDate<b.closeDate?-1:1);
  const ago=d=>{const g=Math.round((Date.parse(t0)-Date.parse(d))/864e5);return g===1?"ieri":`${g} giorni fa`};
  let w="";
  if(nd.length)w+=`<div class="d-warn"><span aria-hidden="true">⚠️</span><span>${nd.length===1?"1 prospect aperto":`${nd.length} prospect aperti`} senza data di chiusura (valore pesato ${fmtD(sumA(nd.map(weighted)),1)}) non ${nd.length===1?"è":"sono"} nei grafici · <button type="button" class="d-lnk" data-go="nodate">vedi nel tab Prospect</button></span></div>`;
  if(late.length)w+=`<div class="d-warn d-late"><span aria-hidden="true">⏰</span><span><b>${late.length===1?"1 prospect aperto ha":`${late.length} prospect aperti hanno`} la data di chiusura scaduta</b> (valore pesato ${fmtD(sumA(late.map(weighted)),1)}) · <button type="button" class="d-lnk" data-go="late">vedi nel tab Prospect</button>
    <span class="d-det">${late.slice(0,5).map(p=>`<button type="button" class="d-lnk" data-p="${esc(p.id)}">${esc(p.name)}</button> · ${esc(p.fase)} · doveva chiudersi il ${fmtDay(p.closeDate)} (${ago(p.closeDate)})`).join(" &nbsp;·&nbsp; ")}${late.length>5?` &nbsp;·&nbsp; + altri ${late.length-5}`:""}</span></span></div>`;
  if(D.later.length)w+=`<div class="d-warn"><span aria-hidden="true">⚠️</span><span>${D.later.length===1?"1 contratto ha":`${D.later.length} contratti hanno`} ricavi ${y} ma la data di chiusura dopo il ${y}: non ${D.later.length===1?"è":"sono"} nel burn down · ${D.later.slice(0,5).map(x=>`<button type="button" class="d-lnk" data-a="${esc(x.a.id)}" data-c="${esc(x.c.id)}">${esc(x.name)}</button>`).join(", ")}</span></div>`;
  $("dWarn").innerHTML=w;
  // burn down
  $("c2T").textContent=`Burn down budget ${y}`;
  $("c2S").textContent=`Ogni contratto scala i suoi ricavi ${y} nel mese della sua data di chiusura; contratti chiusi prima del ${y} o senza data contano a gennaio`+(D.noDate?` (oggi ${D.noDate} senza data)`:"")+" · k€";
  let R=null;
  if(b==null){$("c2").innerHTML=`<text x="380" y="150" text-anchor="middle" class="val">Imposta il budget ${esc(y)} per vedere il burn down</text>`;$("c2")._label=()=>""}
  else R=burn($("c2"),D,y);
  bars($("c1"),{key:"pipe",series:[{data:D.pipe,color:"var(--teal)"}],
    aria:i=>`${QN[i]} ${y}: pipeline pesata ${fmtD(D.pipe[i],1)}, ${D.pIt[i].length} prospect. Premi Invio per l'elenco.`,
    label:i=>`<b>${QN[i]} ${y}</b><br>Pipeline pesata: ${fmtD(D.pipe[i],1)} · totale ${fmtD(D.tot[i],1)}<br>${D.pIt[i].length} prospect aperti`
      +(D.pIt[i].length?`<div class="hd">Prospect · fase · valore × prob. = pesato</div>`+topList(D.pIt[i],tipRow):"")+`<div class="more">Clic per l'elenco completo</div>`});
  $("d2").innerHTML=dSel&&dSel.key==="rev"?detailHTML("rev",dSel.i,D):"";
  $("d1").innerHTML=dSel&&dSel.key==="pipe"?detailHTML("pipe",dSel.i,D):"";
  $("t2").innerHTML=`<tr><th>Mese</th><th>Firmati</th><th>Budget residuo</th><th>Pipeline pesata</th><th>Residuo con pipeline</th></tr>`+MN.map((m,i)=>`<tr><td>${m} ${y}</td><td>${fmtK(D.sig[i])}</td><td>${R?fmtK(R.res[i+1]):"—"}</td><td>${fmtK(D.pm[i])}</td><td>${R?fmtK(R.pr[i+1]):"—"}</td></tr>`).join("")
    +`<tr class="tot"><td>Totale</td><td>${fmtK(rT)}</td><td>${R?fmtK(R.res[12]):"—"}</td><td>${fmtK(sumA(D.pm))}</td><td>${R?fmtK(R.pr[12]):"—"}</td></tr>`;
  $("t1").innerHTML=`<tr><th>Quarter</th><th>Pesata</th><th>Totale</th><th>N. prospect</th></tr>`+QN.map((q,i)=>`<tr><td>${q} ${y}</td><td>${fmtK(D.pipe[i])}</td><td>${fmtK(D.tot[i])}</td><td>${D.pIt[i].length}</td></tr>`).join("")
    +`<tr class="tot"><td>Totale</td><td>${fmtK(pT)}</td><td>${fmtK(sumA(D.tot))}</td><td>${n}</td></tr>`;
}
// tooltip
function showTip(x,yy,html){
  const t=$("dTip");t.innerHTML=html;t.classList.add("on");
  const w=t.offsetWidth,h=t.offsetHeight;
  t.style.left=Math.max(8,Math.min(x+14,innerWidth-w-8))+"px";
  t.style.top=(yy+14+h>innerHeight-8?Math.max(8,yy-h-14):yy+14)+"px";
}
function hideTip(){$("dTip").classList.remove("on")}
function selBar(key,i,kb){
  dSel=dSel&&dSel.key===key&&dSel.i===i?null:{key,i};hideTip();renderDash();
  if(kb)$(key==="rev"?"c2":"c1").querySelector(`rect[data-i="${i}"]`)?.focus();
}
for(const id of ["c1","c2"]){
  const svg=$(id),hit=e=>e.target.closest&&e.target.closest("rect.hit");
  svg.addEventListener("mousemove",e=>{const r=hit(e);if(r)showTip(e.clientX,e.clientY,svg._label(+r.dataset.i));else hideTip()});
  svg.addEventListener("mouseleave",hideTip);
  svg.addEventListener("focusin",e=>{const r=hit(e);if(r){const b=r.getBoundingClientRect();showTip(b.left+b.width/2,b.top+40,svg._label(+r.dataset.i))}});
  svg.addEventListener("focusout",hideTip);
  svg.addEventListener("click",e=>{const r=hit(e);if(r)selBar(r.dataset.key,+r.dataset.i,false)});
  svg.addEventListener("keydown",e=>{const r=hit(e);if(r&&(e.key==="Enter"||e.key===" ")){e.preventDefault();selBar(r.dataset.key,+r.dataset.i,true)}});
}
window.addEventListener("scroll",hideTip,{passive:true});
$("dYear").addEventListener("change",e=>{dYear=e.target.value;dSel=null;$("bud").hidden=true;render()});
$("vDash").addEventListener("click",e=>{
  const go=e.target.closest("[data-go]"),a=e.target.closest("[data-a]"),p=e.target.closest("[data-p]");
  if(go){Object.assign(pst,{special:go.dataset.go,fase:[...APERTE],due:false});setTab("prospect",true);render();return}
  if(a){const x=A.find(v=>v.id===a.dataset.a);if(x)openDr(x,a.dataset.c);return}
  if(p){const x=P.find(v=>v.id===p.dataset.p);if(x)openPr(x);return}
  if(e.target.closest("[data-dclose]")){dSel=null;renderDash()}
});
// budget dell'anno scelto: un valore annuale in k€
$("budBtn").addEventListener("click",()=>{
  if(!$("bud").hidden){$("bud").hidden=true;return}
  $("budY").textContent=dYear;$("budMsg").textContent="";$("budV").value=BUD[dYear]??"";
  $("bud").hidden=false;$("budV").focus();
});
$("budNo").addEventListener("click",()=>{$("bud").hidden=true});
$("bud").addEventListener("submit",async e=>{
  e.preventDefault();
  const v=$("budV").value.trim()===""?NaN:Number($("budV").value);
  if(!(v>=0)){$("budMsg").textContent="Inserisci il budget dell'anno in k€ (anche 0).";return}
  $("budSave").disabled=true;$("budMsg").textContent="Salvataggio…";
  try{const r=await api(`/api/budget?year=${encodeURIComponent(dYear)}`,{method:"PUT",body:{v}});BUD[dYear]=r.v;$("bud").hidden=true;render()}
  catch(err){$("budMsg").textContent=err.message}
  finally{$("budSave").disabled=false}
});

// ---------- lead ----------
// Stessi nomi di campo dei prospect: name, contact, role, email, prodotti, owner, fonte, note.
const lcls=s=>"l-"+String(s).replace(/\s/g,"");
function drawProds(box,altro,sel){sel=sel||[];
  $(box).innerHTML=PRODOTTI.map(p=>`<label><input type="checkbox" value="${esc(p)}" ${sel.includes(p)?"checked":""}> ${esc(p)}</label>`).join("");
  $(altro).value=sel.filter(p=>!PRODOTTI.includes(p)).join(", ")}
function readProds(box,altro){return[...[...$(box).querySelectorAll("input:checked")].map(i=>i.value),...$(altro).value.split(",").map(x=>x.trim()).filter(Boolean)]}
function renderLead(){
  const O=L.filter(lOpen),cnt=p=>O.filter(x=>(x.prodotti||[]).includes(p)).length;
  $("lFigs").innerHTML=`<div class="fg"><b>${O.length}</b><span>lead aperti${L.length-O.length?` · ${L.length-O.length} chiusi`:""}</span></div>
  <div class="fg"><b>${L.filter(x=>x.stato==="Da contattare").length}</b><span>da contattare</span></div>
  <div class="fg"><b>${L.filter(x=>x.stato==="Primo contatto"||x.stato==="Secondo contatto").length}</b><span>in contatto (primo o secondo)</span></div>
  <div class="fg"><b>${cnt("Field Intelligence")} · ${cnt("Training AR/VR")}</b><span>aperti interessati a Field Intelligence · Training AR/VR</span></div>`;
  for(const id of LMS)msDraw(id);
  const kb=lView==="kanban";
  $("lBoard").hidden=$("lkInfo").hidden=!kb;$("vLead").classList.toggle("xl",!kb);$("lTable").hidden=$("lNote").hidden=kb;
  document.querySelectorAll("[data-lview]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.lview===lView)));
  if(kb){const V=L.filter(x=>lVisible(x));SHOWN.lead=V;$("lClr").hidden=!(fpIds("lead").some(id=>msActive(id))||lst.q);drawSort("lead",V.length,L.length);
    if(kDrag&&kDrag.on)kPending=true;else lBoard(V);return}
  const t=lst.q.toLowerCase();
  const rows=L.filter(x=>msPass(LMS,x)&&(!t||[x.name,x.contact,x.role,x.email,...(x.prodotti||[]),x.owner,x.note,x.lostCause,x.lostReason].join(" ").toLowerCase().includes(t)))
    .sort((a,b)=>String(a.name).localeCompare(b.name,"it",{sensitivity:"base"})||String(a.contact).localeCompare(b.contact,"it"));
  sortRows(rows,"lead");SHOWN.lead=rows;drawSort("lead",rows.length,L.length);
  $("lClr").hidden=!(anyF("lead")||lst.q);
  $("ltb").innerHTML=rows.length?rows.map(x=>`<tr tabindex="0" data-id="${esc(x.id)}" class="${lOpen(x)?"":"done"}">
    <td class="c-ln"><span class="nm">${esc(x.name)}</span></td><td class="c-lc">${esc(x.contact)}</td><td class="sm c-lr">${esc(x.role)}</td>
    <td class="c-lm">${x.email?esc(x.email):`<span class="sm">—</span>`}</td>
    <td class="c-lp">${(x.prodotti||[]).map(p=>`<span class="chip pr">${esc(p)}</span>`).join("")||`<span class="sm">—</span>`}</td>
    <td class="c-lo">${x.owner==="TBD"?`<span class="tbd">TBD</span>`:esc(x.owner)}</td><td class="sm c-lf">${esc(x.fonte)}</td>
    <td class="c-ls"><span class="chip ${lcls(x.stato)}">${esc(x.stato)}</span></td></tr>`).join("")
    :`<tr><td colspan="8" class="empty">${L.length?"Nessun lead corrisponde ai filtri.":"Ancora nessun lead: aggiungine uno o importa un file CSV / Excel."}</td></tr>`;
}
function drawPickL(){$("lPick").innerHTML=LEAD_STATI.map(s=>`<button type="button" class="${lcls(s)} ${pickL===s?"on":""}" data-k="${s}" aria-pressed="${pickL===s}">${s}</button>`).join("");$("l_lostWrap").hidden=pickL!=="Non interessato"}
function openLe(x){
  const n=!x;x=x||{name:"",contact:"",role:"",email:"",prodotti:[],owner:"TBD",fonte:"",stato:"Da contattare",note:""};
  openPanel("leDr");lEditing=n?null:x;
  $("leT").textContent=n?"Nuovo lead":"Lead";
  for(const[k,f]of[["l_name","name"],["l_contact","contact"],["l_role","role"],["l_email","email"],["l_lost","lostReason"],["l_note","note"]])$(k).value=x[f]||"";$("l_cause").innerHTML=causeOpts(CAUSE_PERSO,x.lostCause||"");mnReset("l_note");
  drawProds("lProds","l_prodAltro",x.prodotti);ctL.load(n?null:x);
  opt($("l_owner"),owners(),x.owner||"TBD");$("l_newOwner").value="";
  $("l_fonte").innerHTML=`<option value="">—</option>`+FONTI.map(f=>`<option ${x.fonte===f?"selected":""}>${f}</option>`).join("");
  pickL=x.stato||"Da contattare";drawPickL();$("lfmMsg").textContent="";
  $("lConvert").hidden=$("lConvBox").hidden=n;$("lDel").hidden=n;
  $("lLastMod").textContent=!n&&x.updatedAt?"Ultima modifica: "+fmtDate(x.updatedAt):"";
  setTimeout(()=>$("l_name").focus(),60);
}
function readLe(){
  const name=$("l_name").value.trim();if(!name)throw new Error("Il nome dell'azienda è obbligatorio.");
  if(pickL==="Non interessato"&&!$("l_cause").value)throw new Error("Scegli la causa (non interessato).");
  const contacts=ctL.read(),email=$("l_email").value.trim();
  return {name,contacts,contact:$("l_contact").value.trim(),role:$("l_role").value.trim(),email,prodotti:readProds("lProds","l_prodAltro"),
    stato:pickL,lostCause:pickL==="Non interessato"?$("l_cause").value:"",lostReason:pickL==="Non interessato"?$("l_lost").value.trim():"",owner:$("l_newOwner").value.trim()||$("l_owner").value,fonte:$("l_fonte").value,note:$("l_note").value.trim()};
}
async function saveLe(){
  let d;try{d=readLe()}catch(e){$("lfmMsg").textContent=e.message;return null}
  $("lSave").disabled=$("lConvert").disabled=true;$("lfmMsg").textContent="Salvataggio…";
  try{
    if(lEditing){await api(`/api/leads?id=${encodeURIComponent(lEditing.id)}`,{method:"PUT",body:{...d,baseUpdatedAt:lEditing.updatedAt}});return lEditing.id}
    return (await api("/api/leads",{method:"POST",body:d})).id;
  }catch(e){$("lfmMsg").textContent=e.message;if(e.status===409)load(true);return null}
  finally{$("lSave").disabled=$("lConvert").disabled=false}
}
$("lfm").addEventListener("submit",async e=>{e.preventDefault();if(await saveLe()){closeAll();await load()}});
$("lPick").addEventListener("click",e=>{const b=e.target.closest("[data-k]");if(b){pickL=b.dataset.k;drawPickL()}});
$("lDel").addEventListener("click",()=>{if(lEditing)removeItem("leads",lEditing,$("lfmMsg"))});
$("lConvert").addEventListener("click",async()=>{
  const name=$("l_name").value.trim()||"questo lead";
  if(!await confirmBox({title:"Convertire in prospect?",ok:"Converti in prospect",
    html:`Viene creato il prospect <b>${esc(name)}</b> in fase Qualificato, con contatti, prodotti, owner, fonte e note. Il lead passa nei Prospect.`}))return;
  const id=await saveLe();if(!id)return;
  try{await lConvDo(id)}catch(e){$("lfmMsg").textContent=e.message}
});
async function lConvDo(id){
  const {prospectId}=await api(`/api/leads?id=${encodeURIComponent(id)}&action=convert`,{method:"POST",body:{}});
  await load();setTab("prospect",true);const p=P.find(x=>x.id===prospectId);if(p)openPr(p);$("pfmMsg").textContent="Prospect creato dal lead: aggiungi valore stimato, prossima azione e chiusura prevista, poi salva.";
}
const openLRow=tr=>{const x=L.find(v=>v.id===tr.dataset.id);if(x)openLe(x)};
$("ltb").addEventListener("click",e=>{const tr=e.target.closest("tr[data-id]");if(tr)openLRow(tr)});
$("ltb").addEventListener("keydown",e=>{const tr=e.target.closest("tr[data-id]");if(tr&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openLRow(tr)}});
$("lq").addEventListener("input",e=>{lst.q=e.target.value;renderLead()});
$("lClr").addEventListener("click",()=>{Object.assign(lst,{q:"",name:[],contact:[],role:[],email:[],prodotti:[],owner:[],fonte:[],stato:[...LAPERTI]});$("lq").value="";renderLead()});
function lCsv(){
  const h=["Azienda","Referente","Ruolo","Mail referente","Prodotto di interesse","Owner","Fonte","Stato","Causa (non interessato)","Dettagli causa","Note"];
  const c=v=>{v=String(v??"");return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  return [h.join(";"),...L.map(x=>[x.name,x.contact,x.role,x.email,(x.prodotti||[]).join(", "),x.owner,x.fonte,x.stato,x.lostCause,x.lostReason,x.note].map(c).join(";"))].join("\n");
}
$("lCsv").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(lCsv());$("lCsvMsg").textContent="Copiato: incollalo in Excel (separatore ;)."}catch{$("lCsvMsg").textContent="Copia non consentita dal browser."}});

// ---------- Kanban dei lead ----------
// Stessi dati e filtri della tabella (tranne lo Stato, che sono le colonne). Si parte sempre dal Kanban entrando nel tab.
// Qualificato non è uno stato: trascinando lì il lead diventa prospect (fase Qualificato), come "Converti in prospect".
let lView="kanban";
const LDAYS=14,lSince=x=>x.statoAt||x.createdAt||0;
function lVisible(x){const t=lst.q.toLowerCase();
  return msPass(LMS.filter(id=>id!=="lStato"),x)&&(!t||[x.name,x.contact,x.role,x.email,...(x.prodotti||[]),x.owner,x.note,x.lostCause,x.lostReason].join(" ").toLowerCase().includes(t))}
function lCard(x){
  const cs=olkCts(x),c=cs.find(v=>v.primary)||cs[0]||{},d=lSince(x)?Math.floor((Date.now()-lSince(x))/864e5):null,late=d!=null&&d>LDAYS;
  const ago=d==null?"":d===0?"oggi":d===1?"da 1 giorno":`da ${d} giorni`;
  return `<article class="k-card" tabindex="0" data-id="${esc(x.id)}" aria-label="${esc(x.name)}, ${esc(x.stato)}. Invio per aprire, frecce per spostare.">
    <div class="nm">${esc(x.name)}</div><div class="ow">${x.owner==="TBD"?`<span class="tbd">TBD</span>`:esc(x.owner)}</div>
    ${c.name?`<div class="ct">${esc(c.name)}${c.role?` · ${esc(c.role)}`:""}</div>`:""}
    ${(x.prodotti||[]).length?`<div class="pr">${x.prodotti.map(p=>`<span>${esc(p)}</span>`).join("")}</div>`:""}
    <div class="age ${late?"late":""}">${[x.fonte,ago?`${x.stato==="Da contattare"?"in attesa":"in questo stato"} ${ago}`:""].filter(Boolean).map(esc).join(" · ")}</div>
  </article>`;
}
function lBoard(V){
  let h=LAPERTI.map(s=>{const R=V.filter(x=>x.stato===s).sort((a,b)=>lSince(a)-lSince(b)||String(a.name).localeCompare(b.name,"it"));sortRows(R,"lead");const nOld=R.filter(x=>lSince(x)&&Date.now()-lSince(x)>LDAYS*864e5).length;
    return `<section class="k-col" data-col="${s}" aria-label="${s}: ${R.length} lead"><h3>${s}<span class="n">${R.length}</span></h3><div class="k-bar ${lcls(s)}"></div>
      <div class="k-sum">${R.length===1?"1 lead":R.length+" lead"}${nOld?` · <b class="late">${nOld===1?"1 fermo":nOld+" fermi"} da oltre ${LDAYS} giorni</b>`:""}</div>
      <div class="k-cards">${R.map(lCard).join("")||`<p class="sm k-empty">Nessun lead</p>`}</div></section>`}).join("");
  const zone=(s,cl,hint)=>{const R=s==="Qualificato"?[]:V.filter(x=>x.stato===s).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)),M=8;
    return `<section class="k-zone ${cl}" data-col="${s}" aria-label="${s}: ${R.length} lead"><h3>${s}<span>${s==="Qualificato"?"":R.length}</span></h3><p>${hint}</p>
      <ul>${R.slice(0,M).map(x=>`<li><button type="button" data-kopen="${esc(x.id)}">${esc(x.name)}${causeTxt(x)?` · ${esc(causeTxt(x))}`:""}</button></li>`).join("")}${R.length>M?`<li class="sm">+ altri ${R.length-M} (vedi la Tabella)</li>`:""}</ul></section>`};
  h+=`<div class="k-closed">${zone("Qualificato","win","Trascina qui: diventa prospect (fase Qualificato) con contatti e attività.")}${zone("Non interessato","lost","Trascina qui: ti chiedo il motivo.")}${zone("Nessuna risposta","ghost","Trascina qui chi non risponde più.")}</div>`;
  const f=document.activeElement?.closest?.("#lBoard .k-card")?.dataset.id;
  $("lBoard").innerHTML=h;
  if(f)$("lBoard").querySelector(`.k-card[data-id="${CSS.escape(f)}"]`)?.focus({preventScroll:true});
}
async function lSave(x,ch){
  const before={...x};Object.assign(x,ch);render();
  try{const r=await api(`/api/leads?id=${encodeURIComponent(x.id)}`,{method:"PUT",body:{...before,...ch,baseUpdatedAt:before.updatedAt}});x.updatedAt=r.updatedAt;return true}
  catch(e){Object.assign(x,before);render();toast(e.message,false);if(e.status===409||e.status===404)load(true);return false}
}
async function lMove(id,to){
  const x=L.find(v=>v.id===id);if(!x||x.stato===to)return;
  if(to==="Qualificato"){
    if(!await confirmBox({title:"Qualificato: convertire in prospect?",ok:"Converti in prospect",
      html:`Viene creato il prospect <b>${esc(x.name)}</b> in fase Qualificato, con contatti, prodotti, owner, fonte, note e attività. Il lead passa nei Prospect.`}))return;
    try{await lConvDo(id)}catch(e){toast(e.message,false)}return;
  }
  if(!LEAD_STATI.includes(to))return;
  let lost="",cause="";
  if(to==="Non interessato"){
    const r=await askBox({title:"Non interessato?",html:`<b>${esc(x.name)}</b> esce dalla pipeline aperta. Qual è la causa?`,cause:CAUSE_PERSO,input:"es. rimandato al 2028",actions:[["no","Annulla"],["ok","Segna come non interessato","danger solid"]]});
    if(r.v!=="ok")return;lost=r.text.trim();cause=r.cause;
  }
  const prev={stato:x.stato,lostCause:x.lostCause||"",lostReason:x.lostReason||"",statoAt:x.statoAt};
  if(!await lSave(x,{stato:to,lostCause:cause,lostReason:to==="Non interessato"?lost:"",statoAt:Date.now()}))return;
  kLast={id,prev,lead:true};toast(`${x.name} → ${to} · salvato`,true);
}
document.querySelector("[data-lview]").parentElement.addEventListener("click",e=>{const b=e.target.closest("[data-lview]");if(b){lView=b.dataset.lview==="kanban"?"kanban":"table";renderLead()}});
$("lBoard").addEventListener("click",e=>{
  if(Date.now()-kNoClick<400)return;
  const b=e.target.closest("[data-kopen]")||e.target.closest(".k-card");if(!b)return;
  const x=L.find(v=>v.id===(b.dataset.kopen||b.dataset.id));if(x)openLe(x);
});
$("lBoard").addEventListener("keydown",e=>{
  const c=e.target.closest(".k-card");if(!c)return;const x=L.find(v=>v.id===c.dataset.id);if(!x)return;
  const O=[...LAPERTI,"Qualificato"],i=O.indexOf(x.stato);
  if(e.key==="Enter"||e.key===" "){e.preventDefault();openLe(x)}
  else if(e.key==="ArrowRight"&&i>=0&&i<O.length-1){e.preventDefault();lMove(x.id,O[i+1])}
  else if(e.key==="ArrowLeft"&&i>0){e.preventDefault();lMove(x.id,O[i-1])}
});

// ---------- import CSV / Excel ----------
// Tutto avviene nella pagina: si legge il file, si riconoscono le colonne, si controllano i duplicati
// (stessa mail, oppure stessa Azienda + Referente se la mail manca) contro lead e prospect,
// e solo dopo la conferma si manda al server, a blocchi. Non si cancella mai niente.
const IMP_FIELDS=[["name","Azienda",/^(azienda|societ[aà]|company|ragione sociale|cliente)$/i],["contact","Referente",/^(referente|nome referente|nome|contatto|nome e cognome)$/i],
  ["role","Ruolo",/^(ruolo|role|posizione|job title|qualifica)$/i],["email","Mail referente",/(mail|e-mail)/i],["prodotti","Prodotto di interesse",/(prodott|interess)/i],
  ["owner","Owner",/^(owner|chi invia|responsabile|commerciale)$/i],["fonte","Fonte",/^(fonte|source|origine)$/i],["note","Note",/^(note|nota|commenti)$/i]];
let IMP=null;
const impEmpty=v=>!v||/^[-–—]$/.test(String(v).trim());
const impKey=x=>x.email?"m:"+x.email.toLowerCase():"n:"+(x.name+"|"+(x.contact||"")).toLowerCase().replace(/\s+/g," ").trim();
function decodeText(buf){try{return new TextDecoder("utf-8",{fatal:true}).decode(buf).replace(/^﻿/,"")}catch{return new TextDecoder("windows-1252").decode(buf)}}
function parseCSV(text){
  const head=text.split(/\r?\n/).slice(0,10).join("\n"),sep=(head.match(/;/g)||[]).length>=(head.match(/,/g)||[]).length?";":(head.includes("\t")?"\t":",");
  const rows=[];let row=[],cell="",q=false;
  for(let i=0;i<text.length;i++){const ch=text[i];
    if(q){if(ch=='"'){if(text[i+1]=='"'){cell+='"';i++}else q=false}else cell+=ch}
    else if(ch=='"'&&!cell)q=true;else if(ch===sep){row.push(cell);cell=""}
    else if(ch=="\n"||ch=="\r"){if(ch=="\r"&&text[i+1]=="\n")i++;row.push(cell);rows.push(row);row=[];cell=""}else cell+=ch}
  if(cell||row.length){row.push(cell);rows.push(row)}
  return rows.map(r=>r.map(x=>x.trim()));
}
// Lettore minimo di .xlsx (zip + XML), senza librerie: legge il primo foglio.
async function unzip(buf){
  const dv=new DataView(buf),u8=new Uint8Array(buf),files={};
  let e=buf.byteLength-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw new Error("Il file Excel non è leggibile.");
  let p=dv.getUint32(e+16,true);const n=dv.getUint16(e+10,true);
  for(let i=0;i<n;i++){
    const meth=dv.getUint16(p+10,true),size=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);
    const name=new TextDecoder().decode(u8.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
    files[name]=async()=>{const lnl=dv.getUint16(off+26,true),lxl=dv.getUint16(off+28,true),data=u8.slice(off+30+lnl+lxl,off+30+lnl+lxl+size);
      if(meth===0)return new TextDecoder().decode(data);
      if(meth!==8)throw new Error("Formato Excel non supportato.");
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text()};
  }
  return files;
}
async function parseXLSX(buf){
  const z=await unzip(buf),xml=async n=>z[n]?new DOMParser().parseFromString(await z[n](),"application/xml"):null;
  const ss=await xml("xl/sharedStrings.xml"),strs=ss?[...ss.getElementsByTagName("si")].map(si=>[...si.getElementsByTagName("t")].map(t=>t.textContent).join("")):[];
  const wb=await xml("xl/workbook.xml"),rels=await xml("xl/_rels/workbook.xml.rels");
  let sheet="xl/worksheets/sheet1.xml";
  const first=wb&&wb.getElementsByTagName("sheet")[0];
  if(first&&rels){const rid=first.getAttribute("r:id")||first.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
    const r=[...rels.getElementsByTagName("Relationship")].find(x=>x.getAttribute("Id")===rid);
    if(r){const t=r.getAttribute("Target");sheet=t.startsWith("/")?t.slice(1):"xl/"+t.replace(/^\.\//,"")}}
  const ws=await xml(sheet);if(!ws)throw new Error("Nel file Excel non trovo il foglio.");
  const col=ref=>{let n=0;for(const ch of ref.replace(/\d+/g,""))n=n*26+ch.charCodeAt(0)-64;return n-1};
  const rows=[];
  for(const r of ws.getElementsByTagName("row")){const out=[];
    for(const c of r.getElementsByTagName("c")){const t=c.getAttribute("t"),v=c.getElementsByTagName("v")[0]?.textContent??"";
      const val=t==="s"?strs[+v]??"":t==="inlineStr"?[...c.getElementsByTagName("t")].map(x=>x.textContent).join(""):t==="b"?(v==="1"?"VERO":"FALSO"):v;
      out[col(c.getAttribute("r")||"A")]=String(val).trim()}
    rows[(+r.getAttribute("r")||rows.length+1)-1]=Array.from(out,x=>x??"")}
  return Array.from(rows,r=>r||[]);
}
function impGuess(head){const used=new Set();return head.map(h=>{const f=IMP_FIELDS.find(([k,,re])=>!used.has(k)&&re.test(String(h).trim()));if(f){used.add(f[0]);return f[0]}return String(h).trim()?"+note":""})}
function impHeader(rows){let best=0,bi=0;rows.slice(0,20).forEach((r,i)=>{const n=impGuess(r).filter(k=>k&&k!=="+note").length;if(n>best){best=n;bi=i}});return bi}
// "Mattia Vidiri (Davide e Ila)" → owner "Mattia V." + nota "Owner: Davide e Ila"; un owner già noto resta com'è
function impOwner(v){if(impEmpty(v))return["TBD",""];const m=String(v).match(/^([^(]+?)\s*(?:\((.*)\))?$/),base=(m?m[1]:v).trim(),extra=m&&m[2]?m[2].trim():"";
  const known=owners().find(o=>o.toLowerCase()===base.toLowerCase());if(known)return[known,extra?`Owner: ${extra}`:""];
  const p=base.split(/\s+/),short=p.length>1?p[0][0].toUpperCase()+p[0].slice(1).toLowerCase()+" "+p[p.length-1][0].toUpperCase()+".":base;
  return[short,extra?`Owner: ${extra}`:""]}
// prodotti riconosciuti dalle parole; se la cella non è un semplice elenco di prodotti, il testo originale va nelle Note
function impProd(v){if(impEmpty(v))return[[],""];
  const map=[[/training|ar\/vr|realt[aà] (virtuale|aumentata)/i,"Training AR/VR"],[/field intelligence/i,"Field Intelligence"],[/digital twin/i,"Digital Twin"],[/laborator/i,"Laboratori Virtuali"]];
  const out=map.filter(([re])=>re.test(v)).map(([,p])=>p);
  const clean=out.length&&String(v).split(/\s*[+,;]\s*|\s+e\s+/).every(part=>part.split(/\s+/).length<=3&&map.some(([re])=>re.test(part)));
  return[out,clean?"":`Interesse: ${v}`]}
const xlDate=(h,v)=>/data|date/i.test(h)&&/^\d{5}(\.\d+)?$/.test(v)?new Date(Math.round((+v-25569)*864e5)).toLocaleDateString("it-IT",{timeZone:"UTC"}):v;
function impBuild(){
  const I=IMP,head=I.rows[I.hi],out=[];
  for(const r of I.rows.slice(I.hi+1)){
    const x={name:"",contact:"",role:"",email:"",prodotti:[],owner:"TBD",fonte:I.fonte,stato:"Da contattare",note:""},notes=[];
    I.map.forEach((k,i)=>{const v=String(r[i]??"").trim();if(!k||impEmpty(v))return;
      if(k==="+note")notes.push(`${head[i]}: ${xlDate(head[i],v)}`);
      else if(k==="prodotti"){const[p,n]=impProd(v);x.prodotti=p;if(n)notes.unshift(n)}
      else if(k==="owner"){const[o,n]=impOwner(v);x.owner=o;if(n)notes.push(n)}
      else if(k==="note")notes.unshift(v);
      else if(k==="fonte")x.fonte=FONTI.find(f=>f.toLowerCase()===v.toLowerCase())||I.fonte;
      else x[k]=v.slice(0,k==="email"?120:k==="name"?80:60)});
    const other=I.map.some((k,i)=>k&&k!=="name"&&!impEmpty(String(r[i]??"")));
    if(!x.name||/^\d+$/.test(x.name)||!other)continue;   // righe di titolo, totali, note
    if(x.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.email)){notes.push(`Mail non valida: ${x.email}`);x.email=""}
    x.note=[I.extra.trim(),...notes].filter(Boolean).join(" · ").slice(0,2000);out.push(x)}
  const leads=new Map(L.map(v=>[impKey(v),v])),pros=new Map(P.map(v=>[impKey(v),v])),seen=new Set();
  out.forEach((x,i)=>{const k=impKey(x);x._st=pros.has(k)?"pro":leads.has(k)?"dup":seen.has(k)?"twice":"new";x._old=leads.get(k)||pros.get(k);seen.add(k);
    if(x._st==="dup"&&!I.choice[i])I.choice[i]="keep"});
  I.items=out;
}
// File passati da Excel in modo sbagliato: ogni riga in una sola cella ("a,b,c") → si ridivide come CSV;
// accenti rovinati da una doppia conversione (es. "opportunitÃ¡") → si riparano.
const CP1252="€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ";
function fixMoji(v){
  if(!/[ÃÂâ][\x80-\xbf€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ¡-¿]/.test(v))return v;
  const b=[];for(const ch of v){const c=ch.charCodeAt(0),i=CP1252.indexOf(ch);if(c<256)b.push(c);else if(i>=0)b.push(128+i);else return v}
  try{return new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array(b))}catch{return v}
}
function impFix(rows){
  const full=rows.filter(r=>r.some(x=>String(x).trim()));
  const one=full.filter(r=>r.filter(x=>String(x).trim()).length===1&&/[,;\t]/.test(r.find(x=>String(x).trim())));
  if(full.length&&one.length>=full.length*.8)rows=parseCSV(rows.map(r=>r.find(x=>String(x).trim())||"").join("\n"));
  return rows.map(r=>r.map(x=>fixMoji(String(x??""))));
}
// ---------- import da HubSpot (export delle trattative) ----------
// Riconosciuto da "Record ID" + nome + fase. Ogni trattativa va dove dice la sua fase; Fonte = HubSpot,
// il numero HubSpot ("HubSpot #…") nelle Note serve a non importare due volte la stessa trattativa.
const HS_STAGE={"TARGETED":["lead","Da contattare"],"PROSPECTING":["lead","Primo contatto"],"LOST":["lead","Non interessato"],"CLOSED LOST":["lead","Non interessato"],
  "QUALIFIED":["pro","Qualificato"],"FORECASTED":["pro","Negoziazione"],"PROJECT CONFIRMED":["pro","Vinto"],"CLOSED WON":["pro","Vinto"]};
const HS_COLS={id:/^record id$/i,name:/^(azienda|nome (della )?trattativa|deal name)$/i,stage:/^(stato|fase( della trattativa)?|deal stage)$/i,
  close:/^(data di chiusura|close date)$/i,owner:/^(owner|proprietario( della trattativa)?|deal owner)$/i,amount:/^(valore|importo|amount)$/i};
function hsDetect(rows){
  for(let hi=0;hi<Math.min(rows.length,10);hi++){const c={};
    rows[hi].forEach((h,i)=>{for(const[k,re]of Object.entries(HS_COLS))if(c[k]==null&&re.test(String(h).trim()))c[k]=i});
    if(c.id!=null&&c.name!=null&&c.stage!=null)return{hi,c}}
  return null;
}
const hsNorm=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const hsK=v=>{const n=Number(String(v).replace(",","."));return v!==""&&Number.isFinite(n)&&n>=0?Math.round(n/100)/10:null};
const hsDate=v=>{const m=String(v).match(/^(\d{4})-(\d{2})-(\d{2})/)||String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return !m?"":m[1].length===4?`${m[1]}-${m[2]}-${m[3]}`:`${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`};
function hsOwner(v){v=String(v||"").trim();if(!v)return["TBD",""];
  if(/\(deactivated user\)|\(disattivat/i.test(v))return["TBD",`Owner HubSpot: ${v.replace(/\s*\(.*\)\s*$/,"")} (disattivato)`];
  return[impOwner(v)[0],""]}
function hsBuild(){
  const I=IMP,{hi,c}=I.hs,out=[],seen=new Set();
  const done=new Set();for(const x of[...L,...P]){const m=String(x.note||"").match(/HubSpot #(\d+)/g);if(m)m.forEach(t=>done.add(t.slice(9)))}
  const pool=[...L.map(o=>({o,k:"lead",t:"lead"})),...P.map(o=>({o,k:"pro",t:"prospect"})),...A.map(o=>({o,k:"cli",t:"cliente"}))].map(e=>({...e,n:hsNorm(e.o.name)})).filter(e=>e.n);
  for(const r of I.rows.slice(hi+1)){
    const g=k=>c[k]==null?"":String(r[c[k]]??"").trim(),name=g("name").replace(/\s+/g," "),id=g("id");
    if(!name)continue;
    const stage=g("stage").toUpperCase(),[dest,st]=HS_STAGE[stage]||["lead","Da contattare"];
    const[owner,on]=hsOwner(g("owner")),k=hsK(g("amount")),close=hsDate(g("close"));
    const notes=[id?`HubSpot #${id}`:"",on,HS_STAGE[stage]?"":`Fase HubSpot: ${g("stage")||"—"}`];
    const x={dest,name:name.slice(0,80),contact:"",role:"",email:"",prodotti:[],owner,fonte:"HubSpot",_id:id};
    if(dest==="lead"){Object.assign(x,{stato:st,lostReason:st==="Non interessato"?"Perso su HubSpot":""});
      if(k!=null||close)notes.push(`Valore HubSpot: ${k!=null?hsKf(k):"—"} · chiusura ${close?hsDf(close):"—"}`)}
    else Object.assign(x,{fase:st,valore:k,prob:null,closeDate:close,nextAction:"",nextDate:"",lostReason:""});
    x.note=notes.filter(Boolean).join(" · ");
    const nn=hsNorm(name),same=pool.find(e=>e.n===nn&&e.k===dest),other=pool.find(e=>e.n===nn&&e.k!==dest),
      like=dest==="pro"&&!same&&!other&&pool.find(e=>e.n.length>=3&&(` ${nn} `.includes(` ${e.n} `)||` ${e.n} `.includes(` ${nn} `)));
    if(id&&done.has(id))x._st="done";
    else if(id&&seen.has(id))x._st="twice";
    else if(same){x._st="dup";x._old=same.o;x._why=`Già presente tra i ${same.t==="lead"?"lead":"prospect"}${same.k==="pro"?" · fase "+same.o.fase:" · "+same.o.stato}`}
    else if(other||like){const e=other||like;x._st="ask";x._why=`${other?"Stesso nome di":"Simile a"} ${e.t} “${e.o.name}”${e.k==="pro"?" · fase "+e.o.fase:""}`}
    else x._st="new";
    if(id)seen.add(id);out.push(x)}
  I.items=out;out.forEach((x,i)=>{if(x._st==="dup"&&!I.choice[i])I.choice[i]="keep"});
}
const hsKf=k=>fmtK(k)+" k€",hsDf=d=>d.split("-").reverse().join("/");
function hsDraw(){
  const I=IMP,d=$("imp"),C={new:0,dup:0,ask:0,done:0,twice:0};I.items.forEach(x=>C[x._st]++);
  const open=I.items.filter((x,i)=>x._st==="ask"&&!I.choice[i]).length;
  const go=I.items.filter((x,i)=>x._st==="new"||(x._st==="ask"&&I.choice[i]==="imp")||(x._st==="dup"&&I.choice[i]==="over"));
  const seg=(i,a,b)=>`<span class="seg">${[a,b].map(([v,l])=>`<button type="button" data-ch="${i}" data-v="${v}" class="${I.choice[i]===v?"on":""}">${l}</button>`).join("")}</span>`;
  const act=(x,i)=>x._st==="new"?`<span class="chip k-new">Nuovo</span>`:x._st==="done"?`<span class="chip k-skip">Già importato</span>`:x._st==="twice"?`<span class="chip k-skip">Ripetuto nel file</span>`
    :x._st==="dup"?seg(i,["keep","Tieni esistente"],["over","Aggiorna"])+`<div class="hs-why">${esc(x._why)}</div>`
    :seg(i,["imp","Importa"],["skip","Salta"])+`<div class="hs-why">⚠ ${esc(x._why)}</div>`;
  const GR=[["pro","Prospect",["Qualificato","Negoziazione","Vinto"],"fase"],["lead","Lead",["Da contattare","Primo contatto","Non interessato"],"stato"]];
  const sec=GR.map(([dest,title,sts,f])=>{const all=I.items.filter(x=>x.dest===dest);if(!all.length)return"";
    return`<h3 class="hs-g">${title} <span class="hs-n">${all.length}</span> <span class="sm">${sts.map(s=>`${s} ${all.filter(x=>x[f]===s).length}`).join(" · ")}</span></h3>`+
    sts.map(s=>{const rs=I.items.map((x,i)=>[x,i]).filter(([x])=>x.dest===dest&&x[f]===s);if(!rs.length)return"";
      const ask=rs.some(([x,i])=>x._st==="ask"&&!I.choice[i]);
      return`<details class="hs-d" ${s!=="Non interessato"||ask?"open":""}><summary>${s} · ${rs.length}${ask?' <span class="chip k-dup">da decidere</span>':""}</summary><div class="imp-tw"><table class="imp-t"><thead><tr><th></th><th>Azienda</th><th>Owner</th>${dest==="pro"?"<th>Valore</th><th>Chiusura</th>":""}<th>Note</th></tr></thead><tbody>
      ${rs.map(([x,i])=>`<tr class="${x._st==="done"||x._st==="twice"||(x._st==="ask"&&I.choice[i]==="skip")?"skip":x._st==="ask"&&!I.choice[i]?"hs-ask":""}"><td>${act(x,i)}</td><td><b>${esc(x.name)}</b></td><td>${esc(x.owner)}</td>
        ${dest==="pro"?`<td class="num">${x.valore!=null?hsKf(x.valore):"—"}</td><td>${x.closeDate?hsDf(x.closeDate):"—"}</td>`:""}<td class="sm imp-note">${esc(x.note)}</td></tr>`).join("")}</tbody></table></div></details>`}).join("")}).join("");
  const nl=go.filter(x=>x.dest==="lead").length,np=go.filter(x=>x.dest==="pro").length;
  d.innerHTML=`<div class="imp-h"><h2 id="impT">Importa “${esc(I.name)}”</h2><p class="sm">${I.items.length} trattative HubSpot trovate.</p></div>
  <div class="imp-b">
    <p class="msg hs-info"><b>Export HubSpot riconosciuto.</b> Ogni trattativa va dove dice la sua fase: TARGETED → lead Da contattare · PROSPECTING → lead Primo contatto · LOST → lead Non interessato · QUALIFIED → prospect Qualificato · FORECASTED → prospect Negoziazione · PROJECT CONFIRMED → prospect Vinto. Fonte: HubSpot. Il numero HubSpot va nelle Note, così un secondo import della stessa trattativa la salta.</p>
    <div class="imp-sum"><span class="k-new">${C.new} nuove</span>${C.ask?`<span class="k-dup">${C.ask} con nome simile a dati esistenti</span>`:""}${C.dup?`<span class="k-pro">${C.dup} già presenti</span>`:""}${C.done?`<span class="k-skip">${C.done} già importate</span>`:""}${C.twice?`<span class="k-skip">${C.twice} ripetute nel file</span>`:""}</div>
    ${C.ask?`<p class="sm">Le righe in giallo hanno un nome uguale o simile a un cliente, prospect o lead esistente: scegli <b>Importa</b> o <b>Salta</b> per ognuna (oppure <span class="seg"><button type="button" data-hall="imp">Importa tutte</button><button type="button" data-hall="skip">Salta tutte</button></span>).</p>`:""}
    ${C.dup?`<p class="sm">Per le già presenti con lo stesso nome: "Aggiorna" riporta sul dato esistente owner, valore, chiusura e note del file (fase e stato restano).</p>`:""}
    ${sec}
    <p class="msg" id="impMsg"></p>
  </div>
  <div class="imp-f"><span class="sm">${open?`Scegli cosa fare delle ${open} righe in giallo.`:`Verranno importati ${np} prospect e ${nl} lead. Nessun dato esistente viene cancellato.`}</span><button class="btn" type="button" data-impclose>Annulla</button><button class="btn pri" type="button" id="impGo" ${go.length&&!open?"":"disabled"}>Importa ${go.length}</button></div>`;
  if(!d.open)d.showModal();
}
async function hsSend(){
  const I=IMP;if(I.busy)return;I.busy=true;$("impGo").disabled=true;
  const pick=dest=>I.items.map((x,i)=>{if(x.dest!==dest)return null;const{_st,_old,_why,_id,dest:_d,...v}=x;
    return _st==="new"||(_st==="ask"&&I.choice[i]==="imp")?v:_st==="dup"&&I.choice[i]==="over"?{...v,replaceId:_old.id}:null}).filter(Boolean);
  const R={lead:[0,0],pro:[0,0]};
  try{for(const[dest,url]of[["pro","/api/prospects?action=import"],["lead","/api/leads?action=import"]]){const items=pick(dest);
      for(let i=0;i<items.length;i+=50){$("impMsg").textContent=`Importazione ${dest==="pro"?"prospect":"lead"}… ${i} di ${items.length}`;
        const r=await api(url,{method:"POST",body:{items:items.slice(i,i+50)}});R[dest][0]+=r.added;R[dest][1]+=r.replaced}}
    $("imp").close();await load();
    $("msg").textContent=`Import HubSpot completato: ${R.pro[0]} prospect e ${R.lead[0]} lead aggiunti${R.pro[1]+R.lead[1]?`, ${R.pro[1]+R.lead[1]} aggiornati`:""}.`;
    setTimeout(()=>{if($("msg").textContent.startsWith("Import HubSpot"))$("msg").textContent=""},10000)}
  catch(e){const sv=R.pro[0]+R.pro[1]+R.lead[0]+R.lead[1];$("impMsg").textContent=`${e.message}${sv?` (già salvati: ${R.pro[0]} prospect e ${R.lead[0]} lead aggiunti, ${R.pro[1]+R.lead[1]} aggiornati; riaprendo il file le trattative già salvate risultano "Già importate")`:""}`;
    I.busy=false;$("impGo").disabled=false;if(sv)load(true)}
}
async function impOpen(file){
  const d=$("imp");
  try{
    const buf=await file.arrayBuffer(),xlsx=/\.xlsx$/i.test(file.name)||new Uint8Array(buf.slice(0,2)).join()==="80,75";
    if(/\.xls$/i.test(file.name))throw new Error("Il formato .xls (Excel vecchio) non è supportato: salva il file come .xlsx o .csv.");
    const rows=impFix((xlsx?await parseXLSX(buf):parseCSV(decodeText(buf))).filter(r=>r));
    if(!rows.length)throw new Error("Il file è vuoto.");
    const hs=hsDetect(rows);
    if(hs){IMP={name:file.name,rows,hs,choice:{},busy:false};hsBuild();hsDraw();return}
    const hi=impHeader(rows),map=impGuess(rows[hi]);
    if(!map.includes("name"))throw new Error("Non trovo la colonna dell'azienda (es. \"Azienda\"): controlla l'intestazione del file.");
    IMP={name:file.name,rows,hi,map,fonte:"",extra:"",choice:{},all:"",busy:false};impBuild();impDraw();
  }catch(e){d.innerHTML=`<div class="imp-h"><h2 id="impT">Importa lead</h2></div><div class="imp-b"><p class="msg err">${esc(e.message)}</p></div><div class="imp-f"><button class="btn" value="close" data-impclose>Chiudi</button></div>`;if(!d.open)d.showModal()}
}
function impStart(){
  IMP=null;const d=$("imp");
  d.innerHTML=`<div class="imp-h"><h2 id="impT">Importa lead da CSV o Excel</h2><p class="sm">Le righe si aggiungono ai lead esistenti: niente viene cancellato. Prima di salvare vedi tutto e scegli cosa fare dei duplicati.</p></div>
    <div class="imp-b"><div class="imp-drop" id="impDrop"><p>Trascina qui il file, oppure</p><button class="btn pri" type="button" id="impPick">Scegli file .csv / .xlsx</button>
    <p class="sm">Va bene anche un CSV salvato da Excel (separatore ; e accenti). Colonne riconosciute da sole: Azienda, Referente, Ruolo, Mail, Prodotto/Interesse, Owner/Chi invia, Fonte, Note; le altre finiscono nelle Note. Un export delle trattative di HubSpot viene riconosciuto e smistato tra lead e prospect secondo la fase.</p></div></div>
    <div class="imp-f"><button class="btn" type="button" data-impclose>Annulla</button></div>`;
  d.showModal();$("impPick").focus();
}
function impDraw(){
  const I=IMP,d=$("imp"),C={new:0,dup:0,pro:0,twice:0};I.items.forEach(x=>C[x._st]++);
  const over=I.items.filter((x,i)=>x._st==="dup"&&I.choice[i]==="over").length,tot=C.new+over;
  const head=I.rows[I.hi],fl=[["","— ignora —"],["+note","→ nelle Note"],...IMP_FIELDS.map(([k,l])=>[k,l])];
  const st=x=>x._st==="new"?`<span class="chip k-new">Nuovo</span>`:x._st==="pro"?`<span class="chip k-pro" title="${esc(x._old.name)} · fase ${esc(x._old.fase)}">Già prospect</span>`:x._st==="twice"?`<span class="chip k-skip">Ripetuto nel file</span>`:"";
  d.innerHTML=`<div class="imp-h"><h2 id="impT">Importa “${esc(I.name)}”</h2><p class="sm">${I.items.length} righe trovate (intestazione alla riga ${I.hi+1}; righe vuote, titoli e totali ignorati).</p></div>
  <div class="imp-b">
    <div class="row2 imp-opt"><label class="f"><span>Fonte per tutte le righe</span><select id="impFonte"><option value="">—</option>${FONTI.map(f=>`<option ${f===I.fonte?"selected":""}>${f}</option>`).join("")}</select></label>
    <label class="f"><span>Aggiungi alle Note di ogni lead</span><input id="impExtra" maxlength="100" placeholder="es. SMAU Milano 2026" value="${esc(I.extra)}"></label></div>
    <details class="imp-map"><summary>Colonne del file → campi (riconosciute da sole, puoi correggerle)</summary><div class="imp-cols">${head.map((h,i)=>`<label>${esc(h)||"(senza nome)"}<select data-col="${i}">${fl.map(([k,l])=>`<option value="${k}" ${I.map[i]===k?"selected":""}>${l}</option>`).join("")}</select></label>`).join("")}</div></details>
    <div class="imp-sum"><span class="k-new">${C.new} nuovi</span>${C.dup?`<span class="k-dup">${C.dup} già presenti tra i lead</span>`:""}${C.pro?`<span class="k-pro">${C.pro} già prospect (non importati)</span>`:""}${C.twice?`<span class="k-skip">${C.twice} ripetuti nel file (non importati)</span>`:""}</div>
    ${C.dup?`<p class="sm">Per i già presenti: <span class="seg"><button type="button" data-all="keep" class="${I.all==="keep"?"on":""}">Tieni tutti gli esistenti</button><button type="button" data-all="over" class="${I.all==="over"?"on":""}">Sovrascrivi tutti</button></span> oppure scegli riga per riga. "Sovrascrivi" aggiorna i dati del lead esistente con quelli del file (lo stato resta).</p>`:""}
    <div class="imp-tw"><table class="imp-t"><thead><tr><th></th><th>Azienda</th><th>Referente</th><th>Ruolo</th><th>Mail referente</th><th>Prodotto di interesse</th><th>Owner</th><th>Note</th></tr></thead><tbody>
    ${I.items.map((x,i)=>`<tr class="${x._st==="pro"||x._st==="twice"?"skip":""}"><td>${x._st==="dup"?`<span class="seg"><button type="button" data-ch="${i}" data-v="keep" class="${I.choice[i]==="keep"?"on":""}">Tieni esistente</button><button type="button" data-ch="${i}" data-v="over" class="${I.choice[i]==="over"?"on":""}">Sovrascrivi</button></span>`:st(x)}</td>
      <td><b>${esc(x.name)}</b></td><td>${esc(x.contact)}</td><td>${esc(x.role)}</td><td>${esc(x.email)||'<span class="sm">—</span>'}</td>
      <td>${x.prodotti.map(p=>`<span class="chip pr">${esc(p)}</span>`).join("")||'<span class="sm">—</span>'}</td>
      <td>${esc(x.owner)}${x._st==="dup"&&x._old.owner!==x.owner?`<br><span class="sm">ora: ${esc(x._old.owner)}</span>`:""}</td><td class="sm imp-note">${esc(x.note)}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="msg" id="impMsg"></p>
  </div>
  <div class="imp-f"><span class="sm">Verranno aggiunti ${C.new} lead${over?` e aggiornati ${over}`:""}. Nessun dato esistente viene cancellato.</span><button class="btn" type="button" data-impclose>Annulla</button><button class="btn pri" type="button" id="impGo" ${tot?"":"disabled"}>Importa ${tot}</button></div>`;
  if(!d.open)d.showModal();
}
async function impSend(){
  const I=IMP;if(I.busy)return;I.busy=true;$("impGo").disabled=true;
  const items=I.items.map((x,i)=>{const{_st,_old,...v}=x;return _st==="new"?v:_st==="dup"&&I.choice[i]==="over"?{...v,replaceId:_old.id}:null}).filter(Boolean);
  let added=0,replaced=0;
  try{for(let i=0;i<items.length;i+=50){$("impMsg").textContent=`Importazione… ${i} di ${items.length}`;
      const r=await api("/api/leads?action=import",{method:"POST",body:{items:items.slice(i,i+50)}});added+=r.added;replaced+=r.replaced}
    $("imp").close();await load();
    $("msg").textContent=`Import completato: ${added} lead aggiunti${replaced?`, ${replaced} aggiornati`:""}.`;setTimeout(()=>{if($("msg").textContent.startsWith("Import completato"))$("msg").textContent=""},8000)}
  catch(e){$("impMsg").textContent=`${e.message}${added||replaced?` (già salvati: ${added} aggiunti, ${replaced} aggiornati)`:""}`;I.busy=false;$("impGo").disabled=false;if(added||replaced)load(true)}
}
$("impBtn").addEventListener("click",impStart);
$("impFile").addEventListener("change",e=>{const f=e.target.files[0];e.target.value="";if(f)impOpen(f)});
$("imp").addEventListener("click",e=>{
  if(e.target.closest("[data-impclose]")){$("imp").close();return}
  if(e.target.id==="impPick"){$("impFile").click();return}
  if(e.target.id==="impGo"){IMP.hs?hsSend():impSend();return}
  const ha=e.target.closest("[data-hall]");if(ha){IMP.items.forEach((x,i)=>{if(x._st==="ask")IMP.choice[i]=ha.dataset.hall});hsDraw();return}
  const a=e.target.closest("[data-all]");if(a){IMP.all=a.dataset.all;IMP.items.forEach((x,i)=>{if(x._st==="dup")IMP.choice[i]=IMP.all});impDraw();return}
  const c=e.target.closest("[data-ch]");if(c){IMP.choice[c.dataset.ch]=c.dataset.v;IMP.all="";IMP.hs?hsDraw():impDraw()}
});
$("imp").addEventListener("change",e=>{if(!IMP)return;
  if(e.target.id==="impFonte"){IMP.fonte=e.target.value;impBuild();impDraw()}
  if(e.target.dataset.col!=null){IMP.map[+e.target.dataset.col]=e.target.value;impBuild();impDraw()}
  if(e.target.id==="impExtra"){IMP.extra=e.target.value;impBuild();impDraw()}});
$("imp").addEventListener("dragover",e=>{if($("impDrop")){e.preventDefault();$("impDrop").classList.add("over")}});
$("imp").addEventListener("dragleave",()=>$("impDrop")?.classList.remove("over"));
$("imp").addEventListener("drop",e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)impOpen(f)});

// ---------- Online ora ----------
// Colleghi entrati con Microsoft che hanno la pagina aperta (visti negli ultimi 2 minuti), solo nome.
// Arriva con il caricamento dei dati ogni 15 secondi. Nessuno online: il riquadro non compare.
const ONL_COL=["#2A47C6","#7a4fb3","#c2571a","#1d6fb8","#a23b72","#4d7c0f","#b45309","#475569"];
const onlCol=n=>{let h=0;for(const c of n)h=(h*31+c.charCodeAt(0))>>>0;return ONL_COL[h%ONL_COL.length]};
const onlIni=n=>(String(n).split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join("")||"?").toUpperCase();
function renderOnline(us){
  const av=u=>`<span style="background:${onlCol(u.name)}" title="${esc(u.name)}">${esc(onlIni(u.name))}</span>`;
  const stk=us.slice(0,4).map(av).join("")+(us.length>4?`<span class="more">+${us.length-4}</span>`:"");
  const h=`Online ora · ${us.length}`,li=us.map(u=>`<li><span class="a" style="background:${onlCol(u.name)}">${esc(onlIni(u.name))}</span><span class="nm">${esc(u.name)}${u.me?" <small>(tu)</small>":""}</span><span class="dot">● ${u.ago<45?"adesso":Math.max(1,Math.round(u.ago/60))+" min fa"}</span></li>`).join("");
  for(const[box,s,hh,l]of[["onl","onlStk","onlH","onlList"],["mOnl","mOnlStk","mOnlH","mOnlList"]]){
    $(box).hidden=!us.length;if(!us.length)$(box).open=false;$(s).innerHTML=stk;$(hh).textContent=h;$(l).innerHTML=li}
  $("onlT").innerHTML=`<b>${us.length} online</b> ora`;$("onl").querySelector("summary").dataset.tip=`Online ora: ${us.length}`;
}
document.addEventListener("click",e=>{for(const id of["onl","mOnl"]){const d=$(id);if(d.open&&!d.contains(e.target))d.open=false}});
document.addEventListener("keydown",e=>{if(e.key==="Escape")for(const id of["onl","mOnl"])if($(id).open){$(id).open=false;$(id).querySelector("summary").focus()}});

// ---------- Menzioni ----------
// "@luca.g" in una nota avvisa luca.g@techstar.it (mail con il link alla scheda + campanella "Menzioni").
// Scrivendo @ compare l'elenco dei colleghi già entrati con Microsoft. Solo chi entra con Microsoft può taggare.
let MZ={sso:false,items:[],unread:0,people:[]},mnMe="";
const MN_KIND={prospect:["Prospect","prospect"],account:["Cliente","clienti"],lead:["Lead","lead"]};
const mnTags=t=>{const o=new Set();for(const m of String(t||"").matchAll(/(^|[^\w.@])@([a-z0-9][a-z0-9._-]{0,63})/gi)){const x=m[2].toLowerCase().replace(/[._-]+$/,"");if(x)o.add(x)}return o};
const mnWhen=t=>{const d=new Date(t),m=Math.round((Date.now()-t)/6e4);if(m<1)return"adesso";if(m<60)return m+" min fa";const hm=`${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
  return d.toDateString()===new Date().toDateString()?"oggi "+hm:`${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")} ${hm}`};
function renderBell(){
  const li=MZ.items.length?MZ.items.map(m=>{const k=MN_KIND[m.kind]||["",""];return `<li><button type="button" class="${m.read?"":"nu"}" data-mid="${esc(m.id)}" data-kind="${esc(k[1])}" data-iid="${esc(m.iid)}"><span><b class="w">${esc(m.by)}</b> ti ha menzionato su <b>${esc(k[0])} · ${esc(m.name)}</b></span><q>${esc(m.text)}</q><small>${esc(mnWhen(m.t))}</small></button></li>`}).join("")
    :`<li class="none">Nessuna menzione. Quando un collega scrive <b>@${esc(mnMe||"tuo.nome")}</b> in una nota, la trovi qui e ti arriva una mail.</li>`;
  for(const id of["bell","mBell"]){const d=$(id);d.hidden=!MZ.sso;const n=d.querySelector(".bn");n.hidden=!MZ.unread;n.textContent=MZ.unread>9?"9+":MZ.unread;
    d.querySelector("ul").innerHTML=li;d.querySelector(".ball").hidden=!MZ.unread;d.querySelector("summary").dataset.tip=MZ.unread?`Menzioni: ${MZ.unread} da leggere`:"Menzioni"}
  $("bell").querySelector("h4").firstChild.textContent=MZ.unread?`Menzioni · ${MZ.unread} ${MZ.unread===1?"nuova":"nuove"}`:"Menzioni";$("mBell").querySelector("h4").firstChild.textContent=$("bell").querySelector("h4").firstChild.textContent;
}
async function mnRead(body){try{await api("/api/mentions",{method:"POST",body});for(const m of MZ.items)if(body.all||body.ids.includes(m.id))m.read=true;MZ.unread=MZ.items.filter(m=>!m.read).length;renderBell()}catch{}}
for(const id of["bell","mBell"]){const d=$(id);
  d.querySelector("ul").addEventListener("click",e=>{const b=e.target.closest("[data-mid]");if(!b)return;d.open=false;if(b.classList.contains("nu"))mnRead({ids:[b.dataset.mid]});openDeep(b.dataset.kind,b.dataset.iid)});
  d.querySelector(".ball").addEventListener("click",()=>mnRead({all:true}))}
document.addEventListener("click",e=>{for(const id of["bell","mBell"]){const d=$(id);if(d.open&&!d.contains(e.target))d.open=false}});
document.addEventListener("keydown",e=>{if(e.key==="Escape")for(const id of["bell","mBell"])if($(id).open){$(id).open=false;$(id).querySelector("summary").focus()}});
// Apre la scheda del link e mette in evidenza la nota.
function openDeep(t,id){
  const it=t==="prospect"?P.find(x=>x.id===id):t==="clienti"?A.find(x=>x.id===id):t==="lead"?L.find(x=>x.id===id):null;
  setTab(t,true);
  if(!it){toast(t==="lead"?"Lead non trovato: forse è stato convertito in prospect o eliminato.":"Scheda non trovata: forse è stata eliminata.",false);return}
  if(t==="prospect")openPr(it);else if(t==="clienti")openDr(it);else openLe(it);
  const n=$(t==="prospect"?"p_note":t==="clienti"?"e_note":"l_note");
  setTimeout(()=>{n.scrollIntoView({block:"center",behavior:"smooth"});n.classList.add("mflash");setTimeout(()=>n.classList.remove("mflash"),3000)},300);
}
// Elenco che compare scrivendo @ nel campo Note
let mnBox=null,mnSel=0,mnList=[],mnTa=null,mnQ=null;
function mnCtx(ta){const b=ta.value.slice(0,ta.selectionStart),m=b.match(/(^|[^\w.@])@([\w.-]*)$/);return m?{q:m[2].toLowerCase(),start:ta.selectionStart-m[2].length-1}:null}
function mnClose(){if(mnBox)mnBox.remove();mnTa=null;mnQ=null}
function mnOpen(ta){
  const c=MZ.sso&&ta.selectionStart===ta.selectionEnd&&mnCtx(ta);if(!c){mnClose();return}
  const q=c.q;mnList=MZ.people.filter(p=>!q||p.tag.startsWith(q)||p.name.toLowerCase().split(/\s+/).some(w=>w.startsWith(q))).slice(0,6);
  if(mnQ!==q)mnSel=0;mnQ=q;mnTa=ta;
  if(!mnBox){mnBox=document.createElement("div");mnBox.className="mdd";mnBox.addEventListener("mousedown",e=>{e.preventDefault();const li=e.target.closest("[data-i]");if(li)mnPick(+li.dataset.i)})}
  mnBox.innerHTML=(mnList.length?`<h5>Tagga un collega</h5><ul role="listbox">${mnList.map((p,i)=>`<li role="option" data-i="${i}" class="${i===mnSel?"on":""}" aria-selected="${i===mnSel}"><span class="a${p.online?" g":""}" style="background:${onlCol(p.name)}">${esc(onlIni(p.name))}</span><span class="nm">${esc(p.name)}</span><small>@${esc(p.tag)}</small></li>`).join("")}</ul>`:"")+
    `<div class="tip">${q&&!mnList.length?q.includes(".")?`Nessun collega con questo nome: con <b>@${esc(q)}</b> la mail va a ${esc(q)}@techstar.it`:`Nessun collega con questo nome. Per chi non è ancora entrato scrivi nome e cognome della mail, es. <b>@mario.bianchi</b>`:`Non è in elenco? Scrivi il nome della sua mail, es. <b>@mario.bianchi</b>: riceverà la mail su @techstar.it`}</div>`;
  if(mnBox.parentElement!==ta.parentElement)ta.parentElement.appendChild(mnBox);
}
function mnPick(i){const ta=mnTa,p=mnList[i];if(!ta||!p)return;const c=mnCtx(ta);if(!c)return;
  const ins="@"+p.tag+" ",end=ta.selectionStart;ta.value=ta.value.slice(0,c.start)+ins+ta.value.slice(end);ta.selectionStart=ta.selectionEnd=c.start+ins.length;mnClose();mnHint(ta);ta.focus()}
// Sotto il campo: chi verrà avvisato al salvataggio (solo i tag nuovi rispetto alla nota aperta)
function mnHint(ta){const h=$(ta.id+"H");if(!h)return;
  if(!MZ.sso){h.innerHTML="";return}
  const old=mnTags(ta.dataset.orig),fresh=[...mnTags(ta.value)].filter(t=>!old.has(t)&&t!==mnMe&&(MZ.people.some(p=>p.tag===t)||t.includes(".")));
  const who=fresh.slice(0,10).map(t=>{const p=MZ.people.find(x=>x.tag===t);return p?p.name:t+"@techstar.it"});
  h.innerHTML=`Scrivi <b>@</b> per taggare un collega: riceve una mail con il link a questa scheda.`+(who.length?`<span class="mchip">✉ Al salvataggio avviso: ${esc(who.join(", "))}</span>`:"")}
function mnReset(id){const ta=$(id);ta.dataset.orig=ta.value;mnClose();mnHint(ta)}
for(const id of["e_note","p_note","l_note","eAtx","pAtx","lAtx"]){const ta=$(id);
  for(const ev of["input","click","keyup"])ta.addEventListener(ev,e=>{if(ev==="keyup"&&["ArrowDown","ArrowUp","Enter","Tab","Escape"].includes(e.key))return;mnOpen(ta);if(ev==="input")mnHint(ta)});
  ta.addEventListener("blur",()=>setTimeout(()=>{if(mnTa===ta&&document.activeElement!==ta)mnClose()},120));
  ta.addEventListener("keydown",e=>{if(mnTa!==ta||!mnBox||!mnBox.isConnected)return;
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();mnClose();return}
    if(!mnList.length)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();mnSel=(mnSel+(e.key==="ArrowDown"?1:-1)+mnList.length)%mnList.length;mnOpen(ta)}
    else if(e.key==="Enter"||e.key==="Tab"){e.preventDefault();mnPick(mnSel)}})}

// avvio: se la sessione è valida si entra direttamente
{const q=new URLSearchParams(location.search),e=q.get("sso");
  if(e){$("ssoMsg").textContent=SSO_ERR[e]||SSO_ERR.errore;q.delete("sso");history.replaceState(null,"",location.pathname+(q.size?"?"+q:"")+location.hash)}}
fetch("/api/me",{credentials:"same-origin"}).then(async r=>{const d=await r.json().catch(()=>({}));
  if(r.ok){setUser(d.user);showApp()}else{setSso(!!d.sso);showLogin()}}).catch(showLogin);
// il burn down si adatta alla larghezza: ridisegnato quando cambia la finestra
// ---------- Da fare ----------
// Elenco calcolato dai dati (nessun servizio esterno): un prospect compare una volta sola, con il primo motivo
// che lo riguarda (prima gli urgenti). "Solo i miei" usa il nome scelto in "Io sono", salvato nel browser.
const T_KEY="todoMe",T_MINE="todoMine";
// tMe: i nomi scelti (più di uno se si seguono account insieme a un collega). Vale anche un owner che li contiene, es. "Leo P. / Luca G.".
let tMe=(()=>{const v=localStorage.getItem(T_KEY)||"";try{const a=JSON.parse(v);if(Array.isArray(a))return a.filter(x=>typeof x==="string")}catch{}return v?[v]:[]})(),tMine=localStorage.getItem(T_MINE)!=="0",tCache={U:[],I:[]};
const dayN=s=>{const[y,m,d]=s.split("-").map(Number);return Date.UTC(y,m-1,d)/864e5};
const dayAdd=n=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const ggTxt=n=>n===1?"1 giorno":n+" giorni";
const WD=["domenica","lunedì","martedì","mercoledì","giovedì","venerdì","sabato"];
function todoItems(){
  const t=today(),tn=dayN(t),in7=dayAdd(7),in30=dayAdd(30),old30=Date.now()-30*864e5,old14=Date.now()-14*864e5;
  const isMine=o=>{const t=String(o||"").toLowerCase();return tMe.some(n=>t===n.toLowerCase()||t.includes(n.toLowerCase()))};
  const mine=tMine&&tMe.length?x=>isMine(x.owner):()=>true;
  const U=[],I=[];
  for(const p of P){if(!isOpen(p)||!mine(p))continue;
    const meta=[p.fase,p.valore!=null&&p.valore!==""?fmtD(p.valore,1):"",p.owner&&!(tMine&&tMe.length===1&&p.owner===tMe[0])?p.owner:""].filter(Boolean).join(" · ");
    const base={p,meta,name:p.name},hasTodo=ACT.some(a=>a.kind==="prospect"&&a.ref===p.id&&a.type==="todo"&&!a.done);
    if(p.nextDate&&p.nextDate<t&&!hasTodo){const n=tn-dayN(p.nextDate);U.push({...base,why:"Azione scaduta",what:p.nextAction||"Prossima azione",pill:"scaduta da "+ggTxt(n),late:1,go:"Apri",k:-n});continue}
    if(p.closeDate&&p.closeDate<t){const n=tn-dayN(p.closeDate);U.push({...base,why:"Chiusura superata",what:"data di chiusura passata, ancora aperto",pill:"da "+ggTxt(n),late:1,go:"Aggiorna",k:-n});continue}
    if((p.fase==="Proposta inviata"||p.fase==="Negoziazione")&&!p.nextAction&&!p.nextDate){U.push({...base,why:"Senza prossima azione",what:"nessuna azione pianificata",pill:"",go:"Pianifica",k:0});continue}
    if(p.nextDate&&p.nextDate<=in7&&!hasTodo){const n=dayN(p.nextDate)-tn;I.push({...base,why:"Azione in arrivo",what:p.nextAction||"Prossima azione",pill:n===0?"oggi":n===1?"domani":WD[new Date(p.nextDate+"T12:00").getDay()]+" "+fmtDay(p.nextDate).slice(0,5),go:"Apri",k:n});continue}
    if(p.closeDate&&p.closeDate<=in30){const n=dayN(p.closeDate)-tn;I.push({...base,why:"Chiude a breve",what:"chiusura prevista "+(n===0?"oggi":"tra "+ggTxt(n)),pill:fmtDay(p.closeDate),go:"Apri",k:10+n});continue}
    if(p.updatedAt&&p.updatedAt<old30){const n=Math.floor((Date.now()-p.updatedAt)/864e5);I.push({...base,why:"Fermo",what:"nessun aggiornamento da "+ggTxt(n),pill:"dal "+new Date(p.updatedAt).toLocaleDateString("it-IT",{day:"2-digit",month:"2-digit"}),go:"Apri",k:100-n})}
  }
  // Da fare delle attività (clienti, prospect, lead): scaduti → Urgente, entro 7 giorni → Importante. "Solo i miei" guarda a chi è assegnato.
  const KN={prospect:"Prospect",account:"Cliente",lead:"Lead"};
  for(const a of ACT){if(a.type!=="todo"||a.done||!a.due||a.due>in7)continue;
    const it=a.kind==="prospect"?P.find(x=>x.id===a.ref):a.kind==="account"?A.find(x=>x.id===a.ref):L.find(x=>x.id===a.ref);
    if(!it||(a.kind==="prospect"&&!isOpen(it))||(tMine&&tMe.length&&!isMine(a.assignee)))continue;
    const n=dayN(a.due)-tn,row={act:a,it,src:"☐ Attività",name:it.name,what:a.text,meta:KN[a.kind]+(a.assignee?" · assegnata a "+a.assignee:""),pill:"",go:"Apri"};
    if(n<0)U.push({...row,why:"Scaduta da "+ggTxt(-n),late:1,k:n});
    else I.push({...row,why:n===0?"Entro oggi":n===1?"Entro domani":"Entro "+WD[new Date(a.due+"T12:00").getDay()].slice(0,3)+" "+fmtDay(a.due).slice(0,5),k:n});
  }
  const nl=L.filter(x=>x.stato==="Da contattare"&&x.createdAt&&x.createdAt<old14&&mine(x)).sort((a,b)=>String(a.name).localeCompare(String(b.name),"it",{sensitivity:"base"}));
  if(nl.length)I.push({lead:1,why:"Lead da qualificare",name:nl.length===1?nl[0].name:nl.length+' lead "Da contattare"',what:"da più di 14 giorni",
    meta:"Lead · "+nl.slice(0,3).map(x=>x.name).join(", ")+(nl.length>3?"…":""),pill:String(nl.length),go:"Vedi",k:1e6,one:nl.length===1?nl[0]:null});
  // a pari urgenza: nome dell'azienda, poi testo, poi id, così l'ordine non cambia a ogni aggiornamento (il database non garantisce l'ordine)
  const ord=(a,b)=>a.k-b.k||String(a.name).localeCompare(String(b.name),"it",{sensitivity:"base"})||String(a.what).localeCompare(String(b.what),"it")||String(a.act?.id||a.p?.id||"").localeCompare(String(b.act?.id||b.p?.id||""));
  U.sort(ord);I.sort(ord);return{U,I};
}
function renderTodo(){
  const os=owners().filter(o=>o!=="TBD");for(const n of tMe)if(!os.includes(n))os.push(n);
  const want=os.map(o=>`<label><input type="checkbox" value="${esc(o)}"${tMe.includes(o)?" checked":""}> ${esc(o)}</label>`).join("");
  const ml=$("tMeList");if(ml.dataset.h!==want){ml.innerHTML=want;ml.dataset.h=want}
  for(const c of ml.querySelectorAll("input"))c.checked=tMe.includes(c.value);
  $("tMeS").textContent=tMe.length?tMe[0]+(tMe.length>1?" + "+(tMe.length-1):""):"scegli il tuo nome…";$("tMeBox").title=tMe.join(", ");
  $("tMeClr").hidden=!tMe.length;
  const on=tMine&&tMe.length>0;
  for(const b of document.querySelectorAll("[data-tmine]"))b.setAttribute("aria-pressed",String((b.dataset.tmine==="1")===on));
  $("tHint").textContent=tMine&&!tMe.length?"Scegli il tuo nome in \"Io sono\" per vedere solo le tue attività. Intanto vedi quelle di tutti.":"";
  const{U,I}=todoItems();
  $("nTodoU").textContent=U.length||"";$("nTodoI").textContent=I.length||"";
  $("tabTodo").setAttribute("aria-label","Da fare: "+U.length+" urgenti, "+I.length+" importanti");
  if(tab!=="todo")return;
  const row=(x,i,g)=>`<li><button type="button" class="t-row" data-g="${g}" data-i="${i}"><span class="t-why">${esc(x.why)}</span><span class="t-w"><span>${x.src?`<span class="tsrc">${esc(x.src)}</span>`:""}<b>${esc(x.name)}</b> · ${esc(x.what)}</span><small>${esc(x.meta)}</small></span>${x.pill?`<span class="t-pill${x.late?" late":""}">${esc(x.pill)}</span>`:""}<span class="t-go">${esc(x.go)} ›</span></button></li>`;
  const box=(cls,title,sub,arr,g)=>`<section class="t-box ${cls}" aria-label="${title}"><h2>${title} · ${arr.length}<small>${sub}</small></h2>${arr.length?`<ul>${arr.map((x,i)=>row(x,i,g)).join("")}</ul>`:`<p class="t-empty">Niente qui. 👍</p>`}</section>`;
  tCache={U,I};
  $("tList").innerHTML=box("t-u","Urgente","da fare subito",U,"U")+box("t-i","Importante","prossimi 7–30 giorni",I,"I");
}
$("tList").addEventListener("click",e=>{const b=e.target.closest(".t-row");if(!b)return;const x=tCache[b.dataset.g][+b.dataset.i];if(!x)return;
  if(x.lead){if(x.one){openLe(x.one);return}lst.stato=["Da contattare"];lView="table";lst.owner=tMine&&tMe.length?L.map(x=>x.owner).filter((o,i,a)=>o&&a.indexOf(o)===i&&tMe.some(n=>String(o).toLowerCase().includes(n.toLowerCase()))):[];setTab("lead",true);renderLead();return}
  if(x.act){const k=x.act.kind;setTab(k==="account"?"clienti":k,true);
    if(k==="prospect"){openPr(x.it);ctP.show("at")}else if(k==="account"){openDr(x.it);ctE.show("at")}else{openLe(x.it);ctL.show("at")}return}
  openPr(P.find(p=>p.id===x.p.id)||x.p)});
const tMeSave=()=>{if(tMe.length)localStorage.setItem(T_KEY,JSON.stringify(tMe));else localStorage.removeItem(T_KEY);renderTodo()};
$("tMeList").addEventListener("change",e=>{const c=e.target;if(c.type!=="checkbox")return;tMe=c.checked?[...tMe.filter(n=>n!==c.value),c.value]:tMe.filter(n=>n!==c.value);if(c.checked)tMine=true;tMeSave()});
$("tMeClr").addEventListener("click",()=>{tMe=[];tMeSave()});
document.addEventListener("click",e=>{const d=$("tMeBox");if(d.open&&!d.contains(e.target))d.open=false});
document.addEventListener("keydown",e=>{const d=$("tMeBox");if(e.key==="Escape"&&d.open){d.open=false;d.querySelector("summary").focus()}});
document.querySelector("#vTodo .k-seg").addEventListener("click",e=>{const b=e.target.closest("[data-tmine]");if(!b)return;tMine=b.dataset.tmine==="1";localStorage.setItem(T_MINE,tMine?"1":"0");renderTodo();if(tMine&&!tMe.length)$("tMeBox").open=true});
let rzT;addEventListener("resize",()=>{clearTimeout(rzT);rzT=setTimeout(()=>{if(tab==="dashboard")renderDash()},150)});

// ---------- ricerca globale (Ctrl K o /) ----------
// Cerca in clienti, contratti, prospect e lead (archivio compreso): nel nome e nei referenti (nome, ruolo, email),
// senza badare a maiuscole e accenti. Al massimo GS_MAX risultati per gruppo; Invio o clic apre la scheda.
const GS_MAX=5,gsMac=/Mac|iPhone|iPad/.test(navigator.platform||"");
const gsN=s=>String(s??"").split("").map(c=>c.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()[0]||c).join("");
function gsMark(s,q){s=String(s??"");const i=gsN(s).indexOf(q);return i<0?esc(s):esc(s.slice(0,i))+"<mark>"+esc(s.slice(i,i+q.length))+"</mark>"+esc(s.slice(i+q.length))}
// 0 = il nome inizia con il testo, 1 = il nome lo contiene, 2 = lo contiene un referente; null = nessuna corrispondenza.
function gsHit(x,q){const n=gsN(x.name);if(n.startsWith(q))return{r:0};if(n.includes(q))return{r:1};
  const c=olkCts(x).find(c=>[c.name,c.role,c.email].some(v=>gsN(v).includes(q)));return c?{r:2,c}:null}
const gsWho=h=>h.c?" · referente "+(h.c.name||h.c.email):"";
const gsEur=c=>{let t=0,any=false;for(const y of cYears(c)){const v=cRev(c,y);if(v!=null){t+=v;any=true}}return any?" · "+numIt(Math.round(t*100000)/100)+" €":""};
let gsRes=[],gsOn=0,gsBack=null;
function gsFind(q){
  const sort=(a,b)=>a.r-b.r||String(a.t).localeCompare(String(b.t),"it");
  const cl=[],co=[],pr=[],le=[];
  for(const a of A){const h=gsHit(a,q);
    if(h)cl.push({r:h.r,t:a.name,ic:"🏢",s:`Cliente · ${a.stato||"Attivo"}${a.stato==="Chiuso"&&a.lostCause?" ("+a.lostCause+")":""} · owner ${a.curr||"TBD"}${gsWho(h)}`,go:()=>{setTab("clienti",true);openDr(a)}});
    if(Array.isArray(a.contracts))for(const c of a.contracts){const n=gsN(c.name);if(n.includes(q))co.push({r:n.startsWith(q)?0:1,t:c.name||"Contratto",ic:"📄",s:`Contratto di ${a.name}${c.closeDate?" · firmato "+fmtDay(c.closeDate):""}${gsEur(c)}`,go:()=>{setTab("clienti",true);openDr(a,c.id)}})}}
  for(const p of P){const h=gsHit(p,q);if(h)pr.push({r:h.r,t:p.name,ic:"📈",s:`Prospect · ${p.fase}${p.fase==="Perso"&&p.lostCause?" ("+p.lostCause+")":""}${p.convertedTo?" · in archivio":""}${p.valore!=null&&p.valore!==""?" · "+fmtK(p.valore)+" k€":""} · ${p.owner||"TBD"}${gsWho(h)}`,go:()=>{setTab("prospect",true);openPr(p)}})}
  for(const x of L){const h=gsHit(x,q);if(h)le.push({r:h.r,t:x.name,ic:"🎯",s:`Lead · ${x.stato||"Da contattare"}${x.stato==="Non interessato"&&x.lostCause?" ("+x.lostCause+")":""} · ${x.owner||"TBD"}${gsWho(h)}`,go:()=>{setTab("lead",true);openLe(x)}})}
  return [["Clienti",cl],["Contratti",co],["Prospect",pr],["Lead",le]].filter(g=>g[1].length).map(([h,R])=>[h,R.sort(sort)])}
function gsDraw(){
  const raw=$("gsQ").value.trim(),q=gsN(raw);gsRes=[];gsOn=0;
  if(q.length<2){$("gsL").innerHTML=`<p class="gp-e">Scrivi almeno 2 lettere: cerco in clienti, contratti, prospect e lead, anche nei referenti e in archivio.</p>`;$("gsQ").removeAttribute("aria-activedescendant");return}
  const G=gsFind(q);
  $("gsL").innerHTML=G.map(([h,R])=>`<div role="group" aria-label="${h}"><h3 aria-hidden="true"><span>${h}</span><span>${R.length>GS_MAX?`${GS_MAX} di ${R.length}`:R.length}</span></h3>`
    +R.slice(0,GS_MAX).map(r=>{const i=gsRes.push(r)-1;return `<div class="gp-r" role="option" id="gsR${i}" data-i="${i}" aria-selected="false"><span class="ic" aria-hidden="true">${r.ic}</span><span class="t"><b>${gsMark(r.t,q)}</b><small>${esc(r.s)}</small></span></div>`}).join("")+`</div>`).join("")
    ||`<p class="gp-e">Nessun risultato per “${esc(raw)}”.</p>`;
  gsSel(0)}
function gsSel(i){if(!gsRes.length)return;gsOn=(i+gsRes.length)%gsRes.length;
  for(const el of $("gsL").querySelectorAll(".gp-r")){const on=+el.dataset.i===gsOn;el.classList.toggle("on",on);el.setAttribute("aria-selected",on)}
  const el=$("gsR"+gsOn);$("gsQ").setAttribute("aria-activedescendant",el.id);el.scrollIntoView({block:"nearest"})}
function gsOpen(){if($("appView").hidden||$("gs").open)return;gsBack=document.activeElement;$("gs").showModal();$("gsQ").select();gsDraw()}
function gsGo(i){const r=gsRes[i];if(!r)return;gsBack=null;$("gs").close();r.go()}
for(const el of document.querySelectorAll(".gsk"))el.textContent=gsMac?"⌘ K":"Ctrl K";
if(gsMac)$("gsBtn").setAttribute("aria-keyshortcuts","Meta+K /");
$("gsBtn").addEventListener("click",gsOpen);$("gsMob").addEventListener("click",gsOpen);
$("gsX").addEventListener("click",()=>$("gs").close());
$("gs").addEventListener("close",()=>{if(gsBack&&gsBack.isConnected)gsBack.focus();gsBack=null});
$("gs").addEventListener("click",e=>{if(e.target===$("gs"))$("gs").close()});
$("gsQ").addEventListener("input",gsDraw);
$("gsQ").addEventListener("keydown",e=>{
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();gsSel(gsOn+(e.key==="ArrowDown"?1:-1))}
  else if(e.key==="Enter"){e.preventDefault();gsGo(gsOn)}
  else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();$("gs").close()}});
$("gsL").addEventListener("click",e=>{const r=e.target.closest(".gp-r");if(r)gsGo(+r.dataset.i)});
$("gsL").addEventListener("mousemove",e=>{const r=e.target.closest(".gp-r");if(r&&+r.dataset.i!==gsOn)gsSel(+r.dataset.i)});
document.addEventListener("keydown",e=>{
  if(e.key.toLowerCase()==="k"&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey){if($("appView").hidden)return;e.preventDefault();if($("gs").open)$("gsQ").select();else if(!document.querySelector("dialog[open]"))gsOpen();return}
  if(e.key==="/"&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const t=e.target;if(t.closest&&t.closest("input,textarea,select,[contenteditable=''],[contenteditable=true]"))return;
    if(document.querySelector("dialog[open]"))return;if(!$("appView").hidden){e.preventDefault();gsOpen()}}});
}
