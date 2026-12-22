#!/usr/bin/env node
/**
 * Test del custode: le regole di sicurezza e di integrita' dei dati.
 *
 *   node tools/test-custode.js
 *
 * Gira sulla stessa logica che viene incollata in Apps Script (custode/core.js).
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const QT = require('../custode/core.js');
const { archivioSuDisco, cacheInMemoria, sha256Hex } = require('./custode-mock.js');

const PROPRIETARIO = 'stefano@centrotice.it';
let adesso = new Date('2026-10-01T09:00:00Z');
const tick = (ms = 1000) => { adesso = new Date(adesso.getTime() + ms); };

const ricordi = new Map();
// L'archivio su disco, con il conto delle letture (per verificare che lo stato «a riposo» non ne faccia)
const conteggio = { letture: 0, scritture: 0 };
function archivioContato(dir) {
  const a = archivioSuDisco(dir);
  const leggiJSON = a.leggiJSON, scriviJSON = a.scriviJSON, leggiBinario = a.leggiBinario, elenca = a.elenca, esiste = a.esiste;
  a.leggiJSON = (p) => { conteggio.letture++; return leggiJSON(p); };
  a.leggiBinario = (p) => { conteggio.letture++; return leggiBinario(p); };
  a.elenca = (p) => { conteggio.letture++; return elenca(p); };
  a.esiste = (p) => { conteggio.letture++; return esiste(p); };
  a.scriviJSON = (p, o) => { conteggio.scritture++; return scriviJSON(p, o); };
  return a;
}
const cache = cacheInMemoria();
function nuovoCustode(cacheDi) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'custode-test-'));
  const custode = QT.creaCustode({
    archivio: archivioContato(dir),
    cache: cacheDi || cache,
    verificaToken: (t) => {
      if (!t || !t.startsWith('dev:')) throw new Error('no');
      const [email, nome] = t.slice(4).split('|');
      return { email, nome: nome || email };
    },
    proprietario: () => PROPRIETARIO,
    ora: () => adesso.toISOString(),
    sha256Hex,
    ricordo: { leggi: (k) => ricordi.get(k) || null, scrivi: (k, v) => ricordi.set(k, v) },
  });
  return { dir, custode };
}

const id = (p) => p + '_' + crypto.randomBytes(8).toString('hex');

let passati = 0;
const fallimenti = [];
function prova(nome, fn) {
  try { fn(); passati++; console.log('  ✓ ' + nome); }
  catch (e) { fallimenti.push(nome); console.log('  ✗ ' + nome + '\n      ' + (e && e.message)); }
}

const { dir, custode } = nuovoCustode();
const chiama = (email, azione, dati) => custode.gestisci({ v: 1, token: email ? 'dev:' + email : '', azione, dati });
const ok = (r) => { assert.ok(r.ok, `atteso ok, ricevuto ${r.errore}: ${r.messaggio}`); return r.dati; };
const ko = (r, codice) => { assert.ok(!r.ok, 'atteso un errore, ricevuto ok'); assert.strictEqual(r.errore, codice, `atteso ${codice}, ricevuto ${r.errore}: ${r.messaggio}`); };

console.log('\nIdentita\' e accessi');
prova('senza token: non autenticato', () => ko(chiama('', 'io'), 'non-autenticato'));
prova('il proprietario e\' admin anche ad archivio vuoto', () => {
  const io = ok(chiama(PROPRIETARIO, 'io'));
  assert.strictEqual(io.ruolo, 'admin');
  assert.strictEqual(io.proprietario, true);
});
prova('un account sconosciuto e\' rifiutato', () => ko(chiama('sconosciuto@gmail.com', 'io'), 'non-autorizzato'));
prova('versione di protocollo sbagliata e\' rifiutata', () => {
  const r = custode.gestisci({ v: 99, token: 'dev:' + PROPRIETARIO, azione: 'io' });
  ko(r, 'richiesta-non-valida');
});

// --- Buste cifrate (come le produce l'app: AES-256-GCM) ---------------------------
const CHIAVE = crypto.randomBytes(32);
function busta(oggetto, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', CHIAVE, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const dati = Buffer.concat([c.update(JSON.stringify(oggetto)), c.final(), c.getAuthTag()]);
  return { v: 1, alg: 'A256GCM', kid: 'k1', iv: iv.toString('base64'), comp: 'no', dati: dati.toString('base64') };
}
function apri(b, aad) {
  const raw = Buffer.from(b.dati, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', CHIAVE, Buffer.from(b.iv, 'base64'));
  if (aad) d.setAAD(Buffer.from(aad));
  d.setAuthTag(raw.subarray(raw.length - 16));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString());
}
const CIFRATURA = { kid: 'k1', kdf: { nome: 'PBKDF2-SHA256', iterazioni: 600000, sale: crypto.randomBytes(16).toString('base64') }, verifica: busta({ tice: 'ok' }) };

// --- Pazienti ----------------------------------------------------------------
const PZ1 = String(Date.now()), PZ2 = String(Date.now() + 1);
const paziente = (pid, nome, extra) => Object.assign({ id: pid, name: nome, history: [] }, extra || {});
const salvaP = (email, pid, oggetto, base) => chiama(email, 'paziente.salva', {
  id: pid, versioneBase: base, busta: busta(oggetto, 'tice:paziente:' + pid), etichetta: busta({ nome: oggetto.name }, 'tice:etichetta:' + pid),
});

console.log('\nChiave del centro');
prova('senza chiave del centro non si salvano pazienti', () => {
  ko(chiama(PROPRIETARIO, 'paziente.crea', { id: PZ1, busta: busta({}), etichetta: busta({}) }), 'senza-chiave');
});
prova('l\'admin crea la chiave; la configurazione e\' leggibile, la chiave no', () => {
  ok(chiama(PROPRIETARIO, 'cifratura.imposta', { cifratura: CIFRATURA }));
  const c = ok(chiama(PROPRIETARIO, 'cifratura.leggi'));
  assert.strictEqual(c.kdf.sale, CIFRATURA.kdf.sale);
  assert.strictEqual(JSON.stringify(c).indexOf(CHIAVE.toString('base64')), -1);
  assert.strictEqual(ok(chiama(PROPRIETARIO, 'io')).cifratura, true);
});
prova('la chiave non si sostituisce per sbaglio', () => {
  const altra = Object.assign({}, CIFRATURA, { verifica: busta({ tice: 'altra' }) });
  ko(chiama(PROPRIETARIO, 'cifratura.imposta', { cifratura: altra }), 'conflitto');
});
prova('una busta malformata o in chiaro e\' rifiutata', () => {
  ko(chiama(PROPRIETARIO, 'paziente.crea', { id: PZ1, busta: { nome: 'Mario Rossi' }, etichetta: busta({}) }), 'richiesta-non-valida');
  ko(chiama(PROPRIETARIO, 'paziente.crea', { id: PZ1, busta: Object.assign(busta({}), { dati: '<script>' }), etichetta: busta({}) }), 'richiesta-non-valida');
});

console.log('\nPazienti');
let bustaPZ1;
prova('l\'admin crea due pazienti', () => {
  bustaPZ1 = busta(paziente(PZ1, 'Mario Rossi'), 'tice:paziente:' + PZ1);
  const r = ok(chiama(PROPRIETARIO, 'paziente.crea', { id: PZ1, busta: bustaPZ1, etichetta: busta({ nome: 'Mario Rossi' }, 'tice:etichetta:' + PZ1) }));
  assert.strictEqual(r.version, 1);
  ok(chiama(PROPRIETARIO, 'paziente.crea', { id: PZ2, busta: busta(paziente(PZ2, 'Anna Bianchi')), etichetta: busta({ nome: 'Anna Bianchi' }) }));
});
prova('la creazione reinviata non duplica', () => {
  const r = ok(chiama(PROPRIETARIO, 'paziente.crea', { id: PZ1, busta: bustaPZ1, etichetta: busta({ nome: 'Mario Rossi' }) }));
  assert.strictEqual(r.version, 1);
  assert.strictEqual(ok(chiama(PROPRIETARIO, 'pazienti.elenco')).length, 2);
});
prova('nel Drive non c\'e\' nessun dato leggibile: solo buste cifrate', () => {
  const tutto = [];
  (function giro(d) { fs.readdirSync(d, { withFileTypes: true }).forEach((e) => e.isDirectory() ? giro(path.join(d, e.name)) : tutto.push(fs.readFileSync(path.join(d, e.name), 'utf8'))); })(dir);
  assert.ok(!tutto.join('\n').includes('Mario'), 'il nome compare in chiaro');
  assert.ok(!tutto.join('\n').includes('Bianchi'), 'il nome compare in chiaro');
});
prova('chi ha la chiave legge nome e dati', () => {
  const r = ok(chiama(PROPRIETARIO, 'paziente.leggi', { id: PZ1 }));
  assert.strictEqual(apri(r.busta, 'tice:paziente:' + PZ1).name, 'Mario Rossi');
  const el = ok(chiama(PROPRIETARIO, 'pazienti.elenco')).find((x) => x.id === PZ1);
  assert.strictEqual(apri(el.etichetta, 'tice:etichetta:' + PZ1).nome, 'Mario Rossi');
});
prova('una busta spostata su un altro paziente non si apre (dati legati al paziente)', () => {
  const r = ok(chiama(PROPRIETARIO, 'paziente.leggi', { id: PZ1 }));
  assert.throws(() => apri(r.busta, 'tice:paziente:' + PZ2));
});
prova('un id che prova a uscire dalla cartella e\' rifiutato', () => {
  ko(chiama(PROPRIETARIO, 'paziente.leggi', { id: '../../_config' }), 'richiesta-non-valida');
  ko(chiama(PROPRIETARIO, 'paziente.leggi', { id: 'pz/../x' }), 'richiesta-non-valida');
});
prova('salvataggio da una versione vecchia: conflitto, con la versione attuale da unire', () => {
  const v2 = ok(salvaP(PROPRIETARIO, PZ1, paziente(PZ1, 'Mario Rossi', { note: 'prima modifica' }), 1));
  assert.strictEqual(v2.version, 2);
  const r = salvaP(PROPRIETARIO, PZ1, paziente(PZ1, 'Mario Rossi', { note: 'concorrente' }), 1);
  ko(r, 'conflitto');
  assert.strictEqual(r.extra.attuale.version, 2);
  assert.strictEqual(apri(r.extra.attuale.busta, 'tice:paziente:' + PZ1).note, 'prima modifica');
});

console.log('\nVersioni precedenti');
prova('ogni salvataggio conserva la versione prima', () => {
  const v = ok(chiama(PROPRIETARIO, 'paziente.versioni', { id: PZ1 }));
  assert.deepStrictEqual(v.map((x) => x.version), [1]);
  const vecchia = ok(chiama(PROPRIETARIO, 'paziente.versione', { id: PZ1, version: 1 }));
  assert.strictEqual(apri(vecchia.busta, 'tice:paziente:' + PZ1).note, undefined);
});
prova('si tengono le ultime 20 e una al giorno per 60 giorni', () => {
  let ver = 2;
  // 10 giorni con 5 salvataggi al giorno
  for (let g = 0; g < 10; g++) {
    for (let k = 0; k < 5; k++) { tick(40 * 60000); ver = ok(salvaP(PROPRIETARIO, PZ1, paziente(PZ1, 'Mario Rossi', { note: `g${g}k${k}` }), ver)).version; }
    tick(86400000);
  }
  const v = ok(chiama(PROPRIETARIO, 'paziente.versioni', { id: PZ1 }));
  const giorni = new Set(v.map((x) => x.aggiornato.slice(0, 10)));
  assert.ok(v.length >= 20 && v.length <= 20 + 11, 'versioni tenute: ' + v.length);
  assert.ok(giorni.size >= 10, 'giorni coperti: ' + giorni.size);
  assert.strictEqual(v[0].version, ver - 1);
});
prova('salvataggi a pochi minuti l\'uno dall\'altro: una versione sola, senza rileggere i file', () => {
  let ver = ok(chiama(PROPRIETARIO, 'paziente.leggi', { id: PZ1 })).version;
  const prima = ok(chiama(PROPRIETARIO, 'paziente.versioni', { id: PZ1 })).length;
  tick(3 * 3600000);
  for (let k = 0; k < 6; k++) { tick(90000); ver = ok(salvaP(PROPRIETARIO, PZ1, paziente(PZ1, 'Mario Rossi', { note: 'bozza ' + k }), ver)).version; }
  const v = ok(chiama(PROPRIETARIO, 'paziente.versioni', { id: PZ1 }));
  assert.ok(v.length <= prima + 2, 'sei salvataggi in nove minuti: al più due versioni in più (' + (v.length - prima) + ')');
  assert.strictEqual(apri(ok(chiama(PROPRIETARIO, 'paziente.versione', { id: PZ1, version: v[0].version })).busta, 'tice:paziente:' + PZ1).note, 'bozza 4', 'la più recente è l\'ultima bozza prima di quella attuale');
  // i file delle bozze sostituite non restano nel Drive
  const file = fs.readdirSync(path.join(dir, 'Pazienti', PZ1, 'versioni'));
  assert.strictEqual(file.length, v.length);
});
prova('dopo 60 giorni restano le ultime 20', () => {
  tick(90 * 86400000);
  let ver = ok(chiama(PROPRIETARIO, 'paziente.leggi', { id: PZ1 })).version;
  ver = ok(salvaP(PROPRIETARIO, PZ1, paziente(PZ1, 'Mario Rossi', { note: 'dopo tre mesi' }), ver)).version;
  const v = ok(chiama(PROPRIETARIO, 'paziente.versioni', { id: PZ1 }));
  assert.strictEqual(v.length, 20);
});

// --- Utenti e ruoli ----------------------------------------------------------
const TIR = 'tirocinante@gmail.com', PROF = 'elisa@centrotice.it', ADM2 = 'monica@centrotice.it';
console.log('\nRuoli');
prova('l\'admin assegna una tirocinante (solo PZ1, con scadenza) e una professionista', () => {
  ok(chiama(PROPRIETARIO, 'accessi.salva', {
    versioneBase: 0,
    accessi: { utenti: {
      [TIR]: { nome: 'Tiro', ruolo: 'tirocinante', pazienti: [PZ1], scadenza: '2027-02-28' },
      [PROF]: { nome: 'Eli', ruolo: 'professionista', pazienti: [] },
      [ADM2.toUpperCase()]: { nome: 'Moni', ruolo: 'admin', pazienti: '*' },
    } },
  }));
});
prova('la tirocinante vede solo il paziente assegnato', () => {
  const el = ok(chiama(TIR, 'pazienti.elenco'));
  assert.deepStrictEqual(el.map((p) => p.id), [PZ1]);
  ko(chiama(TIR, 'paziente.leggi', { id: PZ2 }), 'vietato');
  ko(chiama(TIR, 'paziente.versioni', { id: PZ2 }), 'vietato');
});
prova('la tirocinante registra le sedute sul paziente assegnato', () => {
  const v = ok(chiama(TIR, 'paziente.leggi', { id: PZ1 })).version;
  const r = ok(salvaP(TIR, PZ1, paziente(PZ1, 'Mario Rossi', { history: [{ id: 'sx_1', correct: 8, total: 10 }] }), v));
  assert.strictEqual(r.aggiornatoDa, TIR);
});
prova('...ma non su un altro, non crea pazienti e non archivia', () => {
  ko(salvaP(TIR, PZ2, paziente(PZ2, 'x'), 1), 'vietato');
  ko(chiama(TIR, 'paziente.crea', { id: String(Date.now() + 5), busta: busta({}), etichetta: busta({}) }), 'vietato');
  ko(chiama(TIR, 'paziente.archivia', { id: PZ1 }), 'vietato');
});
prova('la tirocinante non gestisce gli accessi ne\' pubblica materiali direttamente', () => {
  ko(chiama(TIR, 'accessi.leggi'), 'vietato');
  ko(chiama(TIR, 'materiali.pubblica', { set: { id: 'prova', items: [] }, versioneBase: 0 }), 'vietato');
  assert.deepStrictEqual(ok(chiama(TIR, 'materiali.mancanti', { hashes: [] })), []);
  ko(chiama(TIR, 'cifratura.imposta', { cifratura: CIFRATURA }), 'vietato');
});
prova('le email degli accessi sono normalizzate in minuscolo', () => {
  assert.strictEqual(ok(chiama(ADM2, 'io')).ruolo, 'admin');
});
prova('un admin non puo\' togliersi da solo il ruolo', () => {
  const a = ok(chiama(ADM2, 'accessi.leggi'));
  a.utenti[ADM2].ruolo = 'professionista';
  a.utenti[ADM2].aule = { principale: 'professionista' };
  ko(chiama(ADM2, 'accessi.salva', { accessi: a, versioneBase: a.version }), 'richiesta-non-valida');
});
prova('la professionista che crea un paziente se lo ritrova assegnato', () => {
  const PZ3 = String(Date.now() + 3);
  ok(chiama(PROF, 'paziente.crea', { id: PZ3, busta: busta({}), etichetta: busta({}) }));
  assert.deepStrictEqual(ok(chiama(PROF, 'pazienti.elenco')).map((p) => p.id), [PZ3]);
});

prova('più pazienti in una richiesta: nell\'ordine chiesto, solo quelli visibili', () => {
  const tutti = ok(chiama(PROPRIETARIO, 'pazienti.elenco')).map((p) => p.id);
  const r = ok(chiama(PROPRIETARIO, 'pazienti.leggi', { ids: tutti.slice().reverse().concat(['999999']) }));
  assert.deepStrictEqual(r.map((x) => x.id), tutti.slice().reverse());
  assert.ok(r.every((x) => x.busta && x.version));
  const prof = ok(chiama(PROF, 'pazienti.leggi', { ids: tutti }));
  assert.deepStrictEqual(prof.map((x) => x.id), ok(chiama(PROF, 'pazienti.elenco')).map((p) => p.id));
  ko(chiama(PROPRIETARIO, 'pazienti.leggi', { ids: ['../x'] }), 'richiesta-non-valida');
  ko(chiama(PROPRIETARIO, 'pazienti.leggi', { ids: Array(101).fill(PZ1) }), 'richiesta-non-valida');
});

console.log('\nArchiviazione e ricostruzione');
prova('un paziente archiviato resta nel Drive con le sue versioni', () => {
  const r = ok(chiama(PROPRIETARIO, 'paziente.archivia', { id: PZ2 }));
  assert.strictEqual(r.eliminato, true);
  assert.ok(ok(chiama(PROPRIETARIO, 'paziente.leggi', { id: PZ2 })).busta);
  ok(chiama(PROPRIETARIO, 'paziente.archivia', { id: PZ2, archiviato: false }));
});
prova('l\'elenco si ricostruisce dai file dei pazienti', () => {
  fs.unlinkSync(path.join(dir, 'Pazienti', '_elenco.json'));
  assert.strictEqual(ok(chiama(PROPRIETARIO, 'pazienti.elenco')).length, 3);
});

console.log('\nDispositivi e chiave consegnata');
// Il dispositivo della tirocinante crea una coppia RSA; l'admin gli consegna la chiave cifrata
const coppia = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
const PUB = coppia.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const DEV = 'dev' + crypto.randomBytes(8).toString('hex');
const consegna = (pub) => crypto.publicEncrypt({ key: crypto.createPublicKey({ key: Buffer.from(pub, 'base64'), format: 'der', type: 'spki' }), oaepHash: 'sha256' }, CHIAVE).toString('base64');
prova('la tirocinante registra il dispositivo: in attesa, senza chiave', () => {
  const r = ok(chiama(TIR, 'dispositivo.registra', { id: DEV, nome: 'Chrome · Android', pubblica: PUB }));
  assert.strictEqual(r.abilitato, false);
  assert.deepStrictEqual(ok(chiama(TIR, 'dispositivo.chiave', { id: DEV })).chiavi, {});
});
prova('solo un admin vede i dispositivi e consegna la chiave', () => {
  ko(chiama(TIR, 'dispositivi.elenco'), 'vietato');
  ko(chiama(TIR, 'dispositivi.abilita', { id: DEV, kid: 'k1', chiave: consegna(PUB), pubblica: PUB }), 'vietato');
  const el = ok(chiama(PROPRIETARIO, 'dispositivi.elenco'));
  const d = el.find((x) => x.id === DEV);
  assert.strictEqual(d.personaAbilitata, true);
  ok(chiama(PROPRIETARIO, 'dispositivi.abilita', { id: DEV, kid: 'k1', chiave: consegna(d.pubblica), pubblica: d.pubblica }));
});
prova('il dispositivo riceve la chiave e solo lui la apre', () => {
  const r = ok(chiama(TIR, 'dispositivo.chiave', { id: DEV }));
  const chiave = crypto.privateDecrypt({ key: coppia.privateKey, oaepHash: 'sha256' }, Buffer.from(r.chiavi.k1, 'base64'));
  assert.ok(chiave.equals(CHIAVE));
  // sul Drive c'e' solo la busta, non la chiave
  const disp = fs.readFileSync(path.join(dir, '_config', 'dispositivi.json'), 'utf8');
  assert.ok(!disp.includes(CHIAVE.toString('base64')));
});
prova('il dispositivo di un altro non si legge ne\' si usurpa', () => {
  ko(chiama(PROF, 'dispositivo.chiave', { id: DEV }), 'non-trovato');
  ko(chiama(PROF, 'dispositivo.registra', { id: DEV, nome: 'x', pubblica: PUB }), 'conflitto');
});
prova('con chiavi nuove il dispositivo torna in attesa', () => {
  const altra = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const DEV2 = 'dev' + crypto.randomBytes(8).toString('hex');
  ok(chiama(TIR, 'dispositivo.registra', { id: DEV2, nome: 'Safari · iPad', pubblica: PUB }));
  ok(chiama(PROPRIETARIO, 'dispositivi.abilita', { id: DEV2, kid: 'k1', chiave: consegna(PUB), pubblica: PUB }));
  assert.strictEqual(ok(chiama(TIR, 'dispositivo.registra', { id: DEV2, nome: 'Safari · iPad', pubblica: altra })).abilitato, false);
  ko(chiama(PROPRIETARIO, 'dispositivi.abilita', { id: DEV2, kid: 'k1', chiave: consegna(PUB), pubblica: PUB }), 'conflitto');
  ok(chiama(TIR, 'dispositivo.togli', { id: DEV2 }));
});

console.log('\nCambio della chiave');
const CHIAVE2 = crypto.randomBytes(32);
prova('senza dire quale chiave si sostituisce non si cambia', () => {
  const nuova = { kid: 'k2', kdf: CIFRATURA.kdf, verifica: busta({ tice: 'ok2' }) };
  ko(chiama(PROPRIETARIO, 'cifratura.imposta', { cifratura: nuova, sostituisci: true, kidAttuale: 'kX' }), 'conflitto');
  ko(chiama(PROF, 'cifratura.imposta', { cifratura: nuova, sostituisci: true, kidAttuale: 'k1' }), 'vietato');
});
prova('l\'admin cambia la chiave: la precedente resta descritta, le consegne si azzerano', () => {
  const nuova = { kid: 'k2', kdf: { nome: 'PBKDF2-SHA256', iterazioni: 600000, sale: crypto.randomBytes(16).toString('base64') }, verifica: busta({ tice: 'ok2' }) };
  const c = ok(chiama(PROPRIETARIO, 'cifratura.imposta', { cifratura: nuova, sostituisci: true, kidAttuale: 'k1' }));
  assert.strictEqual(c.kid, 'k2');
  assert.strictEqual(c.precedenti[0].kid, 'k1');
  assert.deepStrictEqual(ok(chiama(TIR, 'dispositivo.chiave', { id: DEV })).chiavi, {});
});
prova('dopo il cambio non si salva con la chiave vecchia', () => {
  const v = ok(chiama(PROPRIETARIO, 'paziente.leggi', { id: PZ1 })).version;
  ko(salvaP(PROPRIETARIO, PZ1, paziente(PZ1, 'Mario Rossi'), v), 'chiave-cambiata');
  const conK2 = (o, aad) => Object.assign(busta(o, aad), { kid: 'k2' });
  ok(chiama(PROPRIETARIO, 'paziente.salva', { id: PZ1, versioneBase: v, busta: conK2({ name: 'Mario Rossi' }, 'tice:paziente:' + PZ1), etichetta: conK2({ nome: 'Mario Rossi' }) }));
  ko(chiama(PROPRIETARIO, 'dispositivi.abilita', { id: DEV, kid: 'k1', chiave: consegna(PUB), pubblica: PUB }), 'chiave-cambiata');
  ok(chiama(PROPRIETARIO, 'dispositivi.abilita', { id: DEV, kid: 'k2', chiave: consegna(PUB), pubblica: PUB }));
});
prova('chi esce dall\'elenco perde anche i dispositivi', () => {
  const a = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
  const salvata = a.utenti[TIR];
  delete a.utenti[TIR];
  ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
  assert.ok(!ok(chiama(PROPRIETARIO, 'dispositivi.elenco')).some((x) => x.email === TIR));
  const b = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
  b.utenti[TIR] = salvata;
  ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: b, versioneBase: b.version }));
});

console.log('\nScadenza');
prova('dopo la scadenza la tirocinante non entra piu\'', () => {
  const salvato = adesso;
  adesso = new Date('2027-03-01T08:00:00Z');
  ko(chiama(TIR, 'io'), 'scaduto');
  adesso = salvato;
});
prova('alla scadenza la chiave si revoca dai suoi dispositivi; prolungando torna in attesa', () => {
  const DEV3 = 'dev' + crypto.randomBytes(8).toString('hex');
  ok(chiama(TIR, 'dispositivo.registra', { id: DEV3, nome: 'Chrome · Android', pubblica: PUB }));
  ok(chiama(PROPRIETARIO, 'dispositivi.abilita', { id: DEV3, kid: 'k2', chiave: consegna(PUB), pubblica: PUB }));
  const salvato = adesso;
  adesso = new Date('2027-03-01T08:00:00Z');
  // anche se non si ripresenta: il risveglio periodico la revoca
  assert.strictEqual(custode.revocaScaduti(), 1);
  assert.strictEqual(custode.revocaScaduti(), 0);
  ko(chiama(TIR, 'io'), 'scaduto');
  const d = ok(chiama(PROPRIETARIO, 'dispositivi.elenco')).find((x) => x.id === DEV3);
  assert.strictEqual(d.abilitato, false);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, '_config', 'dispositivi.json'), 'utf8')).dispositivi[DEV3].chiavi, {});
  // l'admin prolunga: la persona torna abilitata e il dispositivo aspetta una nuova consegna
  const a = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
  a.utenti[TIR].scadenza = '2027-06-30';
  ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
  const d2 = ok(chiama(PROPRIETARIO, 'dispositivi.elenco')).find((x) => x.id === DEV3);
  assert.strictEqual(d2.personaAbilitata, true);
  assert.strictEqual(d2.abilitato, false);
  assert.strictEqual(ok(chiama(PROPRIETARIO, 'io')).inAttesa >= 1, true);
  ok(chiama(TIR, 'dispositivo.togli', { id: DEV3 }));
  adesso = salvato;
});
prova('chi è scaduto e si ripresenta perde la chiave anche senza risveglio', () => {
  const DEV4 = 'dev' + crypto.randomBytes(8).toString('hex');
  ok(chiama(TIR, 'dispositivo.registra', { id: DEV4, nome: 'x', pubblica: PUB }));
  ok(chiama(PROPRIETARIO, 'dispositivi.abilita', { id: DEV4, kid: 'k2', chiave: consegna(PUB), pubblica: PUB }));
  const salvato = adesso;
  adesso = new Date('2027-08-01T08:00:00Z');
  ko(chiama(TIR, 'dispositivo.chiave', { id: DEV4 }), 'scaduto');
  assert.strictEqual(ok(chiama(PROPRIETARIO, 'dispositivi.elenco')).find((x) => x.id === DEV4).abilitato, false);
  adesso = salvato;
  ok(chiama(TIR, 'dispositivo.togli', { id: DEV4 }));
});
prova('un utente disattivato non entra', () => {
  const a = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
  a.utenti[PROF].attivo = false;
  ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
  ko(chiama(PROF, 'pazienti.elenco'), 'disattivato');
});

// --- Materiali -----------------------------------------------------------------
console.log('\nMateriali');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const H = sha256Hex(PNG);
const SET = { id: 'animali', name: 'Animali', category: 'Lessico', items: [{ label: 'gatto', url: 'img:' + H }] };
prova('un\'immagine con hash falso e\' rifiutata', () => {
  const falso = 'a'.repeat(64);
  ko(chiama(PROPRIETARIO, 'materiali.caricaImmagini', { immagini: { [falso]: 'data:image/png;base64,' + PNG } }), 'richiesta-non-valida');
});
prova('pubblicare un set con immagini non caricate: le elenca', () => {
  const r = chiama(PROPRIETARIO, 'materiali.pubblica', { set: SET, versioneBase: 0 });
  ko(r, 'immagini-mancanti');
  assert.deepStrictEqual(r.extra.mancanti, [H]);
});
prova('un set con l\'immagine dentro (non per riferimento) e\' rifiutato', () => {
  const s = JSON.parse(JSON.stringify(SET)); s.items[0].url = 'data:image/png;base64,' + PNG;
  ko(chiama(PROPRIETARIO, 'materiali.pubblica', { set: s, versioneBase: 0 }), 'richiesta-non-valida');
});
prova('...neanche annidata (varianti, maschere)', () => {
  const s = JSON.parse(JSON.stringify(SET)); s.items[0].variantUrls = { 1: 'data:image/png;base64,' + PNG };
  ko(chiama(PROPRIETARIO, 'materiali.pubblica', { set: s, versioneBase: 0 }), 'richiesta-non-valida');
});
prova('un SVG (puo\' contenere script) non e\' ammesso tra i materiali', () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
  const h = sha256Hex(svg);
  ko(chiama(PROPRIETARIO, 'materiali.caricaImmagini', { immagini: { [h]: 'data:image/svg+xml;base64,' + svg } }), 'richiesta-non-valida');
});
prova('caricamento, pubblicazione e scaricamento', () => {
  assert.deepStrictEqual(ok(chiama(PROPRIETARIO, 'materiali.mancanti', { hashes: [H] })), [H]);
  ok(chiama(PROPRIETARIO, 'materiali.caricaImmagini', { immagini: { [H]: 'data:image/png;base64,' + PNG } }));
  assert.deepStrictEqual(ok(chiama(PROPRIETARIO, 'materiali.mancanti', { hashes: [H] })), []);
  const voce = ok(chiama(PROPRIETARIO, 'materiali.pubblica', { set: SET, versioneBase: 0 }));
  assert.strictEqual(voce.versione, 1);
  const indice = ok(chiama(TIR, 'materiali.indice'));
  assert.strictEqual(indice.sets.animali.versione, 1);
  const img = ok(chiama(TIR, 'materiali.immagini', { hashes: [H] }));
  assert.strictEqual(img[H], 'data:image/png;base64,' + PNG);
});
prova('due modifiche concorrenti allo stesso set: la seconda va in conflitto', () => {
  ok(chiama(PROPRIETARIO, 'materiali.pubblica', { set: SET, versioneBase: 1 }));
  ko(chiama(ADM2, 'materiali.pubblica', { set: SET, versioneBase: 1 }), 'conflitto');
});
prova('proposte materiali: tirocinante invia, admin vede e approva, cronologia e ripristino funzionano', () => {
  const baseV = ok(chiama(PROPRIETARIO, 'materiali.indice')).sets.animali.versione;
  const setMod = JSON.parse(JSON.stringify(SET));
  setMod.items.push({ label: 'Gatto', url: 'img:' + H });
  // tirocinante può proporre ma non pubblicare diretto né approvare
  ko(chiama(TIR, 'materiali.pubblica', { set: setMod, versioneBase: baseV }), 'vietato');
  const prop = ok(chiama(TIR, 'materiali.proponi', { set: setMod, versioneBase: baseV, nota: 'Aggiunto Gatto' }));
  assert.strictEqual(prop.tipo, 'modifica');
  assert.strictEqual(prop.nItems, 2);
  assert.strictEqual(ok(chiama(TIR, 'materiali.proposte')).proposte.length, 1);
  assert.strictEqual(ok(chiama(ADM2, 'materiali.proposte')).proposte.length, 1);
  ko(chiama(TIR, 'materiali.approva', { id: prop.id }), 'vietato');
  // admin approva: nuova versione ufficiale + vecchia archiviata
  const pub = ok(chiama(ADM2, 'materiali.approva', { id: prop.id }));
  assert.strictEqual(pub.versione, baseV + 1);
  assert.strictEqual(pub.nItems, 2);
  assert.strictEqual(ok(chiama(ADM2, 'materiali.proposte')).proposte.length, 0);
  const vers = ok(chiama(ADM2, 'materiali.versioni', { id: 'animali' })).versioni;
  assert.ok(vers.some((x) => x.v === baseV && x.nItems === 1), 'versione precedente salvata in cronologia');
  // ripristino della versione precedente (e la versione sovrascritta resta in cronologia)
  const rip = ok(chiama(ADM2, 'materiali.ripristina', { id: 'animali', versione: baseV }));
  assert.strictEqual(rip.versione, baseV + 2);
  assert.strictEqual(rip.nItems, 1);
  const vers2 = ok(chiama(ADM2, 'materiali.versioni', { id: 'animali' })).versioni;
  assert.ok(vers2.some((x) => x.v === baseV + 1 && x.nItems === 2), 'anche la versione pre-ripristino e\' in cronologia');
  // tirocinante ritira la propria proposta
  const prop2 = ok(chiama(TIR, 'materiali.proponi', { set: setMod, versioneBase: rip.versione }));
  ok(chiama(TIR, 'materiali.rifiuta', { id: prop2.id }));
  assert.strictEqual(ok(chiama(ADM2, 'materiali.proposte')).proposte.length, 0);
});
prova('toggle approvaMateriali per persona: disattivabile su tirocinante, attivabile su professionista', () => {
  const PROF_MAT = 'profmat@centrotice.it';
  const acc0 = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
  const acc1 = JSON.parse(JSON.stringify(acc0));
  acc1.utenti[TIR].approvaMateriali = false;
  acc1.utenti[PROF_MAT] = { nome: 'ProfMat', ruolo: 'professionista', pazienti: '*', attivo: true, approvaMateriali: true };
  ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: acc1, versioneBase: acc0.version }));
  assert.strictEqual(ok(chiama(TIR, 'io')).permessi.pubblicaMateriali, true);
  assert.strictEqual(ok(chiama(PROF_MAT, 'io')).permessi.pubblicaMateriali, false);
  const baseV = ok(chiama(PROPRIETARIO, 'materiali.indice')).sets.animali.versione;
  ko(chiama(PROF_MAT, 'materiali.pubblica', { set: SET, versioneBase: baseV }), 'vietato');
  assert.strictEqual(ok(chiama(TIR, 'materiali.pubblica', { set: SET, versioneBase: baseV })).versione, baseV + 1);
  // ripristina stato iniziale per i test successivi
  const acc2 = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
  const acc3 = JSON.parse(JSON.stringify(acc2));
  delete acc3.utenti[TIR].approvaMateriali;
  delete acc3.utenti[PROF_MAT];
  ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: acc3, versioneBase: acc2.version }));
  assert.strictEqual(ok(chiama(TIR, 'io')).permessi.pubblicaMateriali, false);
});
prova('chiavi AI cifrate: solo admin salva, tutti gli abilitati leggono, busta in chiaro rifiutata', () => {
  assert.strictEqual(ok(chiama(TIR, 'chiaviAi.leggi')).busta, null);
  ko(chiama(TIR, 'chiaviAi.salva', { busta: busta({ gemini_api_key: 'segreta' }) }), 'vietato');
  ko(chiama(PROPRIETARIO, 'chiaviAi.salva', { busta: { gemini_api_key: 'in-chiaro' } }), 'richiesta-non-valida');
  const kidAtt = ok(chiama(PROPRIETARIO, 'io')).kid;
  const b = Object.assign({}, busta({ gemini_api_key: 'k1', pollinations_api_key: 'k2' }, 'tice:chiavi-ai'), { kid: kidAtt });
  const salvato = ok(chiama(PROPRIETARIO, 'chiaviAi.salva', { busta: b }));
  assert.strictEqual(salvato.version, 1);
  const lette = ok(chiama(TIR, 'chiaviAi.leggi'));
  assert.strictEqual(lette.version, 1);
  assert.deepStrictEqual(lette.busta, b);
});

console.log('\nReinvii (risposta persa per strada)');
prova('la stessa pubblicazione rimandata con lo stesso identificativo non va in conflitto', () => {
  const rid = 'r' + crypto.randomBytes(8).toString('hex');
  const base = ok(chiama(PROPRIETARIO, 'materiali.indice')).sets.animali.versione;
  const prima = custode.gestisci({ v: 1, token: 'dev:' + PROPRIETARIO, azione: 'materiali.pubblica', rid, dati: { set: SET, versioneBase: base } });
  const ancora = custode.gestisci({ v: 1, token: 'dev:' + PROPRIETARIO, azione: 'materiali.pubblica', rid, dati: { set: SET, versioneBase: base } });
  assert.ok(prima.ok && ancora.ok);
  assert.deepStrictEqual(ancora.dati, prima.dati);   // (`ms` e' il tempo di questa risposta: cambia)
  assert.strictEqual(ok(chiama(PROPRIETARIO, 'materiali.indice')).sets.animali.versione, base + 1, 'pubblicato una volta sola');
});
prova('...con un identificativo diverso invece si', () => {
  const base = ok(chiama(PROPRIETARIO, 'materiali.indice')).sets.animali.versione - 1;
  ko(custode.gestisci({ v: 1, token: 'dev:' + PROPRIETARIO, azione: 'materiali.pubblica', rid: 'altro-id-123', dati: { set: SET, versioneBase: base } }), 'conflitto');
});
prova('...e la risposta ricordata vale solo per chi l\'ha chiesta', () => {
  const rid = 'r' + crypto.randomBytes(8).toString('hex');
  const base = ok(chiama(PROPRIETARIO, 'materiali.indice')).sets.animali.versione;
  ok(custode.gestisci({ v: 1, token: 'dev:' + PROPRIETARIO, azione: 'materiali.pubblica', rid, dati: { set: SET, versioneBase: base } }));
  ko(custode.gestisci({ v: 1, token: 'dev:' + ADM2, azione: 'materiali.pubblica', rid, dati: { set: SET, versioneBase: base } }), 'conflitto');
});
prova('molte immagini da controllare: un solo elenco della cartella, stesso risultato', () => {
  const finti = [1, 2, 3, 4].map((i) => crypto.createHash('sha256').update('finto' + i).digest('hex'));
  assert.deepStrictEqual(ok(chiama(PROPRIETARIO, 'materiali.mancanti', { hashes: [H].concat(finti) })), finti);
  const img = ok(chiama(TIR, 'materiali.immagini', { hashes: finti.concat([H]) }));
  assert.deepStrictEqual(Object.keys(img), [H]);
});
prova('custode occupato: errore riconoscibile, l\'app riprova', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'custode-occ-'));
  const a = archivioSuDisco(d);
  a.conLock = () => { const e = new Error('occupato'); e.occupato = true; throw e; };
  const c = QT.creaCustode({ archivio: a, verificaToken: (t) => ({ email: t.slice(4), nome: 'x' }), proprietario: () => PROPRIETARIO, ora: () => adesso.toISOString(), sha256Hex });
  ko(c.gestisci({ v: 1, token: 'dev:' + PROPRIETARIO, azione: 'materiali.pubblica', dati: { set: SET, versioneBase: 0 } }), 'occupato');
  fs.rmSync(d, { recursive: true, force: true });
});

// --- dizionario delle modalità ------------------------------------------------
prova('modalità: all\'inizio il dizionario è vuoto e lo leggono tutti', () => {
  const d = ok(chiama(TIR, 'modalita.leggi'));
  assert.strictEqual(d.version, 0);
  assert.deepStrictEqual(d.sinonimi, {});
});
prova('modalità: chi importa aggiunge sinonimi e modalità nuove', () => {
  const d = ok(chiama(PROPRIETARIO, 'modalita.aggiorna', { sinonimi: { 'emulazione con lego': { modalita: 'imitazione', variante: 'Lego' } }, modalita: [{ id: 'c-sequenze-motorie', nome: 'Sequenze motorie', categoria: 'motricita' }] }));
  assert.strictEqual(d.version, 1);
  assert.strictEqual(d.sinonimi['emulazione con lego'].variante, 'Lego');
  assert.strictEqual(d.modalita[0].nome, 'Sequenze motorie');
});
prova('modalità: le aggiunte si sommano, non si cancellano a vicenda', () => {
  const d = ok(chiama(PROPRIETARIO, 'modalita.aggiorna', { sinonimi: { 'tact intensivo': { modalita: 'tact' } } }));
  assert.ok(d.sinonimi['emulazione con lego'] && d.sinonimi['tact intensivo']);
  const t = ok(chiama(PROPRIETARIO, 'modalita.aggiorna', { sinonimi: { 'tact intensivo': null } }));
  assert.ok(!t.sinonimi['tact intensivo'] && t.sinonimi['emulazione con lego']);
});
prova('modalità: le tirocinanti non modificano il dizionario', () => {
  ko(chiama(TIR, 'modalita.aggiorna', { sinonimi: { x: { modalita: 'tact' } } }), 'vietato');
});
prova('modalità: chiavi e identificativi strani sono rifiutati', () => {
  ko(chiama(PROPRIETARIO, 'modalita.aggiorna', { sinonimi: JSON.parse('{"__proto__":{"modalita":"tact"}}') }), 'richiesta-non-valida');
  ko(chiama(PROPRIETARIO, 'modalita.aggiorna', { modalita: [{ id: '../x', nome: 'x', categoria: 'altro' }] }), 'richiesta-non-valida');
  ko(chiama(PROPRIETARIO, 'modalita.aggiorna', { sinonimi: { tact: { modalita: 'Tact!' } } }), 'richiesta-non-valida');
});

// --- turni --------------------------------------------------------------------
// (a questo punto la chiave del centro è già stata cambiata: le buste usano quella attuale)
const bustaT = (o, aad) => Object.assign(busta(o, aad), { kid: ok(chiama(PROPRIETARIO, 'cifratura.leggi')).kid });
prova('turni: settimana vuota, poi salvata cifrata; la leggono anche le tirocinanti', () => {
  const v = ok(chiama(TIR, 'turni.leggi', { chiave: '2026-10-05' }));
  assert.deepStrictEqual([v.version, v.busta], [0, null]);
  const b = bustaT({ voci: [{ id: 't1', pid: PZ1, giorno: '2026-10-06', ora: '09:00', durata: 60, persone: ['p1'] }] }, 'tice:turni:2026-10-05');
  const r = ok(chiama(PROPRIETARIO, 'turni.salva', { chiave: '2026-10-05', busta: b, versioneBase: 0 }));
  assert.strictEqual(r.version, 1);
  const l = ok(chiama(TIR, 'turni.leggi', { chiave: '2026-10-05' }));
  assert.strictEqual(apri(l.busta, 'tice:turni:2026-10-05').voci[0].ora, '09:00');
  assert.ok(!fs.readFileSync(path.join(dir, 'Turni', '2026-10-05.json'), 'utf8').includes('09:00'), 'su Drive solo la busta');
});
prova('turni: due modifiche insieme → conflitto, non si perde niente', () => {
  const b = bustaT({ voci: [] }, 'tice:turni:2026-10-05');
  const r = chiama(PROPRIETARIO, 'turni.salva', { chiave: '2026-10-05', busta: b, versioneBase: 0 });
  ko(r, 'conflitto');
  assert.ok(r.extra && r.extra.attuale && r.extra.attuale.version === 1);
  ko(chiama(PROPRIETARIO, 'turni.salva', { chiave: '2026-10-05', busta: busta({ voci: [] }), versioneBase: 1 }), 'chiave-cambiata');
});
prova('turni: le tirocinanti non li cambiano; chiavi strane rifiutate', () => {
  ko(chiama(TIR, 'turni.salva', { chiave: 'persone', busta: busta({ persone: [] }), versioneBase: 0 }), 'vietato');
  ko(chiama(PROPRIETARIO, 'turni.leggi', { chiave: '../accessi' }), 'richiesta-non-valida');
});

console.log('\nBambini non dell\'aula');
const bk = (o, aad) => Object.assign(busta(o, aad), { kid: ok(chiama(PROPRIETARIO, 'io')).kid });
const PRIV = id('pz'), PROF2 = 'giulia@centrotice.it', ADM3 = 'anna@centrotice.it';
prova('(due persone nuove: una professionista e un\'admin)', () => {
  const a = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
  a.utenti[PROF2] = { nome: 'Giulia', ruolo: 'professionista', pazienti: [] };
  a.utenti[ADM3] = { nome: 'Anna', ruolo: 'admin', pazienti: '*' };
  ok(chiama(PROPRIETARIO, 'accessi.salva', { versioneBase: a.version, accessi: { utenti: a.utenti } }));
});
prova('una professionista crea un bambino riservato: lo vede solo lei', () => {
  ok(chiama(PROF2, 'paziente.crea', { id: PRIV, busta: bk({ id: PRIV }), etichetta: bk({ nome: 'Privato' }), riservato: true }));
  assert.ok(ok(chiama(PROF2, 'pazienti.elenco')).some((p) => p.id === PRIV && p.riservato));
  assert.ok(!ok(chiama(PROPRIETARIO, 'pazienti.elenco')).some((p) => p.id === PRIV), 'il proprietario non deve vederlo');
  assert.ok(!ok(chiama(ADM3, 'pazienti.elenco')).some((p) => p.id === PRIV), 'gli admin non devono vederlo');
  ko(chiama(PROPRIETARIO, 'paziente.leggi', { id: PRIV }), 'vietato');
  assert.strictEqual(ok(chiama(ADM3, 'pazienti.leggi', { ids: [PRIV] })).length, 0);
  ko(chiama(ADM3, 'paziente.salva', { id: PRIV, busta: bk({}), versioneBase: 1 }), 'vietato');
  ko(chiama(ADM3, 'paziente.archivia', { id: PRIV }), 'vietato');
});
prova('lo condivide con un\'admin: ora la vede, gli altri ancora no', () => {
  ok(chiama(PROF2, 'paziente.condivisione', { id: PRIV, riservato: true, condivisi: [ADM3] }));
  assert.ok(ok(chiama(ADM3, 'pazienti.elenco')).some((p) => p.id === PRIV));
  assert.ok(!ok(chiama(PROPRIETARIO, 'pazienti.elenco')).some((p) => p.id === PRIV));
  ok(chiama(ADM3, 'paziente.salva', { id: PRIV, busta: bk({ id: PRIV, v: 2 }), versioneBase: 1 }));
  const v = ok(chiama(PROF2, 'pazienti.elenco')).find((p) => p.id === PRIV);
  assert.ok(v.riservato && v.condivisi.includes(ADM3), 'resta riservato dopo il salvataggio');
});
prova('solo chi l\'ha creato cambia la condivisione di un riservato', () => {
  ko(chiama(ADM3, 'paziente.condivisione', { id: PRIV, riservato: false }), 'vietato');
});
prova('reso dell\'aula, lo vedono di nuovo gli admin', () => {
  ok(chiama(PROF2, 'paziente.condivisione', { id: PRIV, riservato: false }));
  assert.ok(ok(chiama(PROPRIETARIO, 'pazienti.elenco')).some((p) => p.id === PRIV && !p.riservato));
});
prova('un admin che lo vede può renderlo riservato e resta fra chi lo vede', () => {
  ok(chiama(PROPRIETARIO, 'paziente.condivisione', { id: PRIV, riservato: true, condivisi: [] }));
  assert.ok(ok(chiama(PROPRIETARIO, 'pazienti.elenco')).some((p) => p.id === PRIV));
  assert.ok(ok(chiama(PROF2, 'pazienti.elenco')).some((p) => p.id === PRIV), 'chi l\'ha creato lo vede sempre');
  assert.ok(!ok(chiama(ADM3, 'pazienti.elenco')).some((p) => p.id === PRIV));
});
prova('le persone del centro le vede chiunque, senza ruoli', () => {
  const l = ok(chiama(TIR, 'persone.elenco'));
  assert.ok(l.some((x) => x.email === PROF2) && l.every((x) => !x.ruolo));
});


console.log('\nAule');
{
  const ADM_A = 'admin.a@centrotice.it', ADM_B = 'admin.b@centrotice.it', PROF_B = 'prof.b@centrotice.it', TIR_AB = 'tiro.ab@centrotice.it';
  const PZA = id('pza'), PZB = id('pzb');
  let acc;
  prova('il proprietario crea due aule e assegna le persone', () => {
    acc = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    acc.aule = Object.assign({}, acc.aule, { 'aula-a': { nome: 'Aula A' }, 'aula-b': { nome: 'Aula B' } });
    acc.utenti[ADM_A] = { nome: 'Admin A', aule: { 'aula-a': 'admin' }, pazienti: [] };
    acc.utenti[ADM_B] = { nome: 'Admin B', aule: { 'aula-b': 'admin' }, pazienti: [] };
    acc.utenti[PROF_B] = { nome: 'Prof B', aule: { 'aula-b': 'professionista' }, pazienti: [] };
    acc.utenti[TIR_AB] = { nome: 'Tiro', aule: { 'aula-a': 'tirocinante', 'aula-b': 'tirocinante' }, pazienti: [] };
    acc = ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: acc, versioneBase: acc.version }));
    assert.strictEqual(acc.utenti[ADM_A].ruolo, 'admin');
  });
  prova('un admin crea bambini solo nelle sue aule', () => {
    ok(chiama(ADM_A, 'paziente.crea', { id: PZA, aula: 'aula-a', busta: bk({ n: 'a' }), etichetta: bk({}) }));
    ko(chiama(ADM_A, 'paziente.crea', { id: id('x'), aula: 'aula-b', busta: bk({}), etichetta: bk({}) }), 'vietato');
    ok(chiama(ADM_B, 'paziente.crea', { id: PZB, aula: 'aula-b', busta: bk({ n: 'b' }), etichetta: bk({}) }));
  });
  prova('gli admin non vedono né leggono i bambini delle altre aule', () => {
    const ea = ok(chiama(ADM_A, 'pazienti.elenco')).map((x) => x.id), eb = ok(chiama(ADM_B, 'pazienti.elenco')).map((x) => x.id);
    assert.ok(ea.includes(PZA) && !ea.includes(PZB) && eb.includes(PZB) && !eb.includes(PZA));
    ko(chiama(ADM_A, 'paziente.leggi', { id: PZB }), 'vietato');
    assert.strictEqual(ok(chiama(ADM_A, 'pazienti.leggi', { ids: [PZA, PZB] })).length, 1);
    ko(chiama(ADM_A, 'paziente.salva', { id: PZB, busta: bk({}), versioneBase: 1 }), 'vietato');
    ko(chiama(ADM_A, 'paziente.archivia', { id: PZB }), 'vietato');
    ko(chiama(ADM_A, 'paziente.versioni', { id: PZB }), 'vietato');
  });
  prova('i bambini di prima restano nell\'aula di partenza: gli admin delle aule nuove non li vedono', () => {
    const ea = ok(chiama(ADM_A, 'pazienti.elenco'));
    assert.ok(ea.every((x) => x.aula === 'aula-a'));
    assert.ok(ok(chiama(PROPRIETARIO, 'pazienti.elenco')).some((x) => x.aula === 'principale'));
  });
  prova('chi è in due aule vede i bambini di entrambe, con il ruolo di ciascuna', () => {
    const io = ok(chiama(TIR_AB, 'io'));
    assert.deepStrictEqual(Object.keys(io.aule).sort(), ['aula-a', 'aula-b']);
    ko(chiama(TIR_AB, 'paziente.crea', { id: id('x'), aula: 'aula-a', busta: bk({}), etichetta: bk({}) }), 'vietato');
  });
  prova('gli accessi: un admin vede solo le persone delle sue aule e solo quelle aule', () => {
    const a = ok(chiama(ADM_A, 'accessi.leggi'));
    assert.deepStrictEqual(Object.keys(a.aule), ['aula-a']);
    assert.ok(a.utenti[ADM_A] && a.utenti[TIR_AB] && !a.utenti[ADM_B] && !a.utenti[PROF_B] && !a.utenti[PROPRIETARIO]);
    assert.deepStrictEqual(a.utenti[TIR_AB].aule, { 'aula-a': 'tirocinante' });
    assert.ok(a.utenti[TIR_AB].altreAule);
  });
  prova('un admin cambia solo le sue aule: il resto resta com\'era', () => {
    const a = ok(chiama(ADM_A, 'accessi.leggi'));
    a.utenti[TIR_AB].aule = { 'aula-a': 'professionista' };
    a.utenti[TIR_AB].attivo = false;   // la persona è anche nell'aula B: non la può disattivare
    a.utenti['nuova.a@centrotice.it'] = { nome: 'Nuova', aule: { 'aula-a': 'tirocinante' }, pazienti: [PZA, PZB] };
    ok(chiama(ADM_A, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    const t = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    assert.deepStrictEqual(t.utenti[TIR_AB].aule, { 'aula-a': 'professionista', 'aula-b': 'tirocinante' });
    assert.strictEqual(t.utenti[TIR_AB].attivo, true);
    assert.deepStrictEqual(t.utenti['nuova.a@centrotice.it'].pazienti, [PZA], 'i bambini delle altre aule non si assegnano');
    assert.ok(t.utenti[ADM_B] && t.utenti[PROF_B], 'le persone delle altre aule restano');
    assert.ok(t.aule['aula-b'], 'le aule le cambia solo il proprietario');
  });
  prova('un admin non può prendersi persone di altre aule né metterle nella propria', () => {
    const a = ok(chiama(ADM_A, 'accessi.leggi'));
    a.utenti[PROF_B] = { nome: 'Prof B', aule: { 'aula-a': 'admin' }, pazienti: [] };
    ok(chiama(ADM_A, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    const t = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    assert.deepStrictEqual(t.utenti[PROF_B].aule, { 'aula-b': 'professionista' });
  });
  prova('un admin non può dare a qualcuno un\'aula che non amministra', () => {
    const a = ok(chiama(ADM_A, 'accessi.leggi'));
    a.aule['aula-b'] = { nome: 'Aula B' };
    a.utenti['altra@centrotice.it'] = { nome: 'Altra', aule: { 'aula-b': 'admin' }, pazienti: [] };
    ko(chiama(ADM_A, 'accessi.salva', { accessi: a, versioneBase: a.version }), 'vietato');
  });
  prova('dispositivi: un admin vede e abilita solo quelli delle persone delle sue aule', () => {
    ok(chiama(PROF_B, 'dispositivo.registra', { id: 'disppropb01', pubblica: 'QUJD', nome: 'Tablet B' }));
    assert.ok(!ok(chiama(ADM_A, 'dispositivi.elenco')).some((x) => x.id === 'disppropb01'));
    assert.ok(ok(chiama(ADM_B, 'dispositivi.elenco')).some((x) => x.id === 'disppropb01'));
    ko(chiama(ADM_A, 'dispositivi.abilita', { id: 'disppropb01', kid: ok(chiama(PROPRIETARIO, 'io')).kid, chiave: 'QUJD', pubblica: 'QUJD' }), 'non-trovato');
    ko(chiama(ADM_A, 'dispositivo.togli', { id: 'disppropb01' }), 'vietato');
  });
  prova('persone e turni: solo della propria aula', () => {
    const pa = ok(chiama(ADM_A, 'persone.elenco')).map((x) => x.email);
    assert.ok(!pa.includes(ADM_B) && !pa.includes(PROF_B));
    ok(chiama(ADM_B, 'turni.salva', { aula: 'aula-b', chiave: 'modello', busta: bk({}), versioneBase: 0 }));
    ko(chiama(ADM_A, 'turni.leggi', { aula: 'aula-b', chiave: 'modello' }), 'vietato');
    assert.strictEqual(ok(chiama(ADM_A, 'turni.leggi', { aula: 'aula-a', chiave: 'modello' })).version, 0);
  });
  prova('condividere un riservato solo con persone della stessa aula', () => {
    ko(chiama(ADM_A, 'paziente.condivisione', { id: PZA, riservato: true, condivisi: [PROF_B] }), 'vietato');
  });
  prova('spostare un bambino di aula: solo chi le amministra entrambe', () => {
    ko(chiama(ADM_A, 'paziente.aula', { id: PZA, aula: 'aula-b' }), 'vietato');
    const v = ok(chiama(PROPRIETARIO, 'paziente.aula', { id: PZA, aula: 'aula-b' }));
    assert.strictEqual(v.aula, 'aula-b');
    assert.ok(!ok(chiama(ADM_A, 'pazienti.elenco')).some((x) => x.id === PZA));
    assert.ok(ok(chiama(ADM_B, 'pazienti.elenco')).some((x) => x.id === PZA));
  });
  prova('un\'aula con bambini non si toglie; le aule le crea solo il proprietario', () => {
    const t = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    delete t.aule['aula-b'];
    Object.keys(t.utenti).forEach((e) => { if (t.utenti[e].aule) delete t.utenti[e].aule['aula-b']; if (t.utenti[e].aule && !Object.keys(t.utenti[e].aule).length) delete t.utenti[e]; });
    ko(chiama(PROPRIETARIO, 'accessi.salva', { accessi: t, versioneBase: t.version }), 'richiesta-non-valida');
    ko(chiama(ADM_A, 'manutenzione.ricostruisci'), 'vietato');
  });
}


console.log('\nEtichette delle note');
prova('si aggiungono, si rinominano e si nascondono; le tirocinanti non le cambiano', () => {
  let d = ok(chiama(PROPRIETARIO, 'modalita.aggiorna', { etichette: [{ id: 'famiglia', nome: 'Famiglia', colore: '#2a4d8f' }, { id: 'scuola', nome: 'Scuola' }] }));
  assert.strictEqual(d.etichette.length, 2);
  d = ok(chiama(PROPRIETARIO, 'modalita.aggiorna', { etichette: [{ id: 'scuola', nome: 'Scuola e insegnanti', nascosta: true }] }));
  assert.ok(d.etichette.length === 2 && d.etichette[1].nascosta && d.etichette[1].nome === 'Scuola e insegnanti');
  ko(chiama(PROPRIETARIO, 'modalita.aggiorna', { etichette: [{ id: 'x', nome: 'X', colore: 'rosso' }] }), 'richiesta-non-valida');
  assert.ok(ok(chiama(PROPRIETARIO, 'io')).funzioni.includes('etichette'));
});


console.log('\nSincronizzazione in una richiesta');
prova('profilo ed elenco insieme; con la stessa impronta l\'elenco non torna', () => {
  const a = ok(chiama(PROPRIETARIO, 'sincronizza.stato', {}));
  assert.ok(a.io.email === PROPRIETARIO && Array.isArray(a.elenco) && a.elenco.length && a.impronta);
  const b2 = ok(chiama(PROPRIETARIO, 'sincronizza.stato', { impronta: a.impronta }));
  assert.ok(b2.elenco === null && b2.impronta === a.impronta);
  const pid = a.elenco.find((x) => !x.eliminato && !x.riservato).id;
  const r = ok(chiama(PROPRIETARIO, 'paziente.leggi', { id: pid }));
  ok(chiama(PROPRIETARIO, 'paziente.salva', { id: pid, busta: bk({ x: 1 }), versioneBase: r.version }));
  const c = ok(chiama(PROPRIETARIO, 'sincronizza.stato', { impronta: a.impronta }));
  assert.ok(Array.isArray(c.elenco) && c.impronta !== a.impronta, 'dopo un salvataggio l\'impronta cambia');
});
prova('l\'elenco dello stato rispetta le aule e le assegnazioni', () => {
  const t = ok(chiama(TIR, 'sincronizza.stato', {}));
  const e = ok(chiama(TIR, 'pazienti.elenco'));
  assert.deepStrictEqual(t.elenco.map((x) => x.id).sort(), e.map((x) => x.id).sort());
});

console.log('\nCorsia rapida dello stato (cache)');
{
  const cv = cacheInMemoria();
  const V = nuovoCustode(cv);
  const cc = (email, azione, dati) => V.custode.gestisci({ v: 1, token: 'dev:' + email, azione, dati });
  const ADMV = 'admin.v@centrotice.it', PROFV = 'prof.v@centrotice.it', TIRV = 'tir.v@centrotice.it', SCADV = 'scade.v@centrotice.it';
  const PV = String(Date.now() + 77);
  const bustaV1 = (o) => busta(o, 'tice:paziente:' + PV);
  const stato = (email, imp) => ok(cc(email, 'sincronizza.stato', imp === undefined ? {} : { impronta: imp }));
  // una chiamata di stato «a riposo»: quante letture di file fa?
  const lettureDi = (f) => { const l0 = conteggio.letture; const r = f(); return { r, letture: conteggio.letture - l0 }; };
  let imp0;
  const giorno = (n) => new Date(adesso.getTime() + n * 86400000).toISOString().slice(0, 10);

  prova('preparazione: chiave, persone, un bambino', () => {
    ok(cc(PROPRIETARIO, 'cifratura.imposta', { cifratura: CIFRATURA }));
    ok(cc(PROPRIETARIO, 'accessi.salva', { versioneBase: 0, accessi: { utenti: {
      [ADMV]: { nome: 'Admin V', ruolo: 'admin', pazienti: '*' },
      [PROFV]: { nome: 'Prof V', ruolo: 'professionista', pazienti: '*' },
      [TIRV]: { nome: 'Tir V', ruolo: 'tirocinante', pazienti: [] },
      [SCADV]: { nome: 'Scade V', ruolo: 'professionista', pazienti: '*', scadenza: giorno(1) },
    } } }));
    ok(cc(PROPRIETARIO, 'paziente.crea', { id: PV, busta: bustaV1(paziente(PV, 'Anna V')), etichetta: busta({ nome: 'Anna V' }, 'tice:etichetta:' + PV) }));
  });
  prova('la prima chiamata legge i file e riempie la cache; la seconda, a riposo, non ne apre nemmeno uno', () => {
    const a = lettureDi(() => stato(PROFV));
    assert.ok(a.letture > 0 && Array.isArray(a.r.elenco) && a.r.elenco.length === 1);
    imp0 = a.r.impronta;
    const b = lettureDi(() => stato(PROFV, imp0));
    assert.strictEqual(b.letture, 0, 'letture di file con la cache calda: ' + b.letture);
    assert.ok(b.r.elenco === null && b.r.impronta === imp0 && b.r.io.email === PROFV && b.r.io.ruolo === 'professionista');
  });
  prova('la risposta dalla cache e\' identica a quella dai file (profilo compreso)', () => {
    const veloce = stato(PROFV, imp0);
    cv.svuota();
    const lenta = stato(PROFV, imp0);
    assert.strictEqual(JSON.stringify(veloce), JSON.stringify(lenta));   // com'e' sul filo
    for (const e of [ADMV, TIRV, PROPRIETARIO]) {
      const x = stato(e); const y = stato(e, x.impronta), z = lettureDi(() => stato(e, x.impronta));
      assert.strictEqual(JSON.stringify(y), JSON.stringify(z.r)); assert.strictEqual(z.letture, 0, e);
    }
  });
  prova('senza impronta (o con quella sbagliata) l\'elenco arriva sempre', () => {
    assert.ok(Array.isArray(stato(PROFV).elenco));
    assert.ok(Array.isArray(stato(PROFV, 'vecchia').elenco));
    assert.ok(Array.isArray(stato(PROFV, '').elenco));
  });
  prova('chi non e\' autenticato o non e\' abilitato non ottiene niente, nemmeno con la cache calda', () => {
    ko(V.custode.gestisci({ v: 1, token: '', azione: 'sincronizza.stato', dati: { impronta: imp0 } }), 'non-autenticato');
    ko(cc('estraneo@gmail.com', 'sincronizza.stato', { impronta: imp0 }), 'non-autorizzato');
  });
  prova('un salvataggio cambia l\'impronta per tutti: mai «niente di nuovo» se c\'e\' qualcosa', () => {
    const r = ok(cc(PROFV, 'paziente.leggi', { id: PV }));
    ok(cc(PROFV, 'paziente.salva', { id: PV, versioneBase: r.version, busta: bustaV1(paziente(PV, 'Anna V', { note: 'x' })) }));
    for (const e of [PROFV, ADMV]) {
      const x = stato(e, imp0);
      assert.ok(Array.isArray(x.elenco) && x.impronta !== imp0, e + ': dopo un salvataggio l\'elenco deve arrivare');
    }
    imp0 = stato(PROFV).impronta;
    assert.strictEqual(lettureDi(() => stato(PROFV, imp0)).letture, 0, 'poi torna rapido');
  });
  prova('archiviazione, riservato e cambio aula arrivano subito', () => {
    ok(cc(ADMV, 'paziente.archivia', { id: PV }));
    let x = stato(ADMV, imp0); assert.notStrictEqual(x.impronta, imp0);
    assert.ok(x.elenco.find((p) => p.id === PV).eliminato);
    ok(cc(ADMV, 'paziente.archivia', { id: PV, archiviato: false }));
    imp0 = stato(PROFV).impronta;
    stato(PROFV, imp0);
    ok(cc(PROPRIETARIO, 'paziente.condivisione', { id: PV, riservato: true, condivisi: [] }));
    x = stato(ADMV, imp0); assert.ok(Array.isArray(x.elenco) && x.impronta !== imp0);
    // l'admin non e' il creatore: il riservato sparisce dal suo elenco subito
    assert.ok(!stato(ADMV).elenco.some((p) => p.id === PV));
    ok(cc(PROPRIETARIO, 'paziente.condivisione', { id: PV, riservato: false }));
    imp0 = stato(PROFV).impronta;
  });
  prova('un cambio di accessi (ruolo, aule) si vede subito nel profilo, anche con l\'impronta uguale', () => {
    const pr = stato(PROFV, imp0);
    assert.strictEqual(pr.io.ruolo, 'professionista');
    const t0 = stato(TIRV); stato(TIRV, t0.impronta);
    const a = ok(cc(PROPRIETARIO, 'accessi.leggi'));
    a.utenti[PROFV].ruolo = 'tirocinante'; a.utenti[PROFV].aule = { principale: 'tirocinante' };
    ok(cc(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    const dopo = stato(PROFV, imp0);
    assert.strictEqual(dopo.io.ruolo, 'tirocinante', 'il ruolo cambiato deve arrivare nella risposta rapida');
    assert.strictEqual(dopo.io.permessi.registraSedute === undefined ? 'x' : dopo.io.permessi.gestisciAccessi, false);
    // e anche chi non e' stato toccato riparte dai file una volta, poi di nuovo rapido
    assert.strictEqual(stato(TIRV, t0.impronta).io.ruolo, 'tirocinante');
    const r = lettureDi(() => stato(TIRV, t0.impronta));
    assert.strictEqual(r.letture, 0);
    // ripristino del ruolo
    const b = ok(cc(PROPRIETARIO, 'accessi.leggi'));
    b.utenti[PROFV].ruolo = 'professionista'; b.utenti[PROFV].aule = { principale: 'professionista' };
    ok(cc(PROPRIETARIO, 'accessi.salva', { accessi: b, versioneBase: b.version }));
    assert.strictEqual(stato(PROFV, imp0).io.ruolo, 'professionista');
  });
  prova('disattivare una persona la chiude fuori subito, anche con la cache calda', () => {
    stato(PROFV); stato(PROFV, stato(PROFV).impronta);
    const imp = stato(PROFV).impronta;
    assert.strictEqual(lettureDi(() => stato(PROFV, imp)).letture, 0);
    const a = ok(cc(PROPRIETARIO, 'accessi.leggi'));
    a.utenti[PROFV].attivo = false;
    ok(cc(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    ko(cc(PROFV, 'sincronizza.stato', { impronta: imp }), 'disattivato');
    ko(cc(PROFV, 'sincronizza.stato', { impronta: imp }), 'disattivato');
    const b = ok(cc(PROPRIETARIO, 'accessi.leggi'));
    b.utenti[PROFV].attivo = true;
    ok(cc(PROPRIETARIO, 'accessi.salva', { accessi: b, versioneBase: b.version }));
    assert.strictEqual(stato(PROFV, imp).io.email, PROFV);
  });
  prova('togliere una persona dall\'elenco la chiude fuori subito', () => {
    const imp = stato(TIRV).impronta; stato(TIRV, imp);
    assert.strictEqual(lettureDi(() => stato(TIRV, imp)).letture, 0);
    const a = ok(cc(PROPRIETARIO, 'accessi.leggi'));
    const salva = JSON.parse(JSON.stringify(a.utenti[TIRV]));
    delete a.utenti[TIRV];
    ok(cc(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    ko(cc(TIRV, 'sincronizza.stato', { impronta: imp }), 'non-autorizzato');
    const b = ok(cc(PROPRIETARIO, 'accessi.leggi'));
    b.utenti[TIRV] = salva;
    ok(cc(PROPRIETARIO, 'accessi.salva', { accessi: b, versioneBase: b.version }));
  });
  prova('la scadenza a tempo vale anche con la cache calda: il giorno dopo si e\' fuori', () => {
    const imp = stato(SCADV).impronta; stato(SCADV, imp);
    assert.strictEqual(lettureDi(() => stato(SCADV, imp)).letture, 0, 'prima della scadenza e\' rapido');
    const salvato = adesso;
    adesso = new Date(giorno(1) + 'T23:00:00Z');
    assert.strictEqual(stato(SCADV, imp).io.email, SCADV, 'l\'ultimo giorno e\' ancora dentro');
    adesso = new Date(giorno(2) + 'T00:30:00Z');
    ko(cc(SCADV, 'sincronizza.stato', { impronta: imp }), 'scaduto');
    adesso = salvato;
  });
  prova('la richiesta di chiave di un dispositivo arriva agli admin (inAttesa) e si spegne alla consegna', () => {
    const DV = 'dev' + crypto.randomBytes(8).toString('hex');
    const imp = stato(ADMV).impronta;
    assert.strictEqual(stato(ADMV, imp).io.inAttesa, 0);
    assert.strictEqual(lettureDi(() => stato(ADMV, imp)).letture, 0);
    ok(cc(PROFV, 'dispositivo.registra', { id: DV, nome: 'Chrome', pubblica: PUB }));
    assert.strictEqual(stato(ADMV, imp).io.inAttesa, 1, 'la richiesta deve comparire subito');
    assert.strictEqual(lettureDi(() => stato(ADMV, imp)).r.io.inAttesa, 1);
    ok(cc(ADMV, 'dispositivi.abilita', { id: DV, kid: 'k1', chiave: consegna(PUB), pubblica: PUB }));
    assert.strictEqual(stato(ADMV, imp).io.inAttesa, 0, 'consegnata: non e\' piu\' in attesa');
    ok(cc(PROFV, 'dispositivo.togli', { id: DV }));
  });
  prova('la sola data dell\'ultimo accesso di un dispositivo non svuota la cache', () => {
    const DV = 'dev' + crypto.randomBytes(8).toString('hex');
    ok(cc(PROFV, 'dispositivo.registra', { id: DV, nome: 'Chrome', pubblica: PUB }));
    ok(cc(ADMV, 'dispositivi.abilita', { id: DV, kid: 'k1', chiave: consegna(PUB), pubblica: PUB }));
    const imp = stato(ADMV).impronta; stato(ADMV, imp);
    assert.strictEqual(lettureDi(() => stato(ADMV, imp)).letture, 0);
    tick(2 * 3600 * 1000);
    ok(cc(PROFV, 'dispositivo.chiave', { id: DV }));
    assert.strictEqual(lettureDi(() => stato(ADMV, imp)).letture, 0, 'resta rapido');
    ok(cc(PROFV, 'dispositivo.togli', { id: DV }));
  });
  prova('un cambio della chiave del centro arriva subito (kid)', () => {
    const imp = stato(ADMV).impronta; stato(ADMV, imp);
    const nuova = { kid: 'k2', kdf: CIFRATURA.kdf, verifica: busta({ tice: 'ok2' }) };
    ok(cc(PROPRIETARIO, 'cifratura.imposta', { cifratura: nuova, sostituisci: true, kidAttuale: 'k1' }));
    assert.strictEqual(stato(ADMV, imp).io.kid, 'k2');
    // si rimette com'era per gli altri test (nuovo custode: questo e' a se')
  });
  prova('la revoca delle chiavi per scadenza (risveglio) rinnova la revisione', () => {
    const imp = stato(PROFV).impronta; stato(PROFV, imp);
    assert.strictEqual(V.custode.revocaScaduti(), 0);
    assert.strictEqual(lettureDi(() => stato(PROFV, imp)).letture, 0, 'senza revoche la cache resta');
  });
  prova('cache vuota o scaduta: si ricostruisce dai file e torna rapido', () => {
    const imp = stato(PROFV).impronta;
    cv.svuota();
    const a = lettureDi(() => stato(PROFV, imp));
    assert.ok(a.letture > 0, 'prima: dai file');
    assert.strictEqual(a.r.elenco, null);
    assert.strictEqual(lettureDi(() => stato(PROFV, imp)).letture, 0, 'poi: dalla cache');
    // solo la revisione persa (scaduta): tutte le risposte in cache non valgono piu'
    cv.remove(QT.CHIAVE_STATO_REV);
    assert.ok(lettureDi(() => stato(PROFV, imp)).letture > 0);
    assert.strictEqual(lettureDi(() => stato(PROFV, imp)).letture, 0);
  });
  prova('una scrittura interrotta (revisione «w» rimasta) non da mai risposte dalla cache, e si ripara', () => {
    const imp = stato(PROFV).impronta; stato(PROFV, imp);
    cv.put(QT.CHIAVE_STATO_REV, 'w', 600);
    assert.ok(lettureDi(() => stato(PROFV, imp)).letture > 0, 'con «w» si legge dai file');
    assert.notStrictEqual(cv.get(QT.CHIAVE_STATO_REV), 'w', 'la revisione si e\' rinnovata');
    stato(PROFV, imp);
    assert.strictEqual(lettureDi(() => stato(PROFV, imp)).letture, 0);
  });
  prova('una cache che dà errore non rompe niente (si risponde dai file)', () => {
    const rotta = { get() { throw new Error('giu'); }, getAll() { throw new Error('giu'); }, put() { throw new Error('giu'); }, remove() { throw new Error('giu'); } };
    const R = nuovoCustode(rotta);
    const cr = (email, azione, dati) => R.custode.gestisci({ v: 1, token: 'dev:' + email, azione, dati });
    const a = ok(cr(PROPRIETARIO, 'sincronizza.stato', {}));
    assert.ok(a.io.email === PROPRIETARIO);
    assert.strictEqual(ok(cr(PROPRIETARIO, 'sincronizza.stato', { impronta: a.impronta })).elenco, null);
    fs.rmSync(R.dir, { recursive: true, force: true });
  });
  prova('ogni risposta dice quanti millisecondi ha lavorato il custode (ms)', () => {
    const r = cc(PROFV, 'sincronizza.stato', { impronta: imp0 });
    assert.ok(Number.isFinite(r.ms) && r.ms >= 0 && r.ms < 5000, 'ms: ' + r.ms);
    const e = cc('estraneo@gmail.com', 'io');
    assert.ok(!e.ok && Number.isFinite(e.ms));
  });
  fs.rmSync(V.dir, { recursive: true, force: true });
}

console.log('\nNome del proprietario');
{
  const ADM_X = 'admin.x@centrotice.it';
  const DEVP = 'dev' + crypto.randomBytes(8).toString('hex');
  prova('il proprietario si da un nome: compare in io e in persone.elenco; ruolo e aule restano admin di tutto', () => {
    ok(chiama(PROPRIETARIO, 'dispositivo.registra', { id: DEVP, nome: 'Chrome · PC', pubblica: PUB }));
    ok(chiama(PROPRIETARIO, 'dispositivi.abilita', { id: DEVP, kid: ok(chiama(PROPRIETARIO, 'io')).kid, chiave: consegna(PUB), pubblica: PUB }));
    const a = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    a.utenti[ADM_X] = { nome: 'Admin X', aule: { principale: 'admin' }, pazienti: [] };
    // tutto il resto che il proprietario prova a scrivere nella sua voce viene ignorato
    a.utenti[PROPRIETARIO] = { nome: 'Stefano Neve', ruolo: 'tirocinante', aule: { principale: 'tirocinante' }, pazienti: [], attivo: false, scadenza: '2020-01-01' };
    const salvati = ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    assert.strictEqual(salvati.utenti[PROPRIETARIO].nome, 'Stefano Neve');
    const v = JSON.parse(fs.readFileSync(path.join(dir, '_config', 'accessi.json'), 'utf8')).utenti[PROPRIETARIO];
    assert.ok(v.ruolo === 'admin' && v.attivo === true && v.scadenza === null && v.pazienti === '*' && Object.values(v.aule).every((r) => r === 'admin'));
    const io = ok(chiama(PROPRIETARIO, 'io'));
    assert.ok(io.nome === 'Stefano Neve' && io.ruolo === 'admin' && io.proprietario === true && io.scadenza === null);
    assert.ok(Object.keys(io.aule).length >= 1 && Object.values(io.aule).every((r) => r.ruolo === 'admin'));
    const el = ok(chiama(TIR, 'persone.elenco'));
    assert.strictEqual(el.find((x) => x.email === PROPRIETARIO).nome, 'Stefano Neve');
    assert.strictEqual(el.filter((x) => x.email === PROPRIETARIO).length, 1);
  });
  prova('senza voce il proprietario compare ancora con la sua email', () => {
    const a = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    delete a.utenti[PROPRIETARIO];
    ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    assert.strictEqual(ok(chiama(TIR, 'persone.elenco')).find((x) => x.email === PROPRIETARIO).nome, PROPRIETARIO);
    assert.strictEqual(ok(chiama(PROPRIETARIO, 'io')).ruolo, 'admin');
    const b = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    b.utenti[PROPRIETARIO] = { nome: 'Stefano Neve', aule: { principale: 'admin' }, pazienti: '*' };
    ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: b, versioneBase: b.version }));
  });
  prova('un admin d\'aula non cambia il nome del proprietario ne\' lo toglie', () => {
    let a = ok(chiama(ADM_X, 'accessi.leggi'));
    a.utenti[PROPRIETARIO] = { nome: 'Falso', aule: { principale: 'tirocinante' }, pazienti: [], attivo: false, scadenza: '2020-01-01' };
    ok(chiama(ADM_X, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    assert.strictEqual(ok(chiama(TIR, 'persone.elenco')).find((x) => x.email === PROPRIETARIO).nome, 'Stefano Neve');
    assert.strictEqual(ok(chiama(PROPRIETARIO, 'io')).ruolo, 'admin');
    a = ok(chiama(ADM_X, 'accessi.leggi'));
    delete a.utenti[PROPRIETARIO];
    ok(chiama(ADM_X, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    assert.strictEqual(ok(chiama(PROPRIETARIO, 'accessi.leggi')).utenti[PROPRIETARIO].nome, 'Stefano Neve');
    assert.strictEqual(ok(chiama(PROPRIETARIO, 'io')).nome, 'Stefano Neve');
  });
  prova('un admin d\'aula non puo\' dare al proprietario una voce che non ha', () => {
    let a = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    delete a.utenti[PROPRIETARIO];
    ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    a = ok(chiama(ADM_X, 'accessi.leggi'));
    a.utenti[PROPRIETARIO] = { nome: 'Falso', aule: { principale: 'admin' }, pazienti: '*' };
    ok(chiama(ADM_X, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    assert.ok(!ok(chiama(PROPRIETARIO, 'accessi.leggi')).utenti[PROPRIETARIO]);
    const b = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    b.utenti[PROPRIETARIO] = { nome: 'Stefano Neve' };
    b.utenti[PROPRIETARIO].aule = { principale: 'admin' };
    ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: b, versioneBase: b.version }));
  });
  prova('con la voce il proprietario non perde dispositivi ne\' chiavi', () => {
    const d = ok(chiama(PROPRIETARIO, 'dispositivi.elenco')).find((x) => x.id === DEVP);
    assert.ok(d && d.abilitato === true && d.personaAbilitata === true);
    assert.ok(Object.keys(ok(chiama(PROPRIETARIO, 'dispositivo.chiave', { id: DEVP })).chiavi).length >= 1);
    assert.strictEqual(custode.revocaScaduti(), 0);
    // e anche togliendogli la voce
    const a = ok(chiama(PROPRIETARIO, 'accessi.leggi'));
    delete a.utenti[PROPRIETARIO];
    ok(chiama(PROPRIETARIO, 'accessi.salva', { accessi: a, versioneBase: a.version }));
    assert.ok(Object.keys(ok(chiama(PROPRIETARIO, 'dispositivo.chiave', { id: DEVP })).chiavi).length >= 1);
    ok(chiama(PROPRIETARIO, 'dispositivo.togli', { id: DEVP }));
  });
}

console.log('\nOperazioni sull\'archivio per richiesta e profilo dei tempi');
{
  // Ogni scrittura su Drive costa da 0,3 a 1,5 secondi: un salvataggio deve scriverne pochissime
  const op = {};
  const conta = (k) => { op[k] = (op[k] || 0) + 1; };
  const azzera = () => Object.keys(op).forEach((k) => delete op[k]);
  const dirO = fs.mkdtempSync(path.join(os.tmpdir(), 'custode-op-'));
  const a = archivioSuDisco(dirO);
  ['leggiJSON', 'scriviJSON', 'elimina', 'elenca', 'leggiBinario', 'scriviBinario', 'esiste'].forEach((k) => {
    const f = a[k];
    a[k] = (...x) => { conta(k); return f(...x); };
  });
  const cO = QT.creaCustode({
    archivio: a, cache: cacheInMemoria(),
    verificaToken: (t) => ({ email: t.slice(4), nome: 'Prova' }),
    proprietario: () => PROPRIETARIO, ora: () => adesso.toISOString(), sha256Hex,
  });
  const chO = (azione, dati) => cO.gestisci({ v: 1, token: 'dev:' + PROPRIETARIO, azione, dati });
  const scrittureTot = () => (op.scriviJSON || 0) + (op.elimina || 0) + (op.scriviBinario || 0);
  const PIDO = String(Date.now() + 77);
  ok(chO('cifratura.imposta', { cifratura: CIFRATURA }));
  const salvaO = (v, extra) => {
    azzera();
    const r = chO('paziente.salva', { id: PIDO, versioneBase: v, busta: busta(paziente(PIDO, 'Prova ' + v, extra), 'tice:paziente:' + PIDO) });
    return { r: ok(r), op: Object.assign({}, op), tot: scrittureTot(), fasi: r.fasi };
  };
  let ver = 1;
  prova('bambino nuovo: al massimo 3 scritture (il suo file, l\'elenco, gli accessi)', () => {
    azzera();
    ok(chO('paziente.crea', { id: PIDO, busta: busta(paziente(PIDO, 'Prova'), 'tice:paziente:' + PIDO), etichetta: busta({ nome: 'Prova' }) }));
    assert.ok(scrittureTot() <= 3, 'scritture: ' + JSON.stringify(op));
  });
  prova('salvataggio normale (nasce una versione precedente): al massimo 4 scritture e 1 eliminazione', () => {
    tick(10 * 60000);
    const c = salvaO(ver, {}); ver = c.r.version;
    assert.ok((c.op.scriviJSON || 0) <= 4 && (c.op.elimina || 0) <= 1, JSON.stringify(c.op));
  });
  prova('salvataggi a raffica: solo il file del bambino e l\'elenco (2 scritture, nessuna eliminazione)', () => {
    let visti = 0;
    for (let i = 0; i < 6; i++) {
      tick(20000);
      const c = salvaO(ver, { n: i }); ver = c.r.version;
      if ((c.op.scriviJSON || 0) === 2 && !c.op.elimina) visti++;
      else assert.ok((c.op.scriviJSON || 0) <= 4 && (c.op.elimina || 0) <= 1, 'scritture: ' + JSON.stringify(c.op));
    }
    // dentro i 3 minuti dalla versione precedente non si scrive altro che il bambino e l'elenco
    assert.ok(visti >= 4, 'la raffica e\' davvero a 2 scritture: ' + visti + ' su 6');
  });
  prova('ogni risposta ha il profilo `fasi`: attesa del lucchetto, letture, scritture, cache, altro e conteggi', () => {
    const c = salvaO(ver, { fasi: 1 }); ver = c.r.version;
    const f = c.fasi;
    assert.ok(f && typeof f === 'object');
    ['attesaLock', 'letture', 'scritture', 'cache', 'altro', 'nLetture', 'nScritture', 'nDrive'].forEach((k) => assert.ok(Number.isFinite(f[k]) && f[k] >= 0, k + ': ' + f[k]));
    assert.ok(f.nScritture >= 1 && f.nLetture >= 1, JSON.stringify(f));
    assert.ok(Array.isArray(f.file));
    const r = chO('sincronizza.stato', {});
    assert.ok(r.fasi && r.fasi.nScritture === 0, 'un controllo non scrive: ' + JSON.stringify(r.fasi));
    assert.ok(!chO('azione.che.non.esiste', {}).ok);
  });
  fs.rmSync(dirO, { recursive: true, force: true });
}

console.log('\nDrive API v3: letture parallele, upload diretto e pubblicazione multipla');
{
  const dirD = fs.mkdtempSync(path.join(os.tmpdir(), 'custode-drive-'));
  const aBase = archivioSuDisco(dirD);
  let chiamateBatchJSON = 0, chiamateBatchBin = 0, chiamatePrep = 0;
  const aFast = Object.assign({}, aBase, {
    nomiEIdFile: (p) => {
      const e = aBase.elenca(p);
      const out = {};
      e.file.forEach((n, i) => { out[n] = 'driveid_' + n + '_' + i; });
      return out;
    },
    leggiMoltiJSON: (ps) => {
      chiamateBatchJSON++;
      const out = {};
      ps.forEach((p) => { out[p] = aBase.leggiJSON(p); });
      return out;
    },
    leggiMoltiBinari: (ps) => {
      chiamateBatchBin++;
      const out = {};
      ps.forEach((p) => { const b = aBase.leggiBinario(p); if (b) out[p] = b; });
      return out;
    },
    preparaUploadDiretto: (cartella, lista, origine) => {
      chiamatePrep++;
      const out = {};
      lista.forEach((x) => { out[x.nome] = 'https://www.googleapis.com/upload/drive/v3/files?upload_id=' + x.nome + '&origin=' + encodeURIComponent(origine); });
      return out;
    }
  });
  const cFast = QT.creaCustode({
    archivio: aFast, cache: cacheInMemoria(),
    verificaToken: (t) => ({ email: t.slice(4), nome: 'Fast' }),
    proprietario: () => PROPRIETARIO, ora: () => adesso.toISOString(), sha256Hex,
  });
  const chF = (azione, dati) => cFast.gestisci({ v: 1, token: 'dev:' + PROPRIETARIO, azione, dati });
  ok(chF('cifratura.imposta', { cifratura: CIFRATURA }));

  prova('pazienti.leggi usa leggiMoltiJSON quando si leggono almeno 2 bambini', () => {
    const p1 = String(Date.now() + 101), p2 = String(Date.now() + 102);
    ok(chF('paziente.crea', { id: p1, busta: busta(paziente(p1, 'Uno'), 'tice:paziente:' + p1), etichetta: busta({ nome: 'Uno' }) }));
    ok(chF('paziente.crea', { id: p2, busta: busta(paziente(p2, 'Due'), 'tice:paziente:' + p2), etichetta: busta({ nome: 'Due' }) }));
    chiamateBatchJSON = 0;
    const res = ok(chF('pazienti.leggi', { ids: [p1, p2] }));
    assert.strictEqual(res.length, 2);
    assert.strictEqual(chiamateBatchJSON, 1);
  });

  prova('materiali.preparaUpload, pubblicaMolti, set con _fileIds e immagini in parallelo', () => {
    const b64A = Buffer.from('fake-png-A').toString('base64');
    const b64B = Buffer.from('fake-webp-B').toString('base64');
    const hA = sha256Hex(b64A), hB = sha256Hex(b64B);
    const prep = ok(chF('materiali.preparaUpload', {
      file: [{ hash: hA, mime: 'image/png' }, { hash: hB, mime: 'image/webp' }],
      origine: 'https://stefanonevepsy.github.io'
    }));
    assert.strictEqual(chiamatePrep, 1);
    assert.ok(prep.urls[hA] && prep.urls[hB] && !prep.fallback);
    // Simula completamento upload su Drive scrivendo i file binari
    aBase.scriviBinario('Materiali/immagini/' + hA + '.png', b64A, 'image/png');
    aBase.scriviBinario('Materiali/immagini/' + hB + '.webp', b64B, 'image/webp');
    // Un nuovo preparaUpload riconosce che sono già presenti
    const prep2 = ok(chF('materiali.preparaUpload', {
      file: [{ hash: hA, mime: 'image/png' }],
      origine: 'https://stefanonevepsy.github.io'
    }));
    assert.deepStrictEqual(prep2.giaPresenti, [hA]);
    assert.deepStrictEqual(prep2.urls, {});

    // Pubblicazione multipla in un solo colpo
    const pub = ok(chF('materiali.pubblicaMolti', {
      sets: [
        { set: { id: 's_fast_1', name: 'Set Veloce 1', items: [{ label: 'Uno', url: 'img:' + hA }] }, versioneBase: 0 },
        { set: { id: 's_fast_2', name: 'Set Veloce 2', items: [{ label: 'Due', url: 'img:' + hB }] }, versioneBase: 0 }
      ]
    }));
    assert.ok(pub.pubblicati.s_fast_1 && pub.pubblicati.s_fast_2);
    assert.strictEqual(pub.pubblicati.s_fast_1.versione, 1);

    // materiali.set allega _fileIds per il download diretto
    const s1 = ok(chF('materiali.set', { id: 's_fast_1' }));
    assert.ok(s1._fileIds && s1._fileIds[hA] && s1._fileIds[hA].id && s1._fileIds[hA].mime === 'image/png');

    // materiali.immagini (fallback) usa leggiMoltiBinari
    chiamateBatchBin = 0;
    const imm = ok(chF('materiali.immagini', { hashes: [hA, hB] }));
    assert.strictEqual(chiamateBatchBin, 1);
    assert.strictEqual(imm[hA], 'data:image/png;base64,' + b64A);
    assert.strictEqual(imm[hB], 'data:image/webp;base64,' + b64B);
  });

  fs.rmSync(dirD, { recursive: true, force: true });
}

console.log(`\n${passati} test passati, ${fallimenti.length} falliti`);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(fallimenti.length ? 1 : 0);
