"use strict";
// Chi è collegato. Senza sessione risponde 401 e dice se l'accesso con Microsoft è attivo,
// così la pagina di accesso mostra il pulsante solo quando serve.
const { session } = require("../lib/auth");
const sso = require("../lib/sso");
const { send, handler } = require("../lib/http");
module.exports = handler(async (req, res) => {
  const s = session(req);
  if (!s) return send(res, 401, { error: "Accesso richiesto.", sso: !!sso.config() });
  // Link a risorse esterne che non stanno nel codice (il repository è pubblico): solo a chi ha fatto l'accesso.
  const portal = /^https:\/\/[^\s"<>]+$/.test(process.env.PORTAL_URL || "") ? process.env.PORTAL_URL : "";
  send(res, 200, { ok: true, user: s.u ? { name: s.u.n, email: s.u.e } : null, links: { portal } });
}, { auth: false });
