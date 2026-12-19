"use strict";
// Archivio su Upstash Redis (aggiunto da Vercel → Storage / Marketplace).
// Ogni raccolta è un hash Redis: un campo per elemento, con il suo stato più recente.
//   portfolio:accounts   clienti
//   portfolio:leads      lead (da qualificare)
//   portfolio:prospects  prospect (lead qualificati)
//   portfolio:budget     budget ricavi per anno (chiave = anno, valore { v } in k€; i vecchi { q: 4 quarter } valgono la somma)
// Senza Redis configurato, in locale si usa la memoria del processo (si perde al riavvio).
const SEED = require("./seed.json");

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(cmd) {
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("Redis: " + (j.error || r.status));
  return j.result;
}

function ensureConfigured() {
  if (!(URL_ && TOKEN) && process.env.VERCEL)
    throw Object.assign(new Error("Archivio dati non configurato: collega Upstash Redis al progetto su Vercel."), { status: 500 });
}

function backendFor(key) {
  if (URL_ && TOKEN) return {
    async all() { const r = await redis(["HGETALL", key]); const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; },
    async get(id) { return redis(["HGET", key, id]); },
    async set(...pairs) { await redis(["HSET", key, ...pairs]); },
    async del(id) { await redis(["HDEL", key, id]); },
    async flagged() { return !!(await redis(["EXISTS", key + ":seeded"])); },
    async flag() { await redis(["SET", key + ":seeded", "1"]); },
  };
  const mem = new Map();
  let seeded = false;
  return {
    async del(id) { mem.delete(id); },
    async flagged() { return seeded; },
    async flag() { seeded = true; },
    async all() { return Object.fromEntries(mem); },
    async get(id) { return mem.get(id) ?? null; },
    async set(...pairs) { for (let i = 0; i < pairs.length; i += 2) mem.set(pairs[i], pairs[i + 1]); },
  };
}

// seed: elementi da caricare al primo avvio, se la raccolta è vuota.
// Dopo il caricamento (o la prima eliminazione) si segna "<chiave>:seeded", così se un giorno
// tutti gli elementi vengono eliminati i dati iniziali non ricompaiono.
function collection(key, seed) {
  const b = backendFor(key);
  return {
    async list() {
      ensureConfigured();
      let raw = await b.all();
      if (!Object.keys(raw).length && seed && seed.length && !(await b.flagged())) {
        await b.set(...seed.flatMap(({ id, ...d }) => [id, JSON.stringify(d)]));
        await b.flag();
        raw = await b.all();
      }
      return Object.entries(raw).map(([id, j]) => ({ id, ...JSON.parse(j) }));
    },
    async get(id) { ensureConfigured(); const j = await b.get(id); return j ? { id, ...JSON.parse(j) } : null; },
    async save(id, data) { ensureConfigured(); await b.set(id, JSON.stringify(data)); },
    // più elementi in un solo comando (import): [[id, data], ...]
    async saveMany(items) { ensureConfigured(); if (items.length) await b.set(...items.flatMap(([id, d]) => [id, JSON.stringify(d)])); },
    async remove(id) { ensureConfigured(); await b.flag(); await b.del(id); },
  };
}

// Menzioni (@nome nelle note): una raccolta per destinatario, portfolio:mentions:<mail>.
const mentionBoxes = new Map();
function mentionsFor(email) {
  const k = "portfolio:mentions:" + String(email).toLowerCase();
  if (!mentionBoxes.has(k)) mentionBoxes.set(k, collection(k, null));
  return mentionBoxes.get(k);
}

module.exports = {
  mentionsFor,
  accounts: collection("portfolio:accounts", SEED),
  prospects: collection("portfolio:prospects", null),
  leads: collection("portfolio:leads", null),
  subscribers: collection("portfolio:subscribers", null), // chiave = email
  online: collection("portfolio:online", null), // chiave = mail SSO, valore { n: nome, t: ultimo passaggio }
  activities: collection("portfolio:activities", null), // attività di lead, prospect e clienti (lib/activities.js)
  weekly: collection("portfolio:weekly", null), // report del venerdì: chiave = data (Roma), valore { open, weighted, late, sentAt, sent }
  oauth: collection("portfolio:oauth", null), // connettore Claude (lib/oauth.js): client, codici e refresh token (solo impronte)
  budget: collection("portfolio:budget", [{ id: "2027", v: 2000 }]),
};
