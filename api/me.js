"use strict";
// Chi è collegato. Senza sessione risponde 401 e dice se l'accesso con Microsoft è attivo,
// così la pagina di accesso mostra il pulsante solo quando serve.
const { session } = require("../lib/auth");
const sso = require("../lib/sso");
const { send, handler } = require("../lib/http");
module.exports = handler(async (req, res) => {
  const s = session(req);
  if (!s) return send(res, 401, { error: "Accesso richiesto.", sso: !!sso.config() });
  send(res, 200, { ok: true, user: s.u ? { name: s.u.n, email: s.u.e } : null });
}, { auth: false });
