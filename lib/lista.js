"use strict";
// POST /api/backup?action=lista  {  (sta dentro api/backup.js: il piano Vercel ammette al massimo 12 funzioni in api/)
// kind: "lead"|"prospect"|"clienti", ids: [...], emails: [...] scelte nella finestra (oppure mode: "principali"|"tutti"),
// filtri: "testo" }. Le mail scelte valgono solo se sono di contatti delle aziende in ids.
// Manda a chi la chiede (solo accesso Microsoft) la lista delle mail dei contatti delle aziende scelte, da incollare
// in Ccn su Outlook, con una tabella e un CSV allegato. Le mail si prendono dai dati salvati, non dalla pagina.
const { session } = require("./auth");
const { accounts, prospects, leads } = require("./store");
const { contactsOf } = require("./validate");
const { sendEmail, esc, enabled } = require("./notify");
const { send, body } = require("./http");

const KINDS = {
  lead: { col: leads, label: "Lead", extra: ["Stato", x => x.stato], owner: x => x.owner },
  prospect: { col: prospects, label: "Prospect", extra: ["Fase", x => x.fase], owner: x => x.owner },
  clienti: { col: accounts, label: "Clienti", extra: ["Stato", x => x.stato], owner: x => x.curr },
};
const MAX_IDS = 3000, MAX_TABLE = 400;

// Righe della lista: niente doppioni per mail, e chi non ha la mail resta fuori (ma viene elencato).
function build(items, mode, pick) {
  const rows = [], noMail = [], seen = new Set();
  let dup = 0;
  for (const x of items) {
    const cs = contactsOf(x).filter(c => mode === "tutti" || c.primary);
    for (const c of cs) {
      if (!c.email) { noMail.push({ c, x }); continue; }
      const k = c.email.toLowerCase();
      if (pick && !pick.has(k)) continue;
      if (seen.has(k)) { dup++; continue; }
      seen.add(k);
      rows.push({ c, x });
    }
  }
  return { rows, noMail, dup };
}
const csvCell = v => { v = String(v ?? ""); return /[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };

async function lista(req, res) {
  const s = session(req);
  if (!s || !s.u || !s.u.e) return send(res, 403, { error: "La lista si manda solo entrando con Microsoft: arriva alla tua mail." });
  const b = await body(req);
  const K = KINDS[b.kind];
  if (!K) return send(res, 400, { error: "Elenco non valido." });
  if (!Array.isArray(b.ids) || !b.ids.length) return send(res, 400, { error: "Nessuna azienda nella lista." });
  if (b.ids.length > MAX_IDS) return send(res, 400, { error: "Troppe aziende in una lista." });
  const pick = Array.isArray(b.emails) ? new Set(b.emails.slice(0, 5000).map(e => String(e).trim().toLowerCase())) : null;
  const mode = pick ? "tutti" : b.mode === "principali" ? "principali" : "tutti";
  const filtri = String(b.filtri ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!enabled()) return send(res, 503, { error: "L'invio delle mail non è configurato." });

  const want = new Set(b.ids.map(String));
  const items = (await K.col.list()).filter(x => want.has(x.id)).sort((x, y) => String(x.name).localeCompare(y.name, "it"));
  const { rows, noMail, dup } = build(items, mode, pick);
  if (!rows.length) return send(res, 400, { error: "Nessun contatto con la mail nelle aziende scelte." });

  const now = new Date(), day = now.toISOString().slice(0, 10), dIt = day.split("-").reverse().join("/");
  const [exH, exF] = K.extra;
  const head = ["Azienda", "Nome", "Ruolo", "Mail", "Telefono", exH, "Owner", "Principale"];
  const csv = "﻿" + [head, ...rows.map(({ c, x }) => [x.name, c.name, c.role, c.email, c.phone, exF(x), K.owner(x), c.primary ? "sì" : ""])]
    .map(r => r.map(csvCell).join(";")).join("\r\n");
  const emails = rows.map(r => r.c.email).join("; ");
  const who = s.u.n || s.u.e;
  const subject = `Lista contatti · ${K.label} · ${rows.length} ${rows.length === 1 ? "indirizzo" : "indirizzi"}`;
  const scope = [K.label, filtri || "senza filtri", pick ? "persone scelte una per una" : mode === "tutti" ? "tutti i contatti" : "solo il contatto principale"].join(" · ");
  const missing = noMail.map(({ c, x }) => `${c.name || c.phone} – ${x.name}`);
  const td = "text-align:left;padding:6px 8px;border-bottom:1px solid #DCE5EF;vertical-align:top";
  const shown = rows.slice(0, MAX_TABLE);
  const html = `<!DOCTYPE html><html lang="it"><body style="margin:0;background:#F7F9FC;font:14px/1.5 Arial,sans-serif;color:#14263D">
<div style="max-width:760px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:12px;padding:24px">
<p style="margin:0 0 4px;color:#526477;font-size:13px">Account Portfolio · Lista per Outlook</p>
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">${esc(subject)}</h1>
<p style="margin:0 0 14px"><b>${esc(who)}</b> ha preparato questa lista dal Portfolio il ${dIt}.<br>${esc(scope)}.</p>
<p style="margin:0 0 6px;font-weight:bold">1. Copia questi indirizzi nel campo <u>Ccn</u> del messaggio in Outlook</p>
<div style="font:12.5px/1.6 Consolas,monospace;background:#F7F9FC;border:1px solid #DCE5EF;border-radius:8px;padding:10px 12px;word-break:break-all;margin:0 0 18px">${esc(emails)}</div>
<p style="margin:0 0 6px;font-weight:bold">2. Chi c'è nella lista</p>
<table style="border-collapse:collapse;width:100%;font-size:13px"><tr>${["Azienda", "Nome", "Ruolo", "Mail", exH].map(h => `<th style="${td};color:#526477">${h}</th>`).join("")}</tr>
${shown.map(({ c, x }) => `<tr>${[x.name, c.name, c.role, c.email, exF(x)].map(v => `<td style="${td}">${esc(v || "")}</td>`).join("")}</tr>`).join("")}</table>
${rows.length > shown.length ? `<p style="margin:8px 0 0;color:#526477;font-size:12.5px">Qui le prime ${shown.length}: l'elenco completo è nel file allegato.</p>` : ""}
<p style="margin:14px 0 0;color:#526477;font-size:12.5px">${missing.length ? `Senza mail (non in lista): ${esc(missing.slice(0, 50).join(", "))}${missing.length > 50 ? ` e altri ${missing.length - 50}` : ""}. ` : ""}${dup ? `${dup} ${dup === 1 ? "doppione tolto" : "doppioni tolti"}. ` : ""}Il file allegato si apre in Excel. Usa sempre Ccn per non mostrare gli indirizzi agli altri destinatari.</p>
</div><p style="color:#526477;font-size:12px;margin:14px 4px">Contiene dati di contatto: non inoltrare fuori da Techstar.</p></div></body></html>`;
  const text = `${subject}\n${who} ha preparato questa lista il ${dIt}. ${scope}.\n\nIndirizzi da copiare in Ccn su Outlook:\n${emails}\n\n`
    + `${missing.length ? `Senza mail (non in lista): ${missing.join(", ")}\n` : ""}Elenco completo nel file CSV allegato.`;
  await sendEmail({ to: s.u.e, subject, html, text,
    attachments: [{ filename: `lista-${b.kind}-${day}.csv`, content: Buffer.from(csv, "utf8").toString("base64"), type: "text/csv" }] });
  console.log(`Lista ${K.label} mandata a ${s.u.e}: ${rows.length} indirizzi da ${items.length} aziende`);
  send(res, 200, { sent: rows.length, to: s.u.e, noMail: noMail.length, dup });
}
module.exports = { lista, build };
