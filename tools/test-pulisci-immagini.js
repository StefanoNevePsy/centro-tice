#!/usr/bin/env node
// Togliere le scritte dalle immagini: parte pura, su immagini disegnate qui.
'use strict';
const P = require('../js/pulisci-immagini.js');
let n = 0, f = 0; const ok = (c, m) => { n++; if (!c) f++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const W = 200, H = 200;
const foglio = (c) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) d.set(c || [255, 255, 255, 255], i * 4); return d; };
const rett = (d, x, y, w, h, c) => { for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) d.set(c || [40, 40, 40, 255], (v * W + u) * 4); };
const parola = (d, x, y, k) => { for (let i = 0; i < k; i++) rett(d, x + i * 12, y, 8, 14); };
const px = (d, x, y) => [...d.slice((y * W + x) * 4, (y * W + x) * 4 + 4)].join();
const pulisci = (d) => { const a = P.analizza(d, W, H), g = P.scritte(a), m = new Uint8Array(W * H); g.forEach((x) => P.mascheraGruppo(d, a, x, m)); P.riempi(d, W, H, m, a.sfondo); return g.length; };

{ const d = foglio(); rett(d, 60, 50, 80, 90, [200, 100, 30, 255]); rett(d, 50, 168, 100, 24, [240, 240, 240, 255]); parola(d, 60, 172, 6);
  ok(pulisci(d) === 1 && px(d, 62, 175) === '255,255,255,255', 'parola sotto la figura: trovata e tolta');
  ok(px(d, 52, 170) === '255,255,255,255' || px(d, 57, 170) === '255,255,255,255', 'tolto anche il riquadro sbiadito attorno'); ok(px(d, 100, 100) === '200,100,30,255', 'la figura non cambia'); }
{ const d = foglio(); rett(d, 60, 50, 80, 90); parola(d, 40, 10, 8); parola(d, 60, 172, 6); ok(pulisci(d) === 2, 'titolo sopra e parola sotto'); }
{ const d = foglio(); rett(d, 10, 80, 45, 50); rett(d, 75, 80, 45, 50); rett(d, 140, 80, 45, 50); ok(pulisci(d) === 0, 'tre pulcini: niente da togliere'); }
{ const d = foglio(); rett(d, 60, 50, 80, 90); rett(d, 70, 20, 5, 9); rett(d, 120, 30, 5, 9); ok(pulisci(d) === 0, 'due gocce sparse non sono una scritta'); }
{ const d = foglio([0, 0, 0, 0]); rett(d, 60, 50, 80, 90); parola(d, 60, 172, 6); ok(pulisci(d) === 1 && px(d, 62, 175) === '0,0,0,0', 'sfondo trasparente: resta trasparente'); }
{ const d = foglio(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set([x, y, 100, 255], (y * W + x) * 4); ok(P.analizza(d, W, H) === null, 'sfondo non uniforme: si lascia al pennello');
  rett(d, 90, 90, 12, 12, [0, 0, 0, 255]); const m = new Uint8Array(W * H); for (let y = 88; y < 104; y++) for (let x = 88; x < 104; x++) m[y * W + x] = 1; P.riempi(d, W, H, m, null);
  const c = px(d, 96, 96).split(',').map(Number); ok(Math.abs(c[0] - 96) < 12 && Math.abs(c[1] - 96) < 12, 'il pennello sfuma con i colori intorno (' + c + ')'); }
{ const d = foglio(); rett(d, 60, 50, 80, 90); parola(d, 60, 172, 6); const a = P.analizza(d, W, H); ok(P.tocca(a, 64, 178).gruppo.quanti === 6 && P.tocca(a, 100, 100).figura && P.tocca(a, 10, 10) === null, 'il tocco distingue scritta, figura e vuoto'); }
console.log(`\n${n - f} riuscite, ${f} fallite`); process.exit(f ? 1 : 0);
