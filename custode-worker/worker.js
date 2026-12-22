/**
 * Quaderno TICE - Custode veloce su Cloudflare Workers + Google Drive API v3.
 *
 * Architettura ibrida senza migrazione dati (tutto resta cifrato su Google Drive):
 *   - Tutte le letture, i sync quotidiani ("sincronizza.stato", "io", "pazienti.leggi",
 *     "materiali.indice/set/mancanti/immagini", "turni.leggi", "modalita.leggi") e
 *     "materiali.preparaUpload" vengono serviti direttamente in ~50-150 ms tramite
 *     Google Drive REST API v3 in parallelo (OAuth 2.0 Refresh Token).
 *   - Le scritture con lock/versionamento e amministrazione ("paziente.salva",
 *     "materiali.pubblica", "accessi.salva", "sessione.crea", ecc.) vengono inoltrate
 *     in modo trasparente a env.APPS_SCRIPT_URL, garantendo atomicita' su LockService.
 *   - Nessun segreto nel repository: tutte le credenziali stanno nei Secret Cloudflare.
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const SCHEMA = 2;
const AULA_BASE = 'principale';
const MAX_RISPOSTA = 8 * 1024 * 1024;
const API_DRIVE = 'https://www.googleapis.com/drive/v3';
const API_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

const PERMESSI = {
  admin: {
    vediTutti: true, registraSedute: true, modificaSeduteAltrui: true,
    programmi: true, creaPazienti: true, importa: true, eliminaPazienti: true,
    pubblicaMateriali: true, proponiMateriali: true, approvaMateriali: true, eliminaMateriali: true, gestisciAccessi: true,
  },
  professionista: {
    vediTutti: false, registraSedute: true, modificaSeduteAltrui: true,
    programmi: true, creaPazienti: true, importa: true, eliminaPazienti: false,
    pubblicaMateriali: true, proponiMateriali: true, approvaMateriali: true, eliminaMateriali: false, gestisciAccessi: false,
  },
  tirocinante: {
    vediTutti: false, registraSedute: true, modificaSeduteAltrui: false,
    programmi: false, creaPazienti: false, importa: false, eliminaPazienti: false,
    pubblicaMateriali: false, proponiMateriali: true, approvaMateriali: false, eliminaMateriali: false, gestisciAccessi: false,
  },
};
const MAX_VERSIONI_SET = 20;
const GRADO = { tirocinante: 1, professionista: 2, admin: 3 };

const RE = {
  pz: /^[A-Za-z0-9][A-Za-z0-9_-]{5,63}$/,
  set: /^[A-Za-z0-9_-]{1,80}$/,
  proposta: /^[A-Za-z0-9_-]{1,120}$/,
  hash: /^[a-f0-9]{64}$/,
  aula: /^[a-z0-9][a-z0-9-]{0,39}$/,
  turni: /^(persone|modello|\d{4}-\d{2}-\d{2})$/,
};

const EST = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/wav': 'wav',
};
const EST_INV = {
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg', wav: 'audio/wav',
};

const AZIONI_NATIVE = new Set([
  'cifratura.leggi',
  'io',
  'pazienti.elenco',
  'sincronizza.stato',
  'paziente.leggi',
  'pazienti.leggi',
  'materiali.indice',
  'materiali.set',
  'materiali.mancanti',
  'materiali.preparaUpload',
  'materiali.immagini',
  'materiali.pubblica',
  'materiali.pubblicaMolti',
  'materiali.versioni',
  'materiali.ripristina',
  'materiali.proponi',
  'materiali.proposte',
  'materiali.approva',
  'materiali.rifiuta',
  'modalita.leggi',
  'turni.leggi',
  'chiaviAi.leggi',
  'chiaviAi.salva',
  'persone.elenco',
]);

class ErroreCustode extends Error {
  constructor(codice, messaggio, extra = null) {
    super(messaggio || codice);
    this.codice = codice;
    this.extra = extra;
  }
}

class ErroreProxy extends Error {}

// Cache leggera in memoria del Worker: riduce drasticamente le chiamate verso Google
// (solo metadati: token OAuth Drive, ID token verificati, ID cartelle e ID file immutabili).
const MEM = {
  oauth: null,          // { token, expMs }
  rootId: new Map(),    // folderName -> { id, ts }
  dirs: new Map(),      // path -> { id, ts }
  files: new Map(),     // path -> { id, mime, ts }
  tokens: new Map(),    // idToken -> { identita, expMs }
};

function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS },
  });
}

function oggiRoma() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
}

function b64UrlToBytes(s) {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64Url(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

// --- OAuth 2.0 Access Token per Google Drive API v3 -------------------------
async function driveToken(env) {
  const now = Date.now();
  if (MEM.oauth && MEM.oauth.expMs > now + 60000) return MEM.oauth.token;
  if (!env.GOOGLE_OAUTH_CLIENT_ID || !env.GOOGLE_OAUTH_CLIENT_SECRET || !env.GOOGLE_OAUTH_REFRESH_TOKEN) {
    throw new ErroreProxy('Credenziali OAuth Worker non configurate.');
  }
  const body = new URLSearchParams({
    client_id: env.GOOGLE_OAUTH_CLIENT_ID,
    client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET,
    refresh_token: env.GOOGLE_OAUTH_REFRESH_TOKEN,
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) throw new ErroreProxy('Impossibile rinnovare token OAuth Google (' + res.status + ').');
  const data = await res.json();
  if (!data.access_token) throw new ErroreProxy('Risposta OAuth senza access_token.');
  const ttlMs = Math.max(60, (Number(data.expires_in) || 3600) - 120) * 1000;
  MEM.oauth = { token: data.access_token, expMs: now + ttlMs };
  return data.access_token;
}

// --- Verifica identita' utente (Google ID token o sessione s1.) --------------
async function verificaSessioneS1(token, segreto) {
  if (!segreto) throw new ErroreProxy('SESSIONE_SEGRETO non configurato sul Worker.');
  const parts = token.split('.');
  if (parts.length !== 3) throw new ErroreCustode('non-autenticato', 'Sessione non valida.');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(segreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = bytesToB64Url(await crypto.subtle.sign('HMAC', key, enc.encode(parts[1])));
  if (sig !== parts[2]) throw new ErroreCustode('non-autenticato', 'Sessione non valida.');
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(b64UrlToBytes(parts[1])));
  } catch (e) {
    throw new ErroreCustode('non-autenticato', 'Sessione non valida.');
  }
  if (!(Number(payload.x) > Date.now() / 1000)) {
    throw new ErroreCustode('non-autenticato', 'Sessione scaduta.');
  }
  return { email: String(payload.e || '').toLowerCase(), nome: payload.n || payload.e, sessione: true };
}

async function verificaTokenUtente(token, env) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) {
    throw new ErroreCustode('non-autenticato', 'Accesso Google necessario.');
  }
  if (token.startsWith('s1.')) return verificaSessioneS1(token, env.SESSIONE_SEGRETO);

  const clientIds = [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_ID_DESKTOP].filter(Boolean);
  if (!clientIds.length) throw new ErroreProxy('GOOGLE_CLIENT_ID non configurato sul Worker.');

  const cached = MEM.tokens.get(token);
  if (cached && cached.expMs > Date.now()) return cached.identita;

  const res = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token));
  if (!res.ok) throw new ErroreCustode('non-autenticato', 'Token rifiutato da Google.');
  const t = await res.json();
  if (clientIds.indexOf(t.aud) < 0) throw new ErroreCustode('non-autenticato', 'Token emesso per un\'altra app.');
  if (t.iss !== 'accounts.google.com' && t.iss !== 'https://accounts.google.com') throw new ErroreCustode('non-autenticato', 'Emittente non valido.');
  if (String(t.email_verified) !== 'true') throw new ErroreCustode('non-autenticato', 'Email non verificata.');
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = Number(t.exp);
  if (!(expSec > nowSec)) throw new ErroreCustode('non-autenticato', 'Token scaduto.');

  const identita = { email: String(t.email || '').toLowerCase(), nome: t.name || t.given_name || t.email };
  MEM.tokens.set(token, { identita, expMs: (expSec - 30) * 1000 });
  if (MEM.tokens.size > 200) {
    const first = MEM.tokens.keys().next().value;
    MEM.tokens.delete(first);
  }
  return identita;
}

// --- Google Drive API v3 helpers --------------------------------------------
function qEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveJson(url, tok) {
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + tok } });
  if (!res.ok) throw new ErroreProxy('Drive API ' + res.status);
  return res.json();
}

async function rootFolderId(env, tok) {
  if (env.CARTELLA_RADICE_ID) return env.CARTELLA_RADICE_ID.trim();
  const raw = String(env.CARTELLA_RADICE || '').trim();
  if (!raw) throw new ErroreProxy('CARTELLA_RADICE mancante.');
  if (/^[A-Za-z0-9_-]{15,}$/.test(raw)) return raw;
  const c = MEM.rootId.get(raw);
  if (c && Date.now() - c.ts < 600000) return c.id;

  const q = `name='${qEscape(raw)}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`;
  const data = await driveJson(`${API_DRIVE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`, tok);
  const f = data.files && data.files[0];
  if (!f || !f.id) throw new ErroreProxy('Cartella radice non trovata su Drive.');
  MEM.rootId.set(raw, { id: f.id, ts: Date.now() });
  return f.id;
}

async function folderId(percorso, creaSeManca, env, tok) {
  let cur = await rootFolderId(env, tok);
  if (!percorso) return cur;
  const parts = String(percorso).split('/').filter(Boolean);
  let acc = '';
  for (const name of parts) {
    acc = acc ? acc + '/' + name : name;
    const c = MEM.dirs.get(acc);
    if (c && Date.now() - c.ts < 600000) {
      cur = c.id;
      continue;
    }
    const q = `name='${qEscape(name)}' and mimeType='application/vnd.google-apps.folder' and '${qEscape(cur)}' in parents and trashed=false`;
    const data = await driveJson(`${API_DRIVE}/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`, tok);
    let found = data.files && data.files[0] && data.files[0].id;
    if (!found && creaSeManca) {
      const cr = await fetch(`${API_DRIVE}/files?supportsAllDrives=true`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [cur] }),
      });
      if (!cr.ok) throw new ErroreProxy('Impossibile creare cartella Drive.');
      const created = await cr.json();
      found = created.id;
    }
    if (!found) return null;
    MEM.dirs.set(acc, { id: found, ts: Date.now() });
    cur = found;
  }
  return cur;
}

async function findFileMeta(percorso, env, tok) {
  const c = MEM.files.get(percorso);
  if (c && Date.now() - c.ts < 120000) return c;
  const parts = String(percorso).split('/');
  const nome = parts.pop();
  const dirPath = parts.join('/');
  const pid = await folderId(dirPath, false, env, tok);
  if (!pid) return null;
  const q = `name='${qEscape(nome)}' and '${qEscape(pid)}' in parents and trashed=false`;
  const data = await driveJson(`${API_DRIVE}/files?q=${encodeURIComponent(q)}&fields=files(id,mimeType)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`, tok);
  const f = data.files && data.files[0];
  if (!f || !f.id) return null;
  const info = { id: f.id, mime: f.mimeType || '', ts: Date.now() };
  MEM.files.set(percorso, info);
  return info;
}

async function listFolderMap(percorso, env, tok) {
  const pid = await folderId(percorso, false, env, tok);
  if (!pid) return {};
  const out = {};
  let pageToken = '';
  for (let p = 0; p < 10; p++) {
    const q = `'${qEscape(pid)}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`;
    const url = `${API_DRIVE}/files?q=${encodeURIComponent(q)}&fields=nextPageToken,files(id,name,mimeType)&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true`
      + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
    const data = await driveJson(url, tok);
    (data.files || []).forEach((f) => {
      out[f.name] = { id: f.id, mime: f.mimeType || '' };
      MEM.files.set((percorso ? percorso + '/' : '') + f.name, { id: f.id, mime: f.mimeType || '', ts: Date.now() });
    });
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return out;
}

async function readJsonFile(percorso, env, tok) {
  let meta = await findFileMeta(percorso, env, tok);
  if (!meta) return null;
  let res = await fetch(`${API_DRIVE}/files/${encodeURIComponent(meta.id)}?alt=media&supportsAllDrives=true`, {
    headers: { Authorization: 'Bearer ' + tok },
  });
  if (res.status === 404) {
    MEM.files.delete(percorso);
    meta = await findFileMeta(percorso, env, tok);
    if (!meta) return null;
    res = await fetch(`${API_DRIVE}/files/${encodeURIComponent(meta.id)}?alt=media&supportsAllDrives=true`, {
      headers: { Authorization: 'Bearer ' + tok },
    });
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new ErroreProxy('Drive download ' + res.status);
  return res.json();
}

async function writeJsonFile(percorso, obj, env, tok, existingId = null) {
  const body = JSON.stringify(obj);
  let fileId = existingId;
  if (!fileId) {
    const meta = await findFileMeta(percorso, env, tok);
    if (meta && meta.id) fileId = meta.id;
  }
  if (fileId) {
    let res = await fetch(`${API_UPLOAD}/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json; charset=UTF-8' },
      body,
    });
    if (res.status === 404 && existingId === null) {
      MEM.files.delete(percorso);
      fileId = null;
    } else {
      if (!res.ok) throw new ErroreProxy('Drive upload ' + res.status);
      MEM.files.set(percorso, { id: fileId, mime: 'application/json', ts: Date.now() });
      return fileId;
    }
  }
  const parts = String(percorso).split('/');
  const nome = parts.pop();
  const dirPath = parts.join('/');
  const pid = await folderId(dirPath, true, env, tok);
  if (!pid) throw new ErroreProxy('Impossibile trovare o creare cartella Drive: ' + dirPath);
  const boundary = '----tice_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const metaJson = JSON.stringify({ name: nome, parents: [pid], mimeType: 'application/json' });
  const multipartBody =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaJson}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n` +
    `--${boundary}--\r\n`;
  const cr = await fetch(`${API_UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=id`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + tok,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });
  if (!cr.ok) throw new ErroreProxy('Drive create ' + cr.status);
  const created = await cr.json();
  if (created && created.id) {
    MEM.files.set(percorso, { id: created.id, mime: 'application/json', ts: Date.now() });
  }
  return created && created.id;
}

async function trashFileByPath(percorso, env, tok) {
  try {
    const meta = await findFileMeta(percorso, env, tok);
    if (!meta || !meta.id) return false;
    await fetch(`${API_DRIVE}/files/${encodeURIComponent(meta.id)}?supportsAllDrives=true`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    MEM.files.delete(percorso);
    return true;
  } catch (_) { return false; }
}

async function readManyJson(percorsi, env, tok, concurrency = 12) {
  const out = {};
  let i = 0;
  async function worker() {
    while (i < percorsi.length) {
      const p = percorsi[i++];
      out[p] = await readJsonFile(p, env, tok);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, percorsi.length) }, worker));
  return out;
}

async function prepareResumableUploads(dirId, items, origin, tok) {
  const urls = {};
  let pending = items.slice();
  for (let att = 0; att < 3 && pending.length; att++) {
    if (att > 0) await new Promise((r) => setTimeout(r, 800 * att));
    const retry = [];
    for (let i = 0; i < pending.length; i += 8) {
      const chunk = pending.slice(i, i + 8);
      await Promise.all(chunk.map(async (it) => {
        const res = await fetch(`${API_UPLOAD}/files?uploadType=resumable&supportsAllDrives=true`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + tok,
            'Content-Type': 'application/json; charset=UTF-8',
            Origin: origin,
            'X-Upload-Content-Type': it.mime,
          },
          body: JSON.stringify({ name: it.nome, parents: [dirId] }),
        });
        if (res.ok) {
          const loc = res.headers.get('location');
          if (loc) urls[it.hash] = loc;
        } else if (res.status === 429 || res.status >= 500 || res.status === 403) {
          retry.push(it);
        }
      }));
    }
    pending = retry;
  }
  return urls;
}

// --- Regole di dominio (allineate a custode/core.js) -----------------------
function auleDelCentro(accessi) {
  const base = {};
  base[AULA_BASE] = { nome: 'Principale' };
  const c = accessi && accessi.aule;
  if (!c || typeof c !== 'object') return base;
  const out = {};
  Object.keys(c).forEach((id) => {
    if (RE.aula.test(id) && c[id]) out[id] = { nome: c[id].nome || id };
  });
  if (!Object.keys(out).length) return base;
  return out;
}

function auleDiVoce(voce) {
  if (!voce) return {};
  if (voce.aule && typeof voce.aule === 'object' && Object.keys(voce.aule).length) return voce.aule;
  if (voce.ruolo && PERMESSI[voce.ruolo]) return { [AULA_BASE]: voce.ruolo };
  return {};
}

function ruoloPiuAlto(ua) {
  let top = 'tirocinante';
  let g = 0;
  Object.keys(ua || {}).forEach((a) => {
    const r = ua[a];
    if (GRADO[r] > g) { g = GRADO[r]; top = r; }
  });
  return top;
}

function utenteDa(identita, accessi, env) {
  const email = String(identita.email || '').toLowerCase();
  const proprietario = String(env.PROPRIETARIO || '').trim().toLowerCase();
  const voce = (accessi.utenti || {})[email];
  if (email && proprietario && email === proprietario) {
    const tutte = {};
    Object.keys(auleDelCentro(accessi)).forEach((id) => { tutte[id] = 'admin'; });
    const nomeProp = (voce && typeof voce.nome === 'string' && voce.nome.trim()) || identita.nome || email;
    return { email, nome: nomeProp, ruolo: 'admin', aule: tutte, pazienti: '*', proprietario: true, scadenza: null };
  }
  if (!voce) throw new ErroreCustode('non-autorizzato', `L'account ${email} non è abilitato. Chiedi a un amministratore di aggiungerti.`);
  if (voce.attivo === false || (voce.scadenza && oggiRoma() > voce.scadenza)) {
    // Delega ad Apps Script cosi' esegue anche revocaSeServe sui dispositivi
    throw new ErroreProxy('Utente disattivato o scaduto: delega revoca ad Apps Script.');
  }
  const esistenti = auleDelCentro(accessi);
  const va = auleDiVoce(voce);
  const mie = {};
  Object.keys(va).forEach((id) => {
    if (esistenti[id] && PERMESSI[va[id]]) mie[id] = va[id];
  });
  return {
    email,
    nome: voce.nome || identita.nome || email,
    ruolo: ruoloPiuAlto(mie),
    aule: mie,
    pazienti: voce.pazienti,
    proprietario: false,
    scadenza: voce.scadenza || null,
    approvaMateriali: typeof voce.approvaMateriali === 'boolean' ? voce.approvaMateriali : undefined,
  };
}

function richiedeApprovazioneMateriali(u) {
  if (u.proprietario) return false;
  if (typeof u.approvaMateriali === 'boolean') return u.approvaMateriali;
  return u.ruolo === 'tirocinante';
}

function permessi(u) {
  const out = {};
  Object.keys(PERMESSI.admin).forEach((k) => {
    out[k] = Object.keys(u.aule || {}).some((a) => {
      const r = u.proprietario ? 'admin' : u.aule[a];
      return r && PERMESSI[r] && PERMESSI[r][k];
    });
  });
  out.pubblicaMateriali = !richiedeApprovazioneMateriali(u);
  return out;
}

function ruoloIn(u, aula) { return u.proprietario ? 'admin' : ((u.aule || {})[aula] || null); }

function vede(u, pid, elenco) {
  const v = (elenco && elenco.pazienti && elenco.pazienti[pid]) || null;
  const r = ruoloIn(u, (v && v.aula) || AULA_BASE);
  const p = r ? PERMESSI[r] : null;
  if (!p) return false;
  if (v && v.riservato) {
    return v.creatoDa === u.email || (Array.isArray(v.condivisi) && v.condivisi.indexOf(u.email) >= 0);
  }
  return p.vediTutti || u.pazienti === '*' || (Array.isArray(u.pazienti) && u.pazienti.indexOf(pid) >= 0);
}

function impronta(voci) {
  const t = voci.map((v) => [
    v.id, v.version, v.eliminato ? 1 : 0, v.aula || '', v.riservato ? 1 : 0, v.creatoDa || '', (v.condivisi || []).join(','),
  ].join(':')).sort().join('|');
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0;
  return voci.length + '-' + h.toString(36);
}

function abilitatoVoce(email, accessi, prop) {
  if (prop && email === prop) return true;
  const v = (accessi.utenti || {})[email];
  return !!v && v.attivo !== false && !(v.scadenza && oggiRoma() > v.scadenza);
}

function dispositivoMio(u, r, accessi) {
  if (u.proprietario || r.email === u.email) return true;
  const voce = (accessi.utenti || {})[r.email];
  if (!voce) return false;
  const va = auleDiVoce(voce);
  return Object.keys(va).some((a) => {
    const ruolo = ruoloIn(u, a);
    return ruolo && PERMESSI[ruolo] && PERMESSI[ruolo].gestisciAccessi;
  });
}

function validaSet(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) {
    throw new ErroreCustode('richiesta-non-valida', 'set non valido');
  }
  if (typeof s.id !== 'string' || !RE.set.test(s.id)) {
    throw new ErroreCustode('richiesta-non-valida', 'set.id non valido');
  }
  if (!Array.isArray(s.items) || s.items.length > 2000) {
    throw new ErroreCustode('richiesta-non-valida', 'set.items non valido');
  }
  for (let i = 0; i < s.items.length; i++) {
    const it = s.items[i];
    if (!it || typeof it !== 'object' || Array.isArray(it)) {
      throw new ErroreCustode('richiesta-non-valida', 'items[' + i + '] non valido');
    }
  }
  (function visita(v, percorso) {
    if (typeof v === 'string') {
      if (v.indexOf('data:') === 0) {
        throw new ErroreCustode('richiesta-non-valida', percorso + ': immagini e audio vanno caricati a parte e riferiti come img:<hash>');
      }
    } else if (Array.isArray(v)) {
      for (let j = 0; j < v.length; j++) visita(v[j], percorso + '[' + j + ']');
    } else if (v && typeof v === 'object') {
      Object.keys(v).forEach((k) => visita(v[k], percorso + '.' + k));
    }
  })(s, 'set');
  const testo = JSON.stringify(s);
  if (testo.length > 2 * 1024 * 1024) {
    throw new ErroreCustode('richiesta-non-valida', 'Set troppo grande');
  }
  const o = JSON.parse(testo);
  o.id = s.id;
  return o;
}

function hashRiferiti(obj) {
  const trovati = {};
  (function visita(v) {
    if (typeof v === 'string') {
      const m = /^img:([a-f0-9]{64})(?:\.([a-z0-9]+))?$/.exec(v);
      if (m) trovati[m[1]] = true;
    } else if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) visita(v[i]);
    } else if (v && typeof v === 'object') {
      Object.keys(v).forEach((k) => visita(v[k]));
    }
  })(obj);
  return Object.keys(trovati);
}

function hashPresentiDaMappa(mappa) {
  const presenti = new Set();
  Object.keys(mappa || {}).forEach((nome) => {
    const m = /^([a-f0-9]{64})\.(\w+)$/.exec(nome);
    if (m) presenti.add(m[1]);
  });
  return presenti;
}

async function scriviPool(elementi, concorrenza, fn) {
  let i = 0;
  async function worker() {
    while (i < elementi.length) {
      const idx = i++;
      await fn(elementi[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concorrenza, elementi.length) }, worker));
}

function hashBreveEmail(email) {
  const s = String(email || '').toLowerCase();
  let h1 = 5381, h2 = 52711;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) >>> 0;
    h2 = ((h2 << 5) + h2 ^ c) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

async function archiviaVersioneSet(setId, existingFileId, primaVoce, env, tok) {
  if (!existingFileId || !primaVoce || !primaVoce.versione) return;
  const vecchioSet = await readJsonFile(`Materiali/set/${setId}.json`, env, tok);
  if (!vecchioSet) return;
  const v = primaVoce.versione;
  const [, idxRaw] = await Promise.all([
    writeJsonFile(`Materiali/versioni/${setId}/v${v}.json`, vecchioSet, env, tok),
    readJsonFile(`Materiali/versioni/${setId}/indice.json`, env, tok),
  ]);
  const idx = (idxRaw && typeof idxRaw === 'object') ? idxRaw : { schema: SCHEMA, versioni: [] };
  const list = Array.isArray(idx.versioni) ? idx.versioni.filter((x) => x && x.v !== v) : [];
  list.unshift({
    v,
    il: primaVoce.aggiornato || vecchioSet.aggiornato || new Date().toISOString(),
    da: primaVoce.aggiornatoDa || vecchioSet.aggiornatoDa || '',
    nItems: Array.isArray(vecchioSet.items) ? vecchioSet.items.length : (primaVoce.nItems || 0),
    nome: String(vecchioSet.name || vecchioSet.nome || primaVoce.nome || setId).slice(0, 120),
  });
  while (list.length > MAX_VERSIONI_SET) {
    const rem = list.pop();
    if (rem && rem.v) await trashFileByPath(`Materiali/versioni/${setId}/v${rem.v}.json`, env, tok);
  }
  idx.schema = SCHEMA;
  idx.versioni = list;
  await writeJsonFile(`Materiali/versioni/${setId}/indice.json`, idx, env, tok);
}

// --- Esecuzione azioni native -----------------------------------------------
async function gestisciNativa(richiesta, env) {
  const azione = richiesta.azione;
  const d = (richiesta.dati && typeof richiesta.dati === 'object') ? richiesta.dati : {};
  const tok = await driveToken(env);
  const identita = await verificaTokenUtente(richiesta.token, env);

  if (azione === 'cifratura.leggi') {
    const accessi = (await readJsonFile('_config/accessi.json', env, tok)) || { schema: SCHEMA, version: 0, utenti: {} };
    utenteDa(identita, accessi, env);
    return await readJsonFile('_config/cifratura.json', env, tok);
  }

  // Legge accessi + file extra richiesti in parallelo
  const readIoFiles = async () => {
    const [accessiRaw, cfg, dispRaw] = await Promise.all([
      readJsonFile('_config/accessi.json', env, tok),
      readJsonFile('_config/cifratura.json', env, tok),
      readJsonFile('_config/dispositivi.json', env, tok),
    ]);
    return {
      accessi: accessiRaw || { schema: SCHEMA, version: 0, utenti: {} },
      cfg,
      disp: dispRaw || { schema: SCHEMA, dispositivi: {} },
    };
  };

  if (azione === 'io' || azione === 'sincronizza.stato') {
    const [{ accessi, cfg, disp }, elencoRaw] = await Promise.all([
      readIoFiles(),
      azione === 'sincronizza.stato' ? readJsonFile('Pazienti/_elenco.json', env, tok) : Promise.resolve(null),
    ]);
    const u = utenteDa(identita, accessi, env);
    const p = permessi(u);
    let inAttesa;
    if (p.gestisciAccessi && cfg) {
      inAttesa = 0;
      const prop = String(env.PROPRIETARIO || '').trim().toLowerCase();
      Object.values(disp.dispositivi || {}).forEach((x) => {
        if (!(x.chiavi && x.chiavi[cfg.kid]) && abilitatoVoce(x.email, accessi, prop) && dispositivoMio(u, x, accessi)) {
          inAttesa++;
        }
      });
    }
    const nomiAule = auleDelCentro(accessi);
    const aule = {};
    Object.keys(u.aule || {}).forEach((a) => {
      aule[a] = { nome: (nomiAule[a] || {}).nome || a, ruolo: u.aule[a], permessi: PERMESSI[u.aule[a]] };
    });
    const io = {
      email: u.email, nome: u.nome, ruolo: u.ruolo, pazienti: u.pazienti,
      proprietario: u.proprietario, scadenza: u.scadenza, permessi: p,
      aule, cifratura: !!cfg, kid: (cfg || {}).kid || null, cfg: cfg || null, inAttesa,
      funzioni: ['riservati', 'aule', 'etichette', 'stato'].concat(env.FIREBASE_PROJECT_ID ? ['veloce'] : []),
      veloce: env.FIREBASE_PROJECT_ID ? { progetto: env.FIREBASE_PROJECT_ID } : null,
    };
    if (azione === 'io') return io;

    // Se l'elenco non esiste ancora (archivio nuovissimo), delega a Apps Script
    if (!elencoRaw) throw new ErroreProxy('Elenco non presente su Drive.');
    const voci = Object.keys(elencoRaw.pazienti || {})
      .filter((pid) => vede(u, pid, elencoRaw))
      .map((pid) => elencoRaw.pazienti[pid]);
    const imp = impronta(voci);
    const uguale = typeof d.impronta === 'string' && d.impronta === imp;
    return { io, impronta: imp, elenco: uguale ? null : voci };
  }

  // Tutte le altre azioni hanno bisogno solo di accessi (e, per i pazienti, elenco)
  const accessi = (await readJsonFile('_config/accessi.json', env, tok)) || { schema: SCHEMA, version: 0, utenti: {} };
  const u = utenteDa(identita, accessi, env);

  if (azione === 'pazienti.elenco') {
    const elenco = await readJsonFile('Pazienti/_elenco.json', env, tok);
    if (!elenco) throw new ErroreProxy('Elenco non presente su Drive.');
    return Object.keys(elenco.pazienti || {})
      .filter((pid) => vede(u, pid, elenco))
      .map((pid) => elenco.pazienti[pid]);
  }

  if (azione === 'paziente.leggi') {
    if (typeof d.id !== 'string' || !RE.pz.test(d.id)) throw new ErroreCustode('richiesta-non-valida', 'id non valido');
    const [elenco, rec] = await Promise.all([
      readJsonFile('Pazienti/_elenco.json', env, tok),
      readJsonFile(`Pazienti/${d.id}/paziente.json`, env, tok),
    ]);
    if (!elenco) throw new ErroreProxy('Elenco non presente su Drive.');
    if (!vede(u, d.id, elenco)) throw new ErroreCustode('vietato', 'Non sei assegnato a questo paziente.');
    if (!rec) throw new ErroreCustode('non-trovato', 'Paziente non trovato.');
    return rec;
  }

  if (azione === 'pazienti.leggi') {
    const ids = Array.isArray(d.ids) ? d.ids : [];
    if (ids.length > 100) throw new ErroreCustode('richiesta-non-valida', 'ids: troppi elementi');
    ids.forEach((x) => { if (typeof x !== 'string' || !RE.pz.test(x)) throw new ErroreCustode('richiesta-non-valida', 'ids non valido'); });
    const elenco = await readJsonFile('Pazienti/_elenco.json', env, tok);
    if (!elenco) throw new ErroreProxy('Elenco non presente su Drive.');
    const visibili = ids.filter((pid) => vede(u, pid, elenco));
    // Mantiene ampio margine sotto il tetto di 50 sub-richieste del piano Free Cloudflare
    const blocco = visibili.slice(0, 20);
    const paths = blocco.map((pid) => `Pazienti/${pid}/paziente.json`);
    const letti = await readManyJson(paths, env, tok, 10);
    const out = [];
    let peso = 0;
    for (const pid of blocco) {
      const r = letti[`Pazienti/${pid}/paziente.json`];
      if (!r) continue;
      const n = JSON.stringify(r).length;
      if (out.length && peso + n > MAX_RISPOSTA) break;
      out.push(r);
      peso += n;
    }
    return out;
  }

  if (azione === 'materiali.indice') {
    return (await readJsonFile('Materiali/indice.json', env, tok)) || { schema: SCHEMA, version: 0, sets: {} };
  }

  if (azione === 'materiali.set') {
    if (typeof d.id !== 'string' || !RE.set.test(d.id)) throw new ErroreCustode('richiesta-non-valida', 'id non valido');
    const [indice, set] = await Promise.all([
      readJsonFile('Materiali/indice.json', env, tok),
      readJsonFile(`Materiali/set/${d.id}.json`, env, tok),
    ]);
    const voce = indice && indice.sets && indice.sets[d.id];
    if (!voce || !set) throw new ErroreCustode('non-trovato', 'Set non trovato.');
    const hs = hashRiferiti(set);
    if (hs.length) {
      const mappa = await listFolderMap('Materiali/immagini', env, tok);
      const perHash = {};
      Object.keys(mappa).forEach((nome) => {
        const m = /^([a-f0-9]{64})\.(\w+)$/.exec(nome);
        if (m) perHash[m[1]] = { id: mappa[nome].id, mime: mappa[nome].mime || EST_INV[m[2]] || '' };
      });
      const fileIds = {};
      hs.forEach((h) => { if (perHash[h]) fileIds[h] = perHash[h]; });
      if (Object.keys(fileIds).length) set._fileIds = fileIds;
    }
    return set;
  }

  if (azione === 'materiali.mancanti') {
    if (!permessi(u).proponiMateriali) throw new ErroreCustode('vietato', 'Il tuo ruolo (' + u.ruolo + ') non consente questa operazione.');
    const hashes = Array.isArray(d.hashes) ? d.hashes : [];
    if (hashes.length > 5000) throw new ErroreCustode('richiesta-non-valida', 'hashes: troppi elementi');
    hashes.forEach((h) => { if (typeof h !== 'string' || !RE.hash.test(h)) throw new ErroreCustode('richiesta-non-valida', 'hash non valido'); });
    const mappa = await listFolderMap('Materiali/immagini', env, tok);
    const presenti = new Set();
    Object.keys(mappa).forEach((nome) => {
      const m = /^([a-f0-9]{64})\.(\w+)$/.exec(nome);
      if (m) presenti.add(m[1]);
    });
    return hashes.filter((h) => !presenti.has(h));
  }

  if (azione === 'materiali.preparaUpload') {
    if (!permessi(u).proponiMateriali) throw new ErroreCustode('vietato', 'Il tuo ruolo (' + u.ruolo + ') non consente questa operazione.');
    const lista = Array.isArray(d.file) ? d.file : [];
    if (lista.length > 40) throw new ErroreCustode('richiesta-non-valida', 'file: troppi elementi');
    const origine = String(d.origine || '');
    if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(origine)) throw new ErroreCustode('richiesta-non-valida', 'origine non valida.');
    const giaVerificate = d.giaVerificate === true;
    const presenti = new Set();
    if (!giaVerificate && lista.length) {
      const mappa = await listFolderMap('Materiali/immagini', env, tok);
      Object.keys(mappa).forEach((nome) => {
        const m = /^([a-f0-9]{64})\.(\w+)$/.exec(nome);
        if (m) presenti.add(m[1]);
      });
    }
    const visti = new Set();
    const daCaricare = [];
    const giaPresenti = [];
    lista.forEach((f) => {
      if (!f || typeof f !== 'object') throw new ErroreCustode('richiesta-non-valida', 'file non valido');
      if (typeof f.hash !== 'string' || !RE.hash.test(f.hash)) throw new ErroreCustode('richiesta-non-valida', 'hash non valido');
      const mime = String(f.mime || '');
      if (!EST[mime]) throw new ErroreCustode('richiesta-non-valida', 'File ' + f.hash.slice(0, 8) + ': formato non consentito.');
      if (visti.has(f.hash)) return;
      visti.add(f.hash);
      if (!giaVerificate && presenti.has(f.hash)) { giaPresenti.push(f.hash); return; }
      daCaricare.push({ hash: f.hash, nome: f.hash + '.' + EST[mime], mime });
    });
    if (!daCaricare.length) return { urls: {}, giaPresenti };
    // Il piano Free Cloudflare permette max 50 fetch per chiamata: sopra 30 elementi chiediamo chunk piu' piccoli o fallback
    if (daCaricare.length > 30) return { urls: {}, giaPresenti, fallback: true };
    const imgDirId = await folderId('Materiali/immagini', true, env, tok);
    if (!imgDirId) return { urls: {}, giaPresenti, fallback: true };
    const urls = await prepareResumableUploads(imgDirId, daCaricare, origine, tok);
    return { urls, giaPresenti, fallback: Object.keys(urls).length < daCaricare.length };
  }

  if (azione === 'materiali.immagini') {
    const hashes = Array.isArray(d.hashes) ? d.hashes : [];
    if (hashes.length > 40) throw new ErroreCustode('richiesta-non-valida', 'hashes: troppi elementi');
    hashes.forEach((h) => { if (typeof h !== 'string' || !RE.hash.test(h)) throw new ErroreCustode('richiesta-non-valida', 'hash non valido'); });
    const mappa = await listFolderMap('Materiali/immagini', env, tok);
    const infoHash = {};
    Object.keys(mappa).forEach((nome) => {
      const m = /^([a-f0-9]{64})\.(\w+)$/.exec(nome);
      if (m) infoHash[m[1]] = { id: mappa[nome].id, mime: mappa[nome].mime || EST_INV[m[2]] || 'application/octet-stream' };
    });
    const out = {};
    let peso = 0;
    const daScaricare = hashes.filter((h) => infoHash[h]).slice(0, 20);
    for (let i = 0; i < daScaricare.length && peso < MAX_RISPOSTA; i += 8) {
      const slice = daScaricare.slice(i, i + 8);
      const binari = await Promise.all(slice.map(async (h) => {
        const r = await fetch(`${API_DRIVE}/files/${encodeURIComponent(infoHash[h].id)}?alt=media&supportsAllDrives=true`, {
          headers: { Authorization: 'Bearer ' + tok },
        });
        if (!r.ok) return null;
        const buf = new Uint8Array(await r.arrayBuffer());
        return { h, mime: infoHash[h].mime, b64: bytesToB64(buf) };
      }));
      binari.forEach((b) => {
        if (!b || peso >= MAX_RISPOSTA) return;
        out[b.h] = `data:${b.mime};base64,${b.b64}`;
        peso += b.b64.length;
      });
    }
    return out;
  }

  if (azione === 'materiali.pubblica') {
    if (!permessi(u).pubblicaMateriali) throw new ErroreCustode('vietato', 'Il tuo ruolo (' + u.ruolo + ') non consente questa operazione.');
    const set = validaSet(d.set);
    const base = Number.isInteger(d.versioneBase) && d.versioneBase >= 0 && d.versioneBase <= 1e9 ? d.versioneBase : 0;
    const hashes = hashRiferiti(set);
    const [imgMap, setMap, indRaw] = await Promise.all([
      listFolderMap('Materiali/immagini', env, tok),
      listFolderMap('Materiali/set', env, tok),
      readJsonFile('Materiali/indice.json', env, tok),
    ]);
    const presenti = hashPresentiDaMappa(imgMap);
    const mancanti = hashes.filter((h) => !presenti.has(h));
    if (mancanti.length) {
      throw new ErroreCustode('immagini-mancanti', 'Mancano ' + mancanti.length + ' immagini: caricale prima di pubblicare.', { mancanti });
    }
    const indice = (indRaw && typeof indRaw === 'object') ? indRaw : { schema: SCHEMA, version: 0, sets: {} };
    if (!indice.sets || typeof indice.sets !== 'object') indice.sets = {};
    const prima = indice.sets[set.id];
    const versioneAttuale = prima ? prima.versione : 0;
    if (versioneAttuale !== base) {
      throw new ErroreCustode('conflitto', 'Questo set è stato aggiornato da ' + (prima && prima.aggiornatoDa) + ' nel frattempo.', { versioneAttuale });
    }
    const existingSet = setMap[set.id + '.json'];
    if (prima && prima.versione > 0 && existingSet) {
      await archiviaVersioneSet(set.id, existingSet.id, prima, env, tok);
    }
    const ora = new Date().toISOString();
    set.versione = versioneAttuale + 1;
    set.aggiornato = ora;
    set.aggiornatoDa = u.email;
    await writeJsonFile(`Materiali/set/${set.id}.json`, set, env, tok, existingSet ? existingSet.id : null);
    indice.sets[set.id] = {
      nome: String(set.name || set.nome || set.id).slice(0, 120),
      categoria: String(set.category || set.categoria || '').slice(0, 80),
      versione: set.versione,
      immagini: hashes,
      nItems: (set.items || []).length,
      aggiornato: ora,
      aggiornatoDa: u.email,
      pubblicatoDa: prima ? prima.pubblicatoDa : u.email,
    };
    indice.version = (indice.version || 0) + 1;
    indice.aggiornato = ora;
    await writeJsonFile('Materiali/indice.json', indice, env, tok);
    return indice.sets[set.id];
  }

  if (azione === 'materiali.pubblicaMolti') {
    if (!permessi(u).pubblicaMateriali) throw new ErroreCustode('vietato', 'Il tuo ruolo (' + u.ruolo + ') non consente questa operazione.');
    const voci = Array.isArray(d.sets) ? d.sets : [];
    if (voci.length > 10) throw new ErroreCustode('richiesta-non-valida', 'sets: massimo 10 elementi per lotto');
    if (!voci.length) return { pubblicati: {}, errori: {} };
    const pronti = [];
    for (const v of voci) {
      if (!v || typeof v !== 'object') throw new ErroreCustode('richiesta-non-valida', 'sets: voce non valida');
      const set = validaSet(v.set);
      const base = Number.isInteger(v.versioneBase) && v.versioneBase >= 0 && v.versioneBase <= 1e9 ? v.versioneBase : 0;
      pronti.push({ set, base, hashes: hashRiferiti(set) });
    }
    const [imgMap, setMap, indRaw] = await Promise.all([
      listFolderMap('Materiali/immagini', env, tok),
      listFolderMap('Materiali/set', env, tok),
      readJsonFile('Materiali/indice.json', env, tok),
    ]);
    const presenti = hashPresentiDaMappa(imgMap);
    const indice = (indRaw && typeof indRaw === 'object') ? indRaw : { schema: SCHEMA, version: 0, sets: {} };
    if (!indice.sets || typeof indice.sets !== 'object') indice.sets = {};
    const ora = new Date().toISOString();
    const pubblicati = {};
    const errori = {};
    const daScrivere = [];
    for (const item of pronti) {
      const { set, base, hashes } = item;
      const mancanti = hashes.filter((h) => !presenti.has(h));
      if (mancanti.length) {
        errori[set.id] = { codice: 'immagini-mancanti', messaggio: 'Mancano ' + mancanti.length + ' immagini: caricale prima di pubblicare.' };
        continue;
      }
      const prima = indice.sets[set.id];
      const versioneAttuale = prima ? prima.versione : 0;
      if (versioneAttuale !== base) {
        errori[set.id] = { codice: 'conflitto', messaggio: 'Questo set è stato aggiornato da ' + (prima && prima.aggiornatoDa) + ' nel frattempo.' };
        continue;
      }
      set.versione = versioneAttuale + 1;
      set.aggiornato = ora;
      set.aggiornatoDa = u.email;
      daScrivere.push({ set, hashes, prima });
    }
    if (daScrivere.length) {
      await scriviPool(daScrivere, 4, async ({ set, hashes, prima }) => {
        const existingSet = setMap[set.id + '.json'];
        if (prima && prima.versione > 0 && existingSet) {
          await archiviaVersioneSet(set.id, existingSet.id, prima, env, tok);
        }
        await writeJsonFile(`Materiali/set/${set.id}.json`, set, env, tok, existingSet ? existingSet.id : null);
        indice.sets[set.id] = pubblicati[set.id] = {
          nome: String(set.name || set.nome || set.id).slice(0, 120),
          categoria: String(set.category || set.categoria || '').slice(0, 80),
          versione: set.versione,
          immagini: hashes,
          nItems: (set.items || []).length,
          aggiornato: ora,
          aggiornatoDa: u.email,
          pubblicatoDa: prima ? prima.pubblicatoDa : u.email,
        };
      });
      indice.version = (indice.version || 0) + 1;
      indice.aggiornato = ora;
      await writeJsonFile('Materiali/indice.json', indice, env, tok);
    }
    return { pubblicati, errori };
  }

  if (azione === 'materiali.versioni') {
    if (!permessi(u).approvaMateriali) throw new ErroreCustode('vietato', 'Il tuo ruolo (' + u.ruolo + ') non consente questa operazione.');
    if (typeof d.id !== 'string' || !RE.set.test(d.id)) throw new ErroreCustode('richiesta-non-valida', 'id non valido');
    return (await readJsonFile(`Materiali/versioni/${d.id}/indice.json`, env, tok)) || { schema: SCHEMA, versioni: [] };
  }

  if (azione === 'materiali.ripristina') {
    if (!permessi(u).approvaMateriali) throw new ErroreCustode('vietato', 'Il tuo ruolo (' + u.ruolo + ') non consente questa operazione.');
    if (typeof d.id !== 'string' || !RE.set.test(d.id)) throw new ErroreCustode('richiesta-non-valida', 'id non valido');
    const ver = Number.isInteger(d.versione) && d.versione >= 1 && d.versione <= 1e9 ? d.versione : 0;
    if (!ver) throw new ErroreCustode('richiesta-non-valida', 'versione non valida');
    const [vecchio, indRaw, setMap] = await Promise.all([
      readJsonFile(`Materiali/versioni/${d.id}/v${ver}.json`, env, tok),
      readJsonFile('Materiali/indice.json', env, tok),
      listFolderMap('Materiali/set', env, tok),
    ]);
    if (!vecchio) throw new ErroreCustode('non-trovato', 'Versione v' + ver + ' non trovata.');
    const set = validaSet(vecchio);
    const hashes = hashRiferiti(set);
    const indice = (indRaw && typeof indRaw === 'object') ? indRaw : { schema: SCHEMA, version: 0, sets: {} };
    if (!indice.sets || typeof indice.sets !== 'object') indice.sets = {};
    const prima = indice.sets[d.id];
    const existingSet = setMap[d.id + '.json'];
    if (prima && prima.versione > 0 && existingSet) {
      await archiviaVersioneSet(d.id, existingSet.id, prima, env, tok);
    }
    const ora = new Date().toISOString();
    set.id = d.id;
    set.versione = (prima ? prima.versione : 0) + 1;
    set.aggiornato = ora;
    set.aggiornatoDa = u.email;
    set.ripristinatoDa = ver;
    await writeJsonFile(`Materiali/set/${d.id}.json`, set, env, tok, existingSet ? existingSet.id : null);
    indice.sets[d.id] = {
      nome: String(set.name || set.nome || d.id).slice(0, 120),
      categoria: String(set.category || set.categoria || '').slice(0, 80),
      versione: set.versione,
      immagini: hashes,
      nItems: (set.items || []).length,
      aggiornato: ora,
      aggiornatoDa: u.email,
      pubblicatoDa: prima ? prima.pubblicatoDa : u.email,
    };
    indice.version = (indice.version || 0) + 1;
    indice.aggiornato = ora;
    await writeJsonFile('Materiali/indice.json', indice, env, tok);
    return indice.sets[d.id];
  }

  if (azione === 'materiali.proponi') {
    if (!permessi(u).proponiMateriali) throw new ErroreCustode('vietato', 'Il tuo ruolo (' + u.ruolo + ') non consente questa operazione.');
    const set = validaSet(d.set);
    const base = Number.isInteger(d.versioneBase) && d.versioneBase >= 0 && d.versioneBase <= 1e9 ? d.versioneBase : 0;
    const nota = typeof d.nota === 'string' ? d.nota.slice(0, 300) : '';
    const hashes = hashRiferiti(set);
    const [imgMap, indRaw, ipRaw] = await Promise.all([
      listFolderMap('Materiali/immagini', env, tok),
      readJsonFile('Materiali/indice.json', env, tok),
      readJsonFile('Materiali/proposte/indice.json', env, tok),
    ]);
    const presenti = hashPresentiDaMappa(imgMap);
    const mancanti = hashes.filter((h) => !presenti.has(h));
    if (mancanti.length) {
      throw new ErroreCustode('immagini-mancanti', 'Mancano ' + mancanti.length + ' immagini: caricale prima di inviare la proposta.', { mancanti });
    }
    const indice = (indRaw && typeof indRaw === 'object') ? indRaw : { schema: SCHEMA, version: 0, sets: {} };
    const prima = indice.sets && indice.sets[set.id];
    const propId = (set.id + '__' + hashBreveEmail(u.email)).slice(0, 120);
    const ora = new Date().toISOString();
    const voce = {
      id: propId,
      setId: set.id,
      nome: String(set.name || set.nome || set.id).slice(0, 120),
      categoria: String(set.category || set.categoria || '').slice(0, 80),
      tipo: prima ? 'modifica' : 'nuovo',
      nItems: (set.items || []).length,
      nItemsPrima: prima ? (prima.nItems || 0) : 0,
      propostaDa: u.email,
      propostaDaNome: u.nome || u.email,
      propostaIl: ora,
      versioneBase: base,
      nota,
    };
    const ip = (ipRaw && typeof ipRaw === 'object') ? ipRaw : { schema: SCHEMA, proposte: {} };
    if (!ip.proposte || typeof ip.proposte !== 'object') ip.proposte = {};
    ip.proposte[propId] = voce;
    ip.aggiornato = ora;
    await Promise.all([
      writeJsonFile(`Materiali/proposte/${propId}.json`, set, env, tok),
      writeJsonFile('Materiali/proposte/indice.json', ip, env, tok),
    ]);
    return voce;
  }

  if (azione === 'materiali.proposte') {
    const ip = (await readJsonFile('Materiali/proposte/indice.json', env, tok)) || { schema: SCHEMA, proposte: {} };
    const tutte = Object.values(ip.proposte || {}).filter(Boolean);
    const list = permessi(u).approvaMateriali ? tutte : tutte.filter((x) => x.propostaDa === u.email);
    list.sort((a, b) => String(b.propostaIl || '').localeCompare(String(a.propostaIl || '')));
    return { proposte: list };
  }

  if (azione === 'materiali.approva') {
    if (!permessi(u).approvaMateriali) throw new ErroreCustode('vietato', 'Il tuo ruolo (' + u.ruolo + ') non consente questa operazione.');
    if (typeof d.id !== 'string' || !RE.proposta.test(d.id)) throw new ErroreCustode('richiesta-non-valida', 'id proposta non valido');
    const [ipRaw, rawSet, imgMap, setMap, indRaw] = await Promise.all([
      readJsonFile('Materiali/proposte/indice.json', env, tok),
      readJsonFile(`Materiali/proposte/${d.id}.json`, env, tok),
      listFolderMap('Materiali/immagini', env, tok),
      listFolderMap('Materiali/set', env, tok),
      readJsonFile('Materiali/indice.json', env, tok),
    ]);
    const ip = (ipRaw && typeof ipRaw === 'object') ? ipRaw : { schema: SCHEMA, proposte: {} };
    const vp = ip.proposte && ip.proposte[d.id];
    if (!vp) throw new ErroreCustode('non-trovato', 'Proposta non trovata.');
    if (!rawSet) throw new ErroreCustode('non-trovato', 'File della proposta non trovato.');
    const set = validaSet(rawSet);
    const hashes = hashRiferiti(set);
    const presenti = hashPresentiDaMappa(imgMap);
    const mancanti = hashes.filter((h) => !presenti.has(h));
    if (mancanti.length) throw new ErroreCustode('immagini-mancanti', 'Mancano ' + mancanti.length + ' immagini nel Drive.', { mancanti });
    const indice = (indRaw && typeof indRaw === 'object') ? indRaw : { schema: SCHEMA, version: 0, sets: {} };
    if (!indice.sets || typeof indice.sets !== 'object') indice.sets = {};
    const prima = indice.sets[set.id];
    const existingSet = setMap[set.id + '.json'];
    if (prima && prima.versione > 0 && existingSet) {
      await archiviaVersioneSet(set.id, existingSet.id, prima, env, tok);
    }
    const ora = new Date().toISOString();
    set.versione = (prima ? prima.versione : 0) + 1;
    set.aggiornato = ora;
    set.aggiornatoDa = vp.propostaDa;
    set.approvatoDa = u.email;
    indice.sets[set.id] = {
      nome: String(set.name || set.nome || set.id).slice(0, 120),
      categoria: String(set.category || set.categoria || '').slice(0, 80),
      versione: set.versione,
      immagini: hashes,
      nItems: (set.items || []).length,
      aggiornato: ora,
      aggiornatoDa: vp.propostaDa,
      approvatoDa: u.email,
      pubblicatoDa: prima ? prima.pubblicatoDa : vp.propostaDa,
    };
    indice.version = (indice.version || 0) + 1;
    indice.aggiornato = ora;
    delete ip.proposte[d.id];
    ip.aggiornato = ora;
    await Promise.all([
      writeJsonFile(`Materiali/set/${set.id}.json`, set, env, tok, existingSet ? existingSet.id : null),
      writeJsonFile('Materiali/indice.json', indice, env, tok),
      writeJsonFile('Materiali/proposte/indice.json', ip, env, tok),
      trashFileByPath(`Materiali/proposte/${d.id}.json`, env, tok),
    ]);
    return indice.sets[set.id];
  }

  if (azione === 'materiali.rifiuta') {
    if (typeof d.id !== 'string' || !RE.proposta.test(d.id)) throw new ErroreCustode('richiesta-non-valida', 'id proposta non valido');
    const ipRaw = await readJsonFile('Materiali/proposte/indice.json', env, tok);
    const ip = (ipRaw && typeof ipRaw === 'object') ? ipRaw : { schema: SCHEMA, proposte: {} };
    const vp = ip.proposte && ip.proposte[d.id];
    if (!vp) throw new ErroreCustode('non-trovato', 'Proposta non trovata.');
    if (!permessi(u).approvaMateriali && vp.propostaDa !== u.email) {
      throw new ErroreCustode('vietato', 'Non puoi eliminare la proposta di un\'altra persona.');
    }
    delete ip.proposte[d.id];
    ip.aggiornato = new Date().toISOString();
    await Promise.all([
      writeJsonFile('Materiali/proposte/indice.json', ip, env, tok),
      trashFileByPath(`Materiali/proposte/${d.id}.json`, env, tok),
    ]);
    return true;
  }

  if (azione === 'modalita.leggi') {
    return (await readJsonFile('_config/modalita.json', env, tok)) || { schema: SCHEMA, version: 0, categorie: [], modalita: [], sinonimi: {}, modi: {} };
  }

  if (azione === 'turni.leggi') {
    if (typeof d.chiave !== 'string' || !RE.turni.test(d.chiave)) throw new ErroreCustode('richiesta-non-valida', 'chiave non valida');
    const aula = d.aula ? String(d.aula) : AULA_BASE;
    if (!RE.aula.test(aula)) throw new ErroreCustode('richiesta-non-valida', 'aula non valida');
    if (!ruoloIn(u, aula)) throw new ErroreCustode('vietato', 'Non fai parte di quest\'aula.');
    const path = aula !== AULA_BASE ? `Turni/${aula}/${d.chiave}.json` : `Turni/${d.chiave}.json`;
    const x = await readJsonFile(path, env, tok);
    return x
      ? { chiave: d.chiave, version: x.version, busta: x.busta, aggiornato: x.aggiornato, aggiornatoDa: x.aggiornatoDa }
      : { chiave: d.chiave, version: 0, busta: null };
  }

  if (azione === 'chiaviAi.leggi') {
    const x = await readJsonFile('_config/chiavi-ai.json', env, tok);
    return x
      ? { schema: SCHEMA, version: x.version || 0, busta: x.busta || null, aggiornato: x.aggiornato || null, aggiornatoDa: x.aggiornatoDa || null }
      : { schema: SCHEMA, version: 0, busta: null };
  }

  if (azione === 'chiaviAi.salva') {
    if (!permessi(u).gestisciAccessi) throw new ErroreCustode('vietato', 'Solo gli amministratori possono aggiornare le chiavi AI del centro.');
    const b = d.busta;
    if (!b || typeof b !== 'object' || b.v !== 1 || b.alg !== 'A256GCM' || typeof b.kid !== 'string' || !b.kid ||
        typeof b.iv !== 'string' || !b.iv || typeof b.dati !== 'string' || !b.dati || b.dati.length > 65536) {
      throw new ErroreCustode('richiesta-non-valida', 'busta non valida o in chiaro.');
    }
    const prev = await readJsonFile('_config/chiavi-ai.json', env, tok);
    const n = {
      schema: SCHEMA,
      version: ((prev && prev.version) || 0) + 1,
      busta: { v: 1, alg: 'A256GCM', kid: b.kid, iv: b.iv, comp: b.comp === 'gzip' ? 'gzip' : 'no', dati: b.dati },
      aggiornato: new Date().toISOString(),
      aggiornatoDa: u.email,
    };
    await writeJsonFile('_config/chiavi-ai.json', n, env, tok);
    return { version: n.version, aggiornato: n.aggiornato, aggiornatoDa: n.aggiornatoDa };
  }

  if (azione === 'persone.elenco') {
    const sola = d.aula ? String(d.aula) : null;
    if (sola && !RE.aula.test(sola)) throw new ErroreCustode('richiesta-non-valida', 'aula non valida');
    if (sola && !ruoloIn(u, sola)) throw new ErroreCustode('vietato', 'Non fai parte di quest\'aula.');
    const prop = String(env.PROPRIETARIO || '').trim().toLowerCase();
    const out = [];
    Object.keys(accessi.utenti || {}).forEach((e) => {
      const x = accessi.utenti[e];
      const delProp = e === prop;
      if (!delProp && (x.attivo === false || (x.scadenza && oggiRoma() > x.scadenza))) return;
      const va = delProp ? auleDelCentro(accessi) : auleDiVoce(x);
      const comuni = Object.keys(va).filter((k) => (sola ? k === sola : true) && !!ruoloIn(u, k));
      if (!comuni.length) return;
      out.push({ email: e, nome: x.nome || e, aule: comuni });
    });
    if (prop && !(accessi.utenti || {})[prop]) {
      out.push({ email: prop, nome: prop, aule: Object.keys(u.aule || {}) });
    }
    return out;
  }

  throw new ErroreProxy('Azione non gestita nativamente.');
}

async function inoltraAdAppsScript(rawBody, env) {
  if (!env.APPS_SCRIPT_URL) {
    return jsonResp({ ok: false, errore: 'interno', messaggio: 'APPS_SCRIPT_URL non configurato sul Worker.' });
  }
  const r = await fetch(env.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: rawBody,
    redirect: 'follow',
  });
  const testo = await r.text();
  return new Response(testo, {
    status: r.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (request.method === 'GET') {
      return jsonResp({
        ok: true,
        servizio: 'custode-worker Quaderno TICE',
        versione: '1.0.0',
        configurato: !!(env.CARTELLA_RADICE && env.GOOGLE_OAUTH_REFRESH_TOKEN && env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET),
        corsiaVeloce: !!env.FIREBASE_PROJECT_ID,
      });
    }

    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: CORS });

    const t0 = Date.now();
    const rawBody = await request.text();
    let richiesta;
    try {
      richiesta = JSON.parse(rawBody);
    } catch (e) {
      return jsonResp({ ok: false, errore: 'richiesta-non-valida', messaggio: 'Richiesta non leggibile.' });
    }

    if (!richiesta || richiesta.v !== 1 || typeof richiesta.azione !== 'string') {
      return jsonResp({ ok: false, errore: 'richiesta-non-valida', messaggio: 'Richiesta non valida.' });
    }

    if (!AZIONI_NATIVE.has(richiesta.azione) || !env.GOOGLE_OAUTH_REFRESH_TOKEN) {
      return inoltraAdAppsScript(rawBody, env);
    }

    try {
      const dati = await gestisciNativa(richiesta, env);
      return jsonResp({ ok: true, dati, ms: Date.now() - t0 });
    } catch (e) {
      if (e instanceof ErroreCustode) {
        return jsonResp({ ok: false, errore: e.codice, messaggio: e.message, extra: e.extra });
      }
      // Qualunque problema tecnico sul Worker o OAuth -> inoltra trasparentemente ad Apps Script
      if (env.APPS_SCRIPT_URL) {
        return inoltraAdAppsScript(rawBody, env);
      }
      return jsonResp({ ok: false, errore: 'interno', messaggio: String((e && e.message) || e).slice(0, 300) });
    }
  },
};
