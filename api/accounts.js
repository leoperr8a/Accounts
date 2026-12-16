"use strict";
// GET  /api/accounts          elenco
// POST /api/accounts          nuovo account
// PUT  /api/accounts?id=a01   aggiorna (con baseUpdatedAt per non sovrascrivere modifiche altrui)
// DELETE /api/accounts?id=a01 elimina definitivamente
const crypto = require("node:crypto");
const { accounts } = require("../lib/store");
const { cleanAccount, legacyContracts } = require("../lib/validate");
const { session } = require("../lib/auth");
const { send, body, handler } = require("../lib/http");
const mentions = require("../lib/mentions");
const acts = require("../lib/activities");

async function createAccount(d) {
  const all = await accounts.list();
  d.n = Math.max(0, ...all.map(a => a.n || 0)) + 1;
  d.updatedAt = Date.now();
  const id = "a" + crypto.randomBytes(6).toString("hex");
  await accounts.save(id, d);
  return id;
}

module.exports = handler(async (req, res) => {
  if (req.method === "GET") return send(res, 200, { accounts: await accounts.list() });

  if (req.method === "POST") {
    const d = cleanAccount(await body(req)), id = await createAccount(d);
    await mentions.onSave(req, { kind: "account", id, item: d, before: "", after: d.note });
    return send(res, 201, { id });
  }

  if (req.method === "PUT" || req.method === "DELETE") {
    const id = new URL(req.url, "http://x").searchParams.get("id") || "";
    if (!/^[\w-]{1,40}$/.test(id)) return send(res, 400, { error: "Id non valido." });
    const old = await accounts.get(id);
    if (!old) return send(res, 404, { error: "Account non trovato: forse è già stato eliminato." });
    if (req.method === "DELETE") { await accounts.remove(id); await acts.removeAll("account", id); return send(res, 200, { ok: true }); }
    const b = await body(req);
    if (b.baseUpdatedAt && old.updatedAt && Number(b.baseUpdatedAt) !== old.updatedAt)
      return send(res, 409, { error: "Qualcun altro ha modificato questo account mentre lo stavi modificando. Ho ricaricato i dati: riapri l'account e riprova." });
    const d = cleanAccount(b, old.contacts);
    d.n = old.n || null;
    d.updatedAt = Date.now();
    await accounts.save(id, d);
    await mentions.onSave(req, { kind: "account", id, item: d, before: old.note, after: d.note });
    await acts.logChanges("account", id, { ...old, contracts: legacyContracts(old) }, d, session(req));
    return send(res, 200, { ok: true, updatedAt: d.updatedAt });
  }
  send(res, 405, { error: "Metodo non consentito." });
});
module.exports.createAccount = createAccount;
