"use strict";
// Controlli sui dati in arrivo dalla pagina: cosa si può salvare e in che forma.
const QUADS = ["Grow", "Retain", "Adopt", "At Risk"];
const STATI = ["Attivo", "In valutazione", "In pausa", "Chiuso"];
const FASI = ["Qualificato", "Primo incontro", "Proposta inviata", "Negoziazione", "Vinto", "Perso"];
const FONTI = ["Evento", "Referral", "Inbound", "Outbound", "Sub contractor", "Altro"];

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
  if (!d.name) throw bad("Il nome del cliente è obbligatorio.");
  return d;
}

function cleanProspect(b) {
  let prob = b.prob === null || b.prob === undefined || b.prob === "" ? null : Math.round(Number(b.prob));
  if (prob !== null && !(prob >= 0 && prob <= 100)) throw bad("La probabilità deve essere tra 0 e 100.");
  const d = {
    name: str(b.name, 80), contact: str(b.contact, 60), role: str(b.role, 60),
    fase: FASI.includes(b.fase) ? b.fase : "Qualificato",
    owner: str(b.owner, 40) || "TBD",
    fonte: FONTI.includes(b.fonte) ? b.fonte : "",
    valore: kEuro(b.valore, "Il valore stimato"),
    prob,
    nextAction: str(b.nextAction, 200), nextDate: date(b.nextDate),
    closeDate: date(b.closeDate),
    lostReason: str(b.lostReason, 300),
    note: str(b.note, 1000),
  };
  if (!d.name) throw bad("Il nome dell'azienda è obbligatorio.");
  return d;
}

module.exports = { cleanAccount, cleanProspect, FASI, FONTI };
