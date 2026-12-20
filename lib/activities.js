"use strict";
// Attività di lead, prospect e clienti: chiamate, incontri, mail, note, cose da fare (todo) e voci automatiche (sys).
// Una sola raccolta, portfolio:activities: { kind, ref, type, text, date, due, assignee, done, doneAt, doneBy,
// by: { n, e }, createdAt, updatedAt }. Si salvano subito (non con il Salva della scheda).
// Per i prospect, "Prossima azione / Entro il" è il primo Da fare aperto (naTodo = il suo id): i due si tengono allineati.
// Le chiamate passano da api/mentions.js?r=att (sul piano Vercel ci stanno al massimo 12 funzioni in api/).
const crypto = require("node:crypto");
const { activities, prospects, accounts, leads } = require("./store");
const { session } = require("./auth");
const { send, body } = require("./http");
const mentions = require("./mentions");
const { FASI, contactsOf } = require("./validate");

const TYPES = ["call", "meet", "mail", "note", "todo"];
const COLS = { prospect: prospects, account: accounts, lead: leads };
const bad = msg => Object.assign(new Error(msg), { status: 400 });
const str = (v, max) => String(v ?? "").trim().slice(0, max);
const day = v => { const s = str(v, 10); if (s && !/^\d{4}-\d\d-\d\d$/.test(s)) throw bad("Data non valida."); return s; };
const today = () => new Date().toISOString().slice(0, 10);
const newId = () => "t" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
const who = s => (s && s.u ? { n: str(s.u.n || s.u.e, 80), e: str(s.u.e, 120).toLowerCase() } : { n: "Utente condiviso", e: "" });
// Si modifica o cancella solo ciò che si è scritto (l'utente condiviso solo le voci dell'utente condiviso).
const isMine = (a, s) => !!a.by && a.type !== "sys" && a.type !== "chg" && (a.by.e || "") === (s && s.u ? str(s.u.e, 120).toLowerCase() : "");

// Voce automatica (cambio fase, creato dal lead, convertito…). Non fa mai fallire chi la chiama.
async function logSys(kind, ref, text, s) {
  try {
    const now = Date.now();
    await activities.save(newId(), { kind, ref, type: "sys", text: str(text, 300), date: today(), by: s ? who(s) : null, createdAt: now, updatedAt: now });
  } catch (e) { console.error("Voce automatica non salvata:", e.message); }
}

// Prospect: Prossima azione / Entro il = il Da fare aperto con la scadenza più vicina (senza scadenza in fondo).
function firstOpen(list) {
  return list.filter(a => a.type === "todo" && !a.done)
    .sort((x, y) => (x.due || "9999") < (y.due || "9999") ? -1 : (x.due || "9999") > (y.due || "9999") ? 1 : x.createdAt - y.createdAt)[0] || null;
}
async function syncProspect(pid, all) {
  const p = await prospects.get(pid);
  if (!p) return null;
  const list = (all || await activities.list()).filter(a => a.kind === "prospect" && a.ref === pid);
  const f = firstOpen(list);
  const want = f ? { nextAction: str(f.text, 200), nextDate: f.due || "", naTodo: f.id } : { nextAction: "", nextDate: "", naTodo: "" };
  if (p.nextAction === want.nextAction && (p.nextDate || "") === want.nextDate && (p.naTodo || "") === want.naTodo) return p.updatedAt;
  const { id: _, ...d } = p;
  const out = { ...d, ...want, updatedAt: Date.now() };
  await prospects.save(pid, out);
  return out.updatedAt;
}
// Dopo un salvataggio del prospect: se Prossima azione / Entro il sono cambiati, aggiornano il primo Da fare aperto
// (o ne creano uno, assegnato all'owner); se la prossima azione è stata svuotata, quel Da fare si chiude.
async function onProspectSave(req, pid, before, after) {
  try {
    const was = [before ? before.nextAction || "" : "", before ? before.nextDate || "" : ""];
    const now = [after.nextAction || "", after.nextDate || ""];
    if (was[0] === now[0] && was[1] === now[1]) return null;
    const s = session(req), all = await activities.list();
    const list = all.filter(a => a.kind === "prospect" && a.ref === pid);
    const f = (after.naTodo && list.find(a => a.id === after.naTodo && a.type === "todo" && !a.done)) || firstOpen(list);
    const t = Date.now();
    if (!now[0] && !now[1]) {
      if (f) await activities.save(f.id, { ...strip(f), done: true, doneAt: t, doneBy: who(s).n, updatedAt: t });
    } else if (f) {
      await activities.save(f.id, { ...strip(f), text: now[0] || f.text, due: now[1], updatedAt: t });
    } else {
      await activities.save(newId(), { kind: "prospect", ref: pid, type: "todo", text: now[0] || "Prossima azione", date: today(), due: now[1],
        assignee: str(after.owner, 40), done: false, by: who(s), createdAt: t, updatedAt: t });
    }
    return await syncProspect(pid);
  } catch (e) { console.error("Prossima azione non allineata:", e.message); return null; }
}
const strip = ({ id, ...d }) => d;

// Un lead che diventa prospect porta con sé le sue attività.
async function moveAll(fromKind, fromRef, toKind, toRef) {
  const list = (await activities.list()).filter(a => a.kind === fromKind && a.ref === fromRef);
  if (list.length) await activities.saveMany(list.map(a => [a.id, { ...strip(a), kind: toKind, ref: toRef }]));
}
async function removeAll(kind, ref) {
  for (const a of (await activities.list()).filter(a => a.kind === kind && a.ref === ref)) await activities.remove(a.id);
}

// Prospect aperti con una Prossima azione scritta prima delle Attività (o importati): ne nasce il Da fare
// che le corrisponde, assegnato all'owner, senza autore (nessuno lo modifica, tutti lo spuntano).
// L'id dipende dal prospect, così due letture insieme non creano doppioni.
const APERTE = FASI.slice(0, 4);
async function backfill() {
  const all = await activities.list();
  try {
    const open = new Set(all.filter(a => a.kind === "prospect" && a.type === "todo" && !a.done).map(a => a.ref));
    const want = (await prospects.list()).filter(p => APERTE.includes(p.fase) && !p.convertedTo && (p.nextAction || p.nextDate) && !open.has(p.id) && /^[\w-]{1,34}$/.test(p.id));
    if (!want.length) return all;
    const ids = new Set(all.map(a => a.id)), t = Date.now(), add = [];
    for (const p of want) {
      let aid = "tna" + p.id.replace(/-/g, "_");
      if (ids.has(aid)) aid = newId();
      const rec = { kind: "prospect", ref: p.id, type: "todo", text: str(p.nextAction, 200) || "Prossima azione", date: today(), due: p.nextDate || "",
        assignee: p.owner && p.owner !== "TBD" ? str(p.owner, 40) : "", done: false, by: null, createdAt: t, updatedAt: t };
      add.push([aid, rec]);
    }
    await activities.saveMany(add);
    // naTodo senza cambiare updatedAt: chi ha la scheda aperta può salvare senza conflitto.
    for (const [aid, r] of add) { const p = want.find(x => x.id === r.ref), { id: _, ...d } = p; await prospects.save(p.id, { ...d, naTodo: aid }); }
    return [...all, ...add.map(([id, x]) => ({ id, ...x }))];
  } catch (e) { console.error("Prossime azioni non trasformate in Da fare:", e.message); return all; }
}

// ---------- Modifiche: chi ha cambiato cosa (prima → dopo) a ogni salvataggio di una scheda ----------
// Voce { kind, ref, type: "chg", changes: [{ l, a, b }], by, createdAt }: l etichetta, a prima, b dopo (testi già leggibili).
const fmtDay = s => s ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(2, 4) : "";
const kE = v => v === null || v === undefined || v === "" ? "" : require("./notify").numIt(v) + " k€";
const revTxt = r => Object.keys(r || {}).sort().map(y => `${y}: ${kE(r[y])}`).join(", ");
const QUAD = { "High|High": "Grow", "High|Low": "Retain", "Low|High": "Adopt", "Low|Low": "At Risk" };
const FIELDS = {
  prospect: [["name", "Azienda"], ["fase", "Fase"], ["owner", "Owner"], ["valore", "Valore stimato", kE], ["prob", "Probabilità", v => v === null || v === undefined ? "" : v + "%"],
    ["closeDate", "Chiusura prevista", fmtDay], ["nextAction", "Prossima azione"], ["nextDate", "Entro il", fmtDay], ["fonte", "Fonte"],
    ["prodotti", "Prodotti di interesse", v => (v || []).join(", ")], ["lostCause", "Causa perso"], ["lostReason", "Dettagli causa"], ["note", "Note"]],
  lead: [["name", "Azienda"], ["stato", "Stato"], ["owner", "Owner"], ["fonte", "Fonte"], ["prodotti", "Prodotti di interesse", v => (v || []).join(", ")],
    ["lostCause", "Causa non interessato"], ["lostReason", "Dettagli causa"], ["note", "Note"]],
  account: [["name", "Nome cliente"], ["sub", "Sub contractor"], ["quad", "Quadrante attuale"], ["target", "Quadrante target"], ["prev", "Previous owner"],
    ["curr", "Current owner"], ["future", "Future owner"], ["stato", "Stato"], ["lostCause", "Causa chiusura"], ["lostReason", "Dettagli causa"], ["note", "Note"]],
};
const ctTxt = c => [c.name, c.role, c.email, c.phone].filter(Boolean).join(" · ") + (c.primary ? " ★" : "");
const cnTxt = c => [c.closeDate ? "chiusura " + fmtDay(c.closeDate) : "", revTxt(c.rev), c.note].filter(Boolean).join(" · ");
function diff(kind, old, d) {
  const out = [], val = (x, f) => f === "quad" ? QUAD[(x.value || "High") + "|" + (x.exp || "High")] : x[f];
  for (const [f, l, fmt] of FIELDS[kind] || []) {
    const a = (fmt || (v => v ?? ""))(val(old, f)), b = (fmt || (v => v ?? ""))(val(d, f));
    if (String(a) !== String(b)) out.push({ l, a: String(a), b: String(b) });
  }
  // contatti e contratti: confronto per id
  const lists = [["contacts", "Contatto", ctTxt]];
  if (kind === "account") lists.push(["contracts", "Contratto", cnTxt]);
  for (const [f, l, t] of lists) {
    // schede salvate prima dei Contatti: il referente diventa il contatto principale (stesso nome e mail = stesso contatto)
    const A = Array.isArray(old[f]) ? old[f] : f === "contacts" ? contactsOf(old) : [], B = Array.isArray(d[f]) ? d[f] : [];
    const same = (x, z) => z.id === x.id || (f === "contacts" && !A.some(w => w.id === x.id) && (z.name || "") === (x.name || "") && (z.email || "") === (x.email || ""));
    for (const x of B) { const y = A.find(z => same(x, z));
      if (!y) out.push({ l: l + " aggiunto", a: "", b: (f === "contracts" ? x.name + " · " : "") + t(x) });
      else if (t(x) !== t(y) || (f === "contracts" && x.name !== y.name)) out.push({ l: f === "contracts" ? `${l} «${y.name}»` : l, a: (f === "contracts" && x.name !== y.name ? y.name + " · " : "") + t(y), b: (f === "contracts" && x.name !== y.name ? x.name + " · " : "") + t(x) }); }
    for (const y of A) if (!B.some(x => same(x, y))) out.push({ l: l + " tolto", a: (f === "contracts" ? y.name + " · " : "") + t(y), b: "" });
  }
  return out;
}
// Non fa mai fallire il salvataggio della scheda.
async function logChanges(kind, ref, old, d, s) {
  try {
    const changes = diff(kind, old || {}, d).slice(0, 60);
    if (!changes.length) return;
    const now = Date.now();
    await activities.save(newId(), { kind, ref, type: "chg", changes, date: today(), by: s ? who(s) : null, createdAt: now, updatedAt: now });
  } catch (e) { console.error("Modifiche non registrate:", e.message); }
}

function clean(b, old) {
  const type = old ? old.type : TYPES.includes(b.type) ? b.type : "";
  if (!type) throw bad("Tipo di attività non valido.");
  const d = { text: str(b.text, 2000), date: day(b.date) || (old && old.date) || today() };
  if (!d.text) throw bad(type === "todo" ? "Scrivi cosa c'è da fare." : "Scrivi cosa è successo.");
  if (type === "todo") { d.due = day(b.due); d.assignee = str(b.assignee, 40); }
  return d;
}

// Nuova attività o Da fare su una scheda (dalla pagina e dal connettore Claude): b = { kind, ref, type, text, date, due, assignee }.
async function add(req, b) {
  const kind = COLS[b.kind] ? b.kind : "", ref = str(b.ref, 40);
  if (!kind || !/^[\w-]{1,40}$/.test(ref)) throw bad("Scheda non valida.");
  const item = await COLS[kind].get(ref);
  if (!item) throw Object.assign(new Error("Scheda non trovata: forse è stata eliminata."), { status: 404 });
  const d = clean(b), t = Date.now(), aid = newId();
  const rec = { kind, ref, type: b.type, ...d, ...(b.type === "todo" ? { done: false } : {}), by: who(session(req)), createdAt: t, updatedAt: t };
  await activities.save(aid, rec);
  await mentions.onSave(req, { kind, id: ref, item, before: "", after: d.text });
  const updatedAt = kind === "prospect" && b.type === "todo" ? await syncProspect(ref) : null;
  return { id: aid, item: { id: aid, ...rec }, updatedAt };
}
// Spunta (o toglie la spunta a) un Da fare: lo fa chiunque.
async function setDone(id, old, done, s) {
  if (old.type !== "todo") throw bad("Si spuntano solo i Da fare.");
  const t = Date.now();
  const rec = { ...strip(old), done, doneAt: done ? t : null, doneBy: done ? who(s).n : "", updatedAt: t };
  await activities.save(id, rec);
  const updatedAt = old.kind === "prospect" ? await syncProspect(old.ref) : null;
  return { item: { id, ...rec }, updatedAt };
}

// GET elenco · POST nuova · PUT ?id= modifica (solo propria) · PUT ?id=&done=1|0 spunta (tutti) · DELETE ?id= (solo propria)
async function att(req, res) {
  const qs = new URL(req.url, "http://x").searchParams, id = qs.get("id") || "", s = session(req);
  if (id && !/^t[\w]{4,40}$/.test(id)) return send(res, 400, { error: "Id non valido." });
  if (req.method === "GET") return send(res, 200, { items: await backfill() });

  if (req.method === "POST") {
    const r = await add(req, await body(req));
    return send(res, 201, { id: r.id, item: r.item, updatedAt: r.updatedAt });
  }

  const old = id ? await activities.get(id) : null;
  if (!old) return send(res, 404, { error: "Attività non trovata: forse è stata cancellata." });

  if (req.method === "PUT" && qs.has("done")) return send(res, 200, await setDone(id, old, qs.get("done") === "1", s));
  if (req.method === "PUT") {
    if (!isMine(old, s)) return send(res, 403, { error: "Puoi modificare solo le attività che hai scritto tu." });
    const b = await body(req), d = clean(b, old), t = Date.now();
    const rec = { ...strip(old), ...d, updatedAt: t };
    await activities.save(id, rec);
    const item = await COLS[old.kind]?.get(old.ref);
    if (item) await mentions.onSave(req, { kind: old.kind, id: old.ref, item, before: old.text, after: d.text });
    const updatedAt = old.kind === "prospect" && old.type === "todo" ? await syncProspect(old.ref) : null;
    return send(res, 200, { item: { id, ...rec }, updatedAt });
  }
  if (req.method === "DELETE") {
    if (!isMine(old, s)) return send(res, 403, { error: "Puoi cancellare solo le attività che hai scritto tu." });
    await activities.remove(id);
    const updatedAt = old.kind === "prospect" && old.type === "todo" ? await syncProspect(old.ref) : null;
    return send(res, 200, { ok: true, updatedAt });
  }
  send(res, 405, { error: "Metodo non consentito." });
}

module.exports = { att, add, setDone, backfill, logSys, logChanges, diff, onProspectSave, syncProspect, moveAll, removeAll, TYPES };
