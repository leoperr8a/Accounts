"use strict";
// Report settimanale per email (venerdì mattina, agli iscritti alle notifiche con "Report settimanale").
// Lo avvia il cron di Vercel (vercel.json): GET /api/notify?action=weekly con "Authorization: Bearer <CRON_SECRET>".
// Due orari UTC (7 e 8) perché in Italia l'ora cambia d'estate: parte solo quello che cade alle 9 ora di Roma,
// e una volta al giorno (la raccolta portfolio:weekly tiene i numeri inviati, chiave = data di Roma).
// Dal sito: anteprima (GET ?action=weekly-preview) e prova a sé stessi (POST ?action=weekly-test).
const { accounts, prospects, leads, activities, subscribers, weekly } = require("./store");
const { FASI, legacyContracts } = require("./validate");
const N = require("./notify");

const APERTE = FASI.slice(0, 4);
const PROB = { "Qualificato": 10, "Primo incontro": 25, "Proposta inviata": 50, "Negoziazione": 75, "Vinto": 100, "Perso": 0 };
const DAY = 86_400_000;
const esc = N.esc;
const romeDay = t => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(t); // AAAA-MM-GG
const romeHour = t => +new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "numeric", hourCycle: "h23" }).format(t);
const dm = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "";
const longDay = t => new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", weekday: "long", day: "numeric", month: "long" }).format(t);
const kE = v => `${N.numIt(Math.round((Number(v) || 0) * 100) / 100)} k€`;
const eur = v => `${N.numIt(Math.round((Number(v) || 0) * 100000) / 100)} €`; // da k€ a euro con i centesimi
const probOf = p => p.prob ?? PROB[p.fase] ?? 0;
const revSum = c => Object.values(c.rev || {}).reduce((s, v) => s + (Array.isArray(v) ? v.reduce((a, x) => a + (Number(x) || 0), 0) : Number(v) || 0), 0);
const contractsOf = a => Array.isArray(a.contracts) ? a.contracts : legacyContracts(a);
const MAX = 12; // righe al massimo per sezione

// Numeri principali (si salvano a ogni invio per il confronto con la settimana dopo).
function kpi(P, today) {
  const open = P.filter(p => APERTE.includes(p.fase));
  return {
    open: Math.round(open.reduce((s, p) => s + (Number(p.valore) || 0), 0) * 100) / 100,
    weighted: Math.round(open.reduce((s, p) => s + (Number(p.valore) || 0) * probOf(p) / 100, 0) * 100) / 100,
    late: open.filter(p => p.nextDate && p.nextDate < today).length,
  };
}

// Raccoglie tutto il contenuto del report: dati puri, senza HTML.
function collect({ A, P, L, ACT, now, prev }) {
  const from = now - 7 * DAY, today = romeDay(now), fromDay = romeDay(from), in7 = romeDay(now + 7 * DAY);
  const inWeek = t => t && t > from && t <= now;
  const byId = { prospect: new Map(P.map(x => [x.id, x])), lead: new Map(L.map(x => [x.id, x])), account: new Map(A.map(x => [x.id, x])) };
  const week = ACT.filter(a => inWeek(a.createdAt)).sort((x, y) => x.createdAt - y.createdAt);
  // Spostamenti di stato/fase: per ogni scheda il primo "prima" e l'ultimo "dopo" della settimana.
  const moves = (kind, label) => {
    const m = new Map();
    for (const a of week) if (a.kind === kind && a.type === "chg") for (const c of a.changes || []) if (c.l === label) {
      const x = m.get(a.ref); m.set(a.ref, { from: x ? x.from : c.a, to: c.b, t: a.createdAt });
    }
    return [...m].filter(([, v]) => v.from !== v.to).map(([ref, v]) => ({ item: byId[kind].get(ref), ...v })).filter(v => v.item);
  };
  const k = kpi(P, today);

  // Contratti firmati in settimana (data di firma nella settimana).
  const signed = A.flatMap(a => contractsOf(a).filter(c => c.closeDate && c.closeDate > fromDay && c.closeDate <= today)
    .map(c => ({ name: c.name || a.name, client: a.name, owner: a.curr, eur: revSum(c), day: c.closeDate })))
    .sort((x, y) => x.day.localeCompare(y.day));

  // Prospect
  const pMoves = moves("prospect", "Fase").sort((x, y) => FASI.indexOf(y.to) - FASI.indexOf(x.to) || x.t - y.t);
  const fromLead = new Map(week.filter(a => a.kind === "prospect" && a.type === "sys" && /^Creato dal lead/.test(a.text || "")).map(a => [a.ref, true]));
  const pNew = P.filter(p => inWeek(p.createdAt)).sort((x, y) => x.createdAt - y.createdAt);
  const converted = week.filter(a => a.kind === "prospect" && a.type === "sys" && /^Convertito in contratto/.test(a.text || ""))
    .map(a => ({ item: byId.prospect.get(a.ref), text: a.text })).filter(v => v.item);

  // Lead
  const lNew = L.filter(l => inWeek(l.createdAt)).sort((x, y) => String(x.name).localeCompare(String(y.name), "it"));
  const qualified = week.filter(a => a.kind === "prospect" && a.type === "sys" && /^Creato dal lead/.test(a.text || ""))
    .map(a => (String(a.text).match(/"([^"]*)"/) || [])[1]).filter(Boolean);
  const lMoves = moves("lead", "Stato");

  // Clienti: stato cambiato
  const aMoves = moves("account", "Stato");

  // Attività registrate per persona
  const T = ["call", "meet", "mail", "note"], per = new Map();
  for (const a of week) if (T.includes(a.type)) {
    const n = (a.by && (a.by.n || a.by.e)) || "Utente condiviso";
    const r = per.get(n) || { call: 0, meet: 0, mail: 0, note: 0 }; r[a.type]++; per.set(n, r);
  }
  const people = [...per].map(([n, r]) => ({ n, ...r, tot: r.call + r.meet + r.mail + r.note })).sort((x, y) => y.tot - x.tot || x.n.localeCompare(y.n, "it"));

  // Prossima settimana: Da fare aperti scaduti o in scadenza entro 7 giorni, chiusure previste.
  const todos = ACT.filter(a => a.type === "todo" && !a.done && a.due && a.due <= in7)
    .map(a => ({ ...a, item: byId[a.kind] && byId[a.kind].get(a.ref) })).filter(a => a.item && !(a.kind === "prospect" && !APERTE.includes(a.item.fase)))
    .sort((x, y) => x.due.localeCompare(y.due) || String(x.item.name).localeCompare(String(y.item.name), "it"));
  // Prossime azioni dei prospect non (ancora) registrate come Da fare (dati vecchi).
  const hasTodo = new Set(todos.filter(a => a.kind === "prospect").map(a => a.ref));
  for (const p of P) if (APERTE.includes(p.fase) && p.nextDate && p.nextDate <= in7 && !hasTodo.has(p.id))
    todos.push({ kind: "prospect", ref: p.id, text: p.nextAction || "Prossima azione", due: p.nextDate, assignee: p.owner, item: p });
  todos.sort((x, y) => x.due.localeCompare(y.due) || String(x.item.name).localeCompare(String(y.item.name), "it"));
  const closing = P.filter(p => APERTE.includes(p.fase) && p.closeDate && p.closeDate >= today && p.closeDate <= in7)
    .sort((x, y) => x.closeDate.localeCompare(y.closeDate));

  return { now, from, today, k, prev, signed, pMoves, fromLead, pNew, converted, lNew, qualified, lMoves, aMoves, people, todos, closing };
}

// ---------- HTML e testo ----------
const H2 = t => `<h2 style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#526477;border-bottom:1px solid #DCE5EF;padding-bottom:6px;margin:24px 0 8px">${t}</h2>`;
const P_ = h => `<p style="margin:5px 0">${h}</p>`;
const tag = (t, c) => `<span style="color:${c};font-weight:bold">${esc(t)}</span>`;
const GREEN = "#1a7f37", RED = "#b42318", MUT = "#526477";
const delta = (v, p) => { if (p == null) return ""; const d = Math.round((v - p) * 100) / 100;
  return d === 0 ? `<br><span style="color:${MUT}">= venerdì scorso</span>` : `<br><span style="color:${d > 0 ? GREEN : RED}">${d > 0 ? "▲" : "▼"} ${kE(Math.abs(d))}</span> <span style="color:${MUT}">vs venerdì scorso</span>`; };
const more = (n, shown) => n > shown ? P_(`<span style="color:${MUT}">… e altri ${n - shown}</span>`) : "";

function render(d, base) {
  const { k, prev } = d, sec = [], txt = [];
  const add = (title, lines, tl) => { lines = lines.filter(Boolean); if (lines.length) { sec.push(H2(title) + lines.join("")); txt.push("", title.replace(/^\S+\s/, "").toUpperCase(), ...tl); } };
  const signedEur = d.signed.reduce((s, c) => s + c.eur, 0);
  const tile = (big, small, color) => `<td style="padding:10px 6px;vertical-align:top;width:25%"><div style="font:bold 22px Arial,Helvetica,sans-serif;letter-spacing:-.5px${color ? ";color:" + color : ""}">${big}</div><div style="color:${MUT};font-size:12.5px;line-height:1.4">${small}</div></td>`;
  const tiles = `<table role="presentation" width="100%" style="border-collapse:collapse;margin:14px 0 0"><tr>
${tile(esc(kE(k.open)), "pipeline aperta" + delta(k.open, prev && prev.open))}
${tile(esc(kE(k.weighted)), "pipeline pesata" + delta(k.weighted, prev && prev.weighted))}
${tile(esc(eur(signedEur)), `contratti firmati<br>${d.signed.length} ${d.signed.length === 1 ? "contratto" : "contratti"}`)}
${tile(String(k.late), "prossime azioni<br>scadute", k.late ? RED : "")}</tr></table>`;
  txt.push(`Pipeline aperta: ${kE(k.open)}${prev ? ` (venerdì scorso ${kE(prev.open)})` : ""}`, `Pipeline pesata: ${kE(k.weighted)}${prev ? ` (venerdì scorso ${kE(prev.weighted)})` : ""}`,
    `Contratti firmati: ${d.signed.length} · ${eur(signedEur)}`, `Prossime azioni scadute: ${k.late}`);

  add("✍️ Contratti firmati", d.signed.slice(0, MAX).map(c => P_(`<b>${esc(c.name)}</b>${c.name !== c.client ? " · " + esc(c.client) : ""} · ${esc(eur(c.eur))} · ${esc(c.owner || "TBD")} <span style="color:${MUT}">· ${dm(c.day)}</span>`)).concat(more(d.signed.length, MAX)),
    d.signed.map(c => `- ${c.name}${c.name !== c.client ? " · " + c.client : ""} · ${eur(c.eur)} · ${c.owner || "TBD"} · ${dm(c.day)}`));

  const pl = [], pt = [];
  for (const m of d.pMoves) { const p = m.item;
    const head = m.to === "Vinto" ? tag("Vinto", GREEN) : m.to === "Perso" ? tag("Perso", RED) : `${esc(m.from)} → <b>${esc(m.to)}</b>`;
    const tail = m.to === "Perso" ? (p.lostCause ? " · " + esc(p.lostCause) : "") : ` · ${esc(kE(p.valore))} · ${esc(p.owner || "TBD")}${m.to === "Vinto" && !p.convertedTo ? ` <span style="color:${MUT}">(da convertire in cliente)</span>` : ""}`;
    pl.push(P_(`${head} · <b>${esc(p.name)}</b>${tail}`)); pt.push(`- ${m.from} → ${m.to} · ${p.name}${m.to === "Perso" && p.lostCause ? " · " + p.lostCause : ""}`); }
  for (const c of d.converted) { pl.push(P_(`${tag("Convertito", GREEN)} · <b>${esc(c.item.name)}</b> · ${esc(c.text.replace(/^Convertito in /, "in "))}`)); pt.push(`- Convertito · ${c.item.name}`); }
  const moved = new Set(d.pMoves.map(m => m.item.id));
  for (const p of d.pNew.filter(p => !moved.has(p.id))) { pl.push(P_(`Nuovo${d.fromLead.has(p.id) ? " dal lead" : ""} · <b>${esc(p.name)}</b> · ${esc(p.fase)}${p.valore != null && p.valore !== "" ? " · " + esc(kE(p.valore)) : ""} · ${esc(p.owner || "TBD")}`)); pt.push(`- Nuovo · ${p.name} · ${p.fase}`); }
  add("📈 Prospect: chi si è mosso", pl.slice(0, MAX).concat(more(pl.length, MAX)), pt);

  const ll = [], lt = [];
  if (d.lNew.length) { const s = d.lNew.slice(0, 8).map(l => `<b>${esc(l.name)}</b>`).join(", ");
    ll.push(P_(`${d.lNew.length} ${d.lNew.length === 1 ? "nuovo lead" : "nuovi lead"}: ${s}${d.lNew.length > 8 ? ` e altri ${d.lNew.length - 8}` : ""}`)); lt.push(`- ${d.lNew.length} nuovi lead: ${d.lNew.map(l => l.name).join(", ")}`); }
  if (d.qualified.length) { ll.push(P_(`Qualificati (passati nei Prospect): ${d.qualified.map(n => `<b>${esc(n)}</b>`).join(", ")}`)); lt.push(`- Qualificati: ${d.qualified.join(", ")}`); }
  for (const m of d.lMoves) { const x = m.item;
    ll.push(P_(m.to === "Non interessato" ? `${tag("Non interessato", RED)} · <b>${esc(x.name)}</b>${x.lostCause ? " · " + esc(x.lostCause) : ""}` : `${esc(m.from)} → <b>${esc(m.to)}</b> · <b>${esc(x.name)}</b> · ${esc(x.owner || "TBD")}`));
    lt.push(`- ${m.from} → ${m.to} · ${x.name}`); }
  add("🎯 Lead", ll.slice(0, MAX).concat(more(ll.length, MAX)), lt);

  add("🏢 Clienti", d.aMoves.map(m => P_(m.to === "Chiuso" ? `${tag("Chiuso", RED)} · <b>${esc(m.item.name)}</b>${m.item.lostCause ? " · " + esc(m.item.lostCause) : ""}` : `${esc(m.from)} → <b>${esc(m.to)}</b> · <b>${esc(m.item.name)}</b>`)),
    d.aMoves.map(m => `- ${m.from} → ${m.to} · ${m.item.name}`));

  if (d.people.length) {
    const th = s => `<td align="right" style="padding:3px 0 3px 10px">${s}</td>`;
    sec.push(H2("📞 Attività registrate") + `<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">
<tr style="color:${MUT};font-size:12px"><td></td>${th("Chiamate")}${th("Incontri")}${th("Mail")}${th("Note")}</tr>
${d.people.map(r => `<tr><td style="padding:3px 0">${esc(r.n)}</td>${th(r.call)}${th(r.meet)}${th(r.mail)}${th(r.note)}</tr>`).join("\n")}</table>`);
    txt.push("", "ATTIVITÀ REGISTRATE (chiamate / incontri / mail / note)", ...d.people.map(r => `- ${r.n}: ${r.call} / ${r.meet} / ${r.mail} / ${r.note}`));
  }

  const nl = [], nt = [];
  for (const a of d.todos) { const late = a.due < d.today;
    nl.push(P_(`${late ? tag("Scaduta", RED) + " · " : ""}${esc(a.text)} · <b>${esc(a.item.name)}</b>${a.assignee ? " · " + esc(a.assignee) : ""} · ${late ? "era entro" : "entro"} ${dm(a.due)}`));
    nt.push(`- ${late ? "SCADUTA · " : ""}${a.text} · ${a.item.name}${a.assignee ? " · " + a.assignee : ""} · entro ${dm(a.due)}`); }
  for (const p of d.closing) { nl.push(P_(`Chiusura prevista · <b>${esc(p.name)}</b> · ${esc(kE(p.valore))} · ${esc(p.owner || "TBD")} · ${dm(p.closeDate)}`)); nt.push(`- Chiusura prevista · ${p.name} · ${dm(p.closeDate)}`); }
  add("📅 La prossima settimana", nl.slice(0, 15).concat(more(nl.length, 15)), nt);

  if (sec.length === 0) sec.push(P_(`<span style="color:${MUT}">Settimana tranquilla: nessun movimento registrato.</span>`));
  const period = `da ${longDay(d.from)} a ${longDay(d.now)}`;
  const html = `<div style="background:#14263D;color:#fff;border-radius:14px 14px 0 0;padding:22px 24px">
<div style="font-size:12px;letter-spacing:.1em;text-transform:uppercase;opacity:.85">Techstar · Account Portfolio</div>
<div style="font:bold 26px/1.2 Arial,Helvetica,sans-serif;letter-spacing:-.5px;margin-top:6px">Report della settimana</div>
<div style="opacity:.9;margin-top:2px">${esc(period)}</div></div>
<div style="background:#fff;border-radius:0 0 14px 14px;padding:4px 24px 26px">${tiles}${sec.join("\n")}
<p style="margin:28px 0 0;text-align:center"><a href="${esc(base)}/" style="display:inline-block;background:#2A47C6;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:12px 22px">Apri il portfolio</a></p></div>`;
  return { subject: `Report della settimana · ${period}`, html, text: [`Report della settimana (${period})`, "", ...txt, "", `Apri il portfolio: ${base}/`].join("\n") };
}

const page = (inner, foot) => `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Report della settimana</title></head>
<body style="margin:0;background:#F7F9FC;font:15px/1.5 Arial,Helvetica,sans-serif;color:#14263D"><div style="max-width:640px;margin:0 auto;padding:24px 12px">${inner}
<p style="color:#526477;font-size:12px;text-align:center;margin:14px 0">${foot}</p></div></body></html>`;

async function load(now) {
  const [A, P, L, ACT, snaps] = await Promise.all([accounts.list(), prospects.list(), leads.list(), activities.list(), weekly.list()]);
  const today = romeDay(now), limit = romeDay(now - 5 * DAY);
  const prev = snaps.filter(s => s.id < today && s.id <= limit).sort((x, y) => y.id.localeCompare(x.id))[0] || null;
  return { A, P, L, ACT, now, prev };
}
const wantsWeekly = s => s.confirmed && N.prefsOf(s).events.includes("weekly");

// Invia il report. to: un solo indirizzo (prova) oppure tutti gli iscritti che lo vogliono.
async function run(req, { to } = {}) {
  const now = Date.now(), base = N.baseUrl(req), data = collect(await load(now)), r = render(data, base);
  let list;
  if (to) list = [{ id: to, token: "" }];
  else list = (await subscribers.list()).filter(wantsWeekly);
  const out = await Promise.allSettled(list.map(s => {
    const off = s.token ? `${base}/api/notify?action=unsubscribe&e=${encodeURIComponent(s.id)}&t=${encodeURIComponent(s.token)}` : "";
    const pref = s.token ? `${base}/api/notify?action=prefs&e=${encodeURIComponent(s.id)}&t=${encodeURIComponent(s.token)}` : "";
    const foot = off ? `Ricevi questo report ogni venerdì perché sei iscritto alle notifiche dell'Account Portfolio.<br><a href="${esc(pref)}" style="color:#2A47C6">Preferenze</a> · <a href="${esc(off)}" style="color:#2A47C6">Annulla l'iscrizione</a>`
      : "Report di prova inviato dal sito (pulsante 🔔 Notifiche).";
    return N.sendEmail({ to: s.id, subject: (to ? "[Prova] " : "") + r.subject, html: page(r.html, foot),
      text: r.text + (off ? `\n\nPreferenze: ${pref}\nAnnulla l'iscrizione: ${off}` : ""),
      ...(off ? { headers: { "List-Unsubscribe": `<${off}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}) });
  }));
  const failed = out.filter(x => x.status === "rejected");
  for (const f of failed) console.error("Report non inviato:", f.reason && f.reason.message);
  return { sent: list.length - failed.length, failed: failed.length, today: data.today, k: data.k };
}

// Cron: solo alle 9 di Roma e una volta al giorno.
async function cron(req) {
  const now = Date.now(), today = romeDay(now);
  if (romeHour(now) !== 9) return { skipped: "non sono le 9 a Roma" };
  if (await weekly.get(today)) return { skipped: "già inviato oggi" };
  await weekly.save(today, { sentAt: now, pending: true });
  const r = await run(req);
  await weekly.save(today, { ...r.k, sentAt: now, sent: r.sent, failed: r.failed });
  return r;
}

async function preview(req) {
  const data = collect(await load(Date.now())), r = render(data, N.baseUrl(req));
  return page(r.html, "Anteprima: è il report che partirebbe adesso. Gli iscritti lo ricevono il venerdì verso le 9.");
}

module.exports = { run, cron, preview, collect, render, kpi, romeDay, romeHour };
