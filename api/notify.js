"use strict";
// Iscrizioni alle notifiche dei prospect.
// Dal sito (serve l'accesso, JSON):
//   GET    /api/notify                    elenco iscritti + stato del servizio
//   POST   /api/notify  {email, prefs}    iscrizione: invia l'email di conferma
//   PUT    /api/notify?e=email {prefs}   cambia le preferenze di un iscritto
//   DELETE /api/notify?e=email            rimuove un iscritto
// Dai link nelle email (pubblici, protetti dal token personale):
//   GET  /api/notify?action=confirm|unsubscribe|prefs&e=…&t=…   pagina con il pulsante (o il modulo preferenze)
//   POST /api/notify?action=confirm|unsubscribe|prefs&e=…&t=…   esegue (anche il "one-click" di Gmail/Outlook)
// Le azioni dai link chiedono un clic su una pagina invece di agire al semplice GET:
// i filtri antivirus delle email aprono i link da soli e non devono iscrivere o disiscrivere nessuno.
const { subscribers } = require("../lib/store");
const { isLoggedIn } = require("../lib/auth");
// Report del venerdì:
//   GET  /api/notify?action=weekly          dal cron di Vercel, con Authorization: Bearer <CRON_SECRET>
//   GET  /api/notify?action=weekly-preview  anteprima (serve l'accesso)
//   POST /api/notify?action=weekly-test     prova alla propria mail Microsoft (serve l'accesso con Microsoft)
const { send, body, handler } = require("../lib/http");
const N = require("../lib/notify");
const W = require("../lib/weekly");
const { session, safeEqual } = require("../lib/auth");

function page(res, code, title, html) {
  res.statusCode = code;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'");
  res.end(`<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#F7F9FC;color:#14263D;display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box}
main{background:#fff;border-radius:14px;padding:28px;max-width:440px}fieldset{border:0;padding:0;margin:0 0 16px}legend{font-weight:600;margin-bottom:6px}
label{display:flex;gap:8px;align-items:center;padding:4px 0}.sub{margin-left:26px}h1{font-size:22px;margin:0 0 10px}p{color:#526477}
button{font:inherit;font-weight:600;border:0;border-radius:999px;padding:12px 20px;background:#2A47C6;color:#fff;cursor:pointer}a{color:#2A47C6}</style></head>
<body><main><h1>${title}</h1>${html}</main></body></html>`);
}
const escH = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Corpo di un modulo HTML (application/x-www-form-urlencoded), su Vercel o in locale.
async function formBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let raw = typeof req.body === "string" ? req.body : "";
  if (req.body === undefined) { for await (const c of req) { raw += c; if (raw.length > 10_000) break; } }
  return Object.fromEntries(new URLSearchParams(raw));
}
// Modulo preferenze per la pagina pubblica: un nome diverso per ogni casella, così funziona con qualsiasi parser.
function prefsForm(sub) {
  const p = N.prefsOf(sub), ck = on => on ? " checked" : "";
  return `<form method="post">
<fieldset><legend>Avvisami quando:</legend>
${N.EVENTS.map(e => `<label><input type="checkbox" name="ev_${e}" value="1"${ck(p.events.includes(e))}> ${escH(N.EVENT_LABELS[e])}</label>${e === "fase" ? `
<div class="sub"><p style="margin:2px 0 4px;font-size:14px">solo quando passa a:</p>${N.FASI.map((f, i) => `<label><input type="checkbox" name="f_${i}" value="1"${ck(p.fasi.includes(f))}> ${escH(f)}</label>`).join("")}</div>` : ""}`).join("\n")}
</fieldset><button type="submit">Salva le preferenze</button></form>`;
}
function prefsFromForm(f) {
  return { events: N.EVENTS.filter(e => f["ev_" + e]), fasi: N.FASI.filter((_, i) => f["f_" + i]) };
}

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
  if (action === "prefs") {
    if (!valid) return page(res, 400, "Link non valido", `<p>Il link non è valido o l'iscrizione è stata annullata. Iscriviti di nuovo dal sito.</p>`);
    let note = "";
    if (req.method === "POST") {
      try {
        const prefs = N.cleanPrefs(prefsFromForm(await formBody(req)));
        const { id, ...d } = sub;
        await subscribers.save(email, { ...d, prefs });
        sub.prefs = prefs;
        note = `<p style="background:#e6f4ec;color:#1e7a4a;padding:10px 12px;border-radius:8px">Preferenze salvate.</p>`;
      } catch (e) { note = `<p style="background:#fbe9e7;color:#b3261e;padding:10px 12px;border-radius:8px">${escH(e.message)}</p>`; }
    }
    return page(res, 200, "Preferenze notifiche", `<p>Per <b>${escH(email)}</b>.</p>${note}${prefsForm(sub)}
<p style="font-size:14px;margin-top:18px">Non vuoi più nessuna email? <a href="?action=unsubscribe&e=${encodeURIComponent(email)}&t=${encodeURIComponent(token)}">Annulla l'iscrizione</a></p>`);
  }
  if (action === "confirm") {
    if (!valid) return page(res, 400, "Link non valido", `<p>Il link non è valido o l'iscrizione è stata annullata. Iscriviti di nuovo dal sito.</p>`);
    if (sub.confirmed) return page(res, 200, "Iscrizione già attiva", `<p><b>${escH(email)}</b> riceve già le notifiche dei prospect.</p>`);
    if (req.method === "POST") {
      const { id, ...d } = sub;
      await subscribers.save(email, { ...d, confirmed: true, confirmedAt: Date.now() });
      return page(res, 200, "Iscrizione confermata", `<p>Da ora <b>${escH(email)}</b> riceve le notifiche per: ${escH(N.describePrefs(sub))}.</p><p>Ogni email contiene i link per cambiare le preferenze o smettere di riceverle.</p>`);
    }
    return page(res, 200, "Conferma l'iscrizione", `<p>Attiva le notifiche sui prospect per <b>${escH(email)}</b>.</p>
<form method="post"><button type="submit">Conferma l'iscrizione</button></form>`);
  }
  return page(res, 400, "Richiesta non valida", "<p>Link incompleto.</p>");
}

module.exports = handler(async (req, res) => {
  const qs = new URL(req.url, "http://x").searchParams;
  const action = qs.get("action") || "";
  if (action === "weekly") {
    const secret = process.env.CRON_SECRET;
    if (!secret) return send(res, 503, { error: "CRON_SECRET non impostato su Vercel." });
    if (!safeEqual(req.headers.authorization || "", "Bearer " + secret)) return send(res, 401, { error: "Non autorizzato." });
    if (!N.enabled()) return send(res, 503, { error: "Invio email non configurato." });
    return send(res, 200, await W.cron(req));
  }
  if (action.startsWith("weekly-")) {
    if (!isLoggedIn(req)) return send(res, 401, { error: "Accesso richiesto." });
    if (action === "weekly-preview" && req.method === "GET") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'");
      return res.end(await W.preview(req));
    }
    if (action === "weekly-test" && req.method === "POST") {
      if (!String(req.headers["content-type"] || "").startsWith("application/json")) return send(res, 415, { error: "Content-Type non valido." });
      if (!N.enabled()) return send(res, 503, { error: "Le notifiche non sono ancora attive: manca la configurazione dell'invio email su Vercel." });
      const s = session(req), to = s && s.u && s.u.e ? String(s.u.e).toLowerCase() : "";
      if (!to) return send(res, 400, { error: "Per ricevere la prova entra con Microsoft: il report va alla tua mail aziendale." });
      N.normEmail(to);
      const r = await W.run(req, { to });
      if (r.failed) return send(res, 502, { error: "Non sono riuscito a inviare il report. Riprova più tardi." });
      return send(res, 200, { ok: true, to });
    }
    return send(res, 405, { error: "Metodo non consentito." });
  }
  if (action) return fromLink(req, res, qs);

  // Da qui in poi: richieste dal sito, con accesso e JSON.
  if (!isLoggedIn(req)) return send(res, 401, { error: "Accesso richiesto." });
  if (req.method !== "GET" && !String(req.headers["content-type"] || "").startsWith("application/json"))
    return send(res, 415, { error: "Content-Type non valido." });

  if (req.method === "GET") {
    const list = (await subscribers.list()).map(s => ({ email: s.id, confirmed: !!s.confirmed, createdAt: s.createdAt, prefs: N.prefsOf(s) }))
      .sort((a, b) => a.email.localeCompare(b.email));
    return send(res, 200, { events: N.EVENTS, labels: N.EVENT_LABELS, fasi: N.FASI, enabled: N.enabled(), dry: N.DRY, domain: N.DOMAIN, missingFrom: !!N.PROVIDER && !N.FROM, provider: N.PROVIDER, from: N.FROM ? N.parseFrom(N.FROM).email : "", subscribers: list });
  }
  if (req.method === "POST") {
    if (!N.enabled()) return send(res, 503, { error: "Le notifiche non sono ancora attive: manca la configurazione dell'invio email su Vercel." });
    const b = await body(req);
    const email = N.normEmail(b.email), prefs = N.cleanPrefs(b.prefs || { events: N.EVENTS, fasi: N.FASI });
    const old = await subscribers.get(email);
    if (old?.confirmed) return send(res, 200, { status: "already" });
    if (old && Date.now() - (old.sentAt || 0) < 2 * 60_000) return send(res, 429, { error: "Email di conferma appena inviata: controlla la posta (anche lo spam) e riprova tra due minuti." });
    const sub = { id: email, token: old?.token || N.newToken(), confirmed: false, createdAt: old?.createdAt || Date.now(), sentAt: Date.now(), prefs };
    const { id, ...d } = sub;
    await subscribers.save(email, d);
    try { await N.sendConfirmation(req, sub); }
    catch (e) { console.error(e); return send(res, 502, { error: "Non sono riuscito a inviare l'email di conferma. Riprova più tardi." }); }
    return send(res, 201, { status: "pending" });
  }
  if (req.method === "PUT") {
    const email = String(qs.get("e") || "").toLowerCase();
    const sub = await subscribers.get(email);
    if (!sub) return send(res, 404, { error: "Indirizzo non iscritto." });
    const prefs = N.cleanPrefs((await body(req)).prefs);
    const { id, ...d } = sub;
    await subscribers.save(email, { ...d, prefs });
    return send(res, 200, { ok: true, prefs });
  }
  if (req.method === "DELETE") {
    const email = String(qs.get("e") || "").toLowerCase();
    if (!(await subscribers.get(email))) return send(res, 404, { error: "Indirizzo non iscritto." });
    await subscribers.remove(email);
    return send(res, 200, { ok: true });
  }
  send(res, 405, { error: "Metodo non consentito." });
}, { auth: false, csrf: false });
