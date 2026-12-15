"use strict";
// Accesso con account Microsoft Techstar (Microsoft Entra ID, OpenID Connect, codice + PKCE).
// Variabili Vercel: MS_TENANT_ID (ID directory di Techstar), MS_CLIENT_ID (ID applicazione),
// MS_CLIENT_SECRET (segreto client), facoltativa SSO_DOMAINS (domini mail ammessi, separati da virgola;
// predefinito techstar.it). Senza le tre MS_* il pulsante Microsoft non compare e resta solo l'accesso condiviso.
// La guida per configurare Entra ID è in docs/sso-microsoft.md.
const crypto = require("node:crypto");

// Solo per le prove in locale con un finto Microsoft: in produzione non va impostata.
const AUTH = () => (process.env.SSO_AUTHORITY || "https://login.microsoftonline.com").replace(/\/+$/, "");
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function config() {
  const tenant = String(process.env.MS_TENANT_ID || "").trim().toLowerCase();
  const client = String(process.env.MS_CLIENT_ID || "").trim();
  const secret = process.env.MS_CLIENT_SECRET || "";
  // Il tenant deve essere l'ID della directory Techstar: "common" od "organizations" aprirebbero a tutti.
  if (!GUID.test(tenant) || !client || !secret) return null;
  const domains = String(process.env.SSO_DOMAINS || "techstar.it").split(",").map(d => d.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);
  return { tenant, client, secret, domains };
}

const rnd = n => crypto.randomBytes(n).toString("base64url");
const b64json = s => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

function authorizeUrl(cfg, redirectUri, tx) {
  const q = new URLSearchParams({
    client_id: cfg.client, response_type: "code", redirect_uri: redirectUri, response_mode: "query",
    scope: "openid profile email", state: tx.state, nonce: tx.nonce,
    code_challenge: crypto.createHash("sha256").update(tx.verifier).digest("base64url"), code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${AUTH()}/${cfg.tenant}/oauth2/v2.0/authorize?${q}`;
}
const newTx = () => ({ state: rnd(24), nonce: rnd(24), verifier: rnd(48) });

async function redeem(cfg, redirectUri, code, tx) {
  const r = await fetch(`${AUTH()}/${cfg.tenant}/oauth2/v2.0/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.client, client_secret: cfg.secret, grant_type: "authorization_code",
      code, redirect_uri: redirectUri, code_verifier: tx.verifier, scope: "openid profile email",
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.id_token) throw Object.assign(new Error(`Token Microsoft non ottenuto: ${d.error || r.status} ${String(d.error_description || "").split("\n")[0]}`), { code: "errore" });
  return d.id_token;
}

let jwksCache = { at: 0, keys: [] };
async function signingKey(cfg, kid) {
  const find = () => jwksCache.keys.find(k => k.kid === kid);
  if (!find() || Date.now() - jwksCache.at > 3600_000) {
    const r = await fetch(`${AUTH()}/${cfg.tenant}/discovery/v2.0/keys`);
    if (!r.ok) throw Object.assign(new Error("Chiavi Microsoft non disponibili."), { code: "errore" });
    jwksCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const k = find();
  if (!k || k.kty !== "RSA") throw Object.assign(new Error("Chiave di firma sconosciuta."), { code: "errore" });
  return crypto.createPublicKey({ key: { kty: "RSA", n: k.n, e: k.e }, format: "jwk" });
}

// Controlla firma e contenuto dell'id_token e restituisce { name, email }.
async function verify(cfg, idToken, tx) {
  const bad = m => Object.assign(new Error("id_token non valido: " + m), { code: "errore" });
  const [h, p, s] = String(idToken).split(".");
  if (!h || !p || !s) throw bad("formato");
  const head = b64json(h), c = b64json(p);
  if (head.alg !== "RS256") throw bad("algoritmo");
  const ok = crypto.verify("RSA-SHA256", Buffer.from(`${h}.${p}`), await signingKey(cfg, head.kid), Buffer.from(s, "base64url"));
  if (!ok) throw bad("firma");
  const now = Date.now() / 1000, skew = 300;
  if (c.iss !== `${AUTH()}/${cfg.tenant}/v2.0`) throw bad("emittente");
  if (c.aud !== cfg.client) throw bad("destinatario");
  if (String(c.tid || "").toLowerCase() !== cfg.tenant) throw bad("directory");
  if (c.nonce !== tx.nonce) throw bad("nonce");
  if (!(c.exp > now - skew) || (c.nbf && c.nbf > now + skew)) throw bad("scadenza");
  const email = String(c.email || c.preferred_username || c.upn || "").trim().toLowerCase();
  const dom = email.split("@")[1] || "";
  if (!email.includes("@") || !cfg.domains.includes(dom))
    throw Object.assign(new Error(`Account non ammesso: ${email || "(senza mail)"}`), { code: "dominio" });
  const name = String(c.name || email.split("@")[0]).trim().slice(0, 80);
  return { name, email: email.slice(0, 120) };
}

module.exports = { config, authorizeUrl, newTx, redeem, verify };
