"use strict";
// GET  /api/accounts          elenco
// POST /api/accounts          nuovo account
// PUT  /api/accounts?id=a01   aggiorna (con baseUpdatedAt per non sovrascrivere modifiche altrui)
const crypto = require("node:crypto");
const store = require("../lib/store");
const { send, body, handler } = require("../lib/http");

const QUADS = ["Grow", "Retain", "Adopt", "At Risk"];
const STATI = ["Attivo", "In valutazione", "In pausa", "Chiuso"];
const str = (v, max) => String(v ?? "").trim().slice(0, max);
function clean(b) {
  const d = {
    name: str(b.name, 80), sub: str(b.sub, 60) || "-",
    value: b.value === "Low" ? "Low" : "High", exp: b.exp === "Low" ? "Low" : "High",
    prev: str(b.prev, 40) || "TBD", curr: str(b.curr, 40) || "TBD", future: str(b.future, 40) || "TBD",
    stato: STATI.includes(b.stato) ? b.stato : "Attivo",
    target: QUADS.includes(b.target) ? b.target : "",
    note: str(b.note, 1000),
    forecast: b.forecast === null || b.forecast === undefined || b.forecast === "" ? null : Math.round(Number(b.forecast) * 10) / 10,
  };
  if (d.forecast !== null && !(Number.isFinite(d.forecast) && d.forecast >= 0 && d.forecast < 1e9))
    throw Object.assign(new Error("Il forecast deve essere un numero in k€ non negativo."), { status: 400 });
  if (!d.name) throw Object.assign(new Error("Il nome del cliente è obbligatorio."), { status: 400 });
  return d;
}

module.exports = handler(async (req, res) => {
  if (req.method === "GET") return send(res, 200, { accounts: await store.list() });

  if (req.method === "POST") {
    const d = clean(await body(req));
    const all = await store.list();
    d.n = Math.max(0, ...all.map(a => a.n || 0)) + 1;
    d.updatedAt = Date.now();
    const id = "a" + crypto.randomBytes(6).toString("hex");
    await store.save(id, d);
    return send(res, 201, { id });
  }

  if (req.method === "PUT") {
    const id = new URL(req.url, "http://x").searchParams.get("id") || "";
    if (!/^[\w-]{1,40}$/.test(id)) return send(res, 400, { error: "Id non valido." });
    const old = await store.get(id);
    if (!old) return send(res, 404, { error: "Account non trovato." });
    const b = await body(req);
    if (b.baseUpdatedAt && old.updatedAt && Number(b.baseUpdatedAt) !== old.updatedAt)
      return send(res, 409, { error: "Qualcun altro ha modificato questo account mentre lo stavi modificando. Ho ricaricato i dati: riapri l'account e riprova." });
    const d = clean(b);
    d.n = old.n || null;
    d.updatedAt = Date.now();
    await store.save(id, d);
    return send(res, 200, { ok: true, updatedAt: d.updatedAt });
  }
  send(res, 405, { error: "Metodo non consentito." });
});
