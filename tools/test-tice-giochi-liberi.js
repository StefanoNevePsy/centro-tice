#!/usr/bin/env node
// Giochi senza set (topologia, pool, memoria di lavoro) collegati a target e attività con i loro parametri,
// e cerca-trova con qualsiasi set (node tools/test-tice-giochi-liberi.js)
'use strict';
const assert = require('assert');
const P = require('../js/tice-programma.js');
let ok = 0, ko = 0;
const prova = (n, f) => { try { f(); ok++; console.log('  ✓ ' + n); } catch (e) { ko++; console.log('  ✗ ' + n + '\n      ' + e.message); } };

function bambino() {
  const p = { history: [] };
  const att = P.nuovaAttivita(p, { nome: 'Concetti spaziali', target: 'Grande/piccolo' });
  P.aggiungiTarget(att, 'Vicino/lontano', true);
  const [t1, t2] = att.target;
  p.history.push(P.seduta(att, t1, { v: 4, x: 1 }, '2026-10-01T10:00:00Z'));
  p.history.push({ id: 'imp1', date: '2026-09-20T10:00:00Z', mode: 'quaderno', setName: 'Concetti spaziali · Grande/piccolo', correct: 3, total: 4, percentage: 75 });
  return { p, att, t1, t2 };
}

prova('giochi senza set: elenco e parametri', () => {
  assert.ok(P.eSenzaSet('topologia_comp') && P.eSenzaSet('memoria_lavoro') && P.eSenzaSet('pool_random') && P.eSenzaSet('go_nogo'));
  assert.ok(!P.eSenzaSet('tact') && !P.eSenzaSet('search_find') && !P.eSenzaSet('') && !P.eSenzaSet(null));
  assert.deepStrictEqual(P.parametriGioco('topologia_comp').map((d) => d.id), ['concetti', 'sub', 'hint', 'tag']);
  assert.deepStrictEqual(P.parametriGioco('memoria_lavoro').map((d) => d.id), ['tema', 'span']);
  assert.deepStrictEqual(P.parametriGioco('tact'), []);
  assert.deepStrictEqual(P.CONCETTI_TOPOLOGIA.map((c) => c[0]), ['vert', 'lat', 'dist', 'prof', 'cont', 'dim']);
});
prova('cerca-trova vale con qualsiasi set', () => {
  assert.ok(P.eOgniSet('search_find') && !P.eOgniSet('tact') && !P.eOgniSet('topologia_comp'));
});
prova('le opzioni si ripuliscono: solo quelle valide', () => {
  const o = P.normalizzaOpzioni('topologia_comp', { concetti: ['dim', 'dim', 'nonesiste'], sub: 'boh', hint: 'full', tag: ['  animali ', '', 'animali'], altro: 1 });
  assert.deepStrictEqual(o, { concetti: ['dim'], hint: 'full', tag: ['animali'] });
  assert.deepStrictEqual(P.normalizzaOpzioni('topologia_comp', { concetti: [] }), {});
  assert.deepStrictEqual(P.normalizzaOpzioni('memoria_lavoro', { tema: 'panino', span: '99' }), { tema: 'panino', span: 8 });
  assert.deepStrictEqual(P.normalizzaOpzioni('tact', { concetti: ['dim'] }), {});
});
prova('descrizione: «grande/piccolo»', () => {
  assert.strictEqual(P.descriviOpzioni('topologia_comp', { concetti: ['dim'] }), 'grande/piccolo');
  assert.strictEqual(P.descriviOpzioni('topologia_comp', { concetti: ['dist', 'dim'] }), 'vicino/lontano, grande/piccolo');
  assert.strictEqual(P.descriviOpzioni('topologia_comp', {}), '');
  assert.strictEqual(P.descriviOpzioni('memoria_lavoro', { span: 4 }), 'span 4');
});
prova('collegare un target a un gioco senza set: niente setId, parametri sul target, sedute tutte sue', () => {
  const { p, att, t1 } = bambino();
  const prima = P.sedute(p, att, t1).map((s) => s.id).sort();
  assert.strictEqual(prima.length, 2);
  P.collegaGioco(p, att, t1, 'topologia_comp', { concetti: ['dim'] });
  assert.ok(!t1.setId && !t1.setIds);
  assert.strictEqual(t1.mode, 'topologia_comp');
  assert.deepStrictEqual(t1.opzioniGioco, { concetti: ['dim'] });
  assert.strictEqual(t1.testo, 'Grande/piccolo');
  assert.deepStrictEqual(P.sedute(p, att, t1).map((s) => s.id).sort(), prima);
  assert.ok(P.sedute(p, att, t1).every((s) => s.targetId === t1.id));
  const g = P.giocoSenzaSet(att, t1);
  assert.strictEqual(g.mode, 'topologia_comp'); assert.deepStrictEqual(g.opz, { concetti: ['dim'] });
  assert.strictEqual(P.giocoSenzaSet(att, p.programma ? att.target[1] : att.target[1]), null, 'l\'altro target non è collegato');
});
prova('una seduta del gioco lanciato dal target (targetId, setId del gioco) è del target e di nessun altro', () => {
  const { p, att, t1, t2 } = bambino();
  P.collegaGioco(p, att, t1, 'topologia_comp', { concetti: ['dim'] });
  P.collegaGioco(p, att, t2, 'topologia_comp', { concetti: ['dist'] });
  p.history.push({ date: '2026-10-05T10:00:00Z', mode: 'topologia_comp', setId: 'topocomp_animali', setName: 'Pool: animali', correct: 7, total: 10, attivitaId: att.id, targetId: t1.id, fonte: 'app-gioco' });
  assert.strictEqual(P.sedute(p, att, t1).length, 3);
  assert.strictEqual(P.sedute(p, att, t2).length, 0);
  assert.strictEqual(P.sedute(p, att).length, 3);
});
prova('l\'attività con un gioco senza set: i target lo ereditano, il target può avere i suoi parametri', () => {
  const p = { history: [] };
  const att = P.nuovaAttivita(p, { nome: 'Spaziali', target: 'Sopra/sotto', mode: 'topologia_comp', opzioniGioco: { concetti: ['vert'], hint: 'off', zzz: 1 } });
  P.aggiungiTarget(att, { testo: 'Grande/piccolo', mode: 'topologia_comp', opzioniGioco: { concetti: ['dim'] } }, true);
  const [a, b] = att.target;
  assert.deepStrictEqual(att.opzioniGioco, { concetti: ['vert'], hint: 'off' });
  assert.deepStrictEqual(P.giocoSenzaSet(att, a).opz, { concetti: ['vert'], hint: 'off' });
  assert.deepStrictEqual(P.giocoSenzaSet(att, b).opz, { concetti: ['dim'], hint: 'off' }, 'il target cambia i concetti e tiene il resto');
});
prova('un\'attività con un gioco con set (o senza collegamento) non rende giocabili i target', () => {
  const p = { history: [] };
  const a1 = P.nuovaAttivita(p, { nome: 'Tact', target: 'Set 1', mode: 'tact' });
  assert.strictEqual(P.giocoSenzaSet(a1, a1.target[0]), null);
  const a2 = P.nuovaAttivita(p, { nome: 'Vecchia', target: 'X', mode: 'ricorda' });   // dati vecchi: nessun collegamento esplicito
  assert.strictEqual(P.giocoSenzaSet(a2, a2.target[0]), null);
});
prova('passare da un gioco senza set a un set e viceversa: sedute e nome restano, i parametri non restano', () => {
  const { p, att, t1 } = bambino();
  P.collegaGioco(p, att, t1, 'topologia_comp', { concetti: ['dim'] });
  P.collegaSet(p, att, t1, ['s1'], 'tact');
  assert.strictEqual(t1.setId, 's1'); assert.ok(!t1.opzioniGioco); assert.strictEqual(P.giocoSenzaSet(att, t1), null);
  assert.strictEqual(P.sedute(p, att, t1).length, 2);
  P.collegaGioco(p, att, t1, 'memoria_lavoro', { span: 4 });
  assert.ok(!t1.setId && t1.mode === 'memoria_lavoro' && t1.opzioniGioco.span === 4);
  assert.strictEqual(P.sedute(p, att, t1).length, 2);
});
prova('scollegare un gioco senza set: il target resta, con le sue sedute', () => {
  const { p, att, t1 } = bambino();
  P.collegaGioco(p, att, t1, 'topologia_comp', { concetti: ['dim'] });
  P.scollegaSet(p, att, t1);
  assert.ok(!t1.mode && !t1.opzioniGioco && !t1.setId);
  assert.strictEqual(t1.testo, 'Grande/piccolo');
  assert.strictEqual(P.sedute(p, att, t1).length, 2);
});
prova('un gioco con set non si collega come «senza set»', () => {
  const { p, att, t1 } = bambino();
  P.collegaGioco(p, att, t1, 'tact', {});
  assert.ok(!t1.mode);
});
prova('i dati vecchi non cambiano: un target collegato a un set resta com\'era', () => {
  const { p, att, t1 } = bambino();
  P.collegaSet(p, att, t1, ['s1'], 'search_find');
  assert.strictEqual(t1.setId, 's1'); assert.strictEqual(t1.mode, 'search_find');
  assert.strictEqual(P.modoTarget(att, t1), 'search_find');
  assert.strictEqual(P.giocoSenzaSet(att, t1), null);
});
prova('l\'unione fra dispositivi tiene mode e opzioniGioco del target (modifica da un lato, nessuna dall\'altro)', () => {
  const U = require('../js/tice-unisci.js');
  const { att } = bambino();
  const base = JSON.parse(JSON.stringify({ programma: { attivita: [att] }, history: [] }));
  const locale = JSON.parse(JSON.stringify(base)), remoto = JSON.parse(JSON.stringify(base));
  P.collegaGioco(locale, locale.programma.attivita[0], locale.programma.attivita[0].target[0], 'topologia_comp', { concetti: ['dim'] });
  const u = U.unisci(base, locale, remoto);
  const tt = u.programma.attivita[0].target[0];
  assert.strictEqual(tt.mode, 'topologia_comp'); assert.deepStrictEqual(tt.opzioniGioco, { concetti: ['dim'] }); assert.ok(!tt.setId);
});
console.log('\n' + ok + ' riuscite, ' + ko + ' fallite');
process.exit(ko ? 1 : 0);
