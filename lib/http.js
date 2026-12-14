"use strict";
const { isLoggedIn } = require("./auth");

function send(res, code, body, headers = {}) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}
async function body(req) {
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 100_000) throw Object.assign(new Error("Richiesta troppo grande."), { status: 413 }); chunks.push(c); }
  try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}; }
  catch { throw Object.assign(new Error("JSON non valido."), { status: 400 }); }
}
// Avvolge un handler: gestione errori, accesso obbligatorio, controllo CSRF sulle scritture.
// csrf:false solo per indirizzi pubblici protetti da token (es. link di disiscrizione nelle email).
function handler(fn, { auth = true, csrf = true } = {}) {
  return async (req, res) => {
    try {
      if (csrf && req.method !== "GET" && !String(req.headers["content-type"] || "").startsWith("application/json"))
        return send(res, 415, { error: "Content-Type non valido." });
      if (auth && !isLoggedIn(req)) return send(res, 401, { error: "Accesso richiesto." });
      await fn(req, res);
    } catch (e) {
      if (!e.status) console.error(e);
      if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : "Errore del server." });
    }
  };
}
module.exports = { send, body, handler };
