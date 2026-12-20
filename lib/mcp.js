"use strict";
// Server MCP (Model Context Protocol) per il connettore "Techstar Portfolio" di Claude: POST /mcp, JSON-RPC 2.0,
// risposte JSON (trasporto Streamable HTTP senza stream). Serve un access token di lib/oauth.js.
// Lettura: cerca, scheda, elenco, da_fare, riepilogo. Scrittura (lib/mcp-write.js): attività, Da fare, referenti,
// nuovi lead e prospect, dati e fase; nessuno strumento cancella.
const { accounts, prospects, leads, activities } = require("./store");
const { FASI, LEAD_STATI, leadStato, legacyContracts, contactsOf } = require("./validate");
const { send } = require("./http");
const O = require("./oauth");
const W = require("./mcp-write");
const { seal, unseal } = require("./auth");
const { oauth } = require("./store");
const crypto = require("node:crypto");
const CONF_MIN = 15;

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const APERTE = FASI.slice(0, 4);
const PROB = { "Qualificato": 10, "Primo incontro": 25, "Proposta inviata": 50, "Negoziazione": 75, "Vinto": 100, "Perso": 0 };
const QUAD = { "High|High": "Grow", "High|Low": "Retain", "Low|High": "Adopt", "Low|Low": "At Risk" };
const MAX = 200;
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const norm = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(Date.now());
const contractsOf = a => Array.isArray(a.contracts) ? a.contracts : legacyContracts(a);
const revSum = c => r2(Object.values(c.rev || {}).reduce((s, v) => s + (Array.isArray(v) ? v.reduce((a, x) => a + (Number(x) || 0), 0) : Number(v) || 0), 0));
const people = x => (Array.isArray(x.contacts) ? x.contacts : contactsOf(x)).map(c => ({ nome: c.name || "", ruolo: c.role || "", email: c.email || "", telefono: c.phone || "", principale: !!c.primary }));
const userErr = msg => Object.assign(new Error(msg), { user: true });

async function data() {
  const [A, P, L, ACT] = await Promise.all([accounts.list(), prospects.list(), leads.list(), activities.list()]);
  return { A, P, L, ACT };
}
// Forme compatte (per elenchi) e complete (per la scheda). Importi: k€ per pipeline, euro per i contratti.
const cliente = a => ({ tipo: "cliente", id: a.id, nome: a.name, stato: a.stato || "Attivo", quadrante: QUAD[(a.value || "High") + "|" + (a.exp || "High")],
  owner: a.curr || "TBD", sub_contractor: a.sub && a.sub !== "-" ? a.sub : "", ...(a.stato === "Chiuso" ? { causa_chiusura: a.lostCause || "", dettagli_causa: a.lostReason || "" } : {}) });
const prospect = p => ({ tipo: "prospect", id: p.id, nome: p.name, fase: p.fase, owner: p.owner || "TBD", valore_k_eur: p.valore ?? null,
  probabilita: p.prob ?? PROB[p.fase] ?? 0, chiusura_prevista: p.closeDate || "", prossima_azione: p.nextAction || "", entro: p.nextDate || "",
  ...(p.convertedTo ? { convertito_in_cliente: p.convertedTo } : {}), ...(p.fase === "Perso" ? { causa_perdita: p.lostCause || "", dettagli_causa: p.lostReason || "" } : {}) });
const lead = l => ({ tipo: "lead", id: l.id, nome: l.name, stato: leadStato(l.stato), owner: l.owner || "TBD", fonte: l.fonte || "",
  ...(leadStato(l.stato) === "Non interessato" ? { causa: l.lostCause || "", dettagli_causa: l.lostReason || "" } : {}) });
const contratto = (a, c) => ({ tipo: "contratto", id: c.id, nome: c.name || a.name, cliente: a.name, cliente_id: a.id, firmato_il: c.closeDate || "",
  valore_eur: r2(revSum(c) * 1000), ricavi_per_anno_eur: Object.fromEntries(Object.entries(c.rev || {}).map(([y, v]) => [y, r2((Array.isArray(v) ? v.reduce((s, x) => s + (Number(x) || 0), 0) : Number(v) || 0) * 1000)])) });
const KIND = { cliente: "account", prospect: "prospect", lead: "lead" };
const TIPO_ATT = { call: "chiamata", meet: "incontro", mail: "mail", note: "nota", todo: "da fare", sys: "automatica", chg: "modifica" };
const att = a => ({ tipo: TIPO_ATT[a.type] || a.type, data: a.date || "", testo: a.type === "chg" ? (a.changes || []).map(c => `${c.l}: ${c.a || "—"} → ${c.b || "—"}`).join("; ") : a.text || "",
  da: a.by ? a.by.n || a.by.e : "", ...(a.type === "todo" ? { id_da_fare: a.id, entro: a.due || "", assegnato_a: a.assignee || "", fatto: !!a.done } : {}) });

const TOOLS = [
  { name: "cerca", title: "Cerca nel portfolio",
    description: "Cerca clienti, contratti, prospect e lead per nome, nome del contratto o referente (nome, ruolo, email). Senza badare a maiuscole e accenti, archivio compreso. Restituisce tipo e id da usare con 'scheda'.",
    inputSchema: { type: "object", properties: { testo: { type: "string", description: "Parte del nome dell'azienda, del contratto o del referente" },
      tipo: { type: "string", enum: ["cliente", "contratto", "prospect", "lead"], description: "Facoltativo: cerca solo in questo tipo" } }, required: ["testo"], additionalProperties: false } },
  { name: "scheda", title: "Leggi una scheda",
    description: "Tutti i dati di un cliente, prospect o lead: campi, referenti, contratti (clienti), Da fare aperti e cronologia delle attività. Usa l'id restituito da 'cerca' o 'elenco'.",
    inputSchema: { type: "object", properties: { tipo: { type: "string", enum: ["cliente", "prospect", "lead"] }, id: { type: "string" },
      attivita: { type: "integer", minimum: 0, maximum: 100, description: "Quante voci di cronologia (predefinito 20)" } }, required: ["tipo", "id"], additionalProperties: false } },
  { name: "elenco", title: "Elenca con filtri",
    description: "Elenco di clienti, prospect, lead o contratti con filtri. Prospect: fase (predefinito le fasi aperte), owner, chiusura prevista tra due date. Lead: stato, owner, fonte. Clienti: stato, owner. Contratti: firmati tra due date. Date nel formato AAAA-MM-GG.",
    inputSchema: { type: "object", properties: {
      tipo: { type: "string", enum: ["cliente", "prospect", "lead", "contratto"] },
      fase: { type: "array", items: { type: "string", enum: FASI }, description: "Solo prospect" },
      stato: { type: "array", items: { type: "string" }, description: `Lead: ${LEAD_STATI.join(", ")}. Clienti: Attivo, Chiuso, …` },
      owner: { type: "string", description: "Parte del nome dell'owner, es. 'Leo'" },
      fonte: { type: "string" }, dal: { type: "string" }, al: { type: "string" } }, required: ["tipo"], additionalProperties: false } },
  { name: "da_fare", title: "Da fare e prossime azioni",
    description: "Da fare aperti di lead, prospect e clienti (comprese le prossime azioni dei prospect), ordinati per scadenza. Filtri: assegnatario o owner, scadenza entro una data, solo scaduti.",
    inputSchema: { type: "object", properties: { persona: { type: "string", description: "Parte del nome di assegnatario/owner" },
      entro: { type: "string", description: "AAAA-MM-GG" }, solo_scaduti: { type: "boolean" } }, additionalProperties: false } },
  { name: "riepilogo", title: "Riepilogo del portfolio",
    description: "Numeri principali: pipeline aperta e pesata per fase e per owner, prossime azioni scadute, lead per stato, clienti per stato e quadrante, ricavi dei contratti per anno.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false } },
].map(t => ({ ...t, annotations: { readOnlyHint: true, openWorldHint: false, title: t.title } })).concat(W.TOOLS_W);

const has = (s, q) => norm(s).includes(q);
const ownerHas = (o, q) => !q || has(o, q);
function inRange(d, dal, al) { return !!d && (!dal || d >= dal) && (!al || d <= al); }

const run = {
  async cerca({ testo, tipo }) {
    const q = norm(testo).trim(); if (q.length < 2) throw userErr("Scrivi almeno 2 lettere.");
    const { A, P, L } = await data(), out = [];
    const hitCt = x => people(x).find(c => [c.nome, c.ruolo, c.email].some(v => has(v, q)));
    const add = (obj, x) => { const c = has(x.name, q) ? null : hitCt(x); if (has(x.name, q) || c) out.push(c ? { ...obj, trovato_nel_referente: c.nome || c.email } : obj); };
    if (!tipo || tipo === "cliente") for (const a of A) add(cliente(a), a);
    if (!tipo || tipo === "contratto") for (const a of A) for (const c of contractsOf(a)) if (has(c.name, q) && Array.isArray(a.contracts)) out.push(contratto(a, c));
    if (!tipo || tipo === "prospect") for (const p of P) add(prospect(p), p);
    if (!tipo || tipo === "lead") for (const l of L) add(lead(l), l);
    return { risultati: out.slice(0, 50), totale: out.length };
  },
  async scheda({ tipo, id, attivita = 20 }) {
    const { A, P, L, ACT } = await data();
    const list = { cliente: A, prospect: P, lead: L }[tipo], x = list && list.find(v => v.id === id);
    if (!x) throw userErr(`Nessun ${tipo} con id ${id}. Usa 'cerca' per trovarlo.`);
    const base = tipo === "cliente" ? cliente(x) : tipo === "prospect" ? prospect(x) : lead(x);
    const mine = ACT.filter(a => a.kind === KIND[tipo] && a.ref === id);
    const todo = mine.filter(a => a.type === "todo" && !a.done).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999")).map(att);
    const hist = mine.filter(a => !(a.type === "todo" && !a.done)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, attivita).map(att);
    return { ...base, referenti: people(x), prodotti_di_interesse: x.prodotti || [], fonte: x.fonte || base.fonte || "", note: x.note || "",
      ...(tipo === "cliente" ? { owner_precedente: x.prev || "", owner_futuro: x.future || "", contratti: contractsOf(x).map(c => contratto(x, c)) } : {}),
      ...(tipo === "prospect" && x.convertedTo ? { cliente: (A.find(a => a.id === x.convertedTo) || {}).name || "" } : {}),
      da_fare_aperti: todo, cronologia: hist, ultima_modifica: x.updatedAt ? new Date(x.updatedAt).toISOString() : "" };
  },
  async elenco({ tipo, fase, stato, owner, fonte, dal, al }) {
    const { A, P, L } = await data(), o = owner ? norm(owner) : "";
    let out;
    if (tipo === "prospect") { const f = fase && fase.length ? fase : APERTE;
      out = P.filter(p => f.includes(p.fase) && ownerHas(p.owner, o) && (!fonte || has(p.fonte, norm(fonte))) && (!dal && !al || inRange(p.closeDate, dal, al)))
        .sort((a, b) => (a.closeDate || "9999").localeCompare(b.closeDate || "9999")).map(prospect); }
    else if (tipo === "lead") out = L.filter(l => (!stato || !stato.length || stato.includes(leadStato(l.stato))) && ownerHas(l.owner, o) && (!fonte || has(l.fonte, norm(fonte))))
      .sort((a, b) => String(a.name).localeCompare(String(b.name), "it")).map(lead);
    else if (tipo === "cliente") out = A.filter(a => (!stato || !stato.length || stato.includes(a.stato || "Attivo")) && (ownerHas(a.curr, o) || ownerHas(a.future, o) && o))
      .sort((a, b) => String(a.name).localeCompare(String(b.name), "it")).map(cliente);
    else out = A.flatMap(a => contractsOf(a).filter(c => (!dal && !al) || inRange(c.closeDate, dal, al)).filter(() => ownerHas(a.curr, o)).map(c => contratto(a, c)))
      .sort((a, b) => (b.firmato_il || "").localeCompare(a.firmato_il || ""));
    return { totale: out.length, elementi: out.slice(0, MAX), ...(out.length > MAX ? { nota: `Mostrati i primi ${MAX}: restringi i filtri.` } : {}) };
  },
  async da_fare({ persona, entro, solo_scaduti }) {
    const { A, P, L, ACT } = await data(), q = persona ? norm(persona) : "", t = today();
    const items = { account: new Map(A.map(x => [x.id, x])), prospect: new Map(P.map(x => [x.id, x])), lead: new Map(L.map(x => [x.id, x])) };
    const out = [], seen = new Set();
    for (const a of ACT) if (a.type === "todo" && !a.done) { const x = items[a.kind] && items[a.kind].get(a.ref); if (!x) continue;
      if (a.kind === "prospect" && !APERTE.includes(x.fase)) continue;
      seen.add(a.kind + a.ref);
      out.push({ id_da_fare: a.id, cosa: a.text, entro: a.due || "", assegnato_a: a.assignee || "", su: { tipo: { account: "cliente", prospect: "prospect", lead: "lead" }[a.kind], id: x.id, nome: x.name }, owner: x.owner || x.curr || "" }); }
    for (const p of P) if (APERTE.includes(p.fase) && p.nextAction && !seen.has("prospect" + p.id))
      out.push({ cosa: p.nextAction, entro: p.nextDate || "", assegnato_a: p.owner || "", su: { tipo: "prospect", id: p.id, nome: p.name }, owner: p.owner || "" });
    const f = out.filter(x => (!q || has(x.assegnato_a, q) || has(x.owner, q)) && (!entro || (x.entro && x.entro <= entro)) && (!solo_scaduti || (x.entro && x.entro < t)))
      .map(x => ({ ...x, scaduto: !!x.entro && x.entro < t })).sort((a, b) => (a.entro || "9999").localeCompare(b.entro || "9999"));
    return { oggi: t, totale: f.length, da_fare: f.slice(0, MAX) };
  },
  async riepilogo() {
    const { A, P, L } = await data(), t = today(), open = P.filter(p => APERTE.includes(p.fase));
    const w = p => (Number(p.valore) || 0) * (p.prob ?? PROB[p.fase] ?? 0) / 100;
    const group = (arr, key) => { const m = {}; for (const p of arr) { const k = key(p) || "TBD"; m[k] = m[k] || { prospect: 0, valore_k_eur: 0, pesato_k_eur: 0 }; m[k].prospect++; m[k].valore_k_eur = r2(m[k].valore_k_eur + (Number(p.valore) || 0)); m[k].pesato_k_eur = r2(m[k].pesato_k_eur + w(p)); } return m; };
    const count = (arr, key) => arr.reduce((m, x) => (m[key(x)] = (m[key(x)] || 0) + 1, m), {});
    const rev = {}; for (const a of A) for (const c of contractsOf(a)) for (const [y, v] of Object.entries(c.rev || {})) rev[y] = r2((rev[y] || 0) + (Array.isArray(v) ? v.reduce((s, x) => s + (Number(x) || 0), 0) : Number(v) || 0));
    return { oggi: t,
      pipeline_aperta: { prospect: open.length, valore_k_eur: r2(open.reduce((s, p) => s + (Number(p.valore) || 0), 0)), pesato_k_eur: r2(open.reduce((s, p) => s + w(p), 0)),
        prossime_azioni_scadute: open.filter(p => p.nextDate && p.nextDate < t).length, per_fase: group(open, p => p.fase), per_owner: group(open, p => p.owner) },
      prospect_per_fase_tutte: count(P, p => p.fase), vinti_da_convertire: P.filter(p => p.fase === "Vinto" && !p.convertedTo).length,
      lead_per_stato: count(L, l => leadStato(l.stato)), clienti_per_stato: count(A, a => a.stato || "Attivo"),
      clienti_attivi_per_quadrante: count(A.filter(a => (a.stato || "Attivo") !== "Chiuso"), a => QUAD[(a.value || "High") + "|" + (a.exp || "High")]),
      ricavi_contratti_per_anno_k_eur: Object.fromEntries(Object.entries(rev).sort()) };
  },
};

const INSTRUCTIONS = "Portfolio commerciale di Techstar (lead → prospect → clienti con contratti, attività e Da fare). " +
  "Valori dei prospect in migliaia di euro (k€), contratti in euro. Date AAAA-MM-GG. Per una scheda usa prima 'cerca' e poi 'scheda' con l'id. " +
  "Prima di scrivere cerca sempre la scheda giusta con 'cerca'; i campi non indicati restano come sono, le note si aggiungono. Non si può cancellare niente. " +
  "Ogni scrittura va confermata dall'utente: la prima chiamata restituisce un'anteprima e un codice; mostra l'anteprima, chiedi all'utente se procedere e solo dopo il suo sì ripeti la chiamata con conferma: <codice>.";

// Scritture in due passi. Senza conferma: anteprima (non scrive niente) + codice firmato legato a utente, strumento e
// valori esatti, valido 15 minuti e una volta sola. Con il codice: scrive, solo se i valori sono gli stessi dell'anteprima.
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
const print = (name, args, e) => crypto.createHash("sha256").update(JSON.stringify([name, e, canon(args)])).digest("base64url");
async function write(name, fn, all, who, req) {
  const { conferma, ...args } = all, h = print(name, args, who.u.e);
  if (!conferma) {
    const out = await fn(args, who, req, true);
    if (!out || !out.anteprima) return out; // es. nomi simili o Da fare già fatto: niente da confermare
    const n = crypto.randomBytes(9).toString("base64url"), exp = Date.now() + CONF_MIN * 60_000;
    const now = Date.now();
    for (const x of await oauth.list()) if (x.kind === "confirm" && x.exp < now) await oauth.remove(x.id);
    await oauth.save("k_" + n, { kind: "confirm", h, exp });
    return { ...out, scritto: false, conferma: seal({ t: "mcpc", n, h, exp }),
      istruzioni: "Niente è stato scritto. Mostra questa anteprima all'utente e chiedigli se procedere. Solo dopo il suo sì ripeti la stessa chiamata con gli stessi valori e conferma uguale a questo codice." };
  }
  const c = unseal(conferma);
  if (!c || c.t !== "mcpc") throw Object.assign(new Error("Codice di conferma non valido o scaduto: rifai la chiamata senza 'conferma' per una nuova anteprima."), { user: true });
  if (c.h !== h) throw Object.assign(new Error("I valori sono diversi da quelli dell'anteprima: rifai la chiamata senza 'conferma' e mostra all'utente la nuova anteprima."), { user: true });
  const k = await oauth.get("k_" + c.n);
  if (!k || k.kind !== "confirm") throw Object.assign(new Error("Questo codice di conferma è già stato usato: per un'altra modifica serve una nuova anteprima."), { user: true });
  await oauth.remove("k_" + c.n); // una volta sola
  return fn(args, who, req, false);
}

async function call(msg, who, o, req) {
  const { id, method, params = {} } = msg;
  const ok = result => ({ jsonrpc: "2.0", id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (method === "initialize") {
    const v = VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[1];
    return ok({ protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "techstar-portfolio", title: "Techstar Portfolio", version: "1.2.0", websiteUrl: o, icons: [{ src: `${o}/icon-192.png`, mimeType: "image/png", sizes: ["192x192"] }, { src: `${o}/techstar-mark.svg`, mimeType: "image/svg+xml", sizes: ["any"] }] }, instructions: INSTRUCTIONS });
  }
  if (method === "ping") return ok({});
  if (method === "tools/list") return ok({ tools: TOOLS });
  if (method === "tools/call") {
    const name = params.name, own = Object.prototype.hasOwnProperty;
    const fn = own.call(run, name) ? run[name] : own.call(W.runW, name) ? W.runW[name] : null;
    if (!fn) return err(-32602, `Strumento sconosciuto: ${name}`);
    try {
      const out = own.call(W.runW, name) ? await write(name, fn, params.arguments || {}, who, req) : await fn(params.arguments || {}, who, req);
      console.log("MCP", who.u.e, name);
      return ok({ content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out, isError: false });
    } catch (e) {
      const shown = e.user || e.status === 400 || e.status === 404; // errori di validazione della pagina (lib/validate.js)
      if (!shown) console.error("MCP", name, e);
      return ok({ content: [{ type: "text", text: shown ? e.message : "Errore interno del Portfolio: riprova." }], isError: true });
    }
  }
  return err(-32601, `Metodo non supportato: ${method}`);
}

// msg: il corpo JSON già letto (undefined se non è JSON valido).
async function handle(req, res, msg) {
  const o = O.origin(req);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { error: "Usa POST." }); }
  const who = O.bearer(req);
  if (!who) return send(res, 401, { error: "invalid_token" }, { "WWW-Authenticate": `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource", error="invalid_token"` });
  if (msg === undefined) return send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON non valido" } });
  const list = Array.isArray(msg) ? msg : [msg];
  const out = [];
  for (const m of list) {
    if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") { out.push({ jsonrpc: "2.0", id: m && m.id !== undefined ? m.id : null, error: { code: -32600, message: "Richiesta non valida" } }); continue; }
    if (m.id === undefined) continue; // notifica (es. notifications/initialized): nessuna risposta
    out.push(await call(m, who, o, req));
  }
  if (!out.length) { res.statusCode = 202; return res.end(); }
  send(res, 200, Array.isArray(msg) ? out : out[0]);
}

module.exports = { handle, TOOLS, run };
