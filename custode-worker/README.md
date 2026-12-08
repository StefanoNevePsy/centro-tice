# Custode veloce su Cloudflare Workers + Google Drive

Questo Worker velocizza tutte le operazioni quotidiane del Centro TICE (avvio app, sync, lettura pazienti, materiali e `preparaUpload` delle immagini) usando **Google Drive API v3** dal bordo di Cloudflare (~50–150 ms) senza spostare nessun file dal tuo Google Drive.

Le scritture con lock (`paziente.salva`, `materiali.pubblica`, `accessi.salva`, ecc.) vengono inoltrate in modo trasparente ad Apps Script, e `tice-config.js` supporta `custodeFallbackUrl` per ripiegare automaticamente su Apps Script in qualsiasi imprevisto.

---

## Cosa serve (una sola volta, ~5 minuti)

### 1. Ottenere un Refresh Token OAuth 2.0 per Drive
La policy del tuo dominio Google Cloud (`constraints/iam.disableServiceAccountKeyCreation`) vieta le chiavi statiche dei Service Account: con OAuth 2.0 usi direttamente il tuo account proprietario senza chiavi di servizio e senza limiti di quota sui Service Account.

1. Apri [Google Cloud Console › Credenziali](https://console.cloud.google.com/apis/credentials?project=black-nucleus-510308-f9).
2. Crea (o riusa) un **ID client OAuth** di tipo **Applicazione web** con URL di reindirizzamento `https://developers.google.com/oauthplayground` (puoi creare un client dedicato es. `Custode Cloudflare Drive`).
3. Apri [developers.google.com/oauthplayground](https://developers.google.com/oauthplayground/):
   - Clicca l'ingranaggio in alto a destra › spunta **Use your own OAuth credentials** › incolla **OAuth Client ID** e **OAuth Client secret**.
   - Nel pannello a sinistra scegli **Drive API v3** › spunta `https://www.googleapis.com/auth/drive` › clicca **Authorize APIs** e accedi con `neve.stefano@centrotice.it`.
   - Clicca **Exchange authorization code for tokens** e copia il **Refresh token**.

### 2. Pubblicare il Worker su Cloudflare (gratis, senza carta)
Dal Terminale dentro la cartella `custode-worker`:

```bash
npx wrangler login
npx wrangler deploy
```

Poi salva i segreti obbligatori (copia `CARTELLA_RADICE` direttamente dalle **Impostazioni progetto › Proprietà dello script** di Apps Script; nessun segreto finirà nel codice):

```bash
npx wrangler secret put CARTELLA_RADICE
npx wrangler secret put GOOGLE_OAUTH_CLIENT_ID
npx wrangler secret put GOOGLE_OAUTH_CLIENT_SECRET
npx wrangler secret put GOOGLE_OAUTH_REFRESH_TOKEN
```

*(Consigliato per massima velocità anche con sessioni lunghe `s1.`)*: copia il valore di `SESSIONE_SEGRETO` dalle **Impostazioni progetto › Proprietà dello script** del tuo progetto Google Apps Script e salvalo con:

```bash
npx wrangler secret put SESSIONE_SEGRETO
```

### 3. Collegare il Worker in `tice-config.js`
Una volta visto l'indirizzo `.workers.dev` stampato da `wrangler deploy`:
- in `tice-config.js` imposta:
  - `custodeUrl`: URL del Worker Cloudflare (`https://centro-tice-custode.<tuo-account>.workers.dev`)
  - `custodeFallbackUrl`: l'URL `/exec` di Apps Script (già presente ora in `custodeUrl`)
- Verifica subito visitando nel browser l'URL del Worker (`GET /`): deve rispondere `{"ok":true,...,"configurato":true}`.
