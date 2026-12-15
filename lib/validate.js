"use strict";
// Controlli sui dati in arrivo dalla pagina: cosa si può salvare e in che forma.
const QUADS = ["Grow", "Retain", "Adopt", "At Risk"];
const STATI = ["Attivo", "In valutazione", "In pausa", "Chiuso"];
const FASI = ["Qualificato", "Primo incontro", "Proposta inviata", "Negoziazione", "Vinto", "Perso"];
const FONTI = ["Evento", "Referral", "Inbound", "Outbound", "Sub contractor", "HubSpot", "Altro"];
const LEAD_STATI = ["Nuovo", "In qualificazione", "Scartato"];
const PRODOTTI = ["Training AR/VR", "Field Intelligence", "Digital Twin", "Laboratori Virtuali"];

const bad = msg => Object.assign(new Error(msg), { status: 400 });
const str = (v, max) => String(v ?? "").trim().slice(0, max);
function kEuro(v, label) {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v) * 10) / 10;
  if (!(Number.isFinite(n) && n >= 0 && n < 1e9)) throw bad(`${label} deve essere un numero in k€ non negativo.`);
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
function cleanRev(v) {
  if (v === undefined || v === null) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw bad("Ricavi per quarter non validi.");
  const out = {};
  const years = Object.keys(v);
  if (years.length > 30) throw bad("Troppi anni nei ricavi per quarter.");
  for (const y of years) {
    if (!YEAR.test(y)) throw bad("Anno non valido nei ricavi per quarter.");
    const q = quarters(v[y], `Ricavi ${y}`);
    if (q.some(x => x !== null)) out[y] = q;
  }
  return out;
}
const sumQ = q => Math.round(q.reduce((s, x) => s + (x || 0), 0) * 10) / 10;

// Budget di un anno: 4 quarter in k€, tutti obbligatori.
function cleanBudget(v) {
  const q = quarters(v, "Budget");
  if (q.some(x => x === null)) throw bad("Inserisci il budget di tutti e 4 i quarter (anche 0).");
  return q;
}

function cleanAccount(b) {
  const d = {
    name: str(b.name, 80), sub: str(b.sub, 60) || "-",
    value: b.value === "Low" ? "Low" : "High", exp: b.exp === "Low" ? "Low" : "High",
    prev: str(b.prev, 40) || "TBD", curr: str(b.curr, 40) || "TBD", future: str(b.future, 40) || "TBD",
    stato: STATI.includes(b.stato) ? b.stato : "Attivo",
    target: QUADS.includes(b.target) ? b.target : "",
    note: str(b.note, 1000),
    forecast: kEuro(b.forecast, "Il forecast"),
  };
  // Con i ricavi per quarter, il "forecast 2027" è la loro somma (resta per compatibilità e CSV).
  if (b.rev !== undefined) {
    d.rev = cleanRev(b.rev);
    d.forecast = d.rev["2027"] ? sumQ(d.rev["2027"]) : null;
  }
  if (!d.name) throw bad("Il nome del cliente è obbligatorio.");
  return d;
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

function cleanProspect(b) {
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
    lostReason: str(b.lostReason, 300),
    note: str(b.note, 2000),
  };
  if (!d.name) throw bad("Il nome dell'azienda è obbligatorio.");
  return d;
}

function cleanLead(b) {
  const d = {
    name: str(b.name, 80), contact: str(b.contact, 60), role: str(b.role, 60),
    email: email(b.email), prodotti: prodotti(b.prodotti),
    owner: str(b.owner, 40) || "TBD",
    fonte: FONTI.includes(b.fonte) ? b.fonte : "",
    stato: LEAD_STATI.includes(b.stato) ? b.stato : "Nuovo",
    lostReason: str(b.lostReason, 300),
    note: str(b.note, 2000),
  };
  if (d.stato !== "Scartato") d.lostReason = "";
  if (!d.name) throw bad("Il nome dell'azienda è obbligatorio.");
  return d;
}

module.exports = { cleanAccount, cleanProspect, cleanLead, LEAD_STATI, PRODOTTI, cleanBudget, cleanRev, YEAR, FASI, FONTI };
