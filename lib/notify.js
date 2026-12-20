"use strict";
// Motore di notifica email per i prospect.
// Invio tramite SendGrid (variabili SENDGRID_API_KEY e NOTIFY_FROM su Vercel), oppure Resend (RESEND_API_KEY).
// Se ci sono entrambe le chiavi si usa SendGrid. Con SendGrid NOTIFY_FROM è obbligatorio: deve essere un
// indirizzo del dominio autorizzato sull'account SendGrid (es. "Techstar Portfolio <notifiche@techstar.it>").
// Senza chiave: su Vercel le notifiche sono spente; in locale le email vengono stampate nel terminale.
const crypto = require("node:crypto");
const { subscribers } = require("./store");
const { FASI } = require("./validate");

const DOMAIN = (process.env.NOTIFY_DOMAIN || "techstar.it").toLowerCase();
const SG_KEY = process.env.SENDGRID_API_KEY;
const RS_KEY = process.env.RESEND_API_KEY;
const PROVIDER = SG_KEY ? "sendgrid" : RS_KEY ? "resend" : "";
const KEY = SG_KEY || RS_KEY;
const FROM = process.env.NOTIFY_FROM || (PROVIDER === "resend" ? "Techstar Portfolio <onboarding@resend.dev>" : "");
// Eventi e preferenze di ogni iscritto: prefs = { events: [...], fasi: [...] }.
// "fasi" vale per il cambio fase: si riceve l'email solo se il prospect passa a una di queste fasi.
// "weekly" = report settimanale del venerdì (lib/weekly.js). Chi ha salvato le preferenze prima che esistesse
// (prefs senza weeklySet) lo riceve: si toglie con la sua casella.
const EVENTS = ["create", "fase", "close", "delete", "weekly"];
const EVENT_LABELS = { create: "Nuovo prospect", fase: "Cambio fase", close: "Cambio data di chiusura prevista", delete: "Prospect eliminato", weekly: "Report settimanale (venerdì mattina)" };
const prefsOf = s => {
  const ev = s?.prefs?.events || EVENTS;
  return { events: s?.prefs && !s.prefs.weeklySet && !ev.includes("weekly") ? [...ev, "weekly"] : ev, fasi: s?.prefs?.fasi || FASI };
};
function cleanPrefs(p) {
  const events = EVENTS.filter(e => (p?.events || []).includes(e));
  const fasi = FASI.filter(f => (p?.fasi || []).includes(f));
  if (!events.length) throw Object.assign(new Error("Scegli almeno un evento, oppure annulla l'iscrizione."), { status: 400 });
  if (events.includes("fase") && !fasi.length) throw Object.assign(new Error("Per il cambio fase scegli almeno una fase."), { status: 400 });
  return { events, fasi: fasi.length ? fasi : FASI, weeklySet: true };
}
// L'iscritto vuole questa notifica? Per un aggiornamento basta che una delle modifiche gli interessi.
function wants(sub, ev) {
  const p = prefsOf(sub);
  if (ev.type !== "update") return p.events.includes(ev.type);
  return ev.changes.some(c => c.event === "fase" ? p.events.includes("fase") && p.fasi.includes(c.to) : p.events.includes(c.event));
}
function describePrefs(sub) {
  const p = prefsOf(sub);
  return p.events.map(e => e === "fase" && p.fasi.length < FASI.length ? `${EVENT_LABELS.fase} (solo verso: ${p.fasi.join(", ")})` : EVENT_LABELS[e]).join(" · ");
}
const DRY = !KEY && !process.env.VERCEL;

const enabled = () => (!!KEY && !!FROM) || DRY;
// "Nome <email@dominio>" oppure solo "email@dominio"
function parseFrom(f) {
  const m = String(f).match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { email: m[2].trim(), name: m[1].replace(/^"|"$/g, "") || undefined } : { email: String(f).trim() };
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const day = s => { if (!s) return "—"; const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };
// Numeri all'italiana: punto per le migliaia, due cifre sui decimali (come nella pagina).
const numIt = v => { const n = Math.round(Number(v) * 100) / 100; if (!Number.isFinite(n)) return "";
  const [i, f] = Math.abs(n).toFixed(Number.isInteger(n) ? 0 : 2).split("."); return (n < 0 ? "-" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (f ? "," + f : ""); };
const k = v => v == null ? "—" : `${numIt(v)} k€`;

function normEmail(e) {
  const s = String(e || "").trim().toLowerCase();
  if (s.length > 120 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+$/.test(s)) throw Object.assign(new Error("Indirizzo email non valido."), { status: 400 });
  if (s.split("@")[1] !== DOMAIN) throw Object.assign(new Error(`Sono ammessi solo indirizzi @${DOMAIN}.`), { status: 400 });
  return s;
}
const newToken = () => crypto.randomBytes(24).toString("base64url");
function sameToken(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}
function baseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const proto = req.headers["x-forwarded-proto"] || (process.env.VERCEL ? "https" : "http");
  return `${proto}://${host}`;
}
const link = (base, action, sub) => `${base}/api/notify?action=${action}&e=${encodeURIComponent(sub.id)}&t=${encodeURIComponent(sub.token)}`;

// attachments: [{ filename, content (base64), type }]
async function sendEmail({ to, subject, html, text, headers, attachments }) {
  if (DRY) { console.log(`\n[email di prova] A: ${to}\nOggetto: ${subject}\n${text}\n${(attachments || []).map(a => `Allegato: ${a.filename}`).join("\n")}\n`); return; }
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const req = PROVIDER === "sendgrid" ? {
      url: "https://api.sendgrid.com/v3/mail/send",
      body: {
        personalizations: [{ to: [{ email: to }] }],
        from: parseFrom(FROM),
        subject,
        content: [{ type: "text/plain", value: text }, { type: "text/html", value: html }],
        ...(headers ? { headers } : {}),
        ...(attachments ? { attachments: attachments.map(a => ({ content: a.content, filename: a.filename, type: a.type, disposition: "attachment" })) } : {}),
        // Niente riscrittura dei link: i link di conferma e disiscrizione devono restare quelli del sito.
        tracking_settings: { click_tracking: { enable: false, enable_text: false }, open_tracking: { enable: false } },
      },
    } : { url: "https://api.resend.com/emails", body: { from: FROM, to: [to], subject, html, text, headers, ...(attachments ? { attachments: attachments.map(a => ({ filename: a.filename, content: a.content })) } : {}) } };
    const r = await fetch(req.url, {
      method: "POST", signal: ctrl.signal,
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(req.body),
    });
    if (!r.ok) throw new Error(`${PROVIDER} ${r.status}: ${(await r.text()).slice(0, 300)}`);
  } finally { clearTimeout(t); }
}

// Testata delle email (come il report del venerdì): fascia navy con "Techstar Portfolio · <sezione>" e il titolo.
// Solo testo e colori, niente immagini: Outlook le blocca spesso.
const head = (kicker, titleHtml) => `<div style="background:#14263D;color:#fff;border-radius:12px 12px 0 0;padding:18px 24px 20px">
<div style="font-size:12px;letter-spacing:.1em;text-transform:uppercase;opacity:.85">Techstar Portfolio · ${kicker}</div>
<div style="font:bold 21px/1.3 Arial,Helvetica,sans-serif;margin-top:6px">${titleHtml}</div></div>`;

function layout(title, bodyHtml, footHtml) {
  return `<!DOCTYPE html><html lang="it"><body style="margin:0;background:#F7F9FC;font:15px/1.5 Arial,sans-serif;color:#14263D">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">${head("Prospect", title)}<div style="background:#fff;border-radius:0 0 12px 12px;padding:22px 24px 24px">${bodyHtml}</div>
<p style="color:#526477;font-size:12px;margin:14px 4px">${footHtml}</p></div></body></html>`;
}

// Email di conferma iscrizione.
async function sendConfirmation(req, sub) {
  const base = baseUrl(req), url = link(base, "confirm", sub);
  await sendEmail({
    to: sub.id, subject: "Conferma l'iscrizione alle notifiche dei prospect",
    html: layout("Conferma la tua iscrizione",
      `<p>Qualcuno ha chiesto di inviare a <b>${esc(sub.id)}</b> le notifiche sui prospect per: ${esc(describePrefs(sub))}.</p>
<p><a href="${url}" style="display:inline-block;background:#2A47C6;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:bold">Conferma l'iscrizione</a></p>`,
      "Se non sei stato tu, ignora questa email: senza conferma non riceverai nulla."),
    text: `Conferma l'iscrizione alle notifiche dei prospect per ${sub.id}:\n${url}\n\nSe non sei stato tu, ignora questa email.`,
  });
}

// Descrive l'evento: { type, prospect, changes:[{event,label,from,to}] }
function describe(ev) {
  const p = ev.prospect, n = p.name;
  if (ev.type === "create") return { subject: `[Prospect] Nuovo: ${n}`, title: `Nuovo prospect: ${esc(n)}`, lines: [] };
  if (ev.type === "delete") return { subject: `[Prospect] Eliminato: ${n}`, title: `Prospect eliminato: ${esc(n)}`, lines: [] };
  const lines = ev.changes.map(c => `${c.label}: <s style="color:#526477">${esc(c.from)}</s> → <b>${esc(c.to)}</b>`);
  const f = ev.changes.find(c => c.event === "fase");
  const subject = f ? `[Prospect] ${n}: ${f.from} → ${f.to}` : `[Prospect] ${n}: ${ev.changes.map(c => `${c.label.toLowerCase()} ${c.to}`).join(", ")}`;
  return { subject, title: esc(n), lines };
}

// Invia la notifica a tutti gli iscritti confermati interessati all'evento. Non fa mai fallire il salvataggio.
async function notifyProspect(req, ev) {
  try {
    if (!enabled()) return;
    if (ev.type === "update" && !ev.changes.length) return;
    const subs = (await subscribers.list()).filter(s => s.confirmed && wants(s, ev));
    if (!subs.length) return;
    const base = baseUrl(req), p = ev.prospect, d = describe(ev);
    const facts = [["Fase", p.fase], ["Owner", p.owner], ["Valore stimato", k(p.valore)], ["Chiusura prevista", day(p.closeDate)],
      ["Prossima azione", p.nextAction ? `${p.nextAction}${p.nextDate ? ` entro il ${day(p.nextDate)}` : ""}` : "—"]];
    if (p.contact) facts.splice(1, 0, ["Referente", `${p.contact}${p.role ? ` · ${p.role}` : ""}`]);
    if (ev.note) d.lines.push(esc(ev.note));
    await Promise.allSettled(subs.map(s => {
      const off = link(base, "unsubscribe", s), pref = link(base, "prefs", s);
      return sendEmail({
        to: s.id, subject: d.subject,
        headers: { "List-Unsubscribe": `<${off}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        html: layout(d.title,
          (d.lines.length ? `<p style="margin:0 0 14px">${d.lines.join("<br>")}</p>` : "") +
          `<table style="border-collapse:collapse;width:100%;font-size:14px">${facts.map(([a, b]) => `<tr><td style="padding:4px 0;color:#526477;width:40%">${a}</td><td style="padding:4px 0">${esc(b)}</td></tr>`).join("")}</table>` +
          (ev.type !== "delete" ? `<p style="margin:18px 0 0"><a href="${base}/#prospect" style="color:#2A47C6;font-weight:bold">Apri nel sito</a></p>` : ""),
          `Ricevi questa email perché sei iscritto alle notifiche dei prospect (${esc(describePrefs(s))}). <a href="${pref}" style="color:#526477">Gestisci preferenze</a> · <a href="${off}" style="color:#526477">Non ricevere più queste notifiche</a>`),
        text: `${d.subject}\n\n${d.lines.map(l => l.replace(/<[^>]+>/g, "")).join("\n")}\n${facts.map(([a, b]) => `${a}: ${b}`).join("\n")}\n\n${ev.type !== "delete" ? `Apri nel sito: ${base}/#prospect\n` : ""}Gestisci preferenze: ${pref}\nNon ricevere più queste notifiche: ${off}`,
      }).catch(e => console.error("Notifica non inviata a", s.id, e.message));
    }));
  } catch (e) { console.error("Errore notifiche:", e); }
}

// Confronta il prospect prima e dopo e restituisce i cambiamenti che interessano le notifiche.
function prospectChanges(old, cur) {
  const ch = [];
  if (old.fase !== cur.fase) ch.push({ event: "fase", label: "Fase", from: old.fase, to: cur.fase });
  if ((old.closeDate || "") !== (cur.closeDate || "")) ch.push({ event: "close", label: "Chiusura prevista", from: day(old.closeDate), to: day(cur.closeDate) });
  return ch;
}

module.exports = { head, numIt, sendEmail, baseUrl, esc, EVENT_LABELS, FASI, prefsOf, cleanPrefs, wants, describePrefs, PROVIDER, FROM, parseFrom, enabled, normEmail, newToken, sameToken, sendConfirmation, notifyProspect, prospectChanges, DOMAIN, EVENTS, DRY };
