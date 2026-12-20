"use strict";
// Menzioni nelle note: "@luca.g" in una nota di lead, prospect o cliente avvisa luca.g@techstar.it.
// Al salvataggio si confrontano i tag della nota prima e dopo: solo i tag nuovi generano una menzione
// (salvare di nuovo la stessa nota non rimanda la mail). Solo chi è entrato con Microsoft può taggare.
// Ogni menzione va in portfolio:mentions:<mail del destinatario> (campanella "Menzioni") e per mail,
// con il link che apre la scheda: /#prospect/<id>, /#clienti/<id>, /#lead/<id>.
const crypto = require("node:crypto");
const { session } = require("./auth");
const { online, mentionsFor } = require("./store");
const { sendEmail, baseUrl, esc, enabled, DOMAIN } = require("./notify");

const KEEP = 50;      // menzioni tenute per persona (le più vecchie si cancellano)
const MAX_TAGS = 10;  // destinatari per salvataggio
const KINDS = { prospect: { label: "Prospect", tab: "prospect" }, account: { label: "Cliente", tab: "clienti" }, lead: { label: "Lead", tab: "lead" } };

// Tag nel testo: "@" non preceduto da lettere, cifre o punto (così "mario@azienda.it" non conta).
function tags(text) {
  const out = new Set();
  for (const m of String(text || "").matchAll(/(^|[^\w.@])@([a-z0-9][a-z0-9._-]{0,63})/gi)) {
    const t = m[2].toLowerCase().replace(/[._-]+$/, "");
    if (t) out.add(t);
  }
  return out;
}
// Persone già entrate con Microsoft: { email, name, tag }. Il tag è la parte prima della @ della mail.
async function people() {
  return (await online.list()).map(x => ({ email: x.id, name: x.n || x.id, tag: x.id.split("@")[0], t: x.t || 0 }));
}
// Un tag → indirizzo: prima tra chi è già entrato, altrimenti <tag>@techstar.it (solo tag con il punto, es. mario.bianchi).
function resolve(tag, ppl) {
  const p = ppl.find(x => x.tag === tag);
  return p ? { email: p.email, name: p.name } : { email: `${tag}@${DOMAIN}`, name: "" };
}
// La riga (o il pezzo) della nota con il tag, per la mail e la campanella.
function snippet(text, tag) {
  const s = String(text || ""), i = s.toLowerCase().indexOf("@" + tag);
  const lines = s.split("\n");
  let pos = 0, line = s;
  for (const l of lines) { if (i >= pos && i <= pos + l.length) { line = l; break; } pos += l.length + 1; }
  line = line.trim();
  return line.length > 280 ? line.slice(0, 277) + "…" : line;
}

// Da chiamare dopo il salvataggio. Non fa mai fallire il salvataggio.
async function onSave(req, { kind, id, item, before, after }) {
  try {
    const s = session(req);
    if (!s || !s.u || !s.u.e || !KINDS[kind]) return;
    const me = String(s.u.e).toLowerCase();
    const old = tags(before);
    let fresh = [...tags(after)].filter(t => !old.has(t));
    if (!fresh.length) return;
    const ppl = await people(), K = KINDS[kind], now = Date.now();
    // Chi non è ancora entrato si tagga con nome.cognome (serve il punto): così un "@ma" lasciato a metà non manda mail.
    fresh = fresh.filter(t => ppl.some(p => p.tag === t) || t.includes("."));
    const base = baseUrl(req), url = `${base}/#${K.tab}/${encodeURIComponent(id)}`;
    const seen = new Set();
    for (const tag of fresh.slice(0, MAX_TAGS)) {
      const to = resolve(tag, ppl);
      if (to.email === me || seen.has(to.email)) continue;
      seen.add(to.email);
      const text = snippet(after, tag);
      const rec = { by: s.u.n || me, kind, iid: id, name: item.name || "", text, t: now, read: false };
      const box = mentionsFor(to.email);
      await box.save("m" + now.toString(36) + crypto.randomBytes(3).toString("hex"), rec);
      const all = await box.list();
      if (all.length > KEEP) for (const x of all.sort((a, b) => b.t - a.t).slice(KEEP)) await box.remove(x.id);
      if (enabled()) await mail(to, rec, K, url).catch(e => console.error("Menzione non inviata a", to.email, e.message));
    }
  } catch (e) { console.error("Errore menzioni:", e); }
}

function mail(to, rec, K, url) {
  const where = `${K.label} · ${rec.name}`;
  const hi = esc(rec.text).replace(/(^|[^\w.@])(@[a-z0-9][a-z0-9._-]*)/gi, '$1<b style="color:#2A47C6">$2</b>');
  return sendEmail({
    to: to.email,
    subject: `${rec.by} ti ha menzionato su ${where}`,
    html: `<!DOCTYPE html><html lang="it"><body style="margin:0;background:#F7F9FC;font:15px/1.5 Arial,sans-serif;color:#14263D">
<div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:12px;padding:24px">
<p style="margin:0 0 4px;color:#526477;font-size:13px">Account Portfolio · Menzioni</p>
<h1 style="margin:0 0 14px;font-size:20px;line-height:1.3">${esc(rec.by)} ti ha menzionato su ${esc(where)}</h1>
<div style="border-left:4px solid #2A47C6;background:#E9F0F7;padding:12px 16px;margin:0 0 20px">${hi}</div>
<p style="margin:0"><a href="${url}" style="display:inline-block;background:#2A47C6;color:#fff;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:bold">Apri nel portfolio</a></p></div>
<p style="color:#526477;font-size:12px;margin:14px 4px">Il pulsante apre la scheda con la nota evidenziata (se serve, prima l'accesso con Microsoft). Ricevi questa mail perché un collega ti ha taggato nelle note del Techstar Account Portfolio.</p></div></body></html>`,
    text: `${rec.by} ti ha menzionato su ${where}:\n\n"${rec.text}"\n\nApri nel portfolio: ${url}`,
  });
}

module.exports = { tags, people, resolve, snippet, onSave, KINDS };
