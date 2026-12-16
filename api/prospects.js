"use strict";
// GET  /api/prospects                         elenco
// POST /api/prospects                         nuovo prospect
// PUT  /api/prospects?id=p…                   aggiorna (con baseUpdatedAt)
// DELETE /api/prospects?id=p…                 elimina definitivamente
// POST /api/prospects?id=p…&action=convert    { accountId? } crea il cliente (o aggiunge un contratto al cliente
//                                             accountId) e segna il prospect come Vinto
// POST /api/prospects?action=import           import (es. da HubSpot): { items: [{ ...prospect, replaceId? }] }
//                                             senza replaceId si aggiunge, con replaceId si aggiornano i dati di quel
//                                             prospect (fase e data di creazione restano); niente notifiche, niente cancellazioni
const crypto = require("node:crypto");
const { prospects, accounts } = require("../lib/store");
const { cleanProspect, cleanAccount, legacyContracts, mergeContacts, contactsOf, keepContacts } = require("../lib/validate");
const { createAccount } = require("./accounts");
const { send, body, handler } = require("../lib/http");
const { notifyProspect, prospectChanges } = require("../lib/notify");
const mentions = require("../lib/mentions");
const acts = require("../lib/activities");
const { session } = require("../lib/auth");

// Aggiornando da file: i campi vuoti nel file non cancellano quelli già compilati, e le note si sommano.
const keepFilled = (prev, d) => ({
  ...keepContacts(prev, d),
  prodotti: d.prodotti.length ? d.prodotti : prev.prodotti || [], fonte: prev.fonte || d.fonte,
  valore: d.valore ?? prev.valore ?? null, closeDate: d.closeDate || prev.closeDate || "",
  note: !prev.note ? d.note : !d.note || prev.note.includes(d.note) ? prev.note : `${prev.note} · ${d.note}`.slice(0, 2000),
});
const MAX_IMPORT = 100; // righe per richiesta: la pagina manda i file grandi a blocchi

module.exports = handler(async (req, res) => {
  const qs = new URL(req.url, "http://x").searchParams;
  const id = qs.get("id") || "";
  if (id && !/^[\w-]{1,40}$/.test(id)) return send(res, 400, { error: "Id non valido." });

  if (req.method === "GET") return send(res, 200, { prospects: await prospects.list() });

  if (req.method === "POST" && !id && qs.get("action") === "import") {
    const b = await body(req);
    if (!Array.isArray(b.items) || !b.items.length) return send(res, 400, { error: "Nessuna riga da importare." });
    if (b.items.length > MAX_IMPORT) return send(res, 400, { error: `Al massimo ${MAX_IMPORT} righe per volta.` });
    const now = Date.now(), out = [];
    let added = 0, replaced = 0;
    for (const [i, it] of b.items.entries()) {
      let d;
      try { d = cleanProspect(it); } catch (e) { e.message = `Riga ${i + 1}: ${e.message}`; throw e; }
      const rid = it.replaceId ? String(it.replaceId) : "";
      const old = rid && /^[\w-]{1,40}$/.test(rid) ? await prospects.get(rid) : null;
      if (old) {
        const { id: _, ...prev } = old;
        out.push([rid, { ...prev, ...d, fase: prev.fase, prob: prev.prob ?? null, nextAction: prev.nextAction || "", nextDate: prev.nextDate || "",
          lostReason: prev.lostReason || "", ...keepFilled(prev, d), updatedAt: now }]);
        replaced++;
      } else {
        out.push(["p" + crypto.randomBytes(6).toString("hex"), { ...d, createdAt: now, updatedAt: now }]);
        added++;
      }
    }
    await prospects.saveMany(out);
    return send(res, 201, { added, replaced });
  }

  if (req.method === "POST" && !id) {
    const d = cleanProspect(await body(req));
    d.createdAt = d.updatedAt = Date.now();
    const newId = "p" + crypto.randomBytes(6).toString("hex");
    await prospects.save(newId, d);
    await notifyProspect(req, { type: "create", prospect: d });
    await mentions.onSave(req, { kind: "prospect", id: newId, item: d, before: "", after: d.note });
    await acts.onProspectSave(req, newId, null, d);
    return send(res, 201, { id: newId });
  }

  const old = id ? await prospects.get(id) : null;
  if (id && !old) return send(res, 404, { error: "Prospect non trovato: forse è già stato eliminato." });

  if (req.method === "DELETE" && old) {
    await prospects.remove(id);
    await acts.removeAll("prospect", id);
    await notifyProspect(req, { type: "delete", prospect: old });
    return send(res, 200, { ok: true });
  }

  if (req.method === "PUT" && old) {
    const b = await body(req);
    if (b.baseUpdatedAt && old.updatedAt && Number(b.baseUpdatedAt) !== old.updatedAt)
      return send(res, 409, { error: "Qualcun altro ha modificato questo prospect mentre lo stavi modificando. Ho ricaricato i dati: riaprilo e riprova." });
    const { id: _, ...prev } = old;
    const d = { ...prev, ...cleanProspect(b, prev.contacts), updatedAt: Date.now() };
    await prospects.save(id, d);
    const changes = prospectChanges(old, d);
    if (changes.length) await notifyProspect(req, { type: "update", prospect: d, changes });
    await mentions.onSave(req, { kind: "prospect", id, item: d, before: old.note, after: d.note });
    await acts.logChanges("prospect", id, old, d, session(req));
    if (old.fase !== d.fase) await acts.logSys("prospect", id, `Fase: ${old.fase || "—"} → ${d.fase}`, session(req));
    const ua = await acts.onProspectSave(req, id, old, d);
    return send(res, 200, { ok: true, updatedAt: ua || d.updatedAt });
  }

  if (req.method === "POST" && old && qs.get("action") === "convert") {
    if (old.convertedTo) return send(res, 409, { error: "Questo prospect è già stato convertito in cliente.", accountId: old.convertedTo });
    // Il prospect vinto diventa un contratto: data di chiusura oggi, valore sui ricavi 2027 (anno di budget),
    // da correggere nella scheda se serve. Con accountId si aggiunge a un cliente esistente, altrimenti nuovo cliente.
    const b = await body(req);
    const origin = `Da prospect${old.fonte ? ` (fonte: ${old.fonte})` : ""}${old.contact ? `, referente ${old.contact}${old.role ? ` – ${old.role}` : ""}` : ""}.`;
    const contract = { name: old.name, closeDate: new Date().toISOString().slice(0, 10), rev: old.valore != null ? { "2027": old.valore } : {}, from: id, note: origin };
    let accountId = b.accountId ? String(b.accountId) : "";
    if (accountId) {
      const acc = /^[\w-]{1,40}$/.test(accountId) ? await accounts.get(accountId) : null;
      if (!acc) return send(res, 404, { error: "Cliente non trovato: forse è stato eliminato." });
      const { id: _a, ...rest } = acc;
      const d = cleanAccount({ ...rest, contracts: [...legacyContracts(acc), contract], contacts: mergeContacts(acc.contacts, contactsOf(old)) });
      await accounts.save(accountId, { ...d, n: acc.n || null, updatedAt: Date.now() });
    } else {
      // Nuovo cliente: quadrante iniziale Adopt (valore ancora basso, potenziale alto), da rivedere.
      accountId = await createAccount(cleanAccount({
        name: old.name, sub: "-", value: "Low", exp: "High",
        prev: "TBD", curr: old.owner, future: old.owner, stato: "Attivo",
        contracts: [contract], contacts: contactsOf(old),
        note: [origin, old.note].filter(Boolean).join("\n"),
      }));
    }
    const { id: _, ...prev } = old;
    const won = { ...prev, fase: "Vinto", prob: 100, convertedTo: accountId, convertedAt: Date.now(), updatedAt: Date.now() };
    await prospects.save(id, won);
    const acc = await accounts.get(accountId);
    await acts.logSys("prospect", id, `Convertito in contratto del cliente "${acc ? acc.name : accountId}"`, session(req));
    await acts.logSys("account", accountId, `Nuovo contratto dal prospect "${old.name}"`, session(req));
    const changes = prospectChanges(old, won);
    await notifyProspect(req, { type: "update", prospect: won, changes, note: "Convertito in cliente: ora è nella vista Clienti." });
    return send(res, 201, { accountId });
  }
  send(res, 405, { error: "Metodo non consentito." });
});
