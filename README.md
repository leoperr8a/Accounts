# Techstar · Account Portfolio Review

La pagina dell'artifact "Techstar Account Portfolio" (matrice Value Realization × Expansion Potential),
pubblicata su **Vercel** con:

- **accesso protetto** da un utente e una password condivisi;
- due viste: **Clienti** (matrice, Forecast ricavi 2027) e **Prospect** (lead qualificati non ancora clienti: fasi, pipeline e pipeline pesata, prossime azioni, conversione in cliente);
- **dati salvati su Upstash Redis**: ogni account e ogni prospect conserva sempre il suo stato più recente, visibile a tutti;
- **notifiche email sui prospect** (creazione, cambio fase, cambio data di chiusura, eliminazione) per chi si iscrive con un indirizzo @techstar.it;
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

## Notifiche email (da attivare una volta)

Le notifiche partono tramite [Resend](https://resend.com) (piano gratuito: 3.000 email al mese).
Finché non è configurato, il pannello 🔔 Notifiche avvisa che il servizio non è attivo e il resto del sito funziona normalmente.

1. Crea un account su resend.com.
2. **Domains → Add Domain**: inserisci `techstar.it` (oppure un sottodominio, es. `notifiche.techstar.it`).
   Resend mostra 2–3 record DNS (TXT per SPF/DKIM, e un MX): vanno aggiunti da chi gestisce i DNS di techstar.it.
   Quando Resend mostra il dominio come *Verified*, si può inviare.
3. **API Keys → Create API Key** con permesso *Sending access*.
4. Su Vercel, **Settings → Environment Variables**:
   - `RESEND_API_KEY` = la chiave appena creata
   - `NOTIFY_FROM` = `Account Portfolio <notifiche@techstar.it>` (l'indirizzo deve essere del dominio verificato)
   - facoltativo: `APP_URL` = l'indirizzo del sito (es. `https://techstar-accounts.vercel.app`), usato nei link delle email; senza, si usa l'indirizzo da cui è stata fatta la modifica.
5. **Redeploy**.

Per una prova prima della verifica del dominio: senza `NOTIFY_FROM` si usa il mittente di prova di Resend
(`onboarding@resend.dev`), che però consegna **solo** all'indirizzo con cui ti sei registrato su Resend.

Come funziona:
- ci si iscrive dal pulsante **🔔 Notifiche** nella tab Prospect; sono ammessi solo indirizzi `@techstar.it` (variabile `NOTIFY_DOMAIN` per cambiarlo);
- arriva un'email di conferma: senza conferma non si ricevono notifiche (così nessuno può iscrivere un collega a sua insaputa);
- ogni notifica contiene il link "Non ricevere più queste notifiche", che funziona senza accedere al sito; Gmail e Outlook mostrano anche il loro pulsante "Annulla iscrizione";
- dal pannello si vede chi è iscritto e si può rimuovere chiunque.

## Prova in locale

Serve Node.js 20 o successivo, senza dipendenze da installare.

```bash
APP_USER=prova APP_PASSWORD=prova npm run dev     # http://localhost:3000
```

Senza le variabili di Redis i dati restano in memoria e si perdono alla chiusura.
Senza `RESEND_API_KEY` le email di notifica vengono stampate nel terminale invece che inviate.
Per lavorare sui dati veri, copia in locale `KV_REST_API_URL` e `KV_REST_API_TOKEN` da Vercel.

## Struttura

```
public/            la pagina (index.html, style.css, app.js)
api/               funzioni Vercel: login, logout, me, accounts, prospects, notify
lib/               accesso (cookie firmato), archivio Redis, controlli sui dati, notifiche email, dati iniziali
dev-server.js      server per la prova in locale
vercel.json        configurazione Vercel
```
