"use strict";
// Iscrizioni alle notifiche dei prospect.
// Dal sito (serve l'accesso, JSON):
//   GET    /api/notify                    elenco iscritti + stato del servizio
//   POST   /api/notify  {email}           iscrizione: invia l'email di conferma
//   DELETE /api/notify?e=email            rimuove un iscritto
// Dai link nelle email (pubblici, protetti dal token personale):
//   GET  /api/notify?action=confirm|unsubscribe&e=…&t=…   pagina con il pulsante di conferma
//   POST /api/notify?action=confirm|unsubscribe&e=…&t=…   esegue (anche il "one-click" di Gmail/Outlook)
// Le azioni dai link chiedono un clic su una pagina invece di agire al semplice GET:
// i filtri antivirus delle email aprono i link da soli e non devono iscrivere o disiscrivere nessuno.
const { subscribers } = require("../lib/store");
const { isLoggedIn } = require("../lib/auth");
const { send, body, handler } = require("../lib/http");
const N = require("../lib/notify");

function page(res, code, title, html) {
  res.statusCode = code;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'");
  res.end(`<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f3f7f7;color:#14161a;display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box}
main{background:#fff;border-radius:14px;padding:28px;max-width:440px}h1{font-size:22px;margin:0 0 10px}p{color:#5d6670}
button{font:inherit;font-weight:600;border:0;border-radius:8px;padding:12px 20px;background:#0b5d63;color:#fff;cursor:pointer}a{color:#0b5d63}</style></head>
<body><main><h1>${title}</h1>${html}</main></body></html>`);
}
const escH = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function fromLink(req, res, qs) {
  const action = qs.get("action"), email = String(qs.get("e") || "").toLowerCase(), token = qs.get("t");
  const sub = email ? await subscribers.get(email) : null;
  const valid = sub && N.sameToken(token, sub.token);
  if (action === "unsubscribe") {
    if (!valid) return page(res, 200, "Non sei iscritto", `<p>L'indirizzo non risulta iscritto alle notifiche: non riceverai altre email.</p>`);
    if (req.method === "POST") {
      await subscribers.remove(email);
      return page(res, 200, "Iscrizione annullata", `<p><b>${escH(email)}</b> non riceverà più le notifiche dei prospect.</p><p>Per iscriverti di nuovo usa il pulsante 🔔 Notifiche nella tab Prospect.</p>`);
    }
    return page(res, 200, "Non ricevere più le notifiche?", `<p>Smetti di inviare a <b>${escH(email)}</b> le notifiche sui prospect.</p>
<form method="post"><button type="submit">Sì, non inviarmi più notifiche</button></form>`);
  }
  if (action === "confirm") {
    if (!valid) return page(res, 400, "Link non valido", `<p>Il link non è valido o l'iscrizione è stata annullata. Iscriviti di nuovo dal sito.</p>`);
    if (sub.confirmed) return page(res, 200, "Iscrizione già attiva", `<p><b>${escH(email)}</b> riceve già le notifiche dei prospect.</p>`);
    if (req.method === "POST") {
      const { id, ...d } = sub;
      await subscribers.save(email, { ...d, confirmed: true, confirmedAt: Date.now() });
      return page(res, 200, "Iscrizione confermata", `<p>Da ora <b>${escH(email)}</b> riceve un'email a ogni nuovo prospect, cambio di fase, cambio della data di chiusura ed eliminazione.</p><p>Ogni email contiene il link per smettere di riceverle.</p>`);
    }
    return page(res, 200, "Conferma l'iscrizione", `<p>Attiva le notifiche sui prospect per <b>${escH(email)}</b>.</p>
<form method="post"><button type="submit">Conferma l'iscrizione</button></form>`);
  }
  return page(res, 400, "Richiesta non valida", "<p>Link incompleto.</p>");
}

module.exports = handler(async (req, res) => {
  const qs = new URL(req.url, "http://x").searchParams;
  if (qs.get("action")) return fromLink(req, res, qs);

  // Da qui in poi: richieste dal sito, con accesso e JSON.
  if (!isLoggedIn(req)) return send(res, 401, { error: "Accesso richiesto." });
  if (req.method !== "GET" && !String(req.headers["content-type"] || "").startsWith("application/json"))
    return send(res, 415, { error: "Content-Type non valido." });

  if (req.method === "GET") {
    const list = (await subscribers.list()).map(s => ({ email: s.id, confirmed: !!s.confirmed, createdAt: s.createdAt }))
      .sort((a, b) => a.email.localeCompare(b.email));
    return send(res, 200, { enabled: N.enabled(), dry: N.DRY, domain: N.DOMAIN, missingFrom: !!N.PROVIDER && !N.FROM, provider: N.PROVIDER, from: N.FROM ? N.parseFrom(N.FROM).email : "", subscribers: list });
  }
  if (req.method === "POST") {
    if (!N.enabled()) return send(res, 503, { error: "Le notifiche non sono ancora attive: manca la configurazione dell'invio email su Vercel." });
    const email = N.normEmail((await body(req)).email);
    const old = await subscribers.get(email);
    if (old?.confirmed) return send(res, 200, { status: "already" });
    if (old && Date.now() - (old.sentAt || 0) < 2 * 60_000) return send(res, 429, { error: "Email di conferma appena inviata: controlla la posta (anche lo spam) e riprova tra due minuti." });
    const sub = { id: email, token: old?.token || N.newToken(), confirmed: false, createdAt: old?.createdAt || Date.now(), sentAt: Date.now(), prefs: { events: N.EVENTS } };
    const { id, ...d } = sub;
    await subscribers.save(email, d);
    try { await N.sendConfirmation(req, sub); }
    catch (e) { console.error(e); return send(res, 502, { error: "Non sono riuscito a inviare l'email di conferma. Riprova più tardi." }); }
    return send(res, 201, { status: "pending" });
  }
  if (req.method === "DELETE") {
    const email = String(qs.get("e") || "").toLowerCase();
    if (!(await subscribers.get(email))) return send(res, 404, { error: "Indirizzo non iscritto." });
    await subscribers.remove(email);
    return send(res, 200, { ok: true });
  }
  send(res, 405, { error: "Metodo non consentito." });
}, { auth: false, csrf: false });
