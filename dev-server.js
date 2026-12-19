"use strict";
// Server per provare il sito in locale senza Vercel: node dev-server.js
// Usa APP_USER/APP_PASSWORD dall'ambiente; senza Redis i dati restano in memoria.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const routes = { "/api/login": require("./api/login"), "/api/logout": require("./api/logout"), "/api/me": require("./api/me"), "/api/sso": require("./api/sso"), "/api/accounts": require("./api/accounts"), "/api/prospects": require("./api/prospects"), "/api/leads": require("./api/leads"), "/api/notify": require("./api/notify"), "/api/budget": require("./api/budget"), "/api/backup": require("./api/backup"), "/api/online": require("./api/online"), "/api/mentions": require("./api/mentions") };
const REWRITES = require("./vercel.json").rewrites.map(r => [new RegExp("^" + r.source.replace(/\(\.\*\)/g, ".*") + "$"), new URL(r.destination, "http://x").searchParams.get("r")]);
const PUB = path.join(__dirname, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
http.createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  // Come i "rewrites" di vercel.json (connettore Claude).
  const rw = REWRITES.find(([re]) => re.test(p));
  if (rw) { const u = new URL(req.url, "http://x"); u.searchParams.set("r", rw[1]); req.url = "/api/sso" + u.search; return routes["/api/sso"](req, res); }
  if (routes[p]) return routes[p](req, res);
  const file = path.normalize(path.join(PUB, p === "/" ? "index.html" : p));
  if (!file.startsWith(PUB + path.sep)) { res.statusCode = 403; return res.end(); }
  fs.readFile(file, (e, b) => { if (e) { res.statusCode = 404; return res.end("Non trovato"); } res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream"); res.end(b); });
}).listen(process.env.PORT || 3000, () => console.log("http://localhost:" + (process.env.PORT || 3000)));
