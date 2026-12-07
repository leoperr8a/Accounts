// Techstar Account Portfolio — server senza dipendenze esterne (Node >= 22.5).
// Login con utente e password, sessioni in cookie HttpOnly, dati e storico in SQLite.
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "portfolio.db");
const SESSION_DAYS = 7;
const SECURE_COOKIE = process.env.COOKIE_SECURE === "1";

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  pass TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','editor','viewer')),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts(
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS log(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  acc TEXT NOT NULL,
  msg TEXT NOT NULL,
  at INTEGER NOT NULL,
  by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS log_acc ON log(acc, at);
`);

// ---------- password ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}
function checkPassword(pw, stored) {
  const [, s, k] = String(stored).split("$");
  if (!s || !k) return false;
  const key = crypto.scryptSync(pw, Buffer.from(s, "hex"), 64);
  const ref = Buffer.from(k, "hex");
  return ref.length === key.length && crypto.timingSafeEqual(ref, key);
}

// ---------- primo avvio ----------
function seed() {
  const nUsers = db.prepare("SELECT COUNT(*) c FROM users").get().c;
  if (!nUsers) {
    const u = process.env.ADMIN_USER || "admin";
    let p = process.env.ADMIN_PASSWORD;
    if (!p) {
      p = crypto.randomBytes(9).toString("base64url");
      console.log(`\n*** Creato utente amministratore "${u}" con password: ${p}\n*** Cambiala dopo il primo accesso.\n`);
    }
    db.prepare("INSERT INTO users(username,name,pass,role,created_at) VALUES(?,?,?,?,?)")
      .run(u, process.env.ADMIN_NAME || "Amministratore", hashPassword(p), "admin", Date.now());
  }
  const nAcc = db.prepare("SELECT COUNT(*) c FROM accounts").get().c;
  const seedFile = path.join(__dirname, "data", "seed.json");
  if (!nAcc && fs.existsSync(seedFile)) {
    const s = JSON.parse(fs.readFileSync(seedFile, "utf8"));
    const insA = db.prepare("INSERT INTO accounts(id,data,updated_at,updated_by) VALUES(?,?,?,?)");
    const insL = db.prepare("INSERT INTO log(acc,msg,at,by) VALUES(?,?,?,?)");
    db.exec("BEGIN");
    for (const a of s.accounts || []) {
      const { id, updatedAt, ...d } = a;
      insA.run(id, JSON.stringify(d), updatedAt || Date.now(), "import");
    }
    for (const l of s.log || []) insL.run(l.acc, l.msg, l.at, "Import dall'artifact");
    db.exec("COMMIT");
    console.log(`Importati ${(s.accounts || []).length} account e ${(s.log || []).length} voci di storico.`);
  }
}
seed();

// ---------- utilità HTTP ----------
function send(res, code, body, headers = {}) {
  const isObj = typeof body === "object" && !Buffer.isBuffer(body);
  res.writeHead(code, {
    "Content-Type": isObj ? "application/json; charset=utf-8" : "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => { size += c.length; if (size > 100_000) { reject(new Error("too_large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { reject(new Error("bad_json")); } });
    req.on("error", reject);
  });
}
function cookies(req) {
  const out = {};
  for (const p of String(req.headers.cookie || "").split(";")) {
    const i = p.indexOf("="); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  }
  return out;
}
function sessionCookie(token, maxAge) {
  return `sid=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${SECURE_COOKIE ? "; Secure" : ""}`;
}
function currentUser(req) {
  const t = cookies(req).sid;
  if (!t) return null;
  const row = db.prepare(`SELECT u.id,u.username,u.name,u.role,s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?`).get(t);
  if (!row || row.expires < Date.now()) { if (row) db.prepare("DELETE FROM sessions WHERE token=?").run(t); return null; }
  return { id: row.id, username: row.username, name: row.name, role: row.role, token: t };
}

// Tentativi di login: massimo 10 errori per IP ogni 15 minuti.
const fails = new Map();
function tooMany(ip) {
  const f = fails.get(ip); if (!f) return false;
  if (Date.now() - f.first > 15 * 60_000) { fails.delete(ip); return false; }
  return f.n >= 10;
}
function noteFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > 15 * 60_000) fails.set(ip, { n: 1, first: Date.now() }); else f.n++;
}

// ---------- validazione account ----------
const QUADS = { Grow: ["High", "High"], Retain: ["High", "Low"], Adopt: ["Low", "High"], "At Risk": ["Low", "Low"] };
const STATI = ["Attivo", "In valutazione", "In pausa", "Chiuso"];
const str = (v, max) => String(v ?? "").trim().slice(0, max);
function cleanAccount(b) {
  const d = {
    name: str(b.name, 80), sub: str(b.sub, 60) || "-",
    value: b.value === "Low" ? "Low" : "High", exp: b.exp === "Low" ? "Low" : "High",
    prev: str(b.prev, 40) || "TBD", curr: str(b.curr, 40) || "TBD", future: str(b.future, 40) || "TBD",
    stato: STATI.includes(b.stato) ? b.stato : "Attivo",
    target: Object.keys(QUADS).includes(b.target) ? b.target : "",
    note: str(b.note, 1000),
  };
  if (!d.name) throw Object.assign(new Error("Il nome del cliente è obbligatorio."), { status: 400 });
  return d;
}
const quadOf = a => Object.keys(QUADS).find(k => QUADS[k][0] === a.value && QUADS[k][1] === a.exp) || "-";
function diff(old, d) {
  const ch = [];
  if (old.name !== d.name) ch.push(`rinominato da "${old.name}" a "${d.name}"`);
  if (quadOf(old) !== quadOf(d)) ch.push(`quadrante ${quadOf(old)} → ${quadOf(d)}`);
  for (const [f, l] of [["sub", "sub contractor"], ["prev", "previous owner"], ["curr", "current owner"], ["future", "future owner"], ["stato", "stato"]])
    if ((old[f] || "") !== d[f]) ch.push(`${l} ${old[f] || "-"} → ${d[f]}`);
  if ((old.target || "") !== d.target) ch.push(`target ${old.target || "Da definire"} → ${d.target || "Da definire"}`);
  if ((old.note || "") !== d.note) ch.push("note aggiornate");
  return ch;
}
const rowToAccount = r => ({ id: r.id, ...JSON.parse(r.data), updatedAt: r.updated_at, updatedBy: r.updated_by });

// ---------- API ----------
async function api(req, res, url) {
  const p = url.pathname, m = req.method;

  if (p === "/api/login" && m === "POST") {
    const ip = req.socket.remoteAddress || "";
    if (tooMany(ip)) return send(res, 429, { error: "Troppi tentativi. Riprova tra qualche minuto." });
    const b = await readJson(req);
    const u = db.prepare("SELECT * FROM users WHERE username=?").get(str(b.username, 60));
    if (!u || !checkPassword(String(b.password || ""), u.pass)) { noteFail(ip); return send(res, 401, { error: "Utente o password non corretti." }); }
    fails.delete(ip);
    const token = crypto.randomBytes(32).toString("hex");
    db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
    db.prepare("INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)").run(token, u.id, Date.now() + SESSION_DAYS * 86400_000);
    return send(res, 200, { user: { username: u.username, name: u.name, role: u.role } }, { "Set-Cookie": sessionCookie(token, SESSION_DAYS * 86400) });
  }

  const me = currentUser(req);
  if (!me) return send(res, 401, { error: "Accesso richiesto." });
  // Protezione CSRF: le richieste che modificano dati devono arrivare dalla nostra pagina (fetch con header JSON).
  if (m !== "GET" && !String(req.headers["content-type"] || "").startsWith("application/json"))
    return send(res, 415, { error: "Content-Type non valido." });
  const canEdit = me.role === "admin" || me.role === "editor";
  const isAdmin = me.role === "admin";

  if (p === "/api/logout" && m === "POST") {
    db.prepare("DELETE FROM sessions WHERE token=?").run(me.token);
    return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie("", 0) });
  }
  if (p === "/api/me" && m === "GET") return send(res, 200, { user: { username: me.username, name: me.name, role: me.role } });

  if (p === "/api/password" && m === "POST") {
    const b = await readJson(req);
    const u = db.prepare("SELECT pass FROM users WHERE id=?").get(me.id);
    if (!checkPassword(String(b.current || ""), u.pass)) return send(res, 400, { error: "La password attuale non è corretta." });
    if (String(b.next || "").length < 8) return send(res, 400, { error: "La nuova password deve avere almeno 8 caratteri." });
    db.prepare("UPDATE users SET pass=? WHERE id=?").run(hashPassword(b.next), me.id);
    db.prepare("DELETE FROM sessions WHERE user_id=? AND token<>?").run(me.id, me.token);
    return send(res, 200, { ok: true });
  }

  if (p === "/api/accounts" && m === "GET") {
    const rows = db.prepare("SELECT * FROM accounts").all().map(rowToAccount);
    return send(res, 200, { accounts: rows });
  }
  if (p === "/api/accounts" && m === "POST") {
    if (!canEdit) return send(res, 403, { error: "Hai accesso in sola lettura." });
    const d = cleanAccount(await readJson(req));
    const id = "a" + crypto.randomBytes(6).toString("hex");
    db.exec("BEGIN");
    d.n = (db.prepare("SELECT MAX(json_extract(data,'$.n')) m FROM accounts").get().m || 0) + 1;
    db.prepare("INSERT INTO accounts(id,data,updated_at,updated_by) VALUES(?,?,?,?)").run(id, JSON.stringify(d), Date.now(), me.name);
    db.prepare("INSERT INTO log(acc,msg,at,by) VALUES(?,?,?,?)").run(id, `account creato (${quadOf(d)}, future owner ${d.future})`, Date.now(), me.name);
    db.exec("COMMIT");
    return send(res, 201, { id });
  }
  const am = p.match(/^\/api\/accounts\/([\w-]+)(\/log)?$/);
  if (am) {
    const row = db.prepare("SELECT * FROM accounts WHERE id=?").get(am[1]);
    if (!row) return send(res, 404, { error: "Account non trovato." });
    if (am[2] && m === "GET") {
      return send(res, 200, { log: db.prepare("SELECT msg,at,by FROM log WHERE acc=? ORDER BY at DESC LIMIT 100").all(am[1]) });
    }
    if (!am[2] && m === "PUT") {
      if (!canEdit) return send(res, 403, { error: "Hai accesso in sola lettura." });
      const b = await readJson(req);
      // Controllo concorrenza: se qualcun altro ha salvato nel frattempo, si avvisa invece di sovrascrivere.
      if (b.baseUpdatedAt && Number(b.baseUpdatedAt) !== row.updated_at)
        return send(res, 409, { error: `L'account è stato modificato da ${row.updated_by || "un altro utente"} mentre lo stavi modificando. Ricarica e riprova.` });
      const old = JSON.parse(row.data), d = cleanAccount(b);
      d.n = old.n || null;
      const ch = diff(old, d);
      if (!ch.length) return send(res, 200, { ok: true, unchanged: true });
      db.exec("BEGIN");
      db.prepare("UPDATE accounts SET data=?,updated_at=?,updated_by=? WHERE id=?").run(JSON.stringify(d), Date.now(), me.name, am[1]);
      db.prepare("INSERT INTO log(acc,msg,at,by) VALUES(?,?,?,?)").run(am[1], ch.join("; "), Date.now(), me.name);
      db.exec("COMMIT");
      return send(res, 200, { ok: true });
    }
  }

  // ----- gestione utenti (solo admin) -----
  if (p === "/api/users" && m === "GET") {
    if (!isAdmin) return send(res, 403, { error: "Solo per amministratori." });
    return send(res, 200, { users: db.prepare("SELECT id,username,name,role,created_at FROM users ORDER BY username").all() });
  }
  if (p === "/api/users" && m === "POST") {
    if (!isAdmin) return send(res, 403, { error: "Solo per amministratori." });
    const b = await readJson(req);
    const username = str(b.username, 40), name = str(b.name, 60) || username, role = ["admin", "editor", "viewer"].includes(b.role) ? b.role : "editor";
    if (!/^[\w.@-]{2,40}$/.test(username)) return send(res, 400, { error: "Nome utente non valido (lettere, numeri, . _ - @)." });
    if (String(b.password || "").length < 8) return send(res, 400, { error: "La password deve avere almeno 8 caratteri." });
    try { db.prepare("INSERT INTO users(username,name,pass,role,created_at) VALUES(?,?,?,?,?)").run(username, name, hashPassword(b.password), role, Date.now()); }
    catch { return send(res, 409, { error: "Esiste già un utente con questo nome." }); }
    return send(res, 201, { ok: true });
  }
  const um = p.match(/^\/api\/users\/(\d+)$/);
  if (um && isAdmin) {
    const id = Number(um[1]);
    const target = db.prepare("SELECT id,role FROM users WHERE id=?").get(id);
    if (!target) return send(res, 404, { error: "Utente non trovato." });
    const admins = db.prepare("SELECT COUNT(*) c FROM users WHERE role='admin'").get().c;
    if (m === "DELETE") {
      if (id === me.id) return send(res, 400, { error: "Non puoi eliminare il tuo utente." });
      db.prepare("DELETE FROM users WHERE id=?").run(id);
      return send(res, 200, { ok: true });
    }
    if (m === "PUT") {
      const b = await readJson(req);
      if (b.role) {
        if (!["admin", "editor", "viewer"].includes(b.role)) return send(res, 400, { error: "Ruolo non valido." });
        if (target.role === "admin" && b.role !== "admin" && admins <= 1) return send(res, 400, { error: "Deve restare almeno un amministratore." });
        db.prepare("UPDATE users SET role=? WHERE id=?").run(b.role, id);
      }
      if (b.password) {
        if (String(b.password).length < 8) return send(res, 400, { error: "La password deve avere almeno 8 caratteri." });
        db.prepare("UPDATE users SET pass=? WHERE id=?").run(hashPassword(b.password), id);
        db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      }
      return send(res, 200, { ok: true });
    }
  }
  return send(res, 404, { error: "Non trovato." });
}

// ---------- file statici ----------
const PUB = path.join(__dirname, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };
function serveStatic(req, res, url) {
  let rel = url.pathname === "/" ? "/index.html" : url.pathname;
  const file = path.normalize(path.join(PUB, rel));
  if (!file.startsWith(PUB + path.sep)) return send(res, 403, "Vietato");
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, "Non trovato");
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "X-Frame-Options": "DENY",
    });
    res.end(buf);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) await api(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch {}
    if (!res.headersSent) send(res, e.status || (e.message === "bad_json" ? 400 : 500), { error: e.status ? e.message : "Errore del server." });
    if (!e.status) console.error(e);
  }
}).listen(PORT, () => console.log(`Account Portfolio in ascolto su http://localhost:${PORT}`));
