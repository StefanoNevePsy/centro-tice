# Mappa rapida del codice · Centro TICE

Indice sintetico delle sezioni principali del codice (file, funzioni e ID DOM) per orientarsi subito senza rileggere i file interi.

---

## 1. Giochi (vecchia app integrata nel tema Taccuino)

- **Struttura HTML**: `index.html`
  - Barra superiore (`.app-topbar`): ritorno alla presa dati (`.tice-torna`), selettore bambino (`#patient-dropdown`), pulsante Archivio (`#lib-count`), menu secondario `#header-more-menu` (Impostazioni, Cartella avanzata, Manuale, Schermo intero, Sync personale, Privacy).
  - Barra controlli (`.controls-row`): attività (`#mode-dropdown`, `#mode-select`), set (`#set-dropdown`), tag per modalità pool (`#tag-selector-wrapper`), Field (`#num-stimuli`), controlli secondari (`#grid-size`, `#variant-select`, `#session-type-toggle`, `#td-seconds-ctrl`), riavvia (`.ctrl-restart-btn`).
  - Stage di gioco (`#game-stage`): canvas puntatore (`#pointer-canvas`) e launchpad interattivo (`#games-launchpad`) mostrato quando non c'è un gioco attivo.
  - Controlli flottanti (`.global-floating-controls`): tasti di punteggio flottanti e nascondibili (`#scoring-controls`, `#btn-score-x`, `#td-timer-wrapper`, `#btn-score-p`, `#score-display`, `.btn-score.success`), nome sessione (`#session-name-wrapper`), salva (`#btn-save-session`), menu strumenti con etichette (`#fab-menu-items`, `#fab-toggle-btn`).
- **Logica JS**:
  - `js/app.js`: popover condivisi (`toggleAppPopover`, `closeAppPopovers`), launchpad interattivo (`renderGamesLaunchpad`, `lpSetCat`, `lpSelectMode`, `lpSearchSets`, `lpStartSet`), avvio/salvataggio sessione (`startGame`, `loadSet`, `loadSetsTogether`, `recordResponse`, `confirmSaveSession`, `toggleFabMenu`, `handleShortcuts`).
  - `js/game-modes.js`: rendering di tutte le 25+ modalità di gioco (`renderTact`, `renderIntensiveTact`, `renderTombola`, `renderChiCosa`, `renderSearchFind`, ecc.).
  - `js/state.js`: configurazione modalità (`MODES_CONFIG`, `BUILTIN_MODES`, `LEGACY_MODES`, `POOL_MODES`) e stato globale `state`.
  - `js/tice-gioco.js`, `js/tice-azioni.js`, `js/tice-intensive.js`: moduli puri per set multipli, *Chi fa cosa* e *Intensive tact*.
  - `js/tice-home-giochi.js`: aggancio tra giochi avviati direttamente e la bozza di seduta del Centro TICE.

---

## 2. Archivio dei Set (`#modal-library`)

- **Struttura HTML**: `index.html` (`#modal-library`)
  - Azioni principali (`.lib-actions-bar`): *Nuovo set*, *Nuova cartella* (`createLibFolder`), *Genera con AI*, menu popover *Importa / Condividi* (`#lib-transfer-menu`: Backup ZIP, Importa, Quick Share, Sync P2P, Condivisione Offline).
  - Ricerca e filtri (`.lib-filter-row`): input ricerca (`#lib-search-input`) con pulsante `#lib-search-clear`, barra ordinamento (`#lib-sort-bar`: *Per categoria*, *Nome*, *Recenti*, *Carte*, *Modalità*), toggle `#lib-cat-grid-toggle` (*Categorie a griglia*), filtro `#lib-filter-unfiled` (*Senza cartella*), filtro rapido *Foto mancanti* (`#lib-filter-missing`), barra pillole categorie (`#lib-cat-bar`), barra breadcrumb cliccabile/dropzone (`#lib-breadcrumb`), barra riepilogo filtri (`#lib-active-filters` con *Azzera filtri*).
  - Elenco cartelle e schede: `#lib-list` (`.lib-folders-grid` + `.lib-category-header`/`.lib-grid`), barra selezione multipla sticky `#lib-bulk-bar`, dock flottante `#lib-floating-dock` (`scrollModalBodyTop`, `initModalFloatingDocks`).
- **Logica JS**: `js/app.js`
  - Cartelle (`set.folder`) separate dalle categorie (`set.category`, cartelle vuote in `localStorage` `tice_lib_folders`): `sanitizeFolderSegment`, `normalizeCatPath`, `formatCatBreadcrumbs`, `getAllLibFolders`, `getAllLibCategories`, `openLibFolder`, `toggleLibCategory`, `toggleLibCatGrid`, `renderLibCategoryCard`, `toggleLibFilterUnfiled`, `renderLibBreadcrumb`, `renderLibFolderCard`, `openSetCategoryDialog`, `openFolderPickerDialog`, `createEmptySet`, `createLibFolder`, `renameLibFolder`, `moveFolderToParent`, `openMoveFolderPicker`, `deleteEmptyLibFolder`, `moveSetToFolder`, `moveSetsToFolder`, `openMoveSetPicker`, `openMoveSelectedSetsPicker`, `openChangeSetCategoryDialog`, `toggleLibSetSelection`, `onLibCardClick`, `selectAllVisibleLibSets`, `clearLibSelection`, `duplicateSet`, `onLibDragStart`, `onLibDragOver`, `onLibDrop`, `setLibCategoryFilter`, `clearLibFilters`, `renderLibCatBar`.
  - `onLibSearchInput`, `toggleLibFilterMissing`, `renderLibSortBar`, `changeLibSort`, `refreshLibraryView` (aggiorna vista senza rileggere IndexedDB su `openLibrary` quando già caricato), `renderLibList`, `renderLibCard` (trascinabile, badge cartella cliccabile `.lib-card-path-pill`, `loading="lazy" decoding="async"`, 3 azioni dirette: *Gioca*, *Modifica*, menu `⋮` con Sposta in cartella…, Cambia categoria…, Duplica set, Scontorna set, Copertina, Esporta, Quick Share, P2P, Elimina).
  - **Sync automatico set** (`js/tice-materiali-merge.js`, `js/tice-centro.js`, `#lib-sync-status`): `TiceMaterialiMerge.unisciSet(remoto, locale)` (modulo puro testato da `tools/test-tice-materiali-merge.js`) e `window.TiceMaterialiSync` (`segnalaModifica`, `controllaAggiornamenti`, `sincronizzaAuto`) con coda `tice_materiali_coda`, pull automatico per tutti, push automatico con fusione anti-conflitto per chi ha `pubblicaMateriali`, e helper condivisi `scaricaSingolo` / `preparaECaricaImmagini`.
  - **Accesso tirocinanti**: `openLibrary`, `createEmptySet` e `openGeminiGenerator` non sono più in `VIETATE` (`js/tice-centro.js`); la voce *Archivio set* in `azioni.menu` (`js/tice-home.js`) e i pulsanti `[onclick^="openLibrary"]` (`css/tice.css`) sono visibili anche con ruolo `tirocinante` (le modifiche restano locali finché non vengono inviate per approvazione da *Materiali del centro*).

---

## 3. Editor dei Set (`#modal-editor`)

- **Struttura HTML**: `index.html` (`#modal-editor`)
  - Segmento a 2 schede (`.ed-seg`):
    - **Carte** (`#ed-tab-carte` / `#editor-panel-carte`): barra varianti (`#edit-variant-container`), toolbar compatta (`Aggiungi carta`, `Carica foto (Bulk)`, menu `#ed-ai-menu` per strumenti AI/scontorno/testo bulk, filtro `#ed-filter-missing-btn`, toggle vista griglia/elenco `#ed-view-toggle`), elenco/griglia carte (`#editor-list`, `.ed-items-wrap.is-grid`), pannello aggiunta da elenco testo (`#bulk-add-panel`), dock flottante `#ed-floating-dock`.
    - **Impostazioni set** (`#ed-tab-impostazioni` / `#editor-panel-impostazioni`): copertina (`#edit-cover-slot`), nome (`#edit-set-name`), categoria (`#edit-set-category`, `#edit-set-category-custom`), cartella opzionale (`#edit-set-folder`, badge rapido `#ed-cat-badge` in `.ed-top-bar`), tag semantici (`#edit-tags-container`), qualità immagini (`#edit-image-quality-container`), modalità compatibili raggruppate (`#edit-modes-container`).
- **Logica JS**: `js/editor.js`
  - `switchEditorTab`, `toggleEditorFilterMissing`, `editSet` (clona via `cloneSetItems`), `toggleEditMode`, `saveEditorChanges` (legge/aggiorna il singolo set via `DB.getSet` + `refreshLibraryView`).
  - `js/db.js` (branch `perf/blob-immagini-idb`): `DB_VERSION = 6` con store `media` per `Blob` binari deduplicati e riferimenti `idb-blob://<id>` in `sets`, cache `DB._urlCache` / `DB._blobUrlToId` / `DB._blobSizeCache` / `DB._blobTypeCache`, `DB.getMediaMime`, `DB.getMediaSize`, `DB.resolveToDataUrl`, `DB.materializeSetDataUrls` (usata da `js/backup.js`, `js/p2p-sync.js`, `js/quick-share.js`, `js/tice-centro.js`), `DB.estimateSetBytes`, `DB.migrateAllSetsToBlobs` (avviata lazy da `js/app.js` dopo `migrateSetPngsToWebp`), e `DB.pruneUnusedMedia` (lanciata da `DB.deleteSet` e da `migrateSetPngsToWebp`).
  - `renderEditorList`: barra stato variante, barra *Chi fa cosa* (`soggettiEditorHtml`, `chiCosaEditorListHtml`, scacchiera `.is-masked` su «Mostra scontornate», `content-visibility: auto` su `.cf-ed-card`, incolla varianti da clipboard via `ccIncollaVariante` / `ccAttivaIncollaVariante` / `state._ccPasteTarget` in `handlePaste`), `setActiveItem` (toggle diretto della classe `.selected` senza ricostruire la lista), `loading="lazy" decoding="async"` su tutte le miniature, righe carta (`.editor-item`) con miniatura, campi etichetta/soggetto/azione, stato compatto e 3 azioni (*Immagine*, *Scontorna*, menu `⋮` con `.btn-varianti-ai`, Prompt AI Studio, Audio, Evidenzia, Zoom, N. sequenza, Nascondi, Elimina).
  - Generazione e scontorno immagini: `js/immagini-ai.js` (catalogo modelli NVIDIA/Cloudflare/Pollinations, inclusi `black-forest-labs/flux-3-image-klein` e `tongyi-mai/z-image-turbo`), `js/varianti-ai.js` (ciclo varianti con stile `Casuale`, motori Cloudflare, Pollinations, NVIDIA, Gemini, Apple Mac), `js/pollinations.js` (Cloudflare Worker con ponte CORS `_nvidiaProxy` + client Pollinations.ai `generatePollinationsImage` su `gen.pollinations.ai/v1/images/generations` + Apple Image Playground `generateAppleImage`), `js/nvidia.js` (`_nvFetch` tramite CapacitorHttp o Worker proxy), `js/gemini.js`, `js/scontorno.js` (`window.canvasToCutoutDataUrl` per WebP trasparente con fallback PNG e `window.migrateSetPngsToWebp` per la migrazione automatica in background dei PNG esistenti), `js/mask-editor.js` (usa `canvasToCutoutDataUrl` in `exportResult`, `aiCutoutDataUrl` e `aiCutoutDataUrlMany`), `js/ai-engine.js` (WebGPU/WASM + aggancio automatico HTTPS locale `127.0.0.1:7865`).
  - Helper locali su Mac (installati in `~/Documents/RMBG`): `tools/rmbg_onnx_server.mjs` (ONNX Runtime C++ porta `7865`, inferenza in `worker_threads` non bloccante: preferisce `model_fp16.onnx` su GPU Metal `webgpu` con layout `NHWC` e `forceCpuNodeNames` sui nodi `Split` del decoder, con fallback su CPU multi-thread per i modelli quantizzati), `tools/apple_image_server.swift` (Image Playground HTTPS porta `8766`), `tools/Installa RMBG-2.0 Mac.command` (installatore modello/certificati), `tools/Avvia Apple Immagini Mac.command`; le app macOS locali (`Centro TICE AI.app` in `~/Documents/RMBG/` e `IGeneration Studio.app` in `~/Documents/IGeneration/`) sono conservate solo localmente fuori da GitHub.

---

## 4. Quaderno TICE, Programma, Grafici e Date delle Sedute

- **Nucleo Quaderno**: `js/tice-home.js` (`TiceHome`, bozza seduta, cambio data `data-a="data"`, `scegliModalita` foglio *Abilità e Area* a griglia 2 colonne con filtri Area e ricerca, `salvaPaziente`, `disegna`, `TiceMorph`, punteggio multi-attività in gioco via `att.giocoCon`, `#tice-multi-btn`, `scegliAttivitaInsieme`, `#tice-multi-score` con stili in `css/tice.css`).
- **Vista Programma**: `js/tice-home-programma.js`
  - `vistaProgramma`: filtri rapidi per Area (`T.progArea`, `data-a="prog-area"`), ricerca live su attività/target (`T.progCerca`, `data-cambio="prog-cerca"`), pulsante rapido *Criterio* sul target attivo (`data-a="prog-criterio-rapido"`).
  - Azioni `'nuova-att'`, `'mod-att'` (salva modifiche attività + modifiche inline target via `X.applicaModificheTarget` + aggiunta target/TA + gioco via `X.applicaGiocoAtt`), `'collega-set'`, `'menu-target'`, `'stampa-griglie'`.
- **Modulo Attività e Target**: `js/tice-home-modulo-attivita.js`
  - `moduloAttivita`: barra di salto rapido (`.ma-nav-salto`), sezioni seamless (*1 · Che attività è*, *2 · Target e materiale* con modifica inline dei target esistenti + riordino ↑/↓ + modifica passi TA + box *Supporto digitale* `[data-ma-gioco]` con switch rapido `[data-g-switch]` *Dal vivo / su carta* | *Con gioco dell'app*, *3 · Presa dati e criterio*), sezioni collassabili `<details class="ma-coll">` per *Opzioni avanzate* (Field, sottoattività, condizioni ✓/P/✗, descrizione/suggerimenti, cronometro, mantenimento) e *Stato*.
  - `applicaModificheTarget(att, r)`, `applicaGiocoAtt(att, r)` (permette anche di scollegare il gioco tornando a «Dal vivo / su carta» e di configurare `att.giocoCon` tramite `data-g-con-box`), `targetDaAggiungere(r)` (numerati, a mano, TA), `creaAttivitaDaModulo`, `abbinaSet`, `moduloTarget`.
- **Salvataggio seduta**: `js/tice-home-salvataggio.js` (`salvaSeduta` aggiorna `t.inizio` anche se si salva una seduta di un giorno precedente a `t.inizio`).
- **Date e spostamenti**: `js/tice-data.js` (`quando`, `spostaVoce`, `spostaGiornata`).
- **Grafici**:
  - `js/tice-home-grafici.js`: schermata Grafici; `firmaGrafici` calcola la firma su tutto lo storico (`date`, conteggi, `attivitaId`, `targetId`), sugli stati/date dei target e sulle fasi, così qualunque aggiunta o modifica di giorni passati ridisegna il grafico.
  - `js/dataviz-tice.js`: grafici programma (*Target nel tempo*, *Target acquisiti*, *Sedute al criterio*); `righeProgramma` usa sempre la data più vecchia tra `t.inizio` e la prima seduta.
  - `js/dataviz.js` / `js/dataviz-extra.js`: grafici giornalieri e per item (`vizDailyData`, `vizFilteredPatient`).
  - `js/patients.js`: cartella clinica avanzata; `unisciSeduteDelGiorno` e `renderActivitySVGChart` (ordina cronologicamente le sedute dopo l'unione giornaliera).
  - `js/scc.js`, `js/scc-grafico.js`, `js/scc-viz.js`: Standard Celeration Chart.

---

## 5. Stile e Design System

- `docs/DESIGN.md`: specifica del design system **Taccuino**.
- `css/taccuino.css`: variabili e base dei temi `taccuino` (Carta chiaro) e `taccuino-scuro` (Inchiostro scuro).
- `css/tice-quaderno.css`: estensione dell'aspetto «quaderno» (`.tq-`, cartella, giochi launchpad, archivio set, editor a 2 schede, tasti flottanti a timbro, modulo attività `.tice-foglio .ma` e selettore *Abilità e Area* `.sceglie-mod`).
- `css/styles.css`: layout base dell'app personale, giochi, archivio, editor e popover.
- `css/tice.css`: stili delle viste del Centro TICE (turni, seduta, programma, cartella, grafici).

---

## 6. Impostazioni, Versione e Build

- `#modal-settings` (`index.html`, `js/gemini.js`, `js/tice-pwa.js`): modale impostazioni a 4 schede (`api`, `images`, `theme`, `session`); nel piè di pagina mostra il codice build (`#app-version-badge`), lo stato (`#app-update-status`) e il pulsante *Controlla aggiornamenti* (`controllaAggiornamentiApp` confronta la versione locale con `version.json` su GitHub e offre `forzaAggiornamentoApp` per svuotare la cache `tice-app-*` e deregistrare il Service Worker `sw.js`).
- `build.js`: genera `www/`, inietta la versione corrente in `www/sw.js`, `www/version.json` (escluso dalla cache di `sw.js`) e in `#app-version-badge` di `www/index.html`, e applica la CSP (`TICE_CSP=1`, incluse `https://gen.pollinations.ai https://*.pollinations.ai` e `http/https://127.0.0.1:*`).
- `.github/workflows/pages.yml`: esegue `sh tools/test-tutti.sh`, compila `www/` con `node build.js` (`TICE_CSP=1`) e pubblica su GitHub Pages (`push` su `main` / `claude/quaderno-tice`, oppure `workflow_dispatch` scegliendo un branch come `redesign/giochi-set-ui`).
- `js/tice-sync.js`, `tice-config.js`: `custodeUrl` punta al Worker Cloudflare attivo (`https://centro-tice-custode.centrotice.workers.dev`) e `custodeFallbackUrl` mantiene Apps Script come rete di sicurezza automatica (`_chiamaUrl` ripiega in caso di errori di rete/timeout/5xx).
- `custode-worker/worker.js`, `custode-worker/wrangler.toml`, `custode-worker/README.md`: Worker Cloudflare ibrido attivo in produzione (ES module, `observability` abilitata) per letture/sync/upload-links, pubblicazione materiali (`materiali.pubblica`, `materiali.pubblicaMolti` max 10/lotto, `validaSet`, `hashRiferiti` ricorsiva), proposte in revisione (`materiali.proponi`, `materiali.proposte`, `materiali.approva`, `materiali.rifiuta`), cronologia/ripristino set (`materiali.versioni`, `materiali.ripristina`, ultime 20 versioni) e chiavi AI cifrate del centro (`chiaviAi.leggi`, `chiaviAi.salva` su `_config/chiavi-ai.json`) su Drive API v3 (OAuth 2.0 Refresh Token), con toggle per persona `approvaMateriali` e proxy ad Apps Script per le restanti scritture con lock.
- `.agents/rules/handoff-e-mappa.md`: regola permanente del workspace (`trigger: always_on`) che impone di aggiornare sempre `HANDOFF.md` e `docs/MAPPA-CODICE.md` prima del commit, verificare con `bash tools/test-tutti.sh` e non mettere su GitHub le app macOS locali.
