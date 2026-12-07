"use strict";
const { checkLogin, makeCookie } = require("../lib/auth");
const { send, body, handler } = require("../lib/http");

module.exports = handler(async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "Metodo non consentito." });
  const b = await body(req);
  if (!checkLogin(b.username, b.password)) {
    await new Promise(r => setTimeout(r, 800)); // rallenta i tentativi a raffica
    return send(res, 401, { error: "Utente o password non corretti." });
  }
  send(res, 200, { ok: true }, { "Set-Cookie": makeCookie(req) });
}, { auth: false });
