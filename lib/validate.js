"use strict";
// Controlli sui dati in arrivo dalla pagina: cosa si può salvare e in che forma.
const crypto = require("node:crypto");
const QUADS = ["Grow", "Retain", "Adopt", "At Risk"];
const STATI = ["Attivo", "In valutazione", "In pausa", "Chiuso"];
// Cause standard di perdita: lead "Non interessato" e prospect "Perso" usano CAUSE_PERSO, clienti "Chiuso" CAUSE_CHIUSO.
// La causa si sceglie da elenco; lostReason resta come dettaglio facoltativo a testo libero.
const CAUSE_PERSO = ["Status quo", "Budget", "Scelto un concorrente", "Decisore contrario"];
const CAUSE_CHIUSO = ["Budget", "Esperienza negativa", "Bassa adozione", "Perdita del champion"];
const FASI = ["Qualificato", "Primo incontro", "Proposta inviata", "Negoziazione", "Vinto", "Perso"];
const FONTI = ["Evento", "Referral", "Inbound", "Outbound", "Sub contractor", "HubSpot", "Altro"];
// Stati dei lead, nell'ordine del Kanban: i primi tre sono aperti, gli ultimi due chiusi.
// "Qualificato" non è uno stato: il lead diventa prospect (fase Qualificato).
const LEAD_STATI = ["Da contattare", "Primo contatto", "Secondo contatto", "Non interessato", "Nessuna risposta"];
const LEAD_OLD = { "Nuovo": "Da contattare", "In qualificazione": "Primo contatto", "Scartato": "Non interessato" };
const leadStato = s => LEAD_OLD[s] || (LEAD_STATI.includes(s) ? s : "Da contattare");
const PRODOTTI = ["Training AR/VR", "Field Intelligence", "Digital Twin", "Laboratori Virtuali"];

const bad = msg => Object.assign(new Error(msg), { status: 400 });
const str = (v, max) => String(v ?? "").trim().slice(0, max);
function kEuro(v, label) {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v) * 10) / 10;
  if (!(Number.isFinite(n) && n >= 0 && n < 1e9)) throw bad(`${label} deve essere un numero in k€ non negativo.`);
  return n;
}
// Ricavi dei contratti: si scrivono in euro con i centesimi, si salvano in k€ con 5 decimali (= 1 centesimo).
function kEuroCent(v, label) {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v) * 1e5) / 1e5;
  if (!(Number.isFinite(n) && n >= 0 && n < 1e9)) throw bad(`${label} deve essere un importo non negativo.`);
  return n;
}
function date(v) {
  const s = str(v, 10);
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw bad("Data non valida.");
  return s;
}

// Ricavi per quarter: { "2027": [q1, q2, q3, q4], ... } in k€, null = non inserito.
// Gli anni senza nessun valore vengono tolti.
const YEAR = /^20\d\d$/;
function quarters(v, label) {
  if (!Array.isArray(v) || v.length !== 4) throw bad(`${label}: servono i 4 quarter.`);
  return v.map((x, i) => kEuro(x, `${label} Q${i + 1}`));
}
const sumQ = q => Math.round(q.reduce((s, x) => s + (x || 0), 0) * 10) / 10;
// Ricavi da contratto firmato per anno: { "2026": 120, "2027": 285 } in k€.
// I vecchi ricavi per quarter ([q1,q2,q3,q4]) diventano la somma dell'anno.
function cleanRev(v) {
  if (v === undefined || v === null) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw bad("Ricavi per anno non validi.");
  const out = {};
  const years = Object.keys(v);
  if (years.length > 30) throw bad("Troppi anni nei ricavi.");
  for (const y of years) {
    if (!YEAR.test(y)) throw bad("Anno non valido nei ricavi.");
    const n = Array.isArray(v[y]) ? (quarters(v[y], `Ricavi ${y}`).some(x => x !== null) ? sumQ(quarters(v[y], `Ricavi ${y}`)) : null) : kEuroCent(v[y], `I ricavi ${y}`);
    if (n !== null) out[y] = n;
  }
  return out;
}

// Budget ricavi di un anno: un valore annuale in k€ (i vecchi 4 quarter diventano la loro somma).
function cleanBudget(v) {
  if (Array.isArray(v)) { const q = quarters(v, "Budget"); return sumQ(q); }
  const n = kEuro(v, "Il budget");
  if (n === null) throw bad("Inserisci il budget dell'anno in k€ (anche 0).");
  return n;
}

function cleanContract(c, i) {
  if (!c || typeof c !== "object") throw bad("Contratto non valido.");
  return {
    id: /^c[\w-]{1,30}$/.test(String(c.id || "")) ? String(c.id) : "c" + crypto.randomBytes(5).toString("hex"),
    name: str(c.name, 100) || `Contratto ${i + 1}`,
    closeDate: date(c.closeDate),
    rev: cleanRev(c.rev),
    from: str(c.from, 40),   // prospect da cui nasce, se convertito
    note: str(c.note, 500),
  };
}
// Clienti salvati prima dei contratti: i loro ricavi e la data diventano un unico contratto.
function legacyContracts(a) {
  if (Array.isArray(a.contracts)) return a.contracts;
  const rev = a.rev && Object.keys(a.rev).length ? a.rev : a.forecast != null ? { "2027": a.forecast } : {};
  if (!Object.keys(rev).length && !a.closeDate) return [];
  return [{ id: "c0", name: a.name, closeDate: a.closeDate || "", rev, from: "", note: "" }];
}

function cleanAccount(b, prevContacts) {
  const d = {
    name: str(b.name, 80), sub: str(b.sub, 60) || "-",
    value: b.value === "Low" ? "Low" : "High", exp: b.exp === "Low" ? "Low" : "High",
    prev: str(b.prev, 40) || "TBD", curr: str(b.curr, 40) || "TBD", future: str(b.future, 40) || "TBD",
    stato: STATI.includes(b.stato) ? b.stato : "Attivo",
    target: QUADS.includes(b.target) ? b.target : "",
    note: str(b.note, 1000),
    lostCause: CAUSE_CHIUSO.includes(b.lostCause) ? b.lostCause : "",
    lostReason: str(b.lostReason, 300),
    forecast: kEuro(b.forecast, "Il forecast"),
    closeDate: date(b.closeDate),
  };
  if (d.stato !== "Chiuso") d.lostCause = d.lostReason = "";
  // Più contratti per cliente: ognuno con nome, data di chiusura e ricavi per anno. Il cliente porta la somma
  // dei ricavi per anno (rev) e l'ultima data di chiusura (closeDate), così tabella e totali restano semplici.
  if (Array.isArray(b.contracts)) {
    if (b.contracts.length > 100) throw bad("Troppi contratti per un cliente.");
    d.contracts = b.contracts.map(cleanContract);
    d.rev = {};
    for (const c of d.contracts) for (const [y, v] of Object.entries(c.rev)) d.rev[y] = Math.round(((d.rev[y] || 0) + v) * 10) / 10;
    d.closeDate = d.contracts.map(c => c.closeDate).filter(Boolean).sort().pop() || "";
    d.forecast = d.rev["2027"] ?? null;
  } else if (b.rev !== undefined) {
    // Con i ricavi per anno, il "forecast 2027" è il valore del 2027 (resta per compatibilità).
    d.rev = cleanRev(b.rev);
    d.forecast = d.rev["2027"] ?? null;
  }
  if (!d.name) throw bad("Il nome del cliente è obbligatorio.");
  return withContacts(d, b.contacts, prevContacts, false);
}

// Campi in comune tra lead e prospect: mail del referente e prodotti di interesse
// (elenco fisso PRODOTTI più eventuali prodotti scritti a mano).
function email(v) {
  const s = str(v, 120);
  if (s && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) throw bad(`Mail non valida: ${s}`);
  return s;
}
function prodotti(v) {
  if (v === undefined || v === null || v === "") return [];
  if (!Array.isArray(v)) throw bad("Prodotto di interesse non valido.");
  const out = [];
  for (const x of v) { const p = str(x, 40); if (p && !out.some(o => o.toLowerCase() === p.toLowerCase())) out.push(p); }
  if (out.length > 10) throw bad("Troppi prodotti di interesse (massimo 10).");
  return out;
}

// Più contatti per azienda: { id, name, role, email, phone, primary }. Esattamente uno è il principale e i campi
// "referente / ruolo / mail" (usati da tabelle, filtri, import e notifiche) restano allineati a lui.
const MAX_CONTACTS = 30;
function cleanContacts(v) {
  if (!Array.isArray(v)) return [];
  if (v.length > MAX_CONTACTS) throw bad(`Troppi contatti (massimo ${MAX_CONTACTS}).`);
  const out = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const c = {
      id: /^c[0-9a-f]{4,16}$/.test(String(x.id || "")) ? String(x.id) : "c" + crypto.randomBytes(4).toString("hex"),
      name: str(x.name, 60), role: str(x.role, 60), email: email(x.email),
      phone: str(x.phone, 40).replace(/[^\d+()./ -]/g, ""), primary: x.primary === true,
    };
    if (!c.name && !c.email && !c.phone) continue;
    if (out.some(o => o.id === c.id)) c.id = "c" + crypto.randomBytes(4).toString("hex");
    out.push(c);
  }
  const p = out.findIndex(c => c.primary);
  out.forEach((c, i) => { c.primary = i === (p < 0 ? 0 : p); });
  return out;
}
// sent: contatti mandati dalla pagina (se ci sono vincono); prev: quelli già salvati. Senza contatti mandati,
// referente/ruolo/mail aggiornano il principale (o lo creano), così import e vecchie pagine continuano a funzionare.
function withContacts(d, sent, prev, legacy = true) {
  let list;
  if (Array.isArray(sent)) list = cleanContacts(sent);
  else {
    list = cleanContacts(prev);
    if (legacy && (d.contact || d.role || d.email)) {
      const p = list.find(c => c.primary);
      const same = c => (d.email && c.email.toLowerCase() === d.email.toLowerCase()) || (d.contact && c.name.toLowerCase() === d.contact.toLowerCase());
      if (p && (same(p) || !list.some(same))) Object.assign(p, { name: d.contact || p.name, role: d.role || p.role, email: d.email || p.email });
      else if (!p) list = cleanContacts([{ name: d.contact, role: d.role, email: d.email, primary: true }]);
    }
  }
  d.contacts = list;
  if (legacy) {
    const p = list.find(c => c.primary) || {};
    d.contact = p.name || ""; d.role = p.role || ""; d.email = p.email || "";
  }
  return d;
}
// Contatti di un record salvato prima di questa funzione: il referente diventa il contatto principale.
const contactsOf = x => withContacts({ contact: x.contact || "", role: x.role || "", email: x.email || "" }, undefined, x.contacts).contacts;
// Unisce due elenchi (es. prospect che diventa contratto di un cliente già esistente): niente doppioni per mail o nome.
function mergeContacts(a, b) {
  const out = cleanContacts(a).slice();
  const key = c => (c.email || c.name).toLowerCase();
  for (const c of cleanContacts(b)) if (!out.some(o => key(o) === key(c)) && out.length < MAX_CONTACTS) out.push({ ...c, primary: false });
  return cleanContacts(out);
}
// Import che aggiorna un record: i contatti del file si aggiungono a quelli presenti (il principale resta lo stesso).
function keepContacts(prev, d) {
  const contacts = mergeContacts(contactsOf(prev), d.contacts), p = contacts.find(c => c.primary) || {};
  return { contacts, contact: p.name || "", role: p.role || "", email: p.email || "" };
}

function cleanProspect(b, prevContacts) {
  let prob = b.prob === null || b.prob === undefined || b.prob === "" ? null : Math.round(Number(b.prob));
  if (prob !== null && !(prob >= 0 && prob <= 100)) throw bad("La probabilità deve essere tra 0 e 100.");
  const d = {
    name: str(b.name, 80), contact: str(b.contact, 60), role: str(b.role, 60),
    email: email(b.email), prodotti: prodotti(b.prodotti),
    fase: FASI.includes(b.fase) ? b.fase : "Qualificato",
    owner: str(b.owner, 40) || "TBD",
    fonte: FONTI.includes(b.fonte) ? b.fonte : "",
    valore: kEuro(b.valore, "Il valore stimato"),
    prob,
    nextAction: str(b.nextAction, 200), nextDate: date(b.nextDate),
    closeDate: date(b.closeDate),
    lostCause: CAUSE_PERSO.includes(b.lostCause) ? b.lostCause : "",
    lostReason: str(b.lostReason, 300),
    note: str(b.note, 2000),
  };
  if (d.fase !== "Perso") d.lostCause = "";
  if (!d.name) throw bad("Il nome dell'azienda è obbligatorio.");
  return withContacts(d, b.contacts, prevContacts);
}

function cleanLead(b, prevContacts) {
  const d = {
    name: str(b.name, 80), contact: str(b.contact, 60), role: str(b.role, 60),
    email: email(b.email), prodotti: prodotti(b.prodotti),
    owner: str(b.owner, 40) || "TBD",
    fonte: FONTI.includes(b.fonte) ? b.fonte : "",
    stato: leadStato(b.stato),
    lostCause: CAUSE_PERSO.includes(b.lostCause) ? b.lostCause : "",
    lostReason: str(b.lostReason, 300),
    note: str(b.note, 2000),
  };
  if (d.stato !== "Non interessato") d.lostReason = d.lostCause = "";
  if (!d.name) throw bad("Il nome dell'azienda è obbligatorio.");
  return withContacts(d, b.contacts, prevContacts);
}

module.exports = { cleanAccount, cleanContacts, mergeContacts, contactsOf, keepContacts, legacyContracts, cleanProspect, cleanLead, CAUSE_PERSO, CAUSE_CHIUSO, LEAD_STATI, LEAD_OLD, leadStato, PRODOTTI, cleanBudget, cleanRev, YEAR, FASI, FONTI };
