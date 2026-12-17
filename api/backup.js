"use strict";
// GET /api/backup  → file Excel con tutti i dati (clienti, contratti, prospect, lead, budget, iscritti),
// più un foglio "Dati completi" con ogni elemento in JSON, utile per ricaricare i dati altrove.
// Solo per chi è entrato con Microsoft (non con l'utente condiviso): ogni download resta nei log con nome e mail.
const { session } = require("../lib/auth");
const { accounts, prospects, leads, subscribers, budget, activities } = require("../lib/store");
const { legacyContracts, contactsOf, leadStato } = require("../lib/validate");
const { workbook } = require("../lib/xlsx");
const { send, handler } = require("../lib/http");
const { lista } = require("../lib/lista");

const YEARS = ["2026", "2027", "2028", "2029"];
const day = ms => (ms ? new Date(ms).toISOString().slice(0, 10) : "");
const yr = (rev, y) => { const v = rev && rev[y]; return Array.isArray(v) ? v.reduce((s, x) => s + (Number(x) || 0), 0) : (typeof v === "number" ? v : null); };
const r1 = v => Math.round(v * 10) / 10;

module.exports = handler(async (req, res) => {
  // Lista per Outlook: qui dentro perché il piano Vercel ammette al massimo 12 funzioni in api/.
  if (req.method === "POST" && new URL(req.url, "http://x").searchParams.get("action") === "lista") return lista(req, res);
  if (req.method !== "GET") return send(res, 405, { error: "Metodo non consentito." });
  const s = session(req);
  if (!s || !s.u) return send(res, 403, { error: "Il backup si scarica solo entrando con Microsoft." });

  const [A, P, L, S, B, T] = await Promise.all([accounts.list(), prospects.list(), leads.list(), subscribers.list(), budget.list(), activities.list()]);
  A.sort((x, y) => (x.n || 999) - (y.n || 999) || x.name.localeCompare(y.name, "it"));
  const pName = Object.fromEntries(P.map(p => [p.id, p.name]));
  const now = new Date();

  const sheets = [
    { name: "Info", filter: false, cols: [{ h: "Voce", w: 26 }, { h: "Valore", w: 50 }], rows: [
      ["App", "Techstar Account Portfolio"],
      ["Esportato il", now.toISOString().replace("T", " ").slice(0, 16) + " UTC"],
      ["Da", `${s.u.n || ""} <${s.u.e || ""}>`],
      ["Clienti", A.length], ["Contratti", A.reduce((n, a) => n + legacyContracts(a).length, 0)],
      ["Prospect", P.length], ["Lead", L.length], ["Attività", T.filter(t => t.type !== "chg").length], ["Modifiche registrate", T.filter(t => t.type === "chg").length], ["Contatti", [...A, ...P, ...L].reduce((n, x) => n + contactsOf(x).length, 0)], ["Iscritti alle notifiche", S.length],
      ["Nota", "Valori in k€. Il foglio \"Dati completi\" contiene ogni elemento così com'è salvato (JSON)."],
    ] },
    { name: "Clienti", cols: [{ h: "#", w: 5 }, { h: "Cliente", w: 26 }, { h: "Sub contractor", w: 18 }, { h: "Value Realization", w: 12 }, { h: "Expansion Potential", w: 12 },
      { h: "Quadrante target", w: 14 }, { h: "Previous owner" }, { h: "Current owner" }, { h: "Future owner" }, { h: "Stato", w: 10 }, { h: "Causa chiusura", w: 18 }, { h: "Dettagli causa", w: 22 }, { h: "Firma contratto (ultima)", w: 14 },
      ...YEARS.map(y => ({ h: `Ricavi ${y} (k€)`, w: 12 })), { h: "N. contratti", w: 10 }, { h: "Note", w: 40 }, { h: "Aggiornato il", w: 12 }, { h: "id", w: 14 }],
      rows: A.map(a => [a.n ?? null, a.name, a.sub, a.value, a.exp, a.target || "", a.prev, a.curr, a.future, a.stato, a.lostCause || "", a.lostReason || "", a.closeDate || "",
        ...YEARS.map(y => yr(a.rev, y) ?? (y === "2027" && typeof a.forecast === "number" ? a.forecast : null)), legacyContracts(a).length, a.note || "", day(a.updatedAt), a.id]) },
    { name: "Contratti", cols: [{ h: "Cliente", w: 26 }, { h: "Contratto", w: 30 }, { h: "Firma contratto", w: 14 }, ...YEARS.map(y => ({ h: `Ricavi ${y} (k€)`, w: 12 })),
      { h: "TCV (k€)", w: 10 }, { h: "Da prospect", w: 26 }, { h: "Note", w: 40 }, { h: "id contratto", w: 14 }, { h: "id cliente", w: 14 }],
      rows: A.flatMap(a => legacyContracts(a).map(c => { const v = YEARS.map(y => yr(c.rev, y)); const t = v.filter(x => x != null);
        return [a.name, c.name, c.closeDate || "", ...v, t.length ? r1(t.reduce((s, x) => s + x, 0)) : null, c.from ? (pName[c.from] || c.from) : "", c.note || "", c.id, a.id]; })) },
    { name: "Prospect", cols: [{ h: "Azienda", w: 26 }, { h: "Referente", w: 18 }, { h: "Ruolo", w: 16 }, { h: "Mail referente", w: 24 }, { h: "Prodotti", w: 22 }, { h: "Fase", w: 14 },
      { h: "Owner", w: 12 }, { h: "Fonte", w: 12 }, { h: "Valore stimato (k€)", w: 12 }, { h: "Probabilità % (se impostata)", w: 12 }, { h: "Prossima azione", w: 26 }, { h: "Entro il", w: 12 },
      { h: "Chiusura prevista", w: 12 }, { h: "Causa perso", w: 18 }, { h: "Dettagli causa", w: 22 }, { h: "Convertito in cliente", w: 22 }, { h: "Note", w: 40 }, { h: "Aggiornato il", w: 12 }, { h: "id", w: 14 }],
      rows: P.map(p => [p.name, p.contact, p.role, p.email, (p.prodotti || []).join(", "), p.fase, p.owner, p.fonte, p.valore ?? null, p.prob ?? null, p.nextAction, p.nextDate || "",
        p.closeDate || "", p.lostCause || "", p.lostReason || "", p.convertedTo ? (A.find(a => a.id === p.convertedTo)?.name || p.convertedTo) : "", p.note || "", day(p.updatedAt), p.id]) },
    { name: "Lead", cols: [{ h: "Azienda", w: 26 }, { h: "Referente", w: 18 }, { h: "Ruolo", w: 16 }, { h: "Mail referente", w: 24 }, { h: "Prodotti", w: 22 }, { h: "Owner", w: 12 },
      { h: "Fonte", w: 12 }, { h: "Stato", w: 14 }, { h: "Causa (non interessato)", w: 18 }, { h: "Dettagli causa", w: 22 }, { h: "Note", w: 40 }, { h: "Aggiornato il", w: 12 }, { h: "id", w: 14 }],
      rows: L.map(l => [l.name, l.contact, l.role, l.email, (l.prodotti || []).join(", "), l.owner, l.fonte, leadStato(l.stato), l.lostCause || "", l.lostReason || "", l.note || "", day(l.updatedAt), l.id]) },
    { name: "Contatti", cols: [{ h: "Tipo", w: 10 }, { h: "Azienda", w: 26 }, { h: "Nome", w: 20 }, { h: "Ruolo", w: 16 }, { h: "Mail", w: 26 }, { h: "Telefono", w: 16 },
      { h: "Principale", w: 10 }, { h: "id", w: 14 }],
      rows: [...A.map(x => ["Cliente", x]), ...P.map(x => ["Prospect", x]), ...L.map(x => ["Lead", x])]
        .flatMap(([k, x]) => contactsOf(x).map(c => [k, x.name, c.name, c.role, c.email, c.phone, c.primary ? "sì" : "", x.id])) },
    { name: "Attività", cols: [{ h: "Data", w: 11 }, { h: "Tipo", w: 12 }, { h: "Scheda", w: 10 }, { h: "Azienda", w: 26 }, { h: "Testo", w: 60 }, { h: "Scritta da", w: 18 },
      { h: "Entro il", w: 11 }, { h: "Assegnata a", w: 14 }, { h: "Fatta", w: 8 }, { h: "id", w: 14 }],
      rows: T.filter(t => t.type !== "chg").sort((x, y) => (y.date || "").localeCompare(x.date || "") || y.createdAt - x.createdAt).map(t => {
        const K = { prospect: ["Prospect", P], account: ["Cliente", A], lead: ["Lead", L] }[t.kind] || [t.kind, []];
        return [t.date || "", ({ call: "Chiamata", meet: "Incontro", mail: "Mail", note: "Nota", todo: "Da fare", sys: "Automatico" })[t.type] || t.type, K[0],
          K[1].find(x => x.id === t.ref)?.name || t.ref, t.text || "", t.by ? t.by.n : "", t.due || "", t.assignee || "", t.type === "todo" ? (t.done ? "sì" : "no") : "", t.id];
      }) },
    { name: "Modifiche", cols: [{ h: "Data e ora", w: 16 }, { h: "Scheda", w: 10 }, { h: "Azienda", w: 26 }, { h: "Campo", w: 22 }, { h: "Prima", w: 40 }, { h: "Dopo", w: 40 },
      { h: "Fatta da", w: 18 }, { h: "id", w: 14 }],
      rows: T.filter(t => t.type === "chg").sort((x, y) => y.createdAt - x.createdAt).flatMap(t => {
        const K = { prospect: ["Prospect", P], account: ["Cliente", A], lead: ["Lead", L] }[t.kind] || [t.kind, []];
        const when = new Date(t.createdAt).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
        return (t.changes || []).map(c => [when, K[0], K[1].find(x => x.id === t.ref)?.name || t.ref, c.l, c.a, c.b, t.by ? t.by.n : "", t.id]);
      }) },
    { name: "Budget", cols: [{ h: "Anno", w: 8 }, { h: "Budget ricavi (k€)", w: 16 }],
      rows: B.sort((x, y) => x.id.localeCompare(y.id)).map(b => [b.id, b.v ?? (Array.isArray(b.q) ? b.q.reduce((s, x) => s + (Number(x) || 0), 0) : null)]) },
    // senza il token personale degli iscritti (serve solo ai link nelle email)
    { name: "Iscritti notifiche", cols: [{ h: "Email", w: 30 }, { h: "Confermato", w: 10 }, { h: "Preferenze", w: 50 }, { h: "Iscritto il", w: 12 }],
      rows: S.map(x => [x.id, x.confirmed ? "sì" : "no", JSON.stringify(x.prefs || {}), day(x.createdAt)]) },
    { name: "Dati completi", cols: [{ h: "Raccolta", w: 14 }, { h: "id", w: 16 }, { h: "Dati (JSON)", w: 120 }],
      rows: [...A.map(x => ["clienti", x]), ...P.map(x => ["prospect", x]), ...L.map(x => ["lead", x]), ...B.map(x => ["budget", x]), ...T.map(x => ["attività", x]),
        ...S.map(({ token, ...x }) => ["iscritti", x])].map(([k, { id, ...d }]) => [k, id, JSON.stringify(d)]) },
  ];

  const file = workbook(sheets);
  console.log(`Backup scaricato da ${s.u.e || s.u.n}: ${A.length} clienti, ${P.length} prospect, ${L.length} lead`);
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="techstar-portfolio-backup-${now.toISOString().slice(0, 10)}.xlsx"`);
  res.setHeader("Cache-Control", "no-store");
  res.end(file);
});
