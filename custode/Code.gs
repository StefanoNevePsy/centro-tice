/**
 * Quaderno TICE — custode su Google Apps Script.
 *
 * Questo file collega la logica (core.gs, identica a custode/core.js) ai servizi
 * Google: Drive per i file, LockService per le scritture, UrlFetch per verificare
 * l'identita'. Tutte le regole su chi puo' fare cosa stanno in core.gs.
 *
 * Installazione: docs/configurazione.md. In breve:
 *   1. Proprieta' dello script: CARTELLA_RADICE, GOOGLE_CLIENT_ID
 *      (e GOOGLE_CLIENT_ID_DESKTOP per l'app installata su Mac e Windows).
 *   2. Esegui una volta `configura` dall'editor.
 *   3. Distribuisci come app web: "Esegui come: Me", "Chi ha accesso: Chiunque".
 */

var VERSIONE_CUSTODE = '2.0.0';
var PROP = PropertiesService.getScriptProperties();

// ---------------------------------------------------------------------------
// Ingresso HTTP
// ---------------------------------------------------------------------------
function doPost(e) {
  var risposta;
  try {
    var corpo = (e && e.postData && e.postData.contents) || '';
    if (corpo.length > 40 * 1024 * 1024) {
      risposta = { ok: false, errore: 'richiesta-non-valida', messaggio: 'Richiesta troppo grande.' };
    } else {
      var richiesta;
      try { richiesta = JSON.parse(corpo); } catch (e) { richiesta = undefined; }
      risposta = richiesta === undefined
        ? { ok: false, errore: 'richiesta-non-valida', messaggio: 'Richiesta non leggibile.' }
        : custode_().gestisci(richiesta);
    }
  } catch (err) {
    // Configurazione o servizi Google (Drive, cache) non disponibili: l'app riprova
    risposta = { ok: false, errore: 'interno', messaggio: 'Errore interno del custode: ' + String(err && err.message || err).slice(0, 300) };
  }
  return ContentService.createTextOutput(JSON.stringify(risposta)).setMimeType(ContentService.MimeType.JSON);
}

// Solo per verificare dal browser che il custode risponda. Non espone dati.
function doGet() {
  return ContentService.createTextOutput(JSON.stringify({
    ok: true, servizio: 'custode Quaderno TICE', versione: VERSIONE_CUSTODE,
    configurato: !!(PROP.getProperty('CARTELLA_RADICE') && PROP.getProperty('GOOGLE_CLIENT_ID')),
    corsiaVeloce: !!PROP.getProperty('FIREBASE_PROJECT_ID'),
  })).setMimeType(ContentService.MimeType.JSON);
}

// Chi ospita il custode, sempre admin. Lo si legge da Google una volta e lo si
// ricorda nelle proprieta' dello script: se Google per un attimo non lo dice,
// il proprietario non viene scambiato per uno sconosciuto.
var _proprietario = null;
function proprietario_() {
  if (_proprietario) return _proprietario;
  var p = PROP.getProperty('PROPRIETARIO');
  if (p) return (_proprietario = String(p).trim().toLowerCase());
  var e = '';
  try { e = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase(); } catch (x) { e = ''; }
  if (e) { try { PROP.setProperty('PROPRIETARIO', e); } catch (x) { /* si riprova la prossima volta */ } }
  return e;
}

var _custode = null;
function custode_() {
  if (_custode) return _custode;
  _custode = QT.creaCustode({
    archivio: archivioDrive_(),
    verificaToken: verificaToken_,
    creaSessione: creaSessione_,
    proprietario: proprietario_,
    ora: function () { return new Date().toISOString(); },
    sha256Hex: function (b64) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.base64Decode(b64))); },
    // Corsia rapida dello «stato del centro» (vedi core.js): chiavi gia' corte, valori < 100 KB, TTL max 6 ore
    cache: (function () {
      var c = cronoCache_(CacheService.getScriptCache());
      return {
        get: function (k) { return c.get(k); },
        getAll: function (chiavi) { return c.getAll(chiavi); },
        put: function (k, v, secondi) { c.put(k, v, Math.min(secondi || 600, 21600)); },
        remove: function (k) { c.remove(k); },
      };
    })(),
    // Corsia veloce (facoltativa): copia degli accessi su Firestore. Esiste solo se e' impostata la
    // proprieta' FIREBASE_PROJECT_ID (vedi docs/firebase.md); senza, il custode e' quello di sempre.
    specchio: firestore_(),
    // Risposte alle scritture gia' fatte, per i reinvii dell'app (10 minuti)
    ricordo: {
      leggi: function (k) { return CacheService.getScriptCache().get(chiaveCache_(k)); },
      scrivi: function (k, v) { CacheService.getScriptCache().put(chiaveCache_(k), v, 600); },
    },
  });
  return _custode;
}

// ---------------------------------------------------------------------------
// Firestore (corsia veloce): solo la copia degli accessi, scritta da qui e da nessun altro.
// Usa l'account del proprietario (ScriptApp.getOAuthToken, scope datastore): per questo il progetto
// Apps Script va collegato allo STESSO progetto Google Cloud di Firebase (docs/firebase.md).
// ---------------------------------------------------------------------------
function firestore_() {
  var progetto = PROP.getProperty('FIREBASE_PROJECT_ID');
  if (!progetto) return null;
  var base = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(progetto) + '/databases/(default)/documents';
  function chiama(azione, corpo) {
    var r = UrlFetchApp.fetch(base + azione, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(corpo), muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    });
    var codice = r.getResponseCode();
    if (codice < 200 || codice >= 300) throw new Error('Firestore ' + codice + ': ' + String(r.getContentText()).slice(0, 200));
    return JSON.parse(r.getContentText() || 'null');
  }
  return {
    progetto: progetto,
    commit: function (corpo) { return chiama(':commit', corpo); },
    interroga: function (corpo) { return chiama(':runQuery', corpo); },
  };
}

// ---------------------------------------------------------------------------
// Identita': verifica dell'ID token di "Accedi con Google"
// ---------------------------------------------------------------------------
// Sessione del custode: «s1.<dati>.<firma>», firmata con un segreto che il custode
// crea da solo nelle proprietà dello script. Dura SESSIONE_GIORNI giorni.
var SESSIONE_GIORNI = 30;
function segretoSessione_() {
  var s = PROP.getProperty('SESSIONE_SEGRETO');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); PROP.setProperty('SESSIONE_SEGRETO', s); }
  return s;
}
function firmaSessione_(dati) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(dati, segretoSessione_())).replace(/=+$/, '');
}
function creaSessione_(id) {
  var scade = Math.floor(Date.now() / 1000) + SESSIONE_GIORNI * 86400;
  var dati = Utilities.base64EncodeWebSafe(JSON.stringify({ e: id.email, n: id.nome, x: scade }), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return { token: 's1.' + dati + '.' + firmaSessione_(dati), scade: scade };
}
function verificaSessione_(token) {
  var p = token.split('.');
  if (p.length !== 3 || firmaSessione_(p[1]) !== p[2]) throw new Error('sessione non valida');
  var d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p[1])).getDataAsString());
  if (!(d.x > Date.now() / 1000)) throw new Error('sessione scaduta');
  return { email: String(d.e).toLowerCase(), nome: d.n || d.e, sessione: true };
}

function verificaToken_(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) throw new Error('token mancante');
  if (token.indexOf('s1.') === 0) return verificaSessione_(token);
  // Client dell'app web e, se c'è, dell'app desktop (accesso dal browser di sistema)
  var clientIds = [PROP.getProperty('GOOGLE_CLIENT_ID'), PROP.getProperty('GOOGLE_CLIENT_ID_DESKTOP')].filter(Boolean);
  if (!clientIds.length) throw new Error('GOOGLE_CLIENT_ID non configurato');

  // Un token si verifica una volta e poi si ricorda fino alla sua scadenza:
  // evita una chiamata a Google per ogni richiesta dell'app.
  var cache = CacheService.getScriptCache();
  var chiave = 'tok:' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var inCache = cache.get(chiave);
  if (inCache) return JSON.parse(inCache);

  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('token rifiutato da Google');
  var t = JSON.parse(r.getContentText());

  // Il token deve essere stato emesso da Google, per QUESTA app, non scaduto,
  // e riferito a un'email verificata.
  if (clientIds.indexOf(t.aud) < 0) throw new Error('token emesso per un\'altra app');
  if (t.iss !== 'accounts.google.com' && t.iss !== 'https://accounts.google.com') throw new Error('emittente non valido');
  if (String(t.email_verified) !== 'true') throw new Error('email non verificata');
  var adesso = Math.floor(Date.now() / 1000);
  var scade = Number(t.exp);
  if (!(scade > adesso)) throw new Error('token scaduto');

  var identita = { email: String(t.email).toLowerCase(), nome: t.name || t.given_name || t.email };
  var durata = Math.max(1, Math.min(21600, scade - adesso - 60));
  cache.put(chiave, JSON.stringify(identita), durata);
  return identita;
}

// Misure della richiesta in corso (per `fasi` nella risposta): millisecondi passati nella cache di
// Apps Script e numero di operazioni sui servizi Drive (ognuna costa da 0,3 a 1,5 secondi).
var _mCache = 0, _nDrive = 0;
function cronoCache_(c) {
  function t(fn) { var t0 = Date.now(); try { return fn(); } finally { _mCache += Date.now() - t0; } }
  return {
    get: function (k) { return t(function () { return c.get(k); }); },
    getAll: function (ks) { return t(function () { return c.getAll(ks); }); },
    put: function (k, v, s) { return t(function () { return c.put(k, v, s); }); },
    putAll: function (o, s) { return t(function () { return c.putAll(o, s); }); },
    remove: function (k) { return t(function () { return c.remove(k); }); },
  };
}

// Le chiavi della cache di Apps Script hanno un limite di lunghezza
function chiaveCache_(k) {
  return 'r:' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, k));
}

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

// ---------------------------------------------------------------------------
// Archivio su Drive, con percorsi tipo "Pazienti/pz_x/paziente.json"
// ---------------------------------------------------------------------------
function archivioDrive_() {
  var radiceId = PROP.getProperty('CARTELLA_RADICE');
  if (!radiceId) throw new Error('CARTELLA_RADICE non configurata');
  var cache = cronoCache_(CacheService.getScriptCache());
  var memoria = {};   // cache della singola richiesta
  var gen = generazioneCache_();

  // Ogni chiamata ai servizi Drive passa di qui: serve solo a contarle
  function D(fn) { _nDrive++; return fn(); }

  function radice() { return memoria.radice || (memoria.radice = D(function () { return DriveApp.getFolderById(radiceId); })); }

  // Gli id di file e cartelle si ricordano 6 ore. Quelli dei file cambiano generazione con
  // svuotaCache(): un file spostato a mano nel cestino non resta mai in uso.
  function chiaveF(p) { return 'f' + gen + ':' + p; }

  // --- Drive API v3 (REST parallelo, con fallback automatico su DriveApp) ---
  var API_DRIVE = 'https://www.googleapis.com/drive/v3';
  var API_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  var apiFallita = false, _apiToken = null;
  function apiAbilitata() {
    return !apiFallita
      && typeof ScriptApp !== 'undefined' && typeof ScriptApp.getOAuthToken === 'function'
      && typeof UrlFetchApp !== 'undefined' && typeof UrlFetchApp.fetch === 'function' && typeof UrlFetchApp.fetchAll === 'function';
  }
  function apiToken() { return _apiToken || (_apiToken = ScriptApp.getOAuthToken()); }
  function apiControllaErrore(res) {
    var code = res.getResponseCode();
    if (code === 403 || code === 404) {
      var txt = '';
      try { txt = res.getContentText() || ''; } catch (e) { /* ok */ }
      if (/accessNotConfigured|API has not been used|has not been used in project/i.test(txt)) apiFallita = true;
    }
    return code;
  }
  function apiCartellaId(percorso, crea) {
    if (!percorso) return radiceId;
    var c = cache.get('d:' + percorso);
    if (c) return c;
    var dir = cartella(percorso, !!crea);
    return dir ? dir.getId() : null;
  }
  function apiHeader(hs, nome) {
    if (!hs) return null;
    var target = nome.toLowerCase();
    for (var k in hs) if (k.toLowerCase() === target) return hs[k];
    return null;
  }
  function apiElencaId(percorso) {
    var dirId = apiCartellaId(percorso, false);
    if (!dirId) return {};
    var out = {}, pageToken = null, tok = apiToken();
    do {
      var q = "'" + dirId + "' in parents and trashed = false";
      var url = API_DRIVE + '/files?q=' + encodeURIComponent(q) + '&fields=' + encodeURIComponent('nextPageToken,files(id,name)') + '&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
      var res = D(function () { return UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true }); });
      var code = apiControllaErrore(res);
      if (code < 200 || code >= 300) throw new Error('Drive API list ' + code);
      var dati = JSON.parse(res.getContentText() || '{}');
      (dati.files || []).forEach(function (f) {
        if (f && f.name && f.id) {
          out[f.name] = f.id;
          cache.put(chiaveF(percorso ? percorso + '/' + f.name : f.name), f.id, 21600);
        }
      });
      pageToken = dati.nextPageToken || null;
    } while (pageToken);
    return out;
  }
  function apiScaricaBatch(ids) {
    if (!ids.length) return [];
    var tok = apiToken();
    var reqs = ids.map(function (id) {
      return {
        url: API_DRIVE + '/files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true',
        headers: { Authorization: 'Bearer ' + tok },
        muteHttpExceptions: true
      };
    });
    var resps = D(function () { return UrlFetchApp.fetchAll(reqs); });
    resps.forEach(function (r) { apiControllaErrore(r); });
    return resps;
  }
  function nomiEIdFileImpl(percorso) {
    if (apiAbilitata()) {
      try { return apiElencaId(percorso); } catch (e) { /* fallback su DriveApp */ }
    }
    var dir = cartella(percorso, false), out = {};
    if (!dir) return out;
    var cerca = !!dir.searchFiles;
    var it = D(function () { return cerca ? dir.searchFiles('trashed = false') : dir.getFiles(); });
    while (D(function () { return it.hasNext(); })) {
      var f = D(function () { return it.next(); });
      if (cerca || !D(function () { return f.isTrashed(); })) {
        var nome = D(function () { return f.getName(); }), id = D(function () { return f.getId(); });
        out[nome] = id;
        cache.put(chiaveF(percorso ? percorso + '/' + nome : nome), id, 21600);
      }
    }
    return out;
  }

  // Cartella di un percorso ("Pazienti/pz_x"), creandola se serve.
  function cartella(percorso, crea) {
    if (!percorso) return radice();
    var m = memoria['d:' + percorso];
    if (m) return m;
    if (m === null && !crea) return null;   // gia' cercata in questa richiesta: non c'e'
    var parti = percorso.split('/');
    var nome = parti.pop();
    if (m === undefined) {
      var id = cache.get('d:' + percorso);
      if (id) {
        try {
          var f = D(function () { return DriveApp.getFolderById(id); });
          memoria['d:' + percorso] = f;
          return f;
        } catch (e) { cache.remove('d:' + percorso); }
      }
    }
    var genitore = cartella(parti.join('/'), crea);
    if (!genitore) { memoria['d:' + percorso] = null; return null; }
    var trovata = null;
    if (m !== null) {   // (se gia' cercata e assente, per crearla non si cerca di nuovo)
      var it = D(function () { return genitore.getFoldersByName(nome); });
      trovata = D(function () { return it.hasNext() ? it.next() : null; });
    }
    if (!trovata && crea) trovata = D(function () { return genitore.createFolder(nome); });
    if (trovata) {
      cache.put('d:' + percorso, trovata.getId(), 21600);
      memoria['d:' + percorso] = trovata;
    } else memoria['d:' + percorso] = null;
    return trovata;
  }

  function file(percorso) {
    if (memoria['f:' + percorso] !== undefined) return memoria['f:' + percorso];
    var id = cache.get(chiaveF(percorso));
    if (id) {
      // l'id e' stato scritto da noi o trovato in una ricerca per nome: se il file e' stato tolto dal
      // custode (elimina) l'id non c'e' piu'; un file tolto a mano si ritrova con svuotaCache()
      try {
        var f = D(function () { return DriveApp.getFileById(id); });
        memoria['f:' + percorso] = f;
        return f;
      } catch (e) { /* rimosso: si cerca per nome */ }
      cache.remove(chiaveF(percorso));
    }
    var parti = percorso.split('/');
    var nome = parti.pop();
    var dir = cartella(parti.join('/'), false);
    var trovato = null;
    if (dir) {
      var it = D(function () { return dir.getFilesByName(nome); });
      while (D(function () { return it.hasNext(); })) {
        var cand = D(function () { return it.next(); });
        if (!D(function () { return cand.isTrashed(); })) { trovato = cand; break; }
      }
    }
    if (trovato) cache.put(chiaveF(percorso), trovato.getId(), 21600);
    memoria['f:' + percorso] = trovato;
    return trovato;
  }

  // Il contenuto dei file JSON si tiene anche nella cache di Apps Script (molto
  // più veloce di Drive) e si aggiorna a ogni scrittura, che passa sempre di qui.
  // I file grandi in pezzi da 90 KB (fino a ~900 KB); le versioni precedenti
  // dei pazienti no (si leggono di rado). Un pezzo perso o una cache svuotata
  // fanno rileggere da Drive, mai mezzo file.
  var PEZZO = 90000, MAX_PEZZI = 10;
  var daTenere = function (p) { return !/\/versioni\//.test(p); };
  // la generazione cambia con svuotaCache(): da lì tutto si rilegge da Drive
  function chiaveC(p) { return 'c' + gen + ':' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, p)).slice(0, 40); }
  // undefined: la cache non sa niente; null: il file non c'è; testo: il contenuto
  function daCache(p) {
    if (!daTenere(p)) return undefined;
    var k = chiaveC(p), testa = cache.get(k);
    if (!testa) return undefined;
    try {
      var t = JSON.parse(testa);
      if (t.assente) return null;
      var chiavi = [];
      for (var i = 0; i < t.n; i++) chiavi.push(k + ':' + t.tag + ':' + i);
      var pezzi = cache.getAll(chiavi), out = '';
      for (var j = 0; j < chiavi.length; j++) { if (pezzi[chiavi[j]] == null) return undefined; out += pezzi[chiavi[j]]; }
      return out.length === t.len ? out : undefined;
    } catch (e) { return undefined; }
  }
  // true se il contenuto e' in cache (per i file rimandati: la cache e' l'unica copia aggiornata)
  function inCache(p, testo) {
    if (!daTenere(p)) return false;
    var k = chiaveC(p);
    try {
      if (testo == null) { cache.put(k, JSON.stringify({ assente: true }), 21600); return true; }
      if (testo.length > PEZZO * MAX_PEZZI) { cache.remove(k); return false; }
      var tag = Math.random().toString(36).slice(2, 8), n = Math.ceil(testo.length / PEZZO), pezzi = {};
      for (var i = 0; i < n; i++) pezzi[k + ':' + tag + ':' + i] = testo.slice(i * PEZZO, (i + 1) * PEZZO);
      cache.putAll(pezzi, 21600);
      cache.put(k, JSON.stringify({ tag: tag, n: n, len: testo.length }), 21600);
      return true;
    } catch (e) { try { cache.remove(k); } catch (x) { /* solo una comodità */ } return false; }
  }

  // --- Scritture rimandate -------------------------------------------------------
  // Alcuni file sono ricostruibili da altri (l'elenco dei bambini, l'indice delle versioni di
  // ciascuno): durante il lavoro si tengono aggiornati nella cache, e su Drive si scrivono al
  // massimo ogni RITARDO_MS (o dal risveglio periodico). Nelle proprieta' dello script resta
  // scritto quali file hanno su Drive una copia indietro: se la cache li perde, il custode non
  // si fida di Drive e li ricostruisce. Anche le versioni superate da eliminare aspettano il
  // risveglio. Si scrive sempre dentro il lucchetto delle scritture.
  var RITARDO_MS = 10 * 60000, MAX_PROP = 7000, MAX_DA_ELIMINARE = 30;
  var rinv = null;
  function rinvCarica() {
    if (rinv) return rinv;
    try { rinv = JSON.parse(PROP.getProperty('RINVIATI') || 'null'); } catch (e) { rinv = null; }
    if (!rinv || typeof rinv !== 'object') rinv = {};
    if (!rinv.s || typeof rinv.s !== 'object') rinv.s = {};
    if (!Array.isArray(rinv.d)) rinv.d = [];
    return rinv;
  }
  function rinvSalva() {
    var r = rinvCarica();
    if (!Object.keys(r.s).length && !r.d.length) PROP.deleteProperty('RINVIATI');
    else PROP.setProperty('RINVIATI', JSON.stringify(r));
  }
  function inRitardo(p) { return !!rinvCarica().s[p]; }
  function leggiNonRinviato(p) {
    var testo = testoDaDrive(p);
    return testo == null ? null : JSON.parse(testo);
  }

  // Una copia letta da Drive entra in cache solo se nessuno può scrivere intanto:
  // dentro il lucchetto delle scritture, o prendendolo se è libero. Altrimenti una
  // lettura lenta potrebbe rimettere in cache la versione vecchia di un file
  // appena salvato da un'altra persona.
  var inLock = false;
  function apiIdNoto(p) {
    var m = memoria['f:' + p];
    if (m === null) return null;
    if (m && typeof m.getId === 'function') return m.getId();
    return cache.get(chiaveF(p)) || null;
  }
  function testoDrive(p) {
    if (apiAbilitata()) {
      var id = apiIdNoto(p);
      if (id) {
        try {
          var res = D(function () {
            return UrlFetchApp.fetch(API_DRIVE + '/files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true', {
              headers: { Authorization: 'Bearer ' + apiToken() }, muteHttpExceptions: true
            });
          });
          var code = apiControllaErrore(res);
          if (code >= 200 && code < 300) return res.getContentText('UTF-8');
          if (code === 404) cache.remove(chiaveF(p));
        } catch (e) { /* fallback su DriveApp */ }
      }
    }
    var f = file(p);
    return f ? D(function () { return f.getBlob().getDataAsString('UTF-8'); }) : null;
  }
  function testoDaDrive(p) {
    if (inRitardo(p)) return testoDrive(p);   // copia indietro: non va in cache
    if (inLock || !daTenere(p)) { var t = testoDrive(p); if (inLock) inCache(p, t); return t; }
    var lock = LockService.getScriptLock();
    if (lock.tryLock(0)) {
      try { var t2 = testoDrive(p); inCache(p, t2); return t2; } finally { lock.releaseLock(); }
    }
    return testoDrive(p);
  }

  // nuovo: il file non esiste ancora (una versione precedente col suo numero): niente ricerca per nome
  function scriviTesto(percorso, contenuto, mime, nuovo) {
    var tipo = mime || 'application/json';
    if (apiAbilitata()) {
      try {
        var id = (nuovo && !cache.get(chiaveF(percorso))) ? null : apiIdNoto(percorso);
        if (!id && !nuovo) {
          var fEs = file(percorso);
          if (fEs) id = fEs.getId();
        }
        if (id) {
          var resU = D(function () {
            return UrlFetchApp.fetch(API_UPLOAD + '/files/' + encodeURIComponent(id) + '?uploadType=media&supportsAllDrives=true', {
              method: 'patch',
              contentType: tipo,
              headers: { Authorization: 'Bearer ' + apiToken() },
              payload: contenuto,
              muteHttpExceptions: true
            });
          });
          var codeU = apiControllaErrore(resU);
          if (codeU >= 200 && codeU < 300) {
            inCache(percorso, contenuto);
            return;
          }
        } else {
          var partiApi = percorso.split('/'), nomeApi = partiApi.pop();
          var dirId = apiCartellaId(partiApi.join('/'), true);
          if (dirId) {
            var boundary = 'tice_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
            var corpo = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'
              + JSON.stringify({ name: nomeApi, parents: [dirId] })
              + '\r\n--' + boundary + '\r\nContent-Type: ' + tipo + '; charset=UTF-8\r\n\r\n'
              + contenuto + '\r\n--' + boundary + '--';
            var resC = D(function () {
              return UrlFetchApp.fetch(API_UPLOAD + '/files?uploadType=multipart&fields=id&supportsAllDrives=true', {
                method: 'post',
                contentType: 'multipart/related; boundary=' + boundary,
                headers: { Authorization: 'Bearer ' + apiToken() },
                payload: corpo,
                muteHttpExceptions: true
              });
            });
            var codeC = apiControllaErrore(resC);
            if (codeC >= 200 && codeC < 300) {
              var creato = JSON.parse(resC.getContentText('UTF-8') || '{}');
              if (creato && creato.id) {
                cache.put(chiaveF(percorso), creato.id, 21600);
                delete memoria['f:' + percorso];
                inCache(percorso, contenuto);
                return;
              }
            }
          }
        }
      } catch (e) { /* fallback su DriveApp */ }
    }
    var f = (nuovo && !cache.get(chiaveF(percorso))) ? null : file(percorso);
    if (f) {
      D(function () { return f.setContent(contenuto); });
      inCache(percorso, contenuto);
      return;
    }
    var parti = percorso.split('/');
    var nome = parti.pop();
    var dir = cartella(parti.join('/'), true);
    var nuovoF = D(function () { return dir.createFile(nome, contenuto, mime); });
    cache.put(chiaveF(percorso), nuovoF.getId(), 21600);
    memoria['f:' + percorso] = nuovoF;
    inCache(percorso, contenuto);
  }

  // Elimina davvero (nel cestino di Drive: recuperabile per 30 giorni)
  function eliminaSubito(percorso) {
    if (apiAbilitata()) {
      var id = apiIdNoto(percorso);
      if (id) {
        try {
          var resD = D(function () {
            return UrlFetchApp.fetch(API_DRIVE + '/files/' + encodeURIComponent(id) + '?supportsAllDrives=true', {
              method: 'patch',
              contentType: 'application/json; charset=UTF-8',
              headers: { Authorization: 'Bearer ' + apiToken() },
              payload: JSON.stringify({ trashed: true }),
              muteHttpExceptions: true
            });
          });
          var codeD = apiControllaErrore(resD);
          if ((codeD >= 200 && codeD < 300) || codeD === 404) {
            cache.remove(chiaveF(percorso));
            memoria['f:' + percorso] = null;
            inCache(percorso, null);
            return;
          }
        } catch (e) { /* fallback su DriveApp */ }
      }
    }
    var f = file(percorso);
    if (!f) return;
    D(function () { return f.setTrashed(true); });
    cache.remove(chiaveF(percorso));
    memoria['f:' + percorso] = null;
    inCache(percorso, null);
  }

  return {
    leggiJSON: function (percorso) {
      var c = daCache(percorso);
      if (c !== undefined) return c === null ? null : JSON.parse(c);
      return leggiNonRinviato(percorso);
    },
    // Come leggiJSON, ma `undefined` se la copia su Drive e' indietro e la cache l'ha persa
    leggiAggiornato: function (percorso) {
      var c = daCache(percorso);
      if (c !== undefined) return c === null ? null : JSON.parse(c);
      if (inRitardo(percorso)) return undefined;
      return leggiNonRinviato(percorso);
    },
    scriviJSON: function (percorso, oggetto, opz) {
      var testo = JSON.stringify(oggetto);
      if (opz && opz.rinvia && daTenere(percorso) && testo.length <= PEZZO * MAX_PEZZI) {
        var r = rinvCarica(), da = r.s[percorso], adesso = Date.now();
        // la copia su Drive e' indietro da meno di RITARDO_MS: si aggiorna solo la cache
        if (!(da && adesso - da > RITARDO_MS)) {
          var primaVolta = !da;
          var spazio = JSON.stringify(r).length < MAX_PROP;
          if (!primaVolta || spazio) {
            if (primaVolta) { r.s[percorso] = adesso; rinvSalva(); }
            if (inCache(percorso, testo)) return;
          }
        }
      }
      scriviTesto(percorso, testo, 'application/json', opz && opz.nuovo);
      if (inRitardo(percorso)) { delete rinvCarica().s[percorso]; rinvSalva(); }
    },
    elenca: function (percorso) {
      var dir = cartella(percorso, false);
      var out = { file: [], cartelle: [] };
      if (!dir) return out;
      var fi = D(function () { return dir.getFiles(); });
      while (D(function () { return fi.hasNext(); })) { var f = D(function () { return fi.next(); }); if (!D(function () { return f.isTrashed(); })) out.file.push(D(function () { return f.getName(); })); }
      var di = D(function () { return dir.getFolders(); });
      while (D(function () { return di.hasNext(); })) { var d = D(function () { return di.next(); }); if (!D(function () { return d.isTrashed(); })) out.cartelle.push(D(function () { return d.getName(); })); }
      return out;
    },
    leggiBinario: function (percorso) {
      var f = file(percorso);
      if (!f) return null;
      var blob = D(function () { return f.getBlob(); });
      return { base64: Utilities.base64Encode(blob.getBytes()), mime: blob.getContentType() };
    },
    scriviBinario: function (percorso, base64, mime) {
      if (file(percorso)) return;   // le immagini sono nominate dal contenuto: se c'e', e' identica
      var parti = percorso.split('/');
      var nome = parti.pop();
      var blob = Utilities.newBlob(Utilities.base64Decode(base64), mime, nome);
      var dir = cartella(parti.join('/'), true);
      var nuovo = D(function () { return dir.createFile(blob); });
      cache.put(chiaveF(percorso), nuovo.getId(), 21600);
      memoria['f:' + percorso] = nuovo;
    },
    esiste: function (percorso) { var c = daCache(percorso); return c !== undefined ? c !== null : !!file(percorso); },
    // Solo i nomi, con una ricerca sola (Drive API v3 se attiva, altrimenti DriveApp)
    nomiFile: function (percorso) {
      if (apiAbilitata()) {
        try { return Object.keys(apiElencaId(percorso)); } catch (e) { /* fallback su DriveApp */ }
      }
      var dir = cartella(percorso, false);
      var out = [];
      if (!dir) return out;
      var cerca = !!dir.searchFiles;
      var it = D(function () { return cerca ? dir.searchFiles('trashed = false') : dir.getFiles(); });
      while (D(function () { return it.hasNext(); })) { var f = D(function () { return it.next(); }); if (cerca || !D(function () { return f.isTrashed(); })) out.push(D(function () { return f.getName(); })); }
      return out;
    },
    nomiEIdFile: nomiEIdFileImpl,
    leggiMoltiJSON: function (percorsi) {
      var out = {}, miss = [];
      (percorsi || []).forEach(function (p) {
        var c = daCache(p);
        if (c !== undefined) { out[p] = (c === null ? null : JSON.parse(c)); return; }
        miss.push(p);
      });
      if (miss.length >= 2 && apiAbilitata()) {
        try {
          var idPerPercorso = {};
          var daCercare = [];
          miss.forEach(function (p) {
            if (inRitardo(p)) { daCercare.push(p); return; }
            var id = cache.get(chiaveF(p));
            if (id) idPerPercorso[p] = id;
            else daCercare.push(p);
          });
          // Per i file mancanti senza id in cache, raggruppa per cartella madre e fai 1 listing REST
          var perDir = {};
          daCercare.forEach(function (p) {
            if (inRitardo(p)) return;
            var parti = p.split('/'), nome = parti.pop(), dirP = parti.join('/');
            (perDir[dirP] = perDir[dirP] || []).push({ p: p, nome: nome });
          });
          Object.keys(perDir).forEach(function (dirP) {
            if (perDir[dirP].length >= 2) {
              var mappa = nomiEIdFileImpl(dirP);
              perDir[dirP].forEach(function (x) { if (mappa[x.nome]) idPerPercorso[x.p] = mappa[x.nome]; });
            }
          });
          var pronti = Object.keys(idPerPercorso);
          if (pronti.length >= 2) {
            var lock = !inLock ? LockService.getScriptLock() : null;
            var presoLock = inLock || (lock && lock.tryLock(0));
            try {
              for (var i = 0; i < pronti.length; i += 15) {
                var blocco = pronti.slice(i, i + 15);
                var resps = apiScaricaBatch(blocco.map(function (p) { return idPerPercorso[p]; }));
                blocco.forEach(function (p, j) {
                  var r = resps[j];
                  if (r && r.getResponseCode() >= 200 && r.getResponseCode() < 300) {
                    var txt = r.getContentText('UTF-8');
                    try {
                      out[p] = JSON.parse(txt);
                      if (presoLock) inCache(p, txt);
                    } catch (e) { /* fallback singolo sotto */ }
                  }
                });
              }
            } finally {
              if (!inLock && presoLock && lock) lock.releaseLock();
            }
          }
        } catch (e) { /* fallback sui rimanenti */ }
      }
      miss.forEach(function (p) {
        if (!(p in out)) out[p] = this.leggiJSON(p);
      }, this);
      return out;
    },
    leggiMoltiBinari: function (percorsi, maxBytes) {
      var out = {}, peso = 0, limite = maxBytes || (8 * 1024 * 1024);
      var lista = percorsi || [];
      if (lista.length >= 2 && apiAbilitata()) {
        try {
          var idPerP = {}, mancantiId = [];
          lista.forEach(function (p) {
            var id = cache.get(chiaveF(p));
            if (id) idPerP[p] = id; else mancantiId.push(p);
          });
          if (mancantiId.length >= 2) {
            var perDir = {};
            mancantiId.forEach(function (p) { var parti = p.split('/'), nome = parti.pop(), dp = parti.join('/'); (perDir[dp] = perDir[dp] || []).push({ p: p, nome: nome }); });
            Object.keys(perDir).forEach(function (dp) {
              var mappa = nomiEIdFileImpl(dp);
              perDir[dp].forEach(function (x) { if (mappa[x.nome]) idPerP[x.p] = mappa[x.nome]; });
            });
          }
          var pronti = lista.filter(function (p) { return !!idPerP[p]; });
          for (var i = 0; i < pronti.length && peso < limite; i += 10) {
            var blocco = pronti.slice(i, i + 10);
            var resps = apiScaricaBatch(blocco.map(function (p) { return idPerP[p]; }));
            for (var j = 0; j < blocco.length && peso < limite; j++) {
              var p = blocco[j], r = resps[j];
              if (!r || r.getResponseCode() < 200 || r.getResponseCode() >= 300) continue;
              var blob = r.getBlob(), b64 = Utilities.base64Encode(blob.getBytes()), mime = blob.getContentType();
              out[p] = { base64: b64, mime: mime };
              peso += b64.length;
            }
          }
          return out;
        } catch (e) { /* fallback sotto */ }
      }
      for (var k = 0; k < lista.length && peso < limite; k++) {
        var b = this.leggiBinario(lista[k]);
        if (b) { out[lista[k]] = b; peso += b.base64.length; }
      }
      return out;
    },
    preparaUploadDiretto: function (cartellaPercorso, lista, origine) {
      if (!apiAbilitata() || !origine || !lista || !lista.length) return null;
      try {
        var dirId = apiCartellaId(cartellaPercorso, true);
        if (!dirId) return null;
        var tok = apiToken(), out = {}, pendenti = lista.slice();
        for (var tentativo = 0; tentativo < 3 && pendenti.length; tentativo++) {
          if (tentativo > 0) Utilities.sleep(1200 * tentativo);
          var daRiprovare = [];
          for (var i = 0; i < pendenti.length; i += 10) {
            var blocco = pendenti.slice(i, i + 10);
            var reqs = blocco.map(function (it) {
              return {
                url: API_UPLOAD + '/files?uploadType=resumable&supportsAllDrives=true',
                method: 'post',
                contentType: 'application/json; charset=UTF-8',
                headers: {
                  Authorization: 'Bearer ' + tok,
                  Origin: origine,
                  'X-Upload-Content-Type': it.mime
                },
                payload: JSON.stringify({ name: it.nome, parents: [dirId] }),
                muteHttpExceptions: true
              };
            });
            var resps = D(function () { return UrlFetchApp.fetchAll(reqs); });
            for (var j = 0; j < blocco.length; j++) {
              var r = resps[j], code = apiControllaErrore(r);
              if (code >= 200 && code < 300) {
                var loc = apiHeader(r.getHeaders(), 'location');
                if (loc) out[blocco[j].nome] = loc;
              } else if (apiFallita) {
                return null;
              } else if (code === 429 || (code >= 500 && code < 600) || code === 403) {
                daRiprovare.push(blocco[j]);
              }
            }
          }
          pendenti = daRiprovare;
        }
        return Object.keys(out).length ? out : null;
      } catch (e) { return null; }
    },
    // Nel cestino di Drive, non cancellato per sempre: resta recuperabile per 30 giorni.
    // Con `rinvia` (versioni superate) la cancellazione aspetta il risveglio periodico.
    elimina: function (percorso, opz) {
      if (opz && opz.rinvia) {
        var r = rinvCarica();
        if (r.d.indexOf(percorso) >= 0) { memoria['f:' + percorso] = null; return; }
        if (r.d.length < MAX_DA_ELIMINARE && JSON.stringify(r).length < MAX_PROP) {
          r.d.push(percorso); rinvSalva();
          memoria['f:' + percorso] = null;
          return;
        }
      }
      eliminaSubito(percorso);
    },
    // --- per smaltisci() del custode: il risveglio periodico e svuotaCache ---
    rinviate: function () { return Object.keys(rinvCarica().s); },
    // scrive su Drive la copia in cache di un file rimandato; false se la cache l'ha persa
    scarica: function (percorso) {
      var c = daCache(percorso);
      if (c === undefined || c === null) return false;
      scriviTesto(percorso, c, 'application/json');
      delete rinvCarica().s[percorso]; rinvSalva();
      return true;
    },
    dimentica: function (percorso) { delete rinvCarica().s[percorso]; rinvSalva(); },
    eliminaRinviati: function () {
      var r = rinvCarica(), fatte = 0, restano = [];
      r.d.forEach(function (p) {
        try { memoria['f:' + p] = undefined; eliminaSubito(p); fatte++; } catch (e) { restano.push(p); }
      });
      if (fatte || restano.length !== r.d.length) { r.d = restano; rinvSalva(); }
      return fatte;
    },
    misure: function () { return { cache: _mCache, drive: _nDrive }; },
    azzeraMisure: function () { _mCache = 0; _nDrive = 0; },
    // Come conLock ma senza aspettare: se qualcuno sta scrivendo, non fa niente
    provaLock: function (fn) {
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(0)) return false;
      var prima = inLock;
      inLock = true;
      try { fn(); return true; } finally { inLock = prima; lock.releaseLock(); }
    },
    conLock: function (fn) {
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(25000)) {
        var e = new Error('Il custode e\' occupato: riprova tra qualche secondo.');
        e.occupato = true;
        throw e;
      }
      inLock = true;
      try { return fn(); } finally { inLock = false; lock.releaseLock(); }
    },
  };
}

// ---------------------------------------------------------------------------
// Da eseguire a mano dall'editor
// ---------------------------------------------------------------------------

/** Prepara le cartelle nel Drive condiviso e verifica la configurazione. */
function configura() {
  var radiceId = PROP.getProperty('CARTELLA_RADICE');
  var clientId = PROP.getProperty('GOOGLE_CLIENT_ID');
  if (!radiceId) throw new Error('Imposta la proprieta\' CARTELLA_RADICE (id della cartella nel Drive condiviso).');
  if (!clientId) throw new Error('Imposta la proprieta\' GOOGLE_CLIENT_ID (dalla console Google Cloud).');
  var radice = DriveApp.getFolderById(radiceId);
  ['_config', 'Pazienti', 'Materiali', 'Materiali/set', 'Materiali/immagini'].forEach(function (p) {
    var dir = radice;
    p.split('/').forEach(function (nome) {
      var it = dir.getFoldersByName(nome);
      dir = it.hasNext() ? it.next() : dir.createFolder(nome);
    });
  });
  var proprietario = proprietario_();
  Logger.log('Cartella radice: ' + radice.getName());
  Logger.log('Proprietario (sempre admin): ' + proprietario);
  Logger.log('Client ID: ' + clientId);
  Logger.log('Client ID desktop: ' + (PROP.getProperty('GOOGLE_CLIENT_ID_DESKTOP') || '(nessuno: accesso solo dal browser)'));
  Logger.log('Pronto. Ora: Distribuisci > Nuova distribuzione > App web.');
}

/** Ricostruisce l'elenco dei pazienti dai loro file. */
function ricostruisciCache() {
  svuotaCache();
  _custode = null;
  var n = custode_().ricostruisci();
  Logger.log('Cache ricostruite per ' + n + ' pazienti.');
}

/**
 * Facoltativo, per un custode più pronto. Apps Script, quando nessuno lo usa
 * per un po', alla prima richiesta impiega qualche secondo a ripartire: un
 * risveglio ogni 10 minuti nelle ore di lavoro lo tiene pronto e rinfresca la
 * cache dei file di configurazione. Esegui una volta `attivaRisveglio` dall'editor
 * (chiede il permesso di creare un attivatore); `disattivaRisveglio` lo toglie.
 */
function attivaRisveglio() {
  disattivaRisveglio();
  ScriptApp.newTrigger('risveglio').timeBased().everyMinutes(10).create();
  Logger.log('Risveglio attivo: ogni 10 minuti, dalle 7 alle 21.');
}
function disattivaRisveglio() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'risveglio') ScriptApp.deleteTrigger(t); });
}
function risveglio() {
  var ora = Number(Utilities.formatDate(new Date(), 'Europe/Rome', 'H'));
  if (ora < 7 || ora >= 21) return;
  // prima quello che i salvataggi hanno rimandato (elenco, indici delle versioni, versioni da eliminare)
  try { custode_().smaltisci(); } catch (e) { /* al prossimo giro */ }
  var a = archivioDrive_();
  ['_config/accessi.json', '_config/cifratura.json', '_config/dispositivi.json', 'Pazienti/_elenco.json', 'Materiali/indice.json', '_config/modalita.json']
    .forEach(function (p) { try { a.leggiJSON(p); } catch (e) { /* al prossimo giro */ } });
  // accessi scaduti: le chiavi dei loro dispositivi si revocano (scrive solo se ce n'è)
  try { custode_().revocaScaduti(); } catch (e) { /* al prossimo giro */ }
  // la corsia rapida dello stato (se la cache e' scaduta si rinnova la revisione)
  try { custode_().scalda(); } catch (e) { /* al prossimo giro */ }
  // corsia veloce: la copia degli accessi su Firestore si riallinea e le modifiche vecchie si cancellano
  try { custode_().riallinea(false); } catch (e) { /* al prossimo giro */ }
}

/**
 * Corsia veloce (Firestore): da eseguire una volta dall'editor dopo aver scritto l'id del progetto Firebase.
 *   impostaFirebase('nome-del-progetto')
 * Scrive la proprieta' FIREBASE_PROJECT_ID, copia su Firestore accessi e bambini e chiede il permesso
 * «Google Cloud Datastore» alla prima esecuzione. Per spegnere la corsia: disattivaFirebase().
 */
function impostaFirebase(idProgetto) {
  if (!idProgetto) throw new Error('Scrivi l\'id del progetto Firebase: impostaFirebase(\'nome-del-progetto\')');
  PROP.setProperty('FIREBASE_PROJECT_ID', String(idProgetto).trim());
  _custode = null;
  var r = custode_().riallinea(true);
  Logger.log('Corsia veloce attiva sul progetto ' + idProgetto + ': ' + r.copia + ' documenti scritti, ' + r.pulite + ' modifiche vecchie cancellate.');
}
/** Dopo aver svuotato Firestore, o per riparare: riscrive tutta la copia degli accessi. */
function riallineaFirebase() {
  _custode = null;
  var r = custode_().riallinea(true);
  Logger.log(r.attivo ? 'Copia riscritta: ' + r.copia + ' documenti.' : 'La corsia veloce non e\' impostata (impostaFirebase).');
}
function disattivaFirebase() {
  PROP.deleteProperty('FIREBASE_PROJECT_ID');
  _custode = null;
  try { CacheService.getScriptCache().remove('qt:specchio:imp'); } catch (e) { /* ok */ }
  Logger.log('Corsia veloce spenta: le app tornano a usare solo il custode.');
}

// Dopo una modifica fatta a mano sui file in Drive (da evitare: es. un file
// ripristinato da una versione precedente) il custode continuerebbe a usare la
// copia in cache per qualche ora. svuotaCache, eseguita dall'editor, la fa
// rileggere tutta da Drive.
var _generazione = null;
function generazioneCache_() {
  if (_generazione == null) _generazione = PropertiesService.getScriptProperties().getProperty('GENERAZIONE_CACHE') || '0';
  return _generazione;
}
function svuotaCache() {
  // quello che i salvataggi hanno rimandato va su Drive prima di dimenticare la cache
  try { custode_().smaltisci(); } catch (e) { /* si ricostruira' dai file dei bambini */ }
  // anche le risposte dello stato del centro: senza revisione, nessuna vale piu'
  try { CacheService.getScriptCache().remove(QT.CHIAVE_STATO_REV); } catch (e) { /* scade da sola entro 6 ore */ }
  _generazione = Date.now().toString(36);
  PropertiesService.getScriptProperties().setProperty('GENERAZIONE_CACHE', _generazione);
  Logger.log('Cache svuotata: il custode rilegge tutto da Drive.');
}

/**
 * Facoltativo: rende leggibile con link la SOLA cartella Materiali/immagini (nessun dato clinico),
 * così le app scaricano le immagini dei set direttamente da Drive saltando Apps Script.
 */
function abilitaDownloadDirettoMateriali() {
  var radiceId = PROP.getProperty('CARTELLA_RADICE');
  if (!radiceId) throw new Error('CARTELLA_RADICE non configurata');
  var dir = DriveApp.getFolderById(radiceId);
  ['Materiali', 'immagini'].forEach(function (nome) {
    var it = dir.getFoldersByName(nome);
    dir = it.hasNext() ? it.next() : dir.createFolder(nome);
  });
  dir.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  Logger.log('Download diretto abilitato sulla sola cartella Materiali/immagini (' + dir.getId() + ').');
}
