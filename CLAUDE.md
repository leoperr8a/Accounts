# Istruzioni per Claude

## Regola di lavoro: solo branch e pull request

- **Mai** fare commit o push direttamente su `main`.
- Per ogni modifica: crea un branch dedicato (es. `claude/<argomento>`), fai lì i commit, apri una **pull request** verso `main`.
- Il merge lo fa sempre una persona del team, dopo aver controllato l'anteprima che Vercel crea per la pull request. Non fare merge e non approvare pull request.
- Ogni push su `main` va subito online in produzione su Vercel: per questo `main` si tocca solo tramite pull request approvate.

## Il progetto

Sito "Account Portfolio Review" di Techstar, pubblicato su Vercel.

- `public/` — la pagina (index.html, style.css, app.js), senza framework; logo `techstar-logo.svg` e icona `techstar-mark.svg` (si adattano da soli al tema scuro).
- `api/` — funzioni serverless Vercel (CommonJS): `login`, `logout`, `me` (chi è collegato; senza sessione dice se l'SSO è attivo), `sso` (accesso con Microsoft: andata e ritorno sullo stesso indirizzo `/api/sso`), `accounts`, `leads` (pipeline non qualificata; `action=import` a blocchi, `action=convert`: lead → prospect), `prospects` (anche `action=convert`: prospect vinto → contratto, in un cliente nuovo o in quello indicato da `{ accountId }`), `notify` (iscrizioni alle notifiche).
- `lib/` — accesso con cookie firmato (`auth.js`; per chi entra con Microsoft il cookie porta anche nome e mail), accesso con Microsoft Entra ID (`sso.js`, OpenID Connect con PKCE, firma dell'id_token verificata; guida per l'IT in `docs/sso-microsoft.md`), archivio su Upstash Redis (`store.js`, hash `portfolio:accounts`, `portfolio:leads` e `portfolio:prospects`), controlli sui dati (`validate.js`), notifiche email via SendGrid, o Resend in alternativa (`notify.js`, iscritti nell'hash `portfolio:subscribers`), dati iniziali (`seed.json`).
- `dev-server.js` — prova in locale: `APP_USER=prova APP_PASSWORD=prova npm run dev`. Senza variabili Redis i dati restano in memoria.
- Nessuna dipendenza npm: usare solo moduli integrati in Node.

## Attenzione

- Il repository è pubblico: mai scrivere nel codice password, token o chiavi. Utente e password stanno nelle variabili Vercel `APP_USER` e `APP_PASSWORD`, la connessione a Redis in `KV_REST_API_URL` / `KV_REST_API_TOKEN`, l'invio email in `SENDGRID_API_KEY` / `NOTIFY_FROM`, l'accesso Microsoft in `MS_TENANT_ID` / `MS_CLIENT_ID` / `MS_CLIENT_SECRET` (facoltativa `SSO_DOMAINS`, predefinito techstar.it; `SSO_AUTHORITY` solo per prove in locale). Senza le `MS_*` resta solo l'accesso condiviso, che per ora resta comunque attivo e obbligatorio (la chiave che firma i cookie deriva da `APP_USER`/`APP_PASSWORD`).
- Ogni campo nuovo va validato anche in `lib/validate.js` (`cleanAccount` / `cleanProspect`), non solo nella pagina.
- Le notifiche non devono mai far fallire un salvataggio, e i link nelle email (conferma, disiscrizione) agiscono solo con un POST: i filtri antivirus aprono i link da soli.
- Pipeline (Prospect) e Ricavi (Clienti: solo contratti firmati) restano separati: non sommarli in un unico totale. Unica eccezione voluta: la "copertura budget" della Dashboard, (ricavi + pipeline pesata) / budget, sempre etichettata come tale.
- Ricavi per anno da contratti firmati: `rev` dell'account (`{ "2026": 120, "2027": 285 }`, k€; nella scheda i campi 2026–2029, `REV_YEARS`), più `closeDate` (data chiusura contratto). I vecchi dati per quarter (`[q1,q2,q3,q4]`) valgono la somma dell'anno (`revY` nella pagina, `cleanRev` sul server); `forecast` resta uguale ai ricavi 2027 per compatibilità.
- Contratti: un cliente ha più contratti firmati in `contracts` (`[{ id, name, closeDate, rev, from, note }]`, `from` = id del prospect di origine). `rev` e `closeDate` dell'account sono derivati dal server (somma per anno, data più recente) e restano per compatibilità. I clienti salvati prima valgono un solo contratto (`legacyContracts` sul server, `contractsOf` nella pagina). Nel tab Clienti l'interruttore Clienti | Contratti mostra le righe dei clienti (contratti apribili sotto) o un contratto per riga; il burn down usa la data di ogni contratto.
- Budget: un valore annuale in k€ per anno (`portfolio:budget`, `{ v }`; i vecchi `{ q }` valgono la somma). La Dashboard mostra il burn down dell'anno: ogni contratto scala i suoi ricavi dell'anno nel mese della sua data di chiusura (chiusure precedenti e senza data a gennaio, successive escluse con avviso), con ritmo ideale anticipato (residuo = budget × (1 − mese/12)²), proiezione con la pipeline pesata (prospect aperti alla chiusura prevista) e linea di oggi.
- Filtri delle tabelle: stato in `st` (Clienti) e `pst` (Prospect) come elenchi di valori (vuoto = nessun filtro; `pst.fase` parte dalle fasi aperte), descritti in `MS`; colonne ordinabili in `SORT`. Non vengono salvati. Su PC, nelle tabelle (Lead, Clienti, Prospect in vista Tabella; classe `.xl` sulla sezione), filtri e ordinamento stanno nei menu delle intestazioni (`hm`, colonna→filtro in `COLF`, contenuto da `msBody`) e i filtri attivi sono pillole nella `.sortbar`; da telefono e nel Kanban i filtri stanno nel pannello `#fp` (dialog, `fpDraw`/`fpIds`, pulsante `[data-fp]`), l'ordinamento in "Ordina per". Una colonna può avere più filtri nel menu (es. Cliente: `["fName","fSub"]`).
- Navigazione: su PC barra laterale fissa (`aside.side`, 288px; ridotta a 72px solo icone con `#sideColl`, stato in `localStorage.sideMini`, classe `#appView.mini`), con il percorso Lead → Prospect → Clienti e Dashboard sotto "Analisi"; il titolo della pagina (`#pageT`, testi in `TITLE`) è il nome della sezione con il percorso `#crumb` sopra. Da telefono (≤600px) la stessa `nav.tabs` diventa la barra in basso e resta `.ubar` con logo ed Esci.
- Lead e prospect usano gli stessi nomi di campo (`name`, `contact`, `role`, `email`, `prodotti`, `owner`, `fonte`, `note`) e le stesse etichette: un campo nuovo comune va aggiunto a entrambi (`cleanLead` / `cleanProspect`) e passato nella conversione.
- Import da HubSpot (stesso pulsante dei lead): un export delle trattative (colonne "Record ID", nome, fase) viene riconosciuto (`hsDetect`) e smistato per fase (`HS_STAGE`): TARGETED/PROSPECTING/LOST → lead Nuovo/In qualificazione/Scartato, QUALIFIED/FORECASTED/PROJECT CONFIRMED → prospect Qualificato/Negoziazione/Vinto (`POST /api/prospects?action=import`). Fonte = HubSpot; il numero "HubSpot #id" nelle Note evita di reimportare la stessa trattativa; nomi uguali o simili a clienti/prospect/lead esistenti vanno confermati riga per riga. `impFix` ridivide gli Excel con tutta la riga in una cella e ripara gli accenti rovinati.
- L'import dei lead non cancella mai: aggiunge, oppure sovrascrive un lead solo se l'utente lo sceglie per quel duplicato.
- Interfaccia e messaggi sono in italiano.
