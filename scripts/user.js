// Crea un utente o ne reimposta la password, dal terminale del server.
// Uso: npm run user -- <utente> <password> [admin|editor|viewer] [Nome visualizzato]
"use strict";
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const [username, password, role = "editor", ...nameParts] = process.argv.slice(2);
if (!username || !password || password.length < 8 || !["admin", "editor", "viewer"].includes(role)) {
  console.error("Uso: npm run user -- <utente> <password (min 8)> [admin|editor|viewer] [Nome visualizzato]");
  process.exit(1);
}
const dir = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const db = new DatabaseSync(path.join(dir, "portfolio.db"));
const salt = crypto.randomBytes(16);
const pass = `scrypt$${salt.toString("hex")}$${crypto.scryptSync(password, salt, 64).toString("hex")}`;
const name = nameParts.join(" ") || username;
const ex = db.prepare("SELECT id FROM users WHERE username=?").get(username);
if (ex) {
  db.prepare("UPDATE users SET pass=?, role=? WHERE id=?").run(pass, role, ex.id);
  db.prepare("DELETE FROM sessions WHERE user_id=?").run(ex.id);
  console.log(`Utente "${username}" aggiornato (ruolo ${role}).`);
} else {
  db.prepare("INSERT INTO users(username,name,pass,role,created_at) VALUES(?,?,?,?,?)").run(username, name, pass, role, Date.now());
  console.log(`Utente "${username}" creato (ruolo ${role}).`);
}
