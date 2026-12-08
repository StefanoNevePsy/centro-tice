#!/usr/bin/env node
// «Chi fa cosa»: 2 sezioni (Soggetti + Azioni/Complementi) con varianti per voce, randomizzazione su categoria + varianti,
// doppio punteggio separato per Soggetto e Complemento, organizzazione editor e compatibilità legacy (node tools/test-tice-azioni.js)
'use strict';
const assert = require('assert');
const Z = require('../js/tice-azioni.js');
const G = require('../js/tice-gioco.js');
const Pr = require('../js/tice-programma.js');
let ok = 0, ko = 0;
const prova = (n, f) => { try { f(); ok++; console.log('  ✓ ' + n); } catch (e) { ko++; console.log('  ✗ ' + n + '\n      ' + e.message); } };

const seme = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
let contaImg = 0;
const img = (label, ruolo, extra) => Object.assign({ label, ruolo, url: 'data:x/' + ruolo + '/' + label + '/' + (contaImg++), hidden: false }, extra || {});

// Set di prova realistico:
// Soggetti: Nonno (4 varianti), Bimbo (5 varianti)
// Complementi: Bicchiere (3 varianti), Palla (4 varianti)
const set = [];
for (let i = 0; i < 4; i++) set.push(img('Nonno', 'soggetto'));
for (let i = 0; i < 5; i++) set.push(img('Bimbo', 'soggetto'));
for (let i = 0; i < 3; i++) set.push(img('Bicchiere', 'complemento'));
for (let i = 0; i < 4; i++) set.push(img('Palla', 'complemento'));
const info = Z.costruisci(set);

prova('«chi_cosa» è la modalità; i nomi vecchi (chi_lo_fa, cosa_fa) sono alias', () => {
  assert.strictEqual(Z.eAzioneSoggetto('chi_cosa'), true);
  assert.strictEqual(Z.eAzioneSoggetto('chi_lo_fa'), true);
  assert.strictEqual(Z.eAzioneSoggetto('cosa_fa'), true);
  assert.strictEqual(Z.eAzioneSoggetto('ran'), false);
  assert.strictEqual(Z.eAzioneSoggetto('tact'), false);
  assert.strictEqual(Z.modoCanonico('chi_lo_fa'), 'chi_cosa');
  assert.strictEqual(Z.modoCanonico('cosa_fa'), 'chi_cosa');
  assert.strictEqual(Z.modoCanonico('tact'), 'tact');
  assert.deepStrictEqual(Z.MISURE_DEFAULT.map((m) => m.id), ['soggetto', 'complemento']);
});

prova('costruisci raggruppa le 2 categorie e le varianti per voce', () => {
  assert.strictEqual(info.soggetti.length, 2);
  assert.strictEqual(info.complementi.length, 2);
  assert.strictEqual(info.soggetti.find((v) => v.nome === 'Nonno').varianti.length, 4);
  assert.strictEqual(info.soggetti.find((v) => v.nome === 'Bimbo').varianti.length, 5);
  assert.strictEqual(info.complementi.find((v) => v.nome === 'Bicchiere').varianti.length, 3);
  assert.strictEqual(info.complementi.find((v) => v.nome === 'Palla').varianti.length, 4);
  assert.strictEqual(info.immaginiSoggetti, 9);
  assert.strictEqual(info.immaginiComplementi, 7);
  assert.strictEqual(info.immagini, 16);
  assert.strictEqual(Z.giocabileInfo(info), true);
});

prova('normalizza maiuscole/spazi, ignora nascoste e senza immagine, accetta ruolo=azione come complemento', () => {
  const i = Z.costruisci([
    img('Nonno', 'soggetto'),
    img('  nonno ', 'soggetto'),
    { label: 'Nonno', ruolo: 'soggetto', hidden: true, url: 'u' },
    { label: 'Nonno', ruolo: 'soggetto' },
    img('Beve', 'azione'),
    img('senza ruolo', ''),
    img('', 'soggetto')
  ]);
  assert.strictEqual(i.soggetti.length, 1);
  assert.strictEqual(i.soggetti[0].varianti.length, 2);
  assert.strictEqual(i.complementi.length, 1);
  assert.strictEqual(i.complementi[0].nome, 'Beve');
  assert.strictEqual(i.senzaRuolo, 1);
  assert.strictEqual(i.senzaNome, 1);
  assert.strictEqual(Z.avvisi(i).length, 2);
});

prova('perche spiega cosa manca quando manca una sezione', () => {
  const soloS = Z.costruisci([img('Nonno', 'soggetto')]);
  const soloC = Z.costruisci([img('Palla', 'complemento')]);
  const vuoto = Z.costruisci([]);
  assert.strictEqual(Z.giocabileInfo(soloS), false);
  assert.strictEqual(Z.giocabileInfo(soloC), false);
  assert.strictEqual(Z.giocabileInfo(vuoto), false);
  assert.ok(/Complemento/.test(Z.perche(soloS)));
  assert.ok(/Soggetto/.test(Z.perche(soloC)));
  assert.ok(/Soggetti/.test(Z.perche(vuoto)));
});

prova('randomizzazione: cambia solo soggetto (complemento invariato), solo complemento, o entrambi', () => {
  const r = seme(17);
  const st = Z.nuovoStato(info, r);
  assert.ok(st.sogg && st.comp);

  const compPrima = st.comp;
  const s2 = Z.estraiLato(st, 'soggetto', r);
  assert.strictEqual(st.comp, compPrima, 'cambiando soggetto il complemento resta invariato');
  assert.notStrictEqual(s2.voce.key, 'nonno' === st.sogg.voce.key ? 'bimbo' : 'nonno');

  const soggPrima = st.sogg;
  Z.estraiLato(st, 'complemento', r);
  assert.strictEqual(st.sogg, soggPrima, 'cambiando complemento il soggetto resta invariato');

  Z.estraiEntrambi(st, r);
  assert.ok(st.sogg && st.comp);
});

prova('randomizzazione equa: copre tutte le voci e tutte le varianti, mai la stessa voce o variante due volte di fila', () => {
  const r = seme(42);
  const st = Z.nuovoStato(info, r);
  const visteSoggUrl = new Set();
  const visteCompUrl = new Set();
  let prevSoggKey = st.sogg.voce.key;
  let prevCompKey = st.comp.voce.key;
  visteSoggUrl.add(st.sogg.item.url);
  visteCompUrl.add(st.comp.item.url);

  for (let k = 0; k < 80; k++) {
    Z.estraiEntrambi(st, r);
    assert.notStrictEqual(st.sogg.voce.key, prevSoggKey, 'con 2+ soggetti non ripete lo stesso soggetto di fila');
    assert.notStrictEqual(st.comp.voce.key, prevCompKey, 'con 2+ complementi non ripete lo stesso complemento di fila');
    prevSoggKey = st.sogg.voce.key;
    prevCompKey = st.comp.voce.key;
    visteSoggUrl.add(st.sogg.item.url);
    visteCompUrl.add(st.comp.item.url);
  }
  assert.strictEqual(visteSoggUrl.size, 9, 'tutte le 9 varianti dei soggetti (4 Nonno + 5 Bimbo) sono uscite');
  assert.strictEqual(visteCompUrl.size, 7, 'tutte le 7 varianti dei complementi (3 Bicchiere + 4 Palla) sono uscite');
});

prova('con 1 sola voce e più varianti, non ripete la stessa variante due volte di fila', () => {
  const r = seme(99);
  const i = Z.costruisci([
    img('Nonno', 'soggetto'), img('Nonno', 'soggetto'), img('Nonno', 'soggetto'),
    img('Palla', 'complemento'), img('Palla', 'complemento')
  ]);
  const st = Z.nuovoStato(i, r);
  let prevS = st.sogg.item.url, prevC = st.comp.item.url;
  const visteS = new Set([prevS]), visteC = new Set([prevC]);
  for (let k = 0; k < 30; k++) {
    Z.estraiEntrambi(st, r);
    assert.notStrictEqual(st.sogg.item.url, prevS);
    assert.notStrictEqual(st.comp.item.url, prevC);
    prevS = st.sogg.item.url; prevC = st.comp.item.url;
    visteS.add(prevS); visteC.add(prevC);
  }
  assert.strictEqual(visteS.size, 3);
  assert.strictEqual(visteC.size, 2);
});

prova('punteggi separati per Soggetto e Complemento e dettaglio per set', () => {
  const A = { setId: 'sa', setName: 'Famiglia', setCat: 'Persone' };
  const B = { setId: 'sb', setName: 'Oggetti', setCat: 'Cose' };
  const prove = [
    { chiave: 'cf_1', lato: 'soggetto', result: true, soggetto: 'Nonno', complemento: 'Bicchiere', label: 'Nonno · Bicchiere', ...A },
    { chiave: 'cf_2', lato: 'soggetto', result: false, soggetto: 'Bimbo', complemento: 'Bicchiere', label: 'Bimbo · Bicchiere', ...A },
    { chiave: 'cf_3', lato: 'soggetto', result: 'prompt', soggetto: 'Nonno', complemento: 'Palla', label: 'Nonno · Palla', ...A },
    { chiave: 'cf_4', lato: 'complemento', result: true, soggetto: 'Nonno', complemento: 'Bicchiere', label: 'Nonno · Bicchiere', ...B },
    { chiave: 'cf_5', lato: 'complemento', result: true, soggetto: 'Bimbo', complemento: 'Palla', label: 'Bimbo · Palla', ...B }
  ];
  const r = Z.riepilogo(prove, ['sa', 'sb']);
  assert.deepStrictEqual([r.soggetto.v, r.soggetto.p, r.soggetto.x, r.soggetto.tot, r.soggetto.pct], [1, 1, 1, 3, 33]);
  assert.deepStrictEqual([r.complemento.v, r.complemento.p, r.complemento.x, r.complemento.tot, r.complemento.pct], [2, 0, 0, 2, 100]);
  assert.deepStrictEqual([r.totale.v, r.totale.p, r.totale.x, r.totale.tot], [3, 1, 1, 5]);
  assert.strictEqual(r.soggetto.itemDetails.length, 3);
  assert.strictEqual(r.complemento.itemDetails.length, 2);
  assert.strictEqual(r.soggetto.setBreakdown[0].setId, 'sa');
  assert.strictEqual(r.complemento.setBreakdown[0].setId, 'sb');
});

prova('organizza per editor: raggruppa tutte le varianti anche senza url o nascoste', () => {
  const items = [
    img('Nonno', 'soggetto'),
    { label: 'Nonno', ruolo: 'soggetto', url: null, hidden: false },
    img('Bimbo', 'soggetto', { hidden: true }),
    img('Bicchiere', 'complemento'),
    { label: 'Libero', url: 'u' }
  ];
  const o = Z.organizza(items);
  assert.deepStrictEqual(o.soggetti.map((s) => [s.nome, s.idx]), [['Nonno', [0, 1]], ['Bimbo', [2]]]);
  assert.deepStrictEqual(o.complementi.map((c) => [c.nome, c.idx]), [['Bicchiere', [3]]]);
  assert.deepStrictEqual(o.senzaRuolo, [4]);
  assert.deepStrictEqual(o.conteggi, { nSoggetti: 2, imgSoggetti: 3, nComplementi: 1, imgComplementi: 1, nSenzaRuolo: 1 });
});

prova('compatibilità legacy: sedute e target con chi_lo_fa / cosa_fa si leggono come chi_cosa', () => {
  ['chi_lo_fa', 'cosa_fa', 'chi_cosa'].forEach((m) => assert.strictEqual(G.eSedutaGioco({ date: new Date().toISOString(), mode: m, total: 4, correct: 3, setId: 'sa', setName: 'A' }), true, m));
  assert.deepStrictEqual(G.modiDelSet(['tact', 'chi_lo_fa', 'cosa_fa']).sort(), ['chi_cosa', 'intensive_tact', 'tact']);
  const att = { id: 'a1', nome: 'Azioni', mode: 'chi_lo_fa' }, t = { id: 't1', testo: 'Azioni A', setId: 'sa', mode: 'cosa_fa' };
  assert.strictEqual(Pr.modoTarget(att, t), 'chi_cosa');
  const p = { history: [{ date: '2026-01-01', mode: 'chi_lo_fa', setId: 'sa', total: 3 }, { date: '2026-01-02', mode: 'cosa_fa', setId: 'sa', total: 3 }, { date: '2026-01-03', mode: 'chi_cosa', setId: 'sa', total: 3 }] };
  assert.strictEqual(Pr.sedute(p, att, t).length, 3);
});

console.log(`\n${ok} riuscite, ${ko} fallite`);
process.exit(ko ? 1 : 0);
