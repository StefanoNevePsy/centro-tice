// Immagini con l'API Gemini a pagamento: richieste, lettura delle risposte, piano delle foto mancanti di più set
// e «lavori» in Batch API (−50%) che sopravvivono alla chiusura dell'app. Modulo UMD senza DOM: rete, registro,
// spesa e consegna nei set arrivano da fuori (js/gemini-ui.js; in Node tools/test-gemini-batch.js).
// OGNI richiesta che costa passa da postPagato(): è l'unico punto, e prima prenota la spesa (js/gemini-spesa.js).
(function (radice, fabbrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabbrica();
  else radice.GeminiBatch = fabbrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BASE = 'https://generativelanguage.googleapis.com';
  const MODELLI = [
    { id: 'gemini-nano-banana-3', etichetta: 'Nano Banana 3' },
    { id: 'gemini-nano-banana-2.1', etichetta: 'Nano Banana 2.1' },
    { id: 'gemini-3.1-flash-lite-image', etichetta: 'Gemini 3.1 Flash Lite Image' }
  ];
  const PREDEFINITO = 'gemini-nano-banana-3';
  const PER_BLOCCO = 20;                 // le risposte pesano 1–2 MB a immagine: pochi per volta in memoria
  const MARGINE_INCERTO = 2 * 60000;     // prima di dire «non è partito» si aspetta che compaia nell'elenco
  const SCADENZA = 48 * 3600000;
  const ATTIVI = ['da-inviare', 'in-invio', 'inviato', 'incerto'];

  const modelloValido = (id) => (MODELLI.some((m) => m.id === id) ? id : PREDEFINITO);
  function errore(tipo, messaggio) { const e = new Error(messaggio); e.tipo = tipo; return e; }

  // ---- richieste ----------------------------------------------------------------------------------
  const imageConfig = (modello) => (/flash-lite/.test(modello) ? { aspectRatio: '1:1' } : { aspectRatio: '1:1', imageSize: '1K' });
  // Il testo per Gemini: una carta da mostrare a un bambino, che si capisce al primo sguardo. Parole come «triste»,
  // «correre» o «pesca» da sole sono ambigue: si danno anche la parola italiana, la categoria e altre carte del set.
  // ctx (facoltativo): { parola, soggetto, azione, categoria, vicine: [] }. Mai il nome del set (può contenere un nome proprio).
  const breve = (t, n) => String(t == null ? '' : t).replace(/["\s]+/g, ' ').trim().slice(0, n || 120);
  function componiPrompt(testo, stile, ctx) {
    const c = ctx || {}, senso = [];
    if (breve(c.parola)) senso.push('Italian word on the card: "' + breve(c.parola) + '"');
    if (breve(c.soggetto)) senso.push('who or what: "' + breve(c.soggetto) + '"');
    if (breve(c.azione)) senso.push('action: "' + breve(c.azione) + '"');
    if (breve(c.categoria)) senso.push('category: "' + breve(c.categoria) + '"');
    const vicine = (c.vicine || []).map((t) => breve(t)).filter(Boolean).slice(0, 6);
    if (vicine.length) senso.push('other cards of the same group: ' + vicine.join(', '));
    return [
      'Create a picture card for a young child that clearly shows: ' + breve(testo, 400).replace(/\.+$/, '') + '.',
      senso.length ? 'Meaning, only to choose the right sense (do not draw the other cards): ' + senso.join('; ') + '.' : '',
      'If it is an object or animal, show that one alone. If it is an action, show one person clearly doing it, with only the object needed. If it is an emotion or quality, make it obvious through one person or object. If it is a place, weather or time, show one small self-contained vignette.',
      stile ? 'Style: ' + stile + '.' : '',
      'Whole subject visible and not cropped, centered, filling most of the square frame, with nothing extra that could distract.',
      'Background: plain pure white (#FFFFFF), with no scenery, floor, border or cast shadow.',
      'No text, letters, numbers, labels, logos or watermarks, unless the word itself is a letter or a number.'
    ].filter(Boolean).join(' ');
  }
  function contesto(set, item) {
    const mia = pulito(item.label), viste = new Set([mia]);
    const vicine = (set.items || []).map((x) => x && x.label).filter((t) => { const k = pulito(t); if (!k || viste.has(k)) return false; viste.add(k); return true; }).slice(0, 6);
    return { parola: item.label, soggetto: item.soggetto, azione: item.azione, categoria: /^generale$/i.test(String(set.category || '').trim()) ? '' : set.category, vicine };
  }
  const corpoSubito = (modello, prompt) => ({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: imageConfig(modello) } });
  function corpoBatch(modello, nome, richieste) {
    return {
      batch: {
        display_name: nome,
        input_config: {
          requests: {
            requests: richieste.map((r) => ({
              request: { contents: [{ parts: [{ text: r.prompt }] }], generation_config: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: imageConfig(modello) } },
              metadata: { key: r.k }
            }))
          }
        }
      }
    };
  }

  // ---- risposte -----------------------------------------------------------------------------------
  function leggiImmagine(risposta) {
    const c = risposta && risposta.candidates && risposta.candidates[0];
    const parti = (c && c.content && c.content.parts) || [];
    for (const p of parti) {
      const d = p && (p.inlineData || p.inline_data);
      if (d && d.data && !p.thought) return 'data:' + (d.mimeType || d.mime_type || 'image/png') + ';base64,' + d.data;
    }
    return null;
  }
  function motivoSenzaImmagine(r) {
    const c = r && r.candidates && r.candidates[0];
    const f = (c && (c.finishReason || c.finish_reason)) || (r && r.promptFeedback && r.promptFeedback.blockReason);
    return 'Gemini non ha restituito l\'immagine' + (f ? ' (' + f + ')' : '') + ': forse ha rifiutato la descrizione.';
  }
  const RE_CREDITO = /prepa(id|yment)|credits?\b.{0,30}(depleted|exhausted)|billing|FAILED_PRECONDITION/i;
  function erroreHttp(stato, testo) {
    let msg = String(testo || '');
    try { const j = JSON.parse(msg); msg = ((j.error && (j.error.message || '')) + ' ' + ((j.error && j.error.status) || '')).trim() || msg; } catch (e) { /* testo semplice */ }
    let e;
    if (stato === 402 || ((stato === 400 || stato === 403 || stato === 429) && RE_CREDITO.test(msg))) {
      e = errore('credito', 'Il credito Gemini è finito o la fatturazione non è attiva: controlla il saldo in AI Studio (guida in Impostazioni › API).');
    } else if (stato === 401 || stato === 403 || (stato === 400 && /api.?key/i.test(msg))) e = errore('chiave', 'Chiave Gemini per le immagini non valida o non autorizzata: controllala in Impostazioni › API.');
    else if (stato === 429) e = errore('limite', 'Troppe richieste a Gemini: riprova tra poco.');
    else if (stato === 404) e = errore('modello', 'Il modello o il lavoro non esiste più su Gemini.');
    else if (stato === 408 || stato >= 500) e = errore('server', 'Gemini ha un problema temporaneo (' + stato + ').');
    else e = errore('altro', 'Errore Gemini (' + stato + '): ' + msg.slice(0, 200));
    e.stato = stato;
    return e;
  }
  function statoDi(j) {
    const s = (j && (j.state || (j.metadata && j.metadata.state) || (j.response && j.response.state))) || '';
    const t = String(s).replace(/^(JOB|BATCH)_STATE_/, '');
    if (t) return t;
    if (j && j.done) return j.error ? 'FAILED' : 'SUCCEEDED';
    return 'PENDING';
  }
  const contenitori = (j) => {
    const m = (j && j.metadata) || {};
    return [j && j.dest, j && j.response, j && j.output, m.dest, m.output, j && j.response && j.response.dest, j && j.response && j.response.output, j, m].filter((x) => x && typeof x === 'object');
  };
  function risultatiDi(j) {
    for (const c of contenitori(j)) {
      let r = c.inlinedResponses || c.inlined_responses;
      if (r && !Array.isArray(r)) r = r.inlinedResponses || r.inlined_responses;
      if (Array.isArray(r)) return r;
    }
    return null;
  }
  function fileDi(j) {
    for (const c of contenitori(j)) {
      const f = c.fileName || c.file_name || c.responsesFile || c.responses_file;
      if (typeof f === 'string' && f) return f;
    }
    return null;
  }
  const leggiJsonl = (testo) => String(testo || '').split('\n').filter((r) => r.trim()).map((r) => { try { return JSON.parse(r); } catch (e) { return null; } }).filter(Boolean);

  // ---- set: mancanti, piano, consegna -------------------------------------------------------------
  const pulito = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().toLowerCase();
  const parolaDi = (it) => [it.label, it.soggetto, it.azione].map(pulito).join('|');
  const chiaveItem = (it) => parolaDi(it) + '|' + pulito(it.ruolo);
  const haFoto = (it, v) => (v > 0 ? !!(it.variantUrls && it.variantUrls[v]) : !!it.url);
  const haId = (it) => it.id !== undefined && it.id !== null && String(it.id) !== '';
  const haNome = (it) => !!(pulito(it.label) || pulito(it.azione) || pulito(it.soggetto));

  // «Mancante» come il badge «N senza foto» dell'archivio: un item del set senza `url` (anche se nascosto).
  // `ord` = quale fra gli item con la stessa chiave: serve a ritrovarlo alla consegna.
  function mancanti(set, v) {
    const visti = new Map(), out = [];
    (set.items || []).forEach((item, indice) => {
      if (!item) return;
      const k = chiaveItem(item), ord = visti.get(k) || 0;
      visti.set(k, ord + 1);
      if (!haFoto(item, v || 0)) out.push({ item, indice, ord });
    });
    return out;
  }
  function destinazione(set, m, v) {
    const it = m.item;
    return {
      tipo: 'riempi', setId: set.id, setNome: set.name || '', idItem: haId(it) ? String(it.id) : null, chiave: chiaveItem(it), ord: m.ord, v: v || 0,
      etichetta: it.label || '', soggetto: it.soggetto || '', azione: it.azione || '', ruolo: it.ruolo || ''
    };
  }
  const chiaveDest = (d) => [d.setId, d.v || 0, d.idItem || d.chiave + '#' + d.ord].join('|');
  // Piano per le foto mancanti di più set. Con `unaVolta`, la stessa parola+soggetto+azione (stesso posto fra gli
  // uguali del suo set, così le varianti di un set restano diverse) fa UNA sola immagine per tutti i set.
  // o.testo(item, ord) → descrizione in inglese; o.stili = [{id, prompt}] a rotazione; o.filtro(item) → quali item;
  // o.inArrivo = Set di chiaveDest già chieste a Gemini e non ancora arrivate (non si pagano due volte).
  function pianifica(sets, o) {
    o = o || {};
    const stili = o.stili && o.stili.length ? o.stili : [null];
    const gruppi = new Map(), richieste = [];
    let totale = 0, senzaNome = 0, giaInArrivo = 0;
    sets.forEach((set) => mancanti(set, o.v).forEach((m) => {
      if (o.filtro && !o.filtro(m.item)) return;
      if (!haNome(m.item)) { senzaNome++; return; }
      if (o.inArrivo && o.inArrivo.has(chiaveDest(destinazione(set, m, o.v)))) { giaInArrivo++; return; }
      totale++;
      const g = o.unaVolta === false ? 'u' + totale : parolaDi(m.item) + '|' + m.ord;
      let r = gruppi.get(g);
      if (!r) {
        const stile = stili[richieste.length % stili.length];
        const base = o.testo ? o.testo(m.item, m.ord) : (m.item.label || m.item.azione || m.item.soggetto);
        const ctx = contesto(set, m.item);
        r = { k: 'r' + (richieste.length + 1), base, ctx, stilePrompt: stile && stile.prompt, prompt: componiPrompt(base, stile && stile.prompt, ctx), stile: stile ? stile.id : null, destinazioni: [] };
        gruppi.set(g, r); richieste.push(r);
      }
      r.destinazioni.push(destinazione(set, m, o.v));
    }));
    return { richieste, totale, risparmiate: totale - richieste.length, senzaNome, giaInArrivo };
  }
  function blocchi(lista, n) {
    const out = [];
    for (let i = 0; i < lista.length; i += n || PER_BLOCCO) out.push(lista.slice(i, i + (n || PER_BLOCCO)));
    return out;
  }
  function trovaItem(items, dest) {
    if (dest.idItem) return items.find((it) => it && String(it.id) === dest.idItem) || null;
    return items.filter((it) => it && chiaveItem(it) === dest.chiave)[dest.ord] || null;
  }
  // Mette l'immagine nell'elenco di item (modifica sul posto). Mai sopra una foto che c'è già.
  // → 'riempito' | 'gia' (c'è proprio questa) | 'occupato' | 'sparito'. stessa(urlPresente) → boolean.
  function applica(items, dest, url, stessa) {
    if (dest.tipo === 'nuovo') {
      if (items.some((it) => it && it.id === dest.idNuovo)) return 'gia';
      const n = { id: dest.idNuovo, label: dest.etichetta || '', url: null, hidden: false };
      ['ruolo', 'azione', 'soggetto'].forEach((c) => { if (dest[c]) n[c] = dest[c]; });
      if (dest.v > 0) n.variantUrls = { [dest.v]: url }; else n.url = url;
      items.push(n);
      return 'riempito';
    }
    const it = trovaItem(items, dest);
    if (!it) return 'sparito';
    if (haFoto(it, dest.v)) return stessa && stessa(dest.v > 0 ? it.variantUrls[dest.v] : it.url) ? 'gia' : 'occupato';
    if (dest.v > 0) it.variantUrls = Object.assign({}, it.variantUrls, { [dest.v]: url }); else it.url = url;
    return 'riempito';
  }
  // ancora da generare? (per «Riprova le non riuscite»)
  function serve(set, dest) {
    if (!set) return false;
    if (dest.tipo === 'nuovo') return !(set.items || []).some((it) => it && it.id === dest.idNuovo);
    const it = trovaItem(set.items || [], dest);
    return !!it && !haFoto(it, dest.v);
  }

  // ---- motore -------------------------------------------------------------------------------------
  // o: { fetch, chiave(), spesa (GeminiSpesa.crea), registro: { leggi(), scrivi(x) }, consegna(dest, dataUrl) → {esito, media},
  //      ora(), blocco(fn), caso() }
  function crea(o) {
    const spesa = o.spesa, ora = o.ora || (() => Date.now());
    const caso = o.caso || (() => Math.random().toString(36).slice(2, 8));
    let coda = Promise.resolve();
    // tutto ciò che cambia il registro dei lavori va in fila (anche fra schede, se o.blocco usa navigator.locks)
    function inFila(fn) {
      const esegui = () => (o.blocco ? o.blocco(fn) : fn());
      const r = coda.then(esegui, esegui);
      coda = r.catch(() => {});
      return r;
    }
    const lavori = () => { const x = o.registro.leggi(); return (x && Array.isArray(x.lavori)) ? x.lavori : []; };
    function salva(lavoro) {
      const tutti = lavori(), i = tutti.findIndex((l) => l.id === lavoro.id);
      if (i >= 0) tutti[i] = lavoro; else tutti.push(lavoro);
      o.registro.scrivi({ lavori: tutti });
    }
    const lavoroDi = (id) => lavori().find((l) => l.id === id) || null;
    const chiaveOk = () => { const k = o.chiave(); if (!k) throw errore('chiave', 'Manca la chiave Gemini per le immagini su questo dispositivo (Impostazioni › API).'); return k; };

    async function rete(metodo, percorso, corpo) {
      const init = { method: metodo, headers: { 'x-goog-api-key': chiaveOk() } };
      if (corpo !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(corpo); }
      try { return await o.fetch(BASE + percorso, init); }
      catch (e) { throw errore('rete', 'Impossibile contattare Gemini: controlla la connessione.'); }
    }
    const testoDi = async (res) => { try { return await res.text(); } catch (e) { return ''; } };

    // L'UNICO punto da cui parte una richiesta a pagamento.
    async function postPagato(voce, percorso, corpo) {
      chiaveOk();
      const p = await spesa.prenota(voce);
      if (!p.ok) throw errore('tetto', 'Tetto di spesa raggiunto: in questo periodo ' + (voce.n === 1 ? 'non ci sta un\'altra immagine' : 'non ci stanno ' + voce.n + ' immagini') + ' (Impostazioni › API).');
      return rete('POST', percorso, corpo);
    }

    // una immagine subito → data URL
    async function generaSubito(prompt, modello) {
      modello = modelloValido(modello);
      const id = 's-' + ora().toString(36) + '-' + caso();
      let res, dati;
      try {
        res = await postPagato({ id, n: 1, modello, modo: 'subito' }, '/v1beta/models/' + modello + ':generateContent', corpoSubito(modello, prompt));
      } catch (e) { await spesa.chiudi(id, e && e.tipo === 'rete' ? 1 : 0); throw e; } // partita ma senza risposta: forse addebitata, si conta
      if (!res.ok) { const e = erroreHttp(res.status, await testoDi(res)); await spesa.chiudi(id, 0); throw e; }
      try { dati = await res.json(); } catch (e) { await spesa.chiudi(id, 1); throw errore('rete', 'La risposta di Gemini si è interrotta: riprova.'); }
      const img = leggiImmagine(dati);
      await spesa.chiudi(id, img ? 1 : 0);
      if (!img) throw errore('filtro', motivoSenzaImmagine(dati));
      return img;
    }

    // ---- lavori in batch --------------------------------------------------------------------------
    const richiesteDi = (l, b) => b.chiavi.map((k) => l.richieste.find((r) => r.k === k)).filter(Boolean);
    function falliscono(l, b, motivo, stato) {
      richiesteDi(l, b).forEach((r) => { if (r.stato === 'attesa') { r.stato = 'fallita'; r.errore = motivo; } });
      b.stato = stato || 'fallito'; b.motivo = motivo;
    }
    async function abbandona(l, b, motivo, stato) {
      falliscono(l, b, motivo, stato);
      salva(l);
      await spesa.chiudi(b.voce, richiesteDi(l, b).filter((r) => r.stato !== 'fallita').length);
    }

    // → false se è inutile mandare altri blocchi adesso
    async function inviaBlocco(l, b) {
      b.stato = 'in-invio'; b.tentatoIl = ora(); b.tentativi = (b.tentativi || 0) + 1;
      salva(l); // scritto PRIMA dell'invio: se l'app si chiude ora, alla ripresa si cerca nell'elenco di Google
      let res;
      try {
        res = await postPagato({ id: b.voce, n: b.chiavi.length, modello: l.modello, modo: 'batch' },
          '/v1beta/models/' + l.modello + ':batchGenerateContent', corpoBatch(l.modello, b.displayName, richiesteDi(l, b)));
      } catch (e) {
        if (e.tipo === 'tetto' || e.tipo === 'chiave') { await abbandona(l, b, e.message); return false; }
        b.stato = 'incerto'; l.messaggio = e.message; salva(l); return false;
      }
      if (!res.ok) {
        const e = erroreHttp(res.status, await testoDi(res));
        l.messaggio = e.message;
        if (e.tipo === 'server') { b.stato = 'incerto'; salva(l); return false; } // potrebbe essere stato creato
        if (e.tipo === 'limite' && b.tentativi < 10) { b.stato = 'da-inviare'; salva(l); await spesa.chiudi(b.voce, 0); return false; }
        if (e.tipo === 'credito') l.credito = true;
        await abbandona(l, b, e.message);
        if (e.tipo === 'credito' || e.tipo === 'chiave') {
          for (const x of l.blocchi) if (x.stato === 'da-inviare') await abbandona(l, x, e.message);
          return false;
        }
        return true;
      }
      let j = null;
      try { j = await res.json(); } catch (e) { /* risposta a metà */ }
      const nome = j && (j.name || (j.batch && j.batch.name));
      if (!nome || !/^batches\//.test(nome)) { b.stato = 'incerto'; salva(l); return false; }
      b.nome = nome; b.stato = 'inviato'; b.inviatoIl = ora(); delete l.messaggio;
      salva(l);
      return true;
    }

    // l'elenco dei batch su Google (tutte le pagine): { voci, completo }
    async function elencoRemoto() {
      let voci = [], pagina = '';
      for (let i = 0; i < 20; i++) {
        const res = await rete('GET', '/v1beta/batches?pageSize=100' + (pagina ? '&pageToken=' + encodeURIComponent(pagina) : ''));
        if (!res.ok) throw erroreHttp(res.status, await testoDi(res));
        const j = await res.json();
        voci = voci.concat(j.operations || j.batches || []);
        pagina = j.nextPageToken || '';
        if (!pagina) return { voci, completo: true };
      }
      return { voci, completo: false };
    }
    const nomeVisibile = (v) => (v.metadata && (v.metadata.displayName || v.metadata.display_name)) || v.displayName || v.display_name;

    // invio incerto: mai reinviare alla cieca
    async function chiarisci(l, b, elenco) {
      const trovato = elenco.voci.find((v) => nomeVisibile(v) === b.displayName);
      if (trovato) {
        b.nome = trovato.name; b.stato = 'inviato'; b.inviatoIl = b.tentatoIl;
        await spesa.prenota({ id: b.voce, n: b.chiavi.length, modello: l.modello, modo: 'batch' });
        delete l.messaggio; salva(l);
        return;
      }
      if (!elenco.completo || ora() - (b.tentatoIl || 0) < MARGINE_INCERTO) { b.stato = 'incerto'; salva(l); return; }
      if (l.annullato) return abbandona(l, b, 'Annullato.', 'annullato');
      if (b.tentativi >= 3) return abbandona(l, b, 'L\'invio non è riuscito dopo tre tentativi.');
      if (ora() - l.creato > SCADENZA) return abbandona(l, b, 'Non inviato in tempo: riprova.');
      await inviaBlocco(l, b);
    }

    async function controllaBlocco(l, b) {
      const res = await rete('GET', '/v1beta/' + b.nome);
      if (res.status === 404) return abbandona(l, b, 'Il lavoro non esiste più su Gemini (chiave di un altro progetto?).');
      if (!res.ok) { l.messaggio = erroreHttp(res.status, await testoDi(res)).message; salva(l); return; }
      const j = await res.json();
      const stato = statoDi(j);
      b.statoGoogle = stato;
      if (stato !== 'SUCCEEDED' && stato !== 'FAILED' && stato !== 'CANCELLED' && stato !== 'EXPIRED') {
        delete l.messaggio; salva(l); return;
      }
      let risultati = risultatiDi(j);
      const file = !risultati && fileDi(j);
      if (file) {
        const d = await rete('GET', '/download/v1beta/' + file + ':download?alt=media');
        if (!d.ok) { l.messaggio = erroreHttp(d.status, await testoDi(d)).message; salva(l); return; }
        risultati = leggiJsonl(await d.text());
      }
      if (stato === 'SUCCEEDED' && !risultati) {
        if (ora() - (b.inviatoIl || l.creato) < SCADENZA + 24 * 3600000) { l.messaggio = 'Gemini dice che il lavoro è pronto ma la risposta non si legge: riproverò.'; salva(l); return; }
        falliscono(l, b, 'La risposta di Gemini non si legge.'); salva(l);
        return spesa.chiudi(b.voce, b.chiavi.length); // probabilmente addebitato: si conta per prudenza
      }
      const perChiave = new Map((risultati || []).map((x, i) => [(x.metadata && x.metadata.key) || x.key || b.chiavi[i], x]));
      const spiega = stato === 'EXPIRED' ? 'Scaduto: Gemini non l\'ha fatto in tempo. Non è stato addebitato: puoi riprovare.'
        : stato === 'CANCELLED' ? 'Annullato.'
          : stato === 'FAILED' ? 'Gemini non è riuscito a fare il lavoro' + (j.error && j.error.message ? ': ' + String(j.error.message).slice(0, 150) : '.') : 'Nessuna risposta per questa immagine.';
      for (const k of b.chiavi) {
        const r = l.richieste.find((x) => x.k === k);
        if (!r || r.stato !== 'attesa') continue;
        const x = perChiave.get(k);
        const img = x && x.response ? leggiImmagine(x.response) : null;
        if (!img) {
          r.stato = 'fallita';
          r.errore = x && x.error ? String(x.error.message || 'Errore di Gemini').slice(0, 200) : x && x.response ? motivoSenzaImmagine(x.response) : spiega;
          salva(l); continue;
        }
        for (const d of r.destinazioni) {
          if (d.esito) continue;
          // la consegna salva l'immagine PRIMA di segnarla; se non ci riesce lancia e si riprova al prossimo giro
          const c = await o.consegna(d, img);
          d.esito = c.esito; if (c.media) d.media = c.media;
          salva(l);
        }
        r.stato = r.destinazioni.some((d) => d.esito === 'riempito' || d.esito === 'gia') ? 'consegnata' : 'non-necessaria';
        salva(l);
      }
      const riuscite = richiesteDi(l, b).filter((r) => r.stato === 'consegnata' || r.stato === 'non-necessaria').length;
      b.stato = stato === 'SUCCEEDED' ? 'finito' : stato === 'EXPIRED' ? 'scaduto' : stato === 'CANCELLED' ? 'annullato' : 'fallito';
      b.motivo = stato === 'SUCCEEDED' ? '' : spiega;
      delete l.messaggio;
      salva(l);
      await spesa.chiudi(b.voce, riuscite);
    }

    async function avanti(l) {
      let elenco = null;
      for (const b of l.blocchi) {
        if (!ATTIVI.includes(b.stato)) continue;
        try {
          if (b.stato === 'in-invio' || b.stato === 'incerto') {
            elenco = elenco || await elencoRemoto();
            await chiarisci(l, b, elenco);
            if (b.stato === 'inviato') await controllaBlocco(l, b);
          } else if (b.stato === 'da-inviare') {
            if (l.annullato) { await abbandona(l, b, 'Annullato.', 'annullato'); continue; }
            if (ora() - l.creato > SCADENZA) { await abbandona(l, b, 'Non inviato in tempo: riprova.'); continue; }
            if (!await inviaBlocco(l, b) && b.stato === 'da-inviare') return;
          } else await controllaBlocco(l, b);
        } catch (e) {
          l.messaggio = (e && e.message) || String(e);
          salva(l);
          if (e && (e.tipo === 'rete' || e.tipo === 'chiave')) return;
        }
      }
    }

    const pendente = (l) => l.blocchi.some((b) => ATTIVI.includes(b.stato));
    const arrivate = (l) => l.richieste.filter((r) => r.stato === 'consegnata').length;

    async function controllaTutti() {
      let nuove = 0;
      for (const l of lavori().filter(pendente)) {
        const prima = arrivate(l);
        await avanti(l);
        const n = arrivate(l) - prima;
        if (n > 0) { nuove += n; l.daRivedere = true; salva(l); }
      }
      return { nuove, pendenti: lavori().filter(pendente).length };
    }
    function creaLavoro(richieste, modello, titolo) {
      chiaveOk();
      if (!richieste.length) throw errore('altro', 'Niente da generare.');
      const id = 'g' + ora().toString(36) + caso();
      const rich = richieste.map((r, i) => ({ k: 'r' + (i + 1), prompt: r.prompt, stato: 'attesa', destinazioni: r.destinazioni.map((d) => { const x = Object.assign({}, d); delete x.esito; delete x.media; return x; }) }));
      const lavoro = {
        id, creato: ora(), modello: modelloValido(modello), titolo: titolo || '', richieste: rich,
        blocchi: blocchi(rich).map((g, i) => ({ voce: id + '-' + (i + 1), displayName: 'tice-' + id + '-' + (i + 1), chiavi: g.map((r) => r.k), stato: 'da-inviare' }))
      };
      const tutti = lavori();
      // i lavori conclusi più vecchi lasciano il posto (il registro è solo testo)
      const conclusi = tutti.filter((l) => !pendente(l)).sort((a, b) => a.creato - b.creato);
      const via = new Set(conclusi.slice(0, Math.max(0, tutti.length - 29)).map((l) => l.id));
      o.registro.scrivi({ lavori: tutti.filter((l) => !via.has(l.id)).concat(lavoro) });
      return lavoro.id;
    }

    return {
      lavori, lavoro: lavoroDi, pendente,
      inArrivo: () => new Set(lavori().filter(pendente).flatMap((l) => l.richieste.filter((r) => r.stato === 'attesa').flatMap((r) => r.destinazioni.map(chiaveDest)))),
      pendenti: () => lavori().filter(pendente).length,
      generaSubito,
      // crea il lavoro, lo scrive nel registro e manda i blocchi
      avvia: (richieste, modello, titolo) => inFila(async () => {
        const id = creaLavoro(richieste, modello, titolo);
        const l = lavoroDi(id);
        for (const b of l.blocchi) if (b.stato === 'da-inviare' && !await inviaBlocco(l, b)) break;
        return lavoroDi(id);
      }),
      controlla: () => inFila(controllaTutti),
      annulla: (id) => inFila(async () => {
        const l = lavoroDi(id);
        if (!l) return;
        l.annullato = true; salva(l);
        for (const b of l.blocchi) {
          if (b.stato === 'da-inviare') await abbandona(l, b, 'Annullato.', 'annullato');
          else if (b.stato === 'inviato') {
            const res = await rete('POST', '/v1beta/' + b.nome + ':cancel', {});
            if (!res.ok && res.status !== 404) { l.messaggio = erroreHttp(res.status, await testoDi(res)).message; salva(l); }
          }
        }
        await avanti(l);
      }),
      togli: (id) => inFila(async () => {
        const l = lavoroDi(id);
        if (!l || pendente(l)) return false;
        o.registro.scrivi({ lavori: lavori().filter((x) => x.id !== id) });
        if (o.chiave()) for (const b of l.blocchi) if (b.nome) { try { await rete('DELETE', '/v1beta/' + b.nome); } catch (e) { /* tanto scade da solo */ } }
        return true;
      }),
      // le richieste non riuscite che servono ancora (servono(dest) → Promise<boolean>)
      daRiprovare: async (id, servono) => {
        const l = lavoroDi(id), out = [];
        if (!l) return out;
        for (const r of l.richieste.filter((x) => x.stato === 'fallita' && !x.riprovata)) {
          const dest = [];
          for (const d of r.destinazioni) if (await servono(d)) dest.push(d);
          if (dest.length) out.push({ k: r.k, prompt: r.prompt, destinazioni: dest });
        }
        return out;
      },
      segnaRiprovate: (id, chiavi) => inFila(() => {
        const l = lavoroDi(id);
        if (!l) return;
        l.richieste.forEach((r) => { if (chiavi.includes(r.k)) r.riprovata = true; });
        salva(l);
      }),
      // modifica di un lavoro (revisione delle immagini arrivate)
      modifica: (id, fn) => inFila(async () => { const l = lavoroDi(id); if (!l) return; await fn(l); salva(l); })
    };
  }

  return {
    BASE, MODELLI, PREDEFINITO, PER_BLOCCO, MARGINE_INCERTO, ATTIVI, modelloValido, errore, imageConfig, componiPrompt, contesto, corpoSubito, corpoBatch,
    leggiImmagine, erroreHttp, statoDi, risultatiDi, fileDi, leggiJsonl, chiaveItem, chiaveDest, haFoto, mancanti, destinazione, pianifica, blocchi, trovaItem, applica, serve, crea
  };
});
