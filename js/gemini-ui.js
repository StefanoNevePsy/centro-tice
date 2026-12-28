// Immagini Gemini a pagamento: la chiave di QUESTO dispositivo, le schermate (foto mancanti di più set, lavori,
// revisione, impostazioni), la consegna nei set e i controlli periodici. La logica sta in gemini-batch.js e
// gemini-spesa.js. La chiave `gemini_img_key` non si sincronizza, non entra nei backup e non si condivide.
(function () {
    'use strict';
    const G = window.GeminiBatch, Sp = window.GeminiSpesa;
    if (!G || !Sp) return;

    const CHIAVE_IMG = 'gemini_img_key', CHIAVE_LAVORI = 'gemini_img_lavori';
    const leggi = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
    const scrivi = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* niente */ } };
    const esc = (t) => window.escapeHtml(t);
    const $ = (sel, r) => (r || document).querySelector(sel);
    const $$ = (sel, r) => [...(r || document).querySelectorAll(sel)];
    const conSerratura = (nome) => (navigator.locks ? (fn) => navigator.locks.request(nome, fn) : null);
    const plurale = (n, uno, tanti) => n + ' ' + (n === 1 ? uno : tanti);
    const immagini = (n) => plurale(n, 'immagine', 'immagini');

    // ---- chiave e preferenze ------------------------------------------------------------------------
    const chiave = () => leggi(CHIAVE_IMG).trim();
    const modello = () => G.modelloValido(leggi('gemini_img_modello'));
    const modo = () => (leggi('gemini_img_modo') === 'subito' ? 'subito' : 'batch');
    window.getGeminiImgKey = chiave;
    window.getGeminiImgModello = modello;
    window.setGeminiImgModello = (m) => scrivi('gemini_img_modello', G.modelloValido(m));
    window.getGeminiImgModo = modo;

    const spesa = Sp.crea({ archivio: window.localStorage, serratura: navigator.locks || null });
    const motore = G.crea({
        fetch: (u, i) => window.fetch(u, i),
        chiave, spesa,
        registro: {
            leggi: () => { try { return JSON.parse(leggi(CHIAVE_LAVORI) || 'null'); } catch (e) { return null; } },
            // se non si può scrivere, si lancia: senza registro non si invia niente
            scrivi: (x) => localStorage.setItem(CHIAVE_LAVORI, JSON.stringify(x))
        },
        consegna: (d, url) => consegna(d, url),
        blocco: conSerratura('tice-gemini-lavori')
    });
    window.GeminiLavori = motore;

    // ---- permessi -----------------------------------------------------------------------------------
    // Un set del centro che non si può né pubblicare né proporre non si tocca: la prossima sincronizzazione lo rimetterebbe com'era.
    function puoModificare(set) {
        const S = window.TiceSync;
        if (!set.centro || !S || !S.attivo || !S.attivo() || !S.io || !S.io()) return true;
        return !!(S.puo('pubblicaMateriali') || S.puo('proponiMateriali'));
    }
    function notaProposte(sets) {
        const S = window.TiceSync;
        if (!S || !S.attivo || !S.attivo() || !S.io || !S.io() || S.puo('pubblicaMateriali') || !sets.some((s) => s.centro)) return '';
        return '<p class="gi-nota gi-avvertenza">Le foto nei set del centro restano su questo dispositivo finché non invii il set per approvazione (Materiali del centro).</p>';
    }

    // ---- consegna nei set ---------------------------------------------------------------------------
    const mediaDi = (url) => (typeof url !== 'string' ? null : url.startsWith('idb-blob://') ? url.slice(11) : DB._blobUrlToId.get(url) || null);
    async function idMedia(dataUrl) { const p = DB._dataUrlToBlob(dataUrl); return p ? DB._hashBlobBytes(p.bytes) : null; }
    const editorAperto = (setId) => { const m = document.getElementById('modal-editor'); return !!(m && m.classList.contains('open') && state.editingSetId === setId); };
    let codaSet = Promise.resolve();
    const unoAllaVolta = (fn) => { const r = codaSet.then(fn, fn); codaSet = r.catch(() => {}); return r; };

    // dopo un salvataggio: la copia in memoria dell'archivio si aggiorna sul posto e il set si sincronizza
    async function dopoSalvataggio(set) {
        const fresco = await DB.getSet(set.id);
        const vecchio = (state.savedSets || []).find((s) => s.id === set.id);
        if (vecchio && fresco) vecchio.items = fresco.items;
        if (window.TiceMaterialiSync && window.TiceMaterialiSync.segnalaModifica) window.TiceMaterialiSync.segnalaModifica(set.id);
    }
    const consegna = (dest, dataUrl) => unoAllaVolta(async () => {
        const set = await DB.getSet(dest.setId);
        if (!set) return { esito: 'sparito' };
        const url = await window.compressDataUrl(dataUrl, set.imageQuality || 'media');
        const media = await idMedia(url);
        const stessa = (u) => u === url || (!!media && mediaDi(u) === media);
        // l'editor ha la sua copia degli item e al «Salva» la riscrive: si aggiorna anche quella (solo dove è vuota)
        if (editorAperto(set.id) && G.applica(state.editingItems, dest, url, stessa) === 'riempito') window.renderEditorList();
        const esito = G.applica(set.items || (set.items = []), dest, url, stessa);
        if (esito === 'riempito') { await DB.saveSet(set); await dopoSalvataggio(set); }
        return { esito, media };
    });

    // la foto consegnata è ancora lì? → { set, item, url }
    function fotoDi(set, d) {
        if (!set) return null;
        const item = d.tipo === 'nuovo' ? (set.items || []).find((it) => it.id === d.idNuovo) : G.trovaItem(set.items || [], d);
        if (!item || !G.haFoto(item, d.v)) return null;
        const url = d.v > 0 ? item.variantUrls[d.v] : item.url;
        return d.media && mediaDi(url) !== d.media ? null : { item, url };
    }
    const scarta = (d) => unoAllaVolta(async () => {
        const set = await DB.getSet(d.setId);
        const f = fotoDi(set, d);
        if (!f) return;
        const togli = (items) => {
            const it = d.tipo === 'nuovo' ? items.find((x) => x.id === d.idNuovo) : G.trovaItem(items, d);
            if (!it || !G.haFoto(it, d.v)) return false;
            const u = d.v > 0 ? it.variantUrls[d.v] : it.url;
            if (d.media && mediaDi(u) !== d.media && u !== f.url) return false;
            if (d.tipo === 'nuovo') items.splice(items.indexOf(it), 1);
            else if (d.v > 0) { it.variantUrls = Object.assign({}, it.variantUrls); delete it.variantUrls[d.v]; } else it.url = null;
            return true;
        };
        if (editorAperto(set.id) && togli(state.editingItems)) window.renderEditorList();
        if (togli(set.items)) { await DB.saveSet(set); await dopoSalvataggio(set); }
    });

    // per gli strumenti che correggono le immagini dei set (js/pulisci-immagini.js)
    window.SetImmagini = { puoModificare, dopoSalvataggio, inFila: unoAllaVolta, stessaImmagine: (a, b) => a === b || (!!mediaDi(a) && mediaDi(a) === mediaDi(b)), ridisegnaArchivio: () => ridisegnaArchivio() };

    function ridisegnaArchivio() {
        const m = document.getElementById('modal-library');
        if (m && m.classList.contains('open') && typeof refreshLibraryView === 'function') refreshLibraryView();
        aggiornaPulsante();
    }

    // ---- testi e traduzioni -------------------------------------------------------------------------
    async function traduzioni(sets) {
        if (typeof translateLabelsForImageGen !== 'function') return {};
        const parole = new Set();
        sets.forEach((s) => (s.items || []).forEach((it) => [it.label, it.azione, it.soggetto].forEach((t) => { if (t && String(t).trim()) parole.add(String(t).trim()); })));
        const tutte = [...parole], out = {};
        for (let i = 0; i < tutte.length; i += 80) {
            try { Object.assign(out, await translateLabelsForImageGen(tutte.slice(i, i + 80))); } catch (e) { /* si usa l'italiano */ }
        }
        return out;
    }
    // stesso costruttore delle varianti per soggetto/azione (e per le immagini in più della stessa parola)
    const testoPer = (trad) => (it, ord) => {
        const ing = (t) => trad[t] || trad[String(t).trim()] || t;
        if (window.ImmaginiAI && (it.soggetto || it.azione || ord > 0)) return window.ImmaginiAI.descriviConcetto(it, ord, { ingl: ing, senzaLuogo: true });
        return ing(String(it.label || '').trim());
    };
    // Le parole semplici («triste», «correre», «pesca») diventano una scena chiara in inglese: il modello di testo riceve anche
    // categoria e altre parole del set, che così non finiscono nel prompt dell'immagine. Se non c'è, resta la traduzione.
    async function chiarisciSenso(richieste) {
        if (typeof canCallTextModel !== 'function' || !canCallTextModel() || typeof callTextJSON !== 'function') return;
        const semplici = richieste.filter((r) => r.ctx && r.ctx.parola && !r.ctx.soggetto && !r.ctx.azione && !G.eSegno(r.ctx.parola) && !r.destinazioni[0].ord);
        for (let i = 0; i < semplici.length; i += 40) {
            const parte = semplici.slice(i, i + 40);
            const dati = parte.map((r, k) => ({ id: String(k), parola: r.ctx.parola, categoria: r.ctx.categoria || '', altre: r.ctx.vicine || [] }));
            try {
                const out = await callTextJSON('Each item is an Italian word that will be illustrated for a young child. Use "categoria" and "altre" (other words of the same group) ONLY to choose the right sense. '
                    + 'Return ONLY a JSON object mapping each id to one short English visual description (max 20 words) of what to draw: objects and animals = just that one thing; actions = one person clearly doing it, with only the object needed; emotions and qualities = one person or object that makes it obvious; places, weather, time = one small simple vignette. '
                    + 'Never mention words, text, cards, categories or background.\n\n' + JSON.stringify(dati), typeof getEffectiveTranslationModel === 'function' ? getEffectiveTranslationModel() : undefined);
                parte.forEach((r, k) => { const t = out && out[String(k)]; if (typeof t === 'string' && t.trim().length > 2) { r.base = t.trim().slice(0, 300); r.prompt = G.componiPrompt(r.base, r.stilePrompt, r.ctx); } });
            } catch (e) { return; /* si usa la traduzione semplice */ }
        }
    }
    const stiliDa = (ids) => POLL_STYLES.filter((s) => ids.includes(s.id)).map((s) => ({ id: s.id, prompt: s.prompt }));

    // ---- pezzi di interfaccia -----------------------------------------------------------------------
    const costoMc = (n, m, md) => n * Sp.prezzo(m, md);
    function rigaSpesa() {
        const r = spesa.riepilogo(modello());
        return `Usati ${Sp.dollari(r.usato)} di ${Sp.dollari(r.limite)} · restano circa ${r.subito} immagini (subito) / ${r.batch} (economico). <span class="gi-debole">Stima di questo dispositivo: l’app non può leggere il credito vero.</span>`;
    }
    // «N immagini · costo previsto · quanto resta»
    function stima(n, m, md) {
        const r = spesa.riepilogo(m), ci = Sp.quante(r.disponibile, m, md);
        return `<b>${immagini(n)}</b> · costo previsto circa <b>${Sp.dollari(costoMc(n, m, md))}</b> · restano ${Sp.dollari(r.disponibile)} <span class="gi-debole">(stima di questo dispositivo)</span>`
            + (n > ci ? `<br><span class="gi-errore">Oltre il tetto di spesa: ci stanno ${immagini(ci)}.</span>` : '');
    }
    const sceltaModo = (nome) => `<div class="gi-modo" role="group" aria-label="Quando generare">
        ${[['subito', 'Subito'], ['batch', 'Economico −50%']].map(([v, t]) => `<button type="button" class="btn btn-ghost gi-modo-b" data-gi-modo="${v}" data-gruppo="${nome}" aria-pressed="${modo() === v}">${t}</button>`).join('')}
    </div>`;
    const selettoreModello = (id) => `<select id="${id}" class="gi-campo" onchange="setGeminiImgModello(this.value)">${G.MODELLI.map((m) => `<option value="${m.id}"${m.id === modello() ? ' selected' : ''}>${esc(m.etichetta)}</option>`).join('')}</select>`;
    function legaModo(radice, poi) {
        $$('.gi-modo-b', radice).forEach((b) => b.addEventListener('click', () => {
            scrivi('gemini_img_modo', b.dataset.giModo);
            $$('.gi-modo-b', radice).forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
            if (poi) poi();
        }));
    }
    const AVVISO_BATCH = 'Puoi chiudere l’app: le immagini arrivano di solito entro 24 ore. Per riceverle riaprila da <b>questo dispositivo</b> (è qui che sta la chiave).';

    function velo(id, titolo, corpo, piede) {
        const prec = document.getElementById(id);
        if (prec) prec.remove();
        const v = document.createElement('div');
        v.id = id; v.className = 'gi-velo';
        v.innerHTML = `<div class="gi-foglio" role="dialog" aria-modal="true" aria-label="${esc(titolo)}">
            <div class="gi-testa"><h3>${esc(titolo)}</h3><button type="button" class="btn btn-ghost gi-x" data-gi-chiudi aria-label="Chiudi"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="gi-corpo">${corpo}</div>${piede ? `<div class="gi-piede">${piede}</div>` : ''}
        </div>`;
        document.body.appendChild(v);
        v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('[data-gi-chiudi]')) { v.dispatchEvent(new Event('gi-chiuso')); v.remove(); } });
        v.addEventListener('keydown', (e) => { if (e.key === 'Escape') { v.dispatchEvent(new Event('gi-chiuso')); v.remove(); } });
        return v;
    }
    const chiediConferma = (testo) => (typeof themedConfirm === 'function' ? themedConfirm(esc(testo)) : Promise.resolve(confirm(testo)));
    const senzaChiave = () => `<div class="gi-avvertenza gi-nota">Per generare con Gemini serve la <b>chiave per le immagini</b> di questo dispositivo (diversa da quella dei testi).
        <div><button type="button" class="btn btn-primary" data-gi-impostazioni>Apri le impostazioni</button></div></div>`;
    function legaImpostazioni(v) { const b = $('[data-gi-impostazioni]', v); if (b) b.addEventListener('click', () => {
        v.remove();
        window.openSettings();
        document.getElementById('modal-settings').style.zIndex = '10500'; // sopra l'archivio (10000); closeSettings lo rimette
    }); }

    // ---- genera le foto mancanti di più set ---------------------------------------------------------
    window.apriMancanti = async function (preselezionati) {
        if (!state._libraryLoaded || !Array.isArray(state.savedSets)) { state.savedSets = await DB.getAllSets(); state._libraryLoaded = true; }
        const scelti = new Set(preselezionati || []);
        const elenco = state.savedSets.filter((s) => puoModificare(s) && G.mancanti(s).length)
            .sort((a, b) => (scelti.has(b.id) - scelti.has(a.id)) || String(a.name || '').localeCompare(String(b.name || ''), 'it'));
        const ids = new Set(elenco.map((s) => s.id));
        [...scelti].forEach((id) => { if (!ids.has(id)) scelti.delete(id); });

        const v = velo('modal-gemini-mancanti', 'Genera foto mancanti', !elenco.length
            ? '<p class="gi-nota">Nessun set con foto mancanti (fra quelli che puoi modificare).</p>'
            : `${chiave() ? '' : senzaChiave()}
            <p class="gi-nota" id="gi-spesa">${rigaSpesa()}</p>
            <input type="search" class="gi-campo" id="gi-cerca" placeholder="Cerca un set..." aria-label="Cerca un set" autocomplete="off">
            <div class="gi-riga"><button type="button" class="btn btn-ghost" id="gi-tutti">Seleziona tutti</button><button type="button" class="btn btn-ghost" id="gi-nessuno">Nessuno</button></div>
            <div class="gi-elenco" id="gi-elenco">${elenco.map((s) => `<label class="gi-set" data-nome="${esc((s.name + ' ' + (s.category || '')).toLowerCase())}">
                <input type="checkbox" value="${esc(s.id)}"${scelti.has(s.id) ? ' checked' : ''}><span class="gi-set-nome">${esc(s.name)}</span><span class="gi-set-n">${G.mancanti(s).length} senza foto</span></label>`).join('')}</div>
            <div class="gi-etichetta">Stile (più di uno = a rotazione)</div>
            <div class="gi-stili" id="gi-stili">${POLL_STYLES.map((s) => `<button type="button" class="poll-style-btn${s.id === 'realistic' ? ' selected' : ''}" data-style-id="${s.id}" aria-pressed="${s.id === 'realistic'}">${esc(s.label)}</button>`).join('')}</div>
            <label class="gi-etichetta" for="gi-modello">Modello</label>${selettoreModello('gi-modello')}
            ${sceltaModo('mancanti')}
            <label class="gi-spunta"><input type="checkbox" id="gi-unavolta" checked><span>Genera una volta sola le parole uguali <span class="gi-debole" id="gi-risparmio"></span></span></label>
            ${notaProposte(elenco)}
            <p class="gi-nota" id="gi-modo-nota"></p>`,
        elenco.length ? `<div class="gi-totale" id="gi-totale" aria-live="polite"></div>
            <div id="gi-avanz" class="gi-nota" aria-live="polite"></div>
            <div class="gi-riga"><button type="button" class="btn btn-primary gi-largo" id="gi-genera"></button><button type="button" class="btn btn-ghost" id="gi-stop" hidden>Ferma</button></div>` : '');
        legaImpostazioni(v);
        if (!elenco.length) return;

        const stiliScelti = () => $$('#gi-stili .selected', v).map((b) => b.dataset.styleId);
        const selezionati = () => elenco.filter((s) => scelti.has(s.id));
        const piano = (sets, trad) => G.pianifica(sets, { stili: stiliDa(stiliScelti()), unaVolta: $('#gi-unavolta', v).checked, testo: testoPer(trad || {}), inArrivo: motore.inArrivo() });
        let corre = false, ferma = false;
        function aggiorna() {
            const p = piano(selezionati()), m = modello(), md = modo();
            const ci = Sp.quante(spesa.riepilogo(m).disponibile, m, md), n = p.richieste.length;
            const unaVolta = $('#gi-unavolta', v).checked;
            const conTutte = G.pianifica(selezionati(), { inArrivo: motore.inArrivo() });
            $('#gi-risparmio', v).textContent = conTutte.risparmiate ? `(${unaVolta ? 'risparmi' : 'risparmieresti'} ${immagini(conTutte.risparmiate)})` : '';
            $('#gi-totale', v).innerHTML = `${plurale(selezionati().length, 'set scelto', 'set scelti')} · ${stima(n, m, md)}`
                + (p.giaInArrivo ? `<br><span class="gi-debole">${immagini(p.giaInArrivo)} già in arrivo: non si richiedono di nuovo.</span>` : '')
                + (p.senzaNome ? `<br><span class="gi-debole">${p.senzaNome} senza parola: saltate.</span>` : '');
            $('#gi-modo-nota', v).innerHTML = md === 'batch' ? AVVISO_BATCH : 'Subito: tieni aperta questa schermata finché finisce. Le immagini già arrivate restano.';
            const b = $('#gi-genera', v);
            b.disabled = corre || !chiave() || !n || !ci || !stiliScelti().length;
            b.textContent = n > ci && ci ? `Genera solo ${immagini(ci)}` : n ? `Genera ${immagini(n)}` : 'Scegli almeno un set';
        }
        $('#gi-elenco', v).addEventListener('change', (e) => { if (e.target.checked) scelti.add(e.target.value); else scelti.delete(e.target.value); aggiorna(); });
        $('#gi-cerca', v).addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); $$('.gi-set', v).forEach((r) => { r.hidden = !!q && !r.dataset.nome.includes(q); }); });
        // «tutti» = quelli che la ricerca mostra
        const spunta = (si) => { $$('.gi-set', v).filter((r) => !r.hidden).forEach((r) => { const c = $('input', r); c.checked = si; if (si) scelti.add(c.value); else scelti.delete(c.value); }); aggiorna(); };
        $('#gi-tutti', v).addEventListener('click', () => spunta(true));
        $('#gi-nessuno', v).addEventListener('click', () => spunta(false));
        $('#gi-stili', v).addEventListener('click', (e) => { const b = e.target.closest('.poll-style-btn'); if (b) { b.setAttribute('aria-pressed', b.classList.toggle('selected') ? 'true' : 'false'); aggiorna(); } });
        $('#gi-unavolta', v).addEventListener('change', aggiorna);
        $('#gi-modello', v).addEventListener('change', aggiorna);
        legaModo(v, aggiorna);
        $('#gi-stop', v).addEventListener('click', () => { ferma = true; });
        v.addEventListener('gi-chiuso', () => { ferma = true; });
        $('#gi-genera', v).addEventListener('click', async () => {
            if (corre) return;
            corre = true; ferma = false; aggiorna();
            const avanz = $('#gi-avanz', v), m = modello(), md = modo();
            try {
                avanz.textContent = 'Preparo le descrizioni...';
                const sets = (await Promise.all(selezionati().map((s) => DB.getSet(s.id)))).filter(Boolean);
                const p = piano(sets, await traduzioni(sets));
                const richieste = p.richieste.slice(0, Sp.quante(spesa.riepilogo(m).disponibile, m, md));
                if (!richieste.length) { avanz.textContent = 'Niente da generare.'; return; }
                await chiarisciSenso(richieste);
                avanz.textContent = '';
                if (!await rivediDescrizioni(richieste, m, md)) { avanz.textContent = ''; return; }
                if (md === 'batch') {
                    avanz.textContent = 'Invio a Gemini...';
                    const l = await motore.avvia(richieste, m, plurale(sets.length, 'set', 'set') + ': ' + sets.map((s) => s.name).join(', ').slice(0, 80));
                    v.remove();
                    pianificaGiri();
                    window.apriLavori(l.messaggio || '');
                } else {
                    $('#gi-stop', v).hidden = false;
                    const r = await generaSubitoNeiSet(richieste, m, (i, di) => { avanz.textContent = `Immagine ${i} di ${di}...`; }, () => ferma);
                    ridisegnaArchivio();
                    avanz.textContent = `Fatto: ${immagini(r.riuscite)} nei set` + (r.errori ? `, ${r.errori} non riuscite` : '') + (r.stop ? '. ' + r.stop : '.');
                    $('#gi-spesa', v).innerHTML = rigaSpesa();
                }
            } catch (e) { avanz.textContent = e.message || String(e); } finally {
                corre = false;
                if (v.isConnected) { $('#gi-stop', v).hidden = true; aggiorna(); }
            }
        });
        aggiorna();
    };

    // Ultimo sguardo prima di spendere: per ogni parola, che cosa si chiede di disegnare. Si può correggere, anche in italiano.
    function rivediDescrizioni(richieste, m, md) {
        return new Promise((fine) => {
            const nomi = (r) => { const d = r.destinazioni[0], t = d.azione && d.soggetto ? d.soggetto + ' · ' + d.azione : d.soggetto && d.etichetta && d.soggetto !== d.etichetta ? d.soggetto + ' · ' + d.etichetta : d.etichetta || d.azione || d.soggetto; return t; };
            const v = velo('modal-gemini-descrizioni', 'Che cosa disegnare', `
                <p class="gi-nota">Controlla le parole con più significati o difficili da disegnare: scrivi meglio che cosa vuoi vedere, anche in italiano. Sfondo bianco, formato quadrato 1K, stile e niente scritte sono già compresi.</p>
                <div class="gi-elenco gi-descrizioni">${richieste.map((r, i) => `<label class="gi-descr"><span class="gi-set-nome">${esc(nomi(r))}${r.destinazioni.length > 1 ? ` <span class="gi-debole">in ${r.destinazioni.length} set</span>` : ''}</span>
                    <textarea class="gi-campo" rows="${r.base.length > 60 ? 3 : 1}" maxlength="400" data-i="${i}">${esc(r.base)}</textarea></label>`).join('')}</div>`,
            `<div class="gi-totale">${stima(richieste.length, m, md)}</div>
                <div class="gi-riga"><button type="button" class="btn btn-primary gi-largo" id="gi-invia">${md === 'batch' ? 'Invia' : 'Genera'} ${immagini(richieste.length)}</button><button type="button" class="btn btn-ghost" id="gi-indietro">Indietro</button></div>`);
            let deciso = false;
            const chiudi = (si) => { if (deciso) return; deciso = true; v.remove(); fine(si); };
            $('#gi-indietro', v).addEventListener('click', () => chiudi(false));
            v.addEventListener('gi-chiuso', () => chiudi(false));
            $('#gi-invia', v).addEventListener('click', () => {
                $$('textarea[data-i]', v).forEach((t) => { const r = richieste[+t.dataset.i], x = t.value.trim(); if (x && x !== r.base) { r.base = x; r.prompt = G.componiPrompt(x, r.stilePrompt, r.ctx); } });
                chiudi(true);
            });
        });
    }

    async function generaSubitoNeiSet(richieste, m, progresso, fermato) {
        let riuscite = 0, errori = 0, filaRete = 0, stop = '';
        for (let i = 0; i < richieste.length && !fermato(); i++) {
            progresso(i + 1, richieste.length);
            try {
                const img = await motore.generaSubito(richieste[i].prompt, m);
                for (const d of richieste[i].destinazioni) await consegna(d, img);
                riuscite++; filaRete = 0;
            } catch (e) {
                errori++;
                if (['tetto', 'credito', 'chiave', 'modello'].includes(e.tipo) || ++filaRete >= 3) { stop = e.message; break; }
            }
        }
        return { riuscite, errori, stop };
    }

    // ---- dall'editor: «Genera in blocco» economico e varianti economiche ------------------------------
    window.GeminiDallEditor = {
        sceltaModo: (nome) => sceltaModo(nome),
        selettoreModello, legaModo, stima, avviso: AVVISO_BATCH,
        rigaSpesa,
        // indici = item dell'editor da riempire (variante v); stili = id scelti. → testo da mostrare
        async blocco(indici, v, stili) {
            const setId = state.editingSetId;
            const vuole = new Set(indici.map((i) => state.editingItems[i]));
            const pseudo = () => ({ id: setId, name: ($('#edit-set-name') || {}).value || '', items: state.editingItems });
            const opz = { v, unaVolta: false, stili: stiliDa(stili), filtro: (it) => vuole.has(it), inArrivo: motore.inArrivo() };
            let p = G.pianifica([pseudo()], opz);
            if (!p.richieste.length) return p.giaInArrivo ? 'Queste immagini sono già in arrivo.' : 'Nessuna immagine mancante da chiedere.';
            // le immagini arrivano nel set salvato: le carte nuove devono esserci
            const salvato = await DB.getSet(setId);
            if (!salvato) return 'Salva prima il set.';
            const senzaVariante = v > (salvato.variantNames || []).length; // variante appena aggiunta, non ancora salvata
            if (senzaVariante || !p.richieste.every((r) => r.destinazioni.every((d) => G.serve(salvato, d)))) {
                if (!await chiediConferma('Per la modalità Economico le carte devono essere salvate. Salvo il set adesso?')) return '';
                salvato.items = state.editingItems;
                if (senzaVariante) salvato.variantNames = [...state._editingVariantNames];
                await DB.saveSet(salvato);
                await dopoSalvataggio(salvato);
            }
            const m = modello(), ci = Sp.quante(spesa.riepilogo(m).disponibile, m, 'batch');
            if (!ci) return 'Tetto di spesa raggiunto (Impostazioni › API).';
            p = G.pianifica([pseudo()], Object.assign({ testo: testoPer(await traduzioni([pseudo()])) }, opz));
            const richieste = p.richieste.slice(0, ci);
            await chiarisciSenso(richieste);
            if (!await rivediDescrizioni(richieste, m, 'batch')) return '';
            return this.invia(richieste, m, 'Set: ' + pseudo().name);
        },
        // una variante per descrizione: la carta nuova si aggiunge quando arriva l'immagine
        async varianti(compiti, v, m, stilePrompt, setNome) {
            const setId = state.editingSetId, items = state.editingItems;
            const salvato = await DB.getSet(setId);
            if (!salvato) return 'Salva prima il set.';
            if (v > (salvato.variantNames || []).length) return 'Salva prima il set: la variante che stai modificando è nuova.';
            const marca = Date.now().toString(36);
            const richieste = compiti.map((c, i) => {
                const o = items[c.base];
                return {
                    prompt: G.componiPrompt(c.testo, stilePrompt(), { parola: o.label, soggetto: o.soggetto, azione: o.azione }),
                    destinazioni: [{ tipo: 'nuovo', setId, setNome, idNuovo: 'gv-' + marca + '-' + i, v, etichetta: o.label || '', soggetto: o.soggetto || '', azione: o.azione || '', ruolo: o.ruolo || '' }]
                };
            }).slice(0, Sp.quante(spesa.riepilogo(m).disponibile, m, 'batch'));
            if (!richieste.length) return 'Tetto di spesa raggiunto (Impostazioni › API).';
            if (!await chiediConferma(`Economico: ${immagini(richieste.length)}, circa ${Sp.dollari(costoMc(richieste.length, m, 'batch'))}. Restano ${Sp.dollari(spesa.riepilogo(m).disponibile)}. Procedo?`)) return '';
            return this.invia(richieste, m, 'Varianti: ' + setNome);
        },
        async invia(richieste, m, titolo) {
            const l = await motore.avvia(richieste, m, titolo);
            pianificaGiri();
            aggiornaPulsante();
            const no = l.richieste.filter((r) => r.stato === 'fallita').length;
            if (no === l.richieste.length) return 'Invio non riuscito: ' + (l.messaggio || l.richieste[0].errore);
            return `${immagini(richieste.length - no)} in lavorazione (vedi «Lavori immagini» nell’archivio). ` + (l.messaggio ? l.messaggio : 'Puoi chiudere l’app: arrivano di solito entro 24 ore, su questo dispositivo.');
        }
    };

    // ---- lavori -------------------------------------------------------------------------------------
    const conta = (l) => {
        const c = { attesa: 0, corso: 0, arrivate: 0, fallite: 0, superflue: 0 };
        const inCorso = new Set(l.blocchi.filter((b) => b.stato === 'inviato').flatMap((b) => b.chiavi));
        l.richieste.forEach((r) => {
            if (r.stato === 'attesa') c[inCorso.has(r.k) ? 'corso' : 'attesa']++;
            else if (r.stato === 'consegnata') c.arrivate++;
            else if (r.stato === 'fallita') c.fallite++;
            else c.superflue++;
        });
        return c;
    };
    function schedaLavoro(l) {
        const c = conta(l), pend = motore.pendente(l), unit = Sp.prezzo(l.modello, 'batch');
        const motivi = [...new Set(l.richieste.filter((r) => r.stato === 'fallita').map((r) => r.errore))].slice(0, 3);
        const daRifare = l.richieste.filter((r) => r.stato === 'fallita' && !r.riprovata).length;
        return `<section class="gi-lavoro" data-id="${esc(l.id)}">
            <div class="gi-lavoro-titolo">${esc(l.titolo || 'Lavoro')}</div>
            <div class="gi-debole">${esc(new Date(l.creato).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }))} · ${esc((G.MODELLI.find((m) => m.id === l.modello) || {}).etichetta || l.modello)} · economico</div>
            <div class="gi-conti"><span>in attesa <b>${c.attesa}</b></span><span>in corso <b>${c.corso}</b></span><span>arrivate <b>${c.arrivate}</b></span><span>non riuscite <b>${c.fallite}</b></span>${c.superflue ? `<span>non più necessarie <b>${c.superflue}</b></span>` : ''}</div>
            <div class="gi-debole">Costo: ${Sp.dollari((c.arrivate + c.superflue) * unit)}${c.attesa + c.corso ? ` · prenotati fino a ${Sp.dollari((c.attesa + c.corso) * unit)}` : ''} (stima)</div>
            ${motivi.map((m) => `<div class="gi-errore">${esc(m)}</div>`).join('')}
            ${l.messaggio && pend ? `<div class="gi-avvertenza">${esc(l.messaggio)}</div>` : ''}
            <div class="gi-riga">
                ${c.arrivate ? '<button type="button" class="btn btn-primary" data-gi="rivedi">Rivedi</button>' : ''}
                ${pend ? '<button type="button" class="btn btn-ghost" data-gi="annulla">Annulla</button>' : ''}
                ${!pend && daRifare ? '<button type="button" class="btn btn-ghost" data-gi="riprova">Riprova le non riuscite</button>' : ''}
                ${pend ? '' : '<button type="button" class="btn btn-ghost" data-gi="togli">Togli dall’elenco</button>'}
            </div>
        </section>`;
    }
    const listaLavori = () => motore.lavori().slice().sort((a, b) => b.creato - a.creato).map(schedaLavoro).join('') || '<p class="gi-nota">Nessun lavoro.</p>';
    function ridisegnaLavori() {
        const box = document.getElementById('gi-lavori');
        if (!box) return;
        box.innerHTML = listaLavori();
        $('#gi-spesa-lavori').innerHTML = rigaSpesa();
    }
    window.apriLavori = function (messaggio) {
        const v = velo('modal-gemini-lavori', 'Lavori immagini', `${chiave() ? '' : senzaChiave()}
            <p class="gi-nota" id="gi-spesa-lavori">${rigaSpesa()}</p>
            <p class="gi-nota">${AVVISO_BATCH}</p>
            <div id="gi-msg" class="gi-nota gi-avvertenza" role="status"${messaggio ? '' : ' hidden'}>${esc(messaggio || '')}</div>
            <div id="gi-lavori">${listaLavori()}</div>`,
        '<button type="button" class="btn btn-primary gi-largo" id="gi-controlla">Controlla ora</button>');
        legaImpostazioni(v);
        const dire = (t) => { const e = $('#gi-msg', v); e.hidden = !t; e.textContent = t || ''; };
        $('#gi-controlla', v).addEventListener('click', async (e) => {
            const b = e.currentTarget; b.disabled = true; b.textContent = 'Controllo...'; dire('');
            try { if (chiave()) await giro(true); else dire('Manca la chiave su questo dispositivo.'); } catch (x) { dire(x.message); }
            b.disabled = false; b.textContent = 'Controlla ora';
        });
        $('#gi-lavori', v).addEventListener('click', async (e) => {
            const b = e.target.closest('[data-gi]');
            if (!b) return;
            const id = b.closest('[data-id]').dataset.id, cosa = b.dataset.gi;
            dire('');
            try {
                if (cosa === 'rivedi') return await window.apriRevisione(id);
                b.disabled = true;
                if (cosa === 'annulla') {
                    if (await chiediConferma('Annullo il lavoro? Le immagini già pronte potrebbero arrivare lo stesso.')) await motore.annulla(id);
                } else if (cosa === 'togli') await motore.togli(id);
                else if (cosa === 'riprova') await riprova(id);
            } catch (x) { dire(x.message); }
            ridisegnaLavori(); aggiornaPulsante();
        });
    };
    async function riprova(id) {
        const l = motore.lavoro(id);
        const richieste = await motore.daRiprovare(id, async (d) => G.serve(await DB.getSet(d.setId), d) && !motore.inArrivo().has(G.chiaveDest(d)));
        if (!richieste.length) { await motore.segnaRiprovate(id, l.richieste.map((r) => r.k)); throw new Error('Non serve più: le foto ci sono già o le carte non esistono.'); }
        const ci = Sp.quante(spesa.riepilogo(l.modello).disponibile, l.modello, 'batch');
        if (!ci) throw new Error('Tetto di spesa raggiunto (Impostazioni › API).');
        const da = richieste.slice(0, ci);
        if (!await chiediConferma(`Riprovo ${immagini(da.length)}: circa ${Sp.dollari(costoMc(da.length, l.modello, 'batch'))}. Restano ${Sp.dollari(spesa.riepilogo(l.modello).disponibile)}.`)) return;
        await motore.avvia(da, l.modello, l.titolo);
        await motore.segnaRiprovate(id, da.map((r) => r.k));
        pianificaGiri();
    }

    // ---- revisione delle immagini arrivate ----------------------------------------------------------
    window.apriRevisione = async function (id) {
        const l = motore.lavoro(id);
        if (!l) return;
        await motore.modifica(id, (x) => { x.daRivedere = false; });
        const sets = {}, voci = [];
        for (const r of l.richieste) for (let i = 0; i < r.destinazioni.length; i++) {
            const d = r.destinazioni[i];
            if (d.esito !== 'riempito' && d.esito !== 'gia') continue;
            if (!(d.setId in sets)) sets[d.setId] = await DB.getSet(d.setId);
            const f = fotoDi(sets[d.setId], d);
            if (f) voci.push({ k: r.k, i, d, url: f.url });
        }
        const v = velo('modal-gemini-revisione', 'Immagini arrivate', voci.length
            ? `<p class="gi-nota">Scarta quelle che non vanno: la foto si toglie dalla carta.</p><div class="gi-griglia">${voci.map((x, n) => `<figure class="gi-foto">
                <img src="${esc(x.url)}" alt="${esc(x.d.etichetta || x.d.azione)}" loading="lazy">
                <figcaption><b>${esc([x.d.soggetto, x.d.azione || x.d.etichetta].filter(Boolean).join(' '))}</b><span class="gi-debole">${esc((sets[x.d.setId] || {}).name)}</span></figcaption>
                <button type="button" class="btn btn-ghost" data-scarta="${n}">Scarta</button></figure>`).join('')}</div>`
            : '<p class="gi-nota">Non ci sono immagini da rivedere (scartate o cambiate nel frattempo).</p>',
        '<button type="button" class="btn btn-primary gi-largo" data-gi-chiudi>Fatto</button>');
        v.addEventListener('click', async (e) => {
            const b = e.target.closest('[data-scarta]');
            if (!b) return;
            if (!b.dataset.sicuro) { b.dataset.sicuro = '1'; b.textContent = 'Confermi?'; b.classList.add('gi-errore'); return; }
            const x = voci[+b.dataset.scarta];
            b.disabled = true;
            try {
                await scarta(x.d);
                await motore.modifica(id, (lav) => { const r = lav.richieste.find((q) => q.k === x.k); if (r) r.destinazioni[x.i].esito = 'scartata'; });
                b.textContent = 'Scartata'; b.closest('figure').classList.add('gi-scartata');
                ridisegnaArchivio();
            } catch (err) { b.disabled = false; b.textContent = 'Non riuscito: riprova'; }
        });
    };

    // ---- avviso discreto, pulsante dell'archivio, controlli ------------------------------------------
    function avvisaArrivo(n) {
        const prec = document.getElementById('gi-arrivo');
        if (prec) prec.remove();
        const a = document.createElement('div');
        a.id = 'gi-arrivo'; a.className = 'gi-arrivo'; a.setAttribute('role', 'status');
        a.innerHTML = `<span>${n === 1 ? 'È arrivata 1 immagine' : 'Sono arrivate ' + n + ' immagini'}</span><button type="button" class="btn btn-primary" data-a-r>Rivedi</button><button type="button" class="btn btn-ghost gi-x" aria-label="Chiudi avviso"><i class="fa-solid fa-xmark"></i></button>`;
        document.body.appendChild(a);
        $('[data-a-r]', a).addEventListener('click', () => {
            a.remove();
            const l = motore.lavori().filter((x) => x.daRivedere).sort((x, y) => y.creato - x.creato);
            if (l.length === 1) window.apriRevisione(l[0].id); else window.apriLavori('');
        });
        $('.gi-x', a).addEventListener('click', () => a.remove());
    }
    function aggiornaPulsante() {
        const b = document.getElementById('lib-gemini-lavori');
        if (!b) return;
        const tutti = motore.lavori(), pend = tutti.filter(motore.pendente).length;
        b.hidden = !tutti.length;
        b.innerHTML = '<i class="fa-solid fa-list-check"></i> Lavori immagini' + (pend ? ` (${pend})` : '');
    }

    let timer = null, ultimo = 0;
    function pianificaGiri() {
        const serve = motore.pendenti() > 0;
        if (serve && !timer) timer = setInterval(() => giro(), 60000);
        if (!serve && timer) { clearInterval(timer); timer = null; }
    }
    // senza lavori in corso (o senza chiave) non parte nessuna chiamata
    async function giro(forza) {
        pianificaGiri();
        if (!motore.pendenti() || !chiave()) return;
        if (!forza && (document.visibilityState === 'hidden' || navigator.onLine === false)) return;
        ultimo = Date.now();
        const r = await motore.controlla();
        pianificaGiri();
        ridisegnaLavori();
        if (r.nuove) { ridisegnaArchivio(); avvisaArrivo(r.nuove); } else aggiornaPulsante();
    }
    const giroZitto = () => giro().catch((e) => console.warn('lavori immagini', e));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - ultimo > 10000) giroZitto(); });
    window.addEventListener('online', giroZitto);
    const avvio = () => { aggiornaPulsante(); pianificaGiri(); setTimeout(giroZitto, 3000); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', avvio); else avvio();

    // ---- impostazioni -------------------------------------------------------------------------------
    window.populateGeminiImgSettings = function () {
        const k = document.getElementById('gemini-img-key');
        if (!k) return;
        const c = spesa.config();
        k.value = chiave();
        document.getElementById('gemini-img-limite').value = (c.limite / Sp.UNITA).toFixed(2);
        document.getElementById('gemini-img-giorno').value = c.giorno;
        document.getElementById('gemini-img-modello').innerHTML = G.MODELLI.map((m) => `<option value="${m.id}"${m.id === modello() ? ' selected' : ''}>${esc(m.etichetta)}</option>`).join('');
        document.getElementById('gemini-img-riepilogo').innerHTML = rigaSpesa();
        document.getElementById('gemini-img-togli').hidden = !chiave();
    };
    window.salvaGeminiImg = function () {
        scrivi(CHIAVE_IMG, document.getElementById('gemini-img-key').value.trim());
        const limite = parseFloat(String(document.getElementById('gemini-img-limite').value).replace(',', '.'));
        const giorno = parseInt(document.getElementById('gemini-img-giorno').value, 10);
        spesa.salvaConfig(Object.assign({}, limite >= 0 ? { limite: Math.round(limite * Sp.UNITA) } : {}, giorno ? { giorno } : {}));
        window.setGeminiImgModello(document.getElementById('gemini-img-modello').value);
        window.populateGeminiImgSettings();
        giroZitto();
    };
    window.togliGeminiImgKey = function () {
        scrivi(CHIAVE_IMG, '');
        window.populateGeminiImgSettings();
    };
})();
