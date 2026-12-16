"use strict";
// "Online ora": chi è entrato con Microsoft e ha la pagina aperta. La pagina chiama questo indirizzo
// ogni 15 secondi (insieme agli altri dati): per gli utenti Microsoft il server segna l'ora dell'ultimo
// passaggio in portfolio:online (chiave = mail). Online = visto negli ultimi 2 minuti.
// La risposta contiene solo i nomi (niente mail). L'utente condiviso vede l'elenco ma non compare.
const { session } = require("../lib/auth");
const store = require("../lib/store");
const { send, handler } = require("../lib/http");
const WINDOW = 120_000, REFRESH = 30_000;
module.exports = handler(async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "Metodo non consentito." });
  const s = session(req), me = s.u && s.u.e ? String(s.u.e).toLowerCase() : "", now = Date.now();
  const all = await store.online.list();
  const mine = me && all.find(x => x.id === me);
  if (me && (!mine || now - mine.t > REFRESH || mine.n !== s.u.n)) {
    await store.online.save(me, { n: String(s.u.n || me).slice(0, 80), t: now });
    if (mine) mine.t = now; else all.push({ id: me, n: s.u.n || me, t: now });
  }
  const users = all.filter(x => now - x.t < WINDOW)
    .map(x => ({ name: x.n, me: x.id === me, ago: Math.max(0, Math.round((now - x.t) / 1000)) }))
    .sort((a, b) => b.me - a.me || a.name.localeCompare(b.name));
  send(res, 200, { users });
});
