# Accesso con Microsoft a Account Portfolio: guida per l'IT

**A chi è rivolta:** a chi amministra Microsoft 365 / Entra ID di Techstar.
**Tempo:** circa 15 minuti.
**Cosa serve:** un ruolo che possa registrare applicazioni e dare il consenso amministratore, ad esempio *Amministratore applicazione* o *Amministratore globale*.

Account Portfolio (https://techstar-accounts.vercel.app) offre il pulsante **"Accedi con Microsoft (Techstar)"**. Per attivarlo bisogna:
- registrare l'app nel tenant Techstar;
- inserire tre valori nelle impostazioni del progetto su Vercel.

Come funziona l'accesso:
- Il protocollo è OpenID Connect (flusso "authorization code" con PKCE).
- L'app legge solo nome e indirizzo mail di chi accede. Non chiede altri permessi e non vede mai la password.
- Entrano tutti gli account del tenant Techstar con indirizzo **@techstar.it**. Gli account di altri tenant e gli ospiti con altri domini vengono rifiutati.
- L'accesso con l'utente condiviso resta attivo, separato.

## 1. Registrare l'applicazione

1. Apri https://entra.microsoft.com e vai in **Identità → Applicazioni → Registrazioni app** (*App registrations*), poi **Nuova registrazione**.
2. Compila:
   - **Nome:** `Techstar Account Portfolio`
   - **Tipi di account supportati:** *Solo account in questa directory organizzativa (solo Techstar – Tenant singolo)*
   - **URI di reindirizzamento:** piattaforma **Web**, indirizzo `https://techstar-accounts.vercel.app/api/sso`
3. Premi **Registra**.

## 2. Annotare i due ID

Nella pagina **Panoramica** (*Overview*) dell'app copia:
- **ID applicazione (client)**, che sarà `MS_CLIENT_ID`;
- **ID directory (tenant)**, che sarà `MS_TENANT_ID`.

Questi due valori non sono segreti.

## 3. Creare il segreto client

1. Vai in **Certificati e segreti → Segreti client → Nuovo segreto client**.
2. Come descrizione scrivi `Vercel produzione`. Come scadenza scegli **24 mesi** e segna in calendario un promemoria un mese prima.
3. Copia subito la colonna **Valore**, non "ID segreto": sarà `MS_CLIENT_SECRET`. Il valore si vede una volta sola.

⚠️ **Il valore è riservato.** Non mandarlo per mail, Teams o chat. Incollalo direttamente su Vercel (passo 5). Se non hai accesso a Vercel, passalo a chi ce l'ha con un gestore di password.

## 4. Autorizzazioni

1. Vai in **Autorizzazioni API** (*API permissions*). Deve esserci *Microsoft Graph → User.Read* (delegata), che è già presente di default.
2. Aggiungi **Microsoft Graph → Autorizzazioni delegate → `openid`, `profile`, `email`**.
3. Premi **Concedi consenso amministratore per Techstar**. Così i colleghi non vedono la richiesta di consenso al primo accesso.

Non servono altri permessi.

## 5. Inserire i valori su Vercel

1. Apri il progetto **accounts** su Vercel e vai in **Settings → Environment Variables**.
2. Aggiungi le tre variabili, per l'ambiente **Production** (e anche **Preview**, se si vuole provare prima, vedi sotto):

| Nome | Valore |
| --- | --- |
| `MS_TENANT_ID` | ID directory (tenant) |
| `MS_CLIENT_ID` | ID applicazione (client) |
| `MS_CLIENT_SECRET` | Valore del segreto client. Segnala come **Sensitive**. |

3. Fai un nuovo deploy: **Deployments → ultimo deploy → Redeploy**.

## 6. Verifica

1. Apri https://techstar-accounts.vercel.app: deve comparire il pulsante **"Accedi con Microsoft (Techstar)"**.
2. Accedi con un account @techstar.it: in basso nella barra laterale devono comparire il tuo nome e la tua mail.

### Facoltativo: prova prima di andare in produzione

Si può provare sull'anteprima del branch prima di pubblicare:
1. Aggiungi all'app un secondo URI di reindirizzamento: `https://accounts-git-sso-microsoft-leo-ai7.vercel.app/api/sso`.
2. Inserisci le tre variabili anche per l'ambiente **Preview** e rifai il deploy dell'anteprima.

Dopo la pubblicazione il secondo URI si può togliere.

## In caso di problemi

Messaggi che si vedono nella pagina di accesso:
- **"L'account Microsoft usato non è un account Techstar"**: l'account non ha un indirizzo @techstar.it.
- **"Accesso con Microsoft non riuscito"**: di solito c'è un valore sbagliato su Vercel o un segreto scaduto. Il dettaglio è nei log del progetto su Vercel (**Logs**, righe che iniziano con `SSO Microsoft:`).
  - Esempio: con `AADSTS50011` l'URI di reindirizzamento in Entra non coincide esattamente con `https://techstar-accounts.vercel.app/api/sso`.
- **Il pulsante non compare:** manca una delle tre variabili, oppure `MS_TENANT_ID` non è un ID (servono i 36 caratteri, non "common").

Altre operazioni:
- **Segreto in scadenza:** crea un nuovo segreto (passo 3), sostituisci `MS_CLIENT_SECRET` su Vercel, rifai il deploy, poi elimina il vecchio segreto.
- **Limitare l'accesso a un gruppo** (oggi entra chiunque abbia @techstar.it): in **Applicazioni aziendali → Techstar Account Portfolio → Proprietà**, attiva *Assegnazione utente obbligatoria*, poi assegna gli utenti o i gruppi in **Utenti e gruppi**.
