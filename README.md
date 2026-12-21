# Techstar Portfolio

La pagina dell'artifact "Techstar Account Portfolio" (matrice Value Realization × Expansion Potential),
pubblicata su **Vercel** con:

- **accesso protetto** da un utente e una password condivisi;
- quattro viste: **Lead** (opportunità da qualificare, con import da CSV/Excel e conversione in prospect), **Prospect** (aperta all'accesso: lead qualificati non ancora clienti, fasi, pipeline e pipeline pesata, prossime azioni, conversione in cliente), **Clienti** (matrice, ricavi da contratti firmati per quarter) e **Dashboard** (andamento per quarter rispetto al budget);
- **dati salvati su Upstash Redis**: ogni account e ogni prospect conserva sempre il suo stato più recente, visibile a tutti;
- **notifiche email sui prospect** (creazione, cambio fase, cambio data di chiusura, eliminazione) per chi si iscrive con un indirizzo @techstar.it;
- avviso se due persone modificano lo stesso account nello stesso momento, invece di sovrascrivere;
- aggiornamento automatico della pagina ogni 15 secondi.

Al primo avvio vengono caricati i 13 account copiati dall'artifact (`lib/seed.json`) e il budget 2027 (500 k€ per quarter).

## Lead

- Opportunità ancora da qualificare (es. contatti di un evento). Campi con gli stessi nomi dei Prospect: Azienda, Referente, Ruolo, Mail referente, Prodotto di interesse, Owner, Fonte, Note.
- Stati: Nuovo → In qualificazione → Scartato (con motivo). **Converti in prospect** crea il prospect in fase Qualificato con tutti i dati, lo apre nel tab Prospect e toglie il lead dalla pipeline; agli iscritti alle notifiche arriva l'email "Nuovo prospect".
- Prodotto di interesse: elenco fisso (Training AR/VR, Field Intelligence, Digital Twin, Laboratori Virtuali), più scelte, più eventuali prodotti scritti a mano. Mail referente e Prodotto di interesse ci sono anche nei Prospect.
- Filtri a più valori e ordinamento su ogni colonna; nei menu lunghi c'è una ricerca.
- **Importa CSV / Excel** (.csv, anche salvato da Excel con ; e accenti, oppure .xlsx): riconosce da sola le colonne (Azienda, Referente, Ruolo, Mail, Prodotto/Interesse, Owner/Chi invia, Fonte, Note; si possono correggere) e mette le altre nelle Note. Gli owner vengono riportati al formato dell'app (Mattia Vidiri → Mattia V.).
- L'import aggiunge e basta: non cancella niente. Duplicato = stessa mail, oppure stessa Azienda + Referente se la mail manca. Per i lead già presenti si sceglie "Tieni esistente" o "Sovrascrivi" (anche per tutti); chi è già un prospect non viene importato.

## Filtri e ordinamento (Prospect e Clienti)

- Ogni filtro è un menu a tendina con caselle: se ne spuntano quante si vuole. Dentro lo stesso filtro vale "o", tra filtri diversi vale "e". Senza caselle spuntate il filtro non è attivo ("Tutti").
- Prospect · Fase: di partenza sono spuntate le 4 fasi aperte; scorciatoie "Aperti", "Tutte", "Nessuna".
- Ordinamento: clic sull'intestazione di una colonna → crescente ▲, di nuovo → decrescente ▼, di nuovo → ordine predefinito. Lo stesso con "Ordina per" e il pulsante della direzione (utile da telefono). Le righe senza valore vanno sempre in fondo; quadrante, target, stato e fase seguono il loro ordine logico.
- Il Kanban usa gli stessi filtri (tranne la fase) e, dentro ogni fase, l'ordinamento scelto.
- Filtri e ordinamento non vengono ricordati: ricaricando la pagina si riparte da zero.

## Prospect: vista Kanban (beta)

- Il tab Prospect si apre sempre in vista **Kanban** (anche tornandoci da Clienti o Dashboard); l'interruttore **Tabella | Kanban** passa alla Tabella finché si resta nel tab.
- Si cambia fase **trascinando** la scheda (da telefono: tenere premuto e trascinare; vicino al bordo la bacheca scorre da sola). Da tastiera: ← → spostano la scheda selezionata di una fase.
- Lo spostamento si salva subito e manda l'email "Cambio fase" agli iscritti; "Annulla" per 8 secondi lo riporta indietro (con una seconda email).
- La probabilità non cambia, tranne Vinto (100%) e Perso (0%). Su Perso viene chiesto il motivo, su Vinto viene proposta la conversione in cliente.
- Ricerca, filtri (owner, fonte, scadenze) e ordinamento valgono anche nel Kanban.

## Dashboard

- **Anno**: si sceglie in alto; vale anche per la colonna "Ricavi" del tab Clienti.
- **Ricavi per quarter vs budget**: somma dei ricavi Q1–Q4 da contratti firmati, inseriti nella scheda di ogni cliente (sezione "Ricavi per quarter", un anno alla volta). Le opportunità non ancora firmate stanno nei Prospect. Un cliente che ha solo il vecchio forecast annuale 2027 viene diviso in 4 parti uguali finché non si inseriscono i quarter. La casella "copertura" aggiunge sopra la pipeline pesata.
- **Pipeline pesata per quarter**: valore × probabilità dei prospect aperti (non Vinti né Persi), nel quarter della data di chiusura prevista.
- **Budget**: "Modifica budget" imposta i 4 quarter dell'anno scelto (salvato per anno).
- **Riquadri**: ricavi e % del budget, gap da budget, pipeline pesata, copertura = (ricavi + pipeline pesata) / budget.
- **Avvisi**: prospect aperti senza data di chiusura (non entrano nei grafici) e prospect aperti con la data di chiusura già passata; i link aprono il tab Prospect filtrato.
- Passando sulle barre si vedono i clienti o prospect principali del quarter; cliccando una barra si apre l'elenco completo, da cui si apre la scheda.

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

Le notifiche partono tramite **SendGrid**, il servizio che Techstar usa già per la posta: il dominio techstar.it
è già autorizzato lì, quindi non servono nuovi record DNS. Si usa l'API web di SendGrid (non SMTP), con la stessa chiave.
Finché non è configurato, il pannello 🔔 Notifiche avvisa che il servizio non è attivo e il resto del sito funziona normalmente.

1. Chiedi a chi gestisce SendGrid una **API key dedicata** al sito, con permesso limitato: *Settings → API Keys →
   Create API Key → Restricted Access → Mail Send*. Così, se va revocata, le altre email aziendali non si fermano.
2. Chiedi anche quale **indirizzo mittente** si può usare (es. `notifiche@techstar.it`): deve essere del dominio autorizzato su SendGrid.
3. Su Vercel, **Settings → Environment Variables** (tipo Secret, ambienti Production e Preview):
   - `SENDGRID_API_KEY` = la chiave
   - `NOTIFY_FROM` = `Techstar Portfolio <notifiche@techstar.it>` (con l'indirizzo concordato)
   - facoltativo: `APP_URL` = l'indirizzo del sito (es. `https://techstar-accounts.vercel.app`), usato nei link delle email;
     senza, si usa l'indirizzo da cui è stata fatta la modifica.
   - se c'era `RESEND_API_KEY`, eliminala: non serve più.
4. **Redeploy**.

In alternativa a SendGrid il codice supporta anche Resend (`RESEND_API_KEY`); se ci sono entrambe le chiavi si usa SendGrid.

Come funziona:
- ci si iscrive dal pulsante **🔔 Notifiche** nella tab Prospect, scegliendo gli eventi (nuovo prospect, cambio fase, cambio data di chiusura, eliminazione) e, per il cambio fase, verso quali fasi; sono ammessi solo indirizzi `@techstar.it` (variabile `NOTIFY_DOMAIN` per cambiarlo);
- arriva un'email di conferma: senza conferma non si ricevono notifiche (così nessuno può iscrivere un collega a sua insaputa);
- ogni notifica contiene i link "Gestisci preferenze" e "Non ricevere più queste notifiche", che funziona senza accedere al sito; Gmail e Outlook mostrano anche il loro pulsante "Annulla iscrizione";
- dal pannello si vede chi è iscritto, a cosa, e si possono modificare le preferenze o rimuovere chiunque.

### Report settimanale del venerdì

Ogni venerdì verso le 9 (ora italiana) parte il **report della settimana** agli iscritti che hanno la casella
"Report settimanale" (chi era già iscritto la trova spuntata e può toglierla). Contiene: pipeline aperta e pesata
(con il confronto con il venerdì prima), contratti firmati, prospect e lead che si sono mossi, clienti chiusi,
attività registrate per persona, Da fare e chiusure previste nei prossimi 7 giorni.

Da attivare una volta su Vercel, **Settings → Environment Variables** (tipo Secret, ambiente Production):
- `CRON_SECRET` = una stringa casuale lunga (almeno 32 caratteri; ad esempio generata da un gestore di password).
  Vercel la manda da solo al report programmato: nessun altro può farlo partire.
- consigliato: `APP_URL` = `https://techstar-accounts.vercel.app`, così i link nel report puntano sempre al sito giusto.

Poi **Redeploy**. Gli orari sono in `vercel.json` (`crons`): due orari UTC, 7 e 8, perché l'ora legale sposta l'ora
italiana; parte solo quello che cade alle 9 di Roma e una sola volta al giorno. Nel pannello 🔔 Notifiche ci sono
**Anteprima** (il report che partirebbe adesso) e **Inviami una prova** (alla propria mail, per chi è entrato con Microsoft).

## Link all'Experience Portal

In Risorse, sotto Documenti, c'è "Experience Portal". L'indirizzo si imposta su Vercel nella variabile `PORTAL_URL`
(poi Redeploy): non sta nel codice e lo vede solo chi ha fatto l'accesso. Senza variabile la voce non compare.

## Claude: connettore "Techstar Portfolio" (piano Team)

Con il connettore, Claude su claude.ai (piano Team Techstar) legge e aggiorna il Portfolio dentro una chat:
"com'è messa Zeta Energia?", "cosa ho in scadenza questa settimana?", "pipeline di Luca per fase",
oppure, incollando una mail o gli appunti di una call, "registra l'incontro e metti come prossima azione la proposta entro il 10".
Niente da installare né chiavi API.

- **Lettura**: cerca, scheda, elenco con filtri, Da fare, riepilogo.
- **Scrittura**: registra attività (chiamata, incontro, mail, nota), aggiungi e completa Da fare, aggiungi o aggiorna referenti,
  crea lead e prospect (prima controlla i nomi simili), aggiorna lead (stato, qualifica → prospect), prospect (fase, valore,
  probabilità, chiusura) e clienti (stato, owner, quadrante target).
- **Non si può cancellare niente**: non esiste uno strumento che cancella; i campi lasciati vuoti restano com'erano,
  le note si aggiungono in fondo, i referenti si aggiungono o si aggiornano ma non si tolgono, contratti e ricavi non si toccano.
  Ogni modifica è firmata "Nome · via Claude", va nelle Modifiche della scheda e manda le stesse notifiche e @menzioni della pagina.
- **Prima conferma, poi scrive**: per ogni scrittura Claude mostra prima un'anteprima (cosa cambia, prima → dopo) e scrive
  solo dopo il tuo sì in chat; il Portfolio accetta solo una scrittura identica all'anteprima confermata.

**Una volta sola, chi è Owner del workspace Claude Techstar:**
claude.ai → **Impostazioni dell'organizzazione → Connettori → Aggiungi → Personalizzato → Web**,
nome `Techstar Portfolio`, URL `https://techstar-accounts.vercel.app/mcp`, senza client ID né segreto
(Claude si registra da solo). Nessun cambiamento in Entra ID: l'accesso usa lo stesso indirizzo di ritorno dell'SSO (`/api/sso`).

**Ogni collega, una volta:** claude.ai → Impostazioni → Connettori → Techstar Portfolio → **Connetti** →
accesso Microsoft Techstar → **Consenti**. Poi, in una chat, "+" → Connettori → attiva Techstar Portfolio.
Claude chiede conferma prima di usare il connettore ("Consenti una volta / sempre").

Come funziona: il sito fa da server OAuth 2.1 (PKCE, registrazione automatica solo per i ritorni di claude.ai)
e da server MCP su `/mcp` (`lib/oauth.js`, `lib/mcp.js`, passano da `api/sso.js` per il limite di 12 funzioni).
Claude riceve un token di 1 ora che si rinnova da solo fino a 90 giorni dall'accesso; vale solo per `/mcp`, non per
il sito. Per togliere l'accesso a tutti subito basta cambiare `SESSION_SECRET` su Vercel (chiude anche le sessioni del sito).
Consigliato `APP_URL` = `https://techstar-accounts.vercel.app`.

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
public/            la pagina (index.html, style.css, app.js) e il logo Techstar (techstar-logo.svg, icona techstar-mark.svg)
api/               funzioni Vercel: login, logout, me, accounts, prospects, leads, notify, budget; sso.js serve anche il connettore Claude (/mcp, /oauth/*)
lib/               accesso (cookie firmato), archivio Redis, controlli sui dati, notifiche email, dati iniziali
dev-server.js      server per la prova in locale
vercel.json        configurazione Vercel
```
