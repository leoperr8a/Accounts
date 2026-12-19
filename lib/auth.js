"use strict";
// Due modi di entrare: accesso unico condiviso (APP_USER, APP_PASSWORD dalle variabili di Vercel)
// oppure account Microsoft Techstar (vedi lib/sso.js). La chiave di firma deriva dalle credenziali
// condivise, che quindi restano obbligatorie anche con l'SSO.
// La sessione è un cookie firmato con HMAC: nessun dato di sessione da salvare. Per l'SSO
// il cookie porta anche nome e mail dell'utente (u), per mostrarli nella pagina.
const crypto = require("node:crypto");

const SESSION_DAYS = 30;

function creds() {
  const user = process.env.APP_USER, pass = process.env.APP_PASSWORD;
  if (!user || !pass) throw Object.assign(new Error("Accesso non configurato: imposta APP_USER e APP_PASSWORD su Vercel."), { status: 500 });
  return { user, pass };
}
// Cambiando la password (o SESSION_SECRET) tutte le sessioni aperte decadono.
function key() {
  const { user, pass } = creds();
  return crypto.createHash("sha256").update(`${user}\n${pass}\n${process.env.SESSION_SECRET || ""}`).digest();
}
const sign = data => crypto.createHmac("sha256", key()).update(data).digest("base64url");
function safeEqual(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

function checkLogin(username, password) {
  const { user, pass } = creds();
  // Utente senza distinzione maiuscole/minuscole, password esatta.
  return safeEqual(String(username || "").trim().toLowerCase(), user.toLowerCase()) & safeEqual(password || "", pass);
}
// user: { name, email } per chi entra con Microsoft; assente per l'accesso condiviso.
function makeCookie(req, user) {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  const data = Buffer.from(JSON.stringify(user ? { exp, u: { n: user.name, e: user.email } } : { exp })).toString("base64url");
  return cookie(req, `${data}.${sign(data)}`, SESSION_DAYS * 86400);
}
function clearCookie(req) { return cookie(req, "", 0); }
function cookie(req, value, maxAge) {
  const secure = req.headers["x-forwarded-proto"] === "https" || process.env.VERCEL ? "; Secure" : "";
  return `sid=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}
function readCookie(req, name) {
  const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : "";
}
// Valore firmato generico: "dati.firma", con scadenza in exp. null se manca, è alterato o è scaduto.
function seal(obj) { const d = Buffer.from(JSON.stringify(obj)).toString("base64url"); return `${d}.${sign(d)}`; }
function unseal(v) {
  const [data, sig] = String(v || "").split(".");
  if (!data || !sig || !safeEqual(sig, sign(data))) return null;
  try { const o = JSON.parse(Buffer.from(data, "base64url").toString()); return o.exp > Date.now() ? o : null; } catch { return null; }
}
// La sessione aperta: { exp, u? } oppure null. I valori firmati con un tipo t (access token del
// connettore Claude, conferme) non valgono come sessione.
function session(req) { const s = unseal(readCookie(req, "sid")); return s && !s.t ? s : null; }
function isLoggedIn(req) { return !!session(req); }

module.exports = { checkLogin, makeCookie, clearCookie, isLoggedIn, session, seal, unseal, readCookie, safeEqual };
