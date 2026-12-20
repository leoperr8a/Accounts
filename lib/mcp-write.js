"use strict";
// Strumenti di scrittura del connettore Claude (lib/mcp.js). Regole, uguali per tutti gli strumenti:
// - nessuna cancellazione: non c'è uno strumento che toglie schede, attività, referenti o contratti;
// - i valori vuoti o mancanti si ignorano (non svuotano mai un campo), le note si aggiungono in fondo, i prodotti si sommano;
// - stessa logica, stesse notifiche, stesse @menzioni e stessa traccia nelle Modifiche della pagina;
// - autore: "Nome · via Claude", tramite una richiesta interna con una sessione dell'utente del token.
const { accounts, prospects, leads, activities } = require("./store");
const V = require("./validate");
const acts = require("./activities");
const { seal, session } = require("./auth");
const { notifyProspect, prospectChanges } = require("./notify");
const mentions = require("./mentions");
const crypto = require("node:crypto");

const COL = { cliente: accounts, prospect: prospects, lead: leads };
const KIND = { cliente: "account", prospect: "prospect", lead: "lead" };
const ATT = { chiamata: "call", incontro: "meet", mail: "mail", nota: "note" };
const QUADS = ["Grow", "Retain", "Adopt", "At Risk"];
const STATI_CLIENTE = ["Attivo", "In valutazione", "In pausa", "Chiuso"];
const APERTE = V.FASI.slice(0, 4);
const NOTE_MAX = { cliente: 1000, prospect: 2000, lead: 2000 };
const userErr = msg => Object.assign(new Error(msg), { user: true });
const s = v => (v === undefined || v === null ? "" : String(v).trim());
const norm = v => s(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(Date.now());
const strip = ({ id, ...d }) => d;

// Richiesta interna per le funzioni della pagina che leggono sessione e indirizzo del sito (notifiche, menzioni, autore).
function asUser(req, who) {
  const n = `${who.u.n || who.u.e} · via Claude`;
  const sid = seal({ exp: Date.now() + 10 * 60_000, u: { n, e: who.u.e } });
  const h = req.headers || {};
  return { method: "POST", url: "/mcp", headers: { host: h.host, "x-forwarded-host": h["x-forwarded-host"], "x-forwarded-proto": h["x-forwarded-proto"], cookie: `sid=${sid}` } };
}

async function find(tipo, id) {
  if (!COL[tipo]) throw userErr("Tipo non valido: cliente, prospect o lead.");
  const x = /^[\w-]{1,40}$/.test(s(id)) ? await COL[tipo].get(s(id)) : null;
  if (!x) throw userErr(`Nessun ${tipo} con id ${s(id)}. Usa 'cerca' per trovarlo.`);
  return x;
}
function appendNote(tipo, prev, add) {
  const t = s(add);
  if (!t) return prev || "";
  const out = prev ? `${prev}\n${t}` : t;
  if (out.length > NOTE_MAX[tipo]) throw userErr(`Le note di questa scheda sono quasi piene (massimo ${NOTE_MAX[tipo]} caratteri): registra il testo come attività con 'registra_attivita'.`);
  return out;
}
const addProdotti = (prev, add) => (Array.isArray(add) && add.length ? [...(prev || []), ...add] : prev || []);
function pick(list, v, label) {
  const t = s(v);
  if (!t) return "";
  const hit = list.find(x => norm(x) === norm(t));
  if (!hit) throw userErr(`${label} non valido: ${t}. Valori ammessi: ${list.join(", ")}.`);
  return hit;
}
function num(v, label, min, max) {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || (max !== undefined && n > max)) throw userErr(`${label} non valido: ${v}.`);
  return n;
}
function day(v, label) {
  const t = s(v);
  if (t && !/^\d{4}-\d\d-\d\d$/.test(t)) throw userErr(`${label}: usa il formato AAAA-MM-GG.`);
  return t;
}
// Patch senza i valori vuoti: quello che non c'è resta com'era.
const filled = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));

// Salvataggi: gli stessi passi di PUT /api/prospects, /api/leads e /api/accounts.
async function saveProspect(r, old, patch) {
  const prev = strip(old), id = old.id;
  const d = { ...prev, ...V.cleanProspect({ ...prev, ...patch }, prev.contacts), updatedAt: Date.now() };
  await prospects.save(id, d);
  const changes = prospectChanges(old, d);
  if (changes.length) await notifyProspect(r, { type: "update", prospect: d, changes });
  await mentions.onSave(r, { kind: "prospect", id, item: d, before: old.note, after: d.note });
  await acts.logChanges("prospect", id, old, d, session(r));
  if (old.fase !== d.fase) await acts.logSys("prospect", id, `Fase: ${old.fase || "—"} → ${d.fase}`, session(r));
  await acts.onProspectSave(r, id, old, d);
  return { id, ...d };
}
async function saveLead(r, old, patch) {
  const prev = strip(old), id = old.id;
  const d = { ...prev, ...V.cleanLead({ ...prev, ...patch }, prev.contacts), updatedAt: Date.now() };
  if (d.stato !== V.leadStato(old.stato)) d.statoAt = d.updatedAt;
  await leads.save(id, d);
  await mentions.onSave(r, { kind: "lead", id, item: d, before: old.note, after: d.note });
  await acts.logChanges("lead", id, old, d, session(r));
  return { id, ...d };
}
async function saveAccount(r, old, patch) {
  const prev = strip(old), id = old.id;
  // I contratti (e i ricavi) passano così come sono: il connettore non li cambia.
  const d = V.cleanAccount({ ...prev, contracts: Array.isArray(old.contracts) ? old.contracts : undefined, ...patch }, prev.contacts);
  d.n = old.n || null;
  d.updatedAt = Date.now();
  await accounts.save(id, d);
  await mentions.onSave(r, { kind: "account", id, item: d, before: old.note, after: d.note });
  await acts.logChanges("account", id, { ...old, contracts: V.legacyContracts(old) }, d, session(r));
  return { id, ...d };
}
const SAVE = { cliente: saveAccount, prospect: saveProspect, lead: saveLead };

// Doppioni per nome tra lead, prospect e clienti (uguale, o uno contenuto nell'altro).
async function sameName(name) {
  const q = norm(name);
  const [A, P, L] = await Promise.all([accounts.list(), prospects.list(), leads.list()]);
  const hit = x => { const n = norm(x.name); return n && (n === q || (q.length >= 4 && n.includes(q)) || (n.length >= 4 && q.includes(n))); };
  return [...A.filter(hit).map(x => ({ tipo: "cliente", id: x.id, nome: x.name })), ...P.filter(hit).map(x => ({ tipo: "prospect", id: x.id, nome: x.name, fase: x.fase })),
    ...L.filter(hit).map(x => ({ tipo: "lead", id: x.id, nome: x.name }))];
}
function contactIn(a) {
  return filled({ name: s(a.referente), role: s(a.ruolo), email: s(a.email), phone: s(a.telefono) });
}
const brief = (tipo, x) => ({ tipo, id: x.id, nome: x.name });

// Nome owner come lo usa il Portfolio (es. "Leo P." per Leo Perrotta): lo stesso già scritto nelle schede, se c'è.
async function ownerName(who) {
  const full = s(who.u.n), parts = full.split(/\s+/).filter(Boolean);
  if (!full || full.includes("@") || parts.length < 2) return full || s(who.u.e).split("@")[0];
  const short = `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
  const [A, P, L] = await Promise.all([accounts.list(), prospects.list(), leads.list()]);
  const names = new Set([...A.flatMap(a => [a.curr, a.future, a.prev]), ...P.map(p => p.owner), ...L.map(l => l.owner)]
    .flatMap(o => s(o).split(/[/+,]/)).map(o => o.trim()).filter(Boolean));
  const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${esc(norm(parts[0]))}\\s+${esc(norm(parts[parts.length - 1])[0])}\\.?$`);
  return [...names].find(o => norm(o) === norm(full)) || [...names].find(o => re.test(norm(o))) || short;
}

// Anteprima: cosa cambierebbe, campo per campo, senza scrivere niente.
const LABEL = { stato: "Stato", owner: "Owner", fonte: "Fonte", fase: "Fase", valore: "Valore (k€)", prob: "Probabilità %", closeDate: "Chiusura prevista",
  lostCause: "Causa", lostReason: "Dettagli causa", prodotti: "Prodotti di interesse", curr: "Owner attuale", future: "Owner futuro", target: "Quadrante target" };
const show = v => Array.isArray(v) ? v.join(", ") : v === undefined || v === null ? "" : String(v);
function diffs(x, patch) {
  const out = Object.entries(patch).filter(([k]) => LABEL[k]).map(([k, v]) => ({ campo: LABEL[k], prima: show(x[k]) || "—", dopo: show(v) || "—" })).filter(c => c.prima !== c.dopo);
  if (patch.note !== undefined && patch.note !== (x.note || "")) out.push({ campo: "Note", aggiunta: patch.note.slice((x.note || "").length).trim() });
  return out;
}
const CLEAN = { cliente: (x, p) => V.cleanAccount({ ...strip(x), contracts: Array.isArray(x.contracts) ? x.contracts : undefined, ...p }, x.contacts),
  prospect: (x, p) => V.cleanProspect({ ...strip(x), ...p }, x.contacts), lead: (x, p) => V.cleanLead({ ...strip(x), ...p }, x.contacts) };
const preview = o => ({ anteprima: o });

const TIPO = { type: "string", enum: ["cliente", "prospect", "lead"] };
const ID = { type: "string", description: "Id da 'cerca', 'elenco' o 'scheda'" };
const PROD = { type: "array", items: { type: "string" }, description: `Es. ${V.PRODOTTI.join(", ")}` };
const REF = {
  referente: { type: "string", description: "Nome e cognome del referente" }, ruolo: { type: "string" },
  email: { type: "string" }, telefono: { type: "string" },
};
const NOTA = { type: "string", description: "Testo da aggiungere in fondo alle note (le note esistenti restano)" };
const OPZ = "Campi vuoti o non indicati restano come sono.";
const CONF_DESC = "In due passi: senza 'conferma' non scrive niente e restituisce l'anteprima con un codice; mostra l'anteprima all'utente, chiedigli se procedere e solo dopo il suo sì ripeti la stessa chiamata, con gli stessi valori, aggiungendo conferma: <codice>.";

const TOOLS_W = [
  { name: "registra_attivita", title: "Registra un'attività",
    description: "Aggiunge una chiamata, un incontro, una mail o una nota alla cronologia di un cliente, prospect o lead (scheda Attività). Le @nome.cognome nel testo avvisano la persona come nella pagina.",
    inputSchema: { type: "object", properties: { tipo: TIPO, id: ID, attivita: { type: "string", enum: Object.keys(ATT) },
      testo: { type: "string", description: "Cosa è successo" }, data: { type: "string", description: "AAAA-MM-GG, predefinito oggi" } },
    required: ["tipo", "id", "attivita", "testo"], additionalProperties: false } },
  { name: "aggiungi_da_fare", title: "Aggiungi un Da fare",
    description: "Aggiunge un Da fare a un cliente, prospect o lead. In un prospect il primo Da fare aperto diventa la Prossima azione. Se non indichi a chi è assegnato, va all'owner della scheda.",
    inputSchema: { type: "object", properties: { tipo: TIPO, id: ID, cosa: { type: "string" }, entro: { type: "string", description: "AAAA-MM-GG" },
      assegnato_a: { type: "string", description: "Nome, es. come l'owner" } }, required: ["tipo", "id", "cosa"], additionalProperties: false } },
  { name: "completa_da_fare", title: "Segna un Da fare come fatto",
    description: "Spunta un Da fare (id_da_fare da 'scheda' o 'da_fare'). Non cancella niente: resta nella cronologia come fatto.",
    inputSchema: { type: "object", properties: { id_da_fare: { type: "string" } }, required: ["id_da_fare"], additionalProperties: false } },
  { name: "aggiungi_referente", title: "Aggiungi un referente",
    description: "Aggiunge un referente a un cliente, prospect o lead. Se esiste già (stessa email o stesso nome) usa 'aggiorna_referente'. principale: true lo rende il contatto principale.",
    inputSchema: { type: "object", properties: { tipo: TIPO, id: ID, ...REF, principale: { type: "boolean" } }, required: ["tipo", "id", "referente"], additionalProperties: false } },
  { name: "aggiorna_referente", title: "Aggiorna un referente",
    description: `Cambia ruolo, email, telefono o nome di un referente esistente, trovato per nome o email attuale. principale: true lo rende il contatto principale. ${OPZ} I referenti non si tolgono.`,
    inputSchema: { type: "object", properties: { tipo: TIPO, id: ID, chi: { type: "string", description: "Nome o email attuale del referente" },
      nuovo_nome: { type: "string" }, ruolo: { type: "string" }, email: { type: "string" }, telefono: { type: "string" }, principale: { type: "boolean" } },
    required: ["tipo", "id", "chi"], additionalProperties: false } },
  { name: "crea_lead", title: "Nuovo lead",
    description: "Crea un lead (stato Da contattare). Prima controlla i nomi simili tra lead, prospect e clienti: se ce ne sono, non crea nulla e li elenca; per crearlo comunque ripeti con crea_comunque: true.",
    inputSchema: { type: "object", properties: { nome: { type: "string", description: "Nome dell'azienda" }, ...REF,
      fonte: { type: "string", enum: V.FONTI }, prodotti: PROD, owner: { type: "string" }, note: { type: "string" }, crea_comunque: { type: "boolean" } },
    required: ["nome"], additionalProperties: false } },
  { name: "crea_prospect", title: "Nuovo prospect",
    description: "Crea un prospect in una fase aperta (predefinita Qualificato), con le stesse notifiche della pagina. Valore in migliaia di euro (k€). Controlla i nomi simili come 'crea_lead'; un lead che diventa prospect si qualifica con 'aggiorna_lead' (qualifica: true).",
    inputSchema: { type: "object", properties: { nome: { type: "string" }, fase: { type: "string", enum: APERTE }, valore_k_eur: { type: "number", minimum: 0 },
      probabilita: { type: "integer", minimum: 0, maximum: 100 }, chiusura_prevista: { type: "string", description: "AAAA-MM-GG" }, owner: { type: "string" },
      fonte: { type: "string", enum: V.FONTI }, prodotti: PROD, ...REF, note: { type: "string" }, crea_comunque: { type: "boolean" } },
    required: ["nome"], additionalProperties: false } },
  { name: "aggiorna_lead", title: "Aggiorna un lead",
    description: `Cambia stato, owner o fonte di un lead, aggiunge prodotti di interesse o una nota. Per 'Non interessato' serve la causa. qualifica: true lo trasforma in prospect (fase Qualificato) con referenti e attività, come il pulsante della pagina. ${OPZ}`,
    inputSchema: { type: "object", properties: { id: ID, stato: { type: "string", enum: V.LEAD_STATI }, owner: { type: "string" }, fonte: { type: "string", enum: V.FONTI },
      prodotti_da_aggiungere: PROD, nota_da_aggiungere: NOTA, causa: { type: "string", enum: V.CAUSE_PERSO }, dettagli_causa: { type: "string" },
      qualifica: { type: "boolean" } }, required: ["id"], additionalProperties: false } },
  { name: "aggiorna_prospect", title: "Aggiorna un prospect",
    description: `Cambia fase, valore (k€), probabilità, chiusura prevista, owner o fonte di un prospect, aggiunge prodotti o una nota. Per 'Perso' serve la causa. Stesse notifiche della pagina; ogni cambio resta nelle Modifiche. ${OPZ} La prossima azione si imposta con 'aggiungi_da_fare'.`,
    inputSchema: { type: "object", properties: { id: ID, fase: { type: "string", enum: V.FASI }, valore_k_eur: { type: "number", minimum: 0 },
      probabilita: { type: "integer", minimum: 0, maximum: 100 }, chiusura_prevista: { type: "string", description: "AAAA-MM-GG" }, owner: { type: "string" },
      fonte: { type: "string", enum: V.FONTI }, prodotti_da_aggiungere: PROD, nota_da_aggiungere: NOTA,
      causa_perdita: { type: "string", enum: V.CAUSE_PERSO }, dettagli_causa: { type: "string" } }, required: ["id"], additionalProperties: false } },
  { name: "aggiorna_cliente", title: "Aggiorna un cliente",
    description: `Cambia stato, owner attuale o futuro e quadrante target di un cliente, o aggiunge una nota. Per 'Chiuso' serve la causa. Contratti e ricavi non si toccano. ${OPZ}`,
    inputSchema: { type: "object", properties: { id: ID, stato: { type: "string", enum: STATI_CLIENTE }, owner_attuale: { type: "string" }, owner_futuro: { type: "string" },
      quadrante_target: { type: "string", enum: QUADS }, nota_da_aggiungere: NOTA,
      causa_chiusura: { type: "string", enum: V.CAUSE_CHIUSO }, dettagli_causa: { type: "string" } }, required: ["id"], additionalProperties: false } },
].map(t => ({ ...t,
  description: t.description + " " + CONF_DESC,
  inputSchema: { ...t.inputSchema, properties: { ...t.inputSchema.properties, conferma: { type: "string", description: "Codice dato dall'anteprima: mettilo solo dopo che l'utente ha detto sì in chat" } } },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, title: t.title } }));

const runW = {
  async registra_attivita(a, who, req, dry) {
    const x = await find(a.tipo, a.id), type = ATT[s(a.attivita)];
    if (!type) throw userErr("Attività non valida: chiamata, incontro, mail o nota.");
    if (!s(a.testo)) throw userErr("Scrivi cosa è successo.");
    if (dry) return preview({ azione: "Registra un'attività", su: brief(a.tipo, x), attivita: s(a.attivita), data: day(a.data, "Data") || today(), testo: s(a.testo) });
    const r = await acts.add(asUser(req, who), { kind: KIND[a.tipo], ref: x.id, type, text: s(a.testo), date: day(a.data, "Data") });
    return { fatto: "Attività registrata", su: brief(a.tipo, x), attivita: s(a.attivita), data: r.item.date };
  },
  async aggiungi_da_fare(a, who, req, dry) {
    if (a.tipo === "prospect" && !dry) await acts.backfill(); // una vecchia Prossima azione senza Da fare diventa prima un Da fare, come all'apertura della pagina
    const x = await find(a.tipo, a.id), own = s(x.owner || x.curr);
    const assignee = s(a.assegnato_a) || (own && own !== "TBD" ? own : "");
    if (!s(a.cosa)) throw userErr("Scrivi cosa c'è da fare.");
    if (dry) return preview({ azione: "Aggiungi un Da fare", su: brief(a.tipo, x), cosa: s(a.cosa), entro: day(a.entro, "Entro"), assegnato_a: assignee });
    const r = await acts.add(asUser(req, who), { kind: KIND[a.tipo], ref: x.id, type: "todo", text: s(a.cosa), due: day(a.entro, "Entro"), assignee });
    const p = a.tipo === "prospect" ? await prospects.get(x.id) : null;
    return { fatto: "Da fare aggiunto", id_da_fare: r.id, su: brief(a.tipo, x), entro: r.item.due || "", assegnato_a: r.item.assignee || "",
      ...(p ? { prossima_azione_del_prospect: p.nextAction || "", entro_prossima_azione: p.nextDate || "" } : {}) };
  },
  async completa_da_fare(a, who, req, dry) {
    const id = s(a.id_da_fare), old = /^[\w-]{1,60}$/.test(id) ? await activities.get(id) : null;
    if (!old || old.type !== "todo") throw userErr(`Nessun Da fare con id ${id}: usa 'scheda' o 'da_fare' per trovarlo.`);
    if (old.done) return { fatto: "Era già fatto", id_da_fare: id, cosa: old.text };
    if (dry) { const col = { account: "cliente", prospect: "prospect", lead: "lead" }[old.kind], x = col && await COL[col].get(old.ref);
      return preview({ azione: "Segna il Da fare come fatto", cosa: old.text, entro: old.due || "", ...(x ? { su: brief(col, x) } : {}) }); }
    const r = asUser(req, who);
    await acts.setDone(id, old, true, session(r));
    return { fatto: "Da fare segnato come fatto", id_da_fare: id, cosa: old.text };
  },
  async aggiungi_referente(a, who, req, dry) {
    const x = await find(a.tipo, a.id), c = contactIn(a), list = V.contactsOf(x);
    if (!c.name) throw userErr("Scrivi il nome del referente.");
    const dup = list.find(o => (c.email && norm(o.email) === norm(c.email)) || norm(o.name) === norm(c.name));
    if (dup) throw userErr(`${dup.name || dup.email} è già tra i referenti: usa 'aggiorna_referente'.`);
    const next = [...list.map(o => ({ ...o, primary: a.principale === true ? false : o.primary })), { ...c, primary: a.principale === true || !list.length }];
    if (dry) { CLEAN[a.tipo](x, { contacts: next }); return preview({ azione: "Aggiungi un referente", su: brief(a.tipo, x), referente: { nome: c.name, ruolo: c.role || "", email: c.email || "", telefono: c.phone || "" }, principale: a.principale === true || !list.length }); }
    const d = await SAVE[a.tipo](asUser(req, who), x, { contacts: next });
    return { fatto: "Referente aggiunto", su: brief(a.tipo, x), referenti: d.contacts.map(o => ({ nome: o.name, ruolo: o.role, email: o.email, telefono: o.phone, principale: o.primary })) };
  },
  async aggiorna_referente(a, who, req, dry) {
    const x = await find(a.tipo, a.id), q = norm(a.chi), list = V.contactsOf(x);
    const hits = list.filter(o => norm(o.email) === q || norm(o.name) === q);
    const c = hits.length === 1 ? hits[0] : null;
    if (!c) throw userErr(hits.length ? `Più referenti si chiamano ${s(a.chi)}: indica l'email.` : `Nessun referente "${s(a.chi)}" in questa scheda. Referenti: ${list.map(o => o.name || o.email).join(", ") || "nessuno"}.`);
    const upd = filled({ name: s(a.nuovo_nome), role: s(a.ruolo), email: s(a.email), phone: s(a.telefono) });
    if (!Object.keys(upd).length && a.principale !== true) throw userErr("Niente da cambiare: indica almeno un campo.");
    const next = list.map(o => o.id === c.id ? { ...o, ...upd, primary: a.principale === true || o.primary } : { ...o, primary: a.principale === true ? false : o.primary });
    if (dry) { CLEAN[a.tipo](x, { contacts: next });
      const lab = { name: "Nome", role: "Ruolo", email: "Email", phone: "Telefono" };
      return preview({ azione: "Aggiorna un referente", su: brief(a.tipo, x), referente: c.name || c.email,
        modifiche: [...Object.entries(upd).filter(([k, v]) => v !== c[k]).map(([k, v]) => ({ campo: lab[k], prima: c[k] || "—", dopo: v })), ...(a.principale === true && !c.primary ? [{ campo: "Principale", prima: "no", dopo: "sì" }] : [])] }); }
    const d = await SAVE[a.tipo](asUser(req, who), x, { contacts: next });
    const n = d.contacts.find(o => o.id === c.id);
    return { fatto: "Referente aggiornato", su: brief(a.tipo, x), referente: { nome: n.name, ruolo: n.role, email: n.email, telefono: n.phone, principale: n.primary } };
  },
  async crea_lead(a, who, req, dry) {
    const name = s(a.nome);
    if (!name) throw userErr("Scrivi il nome dell'azienda.");
    if (a.crea_comunque !== true) { const sim = await sameName(name); if (sim.length) return { fatto: "Non creato: ci sono già schede con un nome simile", simili: sim, come_procedere: "Aggiorna una di queste, oppure ripeti con crea_comunque: true." }; }
    const c = contactIn(a), r = asUser(req, who);
    const d = V.cleanLead({ name, contacts: c.name || c.email || c.phone ? [{ ...c, primary: true }] : [], fonte: pick(V.FONTI, a.fonte, "Fonte"),
      prodotti: a.prodotti, owner: s(a.owner) || await ownerName(who), note: s(a.note), stato: "Da contattare" });
    if (dry) return preview({ azione: "Crea un nuovo lead", nome: d.name, stato: d.stato, owner: d.owner, fonte: d.fonte, prodotti: d.prodotti, referente: d.contact, ruolo: d.role, email: d.email, note: d.note });
    d.createdAt = d.updatedAt = d.statoAt = Date.now();
    const id = "l" + crypto.randomBytes(6).toString("hex");
    await leads.save(id, d);
    await mentions.onSave(r, { kind: "lead", id, item: d, before: "", after: d.note });
    await acts.logSys("lead", id, "Creato con Claude", session(r));
    return { fatto: "Lead creato", lead: { tipo: "lead", id, nome: d.name, stato: d.stato, owner: d.owner } };
  },
  async crea_prospect(a, who, req, dry) {
    const name = s(a.nome);
    if (!name) throw userErr("Scrivi il nome dell'azienda.");
    if (a.crea_comunque !== true) { const sim = await sameName(name); if (sim.length) return { fatto: "Non creato: ci sono già schede con un nome simile", simili: sim, come_procedere: "Aggiorna una di queste (un lead si qualifica con 'aggiorna_lead'), oppure ripeti con crea_comunque: true." }; }
    const c = contactIn(a), r = asUser(req, who);
    const d = V.cleanProspect({ name, contacts: c.name || c.email || c.phone ? [{ ...c, primary: true }] : [], fase: pick(APERTE, a.fase, "Fase") || "Qualificato",
      valore: num(a.valore_k_eur, "Valore", 0), prob: num(a.probabilita, "Probabilità", 0, 100), closeDate: day(a.chiusura_prevista, "Chiusura prevista"),
      owner: s(a.owner) || await ownerName(who), fonte: pick(V.FONTI, a.fonte, "Fonte"), prodotti: a.prodotti, note: s(a.note) });
    if (dry) return preview({ azione: "Crea un nuovo prospect", nome: d.name, fase: d.fase, owner: d.owner, valore_k_eur: d.valore, probabilita: d.prob, chiusura_prevista: d.closeDate,
      fonte: d.fonte, prodotti: d.prodotti, referente: d.contact, ruolo: d.role, email: d.email, note: d.note });
    d.createdAt = d.updatedAt = Date.now();
    const id = "p" + crypto.randomBytes(6).toString("hex");
    await prospects.save(id, d);
    await notifyProspect(r, { type: "create", prospect: d });
    await mentions.onSave(r, { kind: "prospect", id, item: d, before: "", after: d.note });
    await acts.logSys("prospect", id, "Creato con Claude", session(r));
    await acts.onProspectSave(r, id, null, d);
    return { fatto: "Prospect creato", prospect: { tipo: "prospect", id, nome: d.name, fase: d.fase, owner: d.owner, valore_k_eur: d.valore } };
  },
  async aggiorna_lead(a, who, req, dry) {
    const x = await find("lead", a.id), r = asUser(req, who);
    const stato = pick(V.LEAD_STATI, a.stato, "Stato"), causa = pick(V.CAUSE_PERSO, a.causa, "Causa");
    if (stato === "Non interessato" && !causa && !x.lostCause) throw userErr(`Per 'Non interessato' indica la causa: ${V.CAUSE_PERSO.join(", ")}.`);
    if (a.qualifica === true && stato === "Non interessato") throw userErr("Un lead non interessato non si qualifica.");
    const patch = filled({ stato, owner: s(a.owner), fonte: pick(V.FONTI, a.fonte, "Fonte"), lostCause: causa, lostReason: s(a.dettagli_causa) });
    if (a.prodotti_da_aggiungere && a.prodotti_da_aggiungere.length) patch.prodotti = addProdotti(x.prodotti, a.prodotti_da_aggiungere);
    if (s(a.nota_da_aggiungere)) patch.note = appendNote("lead", x.note, a.nota_da_aggiungere);
    if (!Object.keys(patch).length && a.qualifica !== true) throw userErr("Niente da cambiare: indica almeno un campo.");
    if (dry) { if (Object.keys(patch).length) CLEAN.lead(x, patch);
      return preview({ azione: a.qualifica === true ? "Aggiorna e qualifica il lead: diventa un prospect in fase Qualificato (il lead non resta, referenti e attività passano al prospect)" : "Aggiorna il lead", su: brief("lead", x), modifiche: diffs(x, patch) }); }
    let d = x;
    if (Object.keys(patch).length) d = await saveLead(r, x, patch);
    if (a.qualifica === true) {
      const pid = await require("../api/leads").convertLead(r, x.id, strip(d));
      return { fatto: "Lead qualificato: ora è un prospect in fase Qualificato (il lead non c'è più, referenti e attività sono passati al prospect)", prospect: { tipo: "prospect", id: pid, nome: d.name } };
    }
    return { fatto: "Lead aggiornato", lead: { tipo: "lead", id: x.id, nome: d.name, stato: d.stato, owner: d.owner, fonte: d.fonte } };
  },
  async aggiorna_prospect(a, who, req, dry) {
    const x = await find("prospect", a.id), r = asUser(req, who);
    const fase = pick(V.FASI, a.fase, "Fase"), causa = pick(V.CAUSE_PERSO, a.causa_perdita, "Causa");
    if (fase === "Perso" && !causa && !x.lostCause) throw userErr(`Per 'Perso' indica la causa: ${V.CAUSE_PERSO.join(", ")}.`);
    const patch = filled({ fase, valore: num(a.valore_k_eur, "Valore", 0), prob: num(a.probabilita, "Probabilità", 0, 100),
      closeDate: day(a.chiusura_prevista, "Chiusura prevista"), owner: s(a.owner), fonte: pick(V.FONTI, a.fonte, "Fonte"), lostCause: causa, lostReason: s(a.dettagli_causa) });
    if (a.prodotti_da_aggiungere && a.prodotti_da_aggiungere.length) patch.prodotti = addProdotti(x.prodotti, a.prodotti_da_aggiungere);
    if (s(a.nota_da_aggiungere)) patch.note = appendNote("prospect", x.note, a.nota_da_aggiungere);
    if (!Object.keys(patch).length) throw userErr("Niente da cambiare: indica almeno un campo.");
    if (dry) { CLEAN.prospect(x, patch); return preview({ azione: "Aggiorna il prospect", su: brief("prospect", x), modifiche: diffs(x, patch) }); }
    const d = await saveProspect(r, x, patch);
    return { fatto: "Prospect aggiornato", prospect: { tipo: "prospect", id: x.id, nome: d.name, fase: d.fase, owner: d.owner, valore_k_eur: d.valore ?? null,
      probabilita: d.prob ?? null, chiusura_prevista: d.closeDate || "" }, ...(d.fase === "Vinto" && !d.convertedTo ? { nota: "Vinto: la conversione in contratto si fa dalla pagina (Converti in cliente)." } : {}) };
  },
  async aggiorna_cliente(a, who, req, dry) {
    const x = await find("cliente", a.id), r = asUser(req, who);
    const stato = pick(STATI_CLIENTE, a.stato, "Stato"), causa = pick(V.CAUSE_CHIUSO, a.causa_chiusura, "Causa");
    if (stato === "Chiuso" && !causa && !x.lostCause) throw userErr(`Per 'Chiuso' indica la causa: ${V.CAUSE_CHIUSO.join(", ")}.`);
    const patch = filled({ stato, curr: s(a.owner_attuale), future: s(a.owner_futuro), target: pick(QUADS, a.quadrante_target, "Quadrante"), lostCause: causa, lostReason: s(a.dettagli_causa) });
    if (s(a.nota_da_aggiungere)) patch.note = appendNote("cliente", x.note, a.nota_da_aggiungere);
    if (!Object.keys(patch).length) throw userErr("Niente da cambiare: indica almeno un campo.");
    if (dry) { CLEAN.cliente(x, patch); return preview({ azione: "Aggiorna il cliente", su: brief("cliente", x), modifiche: diffs(x, patch) }); }
    const d = await saveAccount(r, x, patch);
    return { fatto: "Cliente aggiornato", cliente: { tipo: "cliente", id: x.id, nome: d.name, stato: d.stato, owner: d.curr, owner_futuro: d.future, quadrante_target: d.target || "" } };
  },
};

module.exports = { TOOLS_W, runW, asUser, ownerName };
