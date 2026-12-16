"use strict";
// Menzioni della persona collegata con Microsoft (vedi lib/mentions.js).
// GET  /api/mentions                → { sso, items: [...più recenti], unread, people: [{ name, tag, online }] }
// POST /api/mentions { ids: [...] } → segna lette quelle menzioni; { all: true } → tutte
// GET/POST/PUT/DELETE /api/mentions?r=att… → attività (vedi lib/activities.js)
// Con l'utente condiviso: nessuna menzione e nessun elenco (non può taggare).
const { session } = require("../lib/auth");
const { mentionsFor } = require("../lib/store");
const { people } = require("../lib/mentions");
const { send, body, handler } = require("../lib/http");
const { att } = require("../lib/activities");
const ONLINE = 120_000;

module.exports = handler(async (req, res) => {
  // Attività delle schede (lib/activities.js): qui perché sul piano Vercel ci stanno al massimo 12 funzioni in api/.
  if (new URL(req.url, "http://x").searchParams.get("r") === "att") return att(req, res);
  const s = session(req), me = s.u && s.u.e ? String(s.u.e).toLowerCase() : "";
  if (!me) return send(res, 200, { sso: false, items: [], unread: 0, people: [] });
  const box = mentionsFor(me);
  if (req.method === "POST") {
    const b = await body(req), ids = new Set(Array.isArray(b.ids) ? b.ids.map(String) : []);
    for (const m of await box.list()) if (!m.read && (b.all || ids.has(m.id))) { const { id, ...d } = m; await box.save(id, { ...d, read: true }); }
    return send(res, 200, { ok: true });
  }
  if (req.method !== "GET") return send(res, 405, { error: "Metodo non consentito." });
  const items = (await box.list()).sort((a, b) => b.t - a.t).slice(0, 30)
    .map(m => ({ id: m.id, by: m.by, kind: m.kind, iid: m.iid, name: m.name, text: m.text, t: m.t, read: !!m.read }));
  const now = Date.now();
  const ppl = (await people()).filter(p => p.email !== me)
    .map(p => ({ name: p.name, tag: p.tag, online: now - p.t < ONLINE })).sort((a, b) => a.name.localeCompare(b.name));
  send(res, 200, { sso: true, items, unread: items.filter(m => !m.read).length, people: ppl });
});
