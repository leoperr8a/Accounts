"use strict";
// GET /api/budget             { budget: { "2027": [q1, q2, q3, q4], ... } }  (k€)
// PUT /api/budget?year=2027   { q: [q1, q2, q3, q4] }  imposta il budget di un anno
const { budget } = require("../lib/store");
const { cleanBudget, YEAR } = require("../lib/validate");
const { send, body, handler } = require("../lib/http");

module.exports = handler(async (req, res) => {
  if (req.method === "GET") {
    const out = {};
    for (const b of await budget.list()) out[b.id] = b.q;
    return send(res, 200, { budget: out });
  }
  if (req.method === "PUT") {
    const year = new URL(req.url, "http://x").searchParams.get("year") || "";
    if (!YEAR.test(year)) return send(res, 400, { error: "Anno non valido." });
    const q = cleanBudget((await body(req)).q);
    await budget.save(year, { q, updatedAt: Date.now() });
    return send(res, 200, { ok: true, q });
  }
  send(res, 405, { error: "Metodo non consentito." });
});
