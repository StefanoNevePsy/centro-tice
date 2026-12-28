// Tetto di spesa per le immagini Gemini: quanto si è speso in questo periodo, su QUESTO dispositivo.
// Modulo UMD: la logica è pura (si prova in Node con tools/test-gemini-batch.js); `crea()` aggiunge un piccolo
// strato sopra un archivio tipo localStorage. Le somme sono interi in millesimi di centesimo (1 $ = 100.000).
// Regola: prima di ogni invio si PRENOTA il costo (e si rifiuta ciò che supera il limite); a lavoro finito si
// CONFERMA solo il costo delle immagini riuscite e il resto si libera. Un lavoro resta nel periodo in cui è partito.
(function (radice, fabbrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabbrica();
  else radice.GeminiSpesa = fabbrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const UNITA = 100000; // per 1 dollaro
  // prezzo a immagine 1K (documentazione, dicembre 2026): 0,0336 $ subito, 0,0168 $ in batch
  const PREZZI = {
    'gemini-nano-banana-3': { subito: 3360, batch: 1680 },
    'gemini-nano-banana-2.1': { subito: 3360, batch: 1680 },
    'gemini-3.1-flash-lite-image': { subito: 3360, batch: 1680 }
  };
  const LIMITE_PREDEFINITO = 950000; // 9,50 $
  const GIORNO_PREDEFINITO = 1;
  const CHIAVE_REGISTRO = 'gemini_spesa_registro';
  const CHIAVE_CFG = 'gemini_spesa_cfg';

  function prezzo(modello, modo) {
    const p = PREZZI[modello];
    if (!p) throw new Error('Prezzo sconosciuto per il modello ' + modello);
    return modo === 'batch' ? p.batch : p.subito;
  }
  const dollari = (mc) => (mc / UNITA).toFixed(2).replace('.', ',') + ' $';
  const giornoValido = (g) => Math.min(31, Math.max(1, Math.round(Number(g)) || GIORNO_PREDEFINITO));

  // il giorno di rinnovo del mese (anno, mese 0-11): nei mesi corti è l'ultimo giorno
  function rinnovo(anno, mese, giorno) {
    const ultimo = new Date(anno, mese + 1, 0).getDate();
    return new Date(anno, mese, Math.min(giornoValido(giorno), ultimo)).getTime();
  }
  // il periodo che contiene l'istante `ms` (ora locale): { inizio, fine } (fine esclusa)
  function periodo(ms, giorno) {
    const d = new Date(ms), a = d.getFullYear(), m = d.getMonth();
    const questo = rinnovo(a, m, giorno);
    return ms >= questo ? { inizio: questo, fine: rinnovo(a, m + 1, giorno) } : { inizio: rinnovo(a, m - 1, giorno), fine: questo };
  }

  const vuoto = () => ({ voci: [] });
  const costoVoce = (v) => (v.speso == null ? v.prenotato : v.speso);
  function usato(reg, ms, giorno) {
    const p = periodo(ms, giorno);
    return (reg.voci || []).reduce((s, v) => (v.quando >= p.inizio && v.quando < p.fine ? s + costoVoce(v) : s), 0);
  }
  const disponibile = (reg, cfg, ms) => Math.max(0, cfg.limite - usato(reg, ms, cfg.giorno));
  const quante = (disp, modello, modo) => Math.floor(disp / prezzo(modello, modo));

  // voce: { id, n, modello, modo }. Ripetere la stessa prenotazione ancora aperta non costa due volte.
  function prenota(reg, voce, cfg, ms) {
    const prec = (reg.voci || []).find((v) => v.id === voce.id);
    if (prec && prec.speso == null) return { ok: true, reg };
    const unit = prezzo(voce.modello, voce.modo), costo = unit * voce.n, disp = disponibile(reg, cfg, ms);
    if (costo > disp) return { ok: false, reg, disponibile: disp, costo };
    const voci = (reg.voci || []).filter((v) => v.id !== voce.id);
    voci.push({ id: voce.id, quando: ms, n: voce.n, modello: voce.modello, modo: voce.modo, unit, prenotato: costo, speso: null });
    return { ok: true, reg: { voci } };
  }
  // conferma il costo delle sole immagini riuscite (0 = libera tutto). Una voce già chiusa non si tocca.
  function chiudi(reg, id, riuscite) {
    return { voci: (reg.voci || []).map((v) => (v.id === id && v.speso == null ? Object.assign({}, v, { speso: Math.max(0, Math.min(v.n, riuscite)) * v.unit }) : v)) };
  }

  // archivio: oggetto con getItem/setItem (localStorage); serratura: navigator.locks (se c'è: due schede aperte)
  function crea(o) {
    const archivio = o.archivio, ora = o.ora || (() => Date.now()), serratura = o.serratura || null;
    let coda = Promise.resolve();
    function bloccato(fn) {
      const esegui = () => (serratura ? serratura.request('tice-gemini-spesa', fn) : fn());
      const r = coda.then(esegui, esegui);
      coda = r.catch(() => {});
      return r;
    }
    const leggiJson = (k, d) => { try { const x = JSON.parse(archivio.getItem(k) || 'null'); return x || d; } catch (e) { return d; } };
    const registro = () => { const r = leggiJson(CHIAVE_REGISTRO, vuoto()); return Array.isArray(r.voci) ? r : vuoto(); };
    function scrivi(reg) {
      const limite = ora() - 400 * 864e5; // voci vecchie di oltre un anno: non servono più
      archivio.setItem(CHIAVE_REGISTRO, JSON.stringify({ voci: reg.voci.filter((v) => v.quando >= limite) }));
    }
    function config() {
      const c = leggiJson(CHIAVE_CFG, {});
      return { limite: Number.isFinite(c.limite) && c.limite >= 0 ? Math.round(c.limite) : LIMITE_PREDEFINITO, giorno: giornoValido(c.giorno || GIORNO_PREDEFINITO) };
    }
    function salvaConfig(c) {
      const n = Object.assign(config(), c);
      archivio.setItem(CHIAVE_CFG, JSON.stringify({ limite: Math.max(0, Math.round(n.limite)), giorno: giornoValido(n.giorno) }));
    }
    function riepilogo(modello) {
      const c = config(), reg = registro(), u = usato(reg, ora(), c.giorno), disp = Math.max(0, c.limite - u);
      return { usato: u, limite: c.limite, giorno: c.giorno, disponibile: disp, subito: quante(disp, modello, 'subito'), batch: quante(disp, modello, 'batch'), fine: periodo(ora(), c.giorno).fine };
    }
    return {
      config, salvaConfig, riepilogo, registro,
      prenota: (voce) => bloccato(() => {
        const r = prenota(registro(), voce, config(), ora());
        if (r.ok) scrivi(r.reg);
        return r;
      }),
      chiudi: (id, riuscite) => bloccato(() => { scrivi(chiudi(registro(), id, riuscite)); })
    };
  }

  return { UNITA, PREZZI, LIMITE_PREDEFINITO, GIORNO_PREDEFINITO, CHIAVE_REGISTRO, CHIAVE_CFG, prezzo, dollari, periodo, usato, disponibile, quante, prenota, chiudi, crea };
});
