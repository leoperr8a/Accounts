"use strict";
// Accesso con Microsoft. Un solo indirizzo, che è anche l'URI di reindirizzamento da registrare in Entra ID:
//   GET /api/sso                 → manda alla pagina di accesso Microsoft
//   GET /api/sso?code=…&state=…  → ritorno da Microsoft: controlla, apre la sessione e torna all'app
// Gli errori tornano alla pagina di accesso come /?sso=<codice> (annullato, scaduto, dominio, errore, spento).
//
// Qui passa anche il connettore Claude (lib/oauth.js, lib/mcp.js), per non superare le 12 funzioni di Vercel:
// vercel.json riscrive /mcp, /.well-known/oauth-*, /oauth/* verso /api/sso?r=…
// /oauth/authorize passa sempre dall'accesso Microsoft (il cookie dell'app è SameSite=Strict e non arriva
// da claude.ai); al ritorno, invece di aprire la sessione, mostra la pagina "Consenti a Claude".
const { makeCookie, seal, unseal, readCookie } = require("../lib/auth");
const sso = require("../lib/sso");
const O = require("../lib/oauth");
const mcp = require("../lib/mcp");
const { handler, send } = require("../lib/http");

const TX_MIN = 10, CONSENT_MIN = 10;
function origin(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${local && !process.env.VERCEL ? "http" : "https"}://${host}`;
}
function txCookie(req, value, maxAge) {
  const secure = req.headers["x-forwarded-proto"] === "https" || process.env.VERCEL ? "; Secure" : "";
  // Lax (non Strict): il ritorno da Microsoft è una navigazione da un altro sito e deve portarsi il cookie.
  return `sso_tx=${value}; Path=/api/sso; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
function go(res, url, cookies = []) {
  res.statusCode = 302;
  res.setHeader("Location", url);
  res.setHeader("Cache-Control", "no-store");
  if (cookies.length) res.setHeader("Set-Cookie", cookies);
  res.end();
}

// ---- Connettore Claude ----
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function page(res, status, title, inner, cookies = []) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  // form-action: Chrome lo applica anche al redirect verso Claude dopo il "Consenti".
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; form-action 'self' https://claude.ai https://claude.com; frame-ancestors 'none'; base-uri 'none'");
  if (cookies.length) res.setHeader("Set-Cookie", cookies);
  // Stessi caratteri, colori e pulsanti della pagina di accesso dell'app (public/style.css).
  res.end(`<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/techstar-mark.svg" type="image/svg+xml">
<link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600&family=Plus+Jakarta+Sans:wght@800&display=swap" rel="stylesheet">
<style>:root{color-scheme:light dark;--bg:light-dark(#F7F9FC,#0b1430);--ink:light-dark(#14263D,#E9F0F7);--mut:light-dark(#526477,#9FB3C8);--rule:light-dark(#DCE5EF,#22324d);--teal:light-dark(#2A47C6,#9AAEF2);--soft:light-dark(#fff,#0f1a2e)}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:var(--bg);color:var(--ink);font:16px/1.5 "Hanken Grotesk",system-ui,sans-serif}
main{width:min(400px,100%)}.logo{display:block;width:200px;height:auto;margin:0 0 28px}
h1{font:800 30px/1.1 "Plus Jakarta Sans","Hanken Grotesk",system-ui,sans-serif;letter-spacing:-.03em;margin:0 0 14px;text-wrap:balance}p{margin:8px 0;color:var(--mut)}
.who{background:var(--soft);border:1px solid var(--rule);border-radius:8px;padding:10px 14px;margin:18px 0}.who strong{color:var(--ink);font-weight:600}.who .small{color:var(--mut)}
ul{margin:6px 0 4px;padding-left:20px}li{margin:3px 0}.small{font-size:14px}.row{display:flex;gap:10px;margin-top:24px}
button{flex:1;font:inherit;font-weight:600;min-height:44px;padding:0 18px;border-radius:999px;cursor:pointer;border:1px solid var(--rule);background:var(--soft);color:var(--ink)}
button.ok{background:var(--teal);border-color:var(--teal);color:light-dark(#fff,#0b1430)}</style></head>
<body><main><img class="logo" src="/techstar-logo.svg" alt="Techstar" width="1210" height="164">${inner}</main></body></html>`);
}
const errorPage = (res, msg, cookies) => page(res, 400, "Connettore Claude", `<h1>Collegamento non riuscito</h1><p>${esc(msg)}</p><p class="small">Chiudi questa finestra e riprova da Claude: Impostazioni → Connettori → Techstar Portfolio → Connetti.</p>`, cookies);

function consentPage(res, p, cookies) {
  page(res, 200, "Consenti a Claude", `<h1>Consenti a Claude l'accesso al Portfolio</h1>
<div class="who"><strong>${esc(p.u.n || p.u.e)}</strong><br><span class="small">${esc(p.u.e)}</span></div>
<p>Claude${p.cn && p.cn !== "Claude" ? ` (${esc(p.cn)})` : ""} potrà, a tuo nome:</p>
<ul><li>leggere e cercare clienti, contratti, prospect e lead</li><li>leggere attività, Da fare e referenti</li><li>registrare attività e Da fare, aggiungere o aggiornare referenti</li><li>creare lead e prospect, aggiornarne fase e dati, aggiornare i dati dei clienti</li></ul>
<p class="sub">Niente si può cancellare. Ogni modifica è firmata "via Claude" e resta nelle Modifiche della scheda.</p>
<p class="small">Ogni operazione la chiedi tu in chat. L'accesso dura finché resti collegato (al massimo 90 giorni, poi ricolleghi); puoi toglierlo da Claude in qualsiasi momento.</p>
<form method="post" action="/api/sso?r=consent"><input type="hidden" name="p" value="${esc(seal(p))}">
<div class="row"><button name="ok" value="0">Annulla</button><button class="ok" name="ok" value="1">Consenti</button></div></form>`, cookies);
}

// Corpo della richiesta: su Vercel arriva già letto in req.body (JSON o form), in locale va letto dallo stream.
async function readBody(req) {
  let v;
  try { v = req.body; } catch { return { bad: true }; } // Vercel: JSON non valido
  if (v === undefined) {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 100_000) return { bad: true }; chunks.push(c); }
    v = Buffer.concat(chunks).toString("utf8");
  }
  if (Buffer.isBuffer(v)) v = v.toString("utf8");
  if (typeof v !== "string") return { value: v || {} };
  const ct = String(req.headers["content-type"] || "");
  if (ct.startsWith("application/x-www-form-urlencoded")) return { value: Object.fromEntries(new URLSearchParams(v)) };
  try { return { value: v ? JSON.parse(v) : {} }; } catch { return { bad: true }; }
}
const oauthErr = (res, e) => send(res, e.status || 400, { error: e.oauth || "invalid_request", error_description: e.message });

async function connector(r, req, res, cfg) {
  const o = O.origin(req);
  if (r === "prm") return send(res, 200, O.resourceMeta(o), { "Access-Control-Allow-Origin": "*" });
  if (r === "asm") return send(res, 200, O.serverMeta(o), { "Access-Control-Allow-Origin": "*" });
  if (r === "mcp") { const b = req.method === "POST" ? await readBody(req) : {}; return mcp.handle(req, res, b.bad ? undefined : b.value); }
  if (r === "register" || r === "token") {
    if (req.method !== "POST") return send(res, 405, { error: "invalid_request", error_description: "Usa POST." });
    const b = await readBody(req);
    if (b.bad) return send(res, 400, { error: "invalid_request", error_description: "Corpo non valido." });
    try { return r === "register" ? send(res, 201, await O.register(b.value)) : send(res, 200, await O.token(b.value), { Pragma: "no-cache" }); }
    catch (e) { if (!e.oauth) throw e; return oauthErr(res, e); }
  }
  if (r === "authorize") {
    if (!cfg) return errorPage(res, "L'accesso con Microsoft non è attivo su questo sito.");
    let a;
    try { a = await O.checkAuthorize(new URL(req.url, "http://x").searchParams); }
    catch (e) { if (!e.oauth) throw e; return errorPage(res, e.message); }
    if (a.error) return go(res, O.redirectWith(a.ru, { error: a.error, state: a.st }));
    const tx = sso.newTx(), oa = { cid: a.cid, ru: a.ru, st: a.st, cc: a.cc, cn: a.cn };
    return go(res, sso.authorizeUrl(cfg, `${origin(req)}/api/sso`, tx), [txCookie(req, seal({ ...tx, t: "tx", oa, exp: Date.now() + TX_MIN * 60_000 }), TX_MIN * 60)]);
  }
  if (r === "consent") {
    if (req.method !== "POST") return errorPage(res, "Richiesta non valida.");
    const og = req.headers.origin;
    if (og && og !== "null" && og !== origin(req) && og !== o) return errorPage(res, "Richiesta non valida.");
    const b = await readBody(req), p = b.value && unseal(b.value.p);
    if (!p || p.t !== "consent" || !p.u) return errorPage(res, "La pagina è scaduta.");
    if (b.value.ok !== "1") return go(res, O.redirectWith(p.ru, { error: "access_denied", state: p.st }));
    const code = await O.issueCode(p, p.u);
    console.log("Connettore Claude collegato:", p.u.e);
    return go(res, O.redirectWith(p.ru, { code, state: p.st }));
  }
  return send(res, 404, { error: "Non trovato." });
}
// Ritorno da Microsoft per il connettore: pagina "Consenti" oppure errore verso Claude.
async function connectorReturn(req, res, cfg, q, tx, clear, redirectUri) {
  const oa = tx.oa;
  if (q.has("error")) return go(res, O.redirectWith(oa.ru, { error: "access_denied", state: oa.st }), [clear]);
  try {
    const user = await sso.verify(cfg, await sso.redeem(cfg, redirectUri, q.get("code"), tx), tx);
    consentPage(res, { t: "consent", ...oa, u: { n: user.name, e: user.email }, exp: Date.now() + CONSENT_MIN * 60_000 }, [clear]);
  } catch (e) {
    console.error("SSO Microsoft (connettore):", e.message);
    errorPage(res, e.code === "dominio" ? "Serve un account Microsoft Techstar." : "Accesso Microsoft non riuscito.", [clear]);
  }
}

const app = handler(async (req, res) => {
  const cfg = sso.config();
  const q = new URL(req.url, "http://x").searchParams;
  if (!cfg) return go(res, "/?sso=spento");
  const redirectUri = `${origin(req)}/api/sso`;

  if (!q.has("code") && !q.has("error")) {
    const tx = sso.newTx();
    return go(res, sso.authorizeUrl(cfg, redirectUri, tx), [txCookie(req, seal({ ...tx, t: "tx", exp: Date.now() + TX_MIN * 60_000 }), TX_MIN * 60)]);
  }

  const clear = txCookie(req, "", 0);
  const tx = unseal(readCookie(req, "sso_tx"));
  if (tx && tx.oa && q.get("state") === tx.state) return connectorReturn(req, res, cfg, q, tx, clear, redirectUri);
  if (q.has("error")) {
    const e = q.get("error");
    if (e !== "access_denied") console.error("SSO Microsoft:", e, String(q.get("error_description") || "").split("\n")[0]);
    return go(res, `/?sso=${e === "access_denied" ? "annullato" : "errore"}`, [clear]);
  }
  if (!tx || !q.get("state") || q.get("state") !== tx.state) return go(res, "/?sso=scaduto", [clear]);
  try {
    const user = await sso.verify(cfg, await sso.redeem(cfg, redirectUri, q.get("code"), tx), tx);
    go(res, "/", [clear, makeCookie(req, user)]);
  } catch (e) {
    console.error("SSO Microsoft:", e.message);
    go(res, `/?sso=${e.code || "errore"}`, [clear]);
  }
}, { auth: false });

// Le richieste del connettore non passano dal controllo CSRF dell'app (token e form non sono JSON).
const conn = handler((req, res) => connector(new URL(req.url, "http://x").searchParams.get("r"), req, res, sso.config()), { auth: false, csrf: false });
module.exports = (req, res) => new URL(req.url, "http://x").searchParams.has("r") ? conn(req, res) : app(req, res);
