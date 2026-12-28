// Togliere scritte e piccoli difetti dalle immagini dei set, sul dispositivo e gratis.
// Parte pura (pixel RGBA: tools/test-pulisci-immagini.js) + interfaccia nel browser (in fondo).
// Idea: su uno sfondo uniforme la figura è il pezzo grande, le scritte sono file di pezzettini staccati in alto o in basso.
(function (radice, fabbrica) {
  const m = fabbrica();
  if (typeof module === 'object' && module.exports) module.exports = m;
  if (typeof window !== 'undefined') window.PulisciImmagini = m;
})(this, function () {
  'use strict';

  /** Lo sfondo: colore del bordo se è uniforme (o trasparente), altrimenti null. */
  function sfondo(d, w, h) {
    const idx = [], passo = Math.max(1, Math.round(Math.max(w, h) / 300));
    for (let x = 0; x < w; x += passo) idx.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y += passo) idx.push(y * w, y * w + w - 1);
    const vuoti = idx.filter((i) => d[i * 4 + 3] < 40).length;
    if (vuoti > idx.length * 0.75) return { c: [0, 0, 0, 0], trasparente: true };
    const med = [0, 1, 2].map((c) => idx.map((i) => d[i * 4 + c]).sort((a, b) => a - b)[idx.length >> 1]);
    const vicini = idx.filter((i) => Math.max(Math.abs(d[i * 4] - med[0]), Math.abs(d[i * 4 + 1] - med[1]), Math.abs(d[i * 4 + 2] - med[2])) <= 14).length;
    return vicini >= idx.length * 0.75 ? { c: [med[0], med[1], med[2], 255], trasparente: false } : null;
  }
  const diverso = (d, i, s) => (s.trasparente ? d[i * 4 + 3] : d[i * 4 + 3] < 40 ? 0 : Math.max(Math.abs(d[i * 4] - s.c[0]), Math.abs(d[i * 4 + 1] - s.c[1]), Math.abs(d[i * 4 + 2] - s.c[2])));

  /** I pezzi staccati dell'immagine: { id: etichetta per pixel, pezzi: [{ id, n, x0, y0, x1, y1 }] } */
  function pezzi(d, w, h, s, soglia) {
    const id = new Int32Array(w * h), out = [null], pila = [];
    for (let k = 0; k < w * h; k++) {
      if (id[k] || diverso(d, k, s) <= soglia) continue;
      const p = { id: out.length, n: 0, x0: w, y0: h, x1: 0, y1: 0 };
      id[k] = p.id; pila.push(k);
      while (pila.length) {
        const i = pila.pop(), x = i % w, y = (i / w) | 0;
        p.n++; if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y;
        for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
          const j = v * w + u; if (!id[j] && diverso(d, j, s) > soglia) { id[j] = p.id; pila.push(j); }
        }
      }
      out.push(p);
    }
    return { id, pezzi: out };
  }

  /** Analisi: sfondo, pezzi, quali sono figura (grandi) e i gruppi di pezzi piccoli vicini. null se lo sfondo non è uniforme. */
  function analizza(d, w, h) {
    const s = sfondo(d, w, h);
    if (!s) return null;
    const a = pezzi(d, w, h, s, 40), veri = a.pezzi.filter((p) => p && p.n >= 4);
    const max = veri.reduce((m, p) => Math.max(m, p.n), 0);
    const grandi = new Set(veri.filter((p) => p.n >= max * 0.08 || p.y1 - p.y0 > h * 0.2).map((p) => p.id));
    // gruppi: pezzi piccoli sulla stessa riga, a distanza di lettera o di parola
    const piccoli = veri.filter((p) => !grandi.has(p.id)), gruppi = [];
    const uniti = (a1, b) => {
      const alt = Math.max(a1.y1 - a1.y0, b.y1 - b.y0, 3) + 1, dx = Math.max(a1.x0, b.x0) - Math.min(a1.x1, b.x1), dy = Math.max(a1.y0, b.y0) - Math.min(a1.y1, b.y1);
      return dx <= alt * 1.1 && dy <= alt * 0.35;
    };
    const padre = piccoli.map((_, i) => i), radice = (i) => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i; };
    for (let i = 0; i < piccoli.length && i < 600; i++) for (let j = i + 1; j < piccoli.length && j < 600; j++) if (uniti(piccoli[i], piccoli[j])) padre[radice(i)] = radice(j);
    const per = new Map();
    piccoli.forEach((p, i) => { const r = radice(i); if (!per.has(r)) per.set(r, []); per.get(r).push(p); });
    per.forEach((l) => gruppi.push({ ids: l.map((p) => p.id), quanti: l.length, x0: Math.min(...l.map((p) => p.x0)), y0: Math.min(...l.map((p) => p.y0)), x1: Math.max(...l.map((p) => p.x1)), y1: Math.max(...l.map((p) => p.y1)), altezze: l.map((p) => p.y1 - p.y0 + 1) }));
    return { w, h, sfondo: s, id: a.id, pezzi: a.pezzi, grandi, gruppi };
  }

  /** Un gruppo sembra una scritta? Fila di almeno tre pezzi, bassa e larga, nella fascia alta o bassa. */
  function pareScritta(g, w, h) {
    const lar = g.x1 - g.x0 + 1, alt = g.y1 - g.y0 + 1, cy = (g.y0 + g.y1) / 2 / h;
    if (g.quanti < 3 || alt > h * 0.17 || alt < h * 0.008 || lar < alt * 1.4) return false;
    const alte = g.altezze.filter((a) => a >= alt * 0.3).length;           // le lettere hanno altezze simili; gocce e briciole no
    return alte >= Math.max(3, g.quanti * 0.5) && (cy < 0.27 || cy > 0.72);
  }
  const scritte = (a) => (a ? a.gruppi.filter((g) => pareScritta(g, a.w, a.h)) : []);

  /** Maschera (0/1) che cancella un gruppo con il suo alone o riquadro sbiadito, senza toccare la figura. */
  function mascheraGruppo(d, a, g, m) {
    const { w, h } = a, mar = Math.max(3, Math.round((g.y1 - g.y0 + 1) * 0.7)), miei = new Set(g.ids);
    m = m || new Uint8Array(w * h);
    const riga = Math.max(2, Math.round(Math.max(w, h) / 250));
    for (let y = Math.max(0, g.y0 - mar); y <= Math.min(h - 1, g.y1 + mar); y++) for (let x = Math.max(0, g.x0 - mar); x <= Math.min(w - 1, g.x1 + mar); x++) {
      const i = y * w + x;
      if (m[i] || (a.id[i] && !miei.has(a.id[i]) && a.pezzi[a.id[i]].n >= 4)) continue;
      let vicina = false;                                                   // il bordo morbido della figura resta com'è
      for (let v = Math.max(0, y - riga); v <= Math.min(h - 1, y + riga) && !vicina; v++) for (let u = Math.max(0, x - riga); u <= Math.min(w - 1, x + riga); u++) if (a.id[v * w + u] && a.grandi.has(a.id[v * w + u])) { vicina = true; break; }
      if (!vicina || miei.has(a.id[i])) m[i] = 1;
    }
    return m;
  }

  /** Cancella i pixel della maschera: colore dello sfondo se è uniforme, altrimenti sfumato dai pixel intorno. Modifica d. */
  function riempi(d, w, h, m, s) {
    if (s) {
      for (let i = 0; i < w * h; i++) if (m[i]) { d[i * 4] = s.c[0]; d[i * 4 + 1] = s.c[1]; d[i * 4 + 2] = s.c[2]; d[i * 4 + 3] = s.c[3]; }
      return d;
    }
    // a piramide: ogni livello media solo i pixel buoni; poi si scende e si riempiono i buchi
    const liv = [{ w, h, p: new Float32Array(w * h * 4), k: new Float32Array(w * h) }];
    for (let i = 0; i < w * h; i++) if (!m[i]) { liv[0].k[i] = 1; for (let c = 0; c < 4; c++) liv[0].p[i * 4 + c] = d[i * 4 + c]; }
    while (liv[liv.length - 1].w > 1 || liv[liv.length - 1].h > 1) {
      const a = liv[liv.length - 1], b = { w: Math.max(1, a.w + 1 >> 1), h: Math.max(1, a.h + 1 >> 1) }; b.p = new Float32Array(b.w * b.h * 4); b.k = new Float32Array(b.w * b.h);
      for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const i = y * a.w + x, j = (y >> 1) * b.w + (x >> 1), k = a.k[i]; if (k) { b.k[j] += k; for (let c = 0; c < 4; c++) b.p[j * 4 + c] += a.p[i * 4 + c] * k; } }
      for (let j = 0; j < b.w * b.h; j++) if (b.k[j]) { for (let c = 0; c < 4; c++) b.p[j * 4 + c] /= b.k[j]; b.k[j] = 1; }
      liv.push(b);
    }
    for (let l = liv.length - 2; l >= 0; l--) {
      const a = liv[l], b = liv[l + 1];
      for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
        const i = y * a.w + x; if (a.k[i]) continue;
        const fx = Math.min(b.w - 1, Math.max(0, (x - 0.5) / 2)), fy = Math.min(b.h - 1, Math.max(0, (y - 0.5) / 2)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(b.w - 1, x0 + 1), y1 = Math.min(b.h - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
        for (let c = 0; c < 4; c++) a.p[i * 4 + c] = (b.p[(y0 * b.w + x0) * 4 + c] * (1 - ax) + b.p[(y0 * b.w + x1) * 4 + c] * ax) * (1 - ay) + (b.p[(y1 * b.w + x0) * 4 + c] * (1 - ax) + b.p[(y1 * b.w + x1) * 4 + c] * ax) * ay;
      }
      a.k.fill(1);
    }
    for (let i = 0; i < w * h; i++) if (m[i]) for (let c = 0; c < 4; c++) d[i * 4 + c] = Math.round(liv[0].p[i * 4 + c]);
    return d;
  }

  /** Il gruppo di pezzi piccoli toccato (con un po' di tolleranza): { gruppo } | { figura: true } | null */
  function tocca(a, x, y) {
    if (!a) return null;
    const r = Math.max(4, Math.round(Math.max(a.w, a.h) / 60));
    const dentro = a.gruppi.filter((g) => x >= g.x0 - r && x <= g.x1 + r && y >= g.y0 - r && y <= g.y1 + r).sort((p, q) => (p.x1 - p.x0) * (p.y1 - p.y0) - (q.x1 - q.x0) * (q.y1 - q.y0));
    const i = Math.round(y) * a.w + Math.round(x);
    if (a.id[i] && a.grandi.has(a.id[i])) return { figura: true };
    return dentro.length ? { gruppo: dentro[0] } : null;
  }

  return { sfondo, analizza, pareScritta, scritte, mascheraGruppo, riempi, tocca };
});

// ---- interfaccia ----------------------------------------------------------------------------------
if (typeof document !== 'undefined') (function () {
  'use strict';
  const P = window.PulisciImmagini, LATO = 1600;
  const esc = (t) => escapeHtml(String(t == null ? '' : t));
  const plur = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const carica = (url) => new Promise((si, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => si(i); i.onerror = () => no(new Error('Immagine non leggibile.')); i.src = url; });
  function tela(img, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h); return { c, x }; }
  async function apri(url) {
    const img = await carica(url), k = Math.min(1, LATO / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 512) * k)), h = Math.max(1, Math.round((img.naturalHeight || 512) * k)), t = tela(img, w, h);
    return { w, h, c: t.c, x: t.x, dati: t.x.getImageData(0, 0, w, h) };
  }
  const esporta = (c) => { const u = c.toDataURL('image/webp', 0.94); return u.startsWith('data:image/webp') ? u : c.toDataURL('image/png'); };

  // La stessa cancellatura va fatta sulla versione scontornata (e su quella prima dell'evidenziazione), o la scritta tornerebbe lì.
  async function replica(url, m, w, h, trasparente) {
    if (!url) return null;
    const a = await apri(url), mm = new Uint8Array(a.w * a.h);
    if (Math.abs(a.w / a.h - w / h) > 0.02) return false;                    // ritagliata in altro modo: non si può riportare
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) mm[y * a.w + x] = m[Math.min(h - 1, Math.floor(y / a.h * h)) * w + Math.min(w - 1, Math.floor(x / a.w * w))];
    P.riempi(a.dati.data, a.w, a.h, mm, trasparente ? { c: [0, 0, 0, 0] } : P.sfondo(a.dati.data, a.w, a.h));
    a.x.putImageData(a.dati, 0, 0);
    return esporta(a.c);
  }
  // Mette nell'item (variante v) l'immagine pulita. → funzione che rimette tutto com'era
  async function metti(item, v, url, m, w, h) {
    const prima = { url: getItemVariantUrl(item, v), masc: getItemVariantMasked(item, v), orig: v > 0 ? item.variantOriginalUrls && item.variantOriginalUrls[v] : item.originalUrl };
    const setOrig = (u) => { if (v > 0) { if (item.variantOriginalUrls) { if (u) item.variantOriginalUrls[v] = u; else delete item.variantOriginalUrls[v]; } } else if (u) item.originalUrl = u; else delete item.originalUrl; };
    const masc = prima.masc ? await replica(prima.masc, m, w, h, true).catch(() => false) : null;
    const orig = prima.orig ? await replica(prima.orig, m, w, h, false).catch(() => false) : null;
    setItemVariantUrl(item, v, url);
    if (prima.masc) setItemVariantMasked(item, v, masc || null);
    if (prima.orig) setOrig(orig || prima.orig);
    return () => { setItemVariantUrl(item, v, prima.url); setItemVariantMasked(item, v, prima.masc || null); if (prima.orig) setOrig(prima.orig); };
  }

  function velo(id, titolo, corpo, piede) {
    const prec = document.getElementById(id); if (prec) prec.remove();
    const v = document.createElement('div'); v.id = id; v.className = 'gi-velo';
    v.innerHTML = `<div class="gi-foglio pu-foglio" role="dialog" aria-modal="true" aria-label="${esc(titolo)}"><div class="gi-testa"><h3>${esc(titolo)}</h3><button type="button" class="btn btn-ghost gi-x" data-chiudi aria-label="Chiudi"><i class="fa-solid fa-xmark"></i></button></div><div class="gi-corpo">${corpo}</div><div class="gi-piede">${piede}</div></div>`;
    document.body.appendChild(v); return v;
  }

  /** Editor di un'immagine. → { url, m, w, h } oppure null se si annulla. */
  function editor(url, nome) {
    return new Promise((fine) => {
      const v = velo('modal-pulisci', 'Togli difetti' + (nome ? ' · ' + nome : ''), `
        <p class="gi-nota" id="pu-nota" aria-live="polite">Apro l'immagine...</p>
        <div class="pu-area"><canvas id="pu-tela" aria-label="Immagine da correggere"></canvas></div>
        <div class="gi-riga pu-strumenti" role="group" aria-label="Strumento">
          <button type="button" class="btn btn-ghost" data-str="tocco" aria-pressed="true"><i class="fa-solid fa-hand-pointer"></i> Tocca e togli</button>
          <button type="button" class="btn btn-ghost" data-str="gomma" aria-pressed="false"><i class="fa-solid fa-paintbrush"></i> Pennello</button>
          <button type="button" class="btn btn-ghost" id="pu-auto" hidden><i class="fa-solid fa-text-slash"></i> <span></span></button></div>
        <label class="pu-misura" id="pu-misura" hidden>Grandezza <input type="range" min="1" max="12" value="4" aria-label="Grandezza del pennello"></label>`,
      `<div class="gi-riga"><button type="button" class="btn btn-ghost" id="pu-indietro" disabled><i class="fa-solid fa-rotate-left"></i> Annulla</button><button type="button" class="btn btn-ghost" id="pu-prima" disabled>Tieni premuto: prima</button><button type="button" class="btn btn-primary gi-largo" id="pu-ok" disabled>Usa questa</button></div>`);
      const $ = (q) => v.querySelector(q), cv = $('#pu-tela'), cx = cv.getContext('2d');
      let a = null, an = null, orig = null, str = 'tocco', chiuso = false; const passi = [];
      const chiudi = (r) => { if (chiuso) return; chiuso = true; v.remove(); fine(r); };
      const nota = (t) => { $('#pu-nota').textContent = t; };
      const cambiata = () => { const n = passi.length > 0; $('#pu-indietro').disabled = $('#pu-prima').disabled = $('#pu-ok').disabled = !n; };
      const disegna = (dati, gruppi) => {
        cx.putImageData(dati, 0, 0);
        if (gruppi) { cx.save(); cx.strokeStyle = '#e0483f'; cx.lineWidth = Math.max(2, a.w / 200); cx.setLineDash([a.w / 60, a.w / 90]); gruppi.forEach((g) => { const m = a.w / 80; cx.strokeRect(g.x0 - m, g.y0 - m, g.x1 - g.x0 + 2 * m, g.y1 - g.y0 + 2 * m); }); cx.restore(); }
      };
      const mostra = () => {
        an = P.analizza(a.dati.data, a.w, a.h);
        const t = P.scritte(an), b = $('#pu-auto');
        b.hidden = !t.length; b.querySelector('span').textContent = 'Togli ' + (t.length === 1 ? 'la scritta' : 'le ' + t.length + ' scritte');
        disegna(a.dati, t); cambiata();
      };
      const applica = (m) => {
        if (!m.some((x) => x)) return;
        passi.push({ dati: new ImageData(new Uint8ClampedArray(a.dati.data), a.w, a.h), m }); if (passi.length > 12) { passi[1].m = passi[0].m.map((x, i) => x | passi[1].m[i]); passi[1].dati = passi[0].dati; passi.shift(); }
        P.riempi(a.dati.data, a.w, a.h, m, an ? an.sfondo : P.sfondo(orig.data, a.w, a.h)); mostra();
      };
      const usa = (s) => {
        str = s; v.querySelectorAll('[data-str]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.str === s)));
        $('#pu-misura').hidden = s !== 'gomma';
        nota(s === 'gomma' ? 'Passa il pennello sopra il difetto: lo copre con lo sfondo.' : 'Tocca una scritta o un pezzo staccato per toglierlo. Se è attaccato alla figura, usa il pennello.');
      };
      apri(url).then((r) => {
        a = r; orig = new ImageData(new Uint8ClampedArray(a.dati.data), a.w, a.h); cv.width = a.w; cv.height = a.h; mostra();
        if (!an) { usa('gomma'); v.querySelector('[data-str="tocco"]').disabled = true; nota('Lo sfondo non è uniforme: usa il pennello, che copre il difetto con i colori intorno.'); } else usa('tocco');
      }).catch((e) => nota(e.message));
      const punto = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * a.w, (e.clientY - r.top) / r.height * a.h]; };
      let tratto = null, ultimo = null;
      const raggio = () => Math.max(3, a.w * +$('#pu-misura input').value / 100);
      const macchia = (x, y) => {
        const r = raggio(), [px, py] = ultimo || [x, y], n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (r / 2)));
        cx.fillStyle = 'rgba(224,72,63,.45)';
        for (let k = 1; k <= n; k++) {
          const qx = px + (x - px) * k / n, qy = py + (y - py) * k / n;
          for (let j = Math.max(0, Math.floor(qy - r)); j <= Math.min(a.h - 1, qy + r); j++) for (let i = Math.max(0, Math.floor(qx - r)); i <= Math.min(a.w - 1, qx + r); i++) if ((i - qx) ** 2 + (j - qy) ** 2 <= r * r) tratto[j * a.w + i] = 1;
          cx.beginPath(); cx.arc(qx, qy, r, 0, 7); cx.fill();
        }
        ultimo = [x, y];
      };
      cv.addEventListener('pointerdown', (e) => {
        if (!a || (e.button || 0) > 0) return; e.preventDefault(); const [x, y] = punto(e);
        if (str === 'gomma') { tratto = new Uint8Array(a.w * a.h); ultimo = null; try { cv.setPointerCapture(e.pointerId); } catch (er) { /* puntatore già chiuso */ } macchia(x, y); return; }
        const t = P.tocca(an, x, y);
        if (t && t.gruppo) applica(P.mascheraGruppo(a.dati.data, an, t.gruppo));
        else nota(t && t.figura ? 'Questa è la figura: per correggerne un punto usa il pennello.' : 'Qui non c\'è niente da togliere.');
      });
      cv.addEventListener('pointermove', (e) => { if (tratto) macchia(...punto(e)); });
      const fineTratto = () => { if (!tratto) return; const m = tratto; tratto = null; applica(m); };
      cv.addEventListener('pointerup', fineTratto); cv.addEventListener('pointercancel', fineTratto);
      v.addEventListener('click', (e) => { if (e.target.closest('[data-chiudi]')) chiudi(null); const s = e.target.closest('[data-str]'); if (s && !s.disabled) usa(s.dataset.str); });
      v.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); chiudi(null); } });
      $('#pu-auto').addEventListener('click', () => { const m = new Uint8Array(a.w * a.h); P.scritte(an).forEach((g) => P.mascheraGruppo(a.dati.data, an, g, m)); applica(m); });
      $('#pu-indietro').addEventListener('click', () => { const p = passi.pop(); if (p) { a.dati = p.dati; mostra(); } });
      const pr = $('#pu-prima');
      pr.addEventListener('pointerdown', () => cx.putImageData(orig, 0, 0)); ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => pr.addEventListener(t, () => a && disegna(a.dati, P.scritte(an))));
      $('#pu-ok').addEventListener('click', () => {
        const m = new Uint8Array(a.w * a.h); passi.forEach((p) => p.m.forEach((x, i) => { if (x) m[i] = 1; }));
        cx.putImageData(a.dati, 0, 0); chiudi({ url: esporta(cv), m, w: a.w, h: a.h });
      });
    });
  }

  // Dall'editor del set: una carta
  window.pulisciEditorItem = async (idx) => {
    const item = state.editingItems[idx], v = state._editingVariant || 0;
    if (!item || !hasOwnVariantImage(item, v)) { alert('Questa carta non ha ancora un\'immagine propria.'); return; }
    const r = await editor(getItemVariantUrl(item, v), item.label);
    if (!r) return;
    await metti(item, v, r.url, r.m, r.w, r.h); renderEditorList();
  };

  /** Ricerca su molte immagini: compiti = [{ item, v, nome, dove }]; salva(scelti) dopo le modifiche. */
  async function molte(compiti, salva) {
    let ferma = false; const trovate = [];
    const v = velo('modal-pulisci-molte', 'Togli scritte', '<p class="gi-nota" id="pu-stato" aria-live="polite"></p><div class="gi-griglia pu-griglia" id="pu-griglia"></div>',
      '<div class="gi-riga"><button type="button" class="btn btn-primary gi-largo" id="pu-applica" disabled>Cerco...</button><button type="button" class="btn btn-ghost" data-chiudi>Chiudi</button></div>');
    const $ = (q) => v.querySelector(q), stato = $('#pu-stato'), bt = $('#pu-applica');
    const chiudi = () => { ferma = true; v.remove(); };
    v.addEventListener('click', (e) => { if (e.target.closest('[data-chiudi]')) chiudi(); });
    v.addEventListener('keydown', (e) => { if (e.key === 'Escape') chiudi(); });
    const conta = () => { const n = trovate.filter((t) => t.si).length; bt.disabled = !n; bt.textContent = n ? 'Correggi ' + plur(n, 'immagine', 'immagini') : 'Nessuna scelta'; };
    let illeggibili = 0, nonUniformi = 0;
    for (let k = 0; k < compiti.length && !ferma; k++) {
      const c = compiti[k]; stato.textContent = `Guardo ${k + 1} di ${compiti.length}...`;
      try {
        const a = await apri(getItemVariantUrl(c.item, c.v)), an = P.analizza(a.dati.data, a.w, a.h);
        if (!an) nonUniformi++;
        const g = P.scritte(an);
        if (g.length && !ferma) {
          const prima = a.c.toDataURL('image/webp', 0.6), m = new Uint8Array(a.w * a.h);
          g.forEach((x) => P.mascheraGruppo(a.dati.data, an, x, m)); P.riempi(a.dati.data, a.w, a.h, m, an.sfondo); a.x.putImageData(a.dati, 0, 0);
          const t = Object.assign({}, c, { si: true, url: esporta(a.c), m, w: a.w, h: a.h }); trovate.push(t);
          const el = document.createElement('div'); el.className = 'gi-arrivata pu-carta';
          el.innerHTML = `<label class="gi-spunta"><input type="checkbox" checked aria-label="Correggi ${esc(c.nome)}"><span><b>${esc(c.nome)}</b>${c.dove ? `<br><span class="gi-debole">${esc(c.dove)}</span>` : ''}</span></label><div class="pu-coppia"><figure><img alt="Prima" src="${prima}"><figcaption>prima</figcaption></figure><figure><img alt="Dopo" data-dopo src="${t.url}"><figcaption>dopo</figcaption></figure></div><button type="button" class="btn btn-ghost" data-rif>Ritocca</button>`;
          el.querySelector('input').addEventListener('change', (e) => { t.si = e.target.checked; conta(); });
          el.querySelector('[data-rif]').addEventListener('click', async () => {
            const r = await editor(getItemVariantUrl(t.item, t.v), t.nome); if (!r) return;
            Object.assign(t, r, { si: true }); el.querySelector('input').checked = true; el.querySelector('[data-dopo]').src = r.url; conta();
          });
          $('#pu-griglia').appendChild(el);
        }
      } catch (e) { illeggibili++; }
      await new Promise((r) => setTimeout(r, 0));
    }
    if (ferma) return;
    stato.textContent = (trovate.length ? `Trovate scritte in ${plur(trovate.length, 'immagine', 'immagini')} su ${compiti.length}. Controlla il «dopo» e togli la spunta a quelle da lasciare.` : `Nessuna scritta trovata in ${plur(compiti.length, 'immagine', 'immagini')}.`)
      + (nonUniformi ? ` ${plur(nonUniformi, 'ha', 'hanno')} uno sfondo non uniforme: controllale a mano.` : '') + (illeggibili ? ` ${illeggibili} non leggibili.` : '')
      + ' Se ne vedi una sfuggita, apri la carta e usa «Togli difetti».';
    conta(); if (!trovate.length) bt.textContent = 'Niente da correggere';
    bt.addEventListener('click', async () => {
      const scelte = trovate.filter((t) => t.si); bt.disabled = true; bt.textContent = 'Correggo...';
      try {
        const n = await salva(scelte, (t, item) => metti(item || t.item, t.v, t.url, t.m, t.w, t.h));
        v.remove(); if (typeof _showImportToast === 'function') _showImportToast(plur(n, 'immagine corretta', 'immagini corrette'));
      } catch (e) { stato.textContent = 'Non riuscito: ' + (e.message || e); conta(); }
    });
  }

  // Tutte le carte del set aperto nell'editor (si salva con «Salva»)
  window.pulisciScritteEditor = () => {
    const v = state._editingVariant || 0;
    return molte(state.editingItems.filter((i) => hasOwnVariantImage(i, v)).map((item) => ({ item, v, nome: item.label })), async (scelte, fai) => { for (const t of scelte) await fai(t); renderEditorList(); return scelte.length; });
  };
  // Più set dall'archivio: immagini base e varianti, salvate subito
  window.pulisciScritteSet = async (ids) => {
    const S = window.SetImmagini, sets = (await Promise.all(ids.map((id) => DB.getSet(id)))).filter((s) => s && S.puoModificare(s)), compiti = [];
    sets.forEach((s) => (s.items || []).forEach((item, i) => [0].concat(Object.keys(item.variantUrls || {}).map(Number).filter((n) => n > 0)).forEach((v) => { if (hasOwnVariantImage(item, v)) compiti.push({ item, v, i, set: s.id, nome: item.label, dove: s.name, era: getItemVariantUrl(item, v) }); })));
    if (!compiti.length) { alert('Nessuna immagine da controllare nei set scelti (fra quelli che puoi modificare).'); return; }
    return molte(compiti, async (scelte, fai) => {
      let n = 0;
      for (const id of new Set(scelte.map((t) => t.set))) await S.inFila(async () => {
        const set = await DB.getSet(id); if (!set) return;                   // riletto: nel frattempo può essere cambiato
        let toccato = false;
        for (const t of scelte.filter((x) => x.set === id)) {
          const uguale = (it) => it && hasOwnVariantImage(it, t.v) && S.stessaImmagine(getItemVariantUrl(it, t.v), t.era);
          const it = uguale(set.items[t.i]) ? set.items[t.i] : set.items.find(uguale);
          if (it) { await fai(t, it); n++; toccato = true; }
        }
        if (toccato) { await DB.saveSet(set); await S.dopoSalvataggio(set); }
      });
      S.ridisegnaArchivio(); return n;
    });
  };

  // ---- Scontorno di più set: tutte le immagini (base e varianti) che non hanno ancora una versione scontornata ----
  const daScontornare = (set) => (set.items || []).flatMap((item, i) => [0].concat(Object.keys(item.variantUrls || {}).map(Number).filter((n) => n > 0))
    .filter((v) => hasOwnVariantImage(item, v) && !getItemVariantMasked(item, v)).map((v) => ({ set: set.id, i, v, nome: item.label, era: getItemVariantUrl(item, v) })));
  // rapido: { url } oppure null se lo sfondo non è uniforme. Un'immagine già trasparente è già il suo scontorno.
  async function rapido(url) {
    const a = await apri(url), s = P.sfondo(a.dati.data, a.w, a.h);
    if (s && s.trasparente) return esporta(a.c);
    return s ? removeBackground(url, getScontornoTolerance()) : null;
  }
  window.scontornaPiuSet = async (ids) => {
    const S = window.SetImmagini, sets = (await Promise.all(ids.map((id) => DB.getSet(id)))).filter((s) => s && S.puoModificare(s));
    const compiti = sets.flatMap(daScontornare), nSet = new Set(compiti.map((c) => c.set)).size;
    if (!compiti.length) { alert('Nei set scelti non c\'è niente da scontornare: le immagini che puoi modificare lo sono già tutte.'); return; }
    const v = velo('modal-scontorna-set', 'Scontorna immagini', `
      <p class="gi-nota" id="sc-stato" aria-live="polite">${plur(compiti.length, 'immagine', 'immagini')} da scontornare in ${plur(nSet, 'set', 'set')}. Quelle già scontornate non si toccano, e l'immagine originale resta.</p>
      <div id="sc-scelte"><label class="gi-spunta"><input type="radio" name="sc-modo" value="misto" checked><span><b>Rapido, con l'AI dove serve</b><br><span class="gi-debole">Toglie lo sfondo uniforme; per gli altri sfondi usa l'AI sul dispositivo.</span></span></label>
      <label class="gi-spunta"><input type="radio" name="sc-modo" value="rapido"><span><b>Solo rapido</b><br><span class="gi-debole">Salta le immagini con lo sfondo non uniforme.</span></span></label>
      <label class="gi-spunta"><input type="radio" name="sc-modo" value="ai"><span><b>AI per tutte</b><br><span class="gi-debole">Più lento. Utile se il soggetto è chiaro come lo sfondo.</span></span></label></div>`,
    '<div class="gi-riga"><button type="button" class="btn btn-primary gi-largo" id="sc-vai">Scontorna</button><button type="button" class="btn btn-ghost" data-chiudi>Annulla</button></div>');
    const $ = (q) => v.querySelector(q), stato = $('#sc-stato'), esci = v.querySelector('.gi-piede [data-chiudi]');
    let corre = false, ferma = false;
    const chiudi = () => { if (corre) { ferma = true; stato.textContent = 'Mi fermo dopo questa immagine...'; } else v.remove(); };
    v.addEventListener('click', (e) => { if (e.target.closest('[data-chiudi]')) chiudi(); });
    v.addEventListener('keydown', (e) => { if (e.key === 'Escape') chiudi(); });
    // il set si rilegge: si scrive solo dove l'immagine è ancora quella e manca ancora lo scontorno
    const salva = (id, fatti) => S.inFila(async () => {
      const set = await DB.getSet(id); let n = 0; if (!set) return 0;
      for (const t of fatti) {
        const va = (it) => it && hasOwnVariantImage(it, t.v) && !getItemVariantMasked(it, t.v) && S.stessaImmagine(getItemVariantUrl(it, t.v), t.era);
        const it = va(set.items[t.i]) ? set.items[t.i] : set.items.find(va);
        if (it) { setItemVariantMasked(it, t.v, t.url); n++; }
      }
      if (n) { await DB.saveSet(set); await S.dopoSalvataggio(set); }
      return n;
    });
    $('#sc-vai').addEventListener('click', async () => {
      const modo = $('[name="sc-modo"]:checked').value; let k = 0, riuscite = 0, saltate = 0, errori = 0, aiRotta = '';
      corre = true; $('#sc-vai').hidden = true; $('#sc-scelte').hidden = true; esci.textContent = 'Ferma';
      try {
        for (const set of sets) {
          const fatti = [];
          for (const c of compiti.filter((x) => x.set === set.id)) {
            if (ferma) break;
            const pre = `${++k} di ${compiti.length} · ${set.name}`; stato.textContent = pre;
            try {
              let url = modo === 'ai' ? null : await rapido(c.era);
              if (!url && modo !== 'rapido' && !aiRotta) {
                try { url = await aiCutoutDataUrl(c.era, (t) => { if (!ferma) stato.textContent = pre + ' · ' + t; }); } catch (e) { aiRotta = e.message || String(e); if (modo === 'ai') ferma = true; }
              }
              if (url) fatti.push(Object.assign({}, c, { url })); else saltate++;
            } catch (e) { errori++; }
            await new Promise((r) => setTimeout(r, 0));
          }
          if (fatti.length) riuscite += await salva(set.id, fatti);           // set per set: se si ferma o si chiude, il fatto resta
          if (ferma) break;
        }
        stato.textContent = `${ferma ? 'Fermato' : 'Fatto'}: ${plur(riuscite, 'immagine scontornata', 'immagini scontornate')}.` + (saltate ? ` ${plur(saltate, 'saltata', 'saltate')}: scontornale a mano dalla carta.` : '') + (errori ? ` ${errori} non leggibili.` : '') + (aiRotta ? ' L\'AI non è disponibile: ' + aiRotta : '');
      } catch (e) { stato.textContent = `Non riuscito: ${e.message || e}. ${plur(riuscite, 'immagine già salvata', 'immagini già salvate')}.`; }
      corre = false; esci.textContent = 'Chiudi'; S.ridisegnaArchivio();
    });
  };
})();
