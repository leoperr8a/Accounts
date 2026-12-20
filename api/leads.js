"use strict";
// Lead: opportunità da qualificare, che possono diventare prospect.
// GET    /api/leads                          elenco
// POST   /api/leads                          nuovo lead
// POST   /api/leads?action=import            import da file: { items: [{ ...lead, replaceId? }] }
//                                            senza replaceId si aggiunge, con replaceId si sovrascrive quel lead
//                                            (stato e data di creazione restano); non si cancella mai niente
// PUT    /api/leads?id=l…                    aggiorna (con baseUpdatedAt)
// DELETE /api/leads?id=l…                    elimina definitivamente
// POST   /api/leads?id=l…&action=convert     crea il prospect (fase Qualificato) e toglie il lead
const crypto = require("node:crypto");
const { leads, prospects } = require("../lib/store");
const { cleanLead, cleanProspect, contactsOf, keepContacts, LEAD_OLD, leadStato } = require("../lib/validate");
const { send, body, handler } = require("../lib/http");
const { notifyProspect } = require("../lib/notify");
const mentions = require("../lib/mentions");
const acts = require("../lib/activities");
const { session } = require("../lib/auth");

// Aggiornando da file: i campi vuoti nel file non cancellano quelli già compilati, e le note si sommano.
const keepFilled = (prev, d) => ({
  ...keepContacts(prev, d),
  prodotti: d.prodotti.length ? d.prodotti : prev.prodotti || [], fonte: prev.fonte || d.fonte,
  note: !prev.note ? d.note : !d.note || prev.note.includes(d.note) ? prev.note : `${prev.note} · ${d.note}`.slice(0, 2000),
});
const newId = p => p + crypto.randomBytes(6).toString("hex");
const MAX_IMPORT = 100; // righe per richiesta: la pagina manda i file grandi a blocchi

module.exports = handler(async (req, res) => {
  const qs = new URL(req.url, "http://x").searchParams;
  const id = qs.get("id") || "", action = qs.get("action") || "";
  if (id && !/^[\w-]{1,40}$/.test(id)) return send(res, 400, { error: "Id non valido." });

  if (req.method === "GET") {
    // Stati di prima del Kanban (Nuovo, In qualificazione, Scartato): si riscrivono una volta sola con i nuovi nomi,
    // senza toccare la data di ultima modifica.
    const all = await leads.list(), fix = all.filter(l => LEAD_OLD[l.stato]);
    if (fix.length) {
      for (const l of fix) l.stato = LEAD_OLD[l.stato];
      await leads.saveMany(fix.map(({ id: lid, ...d }) => [lid, d]));
    }
    return send(res, 200, { leads: all });
  }

  if (req.method === "POST" && !id && action === "import") {
    const b = await body(req);
    if (!Array.isArray(b.items) || !b.items.length) return send(res, 400, { error: "Nessuna riga da importare." });
    if (b.items.length > MAX_IMPORT) return send(res, 400, { error: `Al massimo ${MAX_IMPORT} righe per volta.` });
    const now = Date.now(), out = [];
    let added = 0, replaced = 0;
    for (const [i, it] of b.items.entries()) {
      let d;
      try { d = cleanLead(it); } catch (e) { e.message = `Riga ${i + 1}: ${e.message}`; throw e; }
      const rid = it.replaceId ? String(it.replaceId) : "";
      const old = rid && /^[\w-]{1,40}$/.test(rid) ? await leads.get(rid) : null;
      if (old) {
        const { id: _, ...prev } = old;
        out.push([rid, { ...prev, ...d, stato: prev.stato, lostReason: prev.lostReason || "", ...keepFilled(prev, d), updatedAt: now }]);
        replaced++;
      } else {
        out.push([newId("l"), { ...d, createdAt: now, updatedAt: now, statoAt: now }]);
        added++;
      }
    }
    await leads.saveMany(out);
    return send(res, 201, { added, replaced });
  }

  if (req.method === "POST" && !id) {
    const d = cleanLead(await body(req));
    d.createdAt = d.updatedAt = d.statoAt = Date.now();
    const lid = newId("l");
    await leads.save(lid, d);
    await mentions.onSave(req, { kind: "lead", id: lid, item: d, before: "", after: d.note });
    return send(res, 201, { id: lid, updatedAt: d.updatedAt });
  }

  const old = id ? await leads.get(id) : null;
  if (id && !old) return send(res, 404, { error: "Lead non trovato: forse è già stato eliminato o convertito in prospect." });

  if (req.method === "DELETE" && old) {
    await leads.remove(id);
    await acts.removeAll("lead", id);
    return send(res, 200, { ok: true });
  }

  if (req.method === "PUT" && old) {
    const b = await body(req);
    if (b.baseUpdatedAt && old.updatedAt && Number(b.baseUpdatedAt) !== old.updatedAt)
      return send(res, 409, { error: "Qualcun altro ha modificato questo lead mentre lo stavi modificando. Ho ricaricato i dati: riaprilo e riprova." });
    const { id: _, ...prev } = old;
    const d = { ...prev, ...cleanLead(b, prev.contacts), updatedAt: Date.now() };
    // statoAt: da quando il lead è nello stato attuale (sul Kanban, in rosso dopo 14 giorni)
    if (d.stato !== leadStato(old.stato)) d.statoAt = d.updatedAt;
    await leads.save(id, d);
    await mentions.onSave(req, { kind: "lead", id, item: d, before: old.note, after: d.note });
    await acts.logChanges("lead", id, old, d, session(req));
    return send(res, 200, { ok: true, updatedAt: d.updatedAt });
  }

  if (req.method === "POST" && old && action === "convert") return send(res, 201, { prospectId: await convertLead(req, id, old) });
  send(res, 405, { error: "Metodo non consentito." });
});

// Lead qualificato → prospect (dalla pagina e dal connettore Claude). Stessi campi, stessi nomi: il prospect nasce
// in fase Qualificato con tutto quello che c'era nel lead, che passa al prospect insieme alle sue attività.
async function convertLead(req, id, old) {
  const p = cleanProspect({
    name: old.name, contacts: contactsOf(old), prodotti: old.prodotti,
    owner: old.owner, fonte: old.fonte, fase: "Qualificato", note: old.note,
  });
  p.createdAt = p.updatedAt = Date.now();
  p.fromLead = id;
  const pid = newId("p");
  await prospects.save(pid, p);
  await leads.remove(id);
  await acts.moveAll("lead", id, "prospect", pid);
  await acts.logSys("prospect", pid, `Creato dal lead "${old.name}"${old.fonte ? ` (fonte ${old.fonte})` : ""}`, session(req));
  await acts.syncProspect(pid);
  await notifyProspect(req, { type: "create", prospect: p });
  return pid;
}
module.exports.convertLead = convertLead;
