"use strict";
// Server per provare il sito in locale senza Vercel: node dev-server.js
// Usa APP_USER/APP_PASSWORD dall'ambiente; senza Redis i dati restano in memoria.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const routes = { "/api/login": require("./api/login"), "/api/logout": require("./api/logout"), "/api/me": require("./api/me"), "/api/sso": require("./api/sso"), "/api/accounts": require("./api/accounts"), "/api/prospects": require("./api/prospects"), "/api/leads": require("./api/leads"), "/api/notify": require("./api/notify"), "/api/budget": require("./api/budget"), "/api/backup": require("./api/backup"), "/api/online": require("./api/online"), "/api/mentions": require("./api/mentions"), "/api/lista": require("./api/lista") };
const PUB = path.join(__dirname, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
http.createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  if (routes[p]) return routes[p](req, res);
  const file = path.normalize(path.join(PUB, p === "/" ? "index.html" : p));
  if (!file.startsWith(PUB + path.sep)) { res.statusCode = 403; return res.end(); }
  fs.readFile(file, (e, b) => { if (e) { res.statusCode = 404; return res.end("Non trovato"); } res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream"); res.end(b); });
}).listen(process.env.PORT || 3000, () => console.log("http://localhost:" + (process.env.PORT || 3000)));
