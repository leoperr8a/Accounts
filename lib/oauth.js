"use strict";
// Accesso di Claude (connettore personalizzato su claude.ai, piano Team) al Portfolio: OAuth 2.1 con PKCE.
// Il sito fa da server di autorizzazione; chi collega Claude entra con il proprio account Microsoft
// (stesso SSO dell'app) e conferma su una pagina "Consenti". Indirizzi (riscritti verso api/sso.js in vercel.json):
//   /.well-known/oauth-protected-resource   metadati della risorsa (/mcp)
//   /.well-known/oauth-authorization-server metadati del server di autorizzazione
//   /oauth/register   registrazione automatica del client (DCR): solo con il ritorno di Claude come redirect
//   /oauth/authorize  accesso Microsoft → pagina "Consenti" → codice a Claude
//   /oauth/token      codice o refresh token → access token (1 ora) + refresh token (ruotato, massimo 90 giorni dall'accesso)
// Access token = valore firmato come il cookie di sessione, con t:"mcp" (lib/auth.js non lo accetta come sessione).
// Codici, client e refresh token stanno nella raccolta portfolio:oauth (solo l'impronta SHA-256 dei segreti).
const crypto = require("node:crypto");
const { seal, unseal } = require("./auth");
const { oauth } = require("./store");

const REDIRECTS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
const AT_MIN = 60, RT_DAYS = 30, MAX_DAYS = 90, CODE_MIN = 5;
const SCOPE = "portfolio";
const hash = s => crypto.createHash("sha256").update(String(s)).digest("base64url");
const rnd = n => crypto.randomBytes(n).toString("base64url");
const str = (v, max) => String(v ?? "").trim().slice(0, max);
const bad = (error, description, status = 400) => Object.assign(new Error(description), { oauth: error, status });

function origin(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${local && !process.env.VERCEL ? "http" : "https"}://${host}`;
}
const resourceMeta = o => ({ resource: `${o}/mcp`, authorization_servers: [o], scopes_supported: [SCOPE], bearer_methods_supported: ["header"], resource_name: "Techstar Portfolio" });
const serverMeta = o => ({
  issuer: o, authorization_endpoint: `${o}/oauth/authorize`, token_endpoint: `${o}/oauth/token`, registration_endpoint: `${o}/oauth/register`,
  response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"], scopes_supported: [SCOPE, "offline_access"],
});

// Registrazione dinamica: si accettano solo i ritorni di Claude, così nessun altro sito può farsi dare un codice.
async function register(b) {
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
  if (!uris.length || uris.some(u => !REDIRECTS.includes(u))) throw bad("invalid_redirect_uri", "Sono ammessi solo i ritorni di Claude (claude.ai).");
  const id = "c_" + rnd(18), now = Date.now();
  const c = { kind: "client", redirect_uris: uris, name: str(b.client_name, 80) || "Claude", createdAt: now };
  await oauth.save(id, c);
  return { client_id: id, client_id_issued_at: Math.floor(now / 1000), client_name: c.name, redirect_uris: uris,
    token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
}

// Controlla la richiesta di /oauth/authorize. Se client o redirect non tornano si mostra un errore (mai un redirect).
async function checkAuthorize(q) {
  const cid = str(q.get("client_id"), 80), ru = str(q.get("redirect_uri"), 300);
  const c = cid.startsWith("c_") ? await oauth.get(cid) : null;
  if (!c || c.kind !== "client") throw bad("invalid_client", "Client sconosciuto: ricollega il connettore da Claude.");
  if (!ru || !c.redirect_uris.includes(ru)) throw bad("invalid_request", "Indirizzo di ritorno non valido.");
  const back = { ru, st: str(q.get("state"), 500) };
  if (q.get("response_type") !== "code") return { error: "unsupported_response_type", ...back };
  const cc = str(q.get("code_challenge"), 200);
  if (!cc || q.get("code_challenge_method") !== "S256") return { error: "invalid_request", ...back };
  return { cid, ru, st: back.st, cc, cn: c.name };
}
const redirectWith = (ru, params) => { const u = new URL(ru); for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v); return u.toString(); };

async function issueCode(p, u) {
  const code = rnd(32);
  await oauth.save("a_" + hash(code), { kind: "code", cid: p.cid, ru: p.ru, cc: p.cc, u, auth: Date.now(), exp: Date.now() + CODE_MIN * 60_000 });
  return code;
}
async function issueTokens(u, cid, auth) {
  const now = Date.now(), rt = rnd(32);
  await oauth.save("r_" + hash(rt), { kind: "refresh", u, cid, auth, exp: Math.min(now + RT_DAYS * 86400_000, auth + MAX_DAYS * 86400_000) });
  return { access_token: seal({ t: "mcp", u, cid, exp: now + AT_MIN * 60_000 }), token_type: "Bearer", expires_in: AT_MIN * 60, refresh_token: rt, scope: SCOPE };
}
async function token(f) {
  const cid = str(f.client_id, 80);
  if (f.grant_type === "authorization_code") {
    const key = "a_" + hash(str(f.code, 200)), c = await oauth.get(key);
    if (c) await oauth.remove(key); // un codice vale una volta sola
    if (!c || c.kind !== "code" || c.exp < Date.now()) throw bad("invalid_grant", "Codice non valido o scaduto.");
    if (c.cid !== cid || c.ru !== str(f.redirect_uri, 300)) throw bad("invalid_grant", "Client o indirizzo di ritorno diversi.");
    if (!f.code_verifier || hash(f.code_verifier) !== c.cc) throw bad("invalid_grant", "Verifica PKCE non riuscita.");
    return issueTokens(c.u, c.cid, c.auth);
  }
  if (f.grant_type === "refresh_token") {
    const key = "r_" + hash(str(f.refresh_token, 200)), r = await oauth.get(key);
    if (r) await oauth.remove(key); // rotazione: il vecchio non vale più
    if (!r || r.kind !== "refresh" || r.exp < Date.now() || (cid && r.cid !== cid)) throw bad("invalid_grant", "Refresh token non valido o scaduto.");
    return issueTokens(r.u, r.cid, r.auth);
  }
  throw bad("unsupported_grant_type", "Tipo di richiesta non supportato.");
}
// Chi chiama /mcp: { u: { n, e }, cid } oppure null.
function bearer(req) {
  const m = String(req.headers.authorization || "").match(/^Bearer\s+(\S+)$/i);
  const o = m ? unseal(m[1]) : null;
  return o && o.t === "mcp" && o.u && o.u.e ? o : null;
}

module.exports = { origin, resourceMeta, serverMeta, register, checkAuthorize, redirectWith, issueCode, token, bearer, REDIRECTS, AT_MIN };
