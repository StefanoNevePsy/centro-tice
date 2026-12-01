/**
 * «Chi fa cosa»: la logica della modalità (pura, niente DOM: si prova in Node).
 *
 * Un set di questo tipo è fatto di CARTE: ogni immagine ha un soggetto («nonno», «mamma», «bambino») e
 * un'azione/complemento («beve», «mangia la mela»). L'azione è l'etichetta dell'immagine (`label`), a meno
 * che l'immagine abbia il campo facoltativo `azione` (es. etichetta «Il nonno beve», azione «beve»); il
 * soggetto è il campo `soggetto`. Più immagini con la STESSA coppia soggetto + azione sono VARIANTI di
 * quella carta (disegni o foto diversi della stessa scena): ogni volta se ne sceglie una a caso.
 *
 * Una sola modalità, con un interruttore «Varia: Soggetto | Azione»:
 *   varia 'soggetto'  si sceglie una carta bersaglio; il field mostra soggetti DIVERSI, estratti fra tutti
 *                     quelli che hanno la stessa azione (una variante a caso per ciascuno):
 *                     «Chi beve?» → nonno.
 *   varia 'azione'    si sceglie una carta bersaglio; il field mostra lo STESSO soggetto con azioni diverse
 *                     (una variante a caso per ciascuna): «Il nonno cosa fa?» → beve.
 *
 * Lo stimolo registrato è la coppia azione + soggetto: «beve · nonno».
 * Le modalità del vecchio disegno (`chi_lo_fa`, `cosa_fa`) restano come alias di `chi_cosa`.
 */
(function (radice, fabbrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabbrica();
  else radice.TiceAzioni = fabbrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MODO = 'chi_cosa';
  var LEGACY = { chi_lo_fa: MODO, cosa_fa: MODO };
  /** Le modalità della vecchia versione, che ora sono la stessa «Chi fa cosa». */
  function modoCanonico(m) { return LEGACY[m] || m; }
  /** È «Chi fa cosa» (anche con il nome vecchio)? */
  function eAzioneSoggetto(engine) { return engine === MODO || !!LEGACY[engine]; }
  var VARIA = ['soggetto', 'azione'];
  function variaValida(v) { return v === 'azione' ? 'azione' : 'soggetto'; }

  function pulisci(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function norm(s) { return pulisci(s).toLowerCase(); }
  /** L'azione/complemento di un'immagine: il campo `azione` se c'è, altrimenti l'etichetta. */
  function azioneDi(it) {
    if (!it) return '';
    var a = pulisci(it.azione);
    return a || pulisci(it.label != null ? it.label : it.l);
  }
  function soggettoDi(it) { return pulisci(it && it.soggetto); }
  /** L'immagine si può giocare? (c'è un'immagine e non è nascosta) */
  function giocabile(it) { return !!(it && it.url && !it.hidden); }
  /** La chiave della carta (coppia soggetto + azione): le immagini con la stessa sono varianti. */
  function chiaveCarta(it) { return norm(soggettoDi(it)) + '|' + norm(azioneDi(it)); }

  /** Il testo che identifica lo stimolo nei dati: «beve · nonno» (senza soggetto: solo l'azione). */
  function etichetta(it) {
    var a = azioneDi(it), s = soggettoDi(it);
    return s ? a + ' · ' + s : a;
  }

  function mescola(a, rnd) {
    var v = a.slice(), r = rnd || Math.random;
    for (var i = v.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = v[i]; v[i] = v[j]; v[j] = t; }
    return v;
  }
  function a_caso(a, rnd) { return a[Math.floor((rnd || Math.random)() * a.length)]; }

  /**
   * Organizza le immagini giocabili in carte, soggetti e azioni.
   *   carte:    [{ key, soggetto, azione, varianti: [item…] }]
   *   soggetti: [{ key, nome, carte: [carta…] }]   (le azioni di quel soggetto)
   *   azioni:   [{ key, nome, carte: [carta…] }]   (i soggetti che fanno quell'azione)
   *   senzaSoggetto / senzaAzione: immagini giocabili escluse perché incomplete
   */
  function costruisci(items) {
    var tutte = (items || []).filter(giocabile);
    var info = { carte: [], soggetti: [], azioni: [], senzaSoggetto: 0, senzaAzione: 0, immagini: tutte.length, _c: {}, _s: {}, _a: {} };
    tutte.forEach(function (it) {
      var s = soggettoDi(it), a = azioneDi(it);
      if (!s) info.senzaSoggetto++;
      if (!a) info.senzaAzione++;
      if (!s || !a) return;
      var k = chiaveCarta(it), ks = norm(s), ka = norm(a);
      var c = info._c[k];
      if (!c) {
        c = info._c[k] = { key: k, soggetto: s, azione: a, varianti: [] };
        info.carte.push(c);
        var S = info._s[ks]; if (!S) { S = info._s[ks] = { key: ks, nome: s, carte: [] }; info.soggetti.push(S); }
        var A = info._a[ka]; if (!A) { A = info._a[ka] = { key: ka, nome: a, carte: [] }; info.azioni.push(A); }
        S.carte.push(c); A.carte.push(c);
      }
      c.varianti.push(it);
    });
    return info;
  }

  /**
   * Le carte che si possono usare come bersaglio.
   *   varia 'soggetto': tutte, se ci sono almeno 2 soggetti diversi.
   *   varia 'azione':   quelle di soggetti con almeno 2 azioni diverse.
   */
  function bersagli(info, varia) {
    if (variaValida(varia) === 'azione') return info.carte.filter(function (c) { return info._s[norm(c.soggetto)].carte.length >= 2; });
    return info.soggetti.length >= 2 ? info.carte.slice() : [];
  }

  /** La chiave di un bersaglio: serve a non ripetere lo stesso due volte di fila. */
  function chiaveBersaglio(c) { return c.key; }

  /**
   * Il mazzo dei bersagli: ogni giro li contiene tutti, mescolati; mai lo stesso due volte di fila,
   * neanche fra un giro e l'altro (mazzo.ultimo può essere impostato da fuori, per cambiare la dimensione
   * che varia senza ripetere). mazzo: { coda: [], ultimo: chiave|null, giro: n }.
   */
  function nuovoMazzo() { return { coda: [], ultimo: null, giro: 0 }; }
  function estrai(mazzo, tutti, rnd) {
    if (!tutti || !tutti.length) return null;
    if (!mazzo.coda.length) {
      var c = mescola(tutti, rnd);
      if (c.length > 1 && mazzo.ultimo != null && chiaveBersaglio(c[0]) === mazzo.ultimo) {
        var k = c.findIndex(function (b) { return chiaveBersaglio(b) !== mazzo.ultimo; });
        if (k > 0) { var t = c[0]; c[0] = c[k]; c[k] = t; }
      }
      mazzo.coda = c; mazzo.giro++;
    }
    var b = mazzo.coda.shift();
    if (tutti.length > 1 && mazzo.ultimo != null && chiaveBersaglio(b) === mazzo.ultimo) {
      if (mazzo.coda.length) { var altro = mazzo.coda.shift(); mazzo.coda.push(b); b = altro; }
      else {
        // l'ultimo rimasto del giro è proprio quello appena uscito (cambio di dimensione): ne esce un altro, questo resta in coda
        var diversi = tutti.filter(function (x) { return chiaveBersaglio(x) !== mazzo.ultimo; });
        mazzo.coda.unshift(b); b = a_caso(diversi, rnd);
      }
    }
    mazzo.ultimo = chiaveBersaglio(b);
    return b;
  }

  /**
   * Il turno per una carta bersaglio: il bersaglio (una variante a caso) più gli altri del field.
   *   varia 'soggetto': altri soggetti con la STESSA azione; se nessuno la fa, soggetti diversi con qualsiasi azione (fallback: true).
   *   varia 'azione':   lo stesso soggetto con azioni diverse.
   * n: il «Field» scelto (0 = tutte le carte disponibili; con più carte di quelle disponibili si mostrano
   * quelle disponibili, minimo 2). Mai due carte con lo stesso soggetto (o la stessa azione) sulla dimensione che varia.
   * Restituisce { varia, carta, bers, campo: [item…], fallback, dom }.
   */
  function turno(info, varia, carta, n, rnd) {
    varia = variaValida(varia);
    var fallback = false, altre;
    if (varia === 'azione') {
      altre = info._s[norm(carta.soggetto)].carte.filter(function (c) { return c !== carta; });
    } else {
      altre = info._a[norm(carta.azione)].carte.filter(function (c) { return c !== carta; });
      if (!altre.length) {
        fallback = true;
        altre = [];
        info.soggetti.forEach(function (S) {
          if (S.key === norm(carta.soggetto)) return;
          altre.push(a_caso(S.carte, rnd)); // un soggetto una volta sola, con una delle sue azioni a caso
        });
      }
    }
    altre = mescola(altre, rnd);
    var max = n > 0 ? Math.min(n, altre.length + 1) : altre.length + 1;
    max = Math.max(2, max);
    var bers = a_caso(carta.varianti, rnd);
    var campo = [bers].concat(altre.slice(0, max - 1).map(function (c) { return a_caso(c.varianti, rnd); }));
    return { varia: varia, carta: carta, bers: bers, campo: mescola(campo, rnd), fallback: fallback, dom: domanda(varia, carta, fallback) };
  }

  /** Se l'azione è scritta all'infinito in una parola sola («bere»), la domanda cambia: «Chi lo fa: bere?» */
  function eInfinito(a) { return /^[^\s]+(are|ere|ire|rre)$/i.test(pulisci(a)); }

  /** La domanda per chi somministra e la risposta attesa. */
  function domanda(varia, carta, fallback) {
    var a = carta.azione, s = carta.soggetto;
    if (variaValida(varia) === 'azione') {
      return { titolo: 'Chi fa cosa', varia: 'azione', domanda: '«' + s + '» cosa fa?', risposta: a, azione: a, soggetto: s, nota: '' };
    }
    return {
      titolo: 'Chi fa cosa', varia: 'soggetto',
      domanda: eInfinito(a) ? 'Chi lo fa: «' + a + '»?' : 'Chi ' + a + '?',
      risposta: s, azione: a, soggetto: s,
      nota: fallback ? 'Nessun altro soggetto ha questa azione: le altre carte mostrano soggetti con azioni diverse.' : ''
    };
  }

  /** Gli avvisi per chi somministra: che cosa manca o è escluso, per la dimensione che varia ('' se niente). */
  function avvisi(info, varia) {
    varia = variaValida(varia);
    var l = [], nomi = function (x) { var n = x.map(function (y) { return y.nome; }); return n.length > 4 ? n.slice(0, 4).join(', ') + '…' : n.join(', '); };
    if (info.senzaSoggetto > 0) l.push(info.senzaSoggetto + (info.senzaSoggetto === 1 ? ' immagine senza soggetto esclusa' : ' immagini senza soggetto escluse') + ' (assegnalo nell\'editor del set)');
    if (info.senzaAzione > 0) l.push(info.senzaAzione + (info.senzaAzione === 1 ? ' immagine senza azione esclusa' : ' immagini senza azione escluse') + ' (manca l\'etichetta o l\'azione)');
    if (varia === 'azione') {
      var poche = info.soggetti.filter(function (S) { return S.carte.length < 2; });
      if (poche.length) l.push((poche.length === 1 ? '1 soggetto ha' : poche.length + ' soggetti hanno') + ' una sola azione e ' + (poche.length === 1 ? 'non si usa' : 'non si usano') + ' in «Varia azione» (' + nomi(poche) + ')');
    } else {
      var sole = info.azioni.filter(function (A) { return A.carte.length < 2; });
      if (info.soggetti.length >= 2 && sole.length) l.push((sole.length === 1 ? '1 azione ha' : sole.length + ' azioni hanno') + ' un solo soggetto (' + nomi(sole) + '): le altre carte mostrano soggetti con azioni diverse');
    }
    return l;
  }

  /** Perché non si può giocare con questa dimensione (testo per la schermata vuota). */
  function perche(info, varia) {
    if (!info.carte.length) return 'Servono immagini con il <b>soggetto</b> (nonno, mamma…) e l\'<b>azione</b> (beve, mangia la mela…): si assegnano nell\'editor del set.';
    if (variaValida(varia) === 'azione') return 'Con «Varia azione» serve almeno un soggetto con <b>2 azioni diverse</b> (es. il nonno che beve e il nonno che mangia).';
    return 'Con «Varia soggetto» servono almeno <b>2 soggetti diversi</b> (es. nonno e mamma).';
  }

  /**
   * Il dettaglio di una seduta a partire dai turni giocati.
   *   turni:     [{ chiave, label, azione, soggetto, varia?, setId?, setName?, setCat? }]
   *   risultati: { chiave: true | 'prompt' | false }
   *   ordine:    gli id dei set nell'ordine scelto (per l'elenco per set)
   * Restituisce { v, p, x, tot, itemDetails, setBreakdown } (setBreakdown con tutti i set coinvolti).
   */
  function riepilogo(turni, risultati, ordine) {
    var v = 0, p = 0, x = 0, itemDetails = [], perSet = {}, visti = [];
    (turni || []).forEach(function (t) {
      var r = (risultati || {})[t.chiave];
      if (r !== true && r !== 'prompt' && r !== false) return;
      if (r === true) v++; else if (r === 'prompt') p++; else x++;
      var d = { label: t.label, result: r };
      if (t.azione) d.azione = t.azione;
      if (t.soggetto) d.soggetto = t.soggetto;
      if (t.varia) d.varia = t.varia;
      if (t.setId) {
        d.setId = t.setId; d.setName = t.setName || '';
        if (!perSet[t.setId]) { perSet[t.setId] = { setId: t.setId, setName: t.setName || '', setCat: t.setCat || '', correct: 0, prompts: 0, incorrect: 0, total: 0, percentage: 0 }; visti.push(t.setId); }
        var s = perSet[t.setId];
        if (r === true) s.correct++; else if (r === 'prompt') s.prompts++; else s.incorrect++;
        s.total++;
      }
      itemDetails.push(d);
    });
    var seq = (ordine || []).filter(function (i) { return perSet[i]; }).concat(visti.filter(function (i) { return (ordine || []).indexOf(i) < 0; }));
    var setBreakdown = seq.map(function (i) { var s = perSet[i]; s.percentage = s.total ? Math.round(s.correct / s.total * 100) : 0; return s; });
    return { v: v, p: p, x: x, tot: v + p + x, itemDetails: itemDetails, setBreakdown: setBreakdown };
  }

  /** Il nome della dimensione che variava, per le schermate e i grafici. */
  function nomeVaria(v) { return variaValida(v) === 'azione' ? 'Varia azione' : 'Varia soggetto'; }

  /**
   * L'organizzazione per l'EDITOR del set: tutte le immagini (anche senza url o nascoste), per indice.
   *   soggetti: [{ key, nome, azioni: [{ key, nome, idx: [indici] }], n }]  (quelli senza soggetto in testa, con nome '')
   *   mancanti: { senzaSoggetto, senzaAzione, azioniUnSoggetto: [nomi], soggettiUnaAzione: [nomi] }
   */
  function organizza(items) {
    var soggetti = [], mS = {};
    var mancanti = { senzaSoggetto: 0, senzaAzione: 0, azioniUnSoggetto: [], soggettiUnaAzione: [] };
    (items || []).forEach(function (it, i) {
      var s = soggettoDi(it), a = azioneDi(it), ks = norm(s);
      if (!s) mancanti.senzaSoggetto++;
      if (!a) mancanti.senzaAzione++;
      var S = mS[ks];
      if (!S) { S = mS[ks] = { key: ks, nome: s, azioni: [], _a: {}, n: 0 }; soggetti.push(S); }
      var ka = norm(a), A = S._a[ka];
      if (!A) { A = S._a[ka] = { key: ka, nome: a, idx: [] }; S.azioni.push(A); }
      A.idx.push(i); S.n++;
    });
    soggetti.sort(function (x, y) { return (x.key === '' ? -1 : 0) - (y.key === '' ? -1 : 0); }); // senza soggetto in testa (ordine stabile per il resto)
    var perAzione = {};
    soggetti.forEach(function (S) {
      if (S.key !== '') {
        var buone = S.azioni.filter(function (A) { return A.key !== ''; });
        if (buone.length === 1) mancanti.soggettiUnaAzione.push(S.nome);
        buone.forEach(function (A) { (perAzione[A.key] = perAzione[A.key] || { nome: A.nome, n: 0 }).n++; });
      }
      delete S._a;
    });
    Object.keys(perAzione).forEach(function (k) { if (perAzione[k].n === 1) mancanti.azioniUnSoggetto.push(perAzione[k].nome); });
    return { soggetti: soggetti, mancanti: mancanti };
  }

  /** I soggetti già usati in un elenco di immagini (per i suggerimenti dell'editor), dal più usato. */
  function soggettiUsati(items) { return usati(items, soggettoDi); }
  /** Le azioni già usate (etichette o campo azione), dalla più usata. */
  function azioniUsate(items) { return usati(items, azioneDi); }
  function usati(items, f) {
    var n = {}, nomi = {};
    (items || []).forEach(function (i) { var s = f(i); if (s) { var k = norm(s); n[k] = (n[k] || 0) + 1; if (!nomi[k]) nomi[k] = s; } });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || (nomi[a] < nomi[b] ? -1 : 1); }).map(function (k) { return nomi[k]; });
  }

  const RUOLI = ['soggetto', 'azione'];

  function haCarteSeparate(items) {
    return items.some(item => RUOLI.includes(item.ruoloChiFaCosa));
  }

  function raccolte(items) {
    const pool = { soggetto: [], azione: [] };
    items.forEach(item => {
      const ruolo = item.ruoloChiFaCosa;
      if (item.hidden || !RUOLI.includes(ruolo) || !pulisci(item.label)) return;
      const foto = new Map();
      function aggiungi(url, maskedUrl) {
        if (url && !foto.has(url)) foto.set(url, { url, maskedUrl });
      }
      aggiungi(item.url, item.maskedUrl);
      (Array.isArray(item.variantiChiFaCosa) ? item.variantiChiFaCosa : []).forEach(url => aggiungi(url));
      Object.entries(item.variantUrls || {}).forEach(([indice, url]) => {
        aggiungi(url, (item.variantMaskedUrls || {})[indice]);
      });
      if (foto.size) pool[ruolo].push({ item, foto: [...foto.values()] });
    });
    return pool;
  }

  function puoCambiare(pool, corrente) {
    return pool.length > 1 || (pool.length === 1 && (!corrente || pool[0].foto.length > 1));
  }

  function pescaCarta(pool, corrente, rnd) {
    if (!puoCambiare(pool, corrente)) return corrente;
    const disponibili = pool.filter(carta => carta !== corrente?.carta || carta.foto.length > 1);
    const carta = a_caso(disponibili, rnd);
    const foto = carta === corrente?.carta ? carta.foto.filter(f => f !== corrente.foto) : carta.foto;
    return { carta, foto: a_caso(foto, rnd) };
  }

  return {
    RUOLI, haCarteSeparate, raccolte, puoCambiare, pescaCarta,
    MODO: MODO, LEGACY: LEGACY, VARIA: VARIA, modoCanonico: modoCanonico, eAzioneSoggetto: eAzioneSoggetto, variaValida: variaValida, nomeVaria: nomeVaria,
    norm: norm, azioneDi: azioneDi, soggettoDi: soggettoDi, chiaveCarta: chiaveCarta, etichetta: etichetta, giocabile: giocabile,
    costruisci: costruisci, bersagli: bersagli, chiaveBersaglio: chiaveBersaglio, nuovoMazzo: nuovoMazzo, estrai: estrai, turno: turno,
    domanda: domanda, avvisi: avvisi, perche: perche, riepilogo: riepilogo, organizza: organizza,
    soggettiUsati: soggettiUsati, azioniUsate: azioniUsate, mescola: mescola
  };
});
