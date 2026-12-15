"use strict";
// GET /api/budget             { budget: { "2027": 2000, ... } }  budget ricavi annuale in k€
//                             (un budget salvato per quarter, { q: [...] }, vale la somma dei 4)
// PUT /api/budget?year=2027   { v: 2000 }  imposta il budget di un anno
const { budget } = require("../lib/store");
const { cleanBudget, YEAR } = require("../lib/validate");
const { send, body, handler } = require("../lib/http");

module.exports = handler(async (req, res) => {
  if (req.method === "GET") {
    const out = {};
    for (const b of await budget.list()) out[b.id] = b.v ?? (Array.isArray(b.q) ? cleanBudget(b.q) : null);
    return send(res, 200, { budget: out });
  }
  if (req.method === "PUT") {
    const year = new URL(req.url, "http://x").searchParams.get("year") || "";
    if (!YEAR.test(year)) return send(res, 400, { error: "Anno non valido." });
    const b = await body(req);
    const v = cleanBudget(b.v ?? b.q);
    await budget.save(year, { v, updatedAt: Date.now() });
    return send(res, 200, { ok: true, v });
  }
  send(res, 405, { error: "Metodo non consentito." });
});
