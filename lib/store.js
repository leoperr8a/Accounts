"use strict";
// Dove vivono gli account: Upstash Redis (aggiunto da Vercel → Storage / Marketplace).
// Ogni account è un campo dell'hash "portfolio:accounts" con il suo stato più recente.
// Senza Redis configurato, in locale si usa la memoria del processo (si perde al riavvio).
const SEED = require("./seed.json");
const KEY = "portfolio:accounts";

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(cmd) {
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("Redis: " + (j.error || r.status));
  return j.result;
}

const mem = new Map();
const backend = URL_ && TOKEN ? {
  async all() { const r = await redis(["HGETALL", KEY]); const o = {}; for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1]; return o; },
  async get(id) { return redis(["HGET", KEY, id]); },
  async set(id, json) { await redis(["HSET", KEY, id, json]); },
  async seed(entries) { await redis(["HSET", KEY, ...entries.flat()]); },
} : {
  async all() { return Object.fromEntries(mem); },
  async get(id) { return mem.get(id) ?? null; },
  async set(id, json) { mem.set(id, json); },
  async seed(entries) { for (const [k, v] of entries) mem.set(k, v); },
};

function ensureConfigured() {
  if (!(URL_ && TOKEN) && process.env.VERCEL)
    throw Object.assign(new Error("Archivio dati non configurato: collega Upstash Redis al progetto su Vercel."), { status: 500 });
}

async function list() {
  ensureConfigured();
  let raw = await backend.all();
  if (!Object.keys(raw).length) {
    // Primo avvio: carica gli account copiati dall'artifact.
    await backend.seed(SEED.map(({ id, ...d }) => [id, JSON.stringify(d)]));
    raw = await backend.all();
  }
  return Object.entries(raw).map(([id, j]) => ({ id, ...JSON.parse(j) }));
}
async function get(id) { ensureConfigured(); const j = await backend.get(id); return j ? { id, ...JSON.parse(j) } : null; }
async function save(id, data) { ensureConfigured(); await backend.set(id, JSON.stringify(data)); }

module.exports = { list, get, save };
