# Centro TICE — mappa del codice

Stato descritto: branch `claude/quaderno-tice`, commit `0116a6d` (30 novembre 2026). I numeri di riga sono **indicativi** (fotografia di questo commit): per ritrovare un punto cerca il nome della funzione, non la riga.

Questo file è la **mappa del codice**: dice *dove sta cosa*, chi usa chi, come viaggiano i dati e dove mettere le mani per i compiti più comuni. È complementare a [`HANDOFF.md`](HANDOFF.md), che spiega **filosofia del prodotto, regole di lavoro, architettura, modello dei dati, sicurezza, pubblicazione e stato**. Qui non ripeto quelle parti: dove serve, rimando alla sezione di `HANDOFF.md` (indicata come «HANDOFF §n»). Ogni nome citato è stato cercato nel codice; non ci sono credenziali, indirizzi del custode né dati personali (i valori di `tice-config.js` sono volutamente omessi).

## Indice

1. [Albero del repository](#1-albero-del-repository)
2. [`index.html` e ordine degli script](#2-indexhtml-e-ordine-degli-script)
3. [`js/` — moduli puri del Centro TICE](#3-js--moduli-puri-del-centro-tice)
4. [`js/` — nucleo `TiceHome` e moduli di schermata](#4-js--nucleo-ticehome-e-moduli-di-schermata)
5. [`js/` — sincronizzazione e corsia veloce](#5-js--sincronizzazione-e-corsia-veloce)
6. [`js/` — grafici, celeration chart, import, stampa](#6-js--grafici-celeration-chart-import-stampa)
7. [`js/` — app personale ancora usata (`app.js`, `game-modes.js`, …)](#7-js--app-personale-ancora-usata)
8. [`css/`](#8-css)
9. [`custode/`](#9-custode)
10. [`firestore.rules`, `firebase.json`, `tice-config.js`](#10-firestorerules-firebasejson-tice-configjs)
11. [`build.js`, `sw.js`, `.github/workflows/`](#11-buildjs-swjs-githubworkflows)
12. [`tools/`, `strumenti/`, `vendor/`, altre cartelle](#12-tools-strumenti-vendor-altre-cartelle)
13. [Schema delle dipendenze e flusso dei dati](#13-schema-delle-dipendenze-e-flusso-dei-dati)
14. [Dove intervenire per…](#14-dove-intervenire-per)
15. [Indice dei test in `tools/`](#15-indice-dei-test-in-tools)
16. [Cose da sapere (trappole verificate nel codice)](#16-cose-da-sapere-trappole-verificate-nel-codice)

Convenzioni: «puro» = modulo UMD senza DOM né rete, provabile in Node (si espone come `window.NomeModulo` nel browser e con `module.exports` in Node). «Aggancio» = funzione registrata con `TiceHome.estendi({ aggancio })` e chiamata al momento dell'uso tramite `EST`. «`data-a`» = attributo che lega un click a un'azione di `TiceHome`.

---

## 1. Albero del repository

| Percorso | Cosa contiene | Dettaglio |
|---|---|---|
| `index.html` (1279 righe) | Unica pagina: `<div id="tice">` (radice del Centro, riga 32), markup dell'app personale, elenco degli script | §2 |
| `js/` (≈ 55 file) | Tutto il codice dell'app: moduli `tice-*.js` del Centro e moduli dell'app personale | §3–§7 |
| `css/` | `tice.css` (Centro), `taccuino.css` (tema), `tice-quaderno.css` (aspetto «quaderno»), `styles.css` (app personale), `scc.css` (celeration chart) | §8 |
| `custode/` | Il «custode»: `core.js` (logica), `Code.gs` (collegamento a Google), `custode-completo.gs` (generato), `appsscript.json`, `backup/` | §9 |
| `firestore.rules`, `firebase.json` | Regole della corsia veloce; configurazione degli emulatori | §10 |
| `tice-config.js` | Configurazione non segreta caricata dalla pagina (`window.TICE_CONFIG`) | §10 |
| `build.js`, `sw.js`, `manifest.webmanifest`, `privacy.html` | Build di `www/`, service worker, PWA, informativa | §11 |
| `.github/workflows/` | `pages.yml`, `test-quaderno.yml`, `build.yml`, `android-tablet.yml` | §11 |
| `tools/` | Test (`test-*.js`, `test-tutti.sh`, `test-firebase.sh`), `componi-custode.js`, `custode-mock.js`, script di appoggio | §12, §15 |
| `strumenti/apri-dati.html` | Pagina autonoma per aprire i dati cifrati senza l'app | §12 |
| `vendor/` | Librerie e font copiati in locale (nessuna rete per usarli) | §12 |
| `docs/` | Guide e progetto (elenco e affidabilità: HANDOFF §1) | — |
| `electron/`, `native/`, `native-models/`, `scripts/`, `capacitor.config.json`, `ci/`, `build/`, `img/`, `resources/`, `models/` | App desktop, app Android, icone e immagini | §12 |
| `HANDOFF.md`, `PRODUCT.md`, `NATIVE_NPU.md` | Documenti; `PRODUCT.md` riguarda solo l'app personale d'origine | HANDOFF §1 |

---

## 2. `index.html` e ordine degli script

Le righe sono quelle dei tag `<script>` (da 1205 a 1277). **Non c'è bundler**: l'ordine è il grafo delle dipendenze. Un file JS nuovo va aggiunto qui nel punto giusto (HANDOFF §4); `build.js` e `sw.js` lo scoprono da soli (copiano tutto `js/`).

| Righe | Script | Perché in questo punto |
|---|---|---|
| 1205–1206 | Firebase 9.23.0 compat (CDN gstatic: `firebase-app-compat`, `firebase-database-compat`) | Solo per `firebase-sync.js` dell'app personale (Realtime Database); **non** è la corsia veloce |
| 1209 | PeerJS (CDN unpkg) | Per `p2p-sync.js` |
| 1210–1213 | `vendor/js/` `qrcode`, `html5-qrcode`, `pako`, `jszip` | Usati da condivisioni, backup, `tice-cifra`/import |
| 1216–1239 | App personale: `orario`, `db`, `state`, `patients`, `dataviz`, `dataviz-extra`, `dataviz-tice`, `scc`, `scc-grafico`, `scc-viz`, `editor`, `scontorno`, `ai-engine`, `mask-editor`, `game-modes`, `backup`, `p2p-sync`, `offline-share`, `quick-share`, `immagini-ai`, `gemini-spesa`, `gemini-batch`, `nvidia`, `gemini`, `pollinations`, `varianti-ai`, `gemini-ui` | `state.js` definisce `state`, `BUILTIN_MODES`, `MODES_CONFIG`; `dataviz.js` definisce `window._vizApi` che le tre estensioni successive usano; `immagini-ai` (puro) precede i generatori che lo usano |
| 1240–1242 | `tice-gioco`, `tice-azioni`, `tice-intensive` | Puri, **prima di `app.js`**: li usano il gioco (`app.js`, `game-modes.js`, `editor.js`) |
| 1243 | `app.js` | Inizializzazione generale dell'app personale; definisce `window.staScrivendo` |
| 1244 | `tice-config.js` | Definisce `window.TICE_CONFIG` prima di `tice-sync.js` |
| 1245–1254 | Puri: `numbers-reader`, `tice-import`, `tice-modalita`, `tice-stampa`, `tice-programma`, `tice-cifra`, `tice-unisci`, `tice-comportamenti`, `tice-note`, `tice-data` | `tice-data` legge `TiceUnisci` e `TiceNote` all'avvio (per questo dopo di loro); `tice-comportamenti` aggiunge la vista a `_vizApi.VIZ_VIEWS` |
| 1255–1257 | `tice-sync` (`TiceSync`), `tice-veloce` (`TiceVeloce`), `tice-morph` (`TiceMorph`) | `tice-veloce` parte da solo solo se `TiceSync.interno` esiste già |
| 1258 | `tice-home` | Nucleo: crea `window.TiceHome` e fa `avvia()` al `load` |
| 1259–1269 | `tice-home-comportamenti`, `-correzioni`, `-grafici`, `-tastiera`, `-modalita`, `-import`, `-classifica`, `-modulo-attivita`, `-programma`, `-salvataggio`, `-giochi` | Moduli del nucleo, **in quest'ordine** (si destrutturano da `TiceHome.strumenti` solo cose già presenti: HANDOFF §4, «trappola dell'ordine») |
| 1270–1277 | `tice-diario`, `tice-cartella`, `tice-centro`, `tice-turni`, `tice-turni-vista`, `tice-pallino`, `tice-pwa`, `firebase-sync` | Estensioni di schermata; `tice-turni-vista` registra la vista iniziale `turni`; `firebase-sync` (app personale) per ultimo |

CSS in `<head>` (righe 20–27): `vendor/fontawesome`, `noto-sans`, `css/styles.css`, `css/tice.css`, `taccuino-font`, `css/taccuino.css`, `css/tice-quaderno.css`, `css/scc.css`. Il tema si cambia con `data-theme` sulla radice (HANDOFF §9).

---

## 3. `js/` — moduli puri del Centro TICE

Tutti sono UMD con la stessa forma (`(function (radice, fabbrica) { … })`), si provano con un test Node in `tools/` (§15). Le righe indicano la lunghezza del file.

| File (righe) | Globale | Responsabilità e funzioni principali | Usato da | Usa |
|---|---|---|---|---|
| `tice-programma.js` (601) | `TiceProgramma` (alias `P` nei moduli) | Programma del bambino: `programma`, `attivita`, `targetCorrente`, `prossimoTarget`, criterio (`criterioDi`, `criterioRaggiunto`), time delay (`tdDi`, `impostaTD`, `tdDaDecisione`), task analysis (`passiDi`, `nuoviPassi`), learn unit (`dividiLU`, `contaRisposte`, `conAttesa`), **`seduta(att, target, voce, quando)`** (crea la voce di `history`, riga 310), collegamento a set (`setIdsDi`, `collegaSet`, `scollegaSet`, `suggerisciSet`) e a giochi senza set (`PARAMETRI_GIOCHI` riga 102, `giocoSenzaSet`, `opzioniGioco`, `normalizzaOpzioni`, `giochiSenzaSet`, `GIOCHI_OGNI_SET` riga 117), `nuovaAttivita`, `aggiungiTarget`, `chiudiTarget`, `spostaTarget`, `attiveOggi`. Schema ufficiale nel commento di testa | tutti i `tice-home-*`, `tice-cartella`, `tice-stampa`, `tice-data`, `dataviz-tice` | `TiceGioco` (solo ripiego) |
| `tice-gioco.js` (234) | `TiceGioco` | Più set insieme (`idsSet`, `unisciSet`, `idUnione`, `dettaglio`), modalità derivate (`DERIVATE`, `modiDelSet`, `modoDiPartenza`), gioco diretto in seduta (`eSedutaGioco`, `firma`, `giaRegistrata`, `aggiungiInBozza`, `applicaGioco`, `dettaglioValido`, `voceDaSeduta`) | `app.js`, `editor.js`, `tice-home-giochi`, `tice-home-modulo-attivita`, `tice-home-salvataggio` | — |
| `tice-azioni.js` (288) | `TiceAzioni` | «Chi fa cosa»: `MODO`, `LEGACY`, `modoCanonico`, `eAzioneSoggetto`, carte (`costruisci`, `chiaveCarta`), mazzo e turni (`nuovoMazzo`, `estrai`, `turno`, `bersagli`), `domanda`, `avvisi`, `riepilogo`, `organizza` | `app.js`, `game-modes.js` (dispatch in `renderGameMode`), `editor.js` | — |
| `tice-intensive.js` (167) | `TiceIntensive` | Intensive tact: `crea`, `corrente`, `segna`, `annulla`, `nuovoGiro`, `setRipresenta`, `riepilogo`, `risultati`; costanti `CODICI`, `E_PIU`, `E_MENO` | `app.js` (salvataggio e tasti), `game-modes.js` | — |
| `tice-modalita.js` (291) | `TiceModalita` (alias `M`) | Dizionario di categorie (`CATEGORIE`) e modalità (`MODALITA`, riga 38: `[id, nome, categoria, sinonimi, modi dell'app]`), `riconosci`, `modalitaDiModo`, `etichetta`, `categoriaDi`, `aggiunte`, `unisci` (dizionario di serie + del centro) | `tice-home*`, `tice-stampa`, `tice-home-import`, `tice-home-classifica` | — |
| `tice-comportamenti.js` (230) | `TiceComportamenti` | Comportamenti problema: `crea`, `imposta`, `raccolta`, `aggiungi`, `alterna`, `sedute`, `andamento`, `aObiettivo`, `riepilogo`, `grafico`, `INTENSITA`. In coda (riga 210) aggiunge la vista `comportamenti` a `_vizApi.VIZ_VIEWS` | `tice-home`, `-comportamenti`, `-grafici`, `-tastiera`, `-salvataggio`, `tice-cartella` | `_vizApi` (facoltativo) |
| `tice-note.js` (163) | `TiceNote` | Diario a voci: `aggiungi`, `modifica`, `togli`, `sposta`, `elenco`, `fissate`, `etichette`, `diOggi`; **`allinea(p)`** riscrive `dailyNotes` dalle voci (non scriverla a mano) | `tice-home` (`salvaPaziente`), `-salvataggio`, `tice-diario`, `tice-cartella`, `tice-data` | — |
| `tice-data.js` (169) | `TiceData` | Data delle voci: `quando(giorno, ora)`, `suGiorno`, `contenuto`, `spostaVoce`, `spostaGiornata`, `oraValida` | `tice-cartella`, `tice-home`, `-salvataggio`, `-giochi` | `TiceUnisci` (`assegnaId`), `TiceNote` |
| `tice-unisci.js` (115) | `TiceUnisci` | Fusione a tre vie: **`unisci(base, locale, remoto)`**, `assegnaId`, `uguali`, `stabile`; la tabella `PER_ID` (riga 24) è interna, non esportata | `tice-sync`, `tice-data`, (test) | — |
| `tice-cifra.js` (227) | `TiceCifra` | Web Crypto: `generaFrase`, `derivaChiave` (PBKDF2), `cifra`/`decifra` (AES-GCM), `nuovaConfigurazione`, `apriConFrase`, coppia RSA (`nuovaCoppia`, `consegnaA`, `riceviChiave`), portachiavi (`portachiavi`, `ricordaChiave`, `dispositivo`, `salvaFrase`, `frase`, `dimenticaTutto`) | `tice-sync`, `tice-centro`, `tice-veloce` | — |
| `tice-turni.js` (417) | `TiceTurni` | Dati dei turni: `vuota`, `giornata`, `modelloVuoto`, `dalModello`, `materializza`, `impostaCella`, `alternaPersona`, `conflitti`, `copiaGiornata`, `stampaGiornata`, utilità di data (`lunedi`, `giorni`, `iso`, `daIso`) e fasce (`passoDi`, `pausaDi`, `fineFascia`) | `tice-turni-vista` | — |
| `tice-stampa.js` (313) | `TiceStampa` | Griglie A4: `voci(p, dip)`, `pianificaRighe`, **`html(p, opz, dip)`**, `ICONE`, `PALETTE` | `tice-home-programma` (azione `stampa-griglie`) | `TiceProgramma`, `TiceModalita` |
| `tice-import.js` (805) | `TiceImport` | Da lettura Numbers a programma e sedute: `analizza`, `imposta`, `sedute`, `abbina`, `somiglianza`, `applica`, `nomeSet`, `nomeDaFile` | `tice-home-import` | `NumbersReader` (a runtime) |
| `numbers-reader.js` (252) | `NumbersReader` | Lettore `.numbers` (zip IWA + snappy + protobuf): `leggi` | `tice-home-import` | pako/jszip (vendor) |
| `tice-veloce.js` (606) | `TiceVeloce` | Corsia veloce (vedi §5) | `tice-sync`, `tice-centro` | `TiceSync.interno`, `TiceCifra` |
| `scc.js` (297) | `TiceSCC` | Calcolo della celeration chart: `punti`, `valori`, `conteggi`, `celerazione`, `theilSen`, `splitMiddle`, `minimiQuadrati`, `fasi`, `fasiAutomatiche`, `proiezione`, `analisi`, `csv` | `scc-grafico`, `scc-viz`, `tice-home` | — |
| `immagini-ai.js` (363) | `ImmaginiAI` | Catalogo modelli e corpi delle richieste NVIDIA/Cloudflare, errori tipizzati (`errore`), `migraPreferenze`, descrizioni di concetto (`descriviConcetto`, `tipoConcetto`), `pianifica`, `eseguiVarianti` | `nvidia`, `pollinations`, `varianti-ai` | — |
| `orario.js` (124) | `Orario` | Date europee e ore 12/24 (`oraTesto`, `dataEuropea`, `leggiDataEuropea`, `opzioniOra`, `potenzia`) | `patients`, `firebase-sync`, `tice-centro`, `tice-pallino`, `tice-turni-vista` | — |

---

## 4. `js/` — nucleo `TiceHome` e moduli di schermata

`window.TiceHome` è creato in fondo a `tice-home.js` (riga 2047) ed espone `apri`, `chiudi`, `vai`, `attuale`, `ridisegna`, `estendi`, `strumenti`. Meccanismo di estensione e cassetta degli attrezzi `strumenti`: HANDOFF §4. Qui la mappa.

### 4.1 `js/tice-home.js` (2066 righe) — punti chiave

| Righe | Cosa c'è |
|---|---|
| 22–55 | HTML con escape: `esc`, `h` (tag template), `grezzo`, `icona`, `testata`, `timbro` |
| 58 | Stato `T` (`vista`, `pid`, `aperte`, `cerca`, `lancio`, `bozza`, `tocco`…) |
| 62–93 | `radice`, `pazienti`, `pazientiAula`, `paz`, `caricaPazienti`, **`salvaPaziente`** (riga 71: `TiceNote.allinea`, poi `DB.savePatient`), `oggi`, `formatoData` |
| 95–130 | **Bozza della seduta**: `chiaveBozza`, `leggiBozza`, `bozza`, `salvaBozza`, `eliminaBozza` (localStorage `tice_bozza_<pid>`) |
| 133–197 | `attivitaSeduta`, `attPerVoce`, `attivitaDi`, `allineaVoci`, `voce` (forma di una voce di bozza) |
| 199–296 | Task analysis in seduta: `statoTA`, `pannelloTA`, `descriviUltima`, `tastoAnnulla` |
| 299–365 | `foglio` (finestra modale, una voce di cronologia), `conferma`, `avviso` |
| 370–460 | `barra`, `vistaBambini`, gruppi (`eGruppo`, `moduloGruppo`) |
| 461–700 | Presa dati: `statoLU`, `previsione`, `tasti` (riga 494: tasti ✓/P/✗ o ✓/E+/E-/✗), `convertiVoce`, **`schedaAttivita`** (520), `presaDati` (646), cronometro di fluency |
| 725–793 | **`vistaSeduta`**, `annullaUltima`, `aggiornaScheda` |
| 795–875 | Modalità e categorie: `dizionario`, `salvaDizionario`, `scegliModalita` |
| 879–893 | **`VISTE`** (registro delle viste), **`EST`** (registro degli agganci), **`CAMBI`** (gestori di `data-cambio`), inoltri `moduloAttivita`, `proponiProssimo`, `puoProgrammi`, `limitato` |
| 896–921 | **`disegna()`**: chiama la vista, usa `TiceMorph.aggiorna` se stessa vista e stesso bambino, poi `EST.montaGrafici`, `EST.dopo`, `EST.dopoVista` |
| 923–935 | **`vai(vista, pid)`**: cambia vista e aggiunge una voce alla cronologia |
| 940–1519 | **`azioni`**: tutti i `data-a` del nucleo. Principali: `vai-*` (942–959), `menu`/`menu-bambino` (961–992), `nuovo-bambino` (1080), `apri-att` (1104), **`segna`** (1117), `crono` (1142), `gioca` (1152), `annulla`/`annulla-ultima` (1159–1160), `salta-passo`/`vai-passo` (1171–1181), `td-voce` (1193), `nota-voce` (1249), `data` (1367), `annulla-seduta` (1388), `aggiungi-oggi` (1402), `chiudi-target` (1494) |
| 1520–1580 | Set dell'archivio: `setArchivio`, `setGiocabili`, `etichettaGioco`, `rinominaSedute`; SCC di un target (`celerazioneTarget`, `graficoSCC`) |
| 1580–1700 | Creazione di categorie/modalità (`creaCategoria`, `creaModalita`), condizioni (`impostaCondizioni`, `righeCondizioni`), `stampa` |
| 1685–1713 | Chi opera: `chiOpera`, `chiDalCalendario`, `chiDellaSeduta` |
| 1715–1862 | **Lancio dei giochi**: `lanciaSenzaSet` (1719), **`lancia`** (1749), `salvaLancio`, `aggiornaLinguetta`, **`agganciaSalvataggi`** (1823: avvolge `DB.savePatient` per marcare le sedute dei giochi con `attivitaId`/`targetId`/`fonte`) |
| 1866–1914 | `apriDaQui`, `apriCartella`, **`suClick`** (1882, smista i `data-a`), `suCambio` (1896, smista i `data-cambio`) |
| 1916–1932 | `apri`, `chiudi` |
| 1934–1998 | Schermo intero e scala interfaccia (`schermoIntero`, `opzioniSchermo`) |
| 1999–2044 | `agganciaIndietro`, **`avvia`** (2020: registra gli eventi sulla radice, `agganciaSalvataggi`, `agganciaIndietro`, `apri`) |
| 2047–2066 | `window.TiceHome = { … }` e `strumenti` |

### 4.2 Moduli che estendono `TiceHome` (tutti con `TiceHome.estendi`)

| File (righe) | Viste | Azioni `data-a` | Agganci registrati | Note |
|---|---|---|---|---|
| `tice-home-comportamenti.js` (245) | — | `comp-nuovo`, `comp-mod`, `comp-andamento`, `comp-piu`, `comp-durata`, `comp-dettaglio`, `comp-chiudi-ultimo`, `comp-apri` | `striscia`, `sezioneComportamenti`, `annullaComportamento` | Striscia dei comportamenti in seduta; usa `TiceComportamenti` |
| `tice-home-correzioni.js` (116) | — | `sistema-fuori` | `datiFuori`, `correggiDati` | Foglio «Correggi i dati», sedute spostate, `correzioni` |
| `tice-home-grafici.js` (231) | `grafici` | `vai-grafici`, `grafici-passa`, `grafici-vai`, `gr-grafico`, `gr-cambia`, `gr-chiudi`, `gr-altro`, `gr-periodo`, `gr-aspetto`, `gr-stile`, `grafici-indietro` | `montaGrafici`, `apriGrafici` | Definisce `window._vizRidisegna`; usa `window._vizApi` |
| `tice-home-tastiera.js` (84) | — | — | `segnaScelta` | Scorciatoie di seduta (`tastieraSeduta`); chiama `staScrivendo` |
| `tice-home-modalita.js` (111) | — | — | `gestisciModalita` | «Categorie e modalità»: rinomina, sposta, elimina |
| `tice-home-import.js` (258) | `import` | `importa`, `importa-tutti` | — | `leggiFile`, `importaUno`; usa `TiceImport`, `NumbersReader` |
| `tice-home-classifica.js` (138) | `classifica` | `salva-classifica` | — (ha `cambi`: `mod-scelta`, `mod-variante`, `mod-nuova-nome`, `mod-nuova-cat`) | Riordino modalità/categorie |
| `tice-home-modulo-attivita.js` (766) | — | — | `funzioni` (riga 765): `abbinaSet`, `cambiaSetTarget`, `cambiaGiocoTarget`, `applicaGiocoAtt`, `campiGioco`, `leggiCampiGioco`, `scegliSet`, `moduloAttivita`, `creaAttivitaDaModulo`, `modalitaDaModulo`, `campiCondizioni`, `rigaSotto`… | Fa anche `Object.assign(X, funzioni)`; `modiDi`/`modoPerSet` (righe 22–36), `moduloTarget` (169), `moduloAttivita` (493) |
| `tice-home-programma.js` (338) | `programma` | `stampa-griglie`, `nuova-att`, `mod-att`, `target-numerato`, `collega-set`, `nuovo-target`, `menu-target` | — | `schedaProgramma` (18), `vistaProgramma` (70) |
| `tice-home-salvataggio.js` (324) | — | `termina` | `proponiProssimo`, `destinazioneTemporanea` | **`salvaSeduta`** (97), `sistemaTemporanee`, `unisciTemporanea`, `annotaTD` |
| `tice-home-giochi.js` (165) | — | `destinazione-temp` | `dettaglioGioco` | Avvolge `DB.savePatient` (riga 62): gioco avviato direttamente → bozza di oggi (`registra`, `bozzaDiOggi`) |
| `tice-diario.js` (248) | `diario` | `nota-nuova`, `nota-mod`, `nota-breve`, `vai-diario`, `diario-indietro`, `diario-tag`, `diario-stampa`, `diario-etichette` | `noteSeduta`, `accantoRiga`, `sottoRiga`, `dopoVista` | Espone `window.TiceDiario = { foglioNota, apriDiario, etichette }` |
| `tice-cartella.js` (524) | `cartella` | `apri-cartella`, `cartella-indietro`, `cartella-passa`, `cartella-riep`, `cartella-chi-riep`, `cartella-stampa`, `cartella-giorno-data`, `cartella-seduta`, `cartella-tab`, `cartella-chi`, `cartella-periodo`, `cartella-altri`, `cartella-att`, `cartella-piu`, `cartella-vecchia` | — | `window.TiceCartella = { apri }`. Punti: `rigaSeduta` (110), `eEco` (109), `foglioSeduta` (201), `cambiaDataVoce` (241), `vistaGiornate` (283), `vistaAttivita` (372), `vistaCartella` (444), `apriVecchia` (494: apre `patients.js`) |
| `tice-centro.js` (1234) | `account`, `persone`, `versioni`, `materiali`, `dispositivi` | `vai-account`, `vai-persone`, `attiva-veloce`, `consegna-veloce`, `consegna-manuale`, `scegli-aula`, `consegna-chiavi`, `misura-velocita`, `gestisci-aule`, `sposta-bambini`, `vai-materiali`, `crea-chiave`, `inserisci-chiave`, `sincronizza`, `controlla-chiave`, `mostra-chiave`, `cambia-chiave`, `vai-dispositivi`, `togli-dispositivo`, `esci`, `persona`, `nome-proprietario`, `scarica-set`, `scarica-tutti`, `pubblica-set` | `chip`, `banner`, `pillola`, `nellAula`, `sceltaRiservato`, `opzioniBambino`, `sceltaBambino`, `condiviso`, `opzioniMenu`, `sceltaMenu`, `nuovoBambino`, `puoProgrammi`, `dopo`, `limitato` | Tutto ciò che parla con `TiceSync`: `vistaAccount` (439), `vistaPersone` (500), `nomeCambiato` (728), `vistaVersioni` (789), `vistaMateriali` (886), `rigaVeloce` (23), `limitaApp`/`tirocinante` (250–269: classe `tice-tirocinante` sul body) |
| `tice-turni-vista.js` (756) | `turni` (vista iniziale), `turni-modello` | `vai-modello`, `tt-*` (`tt-ripristina`, `tt-mcella`, `tt-maggiungi`, `tt-morari`, `tt-giorno`, `tt-apri`, `tt-tutte`, `tt-oggi`, `tt-vai`, `tt-data`, `tt-pennello`, `tt-modifica`, `tt-cella`, `tt-bambini`, `tt-copia`, `tt-menu`, `tt-orari`, `tt-persone`, `tt-stampa`…) | `chiDi` | Usa `TiceTurni` e `TiceSync.leggiTurni`/`modificaTurni` |
| `tice-pallino.js` (60) | — | — | — | Pallino di stato nella barra; ascolta `TiceSync.alCambio` |
| `tice-pwa.js` (75) | — | — | — | `window.TicePwa`; registra `sw.js`, banda «Aggiorna» |
| `tice-morph.js` (158) | — | — | — | `window.TiceMorph = { aggiorna, segna, attivo }`; riconcilia il DOM (chiavi: `id`, `data-att`, `data-pid`, `data-id`, `data-morph`; saltati: `[data-grafici]`, `#tice-gis`, `[data-scc]`, `[data-morph-salta]`) |

`apri-cartella` è definita sia nel nucleo sia in `tice-cartella.js`: vale l'ultima caricata (la seconda). Elenco delle azioni fatto leggendo i registri; per un nome nuovo cerca `'nome':` negli oggetti `azioni`.

---

## 5. `js/` — sincronizzazione e corsia veloce

### 5.1 `js/tice-sync.js` (1268 righe) — `window.TiceSync`

Nessun DOM: dialoga con il custode, tiene IndexedDB `tice-sync`, coda, fusioni, chiave del centro. Punti chiave:

| Righe | Cosa c'è |
|---|---|
| 20–21 | `C = TiceCifra`, `U = TiceUnisci`, `cfgApp()` |
| 28–245 | **`Auth`**: accesso Google (One Tap/FedCM, accesso silenzioso `accessoSilenzioso`, sessione lunga del custode, accesso di sviluppo `accessoDev`, desktop) |
| 249–326 | `ErroreRete`, `ErroreCustode`, tentativi (`ATTESE`), misure (`Velocita`) |
| 328–385 | **`chiama(azione, dati, opzioni)`** e `chiamaUnaVolta`: POST al custode, `rid` per le richieste ripetibili |
| 391–412 | IndexedDB `tice-sync`: store `pazienti` e `meta` (`rec`, `scriviRec`, `meta`, `scriviMeta`) |
| 417–430 | `AULA_BASE`, **`S`** (stato), `cambiato`/`ascolta` |
| 433–454 | `salvaLocale`, `togliLocale`, `leggiLocale` (con `daSync` per non rimettersi in coda) |
| 458–489 | **Coda**: `inCoda`, **`agganciaDB`** (avvolge `DB.savePatient`/`DB.deletePatient`: se il bambino è condiviso lo mette in coda) |
| 492–510 | Cifratura del paziente: `buste`, `chiavePer`, `apri` (aad `tice:paziente:<id>`) |
| 512–550 | **`spingi(pid)`**: invio con `versioneBase`; su `conflitto` unisce con `TiceUnisci.unisci` e riprova |
| 553–635 | **`applicaRemoto`**, `leggiRecord`, **`tira`** (scarica ciò che è cambiato) |
| 642–712 | **`sincronizza`** (un giro = una richiesta `sincronizza.stato`), `gestisciErrore` |
| 713–752 | Revoca (`confermaNegato`, `controllaScadenza`, `cancellaDatiCentro`) |
| 754–800 | Chiave su questo dispositivo: `eAdmin`, `ottieniChiave`, `aggiornaFase`, `consegnaChiavi` |
| 801–856 | Nomi: `nomePersona`, `emailDiNome`, `emailOperatori`, `nomiSeduta`, `autoreNota`, `aggiornaPersone` |
| 859–943 | `preparaCentro`, `avviaCicli` (timer: 90 s, 20 s in seduta/programma, 5 min con corsia veloce), **`avvia`** (915) |
| 945–1008 | `creaChiave`, `inserisciChiave`, `cambiaChiave` |
| 1013–1076 | `leggiModalita`, `aggiornaModalita`, `leggiTurni`, `modificaTurni` (aad `tice:turni:…`) |
| 1077–1127 | Aule: `conAule`, `auleMie`, `aulaAttiva`, `impostaAula`, `aulaDi`, `puoIn`, `spostaAula`, `spostaAule` |
| 1129–1188 | Dispositivi, `condividi`, `condivisione`, `esci`, `ripristina`, `versioni`, `anteprimaVersione`, `misuraControlli` |
| 1190–1245 | **Per la corsia veloce**: `versioneLocale`, `applicaLive`, `chiaveRicevuta`, `cifraChiaveA`, `abilitaSuCustode`, `contestoVeloce`, `idTokenPerFirebase` (esposti come `TiceSync.interno`) |
| 1247–1268 | **`window.TiceSync = { interno, S, Auth, chiama, … }`**: tra gli esportati anche `avvia`, `sincronizza`, `condividi`, `conAule`, `aulaAttiva`, `puoIn`, `puo`, `ruolo`, `pronto`, `condiviso`, `inAttesa`, `alCambio`, `velocita` |

**Chi la usa**: `tice-centro` (quasi tutto), `tice-home*` (nomi, `attivo`, `S`), `tice-cartella`/`tice-diario` (`autoreNota`, `nomiSeduta`), `tice-turni-vista` (turni), `tice-pallino` (`alCambio`), `tice-veloce` (`interno`, `Auth`).

### 5.2 `js/tice-veloce.js` (606 righe) — `window.TiceVeloce`

| Righe | Cosa c'è |
|---|---|
| 32–39 | `SDK_VERSIONE` (13.1.0), `SDK_BASE`, `RITENZIONE_MS`, `RICHIESTA_MS`, `MAX_BUSTA`, `MAX_IN` |
| 41–122 | Pure: `configurata`, `codiceVerifica`, `formatoCodice`, `pianoAscolto`, `costruisciModifica`, **`classificaErrore`** (quota → spenta fino a mezzanotte, ecc.) |
| 125–200 | Accesso silenzioso: `decidiSilenzioso`, `stessaEmail`, `creaSilenzioso` |
| 202–438 | **`creaMotore(dep)`**: stati (`avvia`, `ferma`, `spegni`, `ricalcola`), `pubblica`, `chiaveArrivata`, `consegna`, `smista`, `avviaChiave` (consegna della chiave in tempo reale) |
| 440–512 | **`creaBackendFirebase(sdk, cfg)`**, `caricaSdk` (`import()` dinamico da gstatic) |
| 514–596 | **`avviaNelBrowser()`**: collega motore, `TiceSync.interno` e `TiceSync.alCambio`; restituisce `api.app` |
| 597–605 | Esporta le funzioni; **`TiceVeloce.app`** (con `attiva`, `stato`, `richieste`, `consegna`, `pubblica`, `chiaveArrivata`, `riprova`, `attivaConAccesso`, `esci`) esiste solo con blocco `firebase` valido in `tice-config.js` |

**Chi la usa**: `tice-sync` (`corsiaVeloce()`, `TiceVeloce.app.pubblica`, `chiaveArrivata`), `tice-centro` (riga «Corsia veloce», `veloce()`).

---

## 6. `js/` — grafici, celeration chart, import, stampa

| File (righe) | Globale / ruolo | Note |
|---|---|---|
| `dataviz.js` (986) | `window._vizApi`; `vizDailyData(patient)` (riga 100: serie giornaliera V/P/X/E), `VIZ_CONSTRUCTS` (193: costrutti, ognuno con `modes: { modo: peso }`), `VIZ_VIEWS` (884), `renderVizTab` (925), `VIZ_SKINS` | Base dell'app personale; il Centro la riusa |
| `dataviz-extra.js` (497) | estende `_vizApi` | Visualizzazioni aggiuntive dell'app personale |
| `dataviz-tice.js` (289) | estende `_vizApi` | Viste dei programmi: target nel tempo, target acquisiti, sedute al criterio (usa `TiceProgramma`) |
| `scc.js` (297) | `TiceSCC` | Calcolo (puro, §3) |
| `scc-grafico.js` (307) | `TiceSCCGrafico = { pannello, disegna, distintivo, SERIE }` | Disegno SVG della celeration chart |
| `scc-viz.js` (81) | `TiceSCCDati = { gruppi, obiettivo, fasiPer, nomiTarget, aggiungiFase, togliFase }` | Collega `patient.fasi` e i target a `scc.js`; si registra come vista di `_vizApi` |
| `tice-home-grafici.js` | vista `grafici` | §4.2 |
| `tice-import.js`, `numbers-reader.js`, `tice-home-import.js` | import dei quaderni Numbers | §3, §4.2 |
| `tice-stampa.js` | griglie A4 | §3 |

---

## 7. `js/` — app personale ancora usata

Il ramo contiene ancora l'app «Ampliamento Lessicale» (giochi con set di carte, archivio, cartella clinica vecchia). Il Centro la **lancia** (`lancia`, `lanciaSenzaSet`) e **ne legge i salvataggi** (`DB.savePatient` avvolto). Regole: non toccarla senza motivo (HANDOFF §3, regola 11).

| File (righe) | Responsabilità | Globali/funzioni da conoscere |
|---|---|---|
| `state.js` (462) | Stato e costanti | `BUILTIN_MODES` (riga 4), `LEGACY_MODES` (38) e `window.normalizzaModo`, `MODES_CONFIG` + `rebuildModesConfig`, `getDefaultActivityLayout` (72: gruppi di modalità), `getModeEngine` (120), `getModeLabel` (128), `state = {…}` (216), `LEGACY_ENGINES_WITHOUT_FIELD` e `sessionsUseField` in `patients.js` |
| `db.js` (94) | Wrapper IndexedDB `StimolatoreLessicaleDB` (versione 5) | classe `DB`: `getAllSets`, `saveSet`, `deleteSet`, `getSet`, `getAllPatients`, `savePatient`, `deletePatient`, `getAllTagImages`, `saveTagImage` |
| `app.js` (4043) | Inizializzazione, scelta modalità/set, avvio e punteggio del gioco, salvataggio della seduta, scorciatoie, libreria, layout attività | Punti chiave sotto |
| `game-modes.js` (6138) | Un renderer per ogni gioco | Punti chiave sotto |
| `patients.js` (4094) | Cartella clinica vecchia, report, grafici per bambino | `populateGlobalPatientSelect` (4), `setGlobalPatient` (93), `openPatients` (236), `selectPatientModal` (216), `loadPatientData` (535), `sessionsUseField`, `generateAIReport` (3405) |
| `editor.js` (1750) | Editor dei set (immagini, tag, modalità spuntabili, «Chi fa cosa») | `window.editSet`; i checkbox delle modalità si costruiscono da `MODES_CONFIG` escludendo `DERIVATE` e `LEGACY_MODES` (riga 18) |
| `backup.js` (1030) | Backup/esporta ZIP e JSON | — |
| `orario.js` | Vedi §3 | — |
| `ai-engine.js` (1146), `scontorno.js` (263), `mask-editor.js` (679) | Modelli AI nel browser, scontorno, editor di maschere | — |
| `gemini.js` (633), `nvidia.js` (403), `pollinations.js` (1497), `varianti-ai.js` (365) | Generazione immagini e testi, «Genera N varianti» | Provider in §14 «nuovo generatore di immagini» |
| `gemini-spesa.js`, `gemini-batch.js`, `gemini-ui.js` | Immagini Gemini a pagamento: tetto di spesa, lavori in batch sulle foto mancanti, schermate e consegna nei set | HANDOFF §8.9; test `test-gemini-batch.js`, `test-gemini-browser.js` |
| `pulisci-immagini.js` | Toglie scritte e difetti dalle immagini dei set: riconoscimento, pennello, ricerca su più set | HANDOFF §8.9 |
| `p2p-sync.js` (761), `offline-share.js` (573), `quick-share.js` (416) | Condivisioni dirette dell'app personale | Non disponibili alle tirocinanti |
| `firebase-sync.js` (251) | Sincronizzazione storica con Realtime Database dell'app personale | **Non è la corsia veloce** (HANDOFF §5, §15) |

### 7.1 `js/app.js` — punti chiave

| Righe | Cosa c'è |
|---|---|
| 3–70 | Inizializzazione (`INIT`) |
| 71–100 | Migrazione sedute «pool» aggregate |
| 101–290 | Ricevitore di file condivisi (`_setupSharedFileReceiver`, `.tashare`) |
| 291–376 | `POOL_ENGINES`, `AGGREGATE_POOL_MODES`, **`filterSetsByMode`** |
| 377–680 | Selettore tag dei giochi a pool; menu a tendina dei set |
| 637–733 | `selectSetFromDropdown`, `viewSetQuickData`, **`loadSelectedSet`** (681) |
| 733–823 | **`loadSetsTogether(setIds)`** (più set in un solo gioco: `state.mergedSets`), `_snapshotCurrentSetData` |
| 824 | `LABEL_ENGINES` (giochi con etichette nascondibili) |
| 883–1192 | Puntatore/penna |
| 1196 | `replayRound` |
| 1219 | **`startGame`**: prepara gli stimoli per modalità (pool, quaderno, memoria di lavoro, intensive tact…) |
| 1463 | **`recordResponse(result)`**: punteggio V/P/X (nota: `game-modes.js` la riavvolge, §16) |
| 1769–1873 | Tipo di seduta (`onSessionTypeChange`), anello del time delay |
| 1875–1948 | **`staScrivendo`**, **`handleShortcuts`** |
| 1952 | **`confirmSaveSession`**; 2009 **`_doSaveSession`**: costruisce la seduta (con rami per `search_find`, `ran_intensivo`, `memory`, `topologia_comp`, `memoria_lavoro`, `intensive_tact`, `go_nogo`…) e chiama `DB.savePatient` |
| 2425–2780 | Libreria dei set (`openLibrary`, `renderLibList`, `loadSet`, `createEmptySet`, `deleteSet`) |
| 2748 | **`MODE_ICONS`**; 2796 `renderModeSelect`; 2917 **`selectModeFromDropdown`** |
| 2933–3156 | Layout attività e modalità personalizzate |
| 3248–3315 | Pulsante indietro e `popstate` (riga 3297 salta i fogli chiusi dal Centro: `_popDelCentro`) |
| 3316–3382 | Varianti dei set |
| 3412–3706 | Pulsanti di prompt visivo; da 3707 pannello «Quaderno» laterale |

### 7.2 `js/game-modes.js` — punti chiave

| Righe | Cosa c'è |
|---|---|
| 3–37 | Utilità (`balancedShuffle`, `getPlaceholderUrl`, `handleImgError`) |
| 38–152 | Autocompletamento personalizzato |
| 153–195 | **`renderGameMode(mode, items)`**: risolve l'engine con `getModeEngine` e smista al renderer (`engine === '…'`) |
| 197 `renderTact` · 226 `renderIntensiveTact` · 324 `renderRan` · 394 `renderRanIntensivo` · 467 `renderFluenza` · 782 `renderTombola` · 869 `renderMemory` · 1103 `renderPoolRandom` · 1157 `renderIntruso` · 1350 `renderAzioneSoggetto` («Chi fa cosa») · 1523 `renderTopologia` · 1717 `renderSequenze` · 2213 `renderCategorizzazione` · 2372 `renderSearchFind` · 2650 `renderTombolaSonora` · 2769 `renderZoom` · 2857 `renderRicorda` · 3135 `renderSingolarePlurale` · 3340 `renderStroopNumerico` · 3484 `renderGoNogo` · 3673 `renderStroopEtichetta` · 3835 `renderTopologiaComp` · 5690 `renderMemoriaLavoro` | I renderer |
| 2038 | Riavvolgimento di `window.recordResponse` per il racconto (Sequenze) |
| 2517 | `window.undoLastAction` |
| 4474–5575 | Quaderno: `renderQuaderno` (4518), `renderQuadernoGeneral` (4823), `renderQuadernoTask` (5299), **`saveQuadernoSession`** (5065) |
| 3848, 5692 | Lettura dei parametri passati dal programma (`state.opzioniGioco`, per `topologia_comp` e `memoria_lavoro`) |

---

## 8. `css/`

| File (righe) | Contenuto | Note |
|---|---|---|
| `tice.css` (1413) | Tutto il Centro: contenitore e barra, bottoni, schede, presa dati (170), programma (277), import (289), campi e fogli (298), tirocinanti (423), avviso aggiornamento (447), pallino (457), task analysis (528), turni (da 590/685), grafici (863, 1276), comportamenti (893), modulo attività (939), diario (998), cartella (1037, 1139), giochi e «Collega» (1354, 1400) | Prefissi `.tice-`, `.tt-`, `.cr-`, `.ma-`, `.gr-`, `.nt-`, `.comp-`, `.campo-`; le variabili `--t-v`, `--t-p`, `--t-x`, `--t-e` stanno su `.tice` (HANDOFF §9) |
| `taccuino.css` (326) | Temi `taccuino` e `taccuino-scuro` (variabili) | Selettore `[data-theme="taccuino"]` |
| `tice-quaderno.css` (243) | Aspetto «quaderno», prefisso `.tq-` | Attivo **solo** con `:root[data-theme^="taccuino"][data-tice-stile="quaderno"]` |
| `styles.css` (1774) | App personale (anche `.it-*` dell'intensive tact) | — |
| `scc.css` (42) | Celeration chart | — |
| `vendor/css/` | `noto-sans.css`, `taccuino-font.css` (font locali) | — |

---

## 9. `custode/`

Il custode ha due sorgenti e un file generato (procedura di aggiornamento: HANDOFF §7.6).

| File (righe) | Ruolo |
|---|---|
| `core.js` (1781) | **Tutta la logica**: nessun servizio Google. Espone `QT` (`creaCustode`, `PERMESSI`, `RUOLI`, `AULA_BASE`, `copiaFirestore`, `bustaV`, `stabile`, `hashRiferiti`, `CHIAVE_STATO_REV`…). Gira anche nel mock e nei test |
| `Code.gs` (626) | Collegamento a Google: `doPost` (21), `doGet` (42), `proprietario_` (54), `custode_` (65: assembla l'ambiente `amb` con `archivio`, `verificaToken`, `creaSessione`, `proprietario`, `ora`, `sha256Hex`, `cache`, `specchio`, `ricordo`), `firestore_` (101), sessioni (`creaSessione_`, `verificaSessione_`, 126–147), `verificaToken_` (148), **`archivioDrive_`** (207–522: l'archivio su Drive), funzioni da eseguire a mano: `configura` (523), `ricostruisciCache` (545), `attivaRisveglio` (559), `disattivaRisveglio`, `risveglio` (567), `impostaFirebase` (589), `riallineaFirebase`, `disattivaFirebase`, `svuotaCache` (618) |
| `custode-completo.gs` (2418) | **Generato** da `tools/componi-custode.js` = `Code.gs` + `core.js`. Non si modifica |
| `appsscript.json` (16) | Manifest (scope, app web) |
| `backup/` | Custode di prima delle aule (`core-prima-delle-aule.js`, `custode-completo-prima-delle-aule.gs`, `LEGGIMI.md`) |

### 9.1 `custode/core.js` — punti chiave

| Righe | Cosa c'è |
|---|---|
| 24–98 | `SCHEMA`, **`PERMESSI`** (29: unico posto dove cambiare i ruoli), `RUOLI`, `GRADO`, `AULA_BASE`, `VERSIONI`, `BOZZE_MS`, `RAFFICA_MS`, percorsi `P` (63), espressioni `RE` (81) |
| 103–305 | Errori e validatori (`testoV`, `interoV`, `idV`, `bustaV`…), limiti (`MAX_PAZIENTE`, `MAX_RISPOSTA`), `RIPETIBILI` (179), `validaCifratura`, **`validaAccessi`** (204), `validaSet` |
| 315–408 | Corsia veloce: **`copiaFirestore`** (335), `fsValore`, `fsCampi`, `fsNome`, `fsCommit`, `fsScadute` |
| 427 | **`creaCustode(amb)`** |
| 430–525 | Cache dello stato (corsia rapida), `PROF` (profilo dei tempi) |
| 527–605 | Specchio su Firestore: `specchia`, `specchiaSicuro`, `pulisciFirestore`, `riallinea` |
| 606–731 | `conLock`, `leggiAccessi`, **`utenteDa`** (639), `revocaChiavi`, `ruoloIn`/`puoIn` (684–690), `voceDi`, `aulaDi`, `vedeRiservato`, **`vede`** (721) |
| 735–838 | Pazienti: `leggiRecord`, `leggiElenco`, `ricostruisciElenco`, `aggiornaElenco`, **`archiviaVersione`** (795), `elencoVersioni`, `potaVersioni` |
| 840–1273 | **`azioni[...]`**: `io` (842), `cifratura.*`, `dispositivo.*`, `dispositivi.*`, `pazienti.elenco`, **`sincronizza.stato`** (1042), `paziente.leggi`/`pazienti.leggi`, `paziente.crea` (1104), **`paziente.salva`** (1149), `paziente.versioni`/`versione`, `paziente.archivia`, `paziente.condivisione`, `paziente.aula` |
| 1275–1398 | `materiali.*` |
| 1400–1478 | `modalita.leggi`, `modalita.aggiorna` |
| 1480–1513 | `turni.leggi`, `turni.salva` |
| 1515–1657 | `persone.elenco`, `accessi.leggi`, `accessi.salva` (`accessiVisti`, `unisciAccessiAdmin`) |
| 1658–1669 | `manutenzione.ricostruisci`, `manutenzione.specchio` |
| 1674–1735 | **`gestisci`** / `gestisciInterno`: ingresso unico (token, sessione, `v: 1`, `rid`) |
| 1738–1770 | `ricostruisci`, `revocaScaduti`, `scalda`, `smaltisci` (richiamabili solo dal codice del server) |

---

## 10. `firestore.rules`, `firebase.json`, `tice-config.js`

| File (righe) | Contenuto |
|---|---|
| `firestore.rules` (168) | Funzioni (28–62): `entrato`, `mail`, `accessiDi`, `abilitata`, `io`, `riservatoMio`, `legge`, `vedeCopia`. Raccolte: `accessi/{e}` (64, sola lettura per sé), `pazienti/{pid}` (68, chiuse ai client), `modifiche/{pid}` (89), `buste/{pid}` (99), `richieste/{id}` (114), `consegne/{id}` (139–160), tutto il resto negato (164). Schema e logica: HANDOFF §7.7. **Non si pubblica da solo**: va incollato in console |
| `firebase.json` (8) | Solo `firestore.rules` e gli **emulatori** (Firestore 127.0.0.1:8085, Auth 9099) per `tools/test-firebase.sh` |
| `tice-config.js` (26) | `window.TICE_CONFIG`: `custodeUrl`, `googleClientId`, `googleDesktopClientId`, `googleDesktopClientSecret`, blocco `firebase` (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`), `dev`. Nessun valore è segreto; **qui non li riporto**. Letto da `tice-sync.js` (`cfgApp()`), `tice-veloce.js` (`configurata`), `build.js` (origine del custode per la CSP) |

---

## 11. `build.js`, `sw.js`, `.github/workflows/`

| File (righe) | Ruolo |
|---|---|
| `build.js` (126) | Rigenera `www/` da zero copiando `index.html`, `privacy.html`, `tice-config.js`, `manifest.webmanifest`, `sw.js`, `css`, `js`, `build`, `img`, `models`, `vendor`, `strumenti` (`itemsToCopy`, riga 11; copia con `copySafeRecursiveSync`). `scriviServiceWorker`: scrive in `www/sw.js` versione (data + hash commit) ed elenco file (esclude `models`, `*.md`, file nascosti). `scriviCsp` (solo con `TICE_CSP=1`): inserisce la Content Security Policy in `index.html` e `privacy.html`; **i servizi esterni nuovi vanno aggiunti a `connect-src`** (HANDOFF §4). Contiene anche una `copyRecursiveSync` non usata e con un errore (`Math.join`): è codice morto, non toccare finché non serve |
| `sw.js` (79) | Service worker: `VERSIONE` e `FILE` sono segnaposto sostituiti da `build.js`; `install` scarica tutti i file, `activate` cancella le cache `tice-app-*` vecchie, `message 'aggiorna'` fa `skipWaiting`, `fetch`: stesso dominio dalla cache, CDN (`gstatic` Firebase, `peerjs`) in cache a parte, il resto (custode, Google) sempre in rete; in sviluppo (versione non scritta) prima la rete |
| `manifest.webmanifest`, `privacy.html` | PWA e informativa |
| `.github/workflows/pages.yml` | «Deploy su GitHub Pages»: su push a `main` e `claude/quaderno-tice` o a mano; passi: `sh tools/test-tutti.sh` → `node build.js` con `TICE_CSP: '1'` → upload → `deploy-pages` con due riprove. Se un test fallisce non si pubblica |
| `.github/workflows/test-quaderno.yml` | «Test Quaderno TICE»: job `test` (`sh tools/test-tutti.sh` e build con controllo `"./index.html"` in `www/sw.js`) e job `browser` (Playwright, `tools/test-app-browser.js`). Parte solo se cambiano certi percorsi (elenco in HANDOFF §10) |
| `.github/workflows/build.yml` | «Build Desktop & Android»: installatori desktop (macOS/Windows) e APK; su tag `v*` e a mano |
| `.github/workflows/android-tablet.yml` | «Build APK per tablet» |

---

## 12. `tools/`, `strumenti/`, `vendor/`, altre cartelle

| Percorso | Cosa fa |
|---|---|
| `tools/test-*.js`, `tools/test-tutti.sh`, `tools/test-firebase.sh` | Test: indice in §15 |
| `tools/componi-custode.js` (39) | Compone `custode/custode-completo.gs` da `Code.gs` + `core.js`; `--verifica` fallisce se non aggiornato (lo chiama `test-tutti.sh`) |
| `tools/custode-mock.js` (283) | Custode locale che usa la **stessa** `custode/core.js` con archivio su disco (`archivioSuDisco`), cache in memoria (`cacheInMemoria`), emulatore Firestore opzionale (`firestoreEmulatore`), verifica token (`verificatore`), server HTTP (`creaServer`). Opzioni e uso: HANDOFF §10. Esporta anche `archivioSuDisco` per `test-custode.js` |
| `tools/genera-icone.js` | Icone da un unico logo vettoriale (usa `sharp`) |
| `tools/guida/` (`schermate.js`, `rifila.py`, `genera.js`) | Genera `docs/guida-centro-tice.pdf` con schermate vere (Playwright) |
| `tools/import_numbers.py`, `tools/numbers-riferimento.py` | Python: import storico in JSON e riferimento per `test-numbers-reader.js` (l'import dell'app è `tice-import.js`) |
| `tools/decifra_tice.py`, `strumenti/apri-dati.html` (214) | Aprire i dati cifrati senza l'app (serve la frase del centro). `apri-dati.html` è copiata da `build.js` nel sito |
| `tools/rmbg_server.py`, `tools/Avvia scontorno PC.bat` | Server locale di scontorno (RMBG-2.0) per l'app personale |
| `tools/pubblica-centro-tice.command` | Doppio clic su Mac: lancia il workflow di pubblicazione con `gh` |
| `vendor/js/` | `qrcode.min.js`, `html5-qrcode.min.js`, `pako.min.js`, `jszip.min.js` |
| `vendor/css/`, `vendor/fonts/`, `vendor/fontawesome/` | Font (Archivo, Gloock, La Belle Aurore, Noto Sans) e icone, in locale |
| `electron/` | `main.js`, `preload.js`, `accesso-google.js` (loopback + PKCE, provato da `test-accesso-desktop.js`), `rmbg.js` |
| `native/`, `native-models/`, `scripts/`, `capacitor.config.json`, `ci/` | App Android (Capacitor), NPU, firma di debug |

---

## 13. Schema delle dipendenze e flusso dei dati

### 13.1 Dipendenze fra moduli (chi usa chi)

```
index.html  ──carica──▶  (ordine di §2)

 PURI (UMD, provati in Node)
 ┌──────────────────────────────────────────────────────────────────────────────────┐
 │ TiceUnisci   TiceCifra   TiceNote ──▶ (TiceData usa TiceUnisci + TiceNote)        │
 │ TiceProgramma ··▶ TiceGioco (solo ripiego)      TiceModalita    TiceComportamenti  │
 │ TiceTurni     TiceStampa (usa Programma+Modalita)   TiceImport ··▶ NumbersReader   │
 │ TiceSCC       TiceGioco   TiceAzioni   TiceIntensive   ImmaginiAI   Orario         │
 └──────────────────────────────────────────────────────────────────────────────────┘
        ▲ usati da                                   ▲ usati da
        │                                            │
 ┌──────┴────────────────────────────┐      ┌────────┴──────────────────────────┐
 │ Centro TICE (DOM)                 │      │ App personale (DOM)               │
 │  TiceHome (nucleo)                │      │  app.js ◀── state.js, db.js       │
 │   ├ tice-home-* (moduli)          │      │  game-modes.js (renderer)         │
 │   ├ tice-diario, tice-cartella    │      │  editor.js, patients.js           │
 │   ├ tice-turni-vista              │      │  dataviz*.js (_vizApi)            │
 │   ├ tice-centro ──▶ TiceSync      │      │  nvidia/pollinations/gemini       │
 │   └ tice-pallino, tice-pwa        │      │   varianti-ai ──▶ ImmaginiAI      │
 │  TiceMorph (disegno parziale)     │      └───────────────────────────────────┘
 └───────────────┬───────────────────┘                     ▲
                 │ lancia / lanciaSenzaSet (selectModeFromDropdown, startGame)
                 └─────────────────────────────────────────┘
                   ▲ DB.savePatient avvolto da: tice-sync, tice-home, tice-home-giochi

 TiceSync (rete e IndexedDB 'tice-sync') ──usa──▶ TiceCifra, TiceUnisci
    ▲ interno / Auth / alCambio            ──▶ custode (POST) ──▶ core.js ──▶ Drive
 TiceVeloce.app ──usa──▶ TiceSync.interno, TiceCifra ──▶ Firestore (SDK da gstatic)
```

Regola pratica: **i moduli puri non conoscono nessuno** (tranne `TiceData` e il ripiego di `TiceProgramma`); i moduli di schermata conoscono `TiceHome.strumenti` e i puri; solo `tice-sync`, `tice-veloce`, `tice-centro` e pochi punti (nomi, `attivo`) conoscono `TiceSync`.

### 13.2 Flusso dei dati, dalla seduta agli altri dispositivi

```
 1. UI                  tice-home.js  schedaAttivita/tasti  ──data-a="segna"──▶ azioni.segna (riga 1117)
        │               (suClick → azioni[data-a])
        ▼
 2. Bozza/stato         T.bozza ──▶ salvaBozza ──▶ localStorage "tice_bozza_<pid>"        (sopravvive alle chiusure)
        │
        │  Termina: azioni.termina ──▶ salvaSeduta (tice-home-salvataggio.js:97)
        │             ├─ TiceProgramma.seduta(...)   crea le voci di patient.history
        │             ├─ TiceData.quando(...)        data/ora della voce
        │             ├─ TiceNote / TiceComportamenti (note e comportamenti)
        │             └─ proponiProssimo             (propone il target successivo, non decide)
        ▼
 3. Archivio locale     salvaPaziente(p) (tice-home.js:71) ──▶ TiceNote.allinea(p) ──▶ DB.savePatient(p)
        │               IndexedDB "StimolatoreLessicaleDB", store "patients"  (+ state.patients in memoria)
        ▼
 4. Coda di sync        DB.savePatient avvolto da tice-sync.agganciaDB:
        │               se S.condivisi.has(pid) ──▶ inCoda(pid) ──▶ meta "coda" (IndexedDB "tice-sync")
        │               timer 0,8 s (con corsia veloce) o 2,5 s ──▶ sincronizza({ soloCoda: true })
        ▼
 5. Invio               spingi(pid): buste(p) = gzip + AES-GCM (TiceCifra, aad "tice:paziente:<id>")
        │               ──▶ chiama('paziente.salva', { …, versioneBase })
        │
        ├─ strada lenta ───────▶ custode Apps Script (Code.gs ▶ core.js ▶ archivioDrive_) ──▶ Drive
        │                         risposta "conflitto" ⇒ TiceUnisci.unisci(base, locale, remoto) e si riprova (≤ 4)
        │
        └─ strada veloce (se TiceVeloce.app.attiva()) ──▶ TiceVeloce.app.pubblica(...)
                                  ──▶ Firestore: modifiche/{pid} + buste/{pid}   (regole: firestore.rules)
        ▼
 6. Altri dispositivi   strada veloce: onSnapshot ▶ TiceSync.interno.applicaLive ▶ applicaRemoto
        │               strada lenta: sincronizza() (stato) ▶ tira() ▶ leggiRecord ▶ applicaRemoto
        │               applicaRemoto: apri (decifra) ▶ TiceUnisci.unisci(base, locale, remoto) ▶ salvaLocale
        ▼
 7. Fusione e UI        tice-unisci.js (tre vie, PER_ID) ▶ DB.savePatient (daSync=true, non rientra in coda)
                        ▶ cambiato('pazienti') ▶ TiceHome.ridisegna()  (aspetta la fine del gesto: T.tocco)
```

Altri flussi che si incrociano:

- **Giochi**: `lancia`/`lanciaSenzaSet` (tice-home.js) → `selectModeFromDropdown` + `selectSetFromDropdown`/`loadSetsTogether` o `startGame` (app.js) → `renderGameMode` (game-modes.js) → `recordResponse` → `_doSaveSession` → `DB.savePatient` → ganci: `tice-home.js:agganciaSalvataggi` (marca `attivitaId`/`targetId`/`fonte`) e `tice-home-giochi.js` (se non c'è un lancio, sposta la seduta nella bozza di oggi).
- **Chiave del centro**: `TiceCifra` (frase, PBKDF2, RSA) ⇄ `TiceSync` (`creaChiave`, `ottieniChiave`, `consegnaChiavi`) ⇄ custode (`dispositivo.*`, `dispositivi.*`) ⇄ corsia veloce (`richieste/`, `consegne/`, `TiceVeloce.creaMotore().consegna`).
- **Permessi**: `core.js` (`PERMESSI`, `utenteDa`, `vede`) → `io` → `TiceSync.S.io` → `TiceSync.puo`/`ruolo` → `tice-centro.js` (`puoProgrammi`, `limitato`, `nellAula`) → `TiceHome` (via `EST`); nella copia degli accessi su Firestore passano da `copiaFirestore` → `accessi/{email}` → `firestore.rules`.
- **Grafici**: `patient.history` → `vizDailyData` (dataviz.js:100) → viste di `_vizApi` (+ `dataviz-tice`, `scc-viz` → `TiceSCC`) → montate da `tice-home-grafici.js` (`montaGrafici`) nei contenitori `[data-grafici]`/`[data-scc]`.

---

## 14. Dove intervenire per…

Per ogni compito: i file nell'ordine in cui conviene toccarli, e la verifica. Tutti i test si lanciano con `NODE_PATH=/opt/node22/lib/node_modules sh tools/test-tutti.sh` (HANDOFF §10); un test nuovo va aggiunto a mano all'elenco di `tools/test-tutti.sh`.

### 14.1 Una nuova vista del Centro

1. Nuovo file `js/tice-<nome>.js` con lo schema di HANDOFF §4 (IIFE, `if (!window.TiceHome) return;`, `const X = TiceHome.strumenti;`). Scrivi `function vistaNuova() { return h\`…\`; }` (usa `barra`/`testata`, `h` con escape).
2. Registrala: `TiceHome.estendi({ viste: { nuova: vistaNuova }, azioni: { … } })`. Si apre con `TiceHome.vai('nuova', pid)` (dentro i moduli: `X.vai`) o con un'azione `data-a="vai-nuova"` che chiama `vai('nuova')`.
3. Aggiungi il `<script>` in `index.html` **dopo** `tice-home-*` (per esempio vicino a `tice-diario`), prima di `tice-pallino`. `tice-*.js` entra da solo nel controllo `node --check` di `test-tutti.sh`.
4. Cose che servono spesso: dopo il disegno, un gancio `aggancio: { dopoVista: (vista, r) => … }` (attenzione: è **un solo slot**, §16) per montare codice sul DOM; contenitori riempiti da altro codice con `data-morph-salta` (§4.2); tabelle che scorrono con `data-scorri` o una classe nota a `disegna()`; stile in `css/tice.css` con un prefisso proprio e in **entrambi** i temi.
5. Verifica: aggiungi un passo a `tools/test-app-browser.js` (apre la vista e fallisce su ogni errore di pagina).

### 14.2 Una nuova azione `data-a`

1. Mettila nel markup: `<button data-a="mia-azione" data-id="…">`.
2. Registrala: nel registro `azioni` del nucleo (`js/tice-home.js`, 940–1519) se è del nucleo, altrimenti `TiceHome.estendi({ azioni: { 'mia-azione': async (el, ev) => … } })` nel modulo giusto. `suClick` (1882) chiama `azioni[b.dataset.a](b, e)` e trasforma un errore lanciato in avviso rosso.
3. **I nomi delle azioni sono un registro unico**: cerca prima `'mia-azione'` per non sovrascriverne una (vince l'ultimo modulo caricato, come per `apri-cartella`).
4. Per un campo (`input`/`select`) usa `data-cambio="nome"` e `estendi({ cambi: { nome: (el, e) => … } })`.
5. Dopo una modifica ai dati: `await salvaPaziente(p)` poi `TiceHome.ridisegna()` (mai `disegna()` da una sincronizzazione).

### 14.3 Un nuovo campo del bambino o della seduta

Campo **semplice** (un valore dentro `patient`, una voce di `history`, un'attività o un target): è un dato normale, **non serve toccare la sincronizzazione né il custode** (il contenuto è cifrato e il custode non lo valida). Percorso:

| Passo | Dove |
|---|---|
| 1. Modello e compatibilità | Documenta il campo nel commento di testa di `js/tice-programma.js` (e in HANDOFF §6). Leggilo **sempre con ripiego** per i dati vecchi (esempio: `(v.e \|\| 0)` per `E-` nelle bozze; `rawE` scritto solo se > 0, `tice-programma.js:331`) |
| 2. Creazione | Voce di seduta: `TiceProgramma.seduta` (`tice-programma.js:310`) e il punto dove la bozza diventa seduta, `salvaSeduta` (`tice-home-salvataggio.js:97`). Campo dell'attività/target: `nuovaAttivita`, `aggiungiTarget` e i moduli `moduloAttivita`/`moduloTarget` (`tice-home-modulo-attivita.js`) |
| 3. Bozza | Forma di `voce()` e `bozza()` in `tice-home.js` (≈ 95–200); se il campo si segna in seduta: `schedaAttivita`/`tasti` e l'azione `segna` |
| 4. **Unione fra dispositivi** | Se è un **array di oggetti con `id`**: aggiungi il percorso a `PER_ID` in `js/tice-unisci.js` (riga 24; per elementi nidificati la chiave è tipo `'programma.attivita.target'`) e prova con `tools/test-tice-sync.js`. Altrimenti due dispositivi si sovrascrivono. Gli scalari e gli oggetti si uniscono già chiave per chiave |
| 5. Cartella | `tice-cartella.js`: `rigaSeduta` (110), `foglioSeduta` (201), `vistaAttivita`, `eEco` se riguarda l'echo |
| 6. Grafici | `vizDailyData` in `js/dataviz.js:100` (serie V/P/X/E del giorno); per la celeration chart `scc.js` (`conteggi`, `punti`) e `scc-viz.js`; viste in `dataviz-tice.js` |
| 7. Stampa | `TiceStampa.voci`/`html` (`tice-stampa.js`) se il campo va sui fogli |
| 8. Altro che legge la seduta | Spostamento di data (`TiceData.spostaVoce`, `contenuto`), correzioni (`tice-home-correzioni.js`), import (`TiceImport.sedute`/`applica`), cartella clinica vecchia (`patients.js`) e unione di sedute dello stesso giorno |
| 9. Test | Il test del modulo puro coinvolto; se tocca l'unione, `test-tice-sync.js` (e `test-tice-data.js` se riguarda le date) |

Se il campo deve essere visibile al custode (aula, riservato, condivisi…) non è più un «campo del bambino»: va in `core.js` (§14.9) e di conseguenza `copiaFirestore` e `firestore.rules` (§14.10).

### 14.4 Una nuova modalità di gioco

Checklist verificata sulle occorrenze di un gioco esistente (`memoria_lavoro`, `go_nogo`, `chi_cosa`):

| Passo | File e punto | Cosa fare |
|---|---|---|
| 1. Registrazione | `js/state.js` `BUILTIN_MODES` (riga 4); gruppo di menu in `getDefaultActivityLayout` (72) | `'mio_gioco': { label: 'Mio gioco', engine: 'mio_gioco' }` e metterlo in un gruppo |
| 2. Icona e etichette | `js/app.js` `MODE_ICONS` (2748); `LABEL_ENGINES` (824) se ha etichette nascondibili | Icona FontAwesome; opzionale |
| 3. Renderer | `js/game-modes.js`: nuova `renderMioGioco(items, stage)` e **un ramo in `renderGameMode`** (153–195) | Il gioco disegna dentro `stage` |
| 4. Avvio/pool | `js/app.js` `startGame` (1219); se pesca gli stimoli dai tag: `POOL_ENGINES`/`AGGREGATE_POOL_MODES` (291–296) e il ramo per engine in `startGame` | |
| 5. Registrazione risposte | `recordResponse` (`app.js:1463`) e, se il gioco ha un proprio punteggio, un ramo nel punto indicato per engine (1544–1700); scorciatoie in `handleShortcuts` (1881) | `staScrivendo` per primo |
| 6. Salvataggio | `_doSaveSession` (`app.js:2009`): ramo per engine che riempie `itemDetails` (per stimolo) e, con più set, `setBreakdown`; `usesField`/`fieldSize` se applicabile (e `LEGACY_ENGINES_WITHOUT_FIELD` in `patients.js` **non** va ampliata: serve solo per sedute vecchie) | Una sola seduta per sessione; `mode` = chiave del gioco |
| 7. Editor dei set | `js/editor.js` (riga 18): i checkbox si costruiscono da `MODES_CONFIG`, quindi basta la registrazione al passo 1. Se servono campi propri per carta (come il «Soggetto» di «Chi fa cosa»), aggiungili in `editor.js` | |
| 8. Nomi per il Centro | `js/tice-modalita.js` `MODALITA` (riga 38): aggiungi la chiave dell'app al quinto elemento della modalità giusta (es. `['attenzione', …, ['stroop_numerico', …, 'mio_gioco']]`) così il programma riconosce il gioco come quella modalità | |
| 9. Grafici | `js/dataviz.js` `VIZ_CONSTRUCTS` (193): aggiungi `mio_gioco: peso` a `modes` del costrutto giusto | |
| 10. Collegamento nel programma **con set** | Automatico: `modiDelSet` (da `set.modes`) → `modiDi` in `tice-home-modulo-attivita.js` → «Somministra con l'app» → `lancia` (`tice-home.js:1749`). Per una modalità **derivata** da un'altra (come `intensive_tact` da `tact`) aggiungila a `DERIVATE` in `js/tice-gioco.js` (213). Valida con qualsiasi set: aggiungila a `GIOCHI_OGNI_SET` in `tice-programma.js` (117) | |
| 11. Collegamento **senza set** | `PARAMETRI_GIOCHI` in `tice-programma.js` (102): elenco di parametri (`tipo`: `tag`, `multi`, `scelta`, `numero`). Il modulo attività e il menu del target li mostrano da soli. In `lanciaSenzaSet` (`tice-home.js:1719`) i parametri passano in `state.opzioniGioco = { mode, opz }`: il renderer li legge una volta sola (esempio: `game-modes.js` 3848 e 5692, con `usata`) | Valuta se `lanciaSenzaSet` ha eccezioni per il tuo gioco (oggi `memoria_lavoro` non usa i tag) |
| 12. Test | Gioco senza set: `test-tice-giochi-liberi.js`; più set/derivati: `test-tice-gioco.js`; riconoscimento della modalità: `test-tice-modalita.js`; schermate: `test-app-browser.js` | |

Se il gioco ha una logica pura (turni, estrazione, conteggi) mettila in un modulo UMD `js/tice-<nome>.js` **prima di `app.js`** in `index.html` (come `tice-azioni.js`) e provalo in Node.

### 14.5 Un nuovo tipo di risposta in seduta (come E+ / E-)

| Passo | Dove |
|---|---|
| Tasti e tipo | `tasti(att, tipo, k)` in `tice-home.js` (494) e `ecoico(att)`; stile dei tasti in `css/tice.css` (`.tasto.<tipo>`, variabili `--t-*` su `.tice`) |
| Segnare/annullare | azioni `segna` (1117), `annulla`/`annulla-ultima` (1159–1160), `annullaUltima` (764); sequenza stringa (`sequenza`: V, P, E, X) e `ultime` per l'annulla |
| Bozza | Il contatore sulla voce (come `e`, può mancare nelle bozze vecchie: leggi con `(v.x \|\| 0)`) in `voce()` e `haDati` (128) |
| Tastiera | `tice-home-tastiera.js` (`tastieraSeduta`) |
| Conteggi e criterio | `TiceProgramma.contaRisposte` (572), `dividiLU` (567), `seduta` (310: campi `raw*`, `total`, `percentage`, `correct`, `prompts`), `criterioRaggiunto` |
| Salvataggio e riepilogo | `salvaSeduta` (`tice-home-salvataggio.js`); `riepilogoEco`/`statoLU` in `tice-home.js`; correzione a posteriori (`tice-home-correzioni.js`) |
| Lettura altrove | `tice-cartella.js` (`eEco`, `rigaSeduta`, `foglioSeduta`), `dataviz.js` (`vizDailyData`), `scc.js` (a che serie assegnare il nuovo esito), `tice-stampa.js` (legenda), unione di sedute dello stesso giorno in `patients.js`, `TiceData.contenuto` |
| Test | `tools/test-tice-eco.js` è il modello (copre tasti, conteggi, `rawE`, scc); `test-tice-lu.js`, `test-tice-td.js` se tocca LU o time delay |

### 14.6 Cambiare il custode (logica, Google, composizione, test, mock)

1. **Logica** (permessi, azioni, validazioni): `custode/core.js`. Una nuova azione = `azioni['nome.azione'] = function (u, d) {…}` (riga 840 e seguenti), con i controlli `puoIn`/`vede`/`richiediVisibile`; se è una scrittura da ripetere in sicurezza aggiungila a `RIPETIBILI` (179). Se l'app deve **rilevare** la funzione, aggiungi un nome all'elenco `funzioni` restituito da `azioni['io']` (842) e leggilo con `S.io.funzioni` (come `conAule`/`conRiservati` in `tice-sync.js`).
2. **Servizi Google** (Drive, cache, lock, UrlFetch, proprietà dello script): `custode/Code.gs`. L'ambiente passato a `QT.creaCustode` è in `custode_()` (65); l'archivio su Drive in `archivioDrive_` (207–522). Un permesso OAuth nuovo va in `custode/appsscript.json` (l'utente deve riautorizzare).
3. **Composizione**: `node tools/componi-custode.js` (rigenera `custode-completo.gs`); `--verifica` è nei test. Mai modificare `custode-completo.gs` a mano.
4. **Chiamata dall'app**: aggiungi il metodo in `tice-sync.js` (`chiama('nome.azione', dati)`) ed esportalo in `window.TiceSync` se serve ad altri moduli.
5. **Test**: logica e permessi → `tools/test-custode.js` (usa `custode-mock.js`); collegamento a Google e operazioni Drive contate → `tools/test-appsscript.js` (esegue `custode-completo.gs` con servizi finti: richiede il file rigenerato); lato app → `tools/test-tice-sync.js`, `tools/test-tice-veloce.js`.
6. **Mock**: `tools/custode-mock.js` usa la stessa `core.js`; si tocca solo se cambia l'**interfaccia dell'ambiente** `amb` (archivio, cache, ora, ecc.).
7. **Backup**: per modifiche rischiose, copia di `custode/backup/` con una nota su cosa si perde (HANDOFF §7.6).
8. **Avviso all'utente**: incollare `custode-completo.gs` in Apps Script e «Nuova versione» della distribuzione esistente (HANDOFF §3 regola 6, §7.6).

### 14.7 Cambiare le regole di Firestore

1. Modifica `firestore.rules` (funzioni in cima, poi `match` per raccolta; schema in HANDOFF §7.7). Le regole devono **dimostrare** ogni query dell'app (HANDOFF §7.7, principio 3).
2. Se la regola dipende dalla copia degli accessi (`accessi/{email}`, `pazienti/{pid}`): cambia `copiaFirestore` in `custode/core.js` (335), poi §14.6 e, per l'utente, `riallineaFirebase()`.
3. Se cambia il modo in cui l'app interroga o scrive: `pianoAscolto`, `costruisciModifica`, `creaBackendFirebase` in `js/tice-veloce.js`.
4. Prova con `sh tools/test-firebase.sh` (emulatori; `test-firebase.js` per le regole, `test-firebase-browser.js` per due browser) e con `tools/test-tice-veloce.js` (senza rete, confronta anche il modello degli accessi).
5. **Il file non si pubblica da solo**: l'utente lo incolla in Console Firebase › Firestore › Regole › Pubblica. `firestore.rules` e `tools/test-tutti.sh` non fanno partire il workflow `test-quaderno.yml` (fuori dai suoi `paths`).

### 14.8 Un nuovo generatore di immagini

Il percorso attuale (NVIDIA, Cloudflare, Gemini) è questo:

1. **Parte pura** (`js/immagini-ai.js`): catalogo modelli, corpo della richiesta (`xxxRichiesta`), lettura della risposta (`xxxRisposta`), errori tipizzati (`errore(tipo, msg)` con `chiave`, `quota`, `limite`, `filtro`, `modello`, `rete`, `server`, `altro`; `xxxErrore`), migrazione delle preferenze (`migraPreferenze`). Esporta tutto dall'oggetto restituito in fondo.
2. **Parte con rete**: un file come `js/nvidia.js` (o dentro `pollinations.js`) con `async function generateXxxImage(prompt, style, opts)` (che usa la parte pura e **lancia** gli errori tipizzati) esposta su `window`; chiave e preferenze in `localStorage`; script aggiunto a `index.html` dopo `immagini-ai.js` (riga 1235 e seguenti).
3. **Integrazione nelle finestre**: scheda del generatore e dispatch in `runImageGeneration` (`pollinations.js:830`, ramo `isGemini`/`isNvidia`/Cloudflare), generazione in blocco (`runBulkPollGeneration`, ≈ 1122–1126) e «Genera N varianti» (`varianti-ai.js`, ≈ 320–327: ramo per `motore`).
4. **CSP**: aggiungi l'host a `connect-src` in `build.js` (altrimenti sul sito pubblicato la chiamata è bloccata; in locale funziona). Se il servizio non ammette CORS dal browser serve l'app Android (caso NVIDIA).
5. **Test**: `tools/test-immagini-ai.js` (richieste di ogni modello, errori, migrazione, ciclo delle varianti con `fetch` finto; carica `immagini-ai`, `nvidia`, `pollinations` in un contesto `vm`). Senza chiavi vere non si prova il servizio reale: dirlo (HANDOFF §3 regola 8).

### 14.9 Altri compiti frequenti

| Compito | Dove |
|---|---|
| Nuova modalità/categoria di serie del dizionario | `js/tice-modalita.js` (`MODALITA`, `CATEGORIE`); test `test-tice-modalita.js` |
| Cambiare i permessi di un ruolo | `PERMESSI` in `custode/core.js` (29) → §14.6; e, per le tirocinanti lato app, `limitato()` in `tice-centro.js` |
| Nuovo comportamento o campo dei comportamenti | `tice-comportamenti.js` (dati), `tice-home-comportamenti.js` (UI), `tice-cartella.js` (`vistaComportamenti`); test `test-tice-comportamenti.js` |
| Cambiare i turni | dati `tice-turni.js`, UI `tice-turni-vista.js`, custode `turni.leggi/salva`, `TiceSync.leggiTurni/modificaTurni`; test `test-tice-turni.js` |
| Nuovo servizio esterno chiamato dal browser | `connect-src` in `build.js` (§11) |
| Nuova libreria locale | `vendor/js/` + `<script>` in `index.html` (si copia da sola in `www/` e nell'elenco offline) |
| Aggiornare l'SDK di Firebase | `SDK_VERSIONE` in `js/tice-veloce.js` (solo con versione pubblicata da almeno due settimane) |
| Nuova etichetta, stile o colore | `css/tice.css` (+ variabili in `css/taccuino.css`); controlla entrambi i temi e l'aspetto «classico» (HANDOFF §9) |

---

## 15. Indice dei test in `tools/`

Elenco in `tools/test-tutti.sh` (24 test, in quest'ordine) più la verifica `componi-custode.js --verifica` e `node --check` su `js/numbers-reader.js`, `js/tice-*.js`, `state.js`, `patients.js`, `dataviz.js`, `gemini.js`, `immagini-ai.js`, `varianti-ai.js`, `nvidia.js`, `pollinations.js`, `editor.js`, `app.js`, `tice-config.js`, `sw.js`, `electron/*.js`. Stile: `ok(...)`/`prova(...)` con riepilogo «riuscite/fallite» ed `exit 1`.

| Test (righe) | In `test-tutti.sh` | Cosa copre | Codice provato |
|---|---|---|---|
| `test-custode.js` (1054) | sì | Regole del custode: ruoli, aule, riservati, conflitti, versioni, cifratura delle buste, copia degli accessi su Firestore, validazioni | `custode/core.js` via `custode-mock.js` (`archivioSuDisco`) |
| `test-appsscript.js` (401) | sì | `Code.gs` con servizi Google finti (Drive, Cache, Lock, UrlFetch, Utilities): percorsi su Drive, cache, file binari, token, **conta le operazioni Drive** per salvataggio | `custode/custode-completo.gs` (via `vm`) |
| `test-tice-gioco.js` (242) | sì | Più set insieme, gioco → seduta di oggi (bozza), firma anti-doppioni, dettaglio per set | `tice-gioco.js`, `tice-programma.js`, `tice-unisci.js` |
| `test-tice-azioni.js` (247) | sì | «Chi fa cosa»: carte, varianti, estrazione, field, avvisi, punteggi, dati vecchi (alias `chi_lo_fa`/`cosa_fa`) | `tice-azioni.js`, `tice-gioco.js`, `tice-programma.js` |
| `test-tice-intensive.js` (196) | sì | Intensive tact: coda con riproposizione, quattro dati, annulla, riepilogo per stimolo e per set, seduta → bozza | `tice-intensive.js`, `tice-gioco.js`, `tice-modalita.js`, `tice-programma.js` |
| `test-immagini-ai.js` (333) | sì | Richieste di ogni modello (NVIDIA, Cloudflare), errori, migrazione, Worker con binding finto, ciclo delle varianti; `fetch` finto | `immagini-ai.js`, `nvidia.js`, `pollinations.js` |
| `test-tice-collega.js` (117) | sì | Collegare target e set, abbinamento multiplo, scollegamento, suggerimenti per nome | `tice-programma.js` |
| `test-tice-giochi-liberi.js` (125) | sì | Giochi senza set (topologia, pool, memoria di lavoro) con parametri; cerca-trova con tutti i set | `tice-programma.js`, `tice-unisci.js` |
| `test-tice-veloce.js` (442) | sì | Motore della corsia veloce con backend finto, accesso silenzioso (carica la parte `Auth` di `tice-sync.js` in `vm`), copia degli accessi | `tice-veloce.js`, `tice-sync.js` (Auth), `custode/core.js` |
| `test-tice-note.js` (53) | sì | Diario a voci e unione fra dispositivi | `tice-note.js`, `tice-unisci.js` |
| `test-tice-sync.js` (160) | sì | **Cifratura** e **fusione a tre vie** (non carica `tice-sync.js`, nonostante il nome) | `tice-cifra.js`, `tice-unisci.js` |
| `test-accesso-desktop.js` (140) | sì | Accesso Google del desktop contro un Google finto: consenso, PKCE, rinnovo, revoca | `electron/accesso-google.js` |
| `test-tice-import.js` (371) | sì | Import dei quaderni su un quaderno sintetico (con file e riferimento reali, se passati) | `tice-import.js` |
| `test-tice-modalita.js` (76) | sì | Riconoscimento delle modalità dei quaderni | `tice-modalita.js` |
| `test-tice-stampa.js` (88) | sì | Griglie A4 | `tice-stampa.js` |
| `test-orario.js` (14) | sì | Date europee e ore 12/24 | `orario.js` |
| `test-tice-turni.js` (139) | sì | Turni: sovrapposizioni, modello, fasce | `tice-turni.js` |
| `test-tice-ta.js` (40) | sì | Task analysis nel programma | `tice-programma.js` |
| `test-tice-td.js` (46) | sì | Time delay: secondi, cambi, decisioni | `tice-programma.js` |
| `test-tice-lu.js` (54) | sì | Learn unit contate | `tice-programma.js` |
| `test-tice-eco.js` (93) | sì | Echo to tact: E-, `rawE`, celeration chart | `tice-programma.js`, `scc.js`, `tice-unisci.js` |
| `test-tice-comportamenti.js` (38) | sì | Comportamenti problema | `tice-comportamenti.js` |
| `test-tice-data.js` (155) | sì | Data delle voci, spostamento di voci e giornate, fusione fra due dispositivi dopo lo spostamento | `tice-data.js`, `tice-note.js`, `tice-unisci.js`, `tice-comportamenti.js` |
| `test-scc.js` (95) | sì | Celeration chart: celerazione, metodi, fasi | `scc.js`, `tice-unisci.js` |
| `test-numbers-reader.js` (45) | **no** (a mano) | Confronto cella per cella con `numbers-parser` (richiede un file `.numbers` e un riferimento JSON) | `numbers-reader.js` |
| `test-app-browser.js` (1440) | **no** (a mano, lento) | Percorso completo nel browser con Playwright: bambino → attività → seduta → salvataggio → nota/diario → grafici → cartella; import, classifica, modulo attività, giochi con più set, «Chi fa cosa», intensive tact, giochi senza set, generatori di immagini (`fetch` intercettato), telefono/tablet. `TICE_SHOT=<cartella>` salva screenshot, `TICE_DEBUG=1` dettagli | l'app intera (`index.html` servita da un server locale, service worker bloccato) |
| `test-firebase.js` (315) | **no** (`test-firebase.sh`) | Regole di Firestore contro il custode vero per ruolo/aula/riservato/scadenza, richiesta e consegna della chiave (emulatori) | `firestore.rules`, `custode/core.js`, `tice-veloce.js` |
| `test-firebase-browser.js` (107) | **no** (`test-firebase.sh`) | Due browser con l'app vera, custode finto ed emulatori: consegna della chiave, propagazione di una modifica, riserva automatica | app + `tice-veloce.js` + `custode-mock.js` |
| `test-firebase.sh` (24) | **no** | Prepara gli strumenti in `~/.cache/tice-firebase`, lancia `test-tice-veloce.js` e poi `test-firebase.js` e `test-firebase-browser.js` dentro gli emulatori | — |
| `test-tutti.sh` (12) | — | Il lanciatore di tutti i test «sì» sopra | — |

Non coperti da nessun test automatico: `tice-home*.js`, `tice-centro.js`, `tice-cartella.js`, `tice-diario.js`, `tice-turni-vista.js` (solo indirettamente da `test-app-browser.js`), `tice-pwa.js`, `tice-morph.js`, `app.js`/`game-modes.js` (a parte il controllo di sintassi).

---

## 16. Cose da sapere (trappole verificate nel codice)

- **`DB.savePatient` è avvolto tre volte** (nell'ordine di caricamento degli `avvia`): da `tice-sync.js` (`agganciaDB`, mette in coda i bambini condivisi), da `tice-home.js` (`agganciaSalvataggi`, marca le sedute di un gioco lanciato dal programma) e da `tice-home-giochi.js` (`agganciaSalvataggi`, sposta una seduta di gioco avviata direttamente nella bozza di oggi). Un salvataggio fatto dalla sincronizzazione usa il flag `daSync` per non rientrare in coda. Prima di aggiungere un quarto livello leggi tutti e tre.
- **Un solo slot per nome di aggancio.** `estendi` fa `Object.assign(EST, aggancio)`: due moduli con lo stesso nome (`dopo`, `dopoVista`, `striscia`…) si sovrascrivono. Oggi `tice-centro.js` usa `dopo` e `tice-diario.js` usa `dopoVista`: usa un nome nuovo o componi le funzioni.
- **Un solo registro per le azioni** (`data-a`), come sopra: `apri-cartella` è definita due volte.
- **`PER_ID` non è esportato** da `tice-unisci.js`: si cambia solo lì dentro. Gli array con `id` annidati nel programma (come `misure`, `passi`) non sono nella tabella: seguono la regola dell'array intero.
- **`window.recordResponse` è riscritta** da `game-modes.js` (riga 2038, per il racconto) sopra la versione di `app.js` (1463): se la modifichi, controlla anche quella.
- **`tice-veloce.js` parte da solo** solo se `window.TiceSync.interno` esiste già al caricamento (per questo è dopo `tice-sync.js`) e se `TICE_CONFIG.firebase` è completo; altrimenti `TiceVeloce.app` è `null` e tutto il codice che lo usa lo tratta come assente.
- **`test-tice-sync.js` non prova `tice-sync.js`** ma `tice-cifra.js` e `tice-unisci.js`; la parte di accesso di `tice-sync.js` è provata da `test-tice-veloce.js`. Il resto di `tice-sync.js` (coda, giri, aule) si prova solo a mano o con il mock del custode e `test-app-browser.js`.
- **`build.js`** contiene una funzione non usata (`copyRecursiveSync`) con `Math.join`: la copia vera è `copySafeRecursiveSync`.
- **`tice-home.js` ridisegna con `TiceMorph`**: un contenitore riempito da altro codice senza `data-morph-salta` (o `data-grafici`/`data-scc`) viene azzerato al ridisegno successivo.
- **Numeri di riga**: questa mappa è una fotografia di `0116a6d`; per i punti sensibili cerca sempre per nome.
