"use strict";
// Accesso con Microsoft. Un solo indirizzo, che è anche l'URI di reindirizzamento da registrare in Entra ID:
//   GET /api/sso                 → manda alla pagina di accesso Microsoft
//   GET /api/sso?code=…&state=…  → ritorno da Microsoft: controlla, apre la sessione e torna all'app
// Gli errori tornano alla pagina di accesso come /?sso=<codice> (annullato, scaduto, dominio, errore, spento).
const { makeCookie, seal, unseal, readCookie } = require("../lib/auth");
const sso = require("../lib/sso");
const { handler } = require("../lib/http");

const TX_MIN = 10;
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

module.exports = handler(async (req, res) => {
  const cfg = sso.config();
  const q = new URL(req.url, "http://x").searchParams;
  if (!cfg) return go(res, "/?sso=spento");
  const redirectUri = `${origin(req)}/api/sso`;

  if (!q.has("code") && !q.has("error")) {
    const tx = sso.newTx();
    return go(res, sso.authorizeUrl(cfg, redirectUri, tx), [txCookie(req, seal({ ...tx, exp: Date.now() + TX_MIN * 60_000 }), TX_MIN * 60)]);
  }

  const clear = txCookie(req, "", 0);
  const tx = unseal(readCookie(req, "sso_tx"));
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
