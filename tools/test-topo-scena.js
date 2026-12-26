#!/usr/bin/env node
// Topologia compositiva: le scene di dentro/fuori e davanti/dietro (js/topo-scena.js) devono mostrare
// DAVVERO la relazione, con soggetti di ogni forma e su ogni schermo. Solo geometria e pixel, niente browser.
const assert = require('assert');
const T = require('../js/topo-scena.js');
let n = 0; const prova = (nome, f) => { f(); n++; console.log('ok  ' + nome); };

const schermi = [[900, 560], [390, 600], [700, 300], [1280, 800], [320, 240]];
const piena = (w, h) => ({ w: 24, h: 24, d: new Uint8Array(576).fill(1) });
const tondo = () => { const d = new Uint8Array(1024); for (let i = 0; i < 1024; i++) d[i] = (i % 32 - 15.5) ** 2 + ((i >> 5) - 15.5) ** 2 < 250 ? 1 : 0; return { w: 32, h: 32, d }; };
// un animale di profilo: la testa sta in alto a destra
const profilo = () => { const w = 48, h = 30, d = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = (y >= 11 && y < 22 && x < 36) || (y >= 22 && ((x > 2 && x < 7) || (x > 28 && x < 33))) || (x - 39) ** 2 + (y - 8) ** 2 < 64 ? 1 : 0; return { w, h, d }; };
const soggetti = { quadrato: { w: 100, h: 100, m: piena() }, tondo: { w: 100, h: 100, m: tondo() }, alto: { w: 45, h: 200, m: piena() }, largo: { w: 220, h: 100, m: piena() }, profilo: { w: 192, h: 120, m: profilo() } };
const nelloSchermo = (r, W, H, chi) => assert.ok(r.x >= -1 && r.y >= -1 && r.x + r.w <= W + 1 && r.y + r.h <= H + 1, chi + ' esce dallo schermo: ' + JSON.stringify(r));
const ogni = (f) => { for (const [W, H] of schermi) for (const [ns, s] of Object.entries(soggetti)) f(W, H, s, ns); };

prova('dentro: il soggetto è nella bocca, spunta ma in parte sparisce, e non buca il fondo né le pareti', () => ogni((W, H, s, ns) => {
  for (const [k, c] of Object.entries(T.CONTENITORI)) {
    const r = T.scenaDentro(c, s, W, H), chi = `${k}/${ns}/${W}x${H}`;
    nelloSchermo(r.sog, W, H, chi);
    const px = (x) => r.cont.x + x * r.scala, py = (y) => r.cont.y + y * r.scala;
    if (c.zona) {
      assert.ok(r.sog.x >= px(c.zona.x) - 0.5 && r.sog.x + r.sog.w <= px(c.zona.x + c.zona.w) + 0.5 && r.sog.y >= py(c.zona.y) - 0.5 && r.sog.y + r.sog.h <= py(c.zona.y + c.zona.h) + 0.5, chi + ': deve stare tutto nello spazio interno');
      assert.ok(r.sog.w >= c.zona.w * r.scala * 0.8 || r.sog.h >= c.zona.h * r.scala * 0.8, chi + ': deve riempirlo');
    } else {
      assert.ok(r.sog.x >= px(c.bocca.cx - c.bocca.rx) && r.sog.x + r.sog.w <= px(c.bocca.cx + c.bocca.rx), chi + ': più largo della bocca');
      assert.ok(r.visibile >= 0.55 && r.visibile <= 0.85, chi + ': visibile ' + r.visibile);
      assert.ok(r.sog.y < r.orlo && r.sog.y + r.sog.h > r.orlo && r.sog.y + r.sog.h < py(c.base), chi + ': attraversa l\'orlo, non il fondo');
    }
  }
}));
prova('fuori: accanto al contenitore, sullo stesso terreno, staccato; esce da tutti e due i lati', () => {
  const lati = new Set();
  ogni((W, H, s, ns) => { for (const [k, c] of Object.entries(T.CONTENITORI)) for (const seme of [1, 2, 99, 123456]) {
    const r = T.scenaFuori(c, s, W, H, T.caso(seme)), chi = `${k}/${ns}/${W}x${H}`;
    nelloSchermo(r.sog, W, H, chi);
    const sx = r.cont.x + c.box[0] * r.scala, dx = sx + c.box[2] * r.scala, aDestra = r.sog.x > dx;
    lati.add(aDestra); assert.ok((aDestra ? r.sog.x - dx : sx - r.sog.x - r.sog.w) > c.box[2] * r.scala * 0.1, chi + ': troppo vicino');
    assert.ok(Math.abs(r.sog.y + r.sog.h - r.q.terra) < 1 && Math.abs(r.cont.y + c.base * r.scala - r.q.terra) < 1, chi + ': stessa terra');
  } });
  assert.strictEqual(lati.size, 2);
  let sx = 0; for (let i = 1; i <= 1000; i++) sx += T.caso(i * 7919)() < 0.5 ? 1 : 0; assert.ok(sx > 420 && sx < 580, 'lato sbilanciato: ' + sx);
});
const oggetti = { basso: { w: 460, h: 240, m: piena() }, alto: { w: 200, h: 420, m: piena() }, tondo: { w: 300, h: 300, m: tondo() } };
prova('dietro: coperto in parte dall\'oggetto, testa in vista, poggia più lontano', () => ogni((W, H, s, ns) => {
  for (const [k, o] of Object.entries(oggetti)) for (const seme of [1, 5]) {
    const r = T.scenaProfondita('dietro', o, s, W, H, T.caso(seme)), chi = `${k}/${ns}/${W}x${H}`;
    nelloSchermo(r.sog, W, H, chi); nelloSchermo(r.ogg, W, H, chi);
    const c = T.coperta(s.m, r.sog, o.m, r.ogg);
    assert.ok(c.parte >= 0.2 && c.parte <= 0.72, chi + ': coperto ' + c.parte); assert.ok(c.testa <= 0.6, chi + ': testa coperta ' + c.testa);
    assert.ok(r.terraSog < r.terraOgg, chi);
  }
}));
prova('dietro un oggetto basso si spunta da sopra; di profilo si vede la testa, da qualunque lato si parta', () => {
  const r = T.scenaProfondita('dietro', oggetti.basso, soggetti.quadrato, 900, 560, T.caso(1));
  assert.ok(r.sog.y < r.ogg.y && r.sog.x > r.ogg.x && r.sog.x + r.sog.w < r.ogg.x + r.ogg.w);
  for (let seme = 1; seme < 9; seme++) assert.ok(T.scenaProfondita('dietro', oggetti.alto, soggetti.profilo, 900, 560, T.caso(seme)).testa > 0.85, 'seme ' + seme);
});
prova('davanti: il soggetto è intero, copre un po\' l\'oggetto che resta riconoscibile, poggia più vicino', () => ogni((W, H, s, ns) => {
  for (const [k, o] of Object.entries(oggetti)) {
    const r = T.scenaProfondita('davanti', o, s, W, H, T.caso(3)), chi = `${k}/${ns}/${W}x${H}`;
    nelloSchermo(r.sog, W, H, chi); nelloSchermo(r.ogg, W, H, chi);
    const c = T.coperta(o.m, r.ogg, s.m, r.sog);
    assert.ok(c.parte > 0.03 && c.parte <= 0.5, chi + ': oggetto coperto ' + c.parte); assert.ok(T.coperta(s.m, r.sog, o.m, r.ogg).parte > 0.3, chi + ': deve stare davanti, non accanto');
    assert.ok(r.terraSog > r.terraOgg, chi);
  }
}));
prova('lo stesso turno dà sempre la stessa scena; una sagoma impossibile non blocca il gioco', () => {
  const f = () => JSON.stringify(T.scenaProfondita('dietro', oggetti.tondo, soggetti.alto, 800, 500, T.caso(42)));
  assert.strictEqual(f(), f());
  const vuota = { w: 10, h: 10, m: { w: 2, h: 2, d: [0, 0, 0, 0] } };
  for (const rel of ['davanti', 'dietro']) { const r = T.scenaProfondita(rel, oggetti.alto, vuota, 800, 500, T.caso(1)); assert.ok(r.sog.w > 0 && isFinite(r.sog.x)); }
});
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4); return d; };
prova('sfondo uniforme tolto solo da fuori (il bianco dentro la figura resta); le foto e i ritagli non si toccano', () => {
  const anello = img(60, 60, (x, y) => { const r = Math.hypot(x - 30, y - 30); return r < 20 && r > 12 ? [200, 30, 30, 255] : [255, 255, 255, 255]; });
  assert.strictEqual(T.togliSfondo(anello, 60, 60), true);
  assert.strictEqual(anello[3], 0); assert.strictEqual(anello[(30 * 60 + 30) * 4 + 3], 255);
  const r = T.ingombro(anello, 60, 60); assert.ok(r.x >= 9 && r.w <= 42 && r.h <= 42, JSON.stringify(r));
  assert.strictEqual(T.togliSfondo(img(40, 40, (x, y) => [x * 6, y * 6, 90, 255]), 40, 40), false);
  assert.strictEqual(T.togliSfondo(img(40, 40, (x, y) => (x > 10 && x < 30 ? [9, 9, 9, 255] : [0, 0, 0, 0])), 40, 40), false);
  assert.strictEqual(T.togliSfondo(img(40, 40, () => [255, 255, 255, 255]), 40, 40), false, 'immagine tutta bianca: resta intera');
});
prova('scontornata con puntini lontani: contano solo la figura e i suoi pezzi grandi', () => {
  const d = img(100, 100, (x, y) => [200, 0, 0, (x >= 30 && x < 70 && y >= 30 && y < 70) || (x === 2 && y === 95) || (x > 74 && x < 82 && y > 40 && y < 48) ? 255 : 0]);
  assert.strictEqual(T.togliPuntini(d, 100, 100), 1);
  const r = T.ingombro(d, 100, 100); assert.deepStrictEqual([r.x, r.y, r.w, r.h], [30, 30, 52, 40]);
});
prova('contenitore vero: la bocca si legge dalla parte davanti dipinta, anche se decentrata e con l\'orlo curvo', () => {
  const m = img(200, 100, (x, y) => [0, 0, 0, x >= 100 && x < 180 && y >= 40 + 12 * (1 - ((x - 140) / 40) ** 2) && y < 90 ? 255 : 0]);
  const b = T.boccaDaMaschera(m, 200, 100);
  assert.ok(Math.abs(b.bocca.cx - 140) < 3 && Math.abs(b.bocca.rx - 40) < 4 && Math.abs(b.bocca.y - 41) < 3 && Math.abs(b.bocca.ry - 11) < 3 && b.base === 90, JSON.stringify(b));
  assert.strictEqual(T.boccaDaMaschera(img(10, 10, () => [0, 0, 0, 0]), 10, 10), null);
});
prova('i contenitori e gli oggetti escono tutti prima di ripetersi, mai due volte di fila; disegni completi', () => {
  const pesca = T.sacchetto(), k = Object.keys(T.SCHERMI); let prima = null;
  for (let g = 0; g < 30; g++) { const giro = k.map(() => { const x = pesca('a', k); assert.notStrictEqual(x, prima); return (prima = x); }); assert.strictEqual(new Set(giro).size, k.length); }
  assert.ok(Object.keys(T.CONTENITORI).length >= 10 && k.length >= 8);
  for (const c of Object.values(T.CONTENITORI)) { assert.ok(c.label && c.dietro && c.davanti && c.interno && (c.bocca || c.zona)); assert.ok(!/NaN|undefined/.test(T.svgDi(c, 'dietro') + T.svgDi(c, 'davanti'))); }
  for (const o of Object.values(T.SCHERMI)) assert.ok(o.label && !/NaN|undefined/.test(T.svgDi(o, 'svg')));
});
console.log('\n' + n + ' riuscite, 0 fallite');
