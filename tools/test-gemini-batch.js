#!/usr/bin/env node
// Immagini Gemini a pagamento (js/gemini-spesa.js, js/gemini-batch.js): prezzi, periodi, tetto, blocchi, piano di più
// set, forme di risposta, errori, ripresa dopo un invio incerto, consegna senza doppioni, chiave non condivisa.
'use strict';
const fs = require('fs'), path = require('path');
const S = require('../js/gemini-spesa.js');
const G = require('../js/gemini-batch.js');
let n = 0, falliti = 0;
const ok = (c, m) => { n++; if (!c) { falliti++; console.log('  ✗ ' + m); } };
const M = 'gemini-nano-banana-3';
const data = (a, m, g) => new Date(a, m - 1, g, 12).getTime();
const giorno = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };

// ---- un Gemini finto e un dispositivo finto ----------------------------------------------------
const PNG = 'iVBORw0KGgoAAAANSUhEUg==';
const conImmagine = { candidates: [{ content: { parts: [{ text: 'ecco' }, { inlineData: { mimeType: 'image/png', data: PNG } }] } }] };
function memoria() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), mappa: m }; }
function mondo(sets, opz) {
  const w = { ora: data(2027, 1, 10), batch: [], chiamate: [], sets: new Map((sets || []).map((s) => [s.id, s])), consegne: 0, chiave: 'chiave-img', guasto: null, risposta: null };
  const archivio = memoria(), registro = memoria();
  w.spesa = S.crea({ archivio, ora: () => w.ora });
  const json = (stato, corpo) => ({ ok: stato < 300, status: stato, json: async () => corpo, text: async () => (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) });
  w.fetch = async (url, init) => {
    const u = new URL(url), metodo = init.method, p = u.pathname;
    w.chiamate.push(metodo + ' ' + p);
    ok(init.headers['x-goog-api-key'] === w.chiave && !u.search.includes('key='), 'la chiave va nell\'intestazione, non nell\'indirizzo');
    if (w.guasto) { const g = w.guasto(metodo, p); if (g === 'rete') throw new Error('giù'); if (g === 'perso') { await crea(); throw new Error('risposta persa'); } if (g) return json(g[0], g[1]); }
    async function crea() {
      const c = JSON.parse(init.body).batch;
      const b = { name: 'batches/' + (w.batch.length + 1), displayName: c.display_name, richieste: c.input_config.requests.requests, stato: 'JOB_STATE_PENDING' };
      w.batch.push(b); return b;
    }
    if (p.endsWith(':batchGenerateContent')) { const b = await crea(); return json(200, { name: b.name }); }
    if (p.endsWith(':generateContent')) return json(200, w.risposta || conImmagine);
    if (p === '/v1beta/batches') return json(200, { operations: w.batch.map((b) => ({ name: b.name, metadata: { displayName: b.displayName } })) });
    const b = w.batch.find((x) => p.startsWith('/v1beta/' + x.name));
    if (p.endsWith(':cancel')) { b.stato = 'JOB_STATE_CANCELLED'; return json(200, {}); }
    if (metodo === 'DELETE') return json(200, {});
    if (!b) return json(404, {});
    if (b.stato.endsWith('SUCCEEDED') && !b.corpo) return json(200, { name: b.name, metadata: { state: b.stato }, response: { inlinedResponses: { inlinedResponses: b.richieste.map((r) => ({ metadata: r.metadata, response: conImmagine })) } } });
    return json(200, b.corpo || { name: b.name, state: b.stato });
  };
  w.consegna = async (d, url) => {
    if (w.consegnaGuasta) throw new Error('disco pieno');
    const set = w.sets.get(d.setId);
    if (!set) return { esito: 'sparito' };
    const esito = G.applica(set.items, d, url, (u) => u === url);
    if (esito === 'riempito') w.consegne++;
    return { esito };
  };
  let c = 0;
  w.motore = () => G.crea({
    fetch: w.fetch, chiave: () => w.chiave, spesa: w.spesa, ora: () => w.ora, caso: () => 'x' + (++c),
    registro: { leggi: () => JSON.parse(registro.getItem('r') || 'null'), scrivi: (x) => registro.setItem('r', JSON.stringify(x)) },
    consegna: (d, u) => w.consegna(d, u)
  });
  w.registro = registro;
  w.finisci = () => w.batch.forEach((b) => { if (b.stato.endsWith('PENDING')) b.stato = 'JOB_STATE_SUCCEEDED'; });
  w.usato = () => w.spesa.riepilogo(M).usato;
  Object.assign(w, opz || {});
  return w;
}
const set = (id, parole, extra) => ({ id, name: 'Set ' + id, items: parole.map((p) => (typeof p === 'string' ? { label: p, url: null } : p)), ...extra });
const piano = (sets, o) => G.pianifica(sets, o || {}).richieste;

(async () => {
  // prezzi
  ok(S.prezzo(M, 'subito') === 3360 && S.prezzo(M, 'batch') === 1680 && S.prezzo('gemini-3.1-flash-lite-image', 'batch') === 1680 && S.prezzo('gemini-nano-banana-2.1', 'subito') === 3360, 'prezzi a immagine 1K');
  ok(S.quante(S.LIMITE_PREDEFINITO, M, 'subito') === 282 && S.quante(S.LIMITE_PREDEFINITO, M, 'batch') === 565 && S.dollari(950000) === '9,50 $', '9,50 $: 282 subito, 565 economico');
  ok(G.PREDEFINITO === M && G.MODELLI.every((m) => S.PREZZI[m.id]), 'ogni modello ha un prezzo');
  ok(JSON.stringify(G.imageConfig(M)) === '{"aspectRatio":"1:1","imageSize":"1K"}' && !('imageSize' in G.imageConfig('gemini-3.1-flash-lite-image')), 'sempre 1:1 e 1K; il lite senza imageSize');
  const cb = G.corpoBatch(M, 'nome', [{ k: 'r1', prompt: 'cat' }]).batch;
  ok(cb.display_name === 'nome' && cb.input_config.requests.requests[0].metadata.key === 'r1' && cb.input_config.requests.requests[0].request.generation_config.imageConfig.imageSize === '1K', 'forma della richiesta batch');

  // periodi
  const P = (ms, g) => { const p = S.periodo(ms, g); return giorno(p.inizio) + ' ' + giorno(p.fine); };
  ok(P(data(2027, 1, 10), 1) === '2027-1-1 2027-2-1', 'periodo semplice');
  ok(P(data(2026, 12, 31), 15) === '2026-12-15 2027-1-15' && P(data(2027, 1, 3), 15) === '2026-12-15 2027-1-15', 'a cavallo d\'anno');
  ok(P(data(2027, 2, 27), 31) === '2027-1-31 2027-2-28' && P(data(2027, 2, 28), 31) === '2027-2-28 2027-3-31' && P(data(2028, 2, 29), 31) === '2028-2-29 2028-3-31' && P(data(2027, 4, 30), 31) === '2027-4-30 2027-5-31', 'giorno 31 nei mesi corti');

  // prenota / conferma / libera
  const cfg = { limite: 3360 * 3, giorno: 1 };
  let r = S.prenota({ voci: [] }, { id: 'a', n: 2, modello: M, modo: 'subito' }, cfg, data(2027, 1, 10));
  ok(r.ok && S.usato(r.reg, data(2027, 1, 11), 1) === 6720, 'prenotazione');
  ok(S.prenota(r.reg, { id: 'a', n: 2, modello: M, modo: 'subito' }, cfg, data(2027, 1, 10)).reg === r.reg, 'prenotare due volte la stessa cosa non costa due volte');
  ok(!S.prenota(r.reg, { id: 'b', n: 2, modello: M, modo: 'subito' }, cfg, data(2027, 1, 10)).ok, 'rifiuto oltre il tetto');
  ok(S.prenota(r.reg, { id: 'b', n: 2, modello: M, modo: 'batch' }, cfg, data(2027, 1, 10)).ok, 'sul filo del tetto si passa');
  let reg = S.chiudi(r.reg, 'a', 1);
  ok(S.usato(reg, data(2027, 1, 11), 1) === 3360 && S.usato(S.chiudi(reg, 'a', 2), data(2027, 1, 11), 1) === 3360, 'conferma solo le riuscite; una voce chiusa non cambia');
  ok(S.usato(S.chiudi(r.reg, 'a', 0), data(2027, 1, 11), 1) === 0, 'libera');
  ok(S.usato(r.reg, data(2027, 2, 2), 1) === 0 && S.usato(S.chiudi(r.reg, 'a', 2), data(2027, 1, 31), 1) === 6720, 'il lavoro resta nel periodo in cui è partito');
  let fila = 0;
  const conSerratura = S.crea({ archivio: memoria(), serratura: { request: (nome, fn) => { fila++; return Promise.resolve(fn()); } } });
  await conSerratura.prenota({ id: 'z', n: 1, modello: M, modo: 'batch' });
  ok(fila === 1, 'usa navigator.locks se c\'è');

  // blocchi e piano
  ok(G.blocchi(Array.from({ length: 45 }, (_, i) => i)).map((b) => b.length).join() === '20,20,5', 'blocchi da 20');
  const s1 = set('a', ['Cane', 'Gatto', { label: 'Pesce', url: 'blob:x' }]);
  const s2 = set('b', ['cane ', 'Mela', { label: 'Nascosta', url: null, hidden: true }, { label: '', url: null }]);
  const s3 = set('c', ['Cane', { label: 'Nonno', ruolo: 'soggetto', url: null }, { label: 'Nonno', ruolo: 'soggetto', url: null }]);
  ok(G.mancanti(s2).length === 4 && G.mancanti(s1).length === 2, 'mancante = come il badge dell\'archivio (senza url)');
  const pn = G.pianifica([s1, s2, s3], { stili: [{ id: 'x', prompt: 'stileX' }, { id: 'y', prompt: 'stileY' }] });
  const cane = pn.richieste.find((q) => q.base === 'Cane');
  ok(cane.destinazioni.length === 3 && pn.risparmiate === 2 && pn.senzaNome === 1 && pn.totale === 8 && pn.richieste.length === 6, 'la parola in comune fra set si genera una volta sola');
  ok(pn.richieste.filter((q) => q.base === 'Nonno').length === 2, 'le varianti dentro un set restano immagini diverse');
  ok(pn.richieste[0].stile === 'x' && pn.richieste[1].stile === 'y' && /Style: stileX\./.test(cane.prompt), 'stili a rotazione nel prompt');
ok(/^Cane\. Style: stileX\./.test(cane.prompt) && /pure white \(#FFFFFF\)/.test(cane.prompt) && /no text, words, letters/.test(cane.prompt), 'il testo descrive il soggetto, chiede sfondo bianco e vieta le scritte');
  { const q = G.pianifica([{ id: 'z', name: 'Set di Marco R.', category: '🐶 Animali', items: [{ label: 'delfino', url: null }, { label: 'cane', url: 'x' }] }], {}).richieste[0];
    ok(!/Marco|Animali|cane|card|Italian/i.test(q.prompt) && q.ctx.categoria === '🐶 Animali' && q.ctx.vicine[0] === 'cane', 'nel prompt mai categoria, altre parole, nome del set o «card»: finivano scritte sull\'immagine'); }
  ok(/Show only that character/.test(G.componiPrompt('the letter A', null, { parola: 'A' })) && !G.eSegno('sole'), 'se la carta è una lettera o un numero, quella si disegna');
  ok(G.pianifica([s1, s2, s3], { unaVolta: false }).richieste.length === 8, 'senza deduplica');
  ok(G.pianifica([s1], { inArrivo: new Set([G.chiaveDest(cane.destinazioni[0])]) }).giaInArrivo === 1, 'ciò che è già in arrivo non si richiede di nuovo');

  // tutte le forme di risposta
  const R = [{ metadata: { key: 'r1' }, response: conImmagine }];
  [{ dest: { inlinedResponses: R } }, { response: { inlinedResponses: R } }, { output: { inlinedResponses: R } }, { response: { inlinedResponses: { inlinedResponses: R } } },
    { metadata: { output: { inlinedResponses: { inlinedResponses: R } } } }, { dest: { inlined_responses: R } }].forEach((f, i) => ok(G.risultatiDi(f) === R, 'risultati, forma ' + i));
  ok(G.statoDi({ state: 'JOB_STATE_RUNNING' }) === 'RUNNING' && G.statoDi({ metadata: { state: 'BATCH_STATE_SUCCEEDED' } }) === 'SUCCEEDED' && G.statoDi({ done: true, error: {} }) === 'FAILED' && G.statoDi({}) === 'PENDING', 'stati');
  ok(G.fileDi({ dest: { fileName: 'files/1' } }) === 'files/1' && G.fileDi({ response: { responsesFile: 'files/2' } }) === 'files/2', 'file dei risultati');
  ok(/^data:image\/webp/.test(G.leggiImmagine({ candidates: [{ content: { parts: [{ inline_data: { mime_type: 'image/webp', data: PNG } }] } }] })), 'immagine in inline_data');
  ok(G.erroreHttp(402, '').tipo === 'credito' && G.erroreHttp(403, '{"error":{"message":"Your prepaid credits depleted"}}').tipo === 'credito' && G.erroreHttp(400, 'billing account').tipo === 'credito', '402 e credito finito');
  ok(G.erroreHttp(403, 'no').tipo === 'chiave' && G.erroreHttp(429, 'slow').tipo === 'limite' && G.erroreHttp(503, '').tipo === 'server', 'altri errori');

  // subito: conferma, libera, tetto, 402
  let w = mondo();
  let m = w.motore();
  ok(/^data:image\/png/.test(await m.generaSubito('cat', M)) && w.usato() === 3360, 'subito: si paga l\'immagine riuscita');
  w.risposta = { candidates: [{ finishReason: 'SAFETY' }] };
  await m.generaSubito('cat', M).catch((e) => ok(e.tipo === 'filtro', 'rifiutata'));
  w.risposta = null; w.guasto = () => [402, 'x'];
  await m.generaSubito('cat', M).catch((e) => ok(e.tipo === 'credito', '402 ferma'));
  ok(w.usato() === 3360, 'gli errori non costano');
  { // rete caduta dopo la partenza: Google può averla addebitata, quindi conta
    const sp = require('../js/gemini-spesa.js'), mem = {}, spesa = sp.crea({ archivio: { getItem: (k) => mem[k] || null, setItem: (k, v) => { mem[k] = v; } } });
    const g = G.crea({ fetch: async () => { throw new Error('giù'); }, chiave: () => 'k', spesa, registro: { leggi: () => null, scrivi: () => {} } });
    await g.generaSubito('cat', M).catch((e) => ok(e.tipo === 'rete', 'rete caduta: errore chiaro'));
    ok(spesa.riepilogo(M).usato === 3360, 'subito: se la risposta si perde per strada, l\'immagine si conta come pagata');
  }
  w.spesa.salvaConfig({ limite: 3360 }); w.guasto = null;
  const primaChiamate = w.chiamate.length;
  await m.generaSubito('cat', M).catch((e) => ok(e.tipo === 'tetto', 'tetto raggiunto'));
  ok(w.chiamate.length === primaChiamate, 'oltre il tetto non parte nessuna chiamata');
  w.chiave = '';
  await m.generaSubito('cat', M).catch((e) => ok(e.tipo === 'chiave', 'senza chiave delle immagini non si genera'));

  // batch: giro completo, blocchi, consegna senza doppioni
  const parole = Array.from({ length: 23 }, (_, i) => 'p' + i);
  w = mondo([set('a', parole), set('b', ['p0', 'p1'])]);
  m = w.motore();
  ok((await m.controlla()).pendenti === 0 && w.chiamate.length === 0, 'senza lavori nessuna chiamata');
  let l = await m.avvia(piano([...w.sets.values()]), M, 'prova');
  ok(w.batch.length === 2 && l.blocchi.every((b) => b.stato === 'inviato') && w.usato() === 23 * 1680, 'due blocchi inviati e prenotati');
  ok(!w.registro.getItem('r').includes(PNG) && m.inArrivo().size === 25, 'registro di soli testi');
  w.finisci();
  w.consegnaGuasta = true;
  await m.controlla();
  ok(m.pendenti() === 1 && w.consegne === 0 && w.usato() === 23 * 1680, 'se non si salva, l\'immagine non è segnata consegnata');
  w.consegnaGuasta = false;
  const copia = w.registro.getItem('r');
  let es = await m.controlla();
  ok(es.nuove === 23 && w.consegne === 25 && m.pendenti() === 0, 'consegnate 23 immagini in 25 carte');
  w.registro.setItem('r', copia); // come se l'app si fosse chiusa prima di segnare la consegna
  await w.motore().controlla();
  ok(w.consegne === 25 && w.sets.get('a').items.length === 23 && w.usato() === 23 * 1680, 'consegna ripetuta: niente doppioni e niente doppio addebito');
  ok(w.motore().lavori()[0].richieste.every((q) => q.stato === 'consegnata'), 'le carte che hanno già quella foto contano come consegnate');
  const chiamateFine = w.chiamate.length;
  await m.controlla();
  ok(w.chiamate.length === chiamateFine, 'finito: non si chiama più');

  // item sparito, foto messa nel frattempo, set sparito, errore parziale
  w = mondo([set('a', ['uno', 'due', 'tre', 'quattro']), set('z', ['cinque'])]);
  m = w.motore();
  await m.avvia(piano([...w.sets.values()]), M);
  w.sets.get('a').items.splice(0, 1);
  w.sets.get('a').items[0].url = 'mia-foto';
  w.sets.delete('z');
  w.finisci();
  const b0 = w.batch[0];
  b0.corpo = { state: 'BATCH_STATE_SUCCEEDED', dest: { inlinedResponses: b0.richieste.map((q, i) => (i === 3 ? { error: { message: 'boom' } } : { response: conImmagine })) } }; // senza key: vale l'ordine
  await m.controlla();
  l = m.lavori()[0];
  ok(l.richieste.map((q) => q.stato).join() === 'non-necessaria,non-necessaria,consegnata,fallita,non-necessaria', 'sparito, occupata, consegnata, errore, set sparito: ' + l.richieste.map((q) => q.stato));
  ok(w.sets.get('a').items[0].url === 'mia-foto' && w.usato() === 4 * 1680, 'foto altrui non toccata; si pagano le immagini fatte, non quella in errore');
  let daRifare = await m.daRiprovare(l.id, async (d) => G.serve(w.sets.get(d.setId), d));
  ok(daRifare.length === 1 && daRifare[0].destinazioni.length === 1, 'riprova solo le non riuscite che servono ancora');
  await m.segnaRiprovate(l.id, daRifare.map((q) => q.k));
  ok((await m.daRiprovare(l.id, async () => true)).length === 0, 'non si riprovano due volte');
  ok(await m.togli(l.id) === true && m.lavori().length === 0, 'togli dall\'elenco');

  // risultati in un file JSONL
  w = mondo([set('a', ['uno'])]); m = w.motore();
  await m.avvia(piano([...w.sets.values()]), M);
  w.batch[0].corpo = { metadata: { state: 'BATCH_STATE_SUCCEEDED' }, response: { responsesFile: 'files/abc' } };
  w.guasto = (metodo, p) => (p === '/download/v1beta/files/abc:download' ? [200, JSON.stringify({ key: 'r1', response: conImmagine }) + '\n'] : null);
  await m.controlla();
  ok(w.consegne === 1, 'risultati da file');

  // scaduto, annullato
  for (const stato of ['JOB_STATE_EXPIRED', 'BATCH_STATE_FAILED']) {
    w = mondo([set('a', ['uno', 'due'])]); m = w.motore();
    await m.avvia(piano([...w.sets.values()]), M);
    w.batch[0].stato = stato;
    await m.controlla();
    ok(w.usato() === 0 && m.lavori()[0].richieste.every((q) => q.stato === 'fallita' && q.errore), stato + ': prenotazione liberata e spiegata');
  }
  w = mondo([set('a', ['uno'])]); m = w.motore();
  l = await m.avvia(piano([...w.sets.values()]), M);
  await m.annulla(l.id);
  ok(w.chiamate.includes('POST /v1beta/batches/1:cancel') && m.pendenti() === 0 && w.usato() === 0, 'annulla');

  // credito finito: ci si ferma e non si tiene niente di prenotato
  w = mondo([set('a', parole)]); m = w.motore();
  w.guasto = (metodo) => (metodo === 'POST' ? [402, 'prepaid credits depleted'] : null);
  l = await m.avvia(piano([...w.sets.values()]), M);
  ok(w.chiamate.length === 1 && l.credito && l.blocchi.every((b) => b.stato === 'fallito') && w.usato() === 0 && /credito/i.test(l.messaggio), '402: fermo tutto');

  // tetto durante il batch: il secondo blocco non parte
  w = mondo([set('a', parole)]); m = w.motore();
  w.spesa.salvaConfig({ limite: 20 * 1680 });
  l = await m.avvia(piano([...w.sets.values()]), M);
  ok(w.batch.length === 1 && l.blocchi[1].stato === 'fallito' && w.usato() === 20 * 1680, 'oltre il tetto il blocco non parte');

  // invio incerto: il lavoro è arrivato a Google ma la risposta si è persa
  w = mondo([set('a', ['uno'])]); m = w.motore();
  w.guasto = (metodo) => (metodo === 'POST' ? 'perso' : null);
  l = await m.avvia(piano([...w.sets.values()]), M);
  ok(l.blocchi[0].stato === 'incerto' && w.usato() === 1680, 'invio incerto: resta prenotato');
  w.guasto = null; w.ora += 5 * 60000;
  await w.motore().controlla();
  ok(w.batch.length === 1 && m.lavori()[0].blocchi[0].nome === 'batches/1' && w.usato() === 1680, 'trovato nell\'elenco: non si reinvia');
  // app chiusa mentre inviava: nel registro resta «in invio»
  w = mondo([set('a', ['uno'])]); m = w.motore();
  w.guasto = (metodo) => (metodo === 'POST' ? 'rete' : null);
  l = await m.avvia(piano([...w.sets.values()]), M);
  const reg2 = JSON.parse(w.registro.getItem('r')); reg2.lavori[0].blocchi[0].stato = 'in-invio'; w.registro.setItem('r', JSON.stringify(reg2));
  w.guasto = null;
  await w.motore().controlla();
  ok(w.batch.length === 0, 'appena tentato: si aspetta, non si reinvia');
  w.ora += 5 * 60000; w.guasto = (metodo, p) => (p === '/v1beta/batches' ? [500, ''] : null);
  await w.motore().controlla();
  ok(w.batch.length === 0, 'se l\'elenco non si legge non si reinvia');
  w.guasto = null;
  await w.motore().controlla();
  ok(w.batch.length === 1 && m.lavori()[0].blocchi[0].stato === 'inviato' && w.usato() === 1680, 'non trovato nell\'elenco: si reinvia, una volta sola e senza pagare due volte');

  // la chiave delle immagini non è fra quelle condivise né nei backup
  const leggi = (f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
  const campi = /CHIAVI_AI_CAMPI = \[([^\]]*)\]/.exec(leggi('tice-sync.js'))[1];
  ok(campi.includes('gemini_api_key') && !campi.includes('gemini_img_key'), 'gemini_img_key non è fra i campi condivisi');
  ok(['tice-sync.js', 'backup.js', 'p2p-sync.js', 'quick-share.js', 'offline-share.js', 'firebase-sync.js', 'tice-centro.js'].every((f) => !leggi(f).includes('gemini_img_key')), 'e nessun modulo che condivide o salva la tocca');
  const gen = leggi('pollinations.js').split('async function generateGeminiImage')[1].split('window.showGeminiBulkGuide')[0];
  ok(!gen.includes('getGeminiApiKey') && !leggi('gemini-ui.js').includes('gemini_api_key'), 'le immagini non usano mai la chiave dei testi');

  console.log(`${n - falliti} riuscite, ${falliti} fallite`);
  process.exit(falliti ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
