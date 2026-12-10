# Techstar · Account Portfolio Review

La pagina dell'artifact "Techstar Account Portfolio" (matrice Value Realization × Expansion Potential),
pubblicata su **Vercel** con:

- **accesso protetto** da un utente e una password condivisi;
- due viste: **Clienti** (matrice, Forecast ricavi 2027) e **Prospect** (lead qualificati non ancora clienti: fasi, pipeline e pipeline pesata, prossime azioni, conversione in cliente);
- **dati salvati su Upstash Redis**: ogni account e ogni prospect conserva sempre il suo stato più recente, visibile a tutti;
- avviso se due persone modificano lo stesso account nello stesso momento, invece di sovrascrivere;
- aggiornamento automatico della pagina ogni 15 secondi.

Al primo avvio vengono caricati i 13 account copiati dall'artifact (`lib/seed.json`).

## Messa online (una volta sola)

1. **Vercel → Add New → Project**, importa questo repository da GitHub. Framework preset: *Other*. Nessun build command.
2. **Storage**: nel progetto apri *Storage* (o *Marketplace*) e aggiungi **Upstash Redis** (c'è il piano gratuito), collegandolo al progetto.
   Vercel aggiunge da solo le variabili `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. **Settings → Environment Variables**, aggiungi:
   - `APP_USER` = l'utente di accesso
   - `APP_PASSWORD` = la password di accesso
4. **Deployments → Redeploy**, così il sito legge le nuove variabili.

Da quel momento ogni push su `main` ripubblica il sito.

Utente e password **non** sono scritti nel codice perché il repository è pubblico: stanno solo nelle variabili di Vercel.
Per cambiare la password basta modificare `APP_PASSWORD` e rifare il deploy: chi era collegato dovrà rientrare.
L'accesso resta valido 30 giorni su ogni dispositivo, finché non si preme **Esci**.

## Prova in locale

Serve Node.js 20 o successivo, senza dipendenze da installare.

```bash
APP_USER=prova APP_PASSWORD=prova npm run dev     # http://localhost:3000
```

Senza le variabili di Redis i dati restano in memoria e si perdono alla chiusura.
Per lavorare sui dati veri, copia in locale `KV_REST_API_URL` e `KV_REST_API_TOKEN` da Vercel.

## Struttura

```
public/            la pagina (index.html, style.css, app.js)
api/               funzioni Vercel: login, logout, me, accounts, prospects
lib/               accesso (cookie firmato), archivio Redis, controlli sui dati, dati iniziali
dev-server.js      server per la prova in locale
vercel.json        configurazione Vercel
```
