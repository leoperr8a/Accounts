"use strict";
const { clearCookie } = require("../lib/auth");
const { send, handler } = require("../lib/http");

module.exports = handler(async (req, res) => {
  send(res, 200, { ok: true }, { "Set-Cookie": clearCookie(req) });
}, { auth: false });
