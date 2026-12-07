# Techstar · Account Portfolio Review

Il sito che prima era l'artifact "Techstar Account Portfolio" (matrice Value Realization × Expansion Potential), con in più:

- **accesso con utente e password**: le password sono salvate cifrate (scrypt), le sessioni durano 7 giorni, dopo 10 tentativi sbagliati l'accesso si blocca per 15 minuti;
- **database interno** (SQLite, file `data/portfolio.db`) con account e **storico di ogni modifica** (chi, quando, cosa è cambiato);
- **ruoli**: `admin` (gestisce utenti e account), `editor` (modifica gli account), `viewer` (sola lettura);
- avviso se due persone modificano lo stesso account insieme, invece di sovrascrivere;
- la pagina si aggiorna da sola ogni 15 secondi con le modifiche degli altri.

Al primo avvio il database viene creato con i 13 account e lo storico copiati dall'artifact (`data/seed.json`).

## Requisiti

Node.js **22.5 o successivo**. Nessuna dipendenza da installare: niente `npm install`.

## Avvio

```bash
ADMIN_USER=leo ADMIN_PASSWORD='una-password-lunga' npm start
# poi apri http://localhost:3000
```

`ADMIN_USER` e `ADMIN_PASSWORD` servono solo al primo avvio, per creare il primo amministratore.
Se non imposti `ADMIN_PASSWORD`, il server ne genera una e la stampa nel terminale.

Gli altri utenti si creano dal sito (link **Utenti**, solo per gli admin) oppure dal terminale:

```bash
npm run user -- mattia 'password-iniziale' editor "Mattia V."
```

Lo stesso comando, su un utente esistente, reimposta la password.

## Variabili d'ambiente

| Variabile | Default | Uso |
|---|---|---|
| `PORT` | `3000` | porta HTTP |
| `DATA_DIR` | `./data` | cartella del database |
| `ADMIN_USER` / `ADMIN_PASSWORD` / `ADMIN_NAME` | `admin` / generata / `Amministratore` | primo amministratore |
| `COOKIE_SECURE` | vuoto | metti `1` quando il sito è servito in HTTPS |

## Pubblicazione online

Serve un server che esegua Node (GitHub Pages non va bene: ospita solo pagine statiche, senza login né database).
Con Docker:

```bash
docker build -t portfolio .
docker run -d -p 3000:3000 -v portfolio-data:/data \
  -e ADMIN_USER=leo -e ADMIN_PASSWORD='una-password-lunga' -e COOKIE_SECURE=1 portfolio
```

Va bene anche un servizio come Render, Railway o Fly.io, purché abbia un **disco persistente** montato su `DATA_DIR`:
senza disco persistente il database si azzera a ogni riavvio.
Pubblicalo sempre dietro HTTPS: altrimenti le password passano in chiaro.

**Backup**: basta copiare `data/portfolio.db` (a server fermo, oppure con `sqlite3 portfolio.db ".backup copia.db"`).

## Struttura

```
server.js          server HTTP, API, login, database
public/            pagina (index.html, style.css, app.js)
scripts/user.js    crea o aggiorna utenti da terminale
data/seed.json     dati iniziali importati dall'artifact
```
