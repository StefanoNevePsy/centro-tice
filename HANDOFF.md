# Centro TICE — documento di passaggio (handoff)

Stato descritto: **30 novembre 2026**, branch `claude/quaderno-tice`, ultimo commit `3c9b234` («Giochi senza set nel programma, cerca-trova con tutti i set, varianti per concetto»), 396 commit in totale.

Questo file serve a chi (persona o assistente) riprende lo sviluppo **senza aver visto le sessioni precedenti**. Deve bastare questo file più il codice. Ogni nome di file, funzione, campo e comando citato è stato cercato nel codice; dove i documenti esistenti dicevano cose diverse dal codice, ho seguito il codice e l'ho segnalato nella sezione 15.

---

## 1. Come usare questo documento + indice

**Se hai poco tempo, leggi nell'ordine:** sezione 3 (chi è l'utente e le regole), sezione 4 (architettura), sezione 10 (come si prova), sezione 14 (lista di controllo prima di consegnare). Il resto è di consultazione.

**Convenzioni.** Percorsi sempre relativi alla radice del repository. «Il custode» = il programma Google Apps Script che fa da portinaio al Drive. «Corsia veloce» = la strada in tempo reale su Firestore. «Presa dati» = la schermata in cui si segnano le risposte durante la seduta. Quando scrivo «puro» per un file JS intendo un modulo senza DOM né rete, provabile in Node.

### Indice

1. Come usare questo documento + indice
2. Cos'è l'app, per chi, filosofia del prodotto
3. Utente, ruoli, regole di lavoro e di comunicazione
4. Architettura generale
5. Mappa dei file
6. Modello dei dati
7. Sicurezza e sincronizzazione (cifratura, chiave, aule, custode, corsia veloce)
8. Funzioni principali per area
9. UI e stile
10. Test e verifica
11. Pubblicazione e configurazione esterna (e stato attuale)
12. Storia sintetica delle decisioni
13. Problemi noti, limiti, debiti tecnici, prossimi passi
14. Lista di controllo prima di consegnare un lavoro
15. Incongruenze trovate durante la stesura

### Altri documenti nel repository (e quanto fidarsi)

| File | Contenuto | Affidabilità |
|---|---|---|
| `docs/CONTINUARE-IL-LAVORO.md` | la guida tecnica precedente, di cui questo file è la riorganizzazione | buona, ma datata in alcuni punti (vedi sez. 15) |
| `docs/firebase.md` | passi per attivare la corsia veloce | buona |
| `docs/firestore-progetto.md` | decisioni di progetto e schema di Firestore (riusabile per PsyDiary) | buona |
| `docs/configurazione.md` | configurazione di Drive, Google, custode, app | **vecchia in alcuni punti** (non descrive aule, corsia veloce; descrive un progetto Cloud «Centro TICE» che nella realtà è diverso: sez. 11) |
| `docs/quaderno-tice.md` | progetto, cifratura, ruoli, import, app installata | utile per la cifratura; non descrive aule, riservati, comportamenti, diario a voci, cartella nuova |
| `docs/DESIGN.md` | il design system «Taccuino» (colori, font, componenti) | buona |
| `docs/MAPPA-CODICE.md` | mappa rapida delle sezioni di codice (giochi, archivio, editor, grafici, quaderno) | aggiornata |
| `docs/grafici-scc.md` | celeration chart | buona |
| `PRODUCT.md` | descrive l'**app personale** da cui il ramo deriva (Ampliamento Lessicale), non il Centro TICE | solo storica |
| `custode/backup/LEGGIMI.md` | come tornare al custode precedente alle aule | valida |
| `docs/guida-centro-tice.pdf` | guida per le colleghe, generata con `tools/guida/` | da rigenerare se cambiano le schermate |

> **Aggiornamento branch `redesign/giochi-set-ui` (3–4 dicembre 2026):**
> - **UI/UX Giochi, Archivio Set ed Editor Set** uniformati al design system Taccuino (`index.html`, `js/app.js`, `js/editor.js`, `css/styles.css`, `css/tice-quaderno.css`): barra superiore essenziale con menu `⋮` per le funzioni secondarie, launchpad interattivo nello stage vuoto per avviare subito attività/set anche fuori programma, tasti di valutazione flottanti e nascondibili in stile timbro con menu strumenti etichettato, Archivio Set con ricerca, filtro «Foto mancanti» e schede a 3 azioni (*Gioca*, *Modifica*, `⋮`), Editor Set diviso in due schede (*Carte* | *Impostazioni set* con modalità raggruppate) e righe carta pulite a 3 azioni.
> - **UI/UX Programma, Modulo Attività e selettore Abilità/Area** (`js/tice-home-programma.js`, `js/tice-home-modulo-attivita.js`, `js/tice-home.js`, `css/tice.css`, `css/tice-quaderno.css`): nella vista Programma aggiunti filtri rapidi per Area, ricerca live su attività/target e tasto rapido *Criterio* sul target attivo; nel Modulo Attività introdotti salto rapido seamless tra le 4 sezioni (*1 · Attività*, *2 · Target e Gioco*, *3 · Presa dati*, *Opzioni*), lessico chiarito (*Abilità e Area*, *Titolo nel programma*, *Supporto digitale* con switch rapido *Dal vivo / su carta* | *Con gioco dell'app*), modifica inline a posteriori dei target esistenti (`applicaModificheTarget`: rinomina, stato, riordino ↑/↓, modifica passi Task Analysis e aggiunta TA a posteriori), rimozione del gioco a posteriori (`applicaGiocoAtt`), sezioni collassabili `<details>` per *Opzioni avanzate* e *Stato* (risolto anche il riferimento mancante a `ETICHETTE_STATO` in modifica attività); foglio `scegliModalita` (*Abilità e Area*) rivisto in stile Taccuino con griglia di schede a 2 colonne e evidenziatore per Area, insieme alle regole Taccuino per `.tice-foglio .ma` e `.sceglie-mod` in `css/tice-quaderno.css`.
> - **Fix grafici per sedute non di oggi**: `salvaSeduta` (`js/tice-home-salvataggio.js`) aggiorna `t.inizio` se la data salvata è precedente; `righeProgramma` (`js/dataviz-tice.js`) usa sempre la data più antica tra `t.inizio` e la prima seduta; `firmaGrafici` (`js/tice-home-grafici.js`) controlla tutto lo storico e i target per forzare il ridisegno su aggiunte/spostamenti; `renderActivitySVGChart` (`js/patients.js`) ordina cronologicamente le sedute dopo l'unione giornaliera.
>
> **Aggiornamento (10 dicembre 2026):**
> - **Generazione immagini in-app con Pollinations.ai e Z-Image Turbo** (`js/immagini-ai.js`, `js/pollinations.js`, `js/gemini.js`, `js/varianti-ai.js`, `index.html`, `tools/test-immagini-ai.js`):
>   - Aggiunto il motore Pollinations.ai (`https://gen.pollinations.ai/v1/images/generations`, CORS aperto, chiave API gratuita senza carta da `enter.pollinations.ai/keys` in `localStorage`: `pollinations_api_key`, `pollinations_model`) con catalogo `POLLINATIONS_MODELLI` (`tongyi-mai/z-image-turbo` predefinito, `black-forest-labs/flux.2-klein-4b`, `black-forest-labs/flux.1-schnell`, `black-forest-labs/flux.1.1-pro`).
>   - In `js/immagini-ai.js` aggiunti `POLLINATIONS_BASE`, `POLLINATIONS_MODELLI`, `POLLINATIONS_PREDEFINITO`, `modelloPollinations`, `pollinationsCorpo`, `pollinationsRichiesta`, `pollinationsRisposta`, `pollinationsErrore` e migrazione preferenza `pollinations_model` in `migraPreferenze`.
>   - In `index.html` e `js/gemini.js` aggiunti i campi `#pollinations-api-key` e `#pollinations-model` in Impostazioni > Immagini; in `js/pollinations.js` aggiunti `generatePollinationsImage`, scheda `#img-tab-pollinations` nel generatore singolo e motore `pollinations` in generazione in blocco (`#bulk-poll-model-section`); in `js/varianti-ai.js` aggiunto il motore `pollinations` in `motoriDisponibili`, `modelliDi`, `modelloCorrente` e `avvia`.
>   - **Controllo versione online e CSP Pollinations** (`build.js`, `sw.js`, `js/tice-pwa.js`, `index.html`): `build.js` genera `www/version.json` (escluso dalla precache in `sw.js`, che lo lascia sempre andare in rete) e include `https://gen.pollinations.ai https://*.pollinations.ai` nella CSP `connect-src`. In `js/tice-pwa.js`, `controllaAggiornamentiApp` confronta `#app-version-badge` con `version.json` (con ripiego su `index.html` no-store) mostrando la versione attuale vs online su `#app-update-status` e offrendo `forzaAggiornamentoApp` per svuotare la cache `tice-app-*`, deregistrare il Service Worker e ricaricare senza perdere `localStorage`/IndexedDB.
>
> **Aggiornamento branch `redesign/giochi-set-ui` (7–8 dicembre 2026):**
> - **«Chi fa cosa» a 2 flashcard + editor a 2 colonne** (`js/tice-azioni.js`, `js/game-modes.js`, `js/editor.js`, `js/app.js`, `js/db.js`, `css/styles.css`, `js/tice-home-modulo-attivita.js`, `js/tice-home.js`): modalità `chi_cosa` convertita in 2 card affiancate (Soggetto a sinistra, Azione/Complemento a destra) con pool indipendenti e varianti per voce, 3 tasti di randomizzazione (Soggetto / Complemento / Entrambi) e doppio punteggio separato integrato nelle `misure` del programma; editor set con righe a 2 colonne (immagine principale + striscia varianti, incluso incolla diretto o multiplo da clipboard tramite `ccIncollaVariante` / `ccAttivaIncollaVariante` / `state._ccPasteTarget` in `handlePaste`, e scacchiera trasparente `.is-masked` quando si attiva «Mostra scontornate»). Velocizzati apertura/salvataggio set e archivio: connessione IndexedDB riutilizzata (`DB._connPromise`), `openLibrary`/`refreshLibraryView` senza rilettura completa ad ogni apertura, `cloneSetItems` al posto di `JSON.parse(JSON.stringify(...))`, `saveEditorChanges` tramite `DB.getSet`, selezione rapida `setActiveItem` senza full re-render, `loading="lazy" decoding="async"` sulle miniature e `content-visibility: auto` su `.cf-ed-card`.
> - **Cerca-Trova multi-carta** (`js/game-modes.js`, `js/app.js`, `css/styles.css`): navigazione rapida tra le carte di un set durante il gioco (funziona anche a schermo intero, tendina carta + tasto casuale) senza azzerare i punteggi già segnati.
> - **Drive API v3 nel Custode e nell'app** (`custode/Code.gs`, `custode/core.js`, `custode/custode-completo.gs`, `js/tice-centro.js`, `js/tice-sync.js`, `tice-config.js`): letture/scritture/eliminazioni singole e in blocco tramite Drive API v3 avanzata con fallback automatico su `DriveApp`, upload/download diretti con `driveApiKey` ristretta agli HTTP referrer in `tice-config.js`, cache locale hash immagini, pipeline upload diretto senza pause ogni 25 (`giaVerificate: true`, timeout 25 s), e supporto a `custodeFallbackUrl` in `js/tice-sync.js` / `tice-config.js` per ripiego automatico su Apps Script in caso di errori di rete/timeout del Worker.
> - **Custode ibrido su Cloudflare Workers + Drive API v3** (`custode-worker/worker.js`, `custode-worker/wrangler.toml`, `custode-worker/README.md`, `tice-config.js`): **attivo e collegato** su `https://centro-tice-custode.centrotice.workers.dev` con OAuth 2.0 Refresh Token (alternativa alle chiavi statiche dei Service Account bloccate da `constraints/iam.disableServiceAccountKeyCreation`), tutti i 5 segreti caricati e verificati (`CARTELLA_RADICE`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`, `SESSIONE_SEGRETO`), `custodeFallbackUrl` puntato all'Apps Script attuale come rete di sicurezza automatica. Aggiunta regola permanente `.agents/rules/handoff-e-mappa.md` (`trigger: always_on`) per ricordare sempre l'aggiornamento di `HANDOFF.md` e `docs/MAPPA-CODICE.md`.
> - **Generazione immagini AI & Mac locale**:
>   - `js/varianti-ai.js`: aggiunto stile *Casuale* per variare stile a ogni immagine.
>   - `js/nvidia.js`, `js/immagini-ai.js`, `js/pollinations.js`: corretto slug NVIDIA FLUX 3 (`black-forest-labs/flux-3-image-klein`), seed compatibile int32, cache `nvidia_img_available_v4`, e sbloccate chiamate NVIDIA dal browser tramite ponte CORS nel Worker Cloudflare (`_nvidiaProxy`, header `X-Nvidia-Proxy`, 0 neuroni consumati).
>   - Server locali Mac HTTPS compatibili Safari PWA centralizzati in `~/Documents/RMBG`: scontorno leggero RMBG-2.0 con ONNX Runtime C++ (`tools/rmbg_onnx_server.mjs`, `tools/Installa RMBG-2.0 Mac.command`, porta `7865`, aggancio automatico in `js/ai-engine.js`; inferenza isolata in `worker_threads` con `/health` non bloccante, preferenza `model_fp16.onnx` su GPU Metal `webgpu` con layout `NHWC` e `forceCpuNodeNames` sui nodi `Split` del decoder, e fallback automatico su CPU multi-thread per i modelli quantizzati), generatore locale Apple Image Playground (`tools/apple_image_server.swift`, `tools/Avvia Apple Immagini Mac.command`, porta `8766`), e app nativa macOS `Centro TICE AI.app` (sorgenti e installatore tenuti solo localmente in `~/Documents/RMBG/`, fuori da GitHub; layout Auto Layout a schede fisse `CardView`, terminazione sicura senza `inout`/`waitUntilExit`, stop anche su porte occupate) per avviarli/fermarli on-demand da Launchpad liberando porte, RAM e CPU alla chiusura. L'app locale di generazione immagini `IGeneration Studio.app` risiede anch'essa solo localmente in `~/Documents/IGeneration/` (fuori da GitHub, motore `sd-server` C++/Metal con `--attn-type flash --offload-to-cpu` e avanzamento live).
>   - `build.js`, `index.html`, `js/gemini.js`: aggiunti `https://localhost:* https://127.0.0.1:*` alla CSP (`connect-src`) per i server HTTPS locali su GitHub Pages, e codice versione (`#app-version-badge` + tasto *Controlla aggiornamenti*) visibile in `#modal-settings`.
> - **Scontorni in WebP trasparente** (`js/scontorno.js`, `js/mask-editor.js`, `js/app.js`): aggiunto helper globale `window.canvasToCutoutDataUrl(canvas, quality = 0.88)` in `js/scontorno.js` (usa `image/webp` trasparente con fallback automatico a `image/png` se il browser non codifica WebP) e collegato a tutti i 4 punti di esportazione scontorni (`removeBackground` in `js/scontorno.js`, `exportResult`, `aiCutoutDataUrl` e `aiCutoutDataUrlMany` in `js/mask-editor.js`). Aggiunta anche la migrazione automatica una-tantum in background `window.migrateSetPngsToWebp()` (avviata da `js/app.js` in sequenza con la migrazione Blob) che converte le immagini PNG esistenti nei set (`maskedUrl`, `url`, `variantMaskedUrls`, `variantUrls`, `coverImage`) in WebP trasparente solo se effettivamente più leggere, saltando eventuali set aperti nell'editor.
>
> **Aggiornamento branch `perf/blob-immagini-idb` (22 dicembre 2026 — sperimentale, separata da `redesign/giochi-set-ui`):**
> - **Migrazione immagini/audio da base64 in JSON a Blob binari in IndexedDB** (`js/db.js`, `js/app.js`, `js/editor.js`, `js/ai-engine.js`, `js/backup.js`, `js/p2p-sync.js`, `js/quick-share.js`, `js/tice-centro.js`, `tools/test-app-browser.js`):
>   - `js/db.js` portato a `DB_VERSION = 6` con nuovo object store `media` (`keyPath: 'id'`, record `{ id, blob, type, size }`) e riferimenti `idb-blob://<id>` dentro `sets` con deduplica per contenuto (SHA-256 troncato + dimensione, fallback FNV-1a).
>   - In lettura (`DB.getSet`, `DB.getAllSets`) i riferimenti `idb-blob://` vengono idratati in `blob:` URL cachati (`DB._urlCache`, `DB._blobUrlToId`, `DB._blobSizeCache`, `DB._blobTypeCache`); in scrittura (`DB.saveSet`) i `blob:` noti ritornano a `idb-blob://` senza ri-scrittura, mentre i `data:image/*` e `data:audio/*` vengono estratti come `Blob` reali in `media`.
>   - Utility pubbliche aggiunte su `DB`: `DB.resolveToDataUrl(url)`, `DB.materializeSetDataUrls(set)`, `DB.estimateSetBytes(set)`, `DB.getMediaMime(url)`, `DB.getMediaSize(url)`, `DB.migrateAllSetsToBlobs()` (eseguita in `js/app.js` subito dopo `migrateSetPngsToWebp()` in background 2,5 s dopo l'avvio), e `DB.pruneUnusedMedia()` (pulizia automatica dei blob orfani dopo `DB.deleteSet` e dopo `migrateSetPngsToWebp`).
>   - Aggiornati i punti che assumevano `data:` URL: `aiBatchScontornoEditor` e `aiBatchHighlightEditor` (`js/editor.js`) accettano anche `blob:`; `serverSegment`, `nativeSegment` e `nativeSubjects` (`js/ai-engine.js`) convertono `blob:` → `data:` prima dell'invio; `_addSetToZip` e `exportSingleSet` (`js/backup.js`), `_p2pSendItems` (`js/p2p-sync.js`, più stima dimensione via `DB.estimateSetBytes`), `quickShareSetDirect` (`js/quick-share.js`) e `pubblica`/`raccogliImmaginiLocali` (`js/tice-centro.js`, con `firmaSetLocale` aggiornata per distinguere URL `blob:` di pari lunghezza) materializzano `data:` URL solo al momento di esportare/sincronizzare.
>   - Verifiche: `node --check` su tutti i file toccati, `bash tools/test-tutti.sh` (tutti superati), e test unitario Node dedicato sui 9 casi di `js/db.js` (estrazione Blob, deduplica, ri-salvataggio, idratazione `blob:`, `estimateSetBytes`, `materializeSetDataUrls`, migrazione legacy, ricarica senza cache, `deleteSet` + `pruneUnusedMedia`, salvataggio `blob:` esterno). Aggiunto anche il test corrispondente in `tools/test-app-browser.js` (non eseguito in Chromium reale perché Playwright non è installato in questo ambiente).
> - **Pubblicazione e download massivi velocizzati via Cloudflare Worker** (`custode-worker/worker.js`, `js/tice-centro.js`):
>   - Aggiunte `materiali.pubblica` e `materiali.pubblicaMolti` (max 20 set per lotto, scrittura JSON in parallelo su Drive API v3 tramite `writeJsonFile` e aggiornamento singolo di `Materiali/indice.json`) direttamente in `AZIONI_NATIVE` del Worker Cloudflare, con `validaSet` e `hashRiferiti` ricorsiva allineate a `custode/core.js` (così anche `materiali.set` espone `_fileIds` per varianti, maschere e copertine).
>   - In `js/tice-centro.js`, `pubblica` invia i set in lotti da **5** (compatibile con i limiti subrequest del Worker Cloudflare anche con l'archiviazione automatica delle versioni) con upload diretto a concorrenza `8`; `scarica` usa concorrenza `10` sul download diretto e chiama `ricaricaSet()` una sola volta alla fine invece che dopo ogni singolo set.
> - **Proposte in revisione per i set (toggle per persona) e cronologia versioni con ripristino** (`custode/core.js`, `custode/custode-completo.gs`, `custode-worker/worker.js`, `js/tice-centro.js`, `tools/test-custode.js`):
>   - Nuovi permessi `proponiMateriali` (tutti gli utenti abilitati) e `approvaMateriali` (admin e professionista); nuovo campo opzionale per persona `approvaMateriali` in `_config/accessi.json` (toggle «Richiedi approvazione per i set pubblicati» in *Persone e accessi*, attivo di default per i tirocinanti ma disattivabile/attivabile su chiunque) che governa `pubblicaMateriali`.
>   - **Proposte**: `materiali.proponi`, `materiali.proposte`, `materiali.approva`, `materiali.rifiuta` in `Materiali/proposte/` (sia `core.js` sia `worker.js`). In *Materiali del centro* chi richiede approvazione vede *Invia set per approvazione* e le proprie proposte in attesa (*Ritira*); admin e professioniste vedono *Proposte da approvare* con pulsanti *Approva* / *Scarta*.
>   - **Cronologia versioni**: `materiali.versioni` e `materiali.ripristina` in `Materiali/versioni/<setId>/` (ultime 20 versioni); archiviazione automatica prima di ogni sovrascrittura in `pubblica`, `pubblicaMolti`, `approva` e `ripristina`. Icona cronologia su ogni set pubblicato per ripristinare in 1 click (conservando in cronologia anche la versione sovrascritta).
>   - Nota operativa: `custode/custode-completo.gs` rigenerato; va aggiornato anche su Apps Script (*Distribuisci › Gestisci distribuzioni › modifica › Versione: Nuova versione*) per abilitare il salvataggio del toggle per persona `approvaMateriali` in `accessi.salva`.
> - **Punteggio multi-attività in gioco** (`js/tice-home.js`, `js/tice-home-modulo-attivita.js`, `css/tice.css`): configurabile sia in anticipo nel **Modulo Attività** del programma (sezione *Supporto digitale*, riquadro collassabile `data-g-con-box` → salvato in `att.giocoCon` tramite `applicaGiocoAtt`), sia al volo dentro il gioco con il tasto **`+ Attività`** (`#tice-multi-btn`, con spunta per ricordare l'abbinamento). Quando sono attive 2+ attività compare la barra flottante **`#tice-multi-score`** in basso (nascondendo i controlli singoli tramite `body.tice-multi-attivo`) con tasti rapidi `✗` / `E-` / `P`/`E+` / `✓` / `↶` e contatore live separato per ciascuna attività, scrivendo direttamente nella bozza della seduta.
> - **Condivisione automatica cifrata delle chiavi AI** (`custode-worker/worker.js`, `custode/core.js`, `custode/custode-completo.gs`, `js/tice-sync.js`, `js/gemini.js`, `tools/test-custode.js`): le chiavi AI (`gemini_api_key`, `pollinations_api_key`, `nvidia_api_key`, `cloudflare_worker_url`, `cloudflare_auth_token`) vengono salvate cifrate con la chiave del centro (AES-256-GCM, AAD `tice:chiavi-ai`) in `_config/chiavi-ai.json` tramite `chiaviAi.salva` (solo admin) e caricate automaticamente da tutti gli utenti abilitati con `chiaviAi.leggi` al collegamento. Al primo avvio dell'admin, se `_config/chiavi-ai.json` è vuoto e sul browser esistono chiavi locali, vengono caricate in automatico; ogni salvataggio da *Impostazioni* le aggiorna per tutto il team; alla revoca/cancellazione dati del centro vengono rimosse anche dal dispositivo.
> - **Accesso all'Archivio Set e creazione/modifica per tirocinanti** (`js/tice-home.js`, `js/tice-centro.js`, `css/tice.css`): il pulsante *Archivio set* nel menu principale di `js/tice-home.js` (`azioni.menu`) è stato spostato fuori dal blocco `${limitato() ? '' : ...}`; rimossi `'openLibrary'`, `'createEmptySet'` e `'openGeminiGenerator'` da `VIETATE` in `js/tice-centro.js`; rimossa la regola `body.tice-tirocinante [onclick^="openLibrary"]` in `css/tice.css`. Le tirocinanti possono quindi aprire l'Archivio Set, creare/modificare set e usare il generatore AI in locale, inviando poi le modifiche per approvazione da *Materiali del centro*. Restano bloccati impostazioni, programmi, pazienti, sedute, note, report, condivisioni ed import/export massivi.
> - **Cartelle (`set.folder`) e Categorie (`set.category`) separate nell'Archivio Set** (`index.html`, `js/app.js`, `js/editor.js`, `js/tice-materiali-merge.js`, `tools/test-tice-materiali-merge.js`, `css/styles.css`, `css/tice-quaderno.css`):
>   - **Indipendenza totale**: spostare uno o più set in una cartella (es. `Aula 1`, `Aula 2`) aggiorna solo `set.folder` lasciando intatta `set.category` (`Animali`, `Cibi`, `Giochi`…). Sia alla radice dell'archivio sia dentro ogni cartella i set restano raggruppati per categoria (`.lib-category-header` collassabili via `toggleLibCategory`) e filtrabili con le pillole `#lib-cat-bar` (`renderLibCatBar`). Nuovo toggle `#lib-filter-unfiled` (*Senza cartella*, visibile alla radice quando esistono cartelle).
>   - **Navigazione, selezione multipla e drag & drop**: `.lib-folders-grid` e `.lib-folder-card` (con mosaico 2×2 e menu `⋮`: *Nuovo set qui*, *Nuova sottocartella*, *Rinomina*, *Sposta cartella*, *Elimina cartella* se vuota) convivono sopra la lista dei set; rilascio di set/gruppi anche su `Archivio` nel breadcrumb (`#lib-breadcrumb`) per rimuovere `set.folder` senza toccare la categoria. Selezione multipla (`.lib-select-chk`, `Shift+Click`, `Ctrl/Cmd+Click`, barra `#lib-bulk-bar` con *Seleziona tutti*, *Sposta in…*, *Deseleziona*) con badge `.lib-drag-badge`. Badge cliccabile `.lib-card-path-pill` sulle schede assegnate a una cartella; menu `⋮` con *Sposta in cartella…* (`openMoveSetPicker`), *Cambia categoria…* (`openChangeSetCategoryDialog`) e *Duplica set* (`duplicateSet`). Le cartelle vuote restano in `localStorage` (`tice_lib_folders`).
>   - **Editor Set e fusione sync**: `#modal-editor` aggiunge `#edit-set-folder` separato da `#edit-set-category` (che elenca solo le categorie tramite `getAllLibCategories`) e `#ed-cat-badge` mostra `Cartella · Categoria`. `TiceMaterialiMerge.unisciSet` preserva `folder` separatamente da `category`.
> - **Vista a griglia item nell'Editor Set, toggle Categorie a griglia e dock flottanti on-scroll** (`index.html`, `js/editor.js`, `js/app.js`, `css/styles.css`, `css/tice-quaderno.css`):
>   - **Griglia item nell'editor**: aggiunto toggle `#ed-view-toggle` (`toggleEditorViewMode`, persistenza in `localStorage` `tice_editor_view`) che alterna tra elenco e griglia responsiva (`.ed-items-wrap.is-grid`, miniatura 1:1, input etichetta, chip stato e azioni compatte).
>   - **Categorie a griglia nell'archivio**: aggiunto toggle `#lib-cat-grid-toggle` (`toggleLibCatGrid`, persistenza in `localStorage` `tice_lib_cat_grid`) che mostra le categorie come schede a mosaico (`renderLibCategoryCard`) sia alla radice sia dentro ogni cartella, con barra `← Tutte le categorie` quando si apre una categoria.
>   - **Dock flottanti on-scroll**: aggiunti `#lib-floating-dock` (*Nuovo set*, *Cartella*, *↑*) e `#ed-floating-dock` (*Carta*, *Salva*, *↑*, solo nella scheda *Carte*), visibili automaticamente quando si scorre (`initModalFloatingDocks`, `scrollModalBodyTop`). Barra selezione multipla `#lib-bulk-bar` resa `position: sticky`.
> - **Sincronizzazione automatica bidirezionale dei set con fusione anti-conflitto** (`js/tice-materiali-merge.js`, `tools/test-tice-materiali-merge.js`, `js/tice-centro.js`, `js/editor.js`, `js/app.js`, `js/gemini.js`, `js/game-modes.js`, `index.html`, `css/styles.css`, `tools/test-tutti.sh`):
>   - **Fusione pura (`TiceMaterialiMerge.unisciSet`)**: quando due dispositivi modificano in parallelo lo stesso set, unisce metadati, `tags` e `modes` deduplicati, fonde `variantNames` rimappando `variantUrls` / `variantMaskedUrls` (così le varianti aggiunte in parallelo con nomi diversi vengono entrambe conservate), conserva foto/scontorni/audio di entrambi gli item e accoda le carte nuove (match per `id` oppure `(label|text) + ruolo` per set legacy e *Chi fa cosa*). Coperta da 6 prove unitarie in `tools/test-tice-materiali-merge.js` incluse in `tools/test-tutti.sh`.
>   - **Motore `window.TiceMaterialiSync`** (`js/tice-centro.js`): riusa `scaricaSingolo` e `preparaECaricaImmagini` con coda persistente in `localStorage` (`tice_materiali_coda`). Pull automatico per tutti gli utenti abilitati (`controllaAggiornamenti`, throttle 3 min / 45 s all'apertura dell'Archivio Set) che salta i set aperti nell'editor e fonde eventuali modifiche locali in coda; push automatico (`inviaCodaAuto`, debounce 2,5 s con retry su conflitto) per chi ha `pubblicaMateriali` (le tirocinanti continuano a usare volontariamente le Proposte). Attivazione automatica all'avvio dopo login, al ritorno online e su `visibilitychange`. Indicatore discreto `#lib-sync-status` nell'intestazione di `#modal-library`.
>   - **Agganci automatici (`segnalaModifica`)**: `saveEditorChanges` (`js/editor.js`), `saveGeminiSet` (`js/gemini.js`), `uploadSetCoverImage`/`removeSetCoverImage` (`js/game-modes.js`), `createEmptySet`, `duplicateSet`, `moveSetToFolder`, `renameLibFolder`, `moveFolderToParent`, `scontornaSet` (`js/app.js`); `openLibrary` attiva `controllaAggiornamenti()`.

---

## 2. Cos'è l'app, per chi, filosofia del prodotto

**Centro TICE** è una web app (PWA installabile; esistono anche un guscio Electron per desktop e un APK Android) per un centro che segue bambini con interventi di tipo ABA/VB: **terapiste/terapisti** (professioniste), **tirocinanti** e **amministratori**. Serve a registrare le sedute, tenere i programmi dei bambini, vedere l'andamento (grafici, celeration chart), organizzare i turni e condividere tutto in modo cifrato tra le persone del centro.

È un **ramo dell'app personale «Ampliamento Lessicale»** (giochi di stimolazione con set di carte per terapia, pensata per tablet Android): i giochi, i set, l'archivio, la cartella clinica vecchia e molte funzioni sono ancora lì e usate, ma la schermata di partenza è la **presa dati** e il cuore è il **programma di ogni bambino**. Il tema grafico («Taccuino») e l'architettura custode/Firestore sono condivisi con l'app gemella **PsyDiary** (vedi sez. 3).

### Concetti di dominio necessari per leggere il codice

- **Learn unit (LU)**: unità di apprendimento (una presentazione dello stimolo con la risposta). In seduta si segna ✓ (V, corretta) / P (aiutata, prompt) / ✗ (X, errata). Con il **time delay (T/D)** si segnano i secondi di ritardo del prompt.
- **Attività**: una riga del programma (es. «Tact», «Problem solving») con una **modalità** (Tact, Mand, Indicare…) dentro una **categoria** (Speaker, Listener, Motricità…), uno o più **target** in sequenza («Set 1», «Set 2»…) e un **criterio** (soglia %, numero di sedute di fila). Quando un target arriva a criterio l'app **propone** il successivo, non lo decide da sola.
- **Task analysis (TA)**: attività con **passi**; in seduta si segna un passo alla volta.
- **Echo to tact**: tact con quattro esiti ✓ / E+ / E- / ✗ (sez. 6 e 8).
- **Comportamenti problema**: si segna se e quando avvengono (frequenza, durata, intensità, ABC), non risposte giuste/sbagliate; non entrano nelle statistiche delle LU.
- **Diario**: note del bambino, una voce per nota (autrice, ora, etichetta, «Da tenere a mente»).
- **Turni**: il calendario di chi prende quale bambino in quale fascia oraria.
- **Aule**: gruppi separati dentro lo stesso centro; ogni bambino sta in un'aula, ogni persona ha un ruolo per aula.
- **Bambini «non dell'aula» (riservati)**: li vedono solo chi li crea e le persone con cui li condivide, nemmeno gli amministratori.
- **Celeration chart (SCC)**: grafico logaritmico della Precision Teaching (`docs/grafici-scc.md`).

### Filosofia del prodotto (cosa conta per l'utente, in ordine)

1. **Rapidità in seduta.** Si usa con un bambino davanti, spesso col telefono in una mano: tasti grandi (≥ 44 px, quelli di risposta ≥ 74 px), un tocco per segnare, annulla sempre a portata, scorciatoie da tastiera, niente schermate in mezzo. Un'operazione che rallenta la seduta è un difetto grave.
2. **Dati clinici affidabili.** Mai perdere una seduta: bozza che sopravvive alle chiusure, coda di invio, fusione a tre vie fra dispositivi, versioni precedenti, correzioni a posteriori tracciate. I calcoli clinici (percentuali, criterio, LU, celerazione) sono provati con test.
3. **Privacy.** I dati dei bambini escono dal dispositivo solo cifrati con una chiave che il custode e Google non conoscono (sez. 7). Permessi per aula e per bambino.
4. **Semplicità per colleghe poco tecnologiche.** Italiano chiaro, niente gergo, messaggi che dicono cosa fare. Le tirocinanti hanno una versione ridotta.
5. **Uso offline.** L'app si apre e funziona senza rete; la coda parte al ritorno della rete.
6. **Aspetto da taccuino clinico**: carta calda e inchiostro, un solo colore «spot» vermiglio, titoli serif; il colore ha significato (`docs/DESIGN.md`).

---

## 3. Utente, ruoli, regole di lavoro e di comunicazione

### Chi è l'utente

Psicologo/terapista **proprietario del centro**, non sviluppatore. Il centro lavora con bambini (ABA/VB, task analysis, LU, intraverbal, echo to tact, comportamenti problema). Scrive in italiano e **vuole risposte in italiano, chiare, senza gergo, che spieghino l'effetto per chi usa l'app**. Usa telefono Android (PWA installata), tablet e computer. Le colleghe usano account Google Workspace del centro; i tirocinanti usano account Gmail personali. I ruoli sono per aula, con accessi granulari fino al singolo bambino.

### Regole di lavoro (vincolanti per chi continua)

1. **Il lavoro si orchestra.** L'agente principale delega ai sotto-agenti economici (il modello più economico disponibile) e **verifica sempre** il risultato (test, lettura del diff, prova nel browser, screenshot) prima di dire che è fatto; interviene direttamente solo quando serve.
2. **Commit e push dopo la verifica**, sul branch `claude/quaderno-tice`. **Il push pubblica l'app** (GitHub Pages) **solo se i test passano**. Mai push su altri branch. Non committare lavoro a metà di un sotto-agente, nemmeno se un hook lo chiede: il push pubblica.
3. **Messaggi di commit** in italiano, descrittivi (cosa cambia per chi usa l'app). Nessun identificativo di modello nel testo, salvo le righe di attribuzione finali che la sessione richiede (`Co-Authored-By`, `Claude-Session`).
4. **Mai committare** credenziali, token, passphrase, file Numbers clinici (`*.numbers`), JSON di import (`import-*.json`), cartelle dati del mock (`.custode-dati/`), dati del mock. Sono in `.gitignore`, ma verifica con `git status` prima di ogni commit. Nei test solo bambini e nomi inventati.
5. **Mai chiedere né accettare in chat la passphrase del centro o chiavi.** Per le prove si usa la frase generata dal test o email di prova.
6. **Quando cambia il custode** (`custode/core.js` o `custode/Code.gs`): rigenera `custode/custode-completo.gs` con `node tools/componi-custode.js`, e **ricorda all'utente, in modo chiaro a fine risposta**, di incollarlo in Apps Script e fare **Distribuisci › Gestisci distribuzioni › modifica › Versione: Nuova versione**. **Mai una nuova distribuzione**: l'URL `/exec` deve restare lo stesso (è scritto in `tice-config.js` e nelle app installate).
7. **Modifiche estetiche importanti**: prima mostrare esempi/proposte (anteprime, schermate, varianti) e aspettare il parere. I ritocchi piccoli si fanno direttamente.
8. **Onestà** su ciò che non si è potuto provare: accesso Google vero, Apps Script reale, Firebase reale, generatori di immagini senza chiavi. Dillo, non dare per funzionante ciò che è solo ragionato.
9. **Configurazione di console esterne.** L'utente a volte usa ChatGPT per configurare console esterne (Google Cloud, Firebase, Cloudflare…): quando serve una configurazione esterna, prepara **istruzioni passo-passo da incollare a ChatGPT**, con **punti di conferma prima di ogni operazione che interrompe il servizio**.
10. **Rispondere in italiano**, spiegando l'effetto per chi usa l'app. Evitare emoji.
11. **Non toccare l'app personale** (giochi, set, backup, sincronizzazioni dirette) senza motivo: il ramo la contiene ancora e l'utente la usa. Non toccare **PsyDiary** (repository separato `StefanoNevePsy/PsyDiary`, Svelte, branch `claude/prototipo`): condivide il tema Taccuino, l'architettura custode/Firestore e la filosofia, ma **non va modificato da chi lavora su Centro TICE**. Quel che si decide qui di riusabile sta in `docs/DESIGN.md` e `docs/firestore-progetto.md`.

### Come comunicare con l'utente

- Dire **che cosa cambia per chi usa l'app**, non come è fatto il codice.
- Finire le risposte che toccano il custode con l'avviso di aggiornamento (regola 6).
- Quando serve che l'utente faccia qualcosa fuori dal repository (Apps Script, console Google, Cloudflare), dare i passi numerati e dire cosa vedrà se è andato bene.
- Dire apertamente cosa **non** si è potuto provare.

---

## 4. Architettura generale

### Schema

```
  telefono / tablet / pc                          custode                         Drive condiviso
 ┌────────────────────────────┐   POST cifrato  ┌─────────────────────┐  scrive ┌────────────────────┐
 │ PWA statica (GitHub Pages) │ ───────────────▶│ Google Apps Script  │────────▶│ _config/ Pazienti/ │
 │ IndexedDB locale = verità  │  ID token Google│ controlla chi sei e │         │ Materiali/ Turni/  │
 │ cifra/decifra (AES-GCM),   │◀─────────────── │ cosa puoi fare;     │◀────────│ (tutto cifrato)    │
 │ unisce i conflitti         │   buste cifrate │ non vede i dati     │         └────────────────────┘
 └──────┬──────────────▲──────┘                 └──────────┬──────────┘
        │ onSnapshot   │ scrittura buste                   │ copia accessi (solo il custode)
        ▼              │ (corsia veloce, facoltativa)      ▼
      ┌─────────────────────────────────────────────────────────────┐
      │ Firestore (europe-west8): modifiche/ buste/ richieste/      │
      │ consegne/ (client) · accessi/ pazienti/ (solo custode)      │
      └─────────────────────────────────────────────────────────────┘
```

- **L'app lavora sempre sul database locale** (IndexedDB). Il modulo `js/tice-sync.js` tiene allineato il Drive tramite il custode; la corsia veloce (`js/tice-veloce.js`) è una strada in più, mai l'unica.
- **Nessun bundler per il codice dell'app**: sono script classici caricati da `index.html`. `build.js` copia i file in `www/`, scrive nel `sw.js` versione ed elenco dei file e, con `TICE_CSP=1`, aggiunge la Content Security Policy. **Un file JS nuovo va aggiunto a `index.html` nel punto giusto dell'ordine.** `tools/test-tutti.sh` controlla la sintassi con `node --check` su `js/tice-*.js` (e altri file), quindi i `js/tice-*.js` nuovi sono coperti.

### Ordine di caricamento (da `index.html`)

1. Librerie esterne: Firebase 9.23.0 compat (CDN gstatic; serve **solo** alla sincronizzazione storica dell'app personale con Realtime Database, vedi sez. 15), PeerJS (CDN unpkg), `vendor/js/*` (qrcode, html5-qrcode, pako, jszip).
2. App personale: `orario.js`, `db.js`, `state.js`, `patients.js`, `dataviz.js`, `dataviz-extra.js`, `dataviz-tice.js`, `scc.js`, `scc-grafico.js`, `scc-viz.js`, `editor.js`, `scontorno.js`, `ai-engine.js`, `mask-editor.js`, `game-modes.js`, `backup.js`, `p2p-sync.js`, `offline-share.js`, `quick-share.js`, `immagini-ai.js`, `nvidia.js`, `gemini.js`, `pollinations.js`, `varianti-ai.js`.
3. Puri caricati **prima di `app.js`** (li usa il gioco): `tice-gioco.js`, `tice-azioni.js`, `tice-intensive.js`. Poi `app.js`.
4. `tice-config.js` (`window.TICE_CONFIG`: `custodeUrl`, `googleClientId`, `googleDesktopClientId/Secret`, blocco `firebase`, `dev`; **nessun valore è segreto**).
5. Moduli **puri** (UMD): `numbers-reader.js`, `tice-import.js`, `tice-modalita.js`, `tice-stampa.js`, `tice-programma.js`, `tice-cifra.js`, `tice-unisci.js`, `tice-comportamenti.js`, `tice-note.js`, `tice-data.js`.
6. `tice-sync.js` (espone `window.TiceSync`), `tice-veloce.js` (`TiceVeloce`), `tice-morph.js` (`TiceMorph`).
7. **`tice-home.js`** (nucleo, espone `window.TiceHome`), poi i suoi moduli **in quest'ordine**: `tice-home-comportamenti`, `-correzioni`, `-grafici`, `-tastiera`, `-modalita`, `-import`, `-classifica`, `-modulo-attivita`, `-programma`, `-salvataggio`, `-giochi`.
8. Estensioni di schermata: `tice-diario.js`, `tice-cartella.js`, `tice-centro.js`, `tice-turni.js` (dati, puro), `tice-turni-vista.js`, `tice-pallino.js`, `tice-pwa.js`, infine `firebase-sync.js` (app personale).

CSS in `index.html`: `vendor/fontawesome`, `vendor/css/noto-sans.css`, `css/styles.css` (app personale), `css/tice.css`, `vendor/css/taccuino-font.css`, `css/taccuino.css`, `css/tice-quaderno.css`, `css/scc.css`.

### Avvio

`index.html` carica tutto; `tice-home.js` si registra come `window.TiceHome`. La schermata iniziale è la vista `turni` (turni di oggi) se `tice-turni-vista.js` l'ha registrata (`vai-bambini` e `vai-ritorno` fanno la stessa scelta), altrimenti `bambini`. `tice-sync.js` si avvia da solo: se `tice-config.js` ha un `custodeUrl` prepara l'accesso Google, altrimenti la fase resta `spento` e l'app funziona solo sul dispositivo come l'app personale. Il service worker (`sw.js`) registrato da `tice-pwa.js` permette l'uso offline.

### Come si estende `TiceHome`

`TiceHome` (in fondo a `js/tice-home.js`) espone `apri`, `chiudi`, `vai(vista, pid)`, `attuale()`, `ridisegna()`, `estendi(e)` e `strumenti`.

`TiceHome.estendi({ viste, azioni, cambi, aggancio })` fa quattro `Object.assign`:
- **`viste`**: `{ nomeVista: funzioneCheRestituisceHtml }` in `VISTE`. Il nucleo registra `bambini` e `seduta`; le altre arrivano dai moduli: `turni`, `turni-modello` (`tice-turni-vista.js`), `programma` (`tice-home-programma.js`), `cartella`, `diario`, `grafici`, `classifica`, `import`, `account`, `persone`, `versioni`, `materiali`, `dispositivi` (`tice-centro.js`). Si apre con `TiceHome.vai('nome', pid)`.
- **`azioni`**: `{ 'nome-azione': (elemento, evento) => ... }`. Un click su un elemento con `data-a="nome-azione"` dentro `#tice` chiama l'azione; un errore lanciato diventa un avviso rosso.
- **`cambi`**: gestori dei campi con `data-cambio` (import, scelte di modalità).
- **`aggancio`**: funzioni che il nucleo o altri moduli chiamano **al momento dell'uso** tramite `EST` (stesso oggetto di `strumenti.agganci`). Esempi: `puoProgrammi`, `limitato`, `banner`, `chip`, `nellAula`, `moduloAttivita`, `proponiProssimo`, `segnaScelta`, `striscia`, `noteSeduta`, `dopoVista`.

`TiceHome.strumenti` (alias `X` nei moduli) è la cassetta degli attrezzi condivisa: `h`, `grezzo`, `icona`, `esc`, `foglio`, `conferma`, `avviso`, `barra`, `testata`, `T` (stato), `paz`, `pazienti`, `pazientiAula`, `salvaPaziente`, `bozza`, `salvaBozza`, `formatoData`, `viste`, `disegna`, `vai`, … (elenco completo nell'oggetto `strumenti` in fondo a `tice-home.js`).

Schema di un modulo nuovo:
```js
(function () {
  'use strict';
  if (!window.TiceHome) return;
  const X = TiceHome.strumenti;
  const { h, icona, foglio, paz, salvaPaziente, T } = X;   // solo ciò che esiste già al caricamento
  function vistaNuova() { return h`...`; }
  TiceHome.estendi({ viste: { nuova: vistaNuova }, azioni: { 'fai-x': async (el) => { /* ... */ } }, aggancio: { /* ... */ } });
})();
```
**Trappola dell'ordine**: un modulo può destrutturare da `X` solo ciò che i moduli caricati **prima** hanno già aggiunto (alcuni fanno `Object.assign(X, funzioni)`, p. es. `tice-home-modulo-attivita.js`). Per le funzioni dei moduli successivi si usa `X.nome(...)` o `EST.nome(...)` **al momento dell'uso**. Il nucleo usa le funzioni spostate con piccoli inoltri, p. es. `const moduloAttivita = (...a) => EST.moduloAttivita(...a);`.

### HTML con escape

`h` è un tag template: i valori interpolati sono **sempre escapati**, a meno che siano `grezzo(...)` (o un altro `h`/`icona`). Liste e `false/null` sono gestiti. **Non concatenare mai stringhe con dati dell'utente dentro `innerHTML`.**

### Rendering parziale: `TiceMorph`

`disegna()` (in `tice-home.js`) chiama la vista corrente e, se è la stessa schermata e lo stesso bambino, usa `TiceMorph.aggiorna(radice, html)` (riconcilia i nodi invece di `innerHTML`): restano focus, testo digitato, scorrimento, `<details>` aperti, animazioni. Se il morph lancia un errore, il nucleo ridisegna da capo (`innerHTML` + `TiceMorph.segna`).
- **Chiavi** per riordinare i figli: `id`, `data-att`, `data-pid`, `data-id`, `data-morph` (più tag e `data-a`). Dai a elementi ripetuti una di queste chiavi.
- **Contenitori riempiti da altro codice** dopo il disegno (grafici, SCC) non vanno toccati: `[data-grafici]`, `#tice-gis`, `[data-scc]`, **`[data-morph-salta]`**. Se il contenitore ha `data-morph-firma` e la firma cambia, viene rimontato.
- Campi con il focus: `value`, `checked`, `selected` non si sovrascrivono.
- Interruttore: `localStorage.tice_morph = '0'` spegne il morph.
- `TiceHome.ridisegna()` durante un tocco o uno scorrimento (`T.tocco`) aspetta la fine del gesto (`T.ridisegnaDopo`, +700 ms): **non chiamare `disegna()` direttamente da una sincronizzazione**. Le tabelle che scorrono di lato devono avere una classe conosciuta da `disegna()` (`.tt-griglia-box`, `.tt-settimana`, `.grafici-bambini`, `.scc-carta`) o l'attributo `data-scorri`.

### Fogli, indietro

- `foglio(contenuto, opzioni)` apre una finestra modale e restituisce una `Promise`; ogni foglio ha una voce nella cronologia del browser, così «indietro» lo chiude. Dalla schermata iniziale l'indietro non esce (`agganciaIndietro`, voci di cronologia aggiunte al tocco perché i browser saltano quelle messe senza interazione).
- `window._popDelCentro` conta i fogli chiusi dall'app: il listener `popstate` di `app.js` li salta (altrimenti sopra un gioco appena lanciato compariva «Attività in corso. Vuoi tornare al menu…»).

### Service worker e build

- `sw.js`: all'installazione scarica tutti i file elencati da `build.js` (`FILE`) in una cache `tice-app-<versione>`; versione = data/ora + hash del commit; si attiva da solo (`skipWaiting`); `tice-pwa.js` mostra «Aggiorna». Mai in cache: POST al custode e accesso Google. In sviluppo (versione non scritta) si va sempre prima in rete. Librerie CDN (gstatic Firebase, PeerJS) in una cache a parte.
- `build.js`: rigenera `www/` da zero copiando `index.html`, `privacy.html`, `tice-config.js`, `manifest.webmanifest`, `sw.js`, `css`, `js`, `build`, `img`, `models`, `vendor`, `strumenti`; con `TICE_CSP=1` inserisce la CSP in `index.html` (script/connect solo verso servizi usati davvero: custode, Google, Firestore, AI, `*.workers.dev`, ecc.). **Se aggiungi un servizio esterno nuovo, aggiungilo a `connect-src` in `build.js`**, altrimenti sul sito pubblicato la chiamata viene bloccata (in locale funziona, perché la CSP non c'è).
- L'APK e il desktop caricano da disco e non hanno CSP.

---

## 5. Mappa dei file

### Nucleo del Centro TICE (`js/`)

| File | Responsabilità |
|---|---|
| `tice-home.js` (~2070 righe) | Nucleo: stato `T`, modello HTML (`h`, `grezzo`, `icona`, escape automatico), `foglio`, `conferma`, `avviso`, `barra`, bozza della seduta, vista bambini e seduta, `disegna`, `azioni` (gestori dei `data-a`), cronologia «indietro», `lancia`/`lanciaSenzaSet` (avvio dei giochi dal programma), `avvia`. |
| `tice-home-comportamenti.js` | Striscia dei comportamenti in seduta, foglio, sezione. |
| `tice-home-correzioni.js` | Correzione a posteriori dei dati (sedute spostate in un'altra attività, dati fuori dal programma, `correggiDati`, traccia in `correzioni`). |
| `tice-home-grafici.js` | Vista `grafici` (periodo, schede con spiegazione, elenco a lato su computer, «Cambia grafico» su telefono) e celerazione per target. |
| `tice-home-tastiera.js` | Scorciatoie della seduta. |
| `tice-home-modalita.js` | Scelta/creazione di modalità e categorie in un foglio con ricerca. |
| `tice-home-import.js` | Vista `import` dei quaderni Numbers. |
| `tice-home-classifica.js` | Riordino modalità/categorie (vista `classifica`). |
| `tice-home-modulo-attivita.js` | Modulo dell'attività e dei target, abbinamento a set e giochi (`abbinaSet`, `moduloTarget`, `collegaTarget`, giochi senza set). |
| `tice-home-programma.js` | Vista `programma`, menu dei target, programmi di gruppo. |
| `tice-home-salvataggio.js` | Fine seduta: proposta del target successivo, unione delle attività «solo oggi», `salvaSeduta`, chi ha svolto. |
| `tice-home-giochi.js` | Gioco avviato direttamente → entra nella bozza di oggi; gancio su `DB.savePatient`. |
| `tice-programma.js` | Puro. Programma, attività, target, criterio, `seduta(...)` (crea la voce di `history`), task analysis, time delay, collegamento a set e giochi senza set (`PARAMETRI_GIOCHI`). |
| `tice-gioco.js` | Puro (prima di `app.js`). Più set insieme (`setIds`, `unisciSet`, `dettaglio`), gioco diretto in seduta (`aggiungiInBozza`, `applicaGioco`, `firma`), modalità derivate (`DERIVATE`). |
| `tice-azioni.js` | Puro. Gioco «Chi fa cosa» (soggetto + azione, varianti). |
| `tice-intensive.js` | Puro. Gioco «Intensive tact» (✓/E+/E-/✗, coda dei non autonomi). |
| `tice-data.js` | Puro. Data delle voci: `quando(giorno, ora)`, `spostaVoce`, `spostaGiornata`, `contenuto`. |
| `tice-modalita.js` | Puro. Dizionario modalità/categorie/sinonimi (di serie + del centro). |
| `tice-comportamenti.js`, `tice-note.js` | Puri. Dati e calcoli di comportamenti e diario (`TiceNote.allinea` riscrive `dailyNotes`). |
| `tice-import.js`, `numbers-reader.js` | Puri. Lettura dei file `.numbers` e trasformazione in programma e sedute. |
| `tice-stampa.js` | Puro. Griglie A4 da stampare. |
| `tice-turni.js` / `tice-turni-vista.js` | Dati dei turni (puro) / schermate `turni` e `turni-modello`. |
| `tice-cifra.js` | Puro (Web Crypto). Frase del centro, PBKDF2, AES-GCM, coppia RSA per consegnare la chiave. |
| `tice-unisci.js` | Puro. Fusione a tre vie di un bambino (`PER_ID`). |
| `tice-sync.js` | `Auth` (accesso Google), chiamate al custode, coda, giri di sincronizzazione, chiave, nomi delle persone, aule, turni, modalità. Espone `window.TiceSync`. |
| `tice-veloce.js` | Corsia veloce (Firestore): funzioni pure, motore, backend con SDK caricato da gstatic (`SDK_VERSIONE`). |
| `tice-centro.js` | Schermate account, persone e accessi, versioni, materiali, dispositivi, «Velocità del custode», riga «Corsia veloce»; chip e banner nella presa dati; ruolo → `limitato()` per le tirocinanti. |
| `tice-cartella.js`, `tice-diario.js` | Cartella del bambino (Giornate/Attività/Comportamenti) e diario. |
| `tice-morph.js` | Riconciliazione del DOM (`TiceMorph`). |
| `tice-pallino.js` | Pallino di stato della sincronizzazione nella barra. |
| `tice-pwa.js`, `sw.js` | Installazione, offline, proposta «Aggiorna». |
| `scc.js`, `scc-grafico.js`, `scc-viz.js` | Celeration chart: calcolo (puro), disegno, integrazione con i dati del bambino (`TiceSCCDati`, `patient.fasi`). |
| `dataviz.js`, `dataviz-extra.js`, `dataviz-tice.js` | Grafici: base dell'app personale ed estensioni (`vizDailyData`, costrutti `VIZ_CONSTRUCTS`). |
| `immagini-ai.js`, `varianti-ai.js`, `nvidia.js`, `pollinations.js`, `gemini.js` | Generazione di immagini (sez. 8.9). `immagini-ai.js` è puro. |

### App personale (ancora presente e usata)

`app.js` (temi, giochi, scorciatoie generali, `staScrivendo`), `game-modes.js` (i giochi), `state.js` (modalità di gioco `BUILTIN_MODES`, stato `state`), `patients.js` (cartella clinica vecchia, report), `db.js` (wrapper IndexedDB, `DB_VERSION` 5), `editor.js` (editor dei set), `backup.js`, `orario.js`, `ai-engine.js`, `scontorno.js`, `mask-editor.js`, `p2p-sync.js`, `offline-share.js`, `quick-share.js` (condivisioni dirette dell'app personale; la tirocinante non le ha), `firebase-sync.js` (**sincronizzazione storica con Firebase Realtime Database dell'app personale; NON è la corsia veloce**), `js/dataviz*.js`.

### Altro

| Percorso | Contenuto |
|---|---|
| `custode/core.js` | **Tutta la logica del custode** (regole di sicurezza, nessun servizio Google; gira anche nel mock). |
| `custode/Code.gs` | Collegamento a Google (Drive, LockService, CacheService, UrlFetch, proprietà dello script, `doGet`/`doPost`, funzioni da eseguire a mano: `configura`, `attivaRisveglio`, `impostaFirebase`…). |
| `custode/custode-completo.gs` | **Generato** (`node tools/componi-custode.js`) = `Code.gs` + `core.js`. Non si modifica a mano. È ciò che si incolla in Apps Script. |
| `custode/appsscript.json` | Manifest (scope OAuth: Drive, richieste esterne, trigger, email, **datastore**; app web «Esegui come: me», «Chi ha accesso: chiunque»). |
| `custode/backup/` | Custode di prima delle aule (`LEGGIMI.md`). |
| `firestore.rules`, `firebase.json` | Regole di Firestore pubblicate a mano in console; `firebase.json` configura solo gli **emulatori** per i test. |
| `tice-config.js` | Indirizzi non segreti (custode, client Google, blocco `firebase`). |
| `sw.js`, `build.js`, `manifest.webmanifest`, `privacy.html` | PWA, build, informativa privacy (nomina un'aula e un contatto del centro: da rivedere se cambiano). |
| `css/tice.css` (~1400 righe) | Tutto il Centro TICE. |
| `css/taccuino.css`, `css/tice-quaderno.css` | Temi Taccuino; aspetto «quaderno». |
| `css/styles.css`, `css/scc.css` | App personale; celeration chart. |
| `electron/` | App desktop (`main.js`, `preload.js`, `accesso-google.js` con loopback + PKCE, `rmbg.js`). |
| `native/`, `native-models/`, `NATIVE_NPU.md`, `scripts/`, `capacitor.config.json`, `ci/` | App Android (Capacitor), NPU, firma di debug per l'APK (la chiave di debug nel repository è pubblica per costruzione: `ci/README.md`). |
| `build/`, `img/`, `resources/` | Icone e immagini; `tools/genera-icone.js` le genera dal logo vettoriale. |
| `strumenti/apri-dati.html`, `tools/decifra_tice.py` | Aprire i dati cifrati senza l'app (serve la frase). |
| `.github/workflows/` | `pages.yml` (pubblicazione), `test-quaderno.yml` (test), `build.yml` (installatori desktop + Android), `android-tablet.yml` (APK tablet). |
| `tools/` | Test (`test-*.js`, `test-tutti.sh`, `test-firebase.sh`), `componi-custode.js`, `custode-mock.js`, import Python, generazione icone, guida PDF (`tools/guida/`), `pubblica-centro-tice.command`, scontorno su PC. |
| `firma-email.html` | Firma email del centro (logo pubblicato). |

---

## 6. Modello dei dati

### Dove stanno

- **IndexedDB `StimolatoreLessicaleDB`** (`js/db.js`, `DB_VERSION` 5): store `sets`, `patients` (chiave `id`), `tagImages`. I bambini sono sempre qui; `state.patients` (in memoria) contiene gli stessi oggetti e il resto dell'app li usa: **si lavora sugli oggetti di `state.patients`**, non su copie (`salvaPaziente` rimette l'oggetto nell'elenco dopo il salvataggio).
- **IndexedDB `tice-sync`** (solo `tice-sync.js`): store `pazienti` (`pid → { version, base }`; `base` = ultima copia sincronizzata, serve alla fusione) e `meta` (chiavi: `coda`, `io`, `cfg`, `persone`, `info`, `aulaDi`, `nuoviRiservati`, `modalita`). Il portachiavi con la chiave del centro e la coppia RSA del dispositivo li gestisce `tice-cifra.js` (la chiave è non esportabile sui dispositivi non admin).
- **localStorage** (preferenze e bozze, mai dati che devono sopravvivere in modo sicuro): `tice_bozza_<idBambino>` (bozza della seduta), `tice_stile` (`quaderno`/`classico`), `tice_morph`, `tice_operatore`, `tice_operatore_email`, `tice_aula`, `tice_aula_tutte`, `tice_modalita` (dizionario locale), `tice_etichette` (etichette del diario locali), `tice_turni`, `tice_turni_taglio`, `tice_gioco_in_seduta`, `tice_consegna_manuale`, `tice_veloce_*` (memoria della corsia veloce, p. es. `tice_veloce_silenzioso`), `tice:token`, `tice:utente`, `tice:sessione` (accesso). `sessionStorage`: `tice_lancio`.
- **Sul custode (Drive)**: `_config/` (accessi, cifratura, dispositivi, modalità), `Pazienti/<id>/paziente.json` + `versioni/`, `Pazienti/_elenco.json`, `Materiali/`, `Turni/` (sez. 7).

### Il bambino (`patient`)

Oggetto con i campi dell'app personale più quelli del Centro:
- `id`, `name`, `category`. Nome e categoria finiscono anche nella «etichetta» cifrata dell'elenco; l'**aula** non sta nel bambino ma nel record del custode (`aula`) e in `S.aulaDi[pid]`.
- **`history`**: array di sedute (vedi sotto).
- **`programma.attivita[]`**, **`comportamenti[]`**, **`diario[]`**, **`dailyNotes`**, **`fasi[]`**, `learnUnitStoriche`, `gruppo`/`membri` (programmi di gruppo, `eGruppo(p)`), `diarioVisti`.

### Una seduta (`history[i]`), creata da `TiceProgramma.seduta`

| Campo | Significato |
|---|---|
| `id` | `sx_…` |
| `date` | ISO (momento della seduta; per giorni passati vedi `TiceData.quando`) |
| `setId`, `setName`, `setCat` | `setName` = «Attività · Target»; senza set vero `setId` = `tice_<idTarget>` |
| `mode` | `'quaderno'`, `'quaderno_task'` (con `taskSteps`, `giri`), o il modo di un gioco (`'chi_cosa'`, `'intensive_tact'`, `'topologia_comp'`…), o `'comportamento'` |
| `correct`, `prompts`, `total`, `percentage` | ✓, E+/P, totale prove, % = ✓/totale |
| `rawV`, `rawP`, `rawX` | conteggi grezzi ✓, P (o E+ nell'echo), ✗ |
| **`rawE`** | E- (ecoica errata): **presente solo se > 0** |
| `risposte` | marcatore `'ecoico'` (lo mettono l'intensive tact e le voci una tantum che ne derivano) |
| `sequenza` | stringa delle risposte in ordine: V, P (E+), E (E-), X |
| `sessionType` | `independent` \| `timedelay` (+ `timeDelaySeconds`) |
| `attivitaId`, `targetId`, `fonte` | legame col programma; `fonte`: `'app'`, `'app-gioco'`, `'import'`… |
| `operatore` | nomi di chi ha svolto, separati da « + » (copia: la UI mostra il nome attuale) |
| **`operatoriEmail`** | array di email, parallelo ai nomi (la verità per risolvere il nome) |
| `misura`, `misuraNome` | quando l'attività ha più prese dati (`~idPresa` nell'id del set) |
| `mantenimento`, `fuoriStatistiche` | il dato si prende ma non entra nelle statistiche |
| `durationSeconds` | tempo di lavoro (attività cronometrate, SCC) |
| `note` | decisione/nota della seduta |
| `itemDetails` | per i giochi: `[{label, result, …}]` per stimolo (nel «Chi fa cosa» anche `azione`, `soggetto`, `varia`; nell'intensive tact `risposte: 'XEV'`, `prove`) |
| `setBreakdown` | per i giochi con più set: totali per set |
| `usesField`, `fieldSize` | giochi con field |
| `giocoFirma` | firma (data, modalità, set, punti) per evitare doppioni gioco → seduta |
| **`correzioni`** | `[{ campo: 'data', da, a, chi, il }]` o `{ il, da, chi }` per rinomini: traccia delle correzioni a posteriori |
| `opzioniGioco` | non sta sulla seduta: sta sull'attività e sul target (vedi sotto) |

Voci dei comportamenti (stesso `history`): `mode: 'comportamento'`, `comportamentoId`, `episodi`, `durataSecondi`, `minutiOsservati`, `dettaglio[]` (`{t, s?, i?, a?, c?, nota?}`), `fuoriStatistiche: true`. Anche zero episodi è un dato; «non osservato» non si salva.

### Programma

`programma.attivita[]`: `{ id (at_…), nome, area, descrizione, suggerimenti, cronometro, sessionType, criterio:{soglia,sedute}, prove, stato: attivo|sospeso|terminato, tdSeconds?, mode?, opzioniGioco?, modalita, variante?, mantenimento?, risposte?: 'ecoico', condizioni (✓/P/✗/E), field, misure[] (più prese dati/sottoattività), target[], origine, creato, modificato }`.
`target[]`: `{ id (tg_…), testo, stato: attivo|pianificato|criterio|repertorio|chiuso, inizio, fine, tdSeconds?, suggerimento?, passi?:[{id,testo}] (task analysis), setId?, setIds?[], mode?, opzioniGioco?, condizioni? }`.
Schema ufficiale nel commento in testa a `js/tice-programma.js` e in `moduloAttivita`.

### Echo to tact: E+ ed E-

Un'attività con `att.risposte === 'ecoico'` (o una presa dati con `tipo: 'ecoico'`) ha quattro risposte: ✓ (tact da solo, `v`, sequenza `V`), **E+** (lo ripete in ecoico, salvato come P: `p`, `P`, `rawP`), **E-** (ecoico richiesto ma non ripetuto correttamente: `e`, `E`, **`rawE`**) e ✗ (`x`, `X`, `rawX`). **E- è un dato a parte**, non confluisce in E+ né in ✗.
- Bozza: la voce ha `e` (può mancare nelle bozze vecchie: si legge sempre `(v.e || 0)`).
- Seduta salvata: `rawE` solo se > 0; `total` = ✓ + E+ + E- + ✗; `percentage` = ✓/`total`; `correct` = ✓; `prompts` = E+. Le LU contano E- come prova (`contaRisposte` → `{v,p,e,x}`); il criterio usa `correct`/`total`, quindi E- è non corretta.
- Dove compare: tasti e sequenza in seduta (`.tasto.en`, `.sequenza i.E`), riepilogo «✓ 6 · E+ 2 · E- 1 · ✗ 1» (`riepilogoEco`), campo `ecoNo` nel foglio «Correggi i dati», condizioni (`condizioni.E`), stampa, cartella (`.cr-eco`, `.cr-barra i.E`), grafici (`vizDailyData` → `e`), unione di sedute dello stesso giorno (`patients.js`).
- Colore: `--t-e` in `css/tice.css` (viola, `--cat-5`).
- **Come la cartella riconosce l'echo to tact**: `eEco(s, att)` in `tice-cartella.js` = attività con `risposte === 'ecoico'`, oppure `s.rawE > 0`, oppure `s.risposte === 'ecoico'`. Lo stesso criterio vale in `dataviz.js` (`eco`) e `patients.js`.
- Limite: nella celeration chart (tre serie V/P/X) E- è contata fra gli **errori**; nei grafici «prompt balance» E- non entra.

### Diario, note, comportamenti, nomi

- `diario[]`: `{ id (nt_…), data, il, testo, tag?, autore?, email?, operatoriEmail?, fissata?, modificato? }`. **`dailyNotes`** (un testo per giorno) è una **copia riscritta** dalle note (`TiceNote.allinea`) perché la cartella clinica vecchia e i report la leggono ancora: **non scriverla a mano**.
- `comportamenti[]`: definizioni (`nome`, `definizione`, `misura: frequenza|durata`, `intensita`, `antecedenti`, `conseguenze`, `obiettivo:{max,giorni}`, `stato`); schema nel commento di `js/tice-comportamenti.js`.
- **Chi ha svolto**: in sedute, comportamenti e note si salva sia il nome sia l'email. La UI mostra sempre il **nome attuale** risolto dall'email (`TiceSync.nomePersona`, `nomiSeduta`, `autoreNota`). Al cambio di nome l'app propone di aggiornare anche il testo delle sedute passate (`tice-centro.js`, `sostituisciNome`).
- `fasi[]`: cambi di fase manuali della celeration chart (`patient.fasi`, `{id (fs_…), data, etichetta, chiave, creato}`; `chiave` = `t:<idTarget>` o altro gruppo), sincronizzati e uniti per id.

### Bozza della seduta (`localStorage tice_bozza_<pid>`)

`{ pid, data, inizio, scelta?, ora?, voci:{ chiave → {v,p,e?,x,sequenza,operatore,targetId,sessionType,tdSeconds,esiti,gioco?…} }, extra:[idAttività], temp:[attività solo per oggi {id,nome,sessionType,fuori?,daGioco?}], comp:{ idComportamento → {episodi, inCorso, nonOsservato} }, operatore, … }`. Chiavi di `voci`: `idAttività` oppure `idAttività~idPresa`. Se la bozza è vuota viene cancellata (`salvaBozza`); `eliminaBozza` dopo il salvataggio. `scelta: true` = giorno scelto a mano (non si riporta a oggi).

### Data della seduta e correzioni di data

- `salvaSeduta` usa `TiceData.quando(b.data, b.ora)` per attività, comportamenti (anche gli orari degli episodi), giochi lanciati dalla seduta, note (`il`). L'ora reale si scrive solo se il giorno è oggi, altrimenti l'ora scelta o le 12:00. Un gioco avviato direttamente con una seduta aperta per un altro giorno resta nella cartella con la data di oggi (avviso).
- Cartella: «Cambia data e ora» nel dettaglio della seduta, «Cambia data della giornata» (icona calendario) sulla testata del giorno; conferma, «unisci» se nella data di arrivo ci sono già dati, «Annulla» nell'avviso. Le voci senza `id` lo ricevono prima dello spostamento (`TiceUnisci.assegnaId`), altrimenti sull'altro dispositivo restano doppie.

### Fusione fra dispositivi (`js/tice-unisci.js`)

A tre vie (`TiceUnisci.unisci(base, locale, remoto)`) con la `base` memorizzata per dispositivo. Le liste con `id` si uniscono per id (nessuna seduta si perde; cancellata da una parte e non toccata dall'altra resta cancellata). Gli oggetti si uniscono chiave per chiave; se cambia da entrambe le parti vince chi sta salvando.
`PER_ID = { 'history', 'programma.attivita', 'programma.attivita.target', 'fasi', 'comportamenti', 'diario' → true; 'learnUnitStoriche' → false }`.
**Se aggiungi un array di oggetti con `id` al bambino, aggiungilo a `PER_ID` e prova con `tools/test-tice-sync.js`**, altrimenti due dispositivi si sovrascrivono. I campi nuovi dentro seduta o target (`rawE`, `setIds`, `opzioniGioco`, `risposte`…) sono dati normali e non richiedono modifiche.

---

## 7. Sicurezza e sincronizzazione

### 7.1 Perché custode Apps Script + Drive cifrato end-to-end

Decisione di fondo: **il centro non ha un server proprio** (niente fondi, connessione lenta, nessuno che lo mantenga) e i dati sono clinici. Soluzione: l'app (PWA statica su GitHub Pages, gratis) cifra i dati sul dispositivo con una chiave che **solo il centro conosce**; un piccolo programma Google Apps Script (il «custode») gira con l'account del proprietario, controlla chi può fare cosa e scrive buste cifrate su un Drive condiviso. Il custode **non vede i dati** (riceve gzip + AES-256-GCM già cifrati con aad `tice:paziente:<id>`), pochi metadati restano in chiaro (id, versione, chi e quando, aula, riservato, condivisi). Il Drive può essere letto da amministratori del dominio: per questo la cifratura è end-to-end e la chiave non passa mai dal custode.

### 7.2 Cifratura, chiave del centro e consegna ai dispositivi

- La **chiave del centro** è una frase di 25 caratteri generata dall'app (`TiceCifra.generaFrase`); la conoscono solo gli admin. Derivazione PBKDF2-SHA256 (600 000 iterazioni) con sale in `_config/cifratura.json` (non segreto). Se si perdono **tutte** le copie della frase e tutti i dispositivi con la chiave, i dati sul Drive non si recuperano.
- **Fasi** (`S.fase` in `tice-sync.js`): `spento` (nessun custode in config), `fuori` (non entrato), `chiave` (admin che deve inserire la frase), `attesa` (non-admin che aspetta la chiave), `pronto`.
- **Consegna senza mostrarla.** Un dispositivo nuovo crea una coppia RSA-OAEP 3072 con parte privata non esportabile e registra la parte pubblica (`dispositivo.registra`); un admin lo abilita cifrando la chiave per lui (`consegnaChiavi` → `dispositivi.abilita`); il dispositivo la ritira (`ottieniChiave` → `dispositivo.chiave`) come chiave **non esportabile** (gli admin la ricevono esportabile per poterla consegnare ad altri). Chi aspetta controlla ogni 5 secondi nei primi minuti, poi più di rado (`avviaCicli`); gli admin consegnano quando `io.inAttesa > 0` o ogni 10 minuti, e hanno il tasto «Consegna la chiave a chi la aspetta» (`consegnaOra`).
- **Cambio della chiave**: `cambiaChiave` ricifra tutto; il custode rifiuta i salvataggi con la chiave vecchia (`chiave-cambiata`). Le versioni salvate prima restano con la chiave di allora (conservare anche la frase vecchia).
- **Revoca**: a chi viene disattivato o scade il custode cancella i suoi dispositivi (`revocaChiavi`) e l'app cancella i dati del centro (`cancellaDatiCentro`, dopo conferma con una seconda richiesta al custode).
- **Limite noto**: chi ha l'accesso e conoscenze tecniche potrebbe estrarre la chiave dal browser; si chiude cambiando la chiave. L'abilitazione automatica si fida dell'elenco accessi: gli admin vedono ogni dispositivo abilitato.
- Aprire i dati senza l'app: `strumenti/apri-dati.html` oppure `tools/decifra_tice.py` (serve la frase).

### 7.3 Accesso

Solo **ID token Google** (chi sei; nessun accesso a Drive o posta dell'utente). Il custode lo verifica a ogni richiesta (`verificaToken_` in `Code.gs`), accetta i token del client web e di quello desktop (`GOOGLE_CLIENT_ID_DESKTOP`). Dopo l'accesso il custode rilascia una **sessione firmata di ~30 giorni** (`sessione.crea`), così non si rientra con Google ogni ora. Desktop: browser di sistema con loopback + PKCE (`electron/accesso-google.js`). L'APK Android per ora non ha l'accesso al centro (serve il login nativo): su Android si usa la PWA.

### 7.4 Aule, ruoli, proprietario

- Id dell'aula di partenza: `principale` (`AULA_BASE`, in app e custode). Senza aule configurate esiste solo quella e «niente cambia».
- **Ruoli per aula** (`PERMESSI` in `custode/core.js`, l'unico posto da cambiare per modificarli): `admin`, `professionista`, `tirocinante`.

| Permesso | admin | professionista | tirocinante |
|---|---|---|---|
| `vediTutti` (tutti i bambini dell'aula) | sì | no (assegnati) | no (assegnati) |
| `registraSedute` | sì | sì | sì |
| `modificaSeduteAltrui` | sì | sì | no |
| `programmi`, `creaPazienti`, `importa` | sì | sì | no |
| `eliminaPazienti` (archivia) | sì | no | no |
| `pubblicaMateriali` | sì | sì | no |
| `eliminaMateriali`, `gestisciAccessi` | sì | no | no |

  Il ruolo si legge con `ruoloIn(u, aula)`; `puoIn(u, aula, permesso)` lancia `vietato`. Le app e i custodi precedenti alle aule usano il ruolo «più alto» (`ruoloPiuAlto`).
- **Il limite «le tirocinanti non modificano i programmi» lo applica l'app** (`limitato()` in `tice-centro.js`), non il custode: il contenuto è cifrato e il custode controlla chi può salvare un bambino, non cosa. La versione per le tirocinanti: presa dati, giochi, cartella in sola lettura; niente import, programmi, archivio set, impostazioni, condivisioni, export, report AI, sincronizzazioni dirette.
- Il **proprietario** (email dell'account su cui gira lo script, proprietà `PROPRIETARIO`, letta da `proprietario_()` in `Code.gs`) è sempre admin di tutte le aule, le crea e le vede tutte, e nessuno può chiuderlo fuori. La sua voce negli accessi vale **solo per il nome visualizzato**; un admin d'aula non la tocca (`unisciAccessiAdmin`). Gli admin d'aula vedono e gestiscono solo bambini, persone, dispositivi e turni delle loro aule (`accessiVisti`). Lo spostamento di un bambino fra aule (`paziente.aula`) lo fa chi amministra entrambe (`spostaAula`, `spostaAule`).
- **Accessi granulari**: a ogni persona si assegnano le aule con un ruolo e «Tutti i bambini» oppure un elenco di bambini; un accesso può avere data di scadenza (tirocini).
- **Bambini «non dell'aula»**: `riservato: true` e `condivisi: [email]`; li vede solo chi li ha creati e chi è in `condivisi`.
- **Turni**: una busta per settimana in `Turni/<aula>/<lunedì>.json` (aula base: `Turni/<lunedì>.json`); le persone dei turni a parte.

### 7.5 Il custode

Due file sorgente: `custode/core.js` (logica) e `custode/Code.gs` (Google). `custode/custode-completo.gs` è generato. Versione corrente `VERSIONE_CUSTODE = '2.0.0'` (`doGet` risponde `ok`, `servizio`, `versione`, `configurato`, `corsiaVeloce`).

**Azioni** (`azioni['…']` in `core.js`): `io`, `sincronizza.stato`, `cifratura.leggi|imposta`, `dispositivo.registra|chiave|togli`, `dispositivi.elenco|abilita`, `pazienti.elenco|leggi`, `paziente.leggi|crea|salva|versioni|versione|archivia|condivisione|aula`, `materiali.indice|set|mancanti|caricaImmagini|immagini|pubblica|elimina`, `modalita.leggi|aggiorna`, `turni.leggi|salva`, `persone.elenco`, `accessi.leggi|salva`, `manutenzione.ricostruisci|specchio`; `sessione.crea` (gestita in `gestisci`). Le richieste portano `v: 1`; alcune azioni sono «ripetibili» con un `rid` (la risposta si ricorda in cache per rispondere uguale a un reinvio dopo una risposta persa di Apps Script).

- **`io`** restituisce il profilo (`email`, `nome`, `ruolo`, `permessi`, `aule` con ruolo e permessi, `proprietario`, `scadenza`, `kid`, `cfg`, `inAttesa` solo per gli admin, `veloce`) e **`funzioni: ['riservati','aule','etichette','stato']`** più `'veloce'` quando la corsia è attiva: l'app guarda questa lista per sapere se il custode è aggiornato (`conAule`, `conRiservati`, etichette, `TiceVeloce`). **Se aggiungi una funzione che l'app deve poter rilevare, aggiungila qui.**
- **`sincronizza.stato`**: un giro = una richiesta (profilo + elenco). L'elenco torna solo se l'impronta (`impronta(voci)`: id, versione, eliminato, aula, riservato, creatoDa, condivisi) è cambiata; il giro «niente di nuovo» è una risposta di poche righe. L'app ha un ripiego se il custode è vecchio (`statoUnico = false`).
- **`persone.elenco`** (con `aula` opzionale): nome ed email delle persone attive non scadute che condividono almeno un'aula con chi chiede; il proprietario è sempre incluso. L'app lo tiene in cache (`meta 'persone'`); **`TiceSync.nomePersona(email, ripiego)`** risolve sempre il nome attuale (un «nome» uguale all'email = nessun nome assegnato; per l'utente corrente vale `S.io.nome`).
- **Conflitti**: `paziente.salva` porta `versioneBase`; se la versione sul custode è diversa risponde `conflitto` con il record attuale; `spingi` lo apre, unisce con `TiceUnisci.unisci(base, locale, remoto)`, salva in locale e riprova (fino a 4 volte).
- **Coda**: ogni salvataggio di un bambino condiviso va in `S.coda` (persistita in `meta 'coda'`) e parte entro pochi secondi; senza rete parte al ritorno (`online`). Giri periodici: ogni 90 s; in seduta e programma ogni ~20 s (`ultimoTira`); alla visibilità della pagina; con corsia veloce attiva ogni 5 minuti.
- **Versioni precedenti e RAFFICA** (`archiviaVersione`): si tengono le ultime 20 versioni e l'ultima di ogni giorno per 60 giorni (`VERSIONI`). Salvataggi della stessa persona entro 30 minuti (`BOZZE_MS`) sostituiscono la versione precedente; **entro 3 minuti (`RAFFICA_MS`) non si scrive nemmeno una nuova versione su Drive**, per rendere veloci i salvataggi a raffica.
- **Scritture rimandate** (`Code.gs`, archivio su Drive): un salvataggio normale scrive su Drive solo il file del bambino (2 operazioni Drive). L'elenco dei bambini e l'indice delle versioni (file ricostruibili) si aggiornano subito nella cache e su Drive al massimo ogni 10 minuti, o dal risveglio (`smaltisci`); le proprietà dello script (`RINVIATI`) ricordano cosa su Drive è indietro, così se la cache si perde il custode ricostruisce invece di fidarsi di Drive. Le versioni superate da eliminare aspettano il risveglio (senza risveglio: fino a 30 in sospeso, poi si eliminano subito).
- **Misure «Velocità del custode»**: ogni risposta porta `ms` e `fasi` (attesa lucchetto, letture, scritture, cache, altro, conteggi, file più lenti), mostrate in `tice-centro.js` nel riquadro «Velocità del custode › Dettagli». `tools/test-appsscript.js` conta le operazioni Drive per tipo.
- **Cache**: `CacheService` di Apps Script per accessi, chiave, elenco, dispositivi, materiali; la «generazione» cambia con `svuotaCache()`; `ricostruisciCache()` la svuota e ricostruisce l'elenco. **Cache di stato**: la «corsia rapida» dello stato (`scalda`, revisione `QT.CHIAVE_STATO_REV`) fa rispondere `sincronizza.stato` dalla cache.
- **Risveglio** (`attivaRisveglio` / `disattivaRisveglio`): un attivatore ogni 10 minuti, solo dalle 7 alle 21 (Europe/Rome), che tiene sveglio lo script, smaltisce le scritture rimandate, rilegge i file di configurazione, revoca gli accessi scaduti, scalda la cache e riallinea la corsia veloce (cancella anche le modifiche scadute di Firestore).
- Limiti dimensionali e validazioni (`bustaV`, `MAX_PAZIENTE` 30 MB di base64, `MAX_RISPOSTA` 8 MB…) stanno in `core.js`: oltre 8 MB per risposta `pazienti.leggi` si ferma prima e l'app richiede il resto.
- **Proprietà dello script** (valori non da committare): `CARTELLA_RADICE`, `GOOGLE_CLIENT_ID`, opzionale `GOOGLE_CLIENT_ID_DESKTOP`, `PROPRIETARIO` (scritta da `proprietario_()`), `FIREBASE_PROJECT_ID` (scritta da `impostaFirebase`), `GENERAZIONE_CACHE`, `RINVIATI`.
- **Funzioni da eseguire a mano nell'editor Apps Script**: `configura`, `attivaRisveglio`, `disattivaRisveglio`, `svuotaCache`, `ricostruisciCache`, `impostaFirebase('<progetto>')`, `riallineaFirebase`, `disattivaFirebase`.

### 7.6 Come si aggiorna il custode

1. Modifica `custode/core.js` e/o `custode/Code.gs` (mai `custode-completo.gs`).
2. `node tools/componi-custode.js` (rigenera). `node tools/componi-custode.js --verifica` fallisce se non è aggiornato: lo fa anche `test-tutti.sh`, quindi **se non rigeneri e committi il file generato, i test e la pubblicazione falliscono**.
3. Prova con `tools/test-custode.js` (logica, mock), `tools/test-appsscript.js` (Code.gs con servizi simulati) e `tools/test-tice-sync.js`.
4. Commit e push come sempre. **Poi avvisa l'utente** (regola 6 della sez. 3): incollare `custode/custode-completo.gs` al posto del codice in Apps Script, salvare, **Distribuisci › Gestisci distribuzioni › modifica (matita) › Versione: Nuova versione › Distribuisci**. L'URL `/exec` non cambia e l'app non va toccata. Controllo: aprire l'URL `/exec` (mostra `versione`, `configurato`, `corsiaVeloce`). Se cambia `custode/appsscript.json` (scope), va sostituito anche il manifest e l'utente riautorizza una volta.
5. Le app nuove devono funzionare anche con un custode non ancora aggiornato quando possibile (`statoUnico`, `io.funzioni`) e dire chiaramente quando una funzione richiede l'aggiornamento (p. es. etichette condivise: «per condividerle va aggiornato il custode del centro»).

**Backup**: `custode/backup/` contiene il custode com'era **prima delle aule** (`core-prima-delle-aule.js`, `custode-completo-prima-delle-aule.gs`, istruzioni in `LEGGIMI.md`); tornare indietro fa sparire le aule (tutti riprendono il ruolo più alto). Prima di una modifica rischiosa al custode metti lì una copia analoga con una nota su cosa si perde. I dati salvati non cambiano formato in modo irreversibile.

### 7.7 Corsia veloce (Firestore, facoltativa)

**Cos'è.** Una seconda strada in tempo reale accanto al custode: le modifiche arrivano agli altri dispositivi in circa un secondo e un dispositivo nuovo riceve la chiave del centro in un paio di secondi. **Il custode resta la base dei dati, l'archivio con le versioni e la riserva**: ogni dato passa sempre anche da lui, e qualunque errore della corsia (quota, rete, permessi, libreria non caricata) la spegne e l'app si comporta esattamente come prima. Senza blocco `firebase` in `tice-config.js` (o con custode non aggiornato) non esiste e non c'è nessuna riga nell'interfaccia.

**Perché.** Apps Script è lento a ogni salvataggio e nelle sincronizzazioni; per far vedere subito alle colleghe ciò che un'altra scrive (e per consegnare la chiave in fretta) serviva uno strato veloce senza costruire un server.

**Principi** (dettagli in `docs/firestore-progetto.md`, riusabili per PsyDiary):
1. Firestore non vede mai dati in chiaro: le buste sono quelle del custode; le regole decidono solo **chi riceve quali buste**.
2. **Fonte di verità dei permessi unica: il custode.** Le regole non leggono il Drive, quindi il custode scrive su Firestore una **copia degli accessi** (solo lui, via REST con `ScriptApp.getOAuthToken()` e scope `datastore`, che salta le regole; nessun client può scrivere `accessi/` e `pazienti/`). La funzione pura che calcola la copia (`copiaFirestore`, `specchia`, `riallinea` in `custode/core.js`) usa le stesse `utenteDa`/`vede` del custode: i test confrontano i due modelli.
3. **Le regole non sono filtri**: ogni query dell'app deve essere dimostrabile dalle regole (per aula con `aula ==` + `riservato == false`, per bambini con `pid in [≤30]`, un riservato alla volta). Una query più larga di quanto garantito è negata per intero.
4. Riserva automatica: quota `resource-exhausted` → spenta fino alla mezzanotte locale; altri errori → spenta per la sessione con tasto «Riprova» e ripartenza quando torna la rete.

**Schema** (`firestore.rules`, regione `europe-west8`, modalità produzione):

| Raccolta | Chi scrive | Contenuto |
|---|---|---|
| `accessi/{email}` | solo il custode | `email`, `attivo`, `scadeIl`, `proprietario`, `aule` (aula→ruolo), `vedeTutte[]`, `scrivono[]`, `gestisce[]`, `tutti`, `pazienti[]` |
| `pazienti/{pid}` | solo il custode | `aula`, `riservato`, `creatoDa`, `condivisi[]`, `eliminato` |
| `modifiche/{pid}` | client | `pid`, `aula`, `riservato`, `v`, `da`, `disp`, `ts`, `scade`, `n`: piccolo, si ascolta |
| `buste/{pid}` | client | stessi campi + `busta` (cifrata, identica a quella del custode): si legge solo se `v` è più nuova |
| `richieste/{dispositivo}` | client, a proprio nome | `email`, `aula`, `nome`, `pubblica` (RSA), `ts`, `scade` |
| `consegne/{dispositivo}` | un admin dell'aula | `email`, `kid`, `busta` (chiave del centro cifrata per quel dispositivo), `da`, `ts`, `scade`; legge solo il richiedente |

Un solo documento per bambino (l'ultima versione). Pulizia: `scade` = 3 giorni (richieste/consegne 2); la fa il risveglio del custode (e si può aggiungere un TTL su `scade`, **non configurato** nello stato attuale). Documenti oltre 900 000 caratteri di busta non si pubblicano (restano sul custode). Identità: `request.auth.token.email` verificata e provider `google.com`; Firebase Auth si collega con `signInWithCredential` usando lo stesso ID token Google (nessun secondo accesso visibile, nessun popup).

**Attivazione silenziosa**: se la corsia è spenta solo perché manca un ID token fresco, l'app prova One Tap con FedCM + `auto_select` + `login_hint` (`Auth.accessoSilenzioso` in `tice-sync.js`; `decidiSilenzioso`/`creaSilenzioso` in `tice-veloce.js`), una volta per sessione e al massimo una al giorno dopo un fallimento (`localStorage tice_veloce_silenzioso`). Non su desktop Electron, APK, sviluppo o senza HTTPS. Se fallisce resta il tasto «Attiva la corsia veloce» in `tice-centro.js`.

**Consegna della chiave in tempo reale**: il dispositivo nuovo scrive la richiesta con la sua chiave pubblica; un admin con l'app aperta (chiave esportabile) la riceve, controlla che la persona sia nell'elenco accessi e consegna la chiave cifrata. **Codice di verifica a 6 cifre** (primi 4 byte dello SHA-256 della chiave pubblica, modulo 10⁶) mostrato su entrambi i dispositivi: se un intermediario sostituisse la chiave pubblica i codici sarebbero diversi. Nelle impostazioni (Dispositivi) l'admin può scegliere «Consegna la chiave solo quando tocco Consegna» (`tice_consegna_manuale`). Il percorso via custode resta.

**Applicazione delle modifiche**: la busta ricevuta passa da `applicaRemoto` (decifra, unisce a tre vie con `tice-unisci.js`, aggiorna `version` e `base`) e si applica solo se `v` è più nuova; le proprie modifiche (`disp`) si ignorano. Con la corsia attiva l'invio parte dopo 0,8 s invece di 2,5 e i controlli periodici del custode si diradano.

**Attivazione (una volta, già fatta in produzione)**: `docs/firebase.md` (pubblicare le regole, autorizzare il client OAuth esterno, collegare Apps Script allo stesso progetto Cloud con `appsscript.json` aggiornato, schermata di consenso «Interno» o app in produzione, eseguire `impostaFirebase('<id progetto>')`, nuova versione della distribuzione). Libreria Firebase modulare da `https://www.gstatic.com/firebasejs/<SDK_VERSIONE>/` con `import()` dinamico (`SDK_VERSIONE = '13.1.0'` in `js/tice-veloce.js`: va aggiornata solo con una versione pubblicata da almeno due settimane).

**Quando cambi le regole** (`firestore.rules`): il file nel repository **non si pubblica da solo**: l'utente deve incollarlo in Console Firebase › Firestore › Regole › Pubblica. Prova prima con `sh tools/test-firebase.sh` (emulatori). **Quando cambia la copia degli accessi** (`copiaFirestore`) o altre funzioni del custode: rigenerare `custode-completo.gs`, avvisare l'utente di aggiornare il custode e, se serve, eseguire `riallineaFirebase()`.

**Limiti noti**: quota gratuita giornaliera (50k letture / 20k scritture); un solo documento `accessi` per persona (oltre ~1000 bambini assegnati a una persona servirebbe un'altra struttura: il custode già limita a 1000); una modifica offline parte al ritorno online; Firestore non è un archivio (la verità è il custode); niente App Check (la `apiKey` della configurazione web non è un segreto).

### 7.8 Alternative valutate e non scelte (con il perché)

| Alternativa | Esito |
|---|---|
| **Server proprio / VPS / mini PC** nel centro | Scartato: nessun fondo, connessione lenta del centro, nessuno che lo mantenga o lo aggiorni, rischio di perdita dati e di sicurezza. |
| **Cloudflare Worker come custode** (al posto di Apps Script) | Valutato e non scelto. Il motivo preciso non è scritto nel codice; ragioni evidenti: riscrivere il custode, trovare un altro luogo di archiviazione e uscire dall'ecosistema Google/Drive già in uso al centro (Workspace). (Un Worker di Cloudflare è invece usato per la generazione di immagini, sez. 8.9.) |
| **Accesso diretto dei dispositivi a Drive** (senza custode) | Scartato: serve lo scope Drive, «riservato» da Google e soggetto a verifica, e con gli account Gmail personali dei tirocinanti non è praticabile; inoltre ogni persona avrebbe accesso ai file. |
| **P2P WebRTC in rete locale** tra dispositivi | Valutato e **rinviato**: utile offline in sede, ma complesso (scoperta, NAT, sicurezza). L'app personale ha già `p2p-sync.js` (PeerJS) ma non è usata per il centro. |
| **Consegna della chiave via QR** (invece del giro RSA) | **Proposta e non ancora fatta**. |
| **Solo Firestore** (senza custode) | Scartato: serve un archivio duraturo con versioni, permessi e fallback gratuito; Firestore ha quote e le regole non leggono il Drive. Per questo Firestore è solo uno strato veloce e il custode la fonte di verità. |

---

## 8. Funzioni principali per area

### 8.1 Turni (schermata iniziale)

- Vista `turni` = **turni di oggi**: la giornata come sul foglio fatto a mano, con i bambini in colonna, le fasce orarie in riga e negli incroci chi prende il bambino (un terapeuta, un tirocinante o una coppia). Dal calendario si apre il bambino (stato della seduta sotto ogni nome). I turni si cambiano da «Modifica turni». Vista `turni-modello` = **settimana tipo** che si ripete; una giornata che nessuno ha toccato si costruisce dalla settimana tipo («virtuale») e alla prima modifica diventa propria.
- Dati (`js/tice-turni.js`, puro, `tools/test-tice-turni.js`): `settimana: { giorni: { 'AAAA-MM-GG': { bambini:[pid], da, a, fascia } }, voci: [{ id, pid, giorno, ora, durata, persone:[idPersona], nota }] }`, `persone: [{ id, nome, ruolo: terapeuta|tirocinante, email? }]`, `modello` (settimana tipo con `dow` 1..7). Si salva una settimana per volta (chiave = il lunedì), una busta per aula sul custode. Fasce da 50 minuti con 10 di pausa (14:10–15:00, 15:10–16:00…), inizio libero, ore a tagli, fine calcolata, orario preciso quando un bambino entra o esce a metà. Conflitti, copie e griglia da stampare.
- Le persone dei turni si allineano da sole a «Persone e accessi»; una persona scritta a mano che è utente del centro non compare due volte. «Chi ha svolto» la seduta si propone dal calendario dei turni oppure si sceglie al salvataggio.
- Pitfall: i tocchi sui turni si salvano **in coda, uno alla volta**; a schermo restano anche quelli non ancora confermati. Dopo un ricaricamento i turni si rileggono dal centro. La sincronizzazione dentro i turni aggiorna solo il segnale del collegamento, per non ridisegnare mentre si scorre.

### 8.2 Elenco dei bambini, aule, riservati

Vista `bambini` («Tutti i bambini», conteggio per aula), nuovo bambino (l'aula si fissa alla creazione), aule (`tice_aula`, `tice_aula_tutte`), spostamento di più bambini insieme, bambini «non dell'aula» (riservati). Modifica dati, eliminazione, «indietro» verso dove si era. Il chip dell'aula e il banner stanno in `tice-centro.js` (`chip`, `banner`, `nellAula`).

### 8.3 Seduta e presa dati (vista `seduta`)

- **Schermata**: attività del bambino con il target in corso (in evidenza, con l'evidenziatore del colore dell'attività), modalità come piccola etichetta nel colore della sua categoria, procedura se indicata, prove o percentuale. Tasti **✓ / P / ✗** (in un'attività echo to tact quattro: ✓ / E+ / E- / ✗); l'ultima attività toccata è marcata `.da-tastiera` (`segnaScelta`). Annulla sempre a portata. Date: la data della seduta è tappabile (date passate e ora, vedi sez. 6).
- **Tipi di risposta e misura**: percentuale (senza target il dato è in percentuale), **LU contate** (le prove aspettano di completare la LU, `att.prove`; entrano nei dati a blocchi completi; sottoattività con prove per LU proprie), più prese dati nella stessa attività (`~idPresa`, ognuna con il suo criterio), field (stimoli fra cui scegliere), prompt visivo a caselle, condizioni ✓/P/✗(/E) per target (sovrascrivono una per una quelle dell'attività, anche sui fogli stampati), mantenimento fuori dalle statistiche, **cronometro (fluency)**.
- **Time delay (T/D)**: i secondi stanno nel programma (per attività e target) e si cambiano in seduta (per oggi o da oggi in poi) con un tasto che passa anche a indipendente; annotati nei dati (`timeDelaySeconds`).
- **Task analysis**: «È una task analysis» con compito e passi direttamente nel modulo; in seduta si segna un passo alla volta (ogni passo è una LU) e si va avanti da soli; finito l'ultimo si ricomincia (altro giro). La seduta salvata ha `mode: 'quaderno_task'` con `taskSteps`.
- **Comportamenti**: striscia in seduta con modulo a riquadri; si conta +1 a ogni episodio oppure si avvia/ferma la durata; intensità, ABC; `Maiusc+1…9` toccano l'ennesimo comportamento; l'annulla toglie l'ultimo episodio (o ferma senza contarla la durata in corso); episodi nel riepilogo.
- **Note e diario**: la nota della seduta prima, la correzione dei dati in una sezione a parte con conteggi etichettati; foglio «Nota» da seduta; ogni nota è una **voce** di diario (autrice, ora, etichetta; due note dello stesso giorno non si sovrascrivono più); «Da tenere a mente», ricerca, stampa, etichette modificabili e condivisibili (richiedono il custode aggiornato).
- **Chi ha svolto**: dal calendario dei turni o scelto toccando le persone (una o più); si salva nome + email.
- **Fine seduta** (`tice-home-salvataggio.js`): riepilogo per attività (con «✓ · E+ · E- · ✗»), **proposta del target successivo** quando il criterio è raggiunto (`proponiProssimo`; non lo decide da sola), le **attività aggiunte solo per oggi** si uniscono a una del programma o diventano nuove (con modalità e target) o restano «una tantum», timbro a fine seduta. Il criterio conta una **giornata** anche se la seduta è divisa fra due persone (i salvataggi dello stesso giorno sono un punto solo, con le risposte sommate; vale anche nei grafici).
- **Apertura diretta del gioco**: su tablet e computer, toccare un'attività il cui target corrente è collegato a un set giocabile, **quando non ci sono ancora dati segnati**, apre direttamente il gioco (azione `apri-att` in `tice-home.js`, `schermoGrande()`); su telefono o con dati già segnati si resta nella scheda e il gioco si avvia da «Somministra con l'app».
- **Bozza** che sopravvive alle chiusure; «Scarta la seduta non salvata» nel menu ⋮ (solo se c'è qualcosa, con conto delle risposte e conferma); avviso per sedute non salvate di giorni passati. Il target segue subito il programma (passaggio al prossimo, modifiche dei colleghi) perché in seduta e programma la sincronizzazione controlla ogni ~20 s.
- **Correzione a posteriori** (`tice-home-correzioni.js`): foglio «Correggi i dati» (corrette e totale, E- ecoiche), spostare sedute già salvate in un'altra attività o in una nuova scegliendo giorni e target, «Dati fuori dal programma» da sistemare. Ogni correzione lascia traccia in `correzioni`.
- **Scorciatoie** (`tice-home-tastiera.js`, sempre dopo `staScrivendo`): `1/2/3` (o `V/P/X`) sull'ultima attività toccata o sulla TA aperta; in echo to tact `1` ✓, `2`/`P` E+, `3`/`E` E-, `4`/`X` ✗; `Z` o Backspace annullano; `S` o `→` saltano il passo, `←` torna indietro. Non agiscono con un foglio aperto o con Alt/Ctrl/Meta.

### 8.4 Programma (vista `programma`)

- Attività, target, criterio (soglia %, numero di sedute di fila), modalità/categoria (foglio con ricerca e filtro; si possono creare lì; rinomina/sposta/elimina in «Categorie e modalità»: le modalità in uso non si eliminano, le categorie solo se vuote), condizioni, field, procedura (prima «Variante»), set numerati («Set 1…5» e «+ Set successivo»), sottoattività, stato (attivo/sospeso/terminato), mantenimento, **programmi di gruppo** (`gruppo`/`membri`).
- **Modulo attività** (`tice-home-modulo-attivita.js`): riquadri con icone e anteprima dal vivo, tasti in seduta e dato a scelte visive, criterio come frase, opzioni che si aprono, riquadro «Gioco».
- **Collegare attività e target ai set e al gioco (anche a posteriori)**: i target si chiamano come si vuole; il collegamento è **in aggiunta** e non cambia mai `t.testo`. In programma accanto al target: «gioca con: <set>». Dove: riquadro «Gioco» del modulo (`att.mode`; spunta `g_collega` o tasto `data-g-collega`), tasto «Gioco e set n/m» (`collega-set`), menu del target («Collega a un gioco» con set o senza set, «Set del target»: cambia, aggiungi set insieme, scollega). Codice: `abbinaSet`, `scegliSet`, `cambiaSetTarget`, `collegaTarget`, `modoPerSet`, `elencoSet`/`agganciaElencoSet`; puro in `tice-programma.js`: `collegaSet`, `scollegaSet`, `suggerisciSet`. Collegando o scollegando, le sedute riconosciute solo dal nome o dal set prendono `targetId`. I suggerimenti (stesso nome, nome contenuto, stesso numero finale senza confondere 1 con 10; il numero da solo richiede la categoria dei set già collegati) **non si applicano mai senza conferma**.
- **Stampa** (`tice-stampa.js`): griglie A4 per la presa dati su carta, con le attività a più prese dati come sul quaderno, caselle `[X]`, condizioni ✓/P/✗, legenda echo, spazio oltre le prove previste, LU a scelta per attività.
- **Celerazione** accanto al target («×1,4») e «Andamento» dell'attività; menu del target → «Grafico e celerazione».
- Nuovo bambino → si apre il programma. Tasto per la cartella clinica nella seduta e nel programma.

### 8.5 Cartella (vista `cartella`, solo lettura)

Tre schede: **Giornate** (chi ha svolto, prove, percentuale, dettaglio della seduta con per ogni stimolo il risultato; riepilogo per persona; «Cambia data e ora» e «Cambia data della giornata»; stampa), **Attività** (scheda con andamento), **Comportamenti**. Cambio bambino senza uscire, soglie. La vecchia cartella clinica resta raggiungibile da «Report, Excel e strumenti avanzati» (`patients.js`). Per i giochi la scheda mostra `itemDetails` e `setBreakdown` (`foglioSeduta`, `dettaglioRisultatoGioco`). Scorciatoie di cartella in `tice-cartella.js` (dopo `staScrivendo`).

### 8.6 Grafici (vista `grafici`, `tice-home-grafici.js`)

Percentuali, **celeration chart (SCC)**, tre viste dei programmi (target nel tempo, target acquisiti, sedute al criterio), comportamenti (episodi all'ora). Periodo in chiaro, schede dei grafici con spiegazione e gruppi, elenco a lato su computer e «Cambia grafico» su telefono, una schermata per passare da un bambino all'altro con lo stesso grafico (da turni, elenco, menu), grafici a tutta larghezza su computer, testi ≥ 12 px e leggibili in scuro. Le sedute dello stesso giorno sono un punto solo. I contenitori dei grafici sono riempiti da altro codice dopo il disegno: devono avere `data-morph-salta`/`data-grafici`/`data-scc` (sez. 4).
**SCC** (`docs/grafici-scc.md`): scala logaritmica; ● corrette, △ aiuto, ✕ errori, un punto per giorno; celerazione per settimana (×/÷), precisione, variabilità (bounce); obiettivo e previsione se le prove sono fisse; vista settimanale (mediana); cambi di fase automatici (target, indipendente ↔ T/D, mantenimento) e manuali (`patient.fasi`); metodi Theil-Sen (predefinito), split-middle, minimi quadrati; fluency (attività cronometrate, «Al minuto»); CSV compatibile con OpenCelerator. Calcolo puro in `scc.js` (`tools/test-scc.js`).

### 8.7 Import dei quaderni Numbers (vista `import`)

Da «Importa quaderni» si scelgono uno o più `.numbers` (anche da Drive). Il file si legge **sul dispositivo** (`numbers-reader.js`, verificato cella per cella contro numbers-parser) e si controlla l'anteprima: bambino nuovo o esistente, attività, sedute, avvisi, **prove da confermare** (quando un dato non è certo l'import propone invece di inventare). Riconosce un foglio per area e una tabella per attività, target su più righe e paralleli, tabelle in percentuale e in conteggi, decisioni scritte a mano, «Learn unit giornaliere» e «Frequenze», programmi terminati, time delay in tutte le forme, date senza anno, strategia/tipo di dato/criterio scelti in anteprima, unione di un quaderno vecchio a un programma già creato. Reimportare lo stesso file sostituisce le sedute importate da quel file. Le modalità si ricondicono al dizionario del centro (`tice-modalita.js`); le colonne Echo non trasformano più l'attività in Echo to tact. Script Python di appoggio: `tools/import_numbers.py`, `tools/numbers-riferimento.py`.

### 8.8 Giochi (app personale integrata nel programma)

- **Collegamento attività ↔ gioco.** Un target collegato a un set ha `setId` (e `mode`, altrimenti `att.mode`). In seduta, «Somministra con l'app» (`lancia` in `tice-home.js`) apre il gioco con quel set e ricorda in `T.lancio` (anche in `sessionStorage`) attività e target; quando il gioco salva il bambino, `agganciaSalvataggi` mette `attivitaId`, `targetId`, `fonte: 'app-gioco'` sulle voci nuove. I giochi (`app.js`, `game-modes.js`) salvano in `p.history` (`setId`, `setName`, `mode`, `rawV/rawP/rawX`, `itemDetails`, a scenari `setBreakdown`) e chiamano `DB.savePatient`.
- **Set separati / insieme.** Nel foglio «Nuovi target» (`moduloTarget`), con due o più set: «Set separati» (un target per set) o «Set insieme»: un solo target con `setIds: [id…]`, `setId` = il primo, `testo` = nomi uniti da « + ». Funzioni `P.setIdsDi`, `P.setIdDi` (`'multi_a_b'`), `TiceGioco.idsSet`. Alla partenza `lancia` chiama `loadSetsTogether(ids)` (`app.js`): gli stimoli stanno in un unico elenco (`state.items`, con `_setId/_setName/_setCat`), `state.activeSetId = 'multi_…'`, `state.mergedSets` (da azzerare in `loadSelectedSet`/`filterSetsByMode`). A fine gioco `_doSaveSession` salva **una** seduta con il totale unito, `setBreakdown` e `itemDetails` con `setId/setName`. I giochi con un proprio modo di salvare (memory, ran intensivo, pool da tag…) non producono il dettaglio per set.
- **Gioco avviato direttamente** (`tice-home-giochi.js`): avvolge `DB.savePatient`; se il bambino è del Centro (`eDelCentro`; `localStorage.tice_gioco_in_seduta = '0'` lo spegne) e in `p.history` c'è una seduta appena salvata da un gioco (`TiceGioco.eSedutaGioco`: senza `id`, `attivitaId`, `fonte`; modalità non `quaderno*`/`comportamento`; di meno di un minuto fa), la toglie dallo storico **prima** del salvataggio e la mette **dopo** nella bozza di oggi (`aggiungiInBozza`): `b.temp` ha `{ id, nome: «Modalità – set», sessionType, fuori: true, daGioco: true }` e `b.voci[id] = { v, p, x, …, gioco: <seduta> }`. Se il salvataggio fallisce tutto torna com'era; se la bozza è di un altro giorno non si tocca. Niente doppioni (`TiceGioco.firma` vs `giocoFirma`). Avviso «Aggiunto alla seduta di oggi di …» con «Apri». Modificarla: titolo e modalità nelle opzioni della voce; «Cambia» (`destinazione-temp`) riapre «Dove vanno questi dati?» (`destinazioneTemporanea`): una tantum, unisci a un'attività, attività nuova; alla chiusura `salvaSeduta` chiama `TiceGioco.applicaGioco`. Se i conteggi sono cambiati a mano il dettaglio per set e stimolo decade (`dettaglioValido`).
- **«Chi fa cosa»** (modalità `chi_cosa`, `tice-azioni.js`; intraverbal con lo stesso soggetto/azione variati). Ogni immagine è una **carta** con `item.soggetto` e azione (`item.azione` o `item.label`); più immagini con la stessa coppia sono **varianti** (una a caso in gioco). Editor del set (`editor.js`): campo «Soggetto», pannello «Chi fa cosa» che raggruppa per soggetto e azione, «Assegna ai selezionati», «Distribuisci per azione», «+ variante», «da file», «+ azione». Tasto **«Varia: Soggetto | Azione»** (stato `state._azSogg`, `localStorage chi_cosa_varia`): *varia soggetto* → il field mostra soggetti diversi con la stessa azione («Chi beve?» → «nonno»); *varia azione* → lo stesso soggetto con azioni diverse. Field = numero di carte per turno (min 2). Il punteggio lo segna sempre chi somministra (V/X/P). Si salva `mode: 'chi_cosa'`, `itemDetails` con coppia azione + soggetto e `varia`. Compatibilità: `chi_lo_fa` e `cosa_fa` restano come **alias** di `chi_cosa` (`LEGACY_MODES`, `normalizzaModo`); le sedute vecchie si leggono. Limiti: la domanda usa l'azione come scritta (terza persona); nessun ordine fisso; la dimensione scelta vale per tutto il dispositivo.
- **«Intensive tact»** (`intensive_tact`, `tice-intensive.js`): tact con i **quattro dati** ✓ / E+ / E- / ✗ e gli stimoli non autonomi che tornano in fondo alla coda (interruttore «Ripresenta i non autonomi», `localStorage.it_ripresenta`); «Altro giro»; tasti `1/2/3/4` o `V/P/E/X`, Ctrl+Z. Modalità **derivata** da `tact`: vale per tutti i set con `tact` anche già salvati (`DERIVATE` in `tice-gioco.js`; `TiceGioco.modiDelSet`). Salva `rawE` solo se > 0, `risposte: 'ecoico'`, `sequenza`, `itemDetails` per stimolo (`risposte: 'XEV'`, `prove`), `setBreakdown` con `echoNo`. Limiti: nessun time delay né «salta»; il `result` per stimolo è la sola prima risposta.
- **Giochi senza set** (registro `PARAMETRI_GIOCHI` in `tice-programma.js`): `topologia_comp` (parametri `concetti` = vert/lat/dist/prof/cont/dim; `sub`; `hint`; `tag`), `memoria_lavoro` (`tema`, `span` 2–8) e i giochi a tag (`pool_random`, `pool_intraverbal`, `intruso`, `categorizzazione`, `ricorda`, `singolare_plurale`, `stroop_numerico`, `go_nogo`, `stroop_etichetta`: solo `tag`). Dati: `mode` e `opzioniGioco` sul **target** e/o sull'**attività** (quelli del target sovrascrivono; `giocoSenzaSet(att, t)` → `{mode, opz}`). Scelta nel modulo attività (due gruppi nella tendina: «Con un set dell'archivio» / «Senza set (con i suoi parametri)») e nel menu del target. `lanciaSenzaSet` apre il gioco senza chiedere un set; i parametri passano in `state.opzioniGioco` senza cambiare le preferenze salvate del gioco. Limiti: i giochi a tag diversi dalla topologia hanno solo i tag; memoria di lavoro non ha il numero di prove; «Collega i target ai set» non offre i giochi senza set.
- **Cerca-trova (`search_find`) vale con tutti i set** (`TiceProgramma.GIOCHI_OGNI_SET`): `modiDi` lo aggiunge sempre; se il set non ha immagini compare un avviso ma si può collegare.

### 8.9 Generazione di immagini AI e «Genera N varianti» (editor dei set)

- **Codice**: `immagini-ai.js` (`ImmaginiAI`, puro: catalogo modelli, corpi delle richieste, errori tipizzati, migrazione preferenze, `pianifica`, `eseguiVarianti`), `nvidia.js`, `pollinations.js` (Cloudflare, `CLOUDFLARE_WORKER_CODE`, `CAMPO_RIFERIMENTO`), `varianti-ai.js` (finestra «Genera varianti»), `gemini.js` (testi).
- **Gemini immagini, a pagamento** (dicembre 2026, mai provato con una chiave vera): `gemini-spesa.js` (puro: prezzi, periodi di rinnovo, tetto 9,50 $, prenota/conferma/libera; somme in millesimi di centesimo), `gemini-batch.js` (puro: richieste, risposte, piano delle mancanti di più set, lavori in Batch API a blocchi di 20), `gemini-ui.js` (schermate, consegna nei set, controlli all'avvio/ritorno/ogni 60 s solo se ci sono lavori). Modelli `gemini-nano-banana-3` (predefinito), `-2.1`, `gemini-3.1-flash-lite-image`; 1K 1:1; 0,0336 $ subito, 0,0168 $ batch. **Regole da non rompere**: la chiave è `gemini_img_key`, solo del dispositivo (mai in `CHIAVI_AI_CAMPI`, backup, condivisioni; mai usare `gemini_api_key` per le immagini); ogni POST a pagamento passa da `postPagato()`; il registro (`gemini_img_lavori`, solo testi) si scrive prima dell'invio e un invio incerto si cerca per `display_name` prima di rimandarlo; la consegna riempie solo carte senza foto e aggiorna anche l'editor aperto. Test: `test-gemini-batch.js` (in `test-tutti.sh`), `test-gemini-browser.js` (a mano, ~15 s, Gemini finto).
- **Errori** tipizzati `.tipo`: `chiave`, `quota`, `limite`, `filtro`, `modello`, `rete`, `server`, `altro`; messaggi in italiano; la generazione in blocco si ferma su `quota` e `chiave`.
- **NVIDIA** (novembre 2026): endpoint `https://ai.api.nvidia.com/v1/genai/<org>/<modello>`, Bearer con **la chiave dell'utente nell'app**; modelli `flux.2-klein-4b` (veloce, predefinito), `flux.3-image-klein` (qualità), `flux.1-schnell`, `flux.1-dev`, più quelli trovati attivi con «Aggiorna». Nessun modello NVIDIA accetta un'immagine di riferimento. Modelli ritirati (`NVIDIA_RITIRATI`) migrano automaticamente. **Dal browser non è raggiungibile (CORS): serve l'app Android (CapacitorHttp).**
- **Cloudflare Workers AI** tramite un **Worker dell'utente** (`*.workers.dev`, già nella CSP): JSON `{prompt, width, height, model, steps?, seed?, images?}`; modelli `flux-1-schnell` (veloce), `flux-2-klein-4b` (qualità), `flux-2-klein-9b`, `flux-2-dev` (accettano immagini di riferimento, multipart), `leonardo/lucid-origin`, `leonardo/phoenix-1.0`. Piano gratuito 10.000 neuroni/giorno. **I campi multipart per i riferimenti non sono documentati**: il Worker usa la forma più probabile (`input_image_0`, …) e `CAMPO_RIFERIMENTO` si corregge in un punto. Il Worker risponde `{image, rif}`; se l'app ha mandato riferimenti e `rif` manca, il Worker è vecchio e la finestra avvisa. **Chi ha già un Worker deve ricopiare il codice nuovo** (stato attuale: da ri-incollare dopo l'ultimo aggiornamento, sez. 11).
- **Genera N varianti**: tre ingressi nell'editor (icona «clone» su ogni riga, «genera N con AI» sulla carta del pannello «Chi fa cosa», «N varianti per azione» sul soggetto) → `apriVariantiAI(gruppi)`. **Le varianti non sono ritocchi della stessa immagine** (decisione dell'utente): sono N immagini nuove coerenti col *concetto* («nonno» → N signori anziani diversi). La finestra chiede quante (1–12), generatore, modello, riferimento (spento di default, solo FLUX.2 Cloudflare), **elenco delle N descrizioni modificabili** (tipo: automatico/persona/azione/persona che agisce/oggetto; «Altre idee»; «Scrivile con l'AI» se c'è un modello di testo), testo comune, stile fisso, «Scontorna dopo». `tipoConcetto` decide per lessico (`PERSONE`, `VERBI`); `descriviConcetto` costruisce descrizioni **in inglese** variando etnia, capelli, abbigliamento, luogo, angolo; un **seme diverso** per immagine. In sequenza; **Annulla** lascia finire l'immagine in corso; si ferma alla prima quota/chiave e a tre errori di fila; un contenuto filtrato salta solo quella variante; ogni immagine riuscita si salva subito e si aggiunge in fondo.
- **Da provare con le chiavi vere (non è stato possibile)**: Cloudflare FLUX.2 con riferimento dopo aver ripubblicato il Worker; `steps` di Klein 9B/Dev; NVIDIA `flux.3-image-klein` (tempo, `cfg_scale`) e `flux.2-klein-4b`; SD3 Medium e SDXL; quota Cloudflare finita (messaggio e stop) e contenuto filtrato.

- **Descrizioni per Gemini**: `GeminiBatch.componiPrompt(testo, stile, ctx)` manda solo la descrizione visiva; parola, categoria e altre carte del set (`ctx`) servono solo a `chiarisciSenso`, che le passa al modello di testo. Prima dell'invio «Che cosa disegnare» fa rivedere e correggere le descrizioni. Il nome del set non esce mai.

**Scritte nelle immagini.** Il prompt per Gemini (`componiPrompt` in `js/gemini-batch.js`) descrive solo ciò che si vede e vieta ogni scritta: mai rimetterci «card», parola italiana, categoria o nomi vicini, perché il modello li disegna. Il senso delle parole ambigue lo risolve prima `chiarisciSenso` (`js/gemini-ui.js`) con il modello di testo. Per le immagini già fatte c'è `js/pulisci-immagini.js`: gratis e sul dispositivo; riconosce le file di pezzettini staccate dalla figura in alto o in basso (serve uno sfondo uniforme), con tocco e pennello per il resto. Prove: `tools/test-pulisci-immagini.js`, `tools/test-set-browser.js`.

**Scontorno di più set.** `scontornaPiuSet(ids)` (stesso file, barra di selezione dell'archivio): solo immagini senza scontorno, base e varianti; rapido, misto o AI sul dispositivo; salva set per set.

**Set eliminati.** Un set con `centro` va eliminato con `TiceMaterialiSync.eliminaSet/eliminaLocale` (`js/tice-centro.js`), mai con il solo `DB.deleteSet`, o il controllo automatico lo riscarica. Gli id tolti da un dispositivo stanno in `tice_materiali_tolti` (si riprendono da «Materiali del centro»); quelli eliminati dal centro che qualcuno ha scelto di tenere in `tice_materiali_tenuti`. Un set sparito dal centro non si ripubblica da solo.

### 8.10 Centro, persone e aule (`tice-centro.js`)

Viste `account`, `persone`, `versioni`, `materiali`, `dispositivi`:
- **Collegamento con il centro**: accesso Google, stato della sincronizzazione, «Mostra la chiave» (admin), «Cambia la chiave», **riga «Corsia veloce: attiva/spenta (motivo)»** con tasto «Attiva la corsia veloce», **«Velocità del custode»** (ultime misure con dettagli), cancellazione dei dati del centro dal dispositivo.
- **Persone e accessi**: email Google, nome, ruolo per aula, accesso fino al, bambini assegnati («Tutti» o elenco), attivo/disattivo, «Togli dall'elenco»; il proprietario può darsi un nome visualizzato. Al cambio nome l'app propone di aggiornare le sedute passate. Aule: creazione (solo il proprietario), ruolo per aula.
- **Dispositivi**: elenco (persona, tipo, ultimo accesso), «Togli», consegna della chiave. **Versioni precedenti** di un bambino: confronto (sedute, ultima seduta, attività) e ripristino. **Materiali del centro**: set pubblicati sul Drive (immagini e audio per impronta SHA-256; niente SVG).
- Menu: aspetto «quaderno» o «classico» (`tice_stile`), tema, schermo intero (automatico su telefono al primo tocco, mai su computer), giochi e archivio set (app personale).

### 8.11 Dizionario modalità del centro

`tice-modalita.js` riconduce i nomi dei quaderni («TACT», «Intensive tact», «Echo to TACT», «Mandi si/no»…) a **modalità** dentro **categorie**; il resto è **procedura**. Il dizionario del centro (condiviso dal custode: `modalita.leggi|aggiorna`, cache `tice_modalita`) vince su quello di serie. `dataviz.js`/`tice-modalita.js` elencano anche i tre nomi del gioco «Chi fa cosa» (costrutto Intraverbale); `intensive_tact` sta nel costrutto «Denominazione» (`VIZ_CONSTRUCTS`).

---

## 9. UI e stile

- **Temi**: `taccuino` (carta, chiaro) e `taccuino-scuro` (inchiostro) in `css/taccuino.css`; **Taccuino è il predefinito**. Font `--f-display` (Gloock), `--f-testo` (Archivo), `--f-mano` (La Belle Aurore). L'attributo `data-theme` sulla radice cambia tema: ogni componente nuovo va controllato in **entrambi**. Aspetto «quaderno» (`css/tice-quaderno.css`, prefisso `.tq-`) attivo solo con `:root[data-theme^="taccuino"][data-tice-stile="quaderno"]`; l'aspetto «classico» (`tice_stile`) deve restare invariato: ogni regola nuova del quaderno va dentro quel selettore.
- **CSS del Centro** (`css/tice.css`): prefissi `.tice-` (contenitore, barra, fogli, avvisi), `.tt-` (turni), `.cr-` (cartella), `.ma-` (modulo attività), `.gr-` (grafici), `.nt-` (note), `.comp-` (comportamenti), `.campo-` (campi), `.it-*` (intensive tact, in `styles.css`), `.cf-` (chi fa cosa). `.tice` imposta le variabili locali (`--t-v`, `--t-p`, `--t-x`, `--t-e`).
- **Variabili e colore**: usare `--text-primary`, `--accent-color`, `--success-color`, `--danger-color`, `--warning-color`, `--ink-rgb`, `--cat-1…6`, mai colori fissi dove esiste una variabile. Verde/ocra/rosso **solo** per risposte e percentuali; i colori di categoria come evidenziatore, non come riempimento (`docs/DESIGN.md`, sez. 2 e 9 di quel file). Nel tema scuro i tasti di risposta sono chiari con testo d'inchiostro.
- **Dimensioni**: bersagli di tocco ≥ 44 px (≥ 74 px per i tasti di risposta, ≥ 72 px nell'intensive tact, a quattro colonne anche su telefono), testi dei grafici ≥ 12 px, contrasto AA. Lavorare sempre per telefono e computer; controllare layout stretto e largo. Il colore non è l'unica informazione.
- **Accessibilità**: i fogli sono `role="dialog" aria-modal="true"`; gli avvisi `role="status"`/`aria-live="polite"` (errori `role="alert"`); i pulsanti con sola icona hanno `aria-label`; i tasti a due stati `aria-pressed`. Il morph conserva il focus: **non rimontare un campo mentre si scrive**.
- **Tastiera**: regola d'oro **mai mentre si scrive**: `window.staScrivendo(e)` (in `js/app.js`) è vera se il bersaglio, l'elemento attivo o un elemento del percorso dell'evento è `INPUT`, `TEXTAREA`, `SELECT` o modificabile (`contentEditable`, quindi anche gli editor delle note). **Ogni gestore di tasti deve chiamarla per primo** (lo fanno `tice-home-tastiera.js`, `tice-cartella.js`, `app.js`); in passato le lettere D, F, V, P, X, S, Z sparivano dal testo delle note. Nel gioco (`handleShortcuts` in `app.js`): V, X, P (T/D), D (penna), F (schermo intero), L (blocco), E (etichette), S (salta), Ctrl+Z (annulla); nell'intensive tact `1/2/3/4` e `V/P/E/X` e `E` non nasconde le etichette.
- **Dispositivi**: telefono Android (PWA, schermo intero automatico, gesto/tasto «indietro» gestito), tablet e computer. L'APK e l'app desktop esistono ma l'APK non ha l'accesso al centro.
- Design system completo e istruzioni per un'AI: `docs/DESIGN.md` (condiviso con PsyDiary).

---

## 10. Test e verifica

### Comandi esatti

| Cosa | Comando | Note |
|---|---|---|
| **Tutti i test** (gli stessi della pubblicazione) | `NODE_PATH=/opt/node22/lib/node_modules sh tools/test-tutti.sh` | Si ferma al primo errore. Dura circa un minuto. |
| **Prova nel browser** | `NODE_PATH=/opt/node22/lib/node_modules node tools/test-app-browser.js` | Playwright + Chromium (nell'ambiente di sviluppo Chromium sta in `/opt/pw-browsers`); senza Playwright la prova viene saltata. Usa un `tice-config.js` finto (custode vuoto), dati inventati, `serviceWorkers: 'block'`; fallisce su qualunque errore di pagina. **Lenta (parecchi minuti)**: lanciala in background e aspetta. Non è in `test-tutti.sh`. |
| **Screenshot** | `TICE_SHOT=<cartella> NODE_PATH=… node tools/test-app-browser.js` | Salva schermate nominate (es. `chi-fa-cosa.png`, `varianti-ai.png`, `cartella-gioco-senza-set.png`, versioni telefono/tablet, chiaro/scuro). `TICE_DEBUG=1` stampa dettagli e il messaggio d'errore completo. |
| **Corsia veloce con emulatori** | `sh tools/test-firebase.sh` | Serve Java e Node; la prima volta installa `firebase-tools@15`, `@firebase/rules-unit-testing`, `firebase@13.1.0` in `~/.cache/tice-firebase` (o `FB_DIR=<cartella>`) e scarica l'SDK da gstatic. Prova le regole contro il custode vero per ogni ruolo/aula/riservato/scadenza, richiesta e consegna della chiave e, se c'è Playwright, due browser con l'app vera. **Non è in `test-tutti.sh`** e non chiama mai il progetto vero. Con `firebase.json` (emulatori su 127.0.0.1:8085 Firestore, 9099 Auth). |
| **Solo il custode** | `node tools/componi-custode.js --verifica`; `node tools/test-custode.js`; `node tools/test-appsscript.js` | `test-custode.js` (~1050 righe) usa `tools/custode-mock.js` (`archivioSuDisco`): permessi, aule, conflitti, versioni, cifratura delle buste. `test-appsscript.js` esegue `Code.gs` con servizi Google simulati e **conta le operazioni Drive**. |
| **Sintassi** | `node --check <file>` | Se non puoi lanciare il browser, almeno questo sui file toccati. |
| **Build** | `TICE_CSP=1 node build.js` | Produce `www/` (ignorata da git). La CI controlla anche che `www/sw.js` contenga `"./index.html"`. |

### Che cosa fa `tools/test-tutti.sh`

1. `node tools/componi-custode.js --verifica` (il file unico del custode è aggiornato).
2. Esegue nell'ordine `tools/test-<nome>.js` per: `custode`, `appsscript`, `tice-gioco`, `tice-azioni`, `tice-intensive`, `immagini-ai`, `tice-collega`, `tice-giochi-liberi`, `tice-veloce` (senza rete), `tice-note`, `tice-sync`, `accesso-desktop`, `tice-import`, `tice-modalita`, `tice-stampa`, `orario`, `tice-turni`, `tice-ta`, `tice-td`, `tice-lu`, `tice-eco`, `tice-comportamenti`, `tice-data`, `scc`.
3. `node --check` su `js/numbers-reader.js`, `js/tice-*.js`, `state.js`, `patients.js`, `dataviz.js`, `gemini.js`, `immagini-ai.js`, `varianti-ai.js`, `nvidia.js`, `pollinations.js`, `editor.js`, `app.js`, `tice-config.js`, `sw.js`, `electron/*.js`.

**Un test nuovo va aggiunto a mano all'elenco in `test-tutti.sh`**, altrimenti non gira (né in locale né nella pubblicazione). Fuori elenco (si lanciano a mano): `test-numbers-reader.js`, `test-firebase.js`, `test-firebase-browser.js`, `test-app-browser.js`.

| Test | Cosa copre |
|---|---|
| `test-custode.js` | regole del custode: ruoli, aule, riservati, conflitti, versioni, cifratura, copia Firestore |
| `test-appsscript.js` | `Code.gs` con servizi simulati, operazioni Drive per salvataggio |
| `test-tice-sync.js` | cifratura, consegna della chiave, fusione fra dispositivi (`tice-unisci`) |
| `test-tice-veloce.js` | motore della corsia veloce con backend finto |
| `test-tice-import.js`, `test-numbers-reader.js` | import dei quaderni Numbers |
| `test-tice-lu.js`, `-td.js`, `-ta.js`, `-eco.js` | learn unit, time delay, task analysis, echo to tact (E-) |
| `test-tice-gioco.js`, `-azioni.js`, `-intensive.js`, `-collega.js`, `-giochi-liberi.js` | più set, chi fa cosa, intensive tact, collegamento a set e giochi, giochi senza set |
| `test-tice-data.js` | date, spostamento di voci e giornate, fusione fra due dispositivi |
| `test-tice-note.js`, `-comportamenti.js`, `-modalita.js`, `-stampa.js`, `-turni.js`, `test-orario.js`, `test-scc.js` | moduli puri omonimi |
| `test-immagini-ai.js` | richieste di ogni modello, errori, migrazione, il Worker vero con binding finto, ciclo delle varianti |
| `test-accesso-desktop.js` | accesso Google dell'app desktop (finto) |
| `test-app-browser.js` | nuovo bambino → attività → seduta (tastiera, comportamenti, annulla) → salvataggio → nota/diario → grafici → cartella; poi passi per «Chi fa cosa», intensive tact, collegare ai set, giochi senza set, generatori di immagini (con `fetch` intercettato), telefono e tablet |
| `test-firebase.js`, `test-firebase-browser.js` | regole e due browser su emulatori |

### Il mock del custode (per provare a mano su due dispositivi senza Google)

```
node tools/custode-mock.js --dev --porta 8799 --dati <cartella fuori dal repo> --proprietario <email-di-prova>
```
Usa la **stessa** `core.js` del custode vero con file su disco. Opzioni: `--dev` (accesso finto «Accedi come…»; apri due finestre/profili per due dispositivi), `--porta` (di serie 8787), `--dati` (di serie `.custode-dati`, ignorata da git), `--statico` (cartella dell'app, di serie la radice; il mock genera il suo `tice-config.js` che punta a sé), `--proprietario`, `--client-id <ID>` (login Google vero verificato in locale), `--guasti 0.3` (perde a caso il 30% delle risposte, come Apps Script), `--firestore 127.0.0.1:8085 --progetto demo-tice [--auth 127.0.0.1:9099]` (copia degli accessi nell'emulatore). Solo email di prova; l'amministratore di prova di serie è `admin@centro.test`.

### Quando e come scrivere un test

- Logica pura (`js/tice-*.js` UMD, regole del custode) → test Node `tools/test-<nome>.js`, e aggiungilo a `test-tutti.sh`. Stile dei test esistenti: `ok(condizione, 'messaggio')` con riepilogo finale «N riuscite, M fallite» ed `exit 1` se fallisce.
- Schermate/percorsi principali → aggiungi un passo a `tools/test-app-browser.js` (usa `ok()` e `TICE_SHOT`), con dati inventati.
- Nuovi campi con `id` nel bambino → test in `test-tice-sync.js` sulla fusione.
- Non provato in locale, per definizione: **accesso Google vero, Apps Script reale (`Code.gs` solo con servizi simulati), Firestore reale, servizi di immagini con chiavi vere, installazione PWA su telefono**. Dillo.

### Aspetti della CI

`.github/workflows/test-quaderno.yml` (Node 20): job `test` (esegue `sh tools/test-tutti.sh` e la build con service worker) e job `browser` (Playwright 1.56.1 + Chromium, `timeout-minutes: 20`, non blocca la pubblicazione). Parte su push a `claude/quaderno-tice` solo se cambiano certi percorsi (`custode/**`, `electron/**`, `css/tice.css`, `index.html`, `js/patients.js`, `js/app.js`, `js/dataviz.js`, `js/tice-*.js`, `js/orario.js`, `js/numbers-reader.js`, `strumenti/**`, `sw.js`, `build.js`, `tools/test-*.js`, `tools/custode-mock.js`): **non include** `firestore.rules`, `tools/test-tutti.sh`, `tools/componi-custode.js`, `css/taccuino.css`, `css/tice-quaderno.css`, `js/state.js`, `js/game-modes.js`, `js/editor.js` ecc. Il workflow di pubblicazione invece esegue sempre tutti i test.

---

## 11. Pubblicazione e configurazione esterna

### 11.1 GitHub Pages

- Il sito è su **GitHub Pages** dal repository **`StefanoNevePsy/centro-tice`** (spostato dal vecchio nome `Ampliamento-Lessicale`; il push col vecchio nome funziona ancora per il reindirizzamento: nel checkout di lavoro `git remote -v` mostra ancora il vecchio nome). Indirizzo: `https://stefanonevepsy.github.io/centro-tice/`. Sorgente di Pages: «GitHub Actions» (impostato una volta in Settings › Pages).
- `.github/workflows/pages.yml` («Deploy su GitHub Pages») parte a ogni **push su `claude/quaderno-tice`** (e `main`) o a mano (`workflow_dispatch` con campo `branch`). Passi: checkout → **`sh tools/test-tutti.sh`** (se un test fallisce **non si pubblica** e online resta la versione di prima) → `TICE_CSP=1 node build.js` (genera `www/`) → upload → `deploy-pages` con **due ripetizioni** (30 e 60 secondi) se GitHub risponde «No artifacts named github-pages». `concurrency: pages` (un deploy alla volta).
- Altri workflow: `test-quaderno.yml` (sez. 10), `build.yml` («Build Desktop & Android»: installatori `.dmg`/`.exe`, scaricabili dagli Artifacts, non firmati con certificato a pagamento; l'app desktop non si aggiorna da sola e richiede `googleDesktopClientId`), `android-tablet.yml` (APK; senza accesso al centro).
- `tools/pubblica-centro-tice.command`: doppio clic su Mac che lancia il workflow con `gh`.
- L'app installata si aggiorna da sola: il service worker scarica la versione nuova e `tice-pwa.js` mostra «Aggiorna».
- **Dopo il push conviene controllare l'esito** con `gh api repos/StefanoNevePsy/centro-tice/actions/runs?branch=claude/quaderno-tice` (la CLI `gh` porcellana non funziona; usare `gh api` REST) e, per i job, `gh api repos/StefanoNevePsy/centro-tice/actions/runs/<id>/jobs`.

### 11.2 Stato osservato al 30 novembre 2026

- «Deploy su GitHub Pages» **riuscito** su tutti gli ultimi push (incluso `3c9b234`).
- «Test Quaderno TICE» risultava **in errore** sugli ultimi push (almeno le ultime nove esecuzioni), ma ho verificato che è il job **`browser`** a fallire, **allo step «Playwright e Chromium»** (installazione del browser, non un test dell'app); il job `test` (tutti i test + build) riesce. Non blocca la pubblicazione. Da indagare: probabile rete/timeout nell'installazione di Chromium sul runner, versione di Playwright, o `--with-deps`. In locale (30 novembre 2026, a `3c9b234`) `tools/test-app-browser.js` passa («332 riuscite, 0 fallite», alcuni minuti) e `sh tools/test-tutti.sh` passa («24 riuscite, 0 fallite» per l'ultimo test, «Tutti i test superati»).

### 11.3 Custode Apps Script (configurazione completa, una volta)

Vedi anche `docs/configurazione.md` (vecchia in parte). Stato reale in 11.5.
1. **Drive condiviso** `Centro TICE — Dati` con la cartella `Dati`; membri solo il proprietario e un amministratore di riserva (Gestore). Annotare l'**ID della cartella** (la parte dopo `folders/` nell'indirizzo).
2. **Client OAuth «Applicazione web»** (Google Cloud › Google Auth Platform › Client) con origini JavaScript autorizzate `https://stefanonevepsy.github.io` (e `http://localhost:8787` per le prove). Opzionale: client «App desktop» (Client ID e secret nell'app). L'app chiede solo nome ed email.
3. **Progetto Apps Script** «Custode Centro TICE»: impostazioni → mostrare `appsscript.json` → incollare `custode/appsscript.json`; incollare `custode/custode-completo.gs` in `Code.gs`; **Proprietà script**: `CARTELLA_RADICE` (ID cartella), `GOOGLE_CLIENT_ID` (e opzionale `GOOGLE_CLIENT_ID_DESKTOP`); eseguire `configura` (autorizza Drive e richieste esterne; «non verificata» → Avanzate → Vai a…).
4. **Distribuisci › Nuova distribuzione › App web**: «Esegui come: me», «Chi ha accesso: **Chiunque**» (la porta è aperta ma il custode controlla l'identità a ogni richiesta). Copiare l'URL `/exec` in `tice-config.js` (`custodeUrl`) e il Client ID in `googleClientId`, commit sul branch. Verifica: aprire l'URL `/exec` → `{"ok":true,"servizio":"custode Quaderno TICE","versione":"2.0.0","configurato":true,…}`.
5. **Primo accesso** dall'app con l'account del proprietario → «Crea la chiave del centro» → frase di 25 caratteri da **conservare in due posti** (file scaricato, stampa in luogo chiuso, gestore di password), **mai** in chat/email, né data a colleghe e tirocinanti. Poi «Persone e accessi» per abilitare le persone; gli altri dispositivi ricevono la chiave da soli.
6. **Facoltativo ma consigliato**: `attivaRisveglio` (attivatore ogni 10 minuti 7–21).
7. Se il dominio blocca «Chiunque» per le app web, chi amministra il dominio deve consentire le app web di Apps Script accessibili a chiunque.

### 11.4 Altre configurazioni esterne

- **Firebase / Firestore (corsia veloce)**: `docs/firebase.md` (passi 1–6). In sintesi: pubblicare `firestore.rules`; autorizzare in Authentication › Google il client OAuth esterno come «ID client da progetti esterni»; collegare Apps Script **allo stesso progetto Cloud** («Cambia progetto» col numero del progetto) con `appsscript.json` aggiornato (scope `datastore`); schermata di consenso **Interno** (Workspace) oppure pubblicata in produzione (mai in «Test»: le autorizzazioni scadono ogni 7 giorni); eseguire `impostaFirebase('<id progetto>')`; **Nuova versione** della distribuzione. Il blocco `firebase` in `tice-config.js` (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) non è segreto.
- **Cloudflare Worker per le immagini**: l'utente crea un Worker con il binding AI e incolla `CLOUDFLARE_WORKER_CODE` (mostrato nell'app, in `js/pollinations.js`); l'app lo chiama dal dominio `*.workers.dev`. Dopo ogni modifica del codice del Worker nell'app va **ri-incollato** nel Worker.
- **NVIDIA**: chiave dell'utente inserita nell'app (Impostazioni); chiamabile solo dall'app Android.
- **Istruzioni da incollare a ChatGPT** (modo di lavorare dell'utente): scrivere i passi numerati, indicando per ciascuno la schermata della console, il valore da inserire e cosa si vedrà; **mettere un punto di conferma esplicito prima di ogni operazione che interrompe il servizio** (cambio progetto Cloud, nuova versione della distribuzione, cambio regole, cancellazione di dati). Non includere chiavi né frasi nel testo.

### 11.5 Stato attuale della configurazione (fine novembre 2026)

| Elemento | Stato |
|---|---|
| Repository | `StefanoNevePsy/centro-tice`; Pages attivo; push dal vecchio nome funziona |
| Custode Apps Script | proprietario = account Workspace del centro; collegato al progetto Cloud `black-nucleus-510308-f9` (numero `829054606350`); schermata di consenso **Interno**; risveglio **attivo**; distribuzione aggiornata (**versione 20** al momento della configurazione Firebase). **Deve ricevere l'ultima versione del custode se `custode/` è stato modificato dopo** (verificare con l'URL `/exec`: campi `versione` e `corsiaVeloce`) |
| Firebase/Firestore | progetto `black-nucleus-510308-f9`, Firestore `europe-west8` modalità produzione, regole di `firestore.rules` pubblicate, Auth Google attivo, dominio `stefanonevepsy.github.io` autorizzato, client OAuth esterno `838795760240-…` (progetto Cloud di PsyDiary `psydiary-510307`) autorizzato come «ID client da progetti esterni». **TTL non configurato** (pulizia dal risveglio del custode). Corsia veloce attivata dall'utente sul proprio dispositivo; attivazione silenziosa per gli altri |
| Generazione immagini | NVIDIA: chiave dell'utente nell'app, raggiungibile solo dall'app Android (CORS); Cloudflare: Worker dell'utente, **da ri-incollare** il codice aggiornato per le immagini di riferimento |
| CI | Pages ok; job `browser` di `test-quaderno.yml` in errore sull'installazione di Chromium |

Se `firestore.rules` è cambiato dopo la pubblicazione fatta dall'utente, **va ripubblicato** in console. Non c'è modo di verificare dal repository lo stato reale delle console: chiedere o far controllare.

---

## 12. Storia sintetica delle decisioni

Il repository comincia a febbraio 2026 come **app personale** (giochi per tablet Android: set, editor, scontorno AI, grafici, cartella clinica; luglio 2026: integrazione NVIDIA). Il Centro TICE nasce il 28 settembre 2026 sul ramo `claude/quaderno-tice`. Cronologia grossolana (date dai commit):

| Quando | Decisione / sviluppo | Perché |
|---|---|---|
| 28–29 set | Documento di progetto, **import dei quaderni Numbers** nel browser, **custode Apps Script** con logica condivisa (`core.js`) e testata, presa dati e programmi nell'app completa, **cifratura end-to-end** con chiave del centro consegnata ai dispositivi senza mostrarla, versione semplice per le tirocinanti | Dati clinici sul Drive del centro senza che Google o gli amministratori del dominio possano leggerli; passare dai quaderni Numbers a dati strutturati |
| 29–30 set | App installabile e offline, accesso Google dall'app desktop, **celeration chart** e cronometro fluency, tema Taccuino | Uso in seduta senza rete; stesso linguaggio visivo di PsyDiary |
| 2 ott | Content Security Policy sul sito pubblicato | Limitare da dove si carica codice e verso chi si inviano dati |
| 5–6 ott | Tema Taccuino predefinito su tutta l'UI, **modalità e categorie del centro** (dizionario condiviso), griglie A4 da stampare, **schermata iniziale = turni di oggi** | Uniformare i nomi dei quaderni; il foglio dei turni a mano era il vero punto di partenza |
| 9–11 ott | Aspetto «quaderno», sessione di 30 giorni, programmi di gruppo, bambini riservati, Pages automatico a ogni push, guida PDF | Meno accessi ripetuti sul telefono; privacy dei casi riservati |
| 29 ott–4 nov | Seduta che segue subito il programma, **comportamenti problema**, **aule con ruoli per aula**, **backup del custode prima delle aule** (4 nov) | Più sedi/gruppi nello stesso centro, con un rollback sicuro |
| 11–12 nov | Diario a voci, sincronizzazione in una richiesta sola + impronta, salvataggi a raffica, **prova automatica nel browser**, pubblicazione solo se i test passano, **cartella nuova**, **refactoring di `tice-home.js` in file `tice-home-*.js`**, **ridisegno parziale con `TiceMorph`**, grafici riorganizzati, nomi uniformi, proprietario con nome | Velocità percepita, niente lampeggi, codice mantenibile |
| 13 nov | Custode più rapido a riposo, «Velocità del custode», **salvataggi con meno operazioni Drive** (scritture rimandate), **corsia veloce Firestore**, attivazione silenziosa | Apps Script è lento: modifiche visibili in ~1 s agli altri; il custode resta la verità |
| 19 nov | Più set insieme in una attività, gioco diretto nella seduta di oggi, sedute in data passata e correzione di data | Realtà del lavoro: sedute registrate dopo, giochi usati fuori programma |
| 26 nov | Collegare attività e target a giochi e set (anche a posteriori), **E- (ecoica errata)** come quarto dato, **Intensive tact** | Nuova richiesta clinica dell'echo to tact con quattro esiti |
| 30 nov | **«Chi fa cosa»** come una sola modalità con «Varia: Soggetto \| Azione», modelli NVIDIA/Cloudflare aggiornati e «Genera N varianti», giochi senza set nel programma, cerca-trova con tutti i set | Intraverbal con varianti; generare molte immagini diverse per concetto |

Decisioni trasversali (con il perché):
1. **Nasce come ramo dell'app personale**: i dati restano compatibili con cartella clinica, grafici ed export vecchi (le sedute del programma sono voci `history` normali).
2. **Cifratura end-to-end con custode cieco**: il Drive può essere letto da amministratori del dominio.
3. **Fusione nell'app, non nel custode**: il custode non legge i dati; `tice-unisci.js` con la `base` per dispositivo.
4. **Accesso solo con ID token Google**; sessione lunga rilasciata dal custode; desktop con browser di sistema; l'APK senza accesso al centro (usare la PWA).
5. **Turni come foglio fatto a mano** (settimana tipo, ore da 50 minuti).
6. **Modalità e categorie del centro** per uniformare i nomi dei quaderni; «Procedura» al posto di «Variante».
7. **Prestazioni**: `sincronizza.stato` in una richiesta, impronta dell'elenco, RAFFICA, cache, risveglio, scritture rimandate, e poi corsia veloce. Principio: misurare (riquadro «Velocità del custode»).
8. **Corsia veloce solo come strato**: regole che rispecchiano i permessi del custode, copia accessi scritta solo dal custode, riserva automatica.
9. **Pubblicare solo se i test passano**, con tentativi ripetuti sul deploy.
10. **Indietro del telefono**: ogni schermata e ogni foglio sono voci vere della cronologia; dalla schermata iniziale non si esce.
11. **Le varianti delle immagini AI sono N immagini nuove coerenti col concetto**, non ritocchi (richiesta dell'utente).
12. **Modalità derivate** (`intensive_tact` da `tact`) e **alias** (`chi_lo_fa`, `cosa_fa` → `chi_cosa`) per non obbligare a risalvare set e per leggere le sedute vecchie.

---

## 13. Problemi noti, limiti, debiti tecnici, idee aperte, prossimi passi

### Problemi e debiti tecnici

- **CI**: job `browser` di `test-quaderno.yml` fallisce sull'installazione di Chromium (sez. 11.2). Il filtro dei percorsi di quel workflow è incompleto (sez. 10).
- **`tice-home.js` ancora grande (~2070 righe)**: vista bambini, vista seduta, azioni di base e disegno stanno lì. Un terzo passo di refactoring è possibile con lo stesso schema (`tice-home-*.js` + `estendi`). `game-modes.js` (6000+ righe), `patients.js`, `app.js` (4000+) sono dell'app personale e molto grandi.
- **La prova nel browser non è in `test-tutti.sh`** e non blocca la pubblicazione; è lenta; serve Playwright. Estenderla a turni e persone.
- **Accesso Google vero, Apps Script e Firestore reali non si provano in locale**: il mock verifica `core.js`, non i servizi Google; `test-appsscript.js` prova solo il collegamento con servizi simulati; i test Firebase usano gli emulatori.
- **`build.js`** contiene una funzione morta e sbagliata (`copyRecursiveSync` con `Math.join`, sostituita da `copySafeRecursiveSync`): da togliere.
- **`firestore.rules` e il custode non si pubblicano da soli**: dipendono dall'utente; rischio di divergenza fra repository e produzione.
- **TTL di Firestore non configurato**: la pulizia dipende dal risveglio del custode (attivo).
- **Documentazione vecchia**: `docs/quaderno-tice.md` e `docs/configurazione.md` da aggiornare (aule, riservati, comportamenti, diario a voci, cartella nuova, morph, corsia veloce, progetto Cloud reale). Questo file va tenuto aggiornato a ogni lavoro importante.
- **`privacy.html`** nomina un'aula e un contatto specifici del centro: da rivedere se cambiano.
- **App personale e Centro nello stesso repository**: `package.json` ha ancora nome `stimolatore-clinico`, versione 40, descrizione «Terapia Attiva»; l'`appId` di Electron e Capacitor è `it.centrotice.app`. `PRODUCT.md` descrive l'app personale.
- **Librerie esterne via CDN** (Firebase 9.23.0 compat, PeerJS) restano nell'`index.html` per le funzioni dell'app personale; la corsia veloce usa invece Firebase modulare 13.1.0 con `import()` dinamico. Non confonderle (`firebase-sync.js` ≠ `tice-veloce.js`).
- **Segreti nel repository**: nessuno noto; il keystore di debug in `ci/` è pubblico per costruzione. `tice-config.js` contiene solo valori non segreti.

### Limiti dichiarati delle funzioni

- **Cifratura**: chi ha accesso e competenze potrebbe estrarre la chiave dal browser; si risolve cambiandola. Perdendo tutte le copie della frase i dati non si recuperano. Il limite «le tirocinanti non modificano i programmi» è dell'app, non del custode. Dopo modifiche a mano ai file del Drive il custode può usare copie in cache per qualche ora: `svuotaCache`.
- **Etichette del diario condivise** e altre funzioni richiedono il custode aggiornato; finché non lo è, l'app salva sul dispositivo e lo dice.
- **Echo to tact**: nella celeration chart E- è contata fra gli errori; nei grafici «prompt balance» E- non entra.
- **Chi fa cosa**: domanda costruita con l'azione come scritta; punteggio sempre segnato da chi somministra; nessun ordine fisso né scene; la dimensione «Varia» vale per dispositivo; in «Varia soggetto» il field contiene solo soggetti con la stessa azione.
- **Intensive tact**: nessun time delay né «salta»; il dettaglio per stimolo ha solo la prima risposta (la sequenza completa è in `risposte`); se unito a un'attività non echo il marcatore resta sulla seduta; se si spegne la riproposizione a metà, le prove già date non rientrano; non c'è un'opzione per spegnere la modalità su un singolo set (è derivata).
- **Giochi senza set**: i giochi a tag diversi dalla topologia hanno solo i tag come parametri; memoria di lavoro senza numero di prove; con «personaggio fisso» il personaggio si sceglie comunque in gioco; senza tag nel target la topologia usa le immagini di tutti i tag (servono ≥ 2); le sedute di un target senza set giocate direttamente restano «una tantum»; «Collega i target ai set» non li offre; `intraverbal_scenari` e altri giochi con set non sono «con qualsiasi set».
- **Gioco diretto**: se la bozza è di un altro giorno la seduta resta nella cartella con la data di oggi; con unione a un'attività con risposte già presenti i conteggi si sommano e il dettaglio non si conserva; le LU contate non conservano il dettaglio.
- **Immagini AI**: descrizioni in inglese; riconoscimento del tipo per lessico (parole fuori lessico = oggetto, correggibile dal menu del tipo); l'annullo non interrompe la richiesta di rete in corso; il riferimento non è mai usato con NVIDIA né con Schnell/Leonardo; **nessuna chiamata reale provata** (mancano le chiavi); i campi multipart del Worker per i riferimenti sono ipotizzati.
- **Corsia veloce**: quota gratuita giornaliera; documenti > 900 000 caratteri solo sul custode; un solo documento `accessi` per persona; offline le modifiche partono al ritorno.
- **APK Android**: senza accesso al centro. **App desktop**: richiede client OAuth «App desktop» e non si aggiorna da sola; installatori non firmati.
- **Cerca-trova**: nel menu dei set dentro il gioco restano solo i set con `search_find` fra le modalità, anche se dal programma vale con tutti.

### Idee aperte e prossimi passi suggeriti (in ordine di utilità)

1. **Sistemare il job `browser` della CI** (installazione di Chromium) e aggiungere `firestore.rules`/`tools/*.sh` ai percorsi del workflow.
2. **Aggiornare `docs/configurazione.md` e `docs/quaderno-tice.md`** con aule, corsia veloce e il progetto Cloud reale (sez. 11.5); togliere `CONTINUARE-IL-LAVORO.md` o ridurlo a rimando a questo file.
3. **Consegna della chiave via QR** (proposta, non fatta).
4. **P2P WebRTC in rete locale** (valutato, rinviato).
5. **Accesso nativo per Android** (APK con accesso al centro).
6. **TTL di Firestore** su `scade` per `modifiche`, `buste`, `richieste`, `consegne` (oltre alla pulizia dal risveglio).
7. **Terzo refactoring di `tice-home.js`**; estendere la prova nel browser a turni e persone.
8. Verificare con le chiavi vere i punti in sez. 8.9; ripubblicare il Worker di Cloudflare.
9. Verificare che il custode in produzione sia all'ultima versione (`/exec` → `versione`, `corsiaVeloce`).
10. Eventuale statistica «prompt balance» con E-; time delay nell'intensive tact; ordine fisso/scene in «Chi fa cosa» (limiti sopra).

---

## 14. Lista di controllo prima di consegnare un lavoro

1. `NODE_PATH=/opt/node22/lib/node_modules sh tools/test-tutti.sh` passa. Se hai creato un test nuovo, è in `test-tutti.sh`.
2. Se hai toccato la UI: `node tools/test-app-browser.js` passa (è lenta: in background) e hai **guardato la schermata** (`TICE_SHOT`) in tema chiaro e scuro, telefono e computer. Modifiche estetiche importanti: prima mostrate all'utente.
3. Se hai toccato il custode: `node tools/componi-custode.js` eseguito, `custode/custode-completo.gs` incluso nel lavoro, `--verifica` passa, e **l'utente è stato avvisato in modo chiaro di aggiornare il custode** (incolla + Nuova versione della stessa distribuzione, mai una nuova). Se hai toccato `firestore.rules`: avvisarlo di ripubblicarle.
4. Nuovo file JS: aggiunto a `index.html` nel punto giusto dell'ordine (sez. 4); se è caricato dal service worker non serve altro (`build.js` elenca i file da sé). Nuovi servizi esterni: aggiunti alla CSP di `build.js`.
5. Nuovo campo-lista del bambino con `id`: aggiunto a `PER_ID` in `js/tice-unisci.js` con un test in `test-tice-sync.js`.
6. Ogni gestore di tasti chiama `staScrivendo(e)` per primo; testo dell'utente solo dentro `h` (escape).
7. Compatibilità: i campi nuovi sono facoltativi e le sedute/dati vecchi si leggono come prima (come `rawE` presente solo se > 0).
8. `git status` senza credenziali, `.numbers`, `import-*.json`, `.custode-dati/`; nessun dato clinico vero nei test; nessuna frase del centro in file o log; nessun identificativo di modello nel messaggio di commit oltre alle righe di attribuzione.
9. Il risultato dei sotto-agenti è **verificato da te** (diff letto, test, prova nel browser) prima di dire «fatto»; il lavoro a metà dei sotto-agenti non si committa.
10. Commit in italiano e push **solo** su `claude/quaderno-tice`; poi controllare che «Deploy su GitHub Pages» sia andato a buon fine.
11. La risposta all'utente: in italiano, senza gergo, cosa cambia per chi usa l'app, cosa non si è potuto provare, e (se serve) cosa deve fare lui fuori dal repository.
12. Aggiornato questo `HANDOFF.md` se è cambiato qualcosa di strutturale.

---

## 15. Incongruenze trovate durante la stesura

Ho confrontato i documenti esistenti con il codice (stato `3c9b234`). In caso di differenza ho seguito il codice.

| Dove | Cosa dice | Cosa risulta nel codice |
|---|---|---|
| `docs/CONTINUARE-IL-LAVORO.md`, sez. 5 | l'elenco di `test-tutti.sh` finisce con `tice-comportamenti`, `scc` | lo script include anche `tice-collega`, `tice-giochi-liberi`, `tice-veloce`, `tice-eco`, `tice-data`, e il `node --check` copre anche `immagini-ai.js`, `varianti-ai.js`, `nvidia.js`, `pollinations.js`, `editor.js` |
| `docs/CONTINUARE-IL-LAVORO.md`, sez. 2 (ordine degli script) | non cita `tice-data.js` né `tice-veloce.js`; mette `firebase-sync.js` fra le estensioni di schermata | entrambi sono in `index.html` (`tice-data.js` fra i puri, `tice-veloce.js` dopo `tice-sync.js`); `firebase-sync.js` è la sincronizzazione **Realtime Database dell'app personale**, non la corsia veloce |
| `docs/CONTINUARE-IL-LAVORO.md`, intestazione e sez. 4–5 | «circa 380 commit», ultimo commit sul proprietario; `tice-home.js` ~1950 righe; `test-custode.js` ~770 righe | 396 commit, ultimo `3c9b234`; `tice-home.js` 2066 righe; `test-custode.js` 1054 righe |
| `docs/CONTINUARE-IL-LAVORO.md`, sez. 4 | `io.funzioni = ['riservati','aule','etichette','stato']` | in più `'veloce'` quando `amb.specchio` è attivo; `io` restituisce anche `veloce: { progetto }` |
| `docs/CONTINUARE-IL-LAVORO.md`, sez. 9 | «Tre pagine di documentazione vecchie» | ne elenca due (`quaderno-tice.md`, `configurazione.md`) |
| `docs/configurazione.md`, passi 2–3 e 5 | crea un progetto Cloud «Centro TICE», schermata di consenso **Esterno** per il client OAuth; ruoli senza aule; nessun cenno alla corsia veloce | nella realtà il client OAuth del centro sta nel progetto Cloud di **PsyDiary**; lo script Apps Script del custode è collegato al progetto `black-nucleus-510308-f9` con consenso **Interno**; esistono aule e corsia veloce (`docs/firebase.md`) |
| `docs/quaderno-tice.md`, tabella ruoli | tre ruoli senza aule né bambini riservati | ruoli per aula, riservati, `PERMESSI` in `custode/core.js` (sez. 7.4); `eliminaMateriali` e `gestisciAccessi` solo admin |
| `docs/quaderno-tice.md`, «Dove sta cosa» | elenca solo i file originali | mancano tutti i `tice-home-*`, `tice-veloce`, `tice-turni*`, `tice-cartella`, ecc. (sez. 5) |
| `docs/firebase.md`, passo 4 | TTL consigliato | **non configurato** (stato attuale); la pulizia è del risveglio |
| `PRODUCT.md` | descrive «Ampliamento Lessicale» (tema scuro predefinito, WebView Android) | il predefinito del Centro è il tema Taccuino (chiaro «carta»); resta valido solo per l'app personale |
| `package.json` | nome `stimolatore-clinico`, versione 40, descrizione «Terapia Attiva» | il prodotto è «Centro TICE» (`appId` `it.centrotice.app`); i metadati sono ereditati |
| `build.js` | due funzioni di copia | `copyRecursiveSync` è morta e contiene un errore (`Math.join`); si usa `copySafeRecursiveSync` |
| `.github/workflows/test-quaderno.yml` vs `docs/CONTINUARE-IL-LAVORO.md` | il job `browser` «avvisa» ma «non blocca» | vero, ma risulta **sempre in errore** per l'installazione di Chromium, quindi non avvisa più su regressioni reali |
| `privacy.html` | informativa con un'aula e un contatto del centro | non verificabile dal codice se sono ancora corretti |

Dalla lettura non sono emerse incongruenze fra i nomi di funzione/campo citati in `CONTINUARE-IL-LAVORO.md` e il codice nelle parti che ho verificato a campione (`PER_ID`, `rawE`, `operatoriEmail`, `apri-att`, `lancia`, `lanciaSenzaSet`, `staScrivendo`, azioni del custode, `PERMESSI`, `VERSIONI`, `RAFFICA_MS`, `SDK_VERSIONE`). Le descrizioni molto dettagliate dei giochi (sez. 8.8–8.9) le ho riprese dal documento precedente e verificate solo nei nomi principali: se qualcosa non torna, vale il codice.

---

*Fine del documento. Verificare sempre il codice prima di fidarsi di un dettaglio: questo file è una mappa, non il territorio.*
