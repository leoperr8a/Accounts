"use strict";
// GET  /api/prospects                         elenco
// POST /api/prospects                         nuovo prospect
// PUT  /api/prospects?id=p…                   aggiorna (con baseUpdatedAt)
// DELETE /api/prospects?id=p…                 elimina definitivamente
// POST /api/prospects?id=p…&action=convert    crea il cliente corrispondente e segna il prospect come Vinto
const crypto = require("node:crypto");
const { prospects } = require("../lib/store");
const { cleanProspect, cleanAccount } = require("../lib/validate");
const { createAccount } = require("./accounts");
const { send, body, handler } = require("../lib/http");
const { notifyProspect, prospectChanges } = require("../lib/notify");

module.exports = handler(async (req, res) => {
  const qs = new URL(req.url, "http://x").searchParams;
  const id = qs.get("id") || "";
  if (id && !/^[\w-]{1,40}$/.test(id)) return send(res, 400, { error: "Id non valido." });

  if (req.method === "GET") return send(res, 200, { prospects: await prospects.list() });

  if (req.method === "POST" && !id) {
    const d = cleanProspect(await body(req));
    d.createdAt = d.updatedAt = Date.now();
    const newId = "p" + crypto.randomBytes(6).toString("hex");
    await prospects.save(newId, d);
    await notifyProspect(req, { type: "create", prospect: d });
    return send(res, 201, { id: newId });
  }

  const old = id ? await prospects.get(id) : null;
  if (id && !old) return send(res, 404, { error: "Prospect non trovato: forse è già stato eliminato." });

  if (req.method === "DELETE" && old) {
    await prospects.remove(id);
    await notifyProspect(req, { type: "delete", prospect: old });
    return send(res, 200, { ok: true });
  }

  if (req.method === "PUT" && old) {
    const b = await body(req);
    if (b.baseUpdatedAt && old.updatedAt && Number(b.baseUpdatedAt) !== old.updatedAt)
      return send(res, 409, { error: "Qualcun altro ha modificato questo prospect mentre lo stavi modificando. Ho ricaricato i dati: riaprilo e riprova." });
    const { id: _, ...prev } = old;
    const d = { ...prev, ...cleanProspect(b), updatedAt: Date.now() };
    await prospects.save(id, d);
    const changes = prospectChanges(old, d);
    if (changes.length) await notifyProspect(req, { type: "update", prospect: d, changes });
    return send(res, 200, { ok: true, updatedAt: d.updatedAt });
  }

  if (req.method === "POST" && old && qs.get("action") === "convert") {
    if (old.convertedTo) return send(res, 409, { error: "Questo prospect è già stato convertito in cliente.", accountId: old.convertedTo });
    // Nuovo cliente: quadrante iniziale Adopt (valore ancora basso, potenziale alto), da rivedere.
    const accountId = await createAccount(cleanAccount({
      name: old.name, sub: "-", value: "Low", exp: "High",
      prev: "TBD", curr: old.owner, future: old.owner, stato: "Attivo",
      forecast: old.valore,
      note: [`Da prospect${old.fonte ? ` (fonte: ${old.fonte})` : ""}${old.contact ? `, referente ${old.contact}${old.role ? ` – ${old.role}` : ""}` : ""}.`, old.note].filter(Boolean).join("\n"),
    }));
    const { id: _, ...prev } = old;
    const won = { ...prev, fase: "Vinto", prob: 100, convertedTo: accountId, convertedAt: Date.now(), updatedAt: Date.now() };
    await prospects.save(id, won);
    const changes = prospectChanges(old, won);
    await notifyProspect(req, { type: "update", prospect: won, changes, note: "Convertito in cliente: ora è nella vista Clienti." });
    return send(res, 201, { accountId });
  }
  send(res, 405, { error: "Metodo non consentito." });
});
