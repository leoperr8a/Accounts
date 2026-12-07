"use strict";
const { send, handler } = require("../lib/http");
module.exports = handler(async (req, res) => send(res, 200, { ok: true }));
