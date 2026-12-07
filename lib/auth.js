"use strict";
// Accesso unico condiviso: utente e password arrivano dalle variabili d'ambiente di Vercel
// (APP_USER, APP_PASSWORD), così non finiscono nel repository pubblico.
// La sessione è un cookie firmato con HMAC: nessun dato di sessione da salvare.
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
function makeCookie(req) {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  const data = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  return cookie(req, `${data}.${sign(data)}`, SESSION_DAYS * 86400);
}
function clearCookie(req) { return cookie(req, "", 0); }
function cookie(req, value, maxAge) {
  const secure = req.headers["x-forwarded-proto"] === "https" || process.env.VERCEL ? "; Secure" : "";
  return `sid=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}
function isLoggedIn(req) {
  const m = String(req.headers.cookie || "").match(/(?:^|;\s*)sid=([^;]+)/);
  if (!m) return false;
  const [data, sig] = m[1].split(".");
  if (!data || !sig || !safeEqual(sig, sign(data))) return false;
  try { return JSON.parse(Buffer.from(data, "base64url").toString()).exp > Date.now(); } catch { return false; }
}

module.exports = { checkLogin, makeCookie, clearCookie, isLoggedIn };
