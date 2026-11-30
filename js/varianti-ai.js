// «Genera N varianti» nell'editor dei set: da una riga/immagine, da una carta (soggetto + azione) o da tutte le carte di un
// soggetto. Chiede quante (1–12), il generatore e il modello, una breve indicazione di variazione e genera in sequenza
// immagini nuove con lo stesso label/soggetto/azione, aggiunte come varianti. Con un modello che accetta un'immagine di
// riferimento (Cloudflare FLUX.2) usa l'immagine della carta per restare coerente; altrimenti stesso testo, semi diversi e
// il testo di variazione. La logica pura (pianificazione, ciclo, errori) sta in js/immagini-ai.js.
(function () {
    'use strict';
    const A = window.ImmaginiAI;
    if (!A) return;

    let _corsa = null; // { annulla, attiva }

    const esc = (t) => (typeof escapeHtml === 'function' ? escapeHtml(t) : String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
    const varianteInModifica = () => (typeof state._editingVariant === 'number' ? state._editingVariant : 0);
    const haImmagine = (it) => {
        const v = varianteInModifica();
        return v > 0 ? !!(it.variantUrls && it.variantUrls[v]) : !!it.url;
    };
    function prefLeggi() { try { return JSON.parse(localStorage.getItem('varianti_ai_prefs') || '{}') || {}; } catch (e) { return {}; } }
    function prefScrivi(o) { try { localStorage.setItem('varianti_ai_prefs', JSON.stringify(o)); } catch (e) { /* niente */ } }

    // ---- generatori disponibili e modelli -------------------------------------------------------
    function motoriDisponibili() {
        const m = [];
        if (typeof getCloudflareWorkerUrl === 'function' && getCloudflareWorkerUrl()) m.push({ id: 'cloudflare', nome: 'Cloudflare' });
        if (typeof getNvidiaApiKey === 'function' && getNvidiaApiKey()) m.push({ id: 'nvidia', nome: 'NVIDIA' });
        if (typeof getGeminiApiKey === 'function' && getGeminiApiKey()) m.push({ id: 'gemini', nome: 'Gemini (Nano Banana)' });
        return m;
    }
    function modelliDi(motore) {
        if (motore === 'cloudflare') {
            return A.CLOUDFLARE_MODELLI.map((m) => ({ id: m.value, etichetta: m.etichetta, ruolo: m.ruolo, riferimento: m.riferimento, neuroni: m.neuroni || 0 }));
        }
        if (motore === 'nvidia') {
            return getNvidiaAvailableImageModels().map((m) => ({ id: m.id, etichetta: m.label, ruolo: m.ruolo || null, riferimento: !!m.riferimento, neuroni: 0 }));
        }
        return [{ id: 'gemini', etichetta: 'Nano Banana 2 Lite (a pagamento)', ruolo: null, riferimento: false, neuroni: 0 }];
    }
    const modelloCorrente = (motore) => (motore === 'cloudflare' ? getCloudflareModel() : motore === 'nvidia' ? getNvidiaImageModel() : 'gemini');

    // ---- gruppi (una carta ciascuno) -------------------------------------------------------------
    function gruppiDa(indiciPerGruppo) {
        const items = state.editingItems;
        return indiciPerGruppo.map((ind) => {
            const indici = ind.filter((i) => items[i]);
            return { indici, conImmagine: indici.filter((i) => haImmagine(items[i])) };
        }).filter((g) => g.indici.length);
    }
    function titoloGruppi(gruppi) {
        const items = state.editingItems;
        if (gruppi.length === 1) {
            const g = gruppi[0], it = items[g.indici[0]];
            const t = A.testoCarta(it) || '(senza etichetta)';
            return g.indici.length > 1 ? '«' + t + '» (' + g.indici.length + ' immagini)' : '«' + t + '»';
        }
        return gruppi.length + ' carte';
    }

    // ---- finestra ---------------------------------------------------------------------------------
    window.apriVariantiAI = function (indiciPerGruppo) {
        const gruppi = gruppiDa(indiciPerGruppo || []);
        if (!gruppi.length) return;
        const motori = motoriDisponibili();
        const pref = prefLeggi();
        const prec = document.getElementById('modal-varianti-ai');
        if (prec) prec.remove();
        const modal = document.createElement('div');
        modal.id = 'modal-varianti-ai';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.92); z-index:22000; display:flex; align-items:center; justify-content:center; padding:16px; overflow-y:auto;';
        modal._gruppi = gruppi;
        const inp = 'width:100%; padding:8px 10px; border-radius:8px; background:rgba(var(--shade-rgb),0.3); border:1px solid var(--glass-border); color:var(--text-primary); font-size:0.9rem; font-family:inherit;';
        const motorePref = motori.some((m) => m.id === pref.motore) ? pref.motore : (motori[0] && motori[0].id);
        modal.innerHTML = `
        <div style="width:100%; max-width:520px; background:var(--modal-bg); border-radius:16px; border:1px solid var(--glass-border); padding:20px; max-height:92vh; overflow-y:auto;" role="dialog" aria-label="Genera varianti">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <h3 style="margin:0; color:var(--text-primary); font-size:1.05rem;"><i class="fa-solid fa-clone" style="color:var(--accent-color);"></i> Genera varianti</h3>
                <button class="btn btn-ghost" id="vai-x" style="padding:6px 10px;" aria-label="Chiudi"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <p style="margin:0 0 12px; font-size:0.82rem; color:var(--text-secondary);">Nuove immagini per ${esc(titoloGruppi(gruppi))}, con lo stesso nome${gruppi.some((g) => state.editingItems[g.indici[0]].soggetto) ? ', soggetto e azione' : ''}: si aggiungono all&rsquo;elenco come varianti.${gruppi.length > 1 ? ' Il numero vale per ogni carta.' : ''}</p>
            ${motori.length ? `
            <div id="vai-form">
                <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
                    <label style="flex:0 0 90px; font-size:0.78rem; color:var(--text-secondary);">Quante (1&ndash;12)
                        <input type="number" id="vai-n" min="1" max="12" value="${A.limitaN(pref.n || 3)}" style="${inp} margin-top:3px;"></label>
                    <label style="flex:1 1 180px; font-size:0.78rem; color:var(--text-secondary);">Generatore
                        <select id="vai-motore" style="${inp} margin-top:3px;">${motori.map((m) => `<option value="${m.id}"${m.id === motorePref ? ' selected' : ''}>${m.nome}</option>`).join('')}</select></label>
                </div>
                <label style="font-size:0.78rem; color:var(--text-secondary);">Modello</label>
                <div style="display:flex; gap:6px; align-items:center; margin:3px 0 4px;">
                    <select id="vai-modello" style="${inp} flex:1;"></select>
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                    <button class="btn btn-ghost" id="vai-veloce" style="padding:3px 9px; font-size:0.74rem;" title="Seleziona il modello consigliato per la velocità">Consigliato: veloce</button>
                    <button class="btn btn-ghost" id="vai-qualita" style="padding:3px 9px; font-size:0.74rem;" title="Seleziona il modello consigliato per la qualità">Consigliato: qualità</button>
                </div>
                <label id="vai-rif-riga" style="display:flex; align-items:flex-start; gap:6px; font-size:0.8rem; color:var(--text-primary); margin-bottom:10px; cursor:pointer;">
                    <input type="checkbox" id="vai-rif" style="width:16px; height:16px; margin-top:2px; accent-color:var(--accent-color);">
                    <span id="vai-rif-testo"></span></label>
                <label style="font-size:0.78rem; color:var(--text-secondary);">Come devono variare <span style="opacity:0.7;">(facoltativo)</span></label>
                <div id="vai-preset" style="display:flex; gap:6px; flex-wrap:wrap; margin:4px 0 6px;">
                    ${Object.keys(A.VARIAZIONI).map((k) => `<span class="tag-suggestion vai-p" data-p="${k}" role="button" tabindex="0" style="cursor:pointer;">${A.VARIAZIONI[k].etichetta}</span>`).join('')}
                </div>
                <input type="text" id="vai-testo" value="${esc(pref.testo || '')}" placeholder="oppure scrivi: es. persone di età diverse" style="${inp}">
                <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:10px; align-items:center;">
                    <label style="flex:1 1 160px; font-size:0.78rem; color:var(--text-secondary);">Stile
                        <select id="vai-stile" style="${inp} margin-top:3px;"><option value="">Come descritto</option>${(typeof POLL_STYLES !== 'undefined' ? POLL_STYLES : []).map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}</select></label>
                    ${typeof removeBackground === 'function' ? `<label style="display:flex; align-items:center; gap:6px; font-size:0.8rem; color:var(--text-primary); cursor:pointer;"><input type="checkbox" id="vai-scontorno" style="width:16px; height:16px; accent-color:var(--accent-color);"> Scontorna dopo</label>` : ''}
                </div>
                <p id="vai-stima" style="font-size:0.74rem; color:var(--text-secondary); margin:10px 0 0; min-height:1em;"></p>
            </div>` : `<p style="color:var(--warning-color); font-size:0.85rem;"><i class="fa-solid fa-triangle-exclamation"></i> Nessun generatore configurato: aggiungi l&rsquo;URL del Worker Cloudflare o una chiave NVIDIA/Gemini in Impostazioni.</p>`}
            <div id="vai-avanz" style="display:none; margin-top:12px;">
                <div style="display:flex; justify-content:space-between; font-size:0.85rem; color:var(--text-primary); margin-bottom:6px;"><span id="vai-avanz-testo">Generazione in corso...</span><span id="vai-avanz-n">0/0</span></div>
                <div style="width:100%; height:6px; background:rgba(var(--ink-rgb),0.1); border-radius:3px; overflow:hidden;"><div id="vai-barra" style="width:0%; height:100%; background:var(--accent-color); transition:width 0.3s;"></div></div>
                <div id="vai-log" style="max-height:150px; overflow-y:auto; margin-top:8px; font-size:0.8rem; color:var(--text-secondary);"></div>
            </div>
            <div style="display:flex; gap:8px; margin-top:14px;">
                ${motori.length ? `<button class="btn btn-primary" id="vai-avvia" style="flex:1; padding:12px;"><i class="fa-solid fa-wand-magic-sparkles"></i> Genera</button>` : ''}
                <button class="btn btn-ghost" id="vai-annulla" style="display:none; padding:12px;">Annulla</button>
                <button class="btn btn-ghost" id="vai-chiudi" style="padding:12px;">${motori.length ? 'Chiudi' : 'Ho capito'}</button>
            </div>
        </div>`;
        document.body.appendChild(modal);
        modal.querySelector('#vai-x').onclick = modal.querySelector('#vai-chiudi').onclick = chiudiFinestra;
        if (!motori.length) return;
        const $ = (id) => modal.querySelector('#' + id);
        let preset = pref.preset || '';
        const evidenzia = () => modal.querySelectorAll('.vai-p').forEach((e) => { const on = e.dataset.p === preset; e.style.outline = on ? '2px solid var(--accent-color)' : ''; e.setAttribute('aria-pressed', on ? 'true' : 'false'); });
        modal.querySelectorAll('.vai-p').forEach((e) => {
            const f = () => { preset = preset === e.dataset.p ? '' : e.dataset.p; evidenzia(); };
            e.onclick = f; e.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); f(); } };
        });
        evidenzia();
        const riempiModelli = () => {
            const motore = $('vai-motore').value;
            const lista = modelli();
            const cur = (pref.modelli && pref.modelli[motore] && lista.some((m) => m.id === pref.modelli[motore])) ? pref.modelli[motore] : modelloCorrente(motore);
            $('vai-modello').innerHTML = lista.map((m) => `<option value="${esc(m.id)}"${m.id === cur ? ' selected' : ''}>${esc(m.etichetta + (m.riferimento && !/riferimento/.test(m.etichetta) ? ' — accetta riferimento' : ''))}</option>`).join('');
            $('vai-veloce').style.display = lista.some((m) => m.ruolo === 'veloce') ? '' : 'none';
            $('vai-qualita').style.display = lista.some((m) => m.ruolo === 'qualita') ? '' : 'none';
            aggiorna();
        };
        const modelli = () => modelliDi($('vai-motore').value);
        const modelloScelto = () => modelli().find((m) => m.id === $('vai-modello').value) || modelli()[0];
        const aggiorna = () => {
            const m = modelloScelto();
            const n = A.limitaN($('vai-n').value) * gruppi.length;
            const conImg = gruppi.some((g) => g.conImmagine.length);
            const rif = $('vai-rif');
            if (m.riferimento && conImg) {
                rif.disabled = false;
                if (!rif.dataset.toccato) rif.checked = true;
                $('vai-rif-testo').textContent = 'Usa l’immagine della carta come riferimento (varianti più coerenti)';
            } else {
                rif.disabled = true; rif.checked = false;
                $('vai-rif-testo').textContent = m.riferimento
                    ? 'Nessuna immagine di partenza da usare come riferimento: genero dal testo.'
                    : 'Questo modello non accetta un’immagine di riferimento: uso lo stesso testo con semi diversi e la variazione indicata.';
            }
            let s = n + (n === 1 ? ' immagine' : ' immagini') + ' in totale';
            if (m.neuroni) s += ' · circa ' + (n * m.neuroni) + ' neuroni Cloudflare su 10.000 al giorno' + (rif.checked ? ' (più il riferimento in ingresso)' : '');
            if (n > 12) s += ' · ci vorrà un po’: puoi annullare, le immagini già pronte restano';
            $('vai-stima').textContent = s;
        };
        $('vai-motore').onchange = riempiModelli;
        $('vai-modello').onchange = aggiorna;
        $('vai-n').oninput = aggiorna;
        $('vai-rif').onchange = () => { $('vai-rif').dataset.toccato = '1'; aggiorna(); };
        $('vai-veloce').onclick = () => { const m = modelli().find((x) => x.ruolo === 'veloce'); if (m) { $('vai-modello').value = m.id; aggiorna(); } };
        $('vai-qualita').onclick = () => { const m = modelli().find((x) => x.ruolo === 'qualita'); if (m) { $('vai-modello').value = m.id; aggiorna(); } };
        $('vai-avvia').onclick = () => avvia(modal, () => preset);
        riempiModelli();
    };

    // scorciatoie usate dall'editor
    window.variantiAIRiga = (idx) => window.apriVariantiAI([[idx]]);

    function chiudiFinestra() {
        if (_corsa && _corsa.attiva) _corsa.annulla = true;
        const m = document.getElementById('modal-varianti-ai');
        if (m) m.remove();
    }

    // riferimento: l'immagine della carta, ridotta (meno neuroni in ingresso) e senza trasparenza, come JPEG base64
    function ridimensiona(dataUrl, max) {
        return new Promise((res) => {
            const im = new Image();
            im.onload = () => {
                const k = Math.min(1, max / Math.max(im.width || 1, im.height || 1));
                const w = Math.max(1, Math.round((im.width || max) * k)), h = Math.max(1, Math.round((im.height || max) * k));
                const c = document.createElement('canvas'); c.width = w; c.height = h;
                const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
                try { res(c.toDataURL('image/jpeg', 0.9)); } catch (e) { res(null); }
            };
            im.onerror = () => res(null);
            im.src = dataUrl;
        });
    }

    async function avvia(modal, leggiPreset) {
        const $ = (id) => modal.querySelector('#' + id);
        const gruppi = modal._gruppi;
        const items = state.editingItems;
        const motore = $('vai-motore').value;
        const modello = $('vai-modello').value;
        const n = A.limitaN($('vai-n').value);
        const preset = leggiPreset();
        const testoLibero = $('vai-testo').value.trim();
        const stile = $('vai-stile').value || null;
        const usaRif = !$('vai-rif').disabled && $('vai-rif').checked;
        const scontorno = !!($('vai-scontorno') && $('vai-scontorno').checked);
        const v = varianteInModifica();
        const pausa = motore === 'nvidia' ? 1800 : 800;
        const modelli = modelliDi(motore);
        const prefs = prefLeggi();
        prefs.motore = motore; prefs.n = n; prefs.preset = preset; prefs.testo = testoLibero;
        prefs.modelli = Object.assign({}, prefs.modelli, { [motore]: modello });
        prefScrivi(prefs);

        const basi = gruppi.map((g) => A.testoCarta(items[g.indici[0]]));
        if (basi.some((b) => !b)) { alert('Una delle carte non ha etichetta né azione: scrivila prima di generare varianti.'); return; }

        $('vai-form').style.display = 'none';
        $('vai-avvia').style.display = 'none';
        $('vai-avanz').style.display = 'block';
        $('vai-annulla').style.display = '';
        const avanzTesto = $('vai-avanz-testo'), avanzN = $('vai-avanz-n'), barra = $('vai-barra'), log = $('vai-log');
        const riga = (colore, icona, testo) => { const d = document.createElement('div'); d.style.color = colore; d.innerHTML = `<i class="fa-solid ${icona}"></i> `; d.appendChild(document.createTextNode(testo)); log.appendChild(d); log.scrollTop = log.scrollHeight; };

        const corsa = _corsa = { annulla: false, attiva: true };
        $('vai-annulla').onclick = () => { corsa.annulla = true; $('vai-annulla').disabled = true; avanzTesto.textContent = 'Annullo dopo l’immagine in corso...'; };

        try {
            // traduzione in inglese (se c'è un motore testo) di descrizioni e variazione, una volta sola
            avanzTesto.textContent = 'Preparo le descrizioni...';
            let trad = {};
            try { trad = (typeof translateLabelsForImageGen === 'function') ? await translateLabelsForImageGen(basi.concat(testoLibero ? [testoLibero] : [])) : {}; } catch (e) { trad = {}; }
            const inglese = (t) => trad[t] || t;

            const compiti = A.pianifica(gruppi, n);
            const cacheRif = {};
            const riferimento = async (idx) => {
                if (idx == null) return null;
                if (!(idx in cacheRif)) cacheRif[idx] = await ridimensiona((typeof getItemVariantUrl === 'function' ? getItemVariantUrl(items[idx], v) : items[idx].url), 512);
                return cacheRif[idx];
            };
            const stili = (typeof POLL_STYLES !== 'undefined' ? POLL_STYLES : []);
            let avvisoRif = '';

            const esito = await A.eseguiVarianti({
                compiti,
                annullato: () => corsa.annulla,
                pausaMs: pausa,
                suProgresso: (p) => {
                    avanzN.textContent = (p.fase === 'ok' ? p.i + 1 : p.i) + '/' + p.di;
                    barra.style.width = ((p.fase === 'inizio' ? p.i : p.i + 1) / p.di * 100) + '%';
                    if (p.fase === 'inizio') avanzTesto.textContent = 'Variante ' + (p.i + 1) + ' di ' + p.di + ' — ' + basi[p.compito.gruppo] + '...';
                    if (p.fase === 'ok') riga('var(--success-color)', 'fa-check', basi[p.compito.gruppo] + ': variante ' + (p.compito.k + 1));
                    if (p.fase === 'errore') riga('var(--danger-color)', 'fa-xmark', basi[p.compito.gruppo] + ': ' + ((p.errore && p.errore.message) || 'errore'));
                },
                genera: async (c) => {
                    let testo = inglese(basi[c.gruppo]);
                    const varia = A.testoVariazione(preset, testoLibero ? inglese(testoLibero) : '', c.k);
                    let rif = null;
                    if (usaRif) rif = await riferimento(c.rif);
                    if (rif) testo = 'the same subject, same character design and same visual style as the reference image: ' + testo;
                    if (varia) testo += ', ' + varia;
                    // «stile diverso»: ogni variante ha il suo stile (se non ne è stato scelto uno fisso)
                    let idStile = stile;
                    if (!idStile && preset === 'stile' && stili.length) idStile = stili[c.k % stili.length].id;
                    if (motore === 'cloudflare') {
                        const r = await generateCloudflareImageEx(testo, idStile, { model: modello, riferimenti: rif ? [rif] : [] });
                        if (r.avviso && !avvisoRif) { avvisoRif = r.avviso; riga('var(--warning-color)', 'fa-triangle-exclamation', r.avviso); }
                        return r.dataUrl;
                    }
                    if (motore === 'nvidia') return generateNvidiaImage(testo, idStile, { model: modello });
                    return generateGeminiImage(testo, idStile);
                },
                salva: async (dataUrl, c) => {
                    const origine = items[c.base];
                    const nuovo = { label: origine.label || '', url: null, hidden: false };
                    if (origine.azione) nuovo.azione = origine.azione;
                    if (origine.soggetto) nuovo.soggetto = origine.soggetto;
                    const compressa = await compressDataUrl(dataUrl, getEditingImageQuality());
                    setItemVariantUrl(nuovo, v, compressa);
                    if (scontorno && typeof removeBackground === 'function') {
                        try {
                            const tol = typeof getScontornoTolerance === 'function' ? getScontornoTolerance() : undefined;
                            const m = await removeBackground(compressa, tol);
                            if (m && typeof setItemVariantMasked === 'function') setItemVariantMasked(nuovo, v, m);
                        } catch (e) { riga('var(--warning-color)', 'fa-triangle-exclamation', 'Scontorno non riuscito: l’immagine resta com’è.'); }
                    }
                    state.editingItems.push(nuovo);
                    renderEditorList();
                }
            });

            barra.style.width = '100%';
            avanzN.textContent = esito.riuscite + '/' + esito.richieste;
            let msg = esito.riuscite + (esito.riuscite === 1 ? ' variante aggiunta' : ' varianti aggiunte') + ' su ' + esito.richieste + '.';
            if (esito.interrotta === 'quota' || esito.interrotta === 'chiave' || esito.interrotta === 'modello' || esito.interrotta === 'limite' || esito.interrotta === 'errori') msg += ' ' + esito.messaggio;
            if (esito.interrotta === 'annullata') msg += ' Annullato.';
            if (esito.errori.length && !esito.interrotta) msg += ' ' + esito.errori.length + (esito.errori.length === 1 ? ' non riuscita.' : ' non riuscite.');
            avanzTesto.textContent = msg;
            if (esito.interrotta && esito.interrotta !== 'annullata') riga('var(--warning-color)', 'fa-hand', 'Mi fermo qui: le varianti già pronte restano nell’elenco.');
        } catch (e) {
            riga('var(--danger-color)', 'fa-xmark', (e && e.message) || String(e));
            avanzTesto.textContent = 'Errore: ' + ((e && e.message) || e);
        } finally {
            corsa.attiva = false;
            const a = modal.querySelector('#vai-annulla'); if (a) a.style.display = 'none';
            const c = modal.querySelector('#vai-chiudi'); if (c) c.textContent = 'Fatto';
        }
    }
})();
