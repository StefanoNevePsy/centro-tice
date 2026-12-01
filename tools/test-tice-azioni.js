#!/usr/bin/env node
// «Chi fa cosa»: carte (soggetto + azione) con varianti, estrazione per le due dimensioni, field, avvisi, punteggi, dati vecchi (node tools/test-tice-azioni.js)
'use strict';
const assert = require('assert');
const Z = require('../js/tice-azioni.js');
const G = require('../js/tice-gioco.js');
const Pr = require('../js/tice-programma.js');
let ok = 0, ko = 0;
const prova = (n, f) => { try { f(); ok++; console.log('  ✓ ' + n); } catch (e) { ko++; console.log('  ✗ ' + n + '\n      ' + e.message); } };

// un generatore pseudo-casuale con seme, così le prove sono ripetibili
const seme = (s) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
let contaImg = 0;
const img = (label, soggetto, extra) => Object.assign({ label, url: 'data:x/' + label + soggetto + (contaImg++), soggetto }, extra || {});
const azioni = ['beve', 'mangia', 'dorme'], persone = ['nonno', 'mamma', 'bambino'];
// 3 soggetti × 3 azioni × 2 varianti = 18 immagini
const set = []; azioni.forEach((a) => persone.forEach((p) => { set.push(img(a, p)); set.push(img(a, p)); }));
const info = Z.costruisci(set);

prova('«chi_cosa» è la modalità; i nomi vecchi (chi_lo_fa, cosa_fa) sono alias', () => {
  assert.strictEqual(Z.eAzioneSoggetto('chi_cosa'), true);
  assert.strictEqual(Z.eAzioneSoggetto('chi_lo_fa'), true); assert.strictEqual(Z.eAzioneSoggetto('cosa_fa'), true);
  assert.strictEqual(Z.eAzioneSoggetto('ran'), false); assert.strictEqual(Z.eAzioneSoggetto('tact'), false);
  assert.strictEqual(Z.modoCanonico('chi_lo_fa'), 'chi_cosa'); assert.strictEqual(Z.modoCanonico('cosa_fa'), 'chi_cosa'); assert.strictEqual(Z.modoCanonico('tact'), 'tact');
});
prova('le carte sono coppie soggetto + azione; le immagini in più sono varianti', () => {
  assert.strictEqual(info.carte.length, 9); assert.strictEqual(info.soggetti.length, 3); assert.strictEqual(info.azioni.length, 3);
  assert.ok(info.carte.every((c) => c.varianti.length === 2));
  assert.ok(info.soggetti.every((s) => s.carte.length === 3)); assert.ok(info.azioni.every((a) => a.carte.length === 3));
  assert.strictEqual(info.immagini, 18); assert.strictEqual(info.senzaSoggetto + info.senzaAzione, 0);
});
prova('spazi e maiuscole non separano la stessa carta; nascoste e senza immagine sono ignorate', () => {
  const i = Z.costruisci([img('beve', 'Nonno'), img(' beve ', 'nonno '), { label: 'beve', soggetto: 'nonno', hidden: true, url: 'u' }, { label: 'beve', soggetto: 'nonno' }, img('mangia', 'mamma')]);
  assert.strictEqual(i.carte.length, 2); assert.strictEqual(i.carte.find((c) => c.azione === 'beve').varianti.length, 2); assert.strictEqual(i.immagini, 3);
});
prova('il campo «azione» vale più dell\'etichetta; senza, l\'azione è l\'etichetta', () => {
  assert.strictEqual(Z.azioneDi({ label: 'Il nonno beve', azione: 'beve' }), 'beve');
  assert.strictEqual(Z.azioneDi({ label: 'beve' }), 'beve'); assert.strictEqual(Z.azioneDi({ l: 'beve' }), 'beve'); assert.strictEqual(Z.azioneDi({ label: 'x', azione: '  ' }), 'x');
  const i = Z.costruisci([img('Il nonno beve', 'nonno', { azione: 'beve' }), img('La mamma beve', 'mamma', { azione: 'beve' })]);
  assert.strictEqual(i.azioni.length, 1); assert.strictEqual(i.azioni[0].carte.length, 2);
});

// ---------- varia SOGGETTO ----------
prova('varia soggetto: tutte le carte possono essere bersaglio; il field ha soggetti DIVERSI, tutti con la stessa azione', () => {
  assert.strictEqual(Z.bersagli(info, 'soggetto').length, 9);
  const r = seme(5);
  for (let k = 0; k < 200; k++) {
    const carta = info.carte[k % 9], t = Z.turno(info, 'soggetto', carta, 0, r);
    assert.strictEqual(t.campo.length, 3, 'tutti i soggetti che hanno l\'azione');
    assert.strictEqual(new Set(t.campo.map(Z.soggettoDi)).size, t.campo.length, 'nessun soggetto doppio');
    assert.ok(t.campo.every((x) => Z.azioneDi(x) === carta.azione), 'sempre la stessa azione');
    assert.ok(t.campo.includes(t.bers)); assert.strictEqual(Z.soggettoDi(t.bers), carta.soggetto); assert.strictEqual(t.fallback, false);
    assert.ok(carta.varianti.includes(t.bers), 'il bersaglio è una variante della sua carta');
    assert.strictEqual(t.dom.risposta, carta.soggetto); assert.strictEqual(t.dom.domanda, 'Chi ' + carta.azione + '?');
  }
});
prova('varia soggetto: cambiando soggetto può uscire una QUALSIASI variante di ogni altro soggetto', () => {
  const r = seme(11), viste = {};
  for (let k = 0; k < 300; k++) { const t = Z.turno(info, 'soggetto', info.carte[0], 0, r); t.campo.forEach((x) => { viste[x.url] = 1; }); }
  // carta 0 = nonno·beve; le sue 2 varianti + le 2 di mamma·beve + le 2 di bambino·beve
  assert.strictEqual(Object.keys(viste).length, 6, 'tutte le varianti delle tre carte «beve» sono uscite');
});
prova('varia soggetto: i soggetti vengono estratti da TUTTI quelli che hanno l\'azione (anche tanti)', () => {
  const tanti = []; ['nonno', 'mamma', 'bambino', 'zia', 'papà', 'sorella', 'cugino', 'amico'].forEach((p) => { tanti.push(img('beve', p)); tanti.push(img('mangia', p)); });
  const i = Z.costruisci(tanti), r = seme(3), usciti = new Set();
  for (let k = 0; k < 400; k++) { const t = Z.turno(i, 'soggetto', i.carte[0], 4, r); assert.strictEqual(t.campo.length, 4); assert.strictEqual(new Set(t.campo.map(Z.soggettoDi)).size, 4); t.campo.forEach((x) => usciti.add(Z.soggettoDi(x))); }
  assert.strictEqual(usciti.size, 8, 'nel tempo escono tutti gli otto soggetti');
});
prova('varia soggetto, nessun altro soggetto ha l\'azione: soggetti diversi con altre azioni, e lo segnala', () => {
  const i = Z.costruisci([img('beve', 'nonno'), img('mangia', 'mamma'), img('dorme', 'bambino'), img('mangia', 'bambino')]);
  const t = Z.turno(i, 'soggetto', i.carte[0], 0, seme(2));
  assert.strictEqual(t.fallback, true); assert.strictEqual(t.campo.length, 3);
  assert.strictEqual(new Set(t.campo.map(Z.soggettoDi)).size, 3, 'soggetti tutti diversi');
  assert.ok(t.campo.filter((x) => x !== t.bers).every((x) => Z.azioneDi(x) !== 'beve'));
  assert.ok(/Nessun altro soggetto/.test(t.dom.nota));
  assert.ok(Z.avvisi(i, 'soggetto').some((a) => /un solo soggetto/.test(a) && /beve/.test(a)));
});
prova('varia soggetto: con meno di 2 soggetti non c\'è niente da giocare', () => {
  const i = Z.costruisci([img('beve', 'nonno'), img('mangia', 'nonno')]);
  assert.strictEqual(Z.bersagli(i, 'soggetto').length, 0); assert.ok(/2 soggetti/.test(Z.perche(i, 'soggetto')));
});

// ---------- varia AZIONE ----------
prova('varia azione: lo stesso soggetto con azioni diverse, ognuna con una variante a caso', () => {
  assert.strictEqual(Z.bersagli(info, 'azione').length, 9);
  const r = seme(9), viste = {};
  for (let k = 0; k < 300; k++) {
    const carta = info.carte[k % 9], t = Z.turno(info, 'azione', carta, 0, r);
    assert.strictEqual(t.campo.length, 3);
    assert.ok(t.campo.every((x) => Z.soggettoDi(x) === carta.soggetto), 'sempre lo stesso soggetto');
    assert.strictEqual(new Set(t.campo.map(Z.azioneDi)).size, 3, 'nessuna azione doppia');
    assert.ok(carta.varianti.includes(t.bers)); assert.strictEqual(t.fallback, false);
    assert.strictEqual(t.dom.risposta, carta.azione); assert.ok(t.dom.domanda.indexOf('«' + carta.soggetto + '» cosa fa?') === 0);
    if (carta === info.carte[0]) t.campo.forEach((x) => { viste[x.url] = 1; });
  }
  assert.strictEqual(Object.keys(viste).length, 6, 'tutte le varianti delle tre azioni del nonno');
});
prova('varia azione: i soggetti con una sola azione non sono bersagli, e l\'avviso lo dice', () => {
  const i = Z.costruisci([img('beve', 'nonno'), img('mangia', 'nonno'), img('beve', 'mamma')]);
  assert.deepStrictEqual(Z.bersagli(i, 'azione').map((c) => c.soggetto), ['nonno', 'nonno']);
  assert.ok(Z.avvisi(i, 'azione').some((a) => /mamma/.test(a) && /una sola azione/.test(a)));
  assert.strictEqual(Z.bersagli(Z.costruisci([img('beve', 'a'), img('beve', 'b')]), 'azione').length, 0);
  assert.ok(/2 azioni diverse/.test(Z.perche(Z.costruisci([img('beve', 'a'), img('beve', 'b')]), 'azione')));
});

// ---------- field ----------
prova('il Field limita le carte (0 = tutte), mai oltre le disponibili, almeno 2', () => {
  const c = info.carte[0], r = seme(4);
  assert.strictEqual(Z.turno(info, 'soggetto', c, 2, r).campo.length, 2);
  assert.strictEqual(Z.turno(info, 'azione', c, 3, r).campo.length, 3);
  assert.strictEqual(Z.turno(info, 'soggetto', c, 20, r).campo.length, 3);
  assert.strictEqual(Z.turno(info, 'soggetto', c, 1, r).campo.length, 2, 'almeno un distrattore');
  assert.strictEqual(Z.turno(info, 'azione', c, 0, r).campo.length, 3);
});
prova('il bersaglio cade in posizioni diverse del field', () => {
  const r = seme(8), pos = new Set();
  for (let k = 0; k < 100; k++) { const t = Z.turno(info, 'soggetto', info.carte[0], 0, r); pos.add(t.campo.indexOf(t.bers)); }
  assert.strictEqual(pos.size, 3);
});

// ---------- il mazzo ----------
prova('ogni giro contiene tutti i bersagli una volta; mai lo stesso due volte di fila, nemmeno fra giri', () => {
  const m = Z.nuovoMazzo(), r = seme(21), lista = Z.bersagli(info, 'soggetto'), usciti = [];
  for (let k = 0; k < lista.length * 6; k++) usciti.push(Z.estrai(m, lista, r).key);
  for (let g = 0; g < 6; g++) assert.strictEqual(new Set(usciti.slice(g * 9, g * 9 + 9)).size, 9, 'giro ' + g);
  usciti.forEach((k, i) => { if (i) assert.notStrictEqual(k, usciti[i - 1]); });
  const due = Z.nuovoMazzo(), l2 = lista.slice(0, 2), u2 = []; for (let k = 0; k < 20; k++) u2.push(Z.estrai(due, l2, r).key);
  u2.forEach((k, i) => { if (i) assert.notStrictEqual(k, u2[i - 1]); });
});
prova('cambiando dimensione (mazzo nuovo, «ultimo» condiviso) la stessa carta non esce due volte di fila', () => {
  const r = seme(30);
  for (let prova = 0; prova < 200; prova++) {
    const ms = Z.nuovoMazzo(), ma = Z.nuovoMazzo();
    let ultimo = null; const usciti = [];
    for (let k = 0; k < 40; k++) {
      const quale = r() < 0.4 ? 'azione' : 'soggetto', m = quale === 'azione' ? ma : ms;
      m.ultimo = ultimo; const c = Z.estrai(m, Z.bersagli(info, quale), r); ultimo = c.key; usciti.push(c.key);
    }
    usciti.forEach((k, i) => { if (i) assert.notStrictEqual(k, usciti[i - 1], 'prova ' + prova + ' turno ' + i); });
  }
});

// ---------- la domanda ----------
prova('domanda e risposta attesa per chi somministra, nelle due dimensioni', () => {
  const c = { soggetto: 'nonno', azione: 'beve' };
  const a = Z.domanda('soggetto', c), b = Z.domanda('azione', c);
  assert.strictEqual(a.domanda, 'Chi beve?'); assert.strictEqual(a.risposta, 'nonno'); assert.strictEqual(a.varia, 'soggetto');
  assert.strictEqual(b.domanda, '«nonno» cosa fa?'); assert.strictEqual(b.risposta, 'beve'); assert.strictEqual(b.varia, 'azione');
  assert.strictEqual(Z.domanda('soggetto', { soggetto: 'nonno', azione: 'mangia la mela' }).domanda, 'Chi mangia la mela?');
  assert.strictEqual(Z.domanda('soggetto', { soggetto: 'nonno', azione: 'bere' }).domanda, 'Chi lo fa: «bere»?', 'un infinito in una parola si legge meglio così');
  assert.strictEqual(Z.variaValida('azione'), 'azione'); assert.strictEqual(Z.variaValida('boh'), 'soggetto'); assert.strictEqual(Z.variaValida(null), 'soggetto');
});
prova('lo stimolo è la coppia azione · soggetto', () => {
  assert.strictEqual(Z.etichetta(img('beve', 'nonno')), 'beve · nonno');
  assert.strictEqual(Z.etichetta({ label: 'Il nonno beve', azione: 'beve', soggetto: 'nonno' }), 'beve · nonno');
  assert.strictEqual(Z.etichetta({ l: 'corre', soggetto: ' zio ' }), 'corre · zio');
});

// ---------- avvisi ----------
prova('avvisi: immagini senza soggetto o senza azione, escluse e contate', () => {
  const i = Z.costruisci([img('beve', 'nonno'), img('beve', 'mamma'), img('beve', ''), img('mangia', ''), { label: '', soggetto: 'zia', url: 'u1' }, { soggetto: 'zio', url: 'u2' }]);
  assert.strictEqual(i.senzaSoggetto, 2); assert.strictEqual(i.senzaAzione, 2); assert.strictEqual(i.carte.length, 2);
  const a = Z.avvisi(i, 'soggetto').join(' | ');
  assert.ok(/2 immagini senza soggetto escluse/.test(a)); assert.ok(/2 immagini senza azione escluse/.test(a));
  assert.deepStrictEqual(Z.avvisi(info, 'soggetto'), []); assert.deepStrictEqual(Z.avvisi(info, 'azione'), []);
  assert.ok(/immagine senza soggetto esclusa/.test(Z.avvisi(Z.costruisci([img('beve', ''), img('beve', 'a'), img('beve', 'b')]), 'soggetto')[0]));
});
prova('perché non si gioca: set senza soggetti', () => {
  const i = Z.costruisci([img('beve', ''), img('mangia', '')]);
  assert.strictEqual(Z.bersagli(i, 'soggetto').length, 0); assert.strictEqual(Z.bersagli(i, 'azione').length, 0); assert.ok(/soggetto/.test(Z.perche(i, 'soggetto')));
});

// ---------- editor ----------
prova('organizza per l\'editor: soggetti, azioni e indici delle varianti (anche immagini senza url)', () => {
  const items = [img('beve', 'nonno'), img('mangia', 'mamma'), { label: 'beve', soggetto: 'nonno' }, img('beve', ''), img('', 'zia'), img('dorme', 'nonno')];
  const o = Z.organizza(items);
  assert.deepStrictEqual(o.soggetti.map((s) => s.nome), ['', 'nonno', 'mamma', 'zia'], 'quelli senza soggetto in testa');
  const nonno = o.soggetti.find((s) => s.nome === 'nonno');
  assert.deepStrictEqual(nonno.azioni.map((a) => [a.nome, a.idx]), [['beve', [0, 2]], ['dorme', [5]]]);
  assert.strictEqual(o.mancanti.senzaSoggetto, 1); assert.strictEqual(o.mancanti.senzaAzione, 1);
  assert.deepStrictEqual(o.mancanti.soggettiUnaAzione, ['mamma']);
  assert.ok(o.mancanti.azioniUnSoggetto.includes('mangia'));
});
prova('suggerimenti dell\'editor: soggetti e azioni già usati, dal più usato', () => {
  assert.deepStrictEqual(Z.soggettiUsati(set).sort(), ['bambino', 'mamma', 'nonno']);
  assert.deepStrictEqual(Z.soggettiUsati([img('a', 'Nonno'), img('b', 'nonno'), img('c', 'zia'), img('d', '')]), ['Nonno', 'zia']);
  assert.deepStrictEqual(Z.azioniUsate([img('beve', 'a'), img('beve', 'b'), img('mangia', 'a'), { label: 'Il nonno dorme', azione: 'dorme' }]), ['beve', 'dorme', 'mangia']);
});

// ---------- punteggi e dettaglio ----------
const turno = (k, a, s, extra) => Object.assign({ chiave: 'cf_' + k, label: s ? a + ' · ' + s : a, azione: a, soggetto: s }, extra || {});
prova('punteggio e dettaglio per stimolo, con la dimensione che variava (un solo set: niente per set)', () => {
  const t = [turno(1, 'beve', 'nonno', { varia: 'soggetto' }), turno(2, 'mangia', 'mamma', { varia: 'azione' }), turno(3, 'beve', 'bambino', { varia: 'soggetto' }), turno(4, 'dorme', 'nonno')];
  const r = Z.riepilogo(t, { cf_1: true, cf_2: false, cf_3: 'prompt' }, []);
  assert.deepStrictEqual([r.v, r.p, r.x, r.tot], [1, 1, 1, 3], 'il turno 4 non è stato segnato');
  assert.deepStrictEqual(r.itemDetails.map((d) => [d.label, d.result, d.varia]), [['beve · nonno', true, 'soggetto'], ['mangia · mamma', false, 'azione'], ['beve · bambino', 'prompt', 'soggetto']]);
  assert.deepStrictEqual(r.setBreakdown, []);
  assert.strictEqual(r.itemDetails[0].azione, 'beve'); assert.strictEqual(r.itemDetails[0].soggetto, 'nonno');
  assert.ok(r.itemDetails.every((d) => d.setId === undefined));
});
prova('un turno annullato (risultato tolto) non conta', () => {
  const r = Z.riepilogo([turno(1, 'beve', 'nonno'), turno(2, 'mangia', 'mamma')], { cf_2: true }, []);
  assert.deepStrictEqual([r.v, r.tot, r.itemDetails.length], [1, 1, 1]);
});
prova('più set insieme: totale unico, dettaglio per set e per stimolo con il set di ciascuno', () => {
  const A = { setId: 'sa', setName: 'Azioni A', setCat: 'Verbi' }, B = { setId: 'sb', setName: 'Azioni B', setCat: 'Verbi' };
  const t = [turno(1, 'beve', 'nonno', A), turno(2, 'beve', 'mamma', B), turno(3, 'mangia', 'nonno', A), turno(4, 'mangia', 'bimbo', B), turno(5, 'dorme', 'nonno', A)];
  const r = Z.riepilogo(t, { cf_1: true, cf_2: false, cf_3: 'prompt', cf_4: true, cf_5: true }, ['sa', 'sb']);
  assert.deepStrictEqual([r.v, r.p, r.x, r.tot], [3, 1, 1, 5]);
  assert.deepStrictEqual(r.setBreakdown.map((s) => [s.setId, s.correct, s.prompts, s.incorrect, s.total, s.percentage]), [['sa', 2, 1, 0, 3, 67], ['sb', 1, 0, 1, 2, 50]]);
  assert.strictEqual(r.setBreakdown.reduce((n, s) => n + s.correct, 0), r.v, 'la somma dei set è il totale');
  assert.ok(r.itemDetails.every((d) => d.setId && d.setName && d.label));
  assert.deepStrictEqual(G.stimoliDelSet({ itemDetails: r.itemDetails }, 'sb').map((d) => d.label), ['beve · mamma', 'mangia · bimbo']);
  assert.deepStrictEqual(Z.riepilogo(t, { cf_1: true, cf_2: true }, ['sb', 'sa']).setBreakdown.map((s) => s.setId), ['sb', 'sa']);
  assert.deepStrictEqual(Z.riepilogo(t, { cf_2: true }, ['sa', 'sb']).setBreakdown.map((s) => s.setId), ['sb']);
  assert.ok(G.haDettaglioPerSet({ setBreakdown: r.setBreakdown }));
});
prova('più set insieme: soggetti e varianti di set diversi si mescolano nelle stesse carte', () => {
  const sa = [img('beve', 'nonno', { _setId: 'sa' }), img('beve', 'mamma', { _setId: 'sa' })];
  const sb = [img('beve', 'nonno', { _setId: 'sb' }), img('beve', 'bimbo', { _setId: 'sb' }), img('mangia', 'bimbo', { _setId: 'sb' })];
  const i = Z.costruisci(sa.concat(sb));
  assert.strictEqual(i.carte.length, 4); assert.deepStrictEqual(i.carte[0].varianti.map((v) => v._setId), ['sa', 'sb'], 'nonno·beve ha una variante per set');
  assert.strictEqual(i.azioni.find((a) => a.nome === 'beve').carte.length, 3, 'tre soggetti con «beve», da due set');
  const t = Z.turno(i, 'soggetto', i.carte[0], 0, seme(1));
  assert.strictEqual(t.campo.length, 3); assert.ok(new Set(t.campo.map((x) => x._setId)).size >= 1);
});

prova('le raccolte separano i lati e ignorano carte combinate, nascoste o incomplete', () => {
  const soggetto = { ruoloChiFaCosa: 'soggetto', label: 'Nonna', url: 'nonna', variantiChiFaCosa: ['nonna', 'nonna2'] };
  const azione = { ruoloChiFaCosa: 'azione', label: 'Legge', variantiChiFaCosa: ['libro'] };
  const pool = Z.raccolte([soggetto, azione, set[0], { ...soggetto, hidden: true }, { ...azione, label: ' ' }]);
  assert.deepStrictEqual(pool.soggetto.map(c => c.item), [soggetto]);
  assert.deepStrictEqual(pool.azione.map(c => c.item), [azione]);
  assert.deepStrictEqual(pool.soggetto[0].foto.map(f => f.url), ['nonna', 'nonna2']);
  assert.strictEqual(Z.haCarteSeparate([set[0]]), false);
  assert.strictEqual(Z.haCarteSeparate([soggetto]), true);
});
prova('la pesca raggiunge ogni immagine della raccolta, comprese le varianti, senza ripetere subito la stessa', () => {
  const { soggetto } = Z.raccolte([
    { ruoloChiFaCosa: 'soggetto', label: 'Nonna', url: 'nonna1', variantiChiFaCosa: ['nonna2', 'nonna3'] },
    { ruoloChiFaCosa: 'soggetto', label: 'Nonno', url: 'nonno1', variantiChiFaCosa: ['nonno2'] },
    { ruoloChiFaCosa: 'soggetto', label: 'Cane', url: 'cane' },
  ]);
  let corrente;
  const estratte = new Set(), rnd = seme(123);
  for (let i = 0; i < 100; i++) {
    const nuova = Z.pescaCarta(soggetto, corrente, rnd);
    assert.notStrictEqual(nuova.foto, corrente?.foto);
    estratte.add(nuova.foto.url);
    corrente = nuova;
  }
  assert.deepStrictEqual([...estratte].sort(), ['cane', 'nonna1', 'nonna2', 'nonna3', 'nonno1', 'nonno2']);
});
prova('una carta con varianti può cambiare immagine anche da sola; una carta singola resta disponibile', () => {
  const { soggetto, azione } = Z.raccolte([
    { ruoloChiFaCosa: 'soggetto', label: 'Gatto', url: 'gatto1', variantiChiFaCosa: ['gatto2'] },
    { ruoloChiFaCosa: 'azione', label: 'Dorme', url: 'letto' },
  ]);
  const gatto = Z.pescaCarta(soggetto, null, () => 0);
  assert.strictEqual(Z.pescaCarta(soggetto, gatto, () => 0).foto.url, 'gatto2');
  const dorme = Z.pescaCarta(azione, null, () => 0);
  assert.strictEqual(Z.puoCambiare(azione, dorme), false);
  assert.strictEqual(Z.pescaCarta(azione, dorme), dorme);
});

// ---------- compatibilità con i dati vecchi ----------
prova('una seduta del vecchio «Chi lo fa?» / «Cosa fa?» è una seduta di gioco; i modi dei set vecchi valgono per «Chi fa cosa»', () => {
  ['chi_lo_fa', 'cosa_fa', 'chi_cosa'].forEach((m) => assert.strictEqual(G.eSedutaGioco({ date: new Date().toISOString(), mode: m, total: 4, correct: 3, setId: 'sa', setName: 'A' }), true, m));
  assert.deepStrictEqual(G.modiDelSet(['tact', 'chi_lo_fa', 'cosa_fa']).sort(), ['chi_cosa', 'intensive_tact', 'tact']);
  assert.deepStrictEqual(G.modiDelSet(['chi_cosa']), ['chi_cosa']);
  assert.deepStrictEqual(G.modiDelSet(['cosa_fa']), ['chi_cosa']);
});
prova('un target del programma con il gioco vecchio si legge come «chi_cosa» e riconosce le sedute vecchie e nuove', () => {
  const att = { id: 'a1', nome: 'Azioni', mode: 'chi_lo_fa' }, t = { id: 't1', testo: 'Azioni A', setId: 'sa', mode: 'cosa_fa' };
  assert.strictEqual(Pr.modoTarget(att, t), 'chi_cosa'); assert.strictEqual(Pr.modoTarget(att, { id: 't2' }), 'chi_cosa');
  const p = { history: [{ date: '2026-01-01', mode: 'chi_lo_fa', setId: 'sa', total: 3 }, { date: '2026-01-02', mode: 'cosa_fa', setId: 'sa', total: 3 }, { date: '2026-01-03', mode: 'chi_cosa', setId: 'sa', total: 3 }, { date: '2026-01-03', mode: 'tact', setId: 'sa', total: 3 }] };
  assert.strictEqual(Pr.sedute(p, att, t).length, 3);
});
prova('anche un itemDetails vecchio («bere · nonno», senza «varia») si legge senza errori nei riepiloghi', () => {
  const vecchia = { mode: 'chi_lo_fa', itemDetails: [{ label: 'bere · nonno', azione: 'bere', soggetto: 'nonno', result: true }, { label: 'bere · mamma', azione: 'bere', soggetto: 'mamma', result: false }] };
  assert.deepStrictEqual(G.stimoliDelSet(vecchia, undefined).map((d) => d.label).length >= 0, true);
  assert.ok(vecchia.itemDetails.every((d) => d.varia === undefined && d.label));
});
console.log(`\n${ok} riuscite, ${ko} fallite`);
process.exit(ko ? 1 : 0);
