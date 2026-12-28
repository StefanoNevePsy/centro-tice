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
  const nuovoSeme = () => 1 + Math.floor(Math.random() * 2147483646); // mai 0 e entro int32: compatibile con tutti i modelli NVIDIA

  // ---------------------------------------------------------------------------------------------
  // NVIDIA  (https://ai.api.nvidia.com/v1/genai/<org>/<modello>, Bearer, risposta {artifacts:[{base64,finishReason,seed}]})
  // ruolo: 'veloce' | 'qualita' = modello consigliato; riferimento: accetta un'immagine di riferimento (nessuno su NVIDIA:
  // l'editing di FLUX.2 Klein in anteprima accetta solo immagini d'esempio predefinite, quindi non si usa per le varianti)
  // ---------------------------------------------------------------------------------------------
  const NVIDIA_BASE = 'https://ai.api.nvidia.com/v1/genai/';
  const NVIDIA_MODELLI = [
    { id: 'black-forest-labs/flux.2-klein-4b', famiglia: 'klein', verificato: true, ruolo: 'veloce', riferimento: false, etichetta: 'FLUX.2 Klein 4B — consigliato (veloce, ~3 s)' },
    { id: 'black-forest-labs/flux-3-image-klein', famiglia: 'klein3', verificato: true, ruolo: 'qualita', riferimento: false, etichetta: 'FLUX.3 Image Klein — consigliato (qualità, più lento)' },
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
    'black-forest-labs/flux.3-image-klein': 'black-forest-labs/flux-3-image-klein',
    'black-forest-labs/flux.2-dev': 'black-forest-labs/flux-3-image-klein',
    'black-forest-labs/flux.2-klein-9b': 'black-forest-labs/flux-3-image-klein',
    'stabilityai/stable-diffusion-3.5-large': 'black-forest-labs/flux-3-image-klein',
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
  // Pollinations.ai (https://gen.pollinations.ai/v1/images/generations, Bearer sk_/pk_, CORS aperto)
  // Risposta OpenAI-compatibile: { data: [{ b64_json }] } (o { image }). Modello predefinito: Z-Image Turbo.
  // ---------------------------------------------------------------------------------------------
  const POLLINATIONS_BASE = 'https://gen.pollinations.ai/v1/images/generations';
  const POLLINATIONS_MODELLI = [
    { id: 'tongyi-mai/z-image-turbo', ruolo: 'veloce', riferimento: false, etichetta: 'Z-Image Turbo — consigliato (veloce, nitido, ~0,004 pollen)' },
    { id: 'black-forest-labs/flux.2-klein-4b', ruolo: 'qualita', riferimento: false, etichetta: 'FLUX.2 Klein 4B — consigliato (qualità, ~0,005 pollen)' },
    { id: 'black-forest-labs/flux.1-schnell', ruolo: null, riferimento: false, etichetta: 'FLUX.1 Schnell — economico (~0,002 pollen)' },
    { id: 'black-forest-labs/flux.1.1-pro', ruolo: null, riferimento: false, etichetta: 'FLUX 1.1 Pro — alta qualità (~0,03 pollen)' }
  ];
  const POLLINATIONS_PREDEFINITO = 'tongyi-mai/z-image-turbo';
  const modelloPollinations = (id) => POLLINATIONS_MODELLI.find((m) => m.id === id) || null;

  function pollinationsCorpo(id, prompt, o) {
    o = o || {};
    const w = o.width || 1024, h = o.height || 1024;
    const seed = o.seed != null ? o.seed : nuovoSeme();
    return {
      model: id || POLLINATIONS_PREDEFINITO,
      prompt: tronca(prompt, 4000),
      size: w + 'x' + h,
      n: 1,
      seed,
      response_format: 'b64_json'
    };
  }
  function pollinationsRichiesta(id, prompt, chiave, o) {
    return {
      url: POLLINATIONS_BASE,
      metodo: 'POST',
      intestazioni: { 'Authorization': 'Bearer ' + chiave, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      corpo: pollinationsCorpo(id, prompt, o)
    };
  }
  function pollinationsErrore(stato, dettaglio) {
    const d = tronca(dettaglio, 300);
    if (stato === 401 || stato === 403) return errore('chiave', 'Chiave Pollinations non valida o mancante: controllala in Impostazioni > Immagini.');
    if (stato === 402 || /insufficient.*pollen|pollen.*exhausted|balance|quota|payment required/i.test(d)) return errore('quota', 'Credito Pollen esaurito su Pollinations: ricarica o attendi il rinnovo su enter.pollinations.ai.');
    if (stato === 429) return errore('limite', 'Troppe richieste a Pollinations: aspetta un momento e riprova.');
    if (stato === 404 || /model.*not found|unknown model|invalid model/i.test(d)) return errore('modello', 'Il modello scelto non è disponibile su Pollinations: scegline un altro nelle Impostazioni.');
    if (/nsfw|safety|content.*filter|moderat|policy/i.test(d)) return errore('filtro', 'Pollinations ha bloccato l\'immagine con il suo filtro: cambia un po\' la descrizione.');
    if (stato >= 500) return errore('server', 'Pollinations non risponde in questo momento (' + stato + '): riprova tra poco.');
    return errore('altro', 'Errore Pollinations (' + stato + '): ' + d);
  }
  function pollinationsRisposta(dati) {
    if (dati && dati.error) throw pollinationsErrore(500, typeof dati.error === 'string' ? dati.error : (dati.error.message || JSON.stringify(dati.error)));
    const b64 = (dati && dati.data && dati.data[0] && dati.data[0].b64_json) || (dati && dati.image);
    if (!b64 || typeof b64 !== 'string') throw errore('altro', 'Risposta Pollinations senza immagine.');
    return b64.startsWith('data:') ? b64 : 'data:' + mimeDa(b64) + ';base64,' + b64;
  }

  // ---------------------------------------------------------------------------------------------
  // Preferenze salvate: i modelli ritirati passano a uno esistente. `mem` ha getItem/setItem (localStorage).
  // ---------------------------------------------------------------------------------------------
  function migraPreferenze(mem) {
    const out = { nvidia: null, cloudflare: null, pollinations: null };
    let n = null, c = null, p = null;
    try { n = mem.getItem('nvidia_image_model'); c = mem.getItem('cloudflare_model'); p = mem.getItem('pollinations_model'); } catch (e) { return out; }
    if (n && NVIDIA_RITIRATI[n]) { out.nvidia = { da: n, a: NVIDIA_RITIRATI[n] }; try { mem.setItem('nvidia_image_model', NVIDIA_RITIRATI[n]); mem.setItem('nvidia_image_model_migrato', n); } catch (e) { /* niente */ } }
    if (c && !modelloCloudflare(c)) { out.cloudflare = { da: c, a: CLOUDFLARE_PREDEFINITO }; try { mem.setItem('cloudflare_model', CLOUDFLARE_PREDEFINITO); } catch (e) { /* niente */ } }
    if (p && !modelloPollinations(p)) { out.pollinations = { da: p, a: POLLINATIONS_PREDEFINITO }; try { mem.setItem('pollinations_model', POLLINATIONS_PREDEFINITO); } catch (e) { /* niente */ } }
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
  // ---------------------------------------------------------------------------------------------
  // Concetto → N descrizioni diverse. Le varianti NON sono ritocchi della stessa immagine: «nonno» dà N signori anziani
  // diversi, «beve» N persone diverse che bevono, «mela» N mele diverse. La variazione è scritta nel testo di ogni immagine
  // (descrittori pescati da liste, in inglese: i modelli rendono meglio) e ogni immagine ha anche un seme diverso.
  // ---------------------------------------------------------------------------------------------
  const ARTICOLI = /^(?:(?:il|lo|la|un|uno|una|i|gli|le|dei|degli|delle)\s+|(?:l|un)'\s*)/i;
  const norm = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  const senzaArticolo = (t) => norm(norm(t).toLowerCase().replace(ARTICOLI, ''));
  // persone: base inglese, fascia d'età (per capelli e aspetto), sesso
  const PERSONE = {
    nonno: ['an elderly man', 'anziano', 'm'], nonna: ['an elderly woman', 'anziano', 'f'], nonni: ['an elderly man', 'anziano', 'm'],
    anziano: ['an elderly man', 'anziano', 'm'], anziana: ['an elderly woman', 'anziano', 'f'], signore: ['an elderly man', 'anziano', 'm'], signora: ['an elderly woman', 'anziano', 'f'], vecchietto: ['an elderly man', 'anziano', 'm'], vecchietta: ['an elderly woman', 'anziano', 'f'],
    mamma: ['a mother, an adult woman', 'adulto', 'f'], madre: ['a mother, an adult woman', 'adulto', 'f'], papà: ['a father, an adult man', 'adulto', 'm'], papa: ['a father, an adult man', 'adulto', 'm'], padre: ['a father, an adult man', 'adulto', 'm'],
    uomo: ['an adult man', 'adulto', 'm'], donna: ['an adult woman', 'adulto', 'f'], zio: ['an adult man', 'adulto', 'm'], zia: ['an adult woman', 'adulto', 'f'],
    maestro: ['a male teacher', 'adulto', 'm'], maestra: ['a female teacher', 'adulto', 'f'], dottore: ['a doctor', 'adulto', 'm'], dottoressa: ['a female doctor', 'adulto', 'f'], medico: ['a doctor', 'adulto', 'm'], infermiere: ['a male nurse', 'adulto', 'm'], infermiera: ['a female nurse', 'adulto', 'f'], cuoco: ['a male cook', 'adulto', 'm'], cuoca: ['a female cook', 'adulto', 'f'],
    bambino: ['a young boy', 'bambino', 'm'], bambina: ['a young girl', 'bambino', 'f'], bimbo: ['a young boy', 'bambino', 'm'], bimba: ['a young girl', 'bambino', 'f'], figlio: ['a young boy', 'bambino', 'm'], figlia: ['a young girl', 'bambino', 'f'], fratellino: ['a young boy', 'bambino', 'm'], sorellina: ['a young girl', 'bambino', 'f'],
    ragazzo: ['a teenage boy', 'ragazzo', 'm'], ragazza: ['a teenage girl', 'ragazzo', 'f'], fratello: ['a teenage boy', 'ragazzo', 'm'], sorella: ['a teenage girl', 'ragazzo', 'f'],
    neonato: ['a baby', 'bambino', 'm']
  };
  const ETNIE = ['of Northern European descent', 'of East Asian descent', 'of African descent', 'of South Asian descent', 'of Latin American descent', 'of Middle Eastern descent', 'of Mediterranean descent', 'of Southeast Asian descent', 'of North African descent', 'of Indigenous American descent', 'of Eastern European descent', 'of mixed heritage'];
  const ABITI = ['wearing a blue cardigan', 'wearing a red checked shirt', 'wearing a green sweater', 'wearing a yellow raincoat', 'wearing a white blouse', 'wearing a gray jacket', 'wearing a denim jacket', 'wearing a purple sweater', 'wearing an orange t-shirt', 'wearing a brown coat'];
  const CAPELLI = {
    anziano: ['with white hair', 'with short gray hair', 'bald with a white mustache', 'with long white hair tied back', 'with thin gray hair', 'with curly white hair', 'with silver hair and a neat parting', 'with a white beard or very short white hair'],
    adulto: ['with short black hair', 'with long brown hair', 'with curly dark hair', 'with blond hair', 'with red hair', 'with short gray-streaked hair', 'with a shaved head', 'with a ponytail'],
    ragazzo: ['with short black hair', 'with long brown hair', 'with curly hair', 'with blond hair', 'with red hair', 'with a ponytail', 'with braids', 'with a buzz cut'],
    bambino: ['with short black hair', 'with curly brown hair', 'with blond hair', 'with pigtails', 'with red hair', 'with a ponytail', 'with braids', 'with a buzz cut']
  };
  const ACCESSORI = ['wearing glasses', 'wearing a hat', 'smiling warmly', 'wearing a scarf', 'with a cheerful expression', 'with a calm expression'];
  const ATTORI = ['a young woman', 'an elderly man', 'a child', 'a middle-aged man', 'a teenager', 'an elderly woman', 'a middle-aged woman', 'a young man', 'a little girl', 'a little boy', 'a father', 'a mother'];
  const CONTESTI = ['in a bright kitchen', 'in a garden', 'at a park', 'in a living room', 'at a table outdoors', 'in a school classroom', 'on a balcony', 'in a cafe', 'at a picnic', 'in a hallway', 'on a sofa', 'in a sunny yard'];
  const ASPETTI = ['the typical classic look', 'in a different color', 'a different variety or model', 'a larger one', 'a smaller one', 'a worn, old one', 'a brand new one', 'with a pattern', 'in a bright color', 'in a pastel color', 'in a dark color', 'a decorated one'];
  const ANGOLI = ['front view', 'seen from the side', 'seen slightly from above', 'three-quarter view', 'close-up view', 'seen from a low angle'];
  // prime parole delle azioni più comuni (terza persona, anche plurale): serve solo a riconoscere «beve», «mangia la mela»
  const VERBI = new Set(('beve bevono mangia mangiano dorme dormono corre corrono salta saltano cammina camminano legge leggono scrive scrivono disegna disegnano canta cantano balla ballano gioca giocano lava lavano ' +
    'cucina cucinano apre aprono chiude chiudono prende prendono guarda guardano ascolta ascoltano parla parlano ride ridono piange piangono abbraccia abbracciano lancia lanciano spazzola pettina veste veste si sveglia siede ' +
    'vola nuota guida pulisce compra vende porta tira spinge cade sorseggia assaggia morde taglia versa mescola accende spegne suona dipinge sbadiglia starnutisce tossisce sorride saluta bacia ' +
    'pettinano lavora lavorano studia studiano telefona chiama aspetta cerca trova mette mettono dà da offre beve gattona striscia dondola pedala tuffa tuffano cuoce lavano asciuga stira piega').split(/\s+/));
  // «nonno» → persona; «beve», «mangia la mela» → azione; «nonno»+«beve» → coppia; altrimenti oggetto.
  function tipoConcetto(it, forzato) {
    if (forzato && forzato !== 'auto') return forzato;
    it = it || {};
    const so = norm(it.soggetto), az = norm(it.azione), lab = norm(it.label);
    if (so) {
      const a = az || (senzaArticolo(lab) === senzaArticolo(so) ? '' : lab);
      return a ? 'coppia' : 'soggetto';
    }
    if (az) return 'azione';
    const l = senzaArticolo(lab);
    if (PERSONE[l]) return 'soggetto';
    if (VERBI.has(l.split(' ')[0]) || (/^si /.test(l) && VERBI.has(l.split(' ')[1]))) return 'azione';
    return 'oggetto';
  }
  function personaDi(testo) { const e = PERSONE[senzaArticolo(testo)]; return e ? { en: e[0], eta: e[1], sesso: e[2] } : null; }
  // l'indice cambia a ogni passo con passi diversi per lista: nelle prime 12 immagini la combinazione non si ripete mai
  const pesca = (lista, k, passo) => lista[((k * passo) % lista.length + lista.length) % lista.length];
  function descrittoriPersona(p, k) {
    const eta = p.eta in CAPELLI ? p.eta : 'adulto';
    const v = [pesca(ETNIE, k, 1), pesca(CAPELLI[eta], k, 3), pesca(ABITI, k, 7), pesca(ACCESSORI, k + 1, 5)];
    return v.join(', ');
  }
  function descrittoriAzione(k) { return [pesca(ATTORI, k, 1), pesca(ETNIE, k, 5), pesca(CONTESTI, k, 7)]; }
  function descrittoriOggetto(k) { return [pesca(ASPETTI, k, 1), pesca(ANGOLI, k, 5)].join(', '); }
  // La descrizione (in inglese) della k-esima immagine del concetto. `ing(t)`: traduzione dell'italiano (se non c'è, identica).
  function descriviConcetto(it, k, o) {
    o = o || {};
    const ing = o.ingl || ((t) => t);
    const tipo = tipoConcetto(it, o.tipo);
    const so = norm(it && it.soggetto), lab = norm(it && it.label), az = norm((it && it.azione) || '');
    const soggetto = tipo === 'soggetto' && !so ? lab : so;
    const azione = tipo === 'azione' ? (az || lab) : (az || (senzaArticolo(lab) === senzaArticolo(so) ? '' : lab));
    const pers = (t) => personaDi(t);
    if (tipo === 'soggetto') {
      const p = pers(soggetto);
      if (p) return p.en + ', ' + descrittoriPersona(p, k);
      return ing(soggetto) + ', ' + descrittoriOggetto(k);
    }
    if (tipo === 'azione') {
      const d = descrittoriAzione(k);
      return [d[0] + ' ' + ing(azione), d[1], o.senzaLuogo ? '' : d[2]].filter(Boolean).join(', '); // senzaLuogo: per le carte a sfondo bianco
    }
    if (tipo === 'coppia') {
      const p = pers(soggetto);
      if (p) return p.en + ' ' + ing(azione) + ', ' + descrittoriPersona(p, k);
      const d = descrittoriAzione(k);
      return [ing(soggetto) + ' ' + ing(azione), o.senzaLuogo ? '' : d[2], ANGOLI[(k * 5) % ANGOLI.length]].filter(Boolean).join(', ');
    }
    return ing(lab || soggetto || azione) + ', ' + descrittoriOggetto(k);
  }
  function descrizioniConcetto(it, n, o) { const r = []; for (let k = 0; k < n; k++) r.push(descriviConcetto(it, k, o)); return r; }
  // il prompt per un modello di testo (facoltativo): una riga diversa per immagine
  function promptDescrizioni(it, n, o) {
    o = o || {};
    const tipo = tipoConcetto(it, o.tipo);
    const base = testoCarta(it);
    const regola = tipo === 'soggetto' ? 'different people who all match the category (vary age within the category, looks, clothing, ethnicity, setting)'
      : tipo === 'azione' ? 'different people in different places all performing the action (vary who, age, ethnicity, setting)'
      : tipo === 'coppia' ? 'different people matching the subject, all performing the action (vary looks, clothing, ethnicity, setting)'
      : 'the same kind of object, each one clearly different (color, variety, shape, angle)';
    return 'Italian concept: "' + base + '". Write ' + n + ' short, concrete image descriptions in English for an image generator: ' + regola + '. Each description is a single subject, one line, under 30 words, all clearly different from each other. Return ONLY a JSON array of ' + n + ' strings.';
  }

  // gruppi = [{ indici:[…], conImmagine:[…] }]: una carta per gruppo; n immagini per gruppo.
  // `o.testi[gruppo][k]` = descrizione scelta (o modificata) dall'utente. Il riferimento è usato solo se `o.riferimento` è vero
  // (di default no: le immagini sono nuove, non ritocchi); allora ruota fra le immagini della carta che esistono già.
  function pianifica(gruppi, n, o) {
    o = o || {};
    const compiti = [];
    gruppi.forEach((g, gi) => {
      for (let k = 0; k < n; k++) {
        const ref = o.riferimento && g.conImmagine && g.conImmagine.length ? g.conImmagine[k % g.conImmagine.length] : null;
        compiti.push({ gruppo: gi, k, rif: ref, base: g.indici[0], testo: o.testi && o.testi[gi] ? o.testi[gi][k] : undefined, seme: nuovoSeme() });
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
    POLLINATIONS_BASE, POLLINATIONS_MODELLI, POLLINATIONS_PREDEFINITO, modelloPollinations, pollinationsCorpo, pollinationsRichiesta, pollinationsRisposta, pollinationsErrore,
    migraPreferenze, ripulisciPersonalizzati,
    VARIAZIONI, testoVariazione, testoCarta, tipoConcetto, personaDi, descriviConcetto, descrizioniConcetto, promptDescrizioni, pianifica, eseguiVarianti, limitaN
  };
});
