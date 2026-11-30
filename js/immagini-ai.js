// Generatori di immagini AI: catalogo dei modelli, costruzione delle richieste, lettura delle risposte,
// messaggi d'errore chiari, migrazione delle preferenze e ciclo delle «varianti in blocco».
// Modulo PURO (UMD, nessun DOM, nessuna rete): lo usano js/nvidia.js, js/pollinations.js e js/varianti-ai.js,
// e si prova in Node con tools/test-immagini-ai.js. Verificato sulle pagine ufficiali a novembre 2026.
(function (radice, fabbrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabbrica();
  else radice.ImmaginiAI = fabbrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------------------------
  // Errori: ogni errore porta un `tipo` che dice cosa fare.
  //   chiave  = chiave/token non valido (inutile riprovare)      quota  = quota o credito finiti (inutile riprovare)
  //   limite  = troppe richieste (si riprova dopo una pausa)     filtro = contenuto bloccato dal servizio (si salta)
  //   modello = modello non più disponibile                      rete/server/altro = si salta e si continua
  // ---------------------------------------------------------------------------------------------
  function errore(tipo, messaggio) { const e = new Error(messaggio); e.tipo = tipo; return e; }
  const tronca = (s, n) => String(s == null ? '' : s).slice(0, n);
  const nuovoSeme = () => 1 + Math.floor(Math.random() * 4294967293); // mai 0: per FLUX.1 Schnell 0 vuol dire «a caso»

  // ---------------------------------------------------------------------------------------------
  // NVIDIA  (https://ai.api.nvidia.com/v1/genai/<org>/<modello>, Bearer, risposta {artifacts:[{base64,finishReason,seed}]})
  // ruolo: 'veloce' | 'qualita' = modello consigliato; riferimento: accetta un'immagine di riferimento (nessuno su NVIDIA:
  // l'editing di FLUX.2 Klein in anteprima accetta solo immagini d'esempio predefinite, quindi non si usa per le varianti)
  // ---------------------------------------------------------------------------------------------
  const NVIDIA_BASE = 'https://ai.api.nvidia.com/v1/genai/';
  const NVIDIA_MODELLI = [
    { id: 'black-forest-labs/flux.2-klein-4b', famiglia: 'klein', verificato: true, ruolo: 'veloce', riferimento: false, etichetta: 'FLUX.2 Klein 4B — consigliato (veloce, ~3 s)' },
    { id: 'black-forest-labs/flux.3-image-klein', famiglia: 'klein3', verificato: true, ruolo: 'qualita', riferimento: false, etichetta: 'FLUX.3 Image Klein — consigliato (qualità, più lento)' },
    { id: 'black-forest-labs/flux.1-schnell', famiglia: 'schnell', verificato: true, ruolo: null, riferimento: false, etichetta: 'FLUX.1 Schnell — veloce' },
    { id: 'black-forest-labs/flux.1-dev', famiglia: 'dev', verificato: true, ruolo: null, riferimento: false, etichetta: 'FLUX.1 Dev — alta qualità, lento (~1 min)' },
    // nell'indice ma da confermare con la chiave: compaiono solo se «Aggiorna» li trova attivi
    { id: 'stabilityai/stable-diffusion-3-medium', famiglia: 'sd3', verificato: false, ruolo: null, riferimento: false, etichetta: 'Stable Diffusion 3 Medium' },
    { id: 'stabilityai/stable-diffusion-xl', famiglia: 'sdxl', verificato: false, ruolo: null, riferimento: false, etichetta: 'SDXL' },
    { id: 'briaai/bria-2.3', famiglia: 'sd3', verificato: false, ruolo: null, riferimento: false, etichetta: 'Bria 2.3 — licenza commerciale' },
    // futuri: si accendono da soli quando NVIDIA li pubblica
    { id: 'qwen/qwen-image', famiglia: 'generico', verificato: false, ruolo: null, riferimento: false, etichetta: 'Qwen-Image — testo nelle immagini' },
    { id: 'qwen/qwen-image-2512', famiglia: 'generico', verificato: false, ruolo: null, riferimento: false, etichetta: 'Qwen-Image 2512' },
    { id: 'nvidia/sana', famiglia: 'generico', verificato: false, ruolo: null, riferimento: false, etichetta: 'SANA — ultra veloce' },
    { id: 'nvidia/sana-1.5', famiglia: 'generico', verificato: false, ruolo: null, riferimento: false, etichetta: 'SANA 1.5' }
  ];
  // non più nell'indice di NVIDIA: dove passa chi li aveva scelti
  const NVIDIA_RITIRATI = {
    'black-forest-labs/flux.2-dev': 'black-forest-labs/flux.3-image-klein',
    'black-forest-labs/flux.2-klein-9b': 'black-forest-labs/flux.3-image-klein',
    'stabilityai/stable-diffusion-3.5-large': 'black-forest-labs/flux.3-image-klein',
    'black-forest-labs/flux.1-kontext-dev': 'black-forest-labs/flux.2-klein-4b',
    'black-forest-labs/flux.1-kontext-pro': 'black-forest-labs/flux.2-klein-4b'
  };
  const NVIDIA_PREDEFINITO = 'black-forest-labs/flux.2-klein-4b';
  const modelloNvidia = (id) => NVIDIA_MODELLI.find((m) => m.id === id) || null;

  // il corpo JSON per ogni famiglia (campi come da pagina ufficiale del modello)
  function nvidiaCorpo(id, prompt, o) {
    o = o || {};
    const m = modelloNvidia(id);
    const fam = m ? m.famiglia : 'generico';
    const seed = o.seed != null ? o.seed : nuovoSeme();
    const w = o.width || 1024, h = o.height || 1024;
    switch (fam) {
      case 'schnell': // prompt ≤ 10000, 768–1344, steps 1–4, cfg_scale 0, solo testo → immagine
        return { prompt: tronca(prompt, 10000), mode: 'base', width: w, height: h, seed, steps: 4, cfg_scale: 0, samples: 1 };
      case 'klein': // steps 1–4, cfg_scale 0; «Image Editing» non si usa (solo immagini d'esempio)
        return { prompt: tronca(prompt, 2000), mode: 'Image Generation', width: w, height: h, seed, steps: 4, cfg_scale: 0, samples: 1 };
      case 'klein3': // prompt ≤ 2000, steps fino a 50 (predefinito 50), cfg_scale 3.5 (> 1, ≤ 20)
        return { prompt: tronca(prompt, 2000), mode: 'Image Generation', width: w, height: h, seed, steps: o.steps || 50, cfg_scale: 3.5, samples: 1 };
      case 'dev':
        return { prompt: tronca(prompt, 10000), mode: 'base', cfg_scale: 3.5, width: w, height: h, seed, steps: 30 };
      case 'sdxl':
        return { text_prompts: [{ text: tronca(prompt, 2000), weight: 1 }], cfg_scale: 5, sampler: 'K_EULER_ANCESTRAL', seed, steps: 25 };
      case 'sd3':
        return { prompt: tronca(prompt, 10000), cfg_scale: 5, aspect_ratio: '1:1', seed, steps: 30, negative_prompt: '' };
      default:
        return { prompt: tronca(prompt, 2000), width: w, height: h, seed, steps: 4 };
    }
  }
  function nvidiaRichiesta(id, prompt, chiave, o) {
    return {
      url: NVIDIA_BASE + id,
      metodo: 'POST',
      intestazioni: { 'Authorization': 'Bearer ' + chiave, 'Accept': 'application/json', 'Content-Type': 'application/json' },
      corpo: nvidiaCorpo(id, prompt, o)
    };
  }
  function mimeDa(b64) { return b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('UklGR') ? 'image/webp' : b64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg'; }
  // risposta di un modello → data URL. finishReason: SUCCESS | ERROR | CONTENT_FILTERED
  function nvidiaRisposta(dati) {
    const art = dati && dati.artifacts && dati.artifacts[0];
    if (art) {
      if (art.finishReason === 'CONTENT_FILTERED') throw errore('filtro', 'NVIDIA ha bloccato l\'immagine con il suo filtro dei contenuti: cambia un po\' la descrizione e riprova.');
      if (art.finishReason === 'ERROR') throw errore('altro', 'NVIDIA non è riuscita a generare l\'immagine (ERROR): riprova.');
    }
    const b64 = (art && art.base64) || (dati && (dati.image
      || (dati.images && dati.images[0] && (typeof dati.images[0] === 'string' ? dati.images[0] : dati.images[0].image || dati.images[0].base64))
      || (dati.data && dati.data[0] && dati.data[0].b64_json)));
    if (!b64 || typeof b64 !== 'string') throw errore('altro', 'Risposta NVIDIA senza immagine.');
    return 'data:' + mimeDa(b64) + ';base64,' + b64;
  }
  function nvidiaErrore(stato, dettaglio, id) {
    const d = tronca(dettaglio, 250);
    if (stato === 401 || stato === 403) return errore('chiave', 'Chiave NVIDIA non valida o scaduta: controllala in Impostazioni > API.');
    if (stato === 402) return errore('quota', 'Credito NVIDIA finito (402): controlla il tuo account su build.nvidia.com.');
    if (stato === 404) return errore('modello', NVIDIA_RITIRATI[id]
      ? 'Il modello «' + id + '» non è più disponibile su NVIDIA: scegli ' + NVIDIA_RITIRATI[id] + ' nelle Impostazioni.'
      : 'Il modello «' + id + '» non è più disponibile: premi Aggiorna nelle Impostazioni.');
    if (stato === 422) return errore('altro', 'NVIDIA non accetta i parametri per «' + id + '» (422): ' + d);
    if (stato === 429) return errore('limite', 'Troppe richieste a NVIDIA (circa 40 al minuto): aspetta un minuto e riprova.');
    if (stato >= 500) return errore('server', 'NVIDIA non risponde in questo momento (' + stato + '): riprova tra poco.');
    return errore('altro', 'Errore NVIDIA (' + stato + '): ' + d);
  }

  // ---------------------------------------------------------------------------------------------
  // Cloudflare Workers AI. L'app parla con un Worker dell'utente (workers.dev, che risolve il CORS e tiene il binding AI):
  // https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{modello}. Piano gratuito: 10.000 neuroni al giorno,
  // poi le richieste falliscono. I modelli FLUX.2 vogliono multipart (lo costruisce il Worker): campi prompt, width, height,
  // steps, seed e le immagini di riferimento come input_image_0, input_image_1… (vedi CLOUDFLARE_WORKER_CODE in pollinations.js).
  // ---------------------------------------------------------------------------------------------
  const CLOUDFLARE_MODELLI = [
    { value: '@cf/black-forest-labs/flux-1-schnell', multipart: false, riferimento: false, ruolo: 'veloce', steps: 4, etichetta: 'FLUX.1 Schnell — consigliato (veloce, economico)' },
    { value: '@cf/black-forest-labs/flux-2-klein-4b', multipart: true, riferimento: true, ruolo: 'qualita', steps: 4, neuroni: 104, etichetta: 'FLUX.2 Klein 4B — consigliato (qualità, con riferimento, ~100 neuroni)' },
    { value: '@cf/black-forest-labs/flux-2-klein-9b', multipart: true, riferimento: true, ruolo: null, steps: null, etichetta: 'FLUX.2 Klein 9B — migliore, con riferimento, consuma molto' },
    { value: '@cf/black-forest-labs/flux-2-dev', multipart: true, riferimento: true, ruolo: null, steps: null, etichetta: 'FLUX.2 Dev — multi-riferimento, consuma molto' },
    { value: '@cf/leonardo/lucid-origin', multipart: false, riferimento: false, ruolo: null, steps: 25, etichetta: 'Leonardo Lucid Origin — buono con il testo' },
    { value: '@cf/leonardo/phoenix-1.0', multipart: false, riferimento: false, ruolo: null, steps: 25, etichetta: 'Leonardo Phoenix 1.0' }
  ];
  const CLOUDFLARE_PREDEFINITO = '@cf/black-forest-labs/flux-2-klein-4b';
  const modelloCloudflare = (v) => CLOUDFLARE_MODELLI.find((m) => m.value === v) || null;

  // corpo JSON inviato al Worker (riferimenti = immagini base64 senza «data:»; solo per i modelli che li accettano)
  function cloudflareCorpo(modello, prompt, o) {
    o = o || {};
    const m = modelloCloudflare(modello);
    const c = { prompt: tronca(prompt, 2048), width: o.width || 1024, height: o.height || 1024, model: modello };
    const steps = m ? m.steps : null;
    if (steps) c.steps = steps; // 9B e Dev: si lascia il valore del modello
    if (m && m.multipart) c.seed = o.seed != null ? o.seed : nuovoSeme();
    const rif = (o.riferimenti || []).map(soloBase64).filter(Boolean).slice(0, 4);
    if (rif.length && m && m.riferimento) c.images = rif;
    return c;
  }
  function soloBase64(s) { const t = String(s || ''); const i = t.indexOf('base64,'); return i >= 0 ? t.slice(i + 7) : t; }
  function cloudflareRichiesta(urlWorker, token, modello, prompt, o) {
    const intestazioni = { 'Content-Type': 'application/json' };
    if (token) intestazioni['Authorization'] = 'Bearer ' + token;
    return { url: urlWorker, metodo: 'POST', intestazioni, corpo: cloudflareCorpo(modello, prompt, o) };
  }
  const RE_QUOTA = /neurons|daily free allocation|4006|quota|exceeded|upgrade to .*paid/i;
  function cloudflareErrore(stato, dettaglio) {
    const d = tronca(dettaglio, 300);
    if (stato === 402 || RE_QUOTA.test(d)) return errore('quota', 'Quota giornaliera Cloudflare finita (10.000 neuroni gratis al giorno): riprova domani, oppure scegli FLUX.1 Schnell che consuma meno.');
    if (stato === 401) return errore('chiave', 'Token del Worker Cloudflare non valido: controlla l\'Auth Token nelle Impostazioni.');
    if (stato === 403) return errore('chiave', 'Cloudflare ha rifiutato la richiesta (403): controlla il Worker e il suo binding AI.');
    if (stato === 429) return errore('limite', 'Troppe richieste a Cloudflare: aspetta un minuto e riprova.');
    if (/NSFW|flagged|safety|moderat/i.test(d)) return errore('filtro', 'Cloudflare ha bloccato l\'immagine con il suo filtro: cambia un po\' la descrizione.');
    if (/no such model|model.*not found|5007|unknown model/i.test(d)) return errore('modello', 'Il modello scelto non è disponibile su Cloudflare: sceglierne un altro nelle Impostazioni.');
    if (stato >= 500) return errore('server', 'Errore del Worker Cloudflare (' + stato + '): ' + d);
    return errore('altro', 'Errore Cloudflare (' + stato + '): ' + d);
  }
  // risposta del Worker {image, rif?}: `rif` = quanti riferimenti il Worker ha davvero usato (un Worker vecchio non lo scrive)
  function cloudflareRisposta(dati, inviati) {
    if (dati && dati.error) throw cloudflareErrore(500, String(dati.error));
    if (!dati || !dati.image || typeof dati.image !== 'string') throw errore('altro', 'Nessuna immagine restituita dal Worker.');
    const usati = Number(dati.rif) || 0;
    return {
      dataUrl: 'data:' + mimeDa(dati.image) + ';base64,' + dati.image,
      riferimentiUsati: usati,
      avviso: inviati && usati < inviati ? 'Il Worker Cloudflare non è aggiornato: l\'immagine di riferimento è stata ignorata. Incolla di nuovo il codice del Worker (Impostazioni > Immagini > «Come configurare il Worker»).' : ''
    };
  }

  // ---------------------------------------------------------------------------------------------
  // Preferenze salvate: i modelli ritirati passano a uno esistente. `mem` ha getItem/setItem (localStorage).
  // ---------------------------------------------------------------------------------------------
  function migraPreferenze(mem) {
    const out = { nvidia: null, cloudflare: null };
    let n = null, c = null;
    try { n = mem.getItem('nvidia_image_model'); c = mem.getItem('cloudflare_model'); } catch (e) { return out; }
    if (n && NVIDIA_RITIRATI[n]) { out.nvidia = { da: n, a: NVIDIA_RITIRATI[n] }; try { mem.setItem('nvidia_image_model', NVIDIA_RITIRATI[n]); mem.setItem('nvidia_image_model_migrato', n); } catch (e) { /* niente */ } }
    if (c && !modelloCloudflare(c)) { out.cloudflare = { da: c, a: CLOUDFLARE_PREDEFINITO }; try { mem.setItem('cloudflare_model', CLOUDFLARE_PREDEFINITO); } catch (e) { /* niente */ } }
    return out;
  }
  // gli slug personalizzati ritirati si tolgono dall'elenco dell'utente
  function ripulisciPersonalizzati(lista) { return (Array.isArray(lista) ? lista : []).filter((id) => typeof id === 'string' && !NVIDIA_RITIRATI[id]); }

  // ---------------------------------------------------------------------------------------------
  // Varianti in blocco
  // ---------------------------------------------------------------------------------------------
  // modificatori (in inglese: i modelli vanno meglio) che cambiano a ogni variante; «stile» cambia lo stile, non il soggetto
  const VARIAZIONI = {
    persone: { etichetta: 'persone diverse', en: ['a different person with a different face and hairstyle', 'wearing glasses', 'with a different hair color', 'wearing different clothes', 'with a different skin tone', 'with a beard or a different hairstyle', 'a person of a different age', 'with a different build'] },
    pose: { etichetta: 'pose diverse', en: ['in a different pose', 'seen from a different angle', 'close-up view', 'full body view', 'three-quarter view', 'seen from the side', 'mid-action pose', 'seen slightly from above'] },
    stile: { etichetta: 'stile diverso', en: ['realistic photograph', 'hand-drawn illustration with clean outlines', '3D render in clay style', 'cartoon style for children', 'watercolor painting', 'flat vector illustration'] },
    colori: { etichetta: 'colori diversi', en: ['with different colors', 'with warm colors', 'with cool colors', 'with bright colors', 'with pastel colors', 'with a different color palette'] }
  };
  function testoVariazione(preset, libero, k) {
    const p = VARIAZIONI[preset];
    const parti = [];
    if (p && preset !== 'stile') parti.push(p.en[k % p.en.length]); // «stile»: lo stile lo sceglie chi chiama (POLL_STYLES)
    const l = String(libero || '').trim();
    if (l) parti.push(l);
    return parti.join(', ');
  }
  // la descrizione di base di una carta: soggetto + azione (o l'etichetta)
  function testoCarta(it) {
    const az = String((it && (it.azione || it.label)) || '').replace(/\s+/g, ' ').trim();
    const so = String((it && it.soggetto) || '').replace(/\s+/g, ' ').trim();
    return (so ? so + ' ' : '') + az;
  }
  // gruppi = [{ indici:[…], conImmagine:[…] }]: una carta per gruppo; n varianti per gruppo.
  // Il riferimento ruota fra le immagini della carta che esistono già (coerenza + un po' di varietà).
  function pianifica(gruppi, n) {
    const compiti = [];
    gruppi.forEach((g, gi) => {
      for (let k = 0; k < n; k++) {
        const ref = g.conImmagine && g.conImmagine.length ? g.conImmagine[k % g.conImmagine.length] : null;
        compiti.push({ gruppo: gi, k, rif: ref, base: g.indici[0] });
      }
    });
    return compiti;
  }
  // il ciclo: in sequenza, con avanzamento, annulla, stop alla prima quota/chiave finita; le riuscite restano (salva le tiene)
  async function eseguiVarianti(o) {
    const compiti = o.compiti, dormi = o.dormi || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const esito = { richieste: compiti.length, riuscite: 0, errori: [], interrotta: null, messaggio: '' };
    let di_fila = 0;
    for (let i = 0; i < compiti.length; i++) {
      if (o.annullato && o.annullato()) { esito.interrotta = 'annullata'; esito.messaggio = 'Annullato.'; break; }
      if (o.suProgresso) o.suProgresso({ i, di: compiti.length, fase: 'inizio', compito: compiti[i] });
      let ritentato = false, finita = false;
      while (!finita) {
        try {
          const img = await o.genera(compiti[i], i);
          await o.salva(img, compiti[i], i);
          esito.riuscite++; di_fila = 0; finita = true;
          if (o.suProgresso) o.suProgresso({ i, di: compiti.length, fase: 'ok', compito: compiti[i] });
        } catch (e) {
          const tipo = (e && e.tipo) || 'altro';
          if (tipo === 'limite' && !ritentato) { ritentato = true; await dormi(o.attesaLimiteMs != null ? o.attesaLimiteMs : 15000); continue; }
          esito.errori.push({ i, tipo, messaggio: (e && e.message) || String(e) });
          di_fila++;
          if (o.suProgresso) o.suProgresso({ i, di: compiti.length, fase: 'errore', compito: compiti[i], errore: e });
          if (tipo === 'quota' || tipo === 'chiave' || tipo === 'modello' || tipo === 'limite') { esito.interrotta = tipo; esito.messaggio = e.message; return esito; }
          if (di_fila >= 3) { esito.interrotta = 'errori'; esito.messaggio = 'Tre errori di fila: mi fermo. ' + ((e && e.message) || ''); return esito; }
          finita = true;
        }
      }
      if (i < compiti.length - 1 && o.pausaMs) await dormi(o.pausaMs);
    }
    return esito;
  }
  const limitaN = (v) => Math.max(1, Math.min(12, Math.round(Number(v)) || 1));

  return {
    errore, nuovoSeme, soloBase64, mimeDa,
    NVIDIA_BASE, NVIDIA_MODELLI, NVIDIA_RITIRATI, NVIDIA_PREDEFINITO, modelloNvidia, nvidiaCorpo, nvidiaRichiesta, nvidiaRisposta, nvidiaErrore,
    CLOUDFLARE_MODELLI, CLOUDFLARE_PREDEFINITO, modelloCloudflare, cloudflareCorpo, cloudflareRichiesta, cloudflareRisposta, cloudflareErrore,
    migraPreferenze, ripulisciPersonalizzati,
    VARIAZIONI, testoVariazione, testoCarta, pianifica, eseguiVarianti, limitaN
  };
});
