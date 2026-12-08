/**
 * «Chi fa cosa»: la logica della modalità (pura, niente DOM: si prova in Node).
 *
 * Un set di «Chi fa cosa» ha due sezioni:
 *   - `soggetto` (carta a sinistra): es. «Nonno» (4 varianti di immagine), «Bimbo» (5 varianti)…
 *   - `complemento` (carta a destra, azione o complemento oggetto): es. «Bicchiere» (3 varianti), «Palla» (4 varianti)…
 *
 * Ogni immagine del set con `ruolo` ('soggetto' | 'complemento') appartiene alla voce identificata dalla sua `label`
 * normalizzata (trim + minuscolo): tutte le immagini con lo stesso ruolo e la stessa etichetta sono VARIANTI di quella voce.
 *
 * Durante la partita si mostrano 2 flashcard affiancate (sinistra: soggetto, destra: complemento).
 * Ad ogni turno si può randomizzare solo il soggetto, solo il complemento, oppure entrambi:
 * la randomizzazione estrae in modo equo sia tra tutte le voci della categoria che tra tutte le varianti di quella voce.
 *
 * I punteggi si prendono separatamente per `soggetto` e `complemento` (2 misure / sottoattività nel Programma).
 * Le modalità del vecchio disegno (`chi_lo_fa`, `cosa_fa`) restano come alias di `chi_cosa`.
 */
(function (radice, fabbrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabbrica();
  else radice.TiceAzioni = fabbrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MODO = 'chi_cosa';
  var LEGACY = { chi_lo_fa: MODO, cosa_fa: MODO };
  var RUOLI = ['soggetto', 'complemento'];
  var MISURE_DEFAULT = [
    { id: 'soggetto', nome: 'Soggetto' },
    { id: 'complemento', nome: 'Complemento' }
  ];

  /** Le modalità della vecchia versione, che ora sono la stessa «Chi fa cosa». */
  function modoCanonico(m) { return LEGACY[m] || m; }
  /** È «Chi fa cosa» (anche con il nome vecchio)? */
  function eAzioneSoggetto(engine) { return engine === MODO || !!LEGACY[engine]; }

  function pulisci(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function norm(s) { return pulisci(s).toLowerCase(); }

  function ruoloDi(it) {
    if (!it) return '';
    var r = norm(it.ruolo);
    if (r === 'soggetto') return 'soggetto';
    if (r === 'complemento' || r === 'azione') return 'complemento';
    return '';
  }

  function nomeDi(it) {
    if (!it) return '';
    return pulisci(it.label != null ? it.label : it.l);
  }

  /** L'immagine si può giocare? (c'è un'immagine e non è nascosta) */
  function giocabile(it) { return !!(it && it.url && !it.hidden); }

  function mescola(a, rnd) {
    var v = a.slice(), r = rnd || Math.random;
    for (var i = v.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = v[i]; v[i] = v[j]; v[j] = t;
    }
    return v;
  }

  /**
   * Organizza le immagini giocabili nelle 2 categorie (soggetti e complementi), raggruppando le varianti.
   * Restituisce:
   *   {
   *     soggetti: [{ key, nome, varianti: [item…] }],
   *     complementi: [{ key, nome, varianti: [item…] }],
   *     senzaRuolo: n, senzaNome: n, immagini: n,
   *     immaginiSoggetti: n, immaginiComplementi: n
   *   }
   */
  function costruisci(items) {
    var tutte = (items || []).filter(giocabile);
    var info = {
      soggetti: [], complementi: [],
      senzaRuolo: 0, senzaNome: 0,
      immagini: tutte.length, immaginiSoggetti: 0, immaginiComplementi: 0,
      _s: {}, _c: {}
    };
    tutte.forEach(function (it) {
      var r = ruoloDi(it);
      var nome = nomeDi(it);
      if (!r) { info.senzaRuolo++; return; }
      if (!nome) { info.senzaNome++; return; }
      var k = norm(nome);
      var mappa = r === 'soggetto' ? info._s : info._c;
      var lista = r === 'soggetto' ? info.soggetti : info.complementi;
      if (r === 'soggetto') info.immaginiSoggetti++;
      else info.immaginiComplementi++;
      var voce = mappa[k];
      if (!voce) {
        voce = mappa[k] = { key: k, nome: nome, ruolo: r, varianti: [] };
        lista.push(voce);
      }
      voce.varianti.push(it);
    });
    return info;
  }

  function giocabileInfo(info) {
    return !!(info && info.soggetti.length >= 1 && info.complementi.length >= 1);
  }

  /** Mazzo shuffle-bag: ogni giro contiene tutti gli elementi una volta sola; mai lo stesso due volte di fila (se len > 1). */
  function nuovoMazzo() { return { coda: [], ultimo: null, giro: 0 }; }

  function estraiDaMazzo(mazzo, lista, chiaveFn, rnd) {
    if (!lista || !lista.length) return null;
    if (lista.length === 1) {
      var solo = lista[0];
      mazzo.ultimo = chiaveFn(solo);
      if (mazzo.giro === 0) mazzo.giro = 1;
      return solo;
    }
    var validi = {};
    lista.forEach(function (el) { validi[chiaveFn(el)] = true; });
    mazzo.coda = mazzo.coda.filter(function (el) { return validi[chiaveFn(el)]; });
    if (!mazzo.coda.length) {
      var c = mescola(lista, rnd);
      if (mazzo.ultimo != null && chiaveFn(c[0]) === mazzo.ultimo) {
        var k = c.findIndex(function (x) { return chiaveFn(x) !== mazzo.ultimo; });
        if (k > 0) { var t = c[0]; c[0] = c[k]; c[k] = t; }
      }
      mazzo.coda = c;
      mazzo.giro++;
    }
    var b = mazzo.coda.shift();
    if (mazzo.ultimo != null && chiaveFn(b) === mazzo.ultimo && mazzo.coda.length) {
      var altro = mazzo.coda.shift();
      mazzo.coda.push(b);
      b = altro;
    }
    mazzo.ultimo = chiaveFn(b);
    return b;
  }

  function nuovoStato(info, rnd) {
    var st = {
      info: info,
      mazzoSogg: nuovoMazzo(),
      mazzoComp: nuovoMazzo(),
      varSogg: {},
      varComp: {},
      sogg: null,
      comp: null
    };
    if (giocabileInfo(info)) estraiEntrambi(st, rnd);
    return st;
  }

  function _chiaveVoce(v) { return v.key; }
  function _chiaveVariante(it) { return String(it._varId || it.url || '') + '|' + norm(nomeDi(it)); }

  function estraiLato(stato, lato, rnd) {
    if (!stato || !stato.info) return null;
    var isSogg = lato === 'soggetto';
    var lista = isSogg ? stato.info.soggetti : stato.info.complementi;
    if (!lista || !lista.length) return null;
    var mazzoCat = isSogg ? stato.mazzoSogg : stato.mazzoComp;
    var mazziVar = isSogg ? stato.varSogg : stato.varComp;
    var voce = estraiDaMazzo(mazzoCat, lista, _chiaveVoce, rnd);
    if (!voce || !voce.varianti.length) return null;
    var mVar = mazziVar[voce.key] || (mazziVar[voce.key] = nuovoMazzo());
    // Assicura chiave univoca anche se due varianti condividessero lo stesso url in test/dati particolari
    var variantiConIdx = voce.varianti.map(function (it, idx) { return { it: it, idx: idx }; });
    var estratto = estraiDaMazzo(mVar, variantiConIdx, function (x) { return String(x.idx) + '|' + _chiaveVariante(x.it); }, rnd);
    var res = {
      voce: voce,
      item: estratto.it,
      varIdx: estratto.idx,
      varTot: voce.varianti.length
    };
    if (isSogg) stato.sogg = res;
    else stato.comp = res;
    return res;
  }

  function estraiEntrambi(stato, rnd) {
    return {
      sogg: estraiLato(stato, 'soggetto', rnd),
      comp: estraiLato(stato, 'complemento', rnd)
    };
  }

  function avvisi(info) {
    var l = [];
    if (!info) return l;
    if (info.senzaRuolo > 0) {
      l.push(info.senzaRuolo + (info.senzaRuolo === 1 ? ' immagine non è assegnata a Soggetti o Complementi' : ' immagini non sono assegnate a Soggetti o Complementi'));
    }
    if (info.senzaNome > 0) {
      l.push(info.senzaNome + (info.senzaNome === 1 ? ' immagine è senza nome' : ' immagini sono senza nome'));
    }
    return l;
  }

  function perche(info) {
    if (!info || (!info.soggetti.length && !info.complementi.length)) {
      return 'Servono immagini divise in <b>Soggetti</b> (es. nonno, bimbo) e <b>Azioni / Complementi</b> (es. bicchiere, palla): si preparano nell\'editor del set.';
    }
    if (!info.soggetti.length) {
      return 'Manca almeno un <b>Soggetto</b> con immagine visibile nella sezione sinistra del set.';
    }
    if (!info.complementi.length) {
      return 'Manca almeno un’<b>Azione / Complemento</b> con immagine visibile nella sezione destra del set.';
    }
    return '';
  }

  /**
   * Riepilogo separato per uno dei due lati ('soggetto' | 'complemento').
   *   prove: [{ chiave, lato, result: true | 'prompt' | false, soggetto, complemento, label, setId?, setName?, setCat? }]
   */
  function riepilogoLato(prove, lato, ordine) {
    var v = 0, p = 0, x = 0, itemDetails = [], perSet = {}, visti = [];
    (prove || []).forEach(function (pr) {
      if (!pr || pr.lato !== lato) return;
      var r = pr.result;
      if (r !== true && r !== 'prompt' && r !== false) return;
      if (r === true) v++; else if (r === 'prompt') p++; else x++;
      var d = {
        label: pr.label || (pr.soggetto && pr.complemento ? pr.soggetto + ' · ' + pr.complemento : (pr.soggetto || pr.complemento || '')),
        result: r,
        lato: lato
      };
      if (pr.soggetto) d.soggetto = pr.soggetto;
      if (pr.complemento) d.complemento = pr.complemento;
      if (pr.setId) {
        d.setId = pr.setId; d.setName = pr.setName || '';
        if (!perSet[pr.setId]) {
          perSet[pr.setId] = { setId: pr.setId, setName: pr.setName || '', setCat: pr.setCat || '', correct: 0, prompts: 0, incorrect: 0, total: 0, percentage: 0 };
          visti.push(pr.setId);
        }
        var s = perSet[pr.setId];
        if (r === true) s.correct++; else if (r === 'prompt') s.prompts++; else s.incorrect++;
        s.total++;
      }
      itemDetails.push(d);
    });
    var seq = (ordine || []).filter(function (i) { return perSet[i]; }).concat(visti.filter(function (i) { return (ordine || []).indexOf(i) < 0; }));
    var setBreakdown = seq.map(function (i) { var s = perSet[i]; s.percentage = s.total ? Math.round(s.correct / s.total * 100) : 0; return s; });
    var tot = v + p + x;
    return {
      lato: lato, v: v, p: p, x: x, tot: tot,
      pct: tot ? Math.round(v / tot * 100) : 0,
      itemDetails: itemDetails, setBreakdown: setBreakdown
    };
  }

  function riepilogo(prove, ordine) {
    var sogg = riepilogoLato(prove, 'soggetto', ordine);
    var comp = riepilogoLato(prove, 'complemento', ordine);
    var v = sogg.v + comp.v, p = sogg.p + comp.p, x = sogg.x + comp.x, tot = v + p + x;
    return {
      soggetto: sogg,
      complemento: comp,
      totale: { v: v, p: p, x: x, tot: tot, pct: tot ? Math.round(v / tot * 100) : 0 }
    };
  }

  /**
   * Organizzazione per l'EDITOR del set (include tutte le immagini, anche senza url o nascoste).
   *   soggetti:    [{ key, nome, idx: [indici] }]
   *   complementi: [{ key, nome, idx: [indici] }]
   *   senzaRuolo:  [indici]
   *   conteggi:    { nSoggetti, imgSoggetti, nComplementi, imgComplementi, nSenzaRuolo }
   */
  function organizza(items) {
    var soggetti = [], complementi = [], senzaRuolo = [];
    var mS = {}, mC = {};
    var imgSoggetti = 0, imgComplementi = 0;
    (items || []).forEach(function (it, i) {
      var r = ruoloDi(it);
      if (!r) { senzaRuolo.push(i); return; }
      var nome = nomeDi(it);
      var k = norm(nome);
      var mappa = r === 'soggetto' ? mS : mC;
      var lista = r === 'soggetto' ? soggetti : complementi;
      if (r === 'soggetto') imgSoggetti++; else imgComplementi++;
      var V = mappa[k];
      if (!V) { V = mappa[k] = { key: k, nome: nome, idx: [] }; lista.push(V); }
      V.idx.push(i);
    });
    return {
      soggetti: soggetti,
      complementi: complementi,
      senzaRuolo: senzaRuolo,
      conteggi: {
        nSoggetti: soggetti.length,
        imgSoggetti: imgSoggetti,
        nComplementi: complementi.length,
        imgComplementi: imgComplementi,
        nSenzaRuolo: senzaRuolo.length
      }
    };
  }

  return {
    MODO: MODO, LEGACY: LEGACY, RUOLI: RUOLI, MISURE_DEFAULT: MISURE_DEFAULT,
    modoCanonico: modoCanonico, eAzioneSoggetto: eAzioneSoggetto,
    norm: norm, ruoloDi: ruoloDi, nomeDi: nomeDi, giocabile: giocabile, mescola: mescola,
    costruisci: costruisci, giocabileInfo: giocabileInfo,
    nuovoMazzo: nuovoMazzo, estraiDaMazzo: estraiDaMazzo,
    nuovoStato: nuovoStato, estraiLato: estraiLato, estraiEntrambi: estraiEntrambi,
    avvisi: avvisi, perche: perche,
    riepilogoLato: riepilogoLato, riepilogo: riepilogo,
    organizza: organizza
  };
});
