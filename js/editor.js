// === SET EDITOR ===

window.editSet = async (id) => {
    const set = state.savedSets.find(s => s.id === id);
    if (!set) return;
    state.editingSetId = id;
    state.activeEditorIndex = null;
    document.getElementById('edit-set-name').setCustomValidity('');
    document.getElementById('ed-cerca').value = '';
    document.getElementById('ed-filtro').value = 'tutte';
    document.getElementById('ed-impostazioni').open = false;
    document.getElementById('ed-strumenti').open = false;
    document.getElementById('bulk-add-textarea').value = '';
    document.getElementById('bulk-add-panel').classList.add('hidden');
    document.getElementById('ed-bulk-toggle').setAttribute('aria-expanded', 'false');
    document.getElementById('ed-feedback').textContent = '';
    state.editingItems = JSON.parse(JSON.stringify(set.items));
    state._soggPanel = false; state._soggSel = {}; state._soggTesto = ''; state._azioneTesto = '';
    state._editingHadSoggetti = set.items.some(i => (i.soggetto || '').trim());
    state._editingVariantNames = set.variantNames ? [...set.variantNames] : [];
    state._editingVariant = 0; // Always start editing the base variant
    state._editingCoverImage = set.coverImage || null;
    state._coverPasteActive = false;
    document.getElementById('edit-set-name').value = set.name;

    // Mode checkboxes
    // le modalità derivate (intensive tact) valgono da sole per i set con il tact: non si spuntano
    const _derivate = (window.TiceGioco && TiceGioco.DERIVATE) || {};
    document.getElementById('edit-modes-container').innerHTML = Object.keys(MODES_CONFIG).filter(k => !_derivate[k] && !LEGACY_MODES[k]).map(k => {
        const isChecked = set.modes ? normalizzaModi(set.modes).includes(k) : true;
        return `<button type="button" class="mode-check ${isChecked ? 'selected' : ''}" data-mode="${k}" aria-pressed="${isChecked}" onclick="toggleEditMode(this)">
            <i aria-hidden="true" class="fa-solid ${isChecked ? 'fa-check-square' : 'fa-square'}"></i> ${MODES_CONFIG[k]}
        </button>`;
    }).join('');

    state._editorChiCosa = TiceAzioni.haCarteSeparate(state.editingItems)
        || (!state.editingItems.length && normalizzaModi(set.modes || []).includes('chi_cosa'));
    state._editorCarteStandardCF = false;
    if (state._editorCaricamentoCF) document.getElementById('ed-salva').disabled = false;
    state._editorCaricamentoCF = null;
    aggiornaGiochiDelSet();

    // Category editor
    populateEditorCategory(set.category || 'Personale');

    // Tag editor
    renderTagEditor(set.tags || []);

    // Image quality - load from set or pick smart default based on modes
    state._editingImageQuality = set.imageQuality || guessDefaultImageQuality(set.modes || []);
    renderImageQualitySelector();

    renderVariantEditor();
    renderEditorCover();
    renderEditorList();
    document.getElementById('modal-library').classList.remove('open');
    const editor = document.getElementById('modal-editor');
    editor.classList.add('open');
    editor.querySelector('.modal-body').scrollTop = 0;
};

window.toggleEditMode = (el) => {
    el.setAttribute('aria-pressed', el.classList.toggle('selected'));
    const i = el.querySelector('i');
    i.className = el.classList.contains('selected') ? 'fa-solid fa-check-square' : 'fa-solid fa-square';
    if (el.dataset.mode === 'chi_cosa') {
        state._editorChiCosa = el.classList.contains('selected') || TiceAzioni.haCarteSeparate(state.editingItems);
        renderEditorList();
    }
    aggiornaGiochiDelSet();
};

function aggiornaGiochiDelSet() {
    const scelti = [...document.querySelectorAll('#edit-modes-container .mode-check.selected')];
    document.getElementById('ed-giochi-stato').textContent = scelti.length === 1
        ? '· ' + scelti[0].textContent.trim()
        : scelti.length ? '· ' + scelti.length + ' giochi' : '· Nessun gioco associato';
}

function chiudiAnteprimaCF() {
    const anteprima = document.getElementById('ed-cf-anteprima');
    anteprima.hidden = true;
    anteprima.replaceChildren();
    const prova = document.getElementById('ed-cf-prova');
    prova.setAttribute('aria-expanded', 'false');
    prova.textContent = 'Prova le carte';
}

function aggiornaStatoEditorCF() {
    const pool = TiceAzioni.raccolte(state.editingItems);
    const mancanti = TiceAzioni.RUOLI.filter(ruolo => !pool[ruolo].length);
    const stato = document.getElementById('ed-cf-stato');
    stato.textContent = mancanti.length
        ? 'Per giocare aggiungi almeno una carta con nome e immagine in ogni raccolta.'
        : 'Pronto per giocare';
    stato.classList.toggle('ed-cf-pronto', !mancanti.length);
    document.getElementById('ed-cf-prova').disabled = !!mancanti.length;
    for (const ruolo of TiceAzioni.RUOLI) {
        const conteggio = document.getElementById('ed-cf-conteggio-' + ruolo);
        if (conteggio) conteggio.textContent = pool[ruolo].length + ' pronte';
    }
}

function renderEditorChiCosa() {
    const dedicato = state._editorChiCosa;
    const standard = !dedicato || state._editorCarteStandardCF;
    document.getElementById('ed-chi-cosa').hidden = !dedicato;
    document.getElementById('ed-carte-standard').hidden = !standard;
    document.getElementById('ed-cf-imposta').hidden = dedicato || !document.querySelector('#edit-modes-container [data-mode="chi_cosa"].selected');
    document.getElementById('ed-carte-testa').classList.toggle('hidden', !standard);
    document.getElementById('ed-strumenti').classList.toggle('hidden', !standard);
    if (!dedicato) return;

    const container = document.getElementById('ed-cf-raccolte');
    const aperte = new Set([...container.querySelectorAll('details[open]')].map(el => el.id));
    chiudiAnteprimaCF();
    const ciSonoAltre = state.editingItems.some(i => !TiceAzioni.RUOLI.includes(i.ruoloChiFaCosa));
    const altreBtn = document.getElementById('ed-cf-altre');
    altreBtn.hidden = !standard && !state.editingItems.length;
    altreBtn.setAttribute('aria-expanded', String(standard));
    altreBtn.textContent = standard ? 'Chiudi vista completa' : 'Apri vista completa delle carte';
    document.getElementById('ed-cf-precedenti').textContent = ciSonoAltre
        ? 'Le carte senza raccolta restano nella vista completa, anche per gli altri giochi associati. Chi fa cosa usa le due raccolte appena contengono delle carte.'
        : '';

    container.innerHTML = TiceAzioni.RUOLI.map(ruolo => {
        const soggetto = ruolo === 'soggetto';
        const titolo = soggetto ? 'Soggetti' : 'Azioni e complementi';
        const carte = state.editingItems.map((item, idx) =>
            item.ruoloChiFaCosa === ruolo ? cartaEditorCF(item, idx, soggetto, aperte) : '').join('');
        return `<section class="ed-cf-pool" aria-labelledby="ed-cf-${ruolo}">
            <div class="ed-cf-pool-testa">
                <h4 id="ed-cf-${ruolo}">${titolo}</h4>
                <span class="ed-nota" id="ed-cf-conteggio-${ruolo}"></span>
            </div>
            <p class="ed-nota">${soggetto ? 'Chi? Es. la nonna, il gatto.' : 'Che cosa fa? Es. beve, legge un libro.'}</p>
            <div class="ed-azioni">
                <button type="button" class="btn btn-primary" onclick="this.nextElementSibling.click()">Carica carte</button>
                <input type="file" class="hidden" multiple accept="image/*" onchange="caricaImmaginiCF(this, '${ruolo}')">
                <button type="button" class="btn btn-ghost" onclick="aggiungiCartaCF('${ruolo}')">Aggiungi carta</button>
            </div>
            <div class="ed-cf-lista">${carte || '<p class="ed-nota">Carica una o più immagini. Ogni file crea una carta.</p>'}</div>
        </section>`;
    }).join('');
    aggiornaStatoEditorCF();
}

function cartaEditorCF(item, idx, soggetto, aperte) {
    const varianti = Array.isArray(item.variantiChiFaCosa) ? item.variantiChiFaCosa : [];
    const dettagli = 'ed-cf-varianti-' + idx;
    const nome = escapeHtml(item.label || 'carta senza nome');
    return `<article class="ed-cf-carta">
        <div class="ed-cf-riga">
            <button type="button" class="ed-cf-foto" aria-label="${item.url ? 'Sostituisci' : 'Carica'} immagine: ${nome}" onclick="this.nextElementSibling.click()">
                ${item.url ? `<img src="${escapeHtml(item.url)}" alt="" loading="lazy">` : '<i class="fa-solid fa-image" aria-hidden="true"></i> Carica'}
            </button>
            <input type="file" class="hidden" accept="image/*" onchange="caricaImmaginiCF(this, null, ${idx}, false)">
            <label class="ed-campo">Nome della carta
                <input id="ed-cf-nome-${idx}" type="text" value="${escapeHtml(item.label || '')}" placeholder="${soggetto ? 'Es. la nonna' : 'Es. beve'}"
                    oninput="rinominaCartaCF(${idx}, this.value)">
            </label>
        </div>
        <details id="${dettagli}" ${aperte.has(dettagli) ? 'open' : ''}>
            <summary>Varianti della carta (${varianti.length})</summary>
            ${varianti.length ? `<ul class="ed-cf-varianti">${varianti.map((url, i) => `<li>
                <img src="${escapeHtml(url)}" alt="Variante ${i + 1}" loading="lazy">
                <button type="button" class="btn btn-ghost" onclick="rimuoviVarianteCF(${idx}, ${i})" aria-label="Rimuovi variante ${i + 1}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
            </li>`).join('')}</ul>` : '<p class="ed-nota">Aggiungi altre immagini dello stesso soggetto o della stessa azione.</p>'}
            <button type="button" class="btn btn-ghost" onclick="this.nextElementSibling.click()">Carica varianti</button>
            <input type="file" class="hidden" multiple accept="image/*" onchange="caricaImmaginiCF(this, null, ${idx}, true)">
        </details>
        <details class="ed-cf-altre-azioni">
            <summary>Gestisci carta</summary>
            <div class="ed-azioni">
                <button type="button" class="btn btn-ghost" onclick="spostaCartaCF(${idx})">Sposta in ${soggetto ? 'Azioni e complementi' : 'Soggetti'}</button>
                <button type="button" class="btn btn-ghost" onclick="toggleItemVisibility(${idx})">${item.hidden ? 'Mostra in gioco' : 'Nascondi in gioco'}</button>
                <button type="button" class="btn btn-ghost ed-elimina" onclick="removeEditorCard(${idx})">Elimina carta</button>
            </div>
        </details>
        ${item.hidden ? '<p class="ed-nota">Nascosta in gioco</p>' : ''}
    </article>`;
}

window.impostaRaccolteCF = () => {
    state._editorChiCosa = true;
    state._editorCarteStandardCF = false;
    state.activeEditorIndex = null;
    renderEditorList();
    document.querySelector('#ed-cf-raccolte button').focus();
};

window.toggleCarteStandardCF = () => {
    state._editorCarteStandardCF = !state._editorCarteStandardCF;
    state.activeEditorIndex = null;
    renderEditorList();
};

window.aggiungiCartaCF = ruolo => {
    const idx = state.editingItems.push({ label: '', url: null, ruoloChiFaCosa: ruolo }) - 1;
    renderEditorList();
    document.getElementById('ed-cf-nome-' + idx).focus();
};

window.rinominaCartaCF = (idx, nome) => {
    state.editingItems[idx].label = nome;
    chiudiAnteprimaCF();
    aggiornaStatoEditorCF();
};

window.spostaCartaCF = idx => {
    const item = state.editingItems[idx];
    item.ruoloChiFaCosa = item.ruoloChiFaCosa === 'soggetto' ? 'azione' : 'soggetto';
    renderEditorList();
    document.getElementById('ed-cf-nome-' + idx).focus();
};

window.rimuoviVarianteCF = (idx, variante) => {
    state.editingItems[idx].variantiChiFaCosa.splice(variante, 1);
    renderEditorList();
    document.querySelector('#ed-cf-varianti-' + idx + ' summary').focus();
};

window.caricaImmaginiCF = async (input, ruolo, idx, varianti) => {
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length || state._editorCaricamentoCF) return;
    const carte = state.editingItems;
    const carta = carte[idx];
    if (!carta && !TiceAzioni.RUOLI.includes(ruolo)) return;
    const preset = getEditingImageQuality();
    const salva = document.getElementById('ed-salva');
    const feedback = document.getElementById('ed-feedback');
    const attiva = () => state.editingItems === carte && document.getElementById('modal-editor').classList.contains('open');
    state._editorCaricamentoCF = carte;
    salva.disabled = true;
    feedback.textContent = 'Caricamento delle immagini…';
    let caricate = 0;
    try {
        for (const file of files) {
            try {
                const contenuto = await new Promise((resolve, reject) => {
                    const lettore = new FileReader();
                    lettore.onload = () => resolve(lettore.result);
                    lettore.onerror = reject;
                    lettore.readAsDataURL(file);
                });
                const url = await compressDataUrl(contenuto, preset);
                if (!attiva()) return;
                if (carta && !carte.includes(carta)) break;
                const nome = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ').trim() || 'Carta';
                if (!carta) {
                carte.push({ label: nome, url, ruoloChiFaCosa: ruolo });
                } else if (varianti) {
                    (carta.variantiChiFaCosa ||= []).push(url);
                } else {
                    carta.url = url;
                    delete carta.maskedUrl;
                    if (!String(carta.label || '').trim()) carta.label = nome;
                }
                caricate++;
            } catch (errore) {
                console.error('Lettura immagine:', errore);
            }
        }
        if (attiva()) {
            renderEditorList();
            feedback.textContent = caricate === files.length
                ? (caricate === 1 ? 'Immagine caricata.' : caricate + ' immagini caricate.')
                : caricate + ' immagini caricate su ' + files.length + '. Riprova con i file mancanti.';
        }
    } finally {
        if (state._editorCaricamentoCF === carte) {
            state._editorCaricamentoCF = null;
            salva.disabled = false;
        }
    }
};

window.apriAnteprimaCF = () => {
    const anteprima = document.getElementById('ed-cf-anteprima');
    if (!anteprima.hidden) { chiudiAnteprimaCF(); return; }
    const pool = TiceAzioni.raccolte(state.editingItems);
    if (!pool.soggetto.length || !pool.azione.length) return;
    anteprima.hidden = false;
    const prova = document.getElementById('ed-cf-prova');
    prova.setAttribute('aria-expanded', 'true');
    prova.textContent = 'Chiudi prova';
    let turno = turnoCoppiaCF(pool, null, null, 1);
    montaCoppiaCF(anteprima, pool, turno, ruolo => {
        turno = turnoCoppiaCF(pool, turno, ruolo, turno.n + 1);
        aggiornaCoppiaCF(anteprima, pool, turno);
    }, true);
    anteprima.querySelector('button:not(:disabled)')?.focus();
};

// --- TAG EDITOR ---
let editingTags = [];

function renderTagEditor(tags) {
    editingTags = [...(tags || [])].map(t => t.toLowerCase().trim());
    const container = document.getElementById('edit-tags-container');
    if (!container) return;

    const tagImgs = getAllTagImages();
    const chipsHtml = editingTags.map((tag, i) =>
        `<span class="tag-chip" style="display:inline-flex; align-items:center; gap:4px;">
            ${tagImgs[tag.toLowerCase().trim()] ? `<img src="${tagImgs[tag.toLowerCase().trim()]}" style="width:18px; height:18px; object-fit:cover; border-radius:3px;">` : ''}
            ${tag}
            <span onclick="uploadTagImage('${tag}')" title="Immagine tag" style="cursor:pointer; opacity:0.6; font-size:0.8em;"><i class="fa-solid fa-camera"></i></span>
            <span class="remove-tag" onclick="removeEditTag(${i})"><i class="fa-solid fa-xmark"></i></span>
        </span>`
    ).join('');

    const suggestionsHtml = state.allTags
        .filter(t => !editingTags.includes(t))
        .slice(0, 10)
        .map(t => `<span class="tag-suggestion" onclick="addEditTag('${t}')">${t}</span>`)
        .join('');

    container.innerHTML = `
        <div class="tag-input-wrapper">
            ${chipsHtml}
            <input type="text" id="tag-input" placeholder="Aggiungi tag..."
                onkeydown="handleTagKeydown(event)"
                style="border:none; background:transparent; color:var(--text-primary); padding:4px; font-size:0.85rem; flex:1; min-width:100px;">
        </div>
        ${suggestionsHtml ? `<div class="tag-suggestions">${suggestionsHtml}</div>` : ''}
    `;
}

window.handleTagKeydown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        const input = document.getElementById('tag-input');
        const value = input.value.trim().toLowerCase().replace(',', '');
        if (value && !editingTags.includes(value)) {
            addEditTag(value);
        }
    }
};

window.addEditTag = (tag) => {
    tag = tag.trim().toLowerCase();
    if (tag && !editingTags.includes(tag)) {
        editingTags.push(tag);
        renderTagEditor(editingTags);
    }
};

window.removeEditTag = (index) => {
    editingTags.splice(index, 1);
    renderTagEditor(editingTags);
};

window.uploadTagImage = (tag) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    input.onchange = (e) => {
        if (e.target.files[0]) {
            // Compress image before saving (tag images display small)
            compressImage(e.target.files[0], 128, 0.7, (compressedDataUrl) => {
                setTagImage(tag, compressedDataUrl);
                renderTagEditor(editingTags);
            });
        }
    };
    document.body.appendChild(input);
    input.click();
    setTimeout(() => document.body.removeChild(input), 1000);
};

// Compress image to maxSize px and quality (0-1)
function compressImage(file, maxSize, quality, callback) {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (w > h) { if (w > maxSize) { h = Math.round(h * maxSize / w); w = maxSize; } }
        else { if (h > maxSize) { w = Math.round(w * maxSize / h); h = maxSize; } }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        callback(canvas.toDataURL('image/webp', quality));
    };
    img.onerror = () => {
        URL.revokeObjectURL(url);
        // Fallback: use FileReader
        const reader = new FileReader();
        reader.onload = (ev) => callback(ev.target.result);
        reader.readAsDataURL(file);
    };
    img.src = url;
}

// --- IMAGE QUALITY PRESETS ---
const IMAGE_QUALITY_PRESETS = {
    alta:   { maxSize: 1200, quality: 0.85, label: 'Alta (1200px)',  desc: 'Per Cerca-Trova e dettagli' },
    media:  { maxSize: 600,  quality: 0.80, label: 'Media (600px)',  desc: 'Standard per naming/tact' },
    bassa:  { maxSize: 400,  quality: 0.70, label: 'Bassa (400px)',  desc: 'Minimo ingombro' },
    originale: { maxSize: 0, quality: 0,    label: 'Originale',      desc: 'Nessuna compressione' }
};
window.IMAGE_QUALITY_PRESETS = IMAGE_QUALITY_PRESETS;

// Default quality per mode
const MODE_DEFAULT_QUALITY = {
    search_find: 'alta',
    intraverbal_scenari: 'alta'
};

function getEditingImageQuality() {
    return state._editingImageQuality || 'media';
}
window.getEditingImageQuality = getEditingImageQuality;

function guessDefaultImageQuality(modes) {
    for (const m of modes) {
        if (MODE_DEFAULT_QUALITY[m]) return MODE_DEFAULT_QUALITY[m];
    }
    return 'media';
}

function renderImageQualitySelector() {
    const container = document.getElementById('edit-image-quality-container');
    if (!container) return;
    const current = getEditingImageQuality();
    container.innerHTML = Object.entries(IMAGE_QUALITY_PRESETS).map(([key, cfg]) => {
        const sel = key === current;
        return `<div class="mode-check ${sel ? 'selected' : ''}" data-quality="${key}" onclick="selectImageQuality('${key}')" title="${cfg.desc}" style="cursor:pointer;">
            <i class="fa-solid ${sel ? 'fa-check-square' : 'fa-square'}"></i> ${cfg.label}
        </div>`;
    }).join('');
}

window.selectImageQuality = (key) => {
    state._editingImageQuality = key;
    renderImageQualitySelector();
};

// Compress/resize a dataUrl string using current quality preset.
// Returns a Promise<string> with the processed dataUrl.
function compressDataUrl(dataUrl, preset) {
    if (!preset || preset === 'originale') return Promise.resolve(dataUrl);
    const cfg = IMAGE_QUALITY_PRESETS[preset];
    if (!cfg || cfg.maxSize === 0) return Promise.resolve(dataUrl);

    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            let w = img.width, h = img.height;
            // Only resize if larger than max
            if (w <= cfg.maxSize && h <= cfg.maxSize) {
                // Still convert to WebP for size savings
                const canvas = document.createElement('canvas');
                canvas.width = w; canvas.height = h;
                canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/webp', cfg.quality));
                return;
            }
            if (w > h) { h = Math.round(h * cfg.maxSize / w); w = cfg.maxSize; }
            else { w = Math.round(w * cfg.maxSize / h); h = cfg.maxSize; }
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/webp', cfg.quality));
        };
        img.onerror = () => resolve(dataUrl); // fallback: keep original
        img.src = dataUrl;
    });
}
window.compressDataUrl = compressDataUrl;

// --- SAVE EDITOR ---
window.saveEditorChanges = async () => {
    const salva = document.getElementById('ed-salva');
    if (salva.disabled) return;
    const nome = document.getElementById('edit-set-name');
    if (!nome.value.trim()) {
        nome.setCustomValidity('Scrivi il nome del set.');
        nome.reportValidity();
        nome.focus();
        nome.addEventListener('input', () => nome.setCustomValidity(''), { once: true });
        return;
    }
    const modes = [...document.querySelectorAll('#edit-modes-container .mode-check.selected')].map(el => el.dataset.mode);
    salva.disabled = true;
    try {
        const all = await DB.getAllSets();
        const s = all.find(x => x.id === state.editingSetId);
        if (!s) {
            document.getElementById('ed-feedback').textContent = 'Il set non è più in archivio.';
            return;
        }
        s.name = nome.value.trim();
        const categoria = document.getElementById('edit-set-category').value;
        s.category = categoria === '__new__'
            ? document.getElementById('edit-set-category-custom').value.trim() || 'Personale'
            : categoria;
        s.items = state.editingItems.map(item => {
            const copia = { ...item };
            const soggetto = String(copia.soggetto || '').replace(/\s+/g, ' ').trim();
            if (soggetto) copia.soggetto = soggetto; else delete copia.soggetto;
            return copia;
        });
        if (!state._editingHadSoggetti && s.items.some(i => i.soggetto) && !modes.includes('chi_cosa')) {
            modes.push('chi_cosa');
        }
        s.modes = modes;
        s.tags = [...editingTags];
        s.imageQuality = state._editingImageQuality || 'media';
        if (state._editingCoverImage) s.coverImage = state._editingCoverImage;
        else delete s.coverImage;
        if (state._editingVariantNames?.length) s.variantNames = [...state._editingVariantNames];
        else delete s.variantNames;
        await DB.saveSet(s);
        if (state.activeSetId === s.id) {
            state.items = JSON.parse(JSON.stringify(s.items));
            if (typeof _updateVariantSelector === 'function') _updateVariantSelector();
        }
        await reloadLibrary();
        closeEditor();
    } catch (e) {
        console.error('Salvataggio del set:', e);
        document.getElementById('ed-feedback').textContent = 'Salvataggio non riuscito. Le modifiche sono ancora qui: riprova.';
    } finally {
        salva.disabled = false;
    }
};

// --- RENDER EDITOR LIST ---
// Delete an item keeping the active-item pointer consistent (a stale index
// would silently attach the next pasted image to the wrong item).
window.deleteEditorItem = (idx) => {
    state.editingItems.splice(idx, 1);
    state._soggSel = {}; // gli indici sono cambiati

    if (state.activeEditorIndex != null) {
        if (state.activeEditorIndex === idx) state.activeEditorIndex = null;
        else if (state.activeEditorIndex > idx) state.activeEditorIndex--;
    }
    renderEditorList();
};

function renderEditorList() {
    const container = document.getElementById('editor-list');
    if (!container) return;
    renderEditorChiCosa();
    if (state._editorChiCosa && !state._editorCarteStandardCF) return;

    const totalItems = state.editingItems.length;
    const activeItems = state.editingItems.filter(i => !i.hidden).length;
    const editVariant = state._editingVariant || 0;
    // Counters refer to the variant being edited: a variant is an independent
    // picture set, so "missing image" / "cut out" must be judged on ITS images.
    const visible = state.editingItems.filter(i => !i.hidden);
    // NB: getItemVariantUrl() falls back to the base picture, so it can never be
    // used to count coverage — it would report a variant as complete while the
    // modes silently play the base images. Ask for the variant's OWN picture.
    const withImg = visible.filter(i => hasOwnVariantImage(i, editVariant)).length;
    const withMask = visible.filter(i => hasOwnVariantImage(i, editVariant) && getItemVariantMasked(i, editVariant)).length;
    const missingInVariant = visible.length - withImg;
    const vName = editVariant > 0
        ? ((state._editingVariantNames || [])[editVariant - 1] || ('Variante ' + editVariant))
        : 'Base';

    const counterHtml = `
        <div class="ed-riepilogo">
            <span><strong>${activeItems}</strong> di ${totalItems} carte visibili in gioco</span>
            <span>${escapeHtml(vName)} · ${withImg} con immagine${withMask ? ' · ' + withMask + ' scontornate' : ''}</span>
        </div>
        ${editVariant > 0 && missingInVariant > 0 ? `
            <p class="ed-nota">${missingInVariant} carte senza immagine propria in questa variante useranno l’immagine base.</p>
        ` : ''}
    `;
    const soggettoHtml = soggettiEditorHtml();
    const rigaHtml = (item, idx) => {
        const isSelected = state.activeEditorIndex === idx;

        const hasAudio = item.audio ? '<i class="fa-solid fa-volume-high" style="color:var(--success-color); font-size:0.6rem;"></i>' : '';
        const hasZoom = item.zoomArea ? '<i class="fa-solid fa-crop" style="color:var(--warning-color); font-size:0.6rem;"></i>' : '';
        const hasSeq = item.seqNumber ? `<i class="fa-solid fa-arrow-down-1-9" style="color:var(--accent-color); font-size:0.6rem;" title="Seq: ${item.seqNumber}"></i>` : '';
        const hasFront = item.frontMaskUrl ? '<i class="fa-solid fa-box-open" style="color:#f59e0b; font-size:0.6rem;" title="Contenitore (maschera davanti)"></i>' : '';

        // Resolve display URL based on active editing variant
        let displayUrl = getItemVariantUrl(item, editVariant);
        const hasVariantImg = hasOwnVariantImage(item, editVariant);
        // The thumbnail falls back to the base picture so the row is never empty —
        // say so out loud, otherwise a borrowed image reads as a real one.
        const borrowedBadge = editVariant > 0 && !hasVariantImg
            ? `<span title="Nessuna immagine per questa variante: in attivit&agrave; verr&agrave; usata quella base"
                     style="position:absolute; left:2px; top:2px; font-size:0.5rem; font-weight:700; letter-spacing:0.3px;
                            background:var(--warning-color); color:#000; padding:1px 4px; border-radius:4px;">BASE</span>`
            : '';
        // When "show cut-outs" is on, preview the masked (scontornata) version so
        // the AI/bulk results are visible. Checkerboard makes transparency obvious.
        const itemMasked = getItemVariantMasked(item, editVariant);
        const showMasked = state._editorShowMasked && itemMasked;
        if (showMasked) displayUrl = itemMasked;
        const thumbBg = showMasked ? 'background:repeating-conic-gradient(#777 0% 25%, #555 0% 50%) 50%/12px 12px;' : '';

        const carta = escapeHtml(item.label || ('Carta ' + (idx + 1)));
        return `
        <article class="editor-item${isSelected ? ' ed-attiva' : ''}" id="ed-row-${idx}" data-ed-index="${idx}">
            <button type="button" class="editor-thumb" onclick="triggerItemUpload(${idx})"
                aria-label="${hasVariantImg ? 'Sostituisci' : 'Carica'} immagine: ${carta}" style="${thumbBg}">
                ${displayUrl
                    ? `<img src="${escapeHtml(displayUrl)}" loading="lazy" alt="">`
                    : '<i class="fa-solid fa-image" aria-hidden="true"></i><span>Carica</span>'}
                ${borrowedBadge}
            </button>
            ${state._soggPanel ? `<input type="checkbox" class="sogg-sel" ${(state._soggSel || {})[idx] ? 'checked' : ''} onclick="toggleSoggSel(${idx}, this.checked)" aria-label="Seleziona ${carta}">` : ''}
            <div class="ed-testi">
                <label class="ed-campo">Etichetta
                    <input class="ed-etichetta" type="text" value="${escapeHtml(item.label)}"
                        oninput="state.editingItems[${idx}].label=this.value"
                        onfocus="setActiveItem(${idx})">
                </label>
                ${state._soggPanel || item.soggetto ? `<label class="ed-campo">Soggetto
                    <input type="text" value="${escapeHtml(item.soggetto || '')}" list="sogg-lista"
                        onchange="setSoggettoItem(${idx}, this.value)" placeholder="Es. nonna" autocomplete="off">
                </label>` : ''}
                ${state._soggPanel ? `<label class="ed-campo">Azione
                    <input type="text" value="${escapeHtml(item.azione || '')}" list="azione-lista"
                        onchange="setAzioneItem(${idx}, this.value)" placeholder="Come l’etichetta" autocomplete="off">
                </label>` : ''}
                <div class="ed-stato">${item.hidden ? '<span>Nascosta in gioco</span>' : ''}${hasAudio}${hasZoom}${hasSeq}${hasFront}</div>
            </div>
            <div class="ed-riga-azioni">
                <button type="button" class="btn btn-ghost ed-incolla" aria-pressed="${isSelected}" onclick="setActiveItem(${idx})" title="Seleziona la carta, poi incolla l’immagine copiata">
                    <i class="fa-solid fa-paste" aria-hidden="true"></i> <span>${isSelected ? 'Pronta per incollare' : 'Incolla qui'}</span>
                </button>
                <details class="ed-carta-strumenti" name="ed-carta-strumenti">
                    <summary class="btn btn-ghost">Altre azioni</summary>
                    <div class="ed-menu-carta">
                        <button class="btn btn-ghost" onclick="openPollinationsGenerator(${idx})">Cerca o genera immagine</button>
                        <button class="btn btn-ghost btn-varianti-ai" onclick="variantiAIRiga(${idx})">Genera varianti con AI</button>
                        <button class="btn btn-ghost" onclick="openAiStudioPrompt(${idx})">Prompt per AI Studio</button>
                        <button class="btn btn-ghost" onclick="triggerAudioUpload(${idx})">Carica audio</button>
                        <button class="btn btn-ghost" onclick="scontornaEditorItem(${idx})">${itemMasked ? 'Rifai scontorno' : 'Rimuovi sfondo'}</button>
                        <button class="btn btn-ghost" onclick="highlightEditorItem(${idx})">Evidenzia soggetto</button>
                        <button class="btn btn-ghost" onclick="openZoomEditor(${idx})">Imposta area zoom</button>
                        <label class="ed-campo">Numero in sequenza
                            <input type="number" value="${item.seqNumber || ''}" min="1"
                                onchange="state.editingItems[${idx}].seqNumber=this.value?parseInt(this.value):null;">
                        </label>
                        <button class="btn btn-ghost" onclick="toggleItemVisibility(${idx})">${item.hidden ? 'Mostra in gioco' : 'Nascondi in gioco'}</button>
                        <button class="btn btn-ghost ed-elimina" onclick="removeEditorCard(${idx})">Elimina carta</button>
                    </div>
                </details>
            </div>
        </article>`;
    };
    const listHtml = state._soggPanel ? raggruppatoHtml(rigaHtml) : state.editingItems.map((item, idx) => rigaHtml(item, idx)).join('');

    container.innerHTML = counterHtml + soggettoHtml + listHtml
        + '<p id="ed-vuoto" class="ed-nota" role="status"></p>';
    document.getElementById('ed-filtri').hidden = !!state._soggPanel;
    filtraCarteEditor();
}

window.filtraCarteEditor = () => {
    const filtro = state._soggPanel ? 'tutte' : document.getElementById('ed-filtro').value;
    const cerca = state._soggPanel ? '' : normalizzaRicercaSet(document.getElementById('ed-cerca').value);
    let mostrate = 0;
    document.querySelectorAll('#editor-list [data-ed-index]').forEach(riga => {
        const item = state.editingItems[Number(riga.dataset.edIndex)];
        const testo = normalizzaRicercaSet([item.label, item.soggetto, item.azione].join(' '));
        riga.hidden = !testo.includes(cerca)
            || (filtro === 'senza-immagine' && hasOwnVariantImage(item, state._editingVariant || 0))
            || (filtro === 'nascoste' && !item.hidden);
        if (!riga.hidden) mostrate++;
    });
    const vuoto = document.getElementById('ed-vuoto');
    vuoto.textContent = mostrate ? '' : state.editingItems.length
        ? 'Nessuna carta corrisponde alla ricerca.'
        : 'Aggiungi una carta, incolla un elenco di nomi o carica delle immagini.';
};

window.removeEditorCard = async (idx) => {
    const carta = state.editingItems[idx];
    if (await themedConfirm('Eliminare la carta «' + (carta.label || 'Senza etichetta') + '» dal set?')) {
        const indice = state.editingItems.indexOf(carta);
        if (indice >= 0) deleteEditorItem(indice);
    }
};


// --- CHI FA COSA: soggetti, azioni e varianti ---
// Ogni immagine ha un soggetto (item.soggetto: nonno, mamma, bambino) e un'azione/complemento (item.azione, se manca vale
// l'etichetta: beve, mangia la mela). Le immagini con la stessa coppia sono varianti della stessa carta. Non cambia nulla
// per gli altri giochi. Con il pannello aperto l'elenco si raggruppa per soggetto e, dentro, per azione.
window.setSoggettoItem = (idx, valore) => {
    const it = state.editingItems[idx];
    if (!it) return;
    const v = String(valore || '').replace(/\s+/g, ' ').trim();
    if (v) it.soggetto = v; else delete it.soggetto;
    renderEditorList();
};

window.setAzioneItem = (idx, valore) => {
    const it = state.editingItems[idx];
    if (!it) return;
    const v = String(valore || '').replace(/\s+/g, ' ').trim();
    if (v && v !== String(it.label || '').replace(/\s+/g, ' ').trim()) it.azione = v; else delete it.azione;
    renderEditorList();
};

window.toggleSoggPanel = () => {
    state._soggPanel = !state._soggPanel;
    if (!state._soggPanel) state._soggSel = {};
    renderEditorList();
};

window.toggleSoggSel = (idx, on) => {
    if (!state._soggSel) state._soggSel = {};
    if (on) state._soggSel[idx] = true; else delete state._soggSel[idx];
    const n = document.getElementById('sogg-n');
    if (n) n.textContent = Object.keys(state._soggSel).length;
};

window.soggSelezione = (come) => {
    const Z = window.TiceAzioni;
    const sel = {};
    state.editingItems.forEach((it, i) => {
        if (come === 'tutte'
            || (come === 'senza' && !(it.soggetto || '').trim())
            || (come === 'senzaAzione' && Z && !Z.azioneDi(it))) sel[i] = true;
    });
    state._soggSel = sel;
    renderEditorList();
};

// il gruppo (soggetto o azione) si seleziona con un tocco: poi si assegna in blocco
window.soggSelGruppo = (indici) => {
    state._soggSel = state._soggSel || {};
    const tutti = indici.every(i => state._soggSel[i]);
    indici.forEach(i => { if (tutti) delete state._soggSel[i]; else state._soggSel[i] = true; });
    renderEditorList();
};

function _soggValori() {
    const campo = document.getElementById('sogg-input');
    return String(campo ? campo.value : '').split(/[,;\n]/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
function _azioneValore() {
    const campo = document.getElementById('azione-input');
    return String(campo ? campo.value : '').replace(/\s+/g, ' ').trim();
}

// stesso soggetto e/o stessa azione a tutte le immagini selezionate (quello che e' scritto: i campi vuoti non si toccano)
window.soggAssegna = () => {
    const v = _soggValori();
    const az = _azioneValore();
    const idx = Object.keys(state._soggSel || {}).map(Number);
    if (!v.length && !az) { alert('Scrivi il soggetto (es. nonno) e/o l\'azione (es. beve).'); return; }
    if (!idx.length) { alert('Spunta prima le immagini a cui assegnarlo (o usa «Seleziona senza soggetto»).'); return; }
    idx.forEach(i => {
        const it = state.editingItems[i];
        if (!it) return;
        if (v.length) it.soggetto = v[0];
        if (az) { if (az !== String(it.label || '').replace(/\s+/g, ' ').trim()) it.azione = az; else delete it.azione; }
    });
    state._soggSel = {};
    renderEditorList();
};

// elenco di soggetti («nonno, mamma, bambino») distribuito in ordine dentro ogni azione:
// la 1ª immagine di ogni azione prende il 1º soggetto, la 2ª il 2º, e così via.
window.soggDistribuisci = () => {
    const Z = window.TiceAzioni;
    const v = _soggValori();
    if (v.length < 2) { alert('Scrivi i soggetti separati da virgola, nell’ordine in cui compaiono in ogni azione (es. nonno, mamma, bambino).'); return; }
    const sel = Object.keys(state._soggSel || {}).map(Number);
    const scelte = sel.length ? sel : state.editingItems.map((_, i) => i);
    const contatore = {};
    scelte.forEach(i => {
        const it = state.editingItems[i];
        if (!it) return;
        const k = Z ? Z.norm(Z.azioneDi(it)) : String(it.label || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const n = contatore[k] || 0;
        contatore[k] = n + 1;
        it.soggetto = v[n % v.length];
    });
    state._soggSel = {};
    renderEditorList();
};

window.soggTogli = () => {
    const sel = Object.keys(state._soggSel || {}).map(Number);
    if (!sel.length) { alert('Spunta prima le immagini a cui togliere il soggetto.'); return; }
    sel.forEach(i => { if (state.editingItems[i]) delete state.editingItems[i].soggetto; });
    state._soggSel = {};
    renderEditorList();
};

window.soggUsa = (nome) => {
    const campo = document.getElementById('sogg-input');
    if (campo) { campo.value = nome; state._soggTesto = nome; campo.focus(); }
};
window.azioneUsa = (nome) => {
    const campo = document.getElementById('azione-input');
    if (campo) { campo.value = nome; state._azioneTesto = nome; campo.focus(); }
};

// Una variante in piu' di una carta (stesso soggetto, stessa azione): copia etichetta, azione e soggetto di un'immagine
function _nuovaVariante(rif) {
    const n = { label: rif.label || '', url: null, hidden: false };
    if (rif.azione) n.azione = rif.azione;
    if (rif.soggetto) n.soggetto = rif.soggetto;
    return n;
}
function _vaiARiga(idx) {
    state.activeEditorIndex = idx;
    renderEditorList();
    setTimeout(() => { const el = document.getElementById('ed-row-' + idx); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }, 60);
}
window.aggiungiVariante = (idxRif) => {
    const rif = state.editingItems[idxRif];
    if (!rif) return;
    state.editingItems.push(_nuovaVariante(rif));
    _vaiARiga(state.editingItems.length - 1);
};
window.aggiungiVarianteDaFile = (idxRif) => {
    const rif = state.editingItems[idxRif];
    if (!rif) return;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.multiple = true; input.style.display = 'none';
    const preset = getEditingImageQuality();
    const editVariant = state._editingVariant || 0;
    input.onchange = () => {
        Array.from(input.files || []).forEach(file => {
            const r = new FileReader();
            r.onload = async (ev) => {
                const url = await compressDataUrl(ev.target.result, preset);
                const n = _nuovaVariante(rif);
                setItemVariantUrl(n, editVariant, url);
                state.editingItems.push(n);
                renderEditorList();
            };
            r.readAsDataURL(file);
        });
    };
    document.body.appendChild(input); input.click();
    setTimeout(() => { if (input.parentNode) input.parentNode.removeChild(input); }, 1000);
};
// una nuova azione per un soggetto (o un nuovo soggetto con la sua prima azione)
window.aggiungiAzione = async (soggetto) => {
    let sogg = soggetto;
    if (sogg == null) {
        sogg = await themedPrompt('Nome del nuovo soggetto (es. nonno, mamma, bambino):', '');
        if (sogg === null) return;
        sogg = String(sogg).replace(/\s+/g, ' ').trim();
        if (!sogg) return;
    }
    const az = await themedPrompt('Azione o complemento' + (sogg ? ' di «' + sogg + '»' : '') + ' (es. beve, mangia la mela):', '');
    if (az === null) return;
    const nome = String(az).replace(/\s+/g, ' ').trim();
    if (!nome) return;
    const n = { label: nome, url: null, hidden: false };
    if (sogg) n.soggetto = sogg;
    state.editingItems.push(n);
    _vaiARiga(state.editingItems.length - 1);
};

function soggettiEditorHtml() {
    const Z = window.TiceAzioni;
    const items = state.editingItems || [];
    const usati = Z ? Z.soggettiUsati(items) : [];
    const azioniUsate = Z ? Z.azioniUsate(items) : [];
    const conSogg = items.filter(i => (i.soggetto || '').trim()).length;
    const datalist = `<datalist id="sogg-lista">${usati.map(s => `<option value="${escapeHtml(s)}"></option>`).join('')}</datalist>
        <datalist id="azione-lista">${azioniUsate.map(s => `<option value="${escapeHtml(s)}"></option>`).join('')}</datalist>`;
    const aperto = !!state._soggPanel;
    const nSel = Object.keys(state._soggSel || {}).length;
    const org = Z ? Z.organizza(items) : null;
    // il riepilogo conta anche le immagini ancora incomplete: soggetti, azioni (distinte), carte (coppie complete)
    const info = org ? (() => {
        const azSet = new Set(); let carte = 0, soggetti = 0;
        org.soggetti.forEach(S => { if (S.key !== '') soggetti++; S.azioni.forEach(A => { if (A.key !== '') { azSet.add(A.key); if (S.key !== '') carte++; } }); });
        return { soggetti, azioni: azSet.size, carte, immagini: items.length };
    })() : null;
    const avv = [];
    if (org && conSogg > 0) {
        if (org.mancanti.senzaSoggetto) avv.push(org.mancanti.senzaSoggetto + ' senza soggetto');
        if (org.mancanti.senzaAzione) avv.push(org.mancanti.senzaAzione + ' senza azione');
        if (org.mancanti.soggettiUnaAzione.length) avv.push('soggetti con una sola azione (non servono in «Varia azione»): ' + org.mancanti.soggettiUnaAzione.slice(0, 4).join(', ') + (org.mancanti.soggettiUnaAzione.length > 4 ? '…' : ''));
        if (org.mancanti.azioniUnSoggetto.length) avv.push('azioni con un solo soggetto (in «Varia soggetto» escono soggetti con altre azioni): ' + org.mancanti.azioniUnSoggetto.slice(0, 4).join(', ') + (org.mancanti.azioniUnSoggetto.length > 4 ? '…' : ''));
    }
    const barra = `<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px; font-size:0.8rem; color:var(--text-secondary);">
        <button class="btn btn-ghost" onclick="toggleSoggPanel()" style="padding:6px 10px; font-size:0.8rem; ${aperto ? 'border-color:var(--accent-color); color:var(--accent-color);' : ''}" aria-pressed="${aperto}" title="Chi fa cosa: soggetti, azioni e varianti di ogni immagine"><i class="fa-solid fa-user-group"></i> Chi fa cosa</button>
        ${info ? `<span title="Soggetti, azioni e carte (coppia soggetto + azione); le immagini in più della stessa carta sono varianti">${info.soggetti} soggetti · ${info.azioni} azioni · ${info.carte} carte · ${info.immagini} immagini</span>` : ''}
        ${aperto && avv.length ? `<span style="color:var(--warning-color); flex-basis:100%;"><i class="fa-solid fa-triangle-exclamation"></i> ${avv.map(a => escapeHtml(a)).join(' &middot; ')}</span>` : ''}
    </div>`;
    if (!aperto) return datalist + barra;
    return datalist + barra + `<div style="background:rgba(var(--ink-rgb),0.05); border:1px solid var(--glass-border); border-radius:10px; padding:10px; margin-bottom:10px;">
        <p class="ed-nota">Spunta le carte e assegna chi compie l’azione. Se lasci «Azione» vuota, il gioco usa l’etichetta.</p>
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <input type="text" id="sogg-input" list="sogg-lista" value="${escapeHtml(state._soggTesto || '')}" oninput="state._soggTesto=this.value" placeholder="Soggetto (nonno, o più: nonno, mamma)" autocomplete="off" aria-label="Soggetto o elenco di soggetti" style="flex:1 1 200px; min-width:0; margin:0;">
            <input type="text" id="azione-input" list="azione-lista" value="${escapeHtml(state._azioneTesto || '')}" oninput="state._azioneTesto=this.value" placeholder="Azione: beve" autocomplete="off" aria-label="Azione o complemento" style="flex:1 1 160px; min-width:0; margin:0;">
            <button class="btn btn-primary" onclick="soggAssegna()" style="padding:6px 10px; font-size:0.8rem;">Assegna ai selezionati (<span id="sogg-n">${nSel}</span>)</button>
            <button class="btn btn-ghost" onclick="soggDistribuisci()" style="padding:6px 10px; font-size:0.8rem;" title="Scrivi più soggetti separati da virgola per distribuirli in ordine dentro ogni azione">Distribuisci per azione</button>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
            <button class="btn btn-ghost" onclick="aggiungiAzione()" style="padding:4px 8px; font-size:0.75rem;"><i class="fa-solid fa-plus"></i> Nuovo soggetto</button>
            <button class="btn btn-ghost" onclick="soggSelezione('senza')" style="padding:4px 8px; font-size:0.75rem;">Seleziona senza soggetto</button>
            <button class="btn btn-ghost" onclick="soggSelezione('senzaAzione')" style="padding:4px 8px; font-size:0.75rem;">Seleziona senza azione</button>
            <button class="btn btn-ghost" onclick="soggSelezione('tutte')" style="padding:4px 8px; font-size:0.75rem;">Tutte</button>
            <button class="btn btn-ghost" onclick="soggSelezione('nessuna')" style="padding:4px 8px; font-size:0.75rem;">Nessuna</button>
            <button class="btn btn-ghost" onclick="soggTogli()" style="padding:4px 8px; font-size:0.75rem; color:var(--danger-color);">Togli il soggetto ai selezionati</button>
        </div>
        ${usati.length ? `<div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:8px;"><span style="font-size:0.72rem; color:var(--text-muted);">Soggetti:</span>${usati.slice(0, 16).map(s => `<span class="tag-suggestion" onclick="soggUsa(this.textContent)">${escapeHtml(s)}</span>`).join('')}</div>` : ''}
        ${azioniUsate.length ? `<div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:6px;"><span style="font-size:0.72rem; color:var(--text-muted);">Azioni:</span>${azioniUsate.slice(0, 16).map(s => `<span class="tag-suggestion" onclick="azioneUsa(this.textContent)">${escapeHtml(s)}</span>`).join('')}</div>` : ''}
    </div>`;
}

// L'elenco raggruppato: un blocco per soggetto, dentro un blocco per azione con le sue varianti.
function raggruppatoHtml(rigaHtml) {
    const Z = window.TiceAzioni;
    const org = Z.organizza(state.editingItems);
    const arg = (indici) => '[' + indici.join(',') + ']';
    return org.soggetti.map(S => {
        const tutti = [].concat(...S.azioni.map(A => A.idx));
        const nome = S.nome ? escapeHtml(S.nome) : '<i>Senza soggetto</i>';
        const colore = S.nome ? 'var(--accent-color)' : 'var(--warning-color)';
        const azioniHtml = S.azioni.map(A => {
            const nv = A.idx.length;
            const nomeA = A.nome ? escapeHtml(A.nome) : '<i>senza azione</i>';
            const rif = A.idx[0];
            return `<div class="ed-gruppo-azione" style="margin:6px 0 10px 10px; padding-left:8px; border-left:2px solid var(--glass-border);">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px; font-size:0.82rem;">
                    <button class="btn btn-ghost" onclick="soggSelGruppo(${arg(A.idx)})" style="padding:2px 8px; font-size:0.8rem; font-weight:600;" title="Seleziona tutte le immagini di questa azione">${nomeA}</button>
                    <span style="color:var(--text-secondary); font-size:0.75rem;">${nv} ${nv === 1 ? 'variante' : 'varianti'}</span>
                    <button class="btn btn-ghost" onclick="aggiungiVariante(${rif})" style="padding:2px 8px; font-size:0.75rem;" title="Aggiunge un&rsquo;immagine vuota con lo stesso soggetto e la stessa azione"><i class="fa-solid fa-plus"></i> variante</button>
                    <button class="btn btn-ghost" onclick="aggiungiVarianteDaFile(${rif})" style="padding:2px 8px; font-size:0.75rem;" title="Carica una o pi&ugrave; immagini: ognuna diventa una variante"><i class="fa-solid fa-file-image"></i> da file</button>
                    <button class="btn btn-ghost btn-varianti-carta" onclick="apriVariantiAI([${arg(A.idx)}])" style="padding:2px 8px; font-size:0.75rem;" title="Genera N varianti di questa carta con l&rsquo;AI (usa l&rsquo;immagine come riferimento se il modello lo permette)"><i class="fa-solid fa-clone"></i> genera N con AI</button>
                </div>
                ${A.idx.map(i => rigaHtml(state.editingItems[i], i)).join('')}
            </div>`;
        }).join('');
        return `<section class="ed-gruppo-soggetto" style="margin:0 0 14px; padding:8px; border:1px solid var(--glass-border); border-radius:12px; border-top:3px solid ${colore};">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:2px;">
                <button class="btn btn-ghost" onclick="soggSelGruppo(${arg(tutti)})" style="padding:3px 10px; font-size:0.95rem; font-weight:700; color:${colore};" title="Seleziona tutte le immagini di questo soggetto">${S.nome ? '<i class="fa-solid fa-user"></i> ' : '<i class="fa-solid fa-circle-question"></i> '}${nome}</button>
                <span style="color:var(--text-secondary); font-size:0.75rem;">${S.azioni.length} ${S.azioni.length === 1 ? 'azione' : 'azioni'} · ${tutti.length} ${tutti.length === 1 ? 'immagine' : 'immagini'}</span>
                ${S.nome ? `<button class="btn btn-ghost" onclick="aggiungiAzione(${jsStringArg(S.nome)})" style="padding:2px 8px; font-size:0.75rem;"><i class="fa-solid fa-plus"></i> azione</button>` : ''}
                <button class="btn btn-ghost btn-varianti-soggetto" onclick="apriVariantiAI([${S.azioni.map(A => arg(A.idx)).join(',')}])" style="padding:2px 8px; font-size:0.75rem;" title="Genera N varianti per ogni azione di questo soggetto con l&rsquo;AI"><i class="fa-solid fa-clone"></i> N varianti per azione</button>
            </div>
            ${azioniHtml}
        </section>`;
    }).join('');
}
function jsStringArg(s) { return "'" + jsAttr(s) + "'"; }

// --- SCONTORNO (Background removal) ---
window.scontornaEditorItem = async (idx) => {
    const item = state.editingItems[idx];
    const v = state._editingVariant || 0;
    if (!item || !getItemVariantUrl(item, v)) return;
    if (v > 0 && !hasOwnVariantImage(item, v)) {
        alert('Questo item non ha ancora un\'immagine propria in questa variante: caricala prima di scontornarla.');
        return;
    }
    if (typeof removeBackground !== 'function') return;

    // Open preview overlay with tolerance slider (acts on the active variant)
    _openScontornoPreview(item, () => renderEditorList(), v);
};

// "Front mask" editor: the user paints the FRONT part of a container object
// (e.g. the near wall of a cup). Topologia dentro/fuori then uses the item as
// a real container: full image behind, subject in the middle, painted front
// part drawn on top so the subject sits INSIDE it.
window.openFrontMaskEditor = (item, onDone) => {
    if (typeof openMaskEditor !== 'function') { alert('Editor non disponibile.'); return; }
    openMaskEditor({
        imageUrl: item.url,
        mode: 'cutout',
        startEmpty: true,
        title: 'Parte davanti — ' + (item.label || 'Item'),
        hint: 'Dipingi SOLO la parte davanti del contenitore (quella che nasconde ci\u00f2 che c\u2019\u00e8 dentro).',
        initialMaskUrl: item.frontMaskUrl || null,
        onApply: (result) => {
            if (result === null) delete item.frontMaskUrl;
            else item.frontMaskUrl = result;
            delete item._frontRimFrac; delete item._frontOpening; // recompute from the new mask
            if (onDone) onDone();
        }
    });
};

// Manual/AI cutout editor (used by the "advanced" button in the scontorno preview)
window.openManualCutout = (item, onDone, variantIndex) => {
    if (typeof openMaskEditor !== 'function') { alert('Editor non disponibile.'); return; }
    const v = variantIndex || 0;
    if (v > 0 && !hasOwnVariantImage(item, v)) {
        alert('Questo item non ha ancora un\'immagine propria in questa variante: caricala prima di scontornarla.');
        return;
    }
    const vLabel = v > 0 ? ((state._editingVariantNames || [])[v - 1] || ('Variante ' + v)) : 'Base';
    openMaskEditor({
        imageUrl: getItemVariantUrl(item, v),
        mode: 'cutout',
        title: 'Scontorno — ' + (item.label || 'Item') + ' · ' + vLabel,
        initialMaskUrl: getItemVariantMasked(item, v),
        onApply: (result) => {
            setItemVariantMasked(item, v, result || null);
            if (onDone) onDone();
        }
    });
};

// Highlight subject (keep subject in colour, desaturate the rest).
// The result replaces item.url; item.originalUrl preserves the source for restore.
window.highlightEditorItem = (idx) => {
    const item = state.editingItems[idx];
    const v = state._editingVariant || 0;
    const curUrl = getItemVariantUrl(item, v);
    if (!item || !curUrl) { alert('Nessuna immagine da evidenziare.'); return; }
    if (v > 0 && !hasOwnVariantImage(item, v)) {
        alert('Questo item non ha ancora un\'immagine propria in questa variante: caricala prima di evidenziarla.');
        return;
    }
    if (typeof openMaskEditor !== 'function') { alert('Editor non disponibile.'); return; }
    const vLabel = v > 0 ? ((state._editingVariantNames || [])[v - 1] || ('Variante ' + v)) : 'Base';
    const origForVariant = v > 0 ? (item.variantOriginalUrls && item.variantOriginalUrls[v]) : item.originalUrl;
    const source = origForVariant || curUrl; // always edit from the clean image
    openMaskEditor({
        imageUrl: source,
        mode: 'highlight',
        title: 'Evidenzia — ' + (item.label || 'Item') + ' · ' + vLabel,
        onApply: (result) => {
            if (result === null) {
                // Remove effect: restore the original picture of THIS variant
                if (v > 0) {
                    if (item.variantOriginalUrls && item.variantOriginalUrls[v]) {
                        setItemVariantUrl(item, v, item.variantOriginalUrls[v]);
                        delete item.variantOriginalUrls[v];
                        if (Object.keys(item.variantOriginalUrls).length === 0) delete item.variantOriginalUrls;
                    }
                } else if (item.originalUrl) { item.url = item.originalUrl; delete item.originalUrl; }
            } else {
                if (v > 0) {
                    if (!item.variantOriginalUrls) item.variantOriginalUrls = {};
                    if (!item.variantOriginalUrls[v]) item.variantOriginalUrls[v] = curUrl;
                    setItemVariantUrl(item, v, result);
                    setItemVariantMasked(item, v, null);
                } else {
                    if (!item.originalUrl) item.originalUrl = item.url;
                    item.url = result;
                    // Base image changed; any cached scontorno no longer matches
                    delete item.maskedUrl;
                }
            }
            renderEditorList();
        }
    });
};

function _openScontornoPreview(item, onDone, variantIndex) {
    const v = variantIndex || 0;
    const srcUrl = getItemVariantUrl(item, v);
    const curMasked = getItemVariantMasked(item, v);
    const vLabel = v > 0 ? ((state._editingVariantNames || [])[v - 1] || ('Variante ' + v)) : 'Base';
    const tolerance = getScontornoTolerance();
    const overlay = document.createElement('div');
    overlay.className = 'themed-dialog-overlay';
    overlay.innerHTML = `
        <div class="themed-dialog" style="max-width:500px; padding:16px;">
            <div style="font-weight:bold; margin-bottom:10px;"><i class="fa-solid fa-eraser"></i> Scontorno — ${item.label || 'Item'} <span style="font-size:0.72rem; background:rgba(139,92,246,0.18); color:#a78bfa; padding:1px 7px; border-radius:5px; margin-left:4px;">${vLabel}</span></div>
            <div style="display:flex; gap:10px; margin-bottom:12px;">
                <div style="flex:1; text-align:center;">
                    <div style="font-size:0.65rem; color:var(--text-secondary); text-transform:uppercase; margin-bottom:4px;">Originale</div>
                    <img id="sc-preview-orig" src="${srcUrl}" style="max-width:100%; max-height:200px; object-fit:contain; border-radius:var(--radius-sm); background:repeating-conic-gradient(#808080 0% 25%, transparent 0% 50%) 50%/16px 16px;">
                </div>
                <div style="flex:1; text-align:center;">
                    <div style="font-size:0.65rem; color:var(--text-secondary); text-transform:uppercase; margin-bottom:4px;">Scontornata</div>
                    <div id="sc-preview-result" style="min-height:100px; display:flex; align-items:center; justify-content:center; background:repeating-conic-gradient(#808080 0% 25%, transparent 0% 50%) 50%/16px 16px; border-radius:var(--radius-sm);">
                        <i class="fa-solid fa-spinner fa-spin" style="font-size:1.5rem; color:var(--text-secondary);"></i>
                    </div>
                </div>
            </div>
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:14px;">
                <label style="font-size:0.75rem; color:var(--text-secondary); white-space:nowrap;">Tolleranza:</label>
                <input id="sc-tolerance-slider" type="range" min="5" max="80" step="1" value="${tolerance}" style="flex:1; accent-color:var(--accent-color);">
                <span id="sc-tolerance-val" style="font-size:0.85rem; font-weight:bold; min-width:30px; text-align:center;">${tolerance}</span>
            </div>
            <div style="font-size:0.65rem; color:var(--text-muted); margin-bottom:12px;">
                Bassa = conservativo (mantiene più dettagli). Alta = aggressivo (rimuove più sfondo).
            </div>
            <div style="font-size:0.65rem; color:var(--text-muted); margin-bottom:10px;">
                Sfondo non uniforme? Usa <b>Manuale / AI</b> per cancellarlo a mano (bacchetta + pennello) o con il riconoscimento automatico del soggetto.
            </div>
            <div class="themed-dialog-btns">
                <button class="btn btn-ghost" id="sc-btn-cancel">Annulla</button>
                <button class="btn btn-ghost" id="sc-btn-clear" style="${curMasked ? '' : 'display:none;'} color:var(--danger-color);">Rimuovi scontorno</button>
                <button class="btn btn-ghost" id="sc-btn-front" style="color:var(--warning-color);" title="Dipingi la parte davanti: l'oggetto diventa un contenitore per Topologia dentro/fuori"><i class="fa-solid fa-box-open"></i> Contenitore</button>
                <button class="btn btn-ghost" id="sc-btn-manual" style="color:var(--accent-color);"><i class="fa-solid fa-hand-pointer"></i> Manuale / AI</button>
                <button class="btn btn-primary" id="sc-btn-apply">Applica</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('open'));

    const slider = overlay.querySelector('#sc-tolerance-slider');
    const valLabel = overlay.querySelector('#sc-tolerance-val');
    const resultDiv = overlay.querySelector('#sc-preview-result');
    let currentResult = null;
    let debounceTimer = null;

    const runPreview = async (tol) => {
        resultDiv.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="font-size:1.5rem; color:var(--text-secondary);"></i>';
        const result = await removeBackground(srcUrl, tol);
        currentResult = result;
        if (result) {
            resultDiv.innerHTML = `<img src="${result}" style="max-width:100%; max-height:200px; object-fit:contain;">`;
        } else {
            resultDiv.innerHTML = '<div style="padding:20px; font-size:0.75rem; color:var(--text-muted);">Sfondo non uniforme — nessuna modifica</div>';
        }
    };

    // If a cut-out already exists (e.g. from the AI/bulk models), show THAT first
    // instead of immediately running the colour-based scontorno over it.
    if (curMasked) {
        currentResult = curMasked;
        resultDiv.innerHTML = `<img src="${curMasked}" style="max-width:100%; max-height:200px; object-fit:contain;"><div style="font-size:0.62rem; color:var(--text-muted); margin-top:4px;">Scontorno attuale (AI/manuale). Muovi la tolleranza per rifare quello a colori.</div>`;
    } else {
        runPreview(tolerance);
    }

    slider.addEventListener('input', () => {
        valLabel.textContent = slider.value;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => runPreview(parseInt(slider.value)), 300);
    });

    const close = () => { overlay.classList.remove('open'); setTimeout(() => overlay.remove(), 200); };

    overlay.querySelector('#sc-btn-cancel').onclick = () => close();
    overlay.querySelector('#sc-btn-manual').onclick = () => {
        close();
        window.openManualCutout(item, onDone, v);
    };
    overlay.querySelector('#sc-btn-front').onclick = () => {
        close();
        window.openFrontMaskEditor(item, onDone);
    };
    overlay.querySelector('#sc-btn-clear').onclick = () => {
        setItemVariantMasked(item, v, null);
        close();
        if (onDone) onDone();
    };
    overlay.querySelector('#sc-btn-apply').onclick = () => {
        const tol = parseInt(slider.value);
        setScontornoTolerance(tol);
        if (currentResult) setItemVariantMasked(item, v, currentResult);
        close();
        if (onDone) onDone();
    };
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
}

window.batchScontornoEditor = async () => {
    if (typeof removeBackground !== 'function') return;
    const v = state._editingVariant || 0;
    // Only items that own a picture in this variant: getItemVariantUrl() would
    // hand back the BASE image, and we would store a cut-out of the wrong
    // picture under this variant.
    const items = state.editingItems.filter(i => hasOwnVariantImage(i, v) && !getItemVariantMasked(i, v));
    if (items.length === 0) return;

    const tolerance = getScontornoTolerance();
    const btn = document.getElementById('btn-batch-scontorno');
    if (btn) btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 0/' + items.length;

    let done = 0;
    for (const item of items) {
        const result = await removeBackground(getItemVariantUrl(item, v), tolerance);
        if (result) setItemVariantMasked(item, v, result);
        done++;
        if (btn) btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> ' + done + '/' + items.length;
    }
    if (btn) btn.innerHTML = '<i class="fa-solid fa-eraser"></i> Scontorna tutti';
    renderEditorList();
};

// Bulk AI scontorno: removes the background of every image in the set using the
// AI model, loaded ONCE and reused. Processes one image at a time and yields
// between them so memory stays bounded (no all-at-once decode/compose).
window.aiBatchScontornoEditor = async () => {
    if (typeof aiCutoutDataUrl !== 'function') { alert('Editor AI non disponibile.'); return; }
    const v = state._editingVariant || 0;
    const items = state.editingItems.filter(i => {
        if (!hasOwnVariantImage(i, v)) return false; // never cut out the borrowed base image
        const u = getItemVariantUrl(i, v);
        return u && u.startsWith('data:') && !getItemVariantMasked(i, v);
    });
    if (items.length === 0) {
        alert('Nessuna immagine da scontornare in questa variante (sono già tutte scontornate, o mancano le immagini).');
        return;
    }
    const proceed = (typeof themedConfirm === 'function')
        ? await themedConfirm(`Scontornare ${items.length} immagini con l'AI?\nIl modello viene caricato una sola volta. Su molte immagini può richiedere qualche minuto.`)
        : confirm(`Scontornare ${items.length} immagini con l'AI?`);
    if (!proceed) return;

    let done = 0, failed = 0;
    showBackupProgress('Preparazione modello AI...', 0);

    // With a PC helper configured, send the images in chunks: each chunk is one
    // GPU batch over there, which is where the time on a whole set goes. Chunks
    // (not one giant request) keep progress moving and memory bounded, and any
    // failure just drops through to the per-image loop below.
    if (typeof aiCutoutDataUrlMany === 'function' && window.AIEngine
        && AIEngine.serverBase && AIEngine.serverBase()) {
        const CHUNK = 8;
        const groups = [];
        for (let i = 0; i < items.length; i += CHUNK) groups.push(items.slice(i, i + CHUNK));
        let sent = 0, serverOk = true;
        for (const group of groups) {
            const pct = (sent / items.length) * 100;
            showBackupProgress(`Scontorno sul PC: ${sent + 1}-${sent + group.length} di ${items.length}`, pct);
            let res = null;
            try {
                res = await aiCutoutDataUrlMany(group.map(it => getItemVariantUrl(it, v)),
                    (t) => showBackupProgress(`${t} (${sent + group.length}/${items.length})`, pct));
            } catch (e) { console.warn('bulk PC cutout failed', e); }
            if (!res) { serverOk = false; break; }   // PC down: finish on-device
            res.forEach((url, k) => {
                if (url) setItemVariantMasked(group[k], v, url); else failed++;
                done++;
            });
            sent += group.length;
            await new Promise(r => setTimeout(r, 0));
        }
        if (serverOk) {
            hideBackupProgress();
            renderEditorList();
            alert(`Scontorno completato sul PC: ${done - failed} riuscite${failed ? `, ${failed} fallite` : ''}.`);
            return;
        }
        showBackupProgress('PC non raggiungibile: continuo sul dispositivo...', 0);
        done = 0; failed = 0;
    }

    for (const item of items) {
        const label = item.label || `#${done + 1}`;
        try {
            const pct = (done / items.length) * 100;
            showBackupProgress(`Scontorno AI: ${label} (${done + 1}/${items.length})`, pct);
            const res = await aiCutoutDataUrl(getItemVariantUrl(item, v), (t) => showBackupProgress(`${t} — ${label} (${done + 1}/${items.length})`, pct));
            if (res) setItemVariantMasked(item, v, res); else failed++;
        } catch (e) {
            console.warn('bulk AI scontorno failed for', label, e);
            failed++;
        }
        done++;
        // Yield to the event loop so the UI updates and the GC can reclaim the
        // per-image canvas/ImageData before the next one.
        await new Promise(r => setTimeout(r, 0));
    }
    hideBackupProgress();
    renderEditorList();
    alert(`Scontorno AI completato: ${done - failed} riuscite${failed ? `, ${failed} fallite` : ''}.`);
};

// Bulk AI highlight: keep the subject coloured, desaturate the background, for
// every image. Uses the native ML Kit subject mask when available, else RMBG.
// The result replaces item.url; item.originalUrl preserves the source.
window.aiBatchHighlightEditor = async () => {
    if (typeof aiHighlightDataUrl !== 'function') { alert('Editor AI non disponibile.'); return; }
    const hv = state._editingVariant || 0;
    const items = state.editingItems.filter(i => {
        if (!hasOwnVariantImage(i, hv)) return false; // never edit the borrowed base image
        const u = getItemVariantUrl(i, hv);
        return u && u.startsWith('data:');
    });
    if (items.length === 0) { alert('Nessuna immagine da evidenziare.'); return; }
    const proceed = (typeof themedConfirm === 'function')
        ? await themedConfirm(`Evidenziare il soggetto in ${items.length} immagini?\nLo sfondo diventa bianco e nero. L'originale resta recuperabile.`)
        : confirm(`Evidenziare il soggetto in ${items.length} immagini?`);
    if (!proceed) return;

    let done = 0, failed = 0;
    showBackupProgress('Preparazione modello AI...', 0);
    for (const item of items) {
        const label = item.label || `#${done + 1}`;
        try {
            const pct = (done / items.length) * 100;
            showBackupProgress(`Evidenzia AI: ${label} (${done + 1}/${items.length})`, pct);
            const res = await aiHighlightDataUrl(getItemVariantUrl(item, hv), (t) => showBackupProgress(`${t} — ${label} (${done + 1}/${items.length})`, pct));
            if (res) {
                if (hv > 0) {
                    if (!item.variantOriginalUrls) item.variantOriginalUrls = {};
                    if (!item.variantOriginalUrls[hv]) item.variantOriginalUrls[hv] = getItemVariantUrl(item, hv);
                    setItemVariantUrl(item, hv, res);
                    setItemVariantMasked(item, hv, null);
                } else {
                    if (!item.originalUrl) item.originalUrl = item.url;
                    item.url = res; delete item.maskedUrl;
                }
            }
            else failed++;
        } catch (e) {
            console.warn('bulk AI highlight failed for', label, e);
            failed++;
        }
        done++;
        await new Promise(r => setTimeout(r, 0));
    }
    hideBackupProgress();
    renderEditorList();
    alert(`Evidenzia AI completata: ${done - failed} riuscite${failed ? `, ${failed} fallite` : ''}.`);
};

// Toggle the editor thumbnails between originals and cut-outs (masked) so the
// AI/bulk scontorno results can be reviewed at a glance.
window.toggleEditorShowMasked = () => {
    state._editorShowMasked = !state._editorShowMasked;
    const btn = document.getElementById('btn-toggle-masked');
    if (btn) btn.innerHTML = state._editorShowMasked
        ? '<i class="fa-solid fa-eye-slash"></i> Mostra originali'
        : '<i class="fa-solid fa-eye"></i> Mostra scontornate';
    renderEditorList();
};

// Remove every existing background-removal result in the set, so they can be
// redone in bulk (e.g. with a different/AI model). Originals stay untouched.
window.clearAllScontorni = async () => {
    const v = state._editingVariant || 0;
    const vLabel = v > 0 ? ((state._editingVariantNames || [])[v - 1] || ('Variante ' + v)) : 'Base';
    const items = state.editingItems.filter(i => getItemVariantMasked(i, v));
    if (items.length === 0) { alert('Nessuno scontorno da rimuovere in «' + vLabel + '».'); return; }
    const proceed = (typeof themedConfirm === 'function')
        ? await themedConfirm(`Rimuovere lo scontorno da ${items.length} immagini della variante «${vLabel}»?\nLe immagini originali restano intatte; potrai rifare lo scontorno in bulk.`)
        : confirm(`Rimuovere lo scontorno da ${items.length} immagini?`);
    if (!proceed) return;
    items.forEach(i => setItemVariantMasked(i, v, null));
    renderEditorList();
    alert(`Scontorni rimossi da ${items.length} immagini. Ricorda di salvare il set (o rifai subito il bulk).`);
};

window.openScontornoSettings = async () => {
    const current = getScontornoTolerance();
    const val = await themedPrompt('Tolleranza scontorno (5-80).\nBassa = conservativo, Alta = aggressivo:', String(current));
    if (val === null) return;
    setScontornoTolerance(parseInt(val) || 35);
};

// --- EDITOR ACTIONS ---
function mostraCarteAggiunte(prima) {
    document.getElementById('ed-cerca').value = '';
    document.getElementById('ed-filtro').value = 'tutte';
    state.activeEditorIndex = prima;
    renderEditorList();
    const etichetta = document.querySelector('#ed-row-' + prima + ' .ed-etichetta');
    if (etichetta) {
        etichetta.focus();
        etichetta.select();
    }
}

window.addNewItem = () => {
    const indice = state.editingItems.length;
    state.editingItems.push({ label: 'Nuovo', url: null, hidden: false });
    mostraCarteAggiunte(indice);
};

window.toggleBulkAddPanel = () => {
    const panel = document.getElementById('bulk-add-panel');
    panel.classList.toggle('hidden');
    const aperto = !panel.classList.contains('hidden');
    document.getElementById('ed-bulk-toggle').setAttribute('aria-expanded', aperto);
    if (aperto) {
        document.getElementById('bulk-add-textarea').focus();
    }
};

window.bulkAddItems = () => {
    const textarea = document.getElementById('bulk-add-textarea');
    const text = textarea.value.trim();
    if (!text) return;
    const names = text.split('\n').map(n => n.trim()).filter(n => n.length > 0);
    if (names.length === 0) return;
    const prima = state.editingItems.length;
    names.forEach(name => {
        state.editingItems.push({ label: name, url: null, hidden: false });
    });
    textarea.value = '';
    document.getElementById('bulk-add-panel').classList.add('hidden');
    document.getElementById('ed-bulk-toggle').setAttribute('aria-expanded', 'false');
    mostraCarteAggiunte(prima);
};

window.closeEditor = () => {
    document.getElementById('modal-editor').classList.remove('open');
    document.getElementById('modal-library').classList.add('open');
};

window.toggleItemVisibility = (idx) => {
    state.editingItems[idx].hidden = !state.editingItems[idx].hidden;
    renderEditorList();
};

window.setActiveItem = (index) => {
    if (state._coverPasteActive) { state._coverPasteActive = false; renderEditorCover(); }
    const prima = state.activeEditorIndex;
    if (prima === index) return;
    state.activeEditorIndex = index;
    for (const id of [prima, index]) {
        const riga = document.getElementById('ed-row-' + id);
        if (!riga) continue;
        const attiva = index === id;
        riga.classList.toggle('ed-attiva', attiva);
        const pulsante = riga.querySelector('.ed-incolla');
        pulsante.setAttribute('aria-pressed', attiva);
        pulsante.querySelector('span').textContent = attiva ? 'Pronta per incollare' : 'Incolla qui';
    }
};

// --- IMAGE UPLOAD ---
window.triggerItemUpload = (index) => {
    setActiveItem(index);
    const carta = state.editingItems[index];
    const editVariant = state._editingVariant || 0;
    let input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.style.display = 'none';
    input.onchange = (e) => {
        if (e.target.files[0]) {
            const r = new FileReader();
            r.onload = async (ev) => {
                const compressed = await compressDataUrl(ev.target.result, getEditingImageQuality());
                if (!state.editingItems.includes(carta)) return;
                setItemVariantUrl(carta, editVariant, compressed);
                renderEditorList();
            };
            r.readAsDataURL(e.target.files[0]);
        }
    };
    document.body.appendChild(input); input.click();
    setTimeout(() => document.body.removeChild(input), 1000);
};

// --- BULK UPLOAD ---
window.bulkUploadImages = async (input) => {
    const files = Array.from(input.files || []);
    if (!files.length) return;
    input.value = '';
    input.disabled = true;
    const salva = document.getElementById('ed-salva');
    const feedback = document.getElementById('ed-feedback');
    const carte = state.editingItems;
    const variante = state._editingVariant || 0;
    const preset = getEditingImageQuality();
    salva.disabled = true;
    feedback.textContent = 'Caricamento delle immagini…';
    let caricate = 0;
    try {
        for (const file of files) {
            if (state.editingItems !== carte || !document.getElementById('modal-editor').classList.contains('open')) return;
            try {
                const contenuto = await new Promise((resolve, reject) => {
                    const lettore = new FileReader();
                    lettore.onload = () => resolve(lettore.result);
                    lettore.onerror = reject;
                    lettore.readAsDataURL(file);
                });
                const url = await compressDataUrl(contenuto, preset);
                const label = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ').trim();
                const esistente = variante && carte.find(carta => carta.label.toLowerCase().trim() === label.toLowerCase());
                if (esistente) setItemVariantUrl(esistente, variante, url);
                else {
                    const nuova = { label, url: null, hidden: false };
                    setItemVariantUrl(nuova, variante, url);
                    carte.push(nuova);
                }
                caricate++;
            } catch (errore) {
                console.error('Lettura immagine:', errore);
            }
        }
        if (state.editingItems === carte && document.getElementById('modal-editor').classList.contains('open')) {
            document.getElementById('ed-cerca').value = '';
            document.getElementById('ed-filtro').value = 'tutte';
            renderEditorList();
            feedback.textContent = caricate + ' di ' + files.length + ' immagini caricate.';
        }
    } finally {
        input.disabled = false;
        salva.disabled = false;
    }
};

// --- AUDIO UPLOAD ---
window.triggerAudioUpload = (index) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.style.display = 'none';
    input.onchange = (e) => {
        if (e.target.files[0]) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                state.editingItems[index].audio = ev.target.result;
                renderEditorList();
            };
            reader.readAsDataURL(e.target.files[0]);
        }
    };
    document.body.appendChild(input);
    input.click();
    setTimeout(() => document.body.removeChild(input), 1000);
};

// --- ZOOM AREA EDITOR ---
window.openZoomEditor = (index) => {
    const item = state.editingItems[index];
    if (!item.url) {
        alert("Carica prima un'immagine per questo item.");
        return;
    }

    // Create modal overlay
    const modal = document.createElement('div');
    modal.id = 'zoom-area-modal';
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.9); z-index:20000; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:20px;';

    const currentArea = item.zoomArea || null;

    modal.innerHTML = `
        <div style="color:#fff; margin-bottom:15px; text-align:center;">
            <h3 style="margin:0 0 5px 0;"><i class="fa-solid fa-crop"></i> Definisci Area Zoom</h3>
            <p style="margin:0; opacity:0.7; font-size:0.85rem;">Trascina sull'immagine per selezionare l'area da zoomare</p>
        </div>
        <div id="zoom-editor-container" style="position:relative; max-width:90vw; max-height:60vh; display:inline-block; cursor:crosshair; touch-action:none;">
            <img id="zoom-editor-img" src="${item.url}" style="max-width:90vw; max-height:60vh; display:block; border-radius:8px; user-select:none;" draggable="false">
            <div id="zoom-selection-rect" style="position:absolute; border:3px dashed #f59e0b; background:rgba(245,158,11,0.15); display:none; pointer-events:none;"></div>
            ${currentArea ? `<div id="zoom-existing-rect" style="position:absolute; border:2px solid #10b981; background:rgba(16,185,129,0.15); left:${currentArea.x}%; top:${currentArea.y}%; width:${currentArea.w}%; height:${currentArea.h}%; pointer-events:none;"></div>` : ''}
        </div>
        <div style="display:flex; gap:10px; margin-top:15px;">
            <button id="zoom-save-btn" class="btn btn-success" style="padding:10px 20px;" ${currentArea ? '' : 'disabled style="padding:10px 20px; opacity:0.5;"'}>
                <i class="fa-solid fa-check"></i> Salva Area
            </button>
            ${currentArea ? '<button class="btn btn-danger" style="padding:10px 20px;" onclick="clearZoomArea(' + index + ')"><i class="fa-solid fa-trash"></i> Rimuovi</button>' : ''}
            <button class="btn btn-ghost" style="padding:10px 20px;" onclick="closeZoomEditor()">
                <i class="fa-solid fa-xmark"></i> Annulla
            </button>
        </div>
    `;

    document.body.appendChild(modal);

    // Setup drag selection
    const container = document.getElementById('zoom-editor-container');
    const img = document.getElementById('zoom-editor-img');
    const rect = document.getElementById('zoom-selection-rect');
    let startX = 0, startY = 0, isDragging = false;
    let selArea = currentArea ? { ...currentArea } : null;

    const getRelPos = (e) => {
        const touch = e.touches ? e.touches[0] : e;
        const r = img.getBoundingClientRect();
        return {
            x: Math.max(0, Math.min(100, ((touch.clientX - r.left) / r.width) * 100)),
            y: Math.max(0, Math.min(100, ((touch.clientY - r.top) / r.height) * 100))
        };
    };

    const onStart = (e) => {
        e.preventDefault();
        isDragging = true;
        const pos = getRelPos(e);
        startX = pos.x;
        startY = pos.y;
        rect.style.display = 'block';
        const existing = document.getElementById('zoom-existing-rect');
        if (existing) existing.style.display = 'none';
    };

    const onMove = (e) => {
        if (!isDragging) return;
        e.preventDefault();
        const pos = getRelPos(e);
        const left = Math.min(startX, pos.x);
        const top = Math.min(startY, pos.y);
        const width = Math.abs(pos.x - startX);
        const height = Math.abs(pos.y - startY);
        rect.style.left = left + '%';
        rect.style.top = top + '%';
        rect.style.width = width + '%';
        rect.style.height = height + '%';
        selArea = { x: Math.round(left), y: Math.round(top), w: Math.round(width), h: Math.round(height) };
    };

    const onEnd = () => {
        isDragging = false;
        if (selArea && selArea.w > 2 && selArea.h > 2) {
            const saveBtn = document.getElementById('zoom-save-btn');
            if (saveBtn) { saveBtn.disabled = false; saveBtn.style.opacity = '1'; }
        }
    };

    container.addEventListener('mousedown', onStart);
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onEnd);
    container.addEventListener('touchstart', onStart, { passive: false });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);

    document.getElementById('zoom-save-btn').onclick = () => {
        if (selArea && selArea.w > 2 && selArea.h > 2) {
            state.editingItems[index].zoomArea = selArea;
            closeZoomEditor();
            renderEditorList();
        }
    };

    window._zoomEditorCleanup = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onEnd);
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onEnd);
    };
};

window.clearZoomArea = (index) => {
    delete state.editingItems[index].zoomArea;
    closeZoomEditor();
    renderEditorList();
};

window.closeZoomEditor = () => {
    if (window._zoomEditorCleanup) { window._zoomEditorCleanup(); window._zoomEditorCleanup = null; }
    const modal = document.getElementById('zoom-area-modal');
    if (modal) modal.remove();
};

// --- CATEGORY EDITOR ---
function populateEditorCategory(current) {
    const sel = document.getElementById('edit-set-category');
    if (!sel) return;
    const cats = [...new Set(state.savedSets.map(s => s.category).filter(Boolean))].sort();
    sel.innerHTML = '';
    if (!cats.includes(current) && current) {
        const opt = document.createElement('option');
        opt.value = current; opt.text = current; opt.selected = true;
        sel.appendChild(opt);
    }
    cats.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c; opt.text = c;
        if (c === current) opt.selected = true;
        sel.appendChild(opt);
    });
    const optNew = document.createElement('option');
    optNew.value = '__new__'; optNew.text = '+ Nuova categoria...';
    sel.appendChild(optNew);
    document.getElementById('edit-set-category-custom').style.display = 'none';
}

window.onEditCategoryChange = (sel) => {
    const custom = document.getElementById('edit-set-category-custom');
    if (sel.value === '__new__') { custom.style.display = ''; custom.focus(); }
    else { custom.style.display = 'none'; }
};

// --- SET COVER (thumb beside the set name; paste target like the items) ---
function renderEditorCover() {
    const box = document.getElementById('edit-cover-slot');
    if (!box) return;
    const cover = state._editingCoverImage;
    const active = !!state._coverPasteActive;
    box.innerHTML = `
        <div onclick="focusSetCover()" title="${cover ? 'Tocca, poi Ctrl+V per sostituire la copertina' : 'Tocca, poi Ctrl+V per incollare la copertina'}"
             style="position:relative; width:62px; height:62px; border-radius:10px; overflow:hidden; cursor:pointer;
                    border:2px ${active ? 'solid var(--accent-color)' : 'dashed rgba(var(--ink-rgb),0.22)'};
                    background:rgba(var(--shade-rgb),0.25); display:flex; align-items:center; justify-content:center;
                    ${active ? 'box-shadow:0 0 0 3px rgba(99,102,241,0.25);' : ''}">
            ${cover
                ? `<img src="${cover}" style="width:100%; height:100%; object-fit:cover;">`
                : `<i class="fa-solid fa-image" style="font-size:1.1rem; opacity:0.35;"></i>`}
            <span onclick="event.stopPropagation(); triggerSetCoverUpload();" title="Carica da file"
                  style="position:absolute; left:2px; bottom:2px; width:20px; height:20px; border-radius:6px; background:rgba(0,0,0,0.6);
                         display:flex; align-items:center; justify-content:center; font-size:0.6rem; color:#ddd;">
                <i class="fa-solid fa-folder-open"></i>
            </span>
            ${cover ? `<span onclick="event.stopPropagation(); removeEditorCover();" title="Rimuovi copertina"
                  style="position:absolute; right:2px; top:2px; width:20px; height:20px; border-radius:6px; background:rgba(0,0,0,0.6);
                         display:flex; align-items:center; justify-content:center; font-size:0.6rem; color:var(--danger-color);">
                <i class="fa-solid fa-xmark"></i>
            </span>` : ''}
        </div>`;
    const hint = document.getElementById('edit-cover-hint');
    if (hint) {
        hint.innerHTML = active
            ? '<span style="color:var(--accent-color);"><i class="fa-solid fa-paste"></i> Premi <b>Ctrl+V</b> per incollare la copertina</span>'
            : (cover ? 'Copertina impostata &middot; tocca l\'anteprima per sostituirla' : 'Copertina del set &middot; tocca per incollare o carica un file');
    }
}
window.renderEditorCover = renderEditorCover;

// Make the cover the active paste target (and deselect any active item, so
// Ctrl+V doesn't land on an item image instead).
window.focusSetCover = () => {
    state._coverPasteActive = true;
    if (state.activeEditorIndex !== null && state.activeEditorIndex !== undefined) {
        state.activeEditorIndex = null;
        renderEditorList();
    }
    renderEditorCover();
};

window.setEditorCover = async (dataUrl) => {
    state._editingCoverImage = await _resizeSetCover(dataUrl, 400);
    renderEditorCover();
};

window.removeEditorCover = () => {
    state._editingCoverImage = null;
    renderEditorCover();
};

window.triggerSetCoverUpload = () => {
    state._coverPasteActive = true;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.style.display = 'none';
    input.onchange = (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = (ev) => setEditorCover(ev.target.result);
        r.readAsDataURL(f);
    };
    document.body.appendChild(input);
    input.click();
    setTimeout(() => input.remove(), 1000);
};

// Covers are decorative: keep them small regardless of the set's image quality.
function _resizeSetCover(dataUrl, maxSize) {
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            c.getContext('2d').drawImage(img, 0, 0, w, h);
            resolve(c.toDataURL('image/webp', 0.82));
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
    });
}

// --- PASTE HANDLER ---
async function handlePaste(e) {
    // Patient photo paste (when patient dropdown is open and a target is set)
    if (window._patientPhotoTarget) {
        const items = (e.clipboardData || e.originalEvent.clipboardData).items;
        for (const item of items) {
            if (item.type.indexOf('image') === 0) {
                e.preventDefault();
                const blob = item.getAsFile();
                const r = new FileReader();
                r.onload = async (event) => {
                    await savePatientPhoto(window._patientPhotoTarget, event.target.result);
                    window._patientPhotoTarget = null;
                };
                r.readAsDataURL(blob);
                return;
            }
        }
    }

    // Editor paste (variant-aware)
    if (!document.getElementById('modal-editor').classList.contains('open')) return;

    // Set cover paste (the cover slot beside the name is the active target)
    if (state._coverPasteActive) {
        const cItems = (e.clipboardData || e.originalEvent.clipboardData).items;
        for (const it of cItems) {
            if (it.type.indexOf('image') === 0) {
                e.preventDefault();
                const r = new FileReader();
                r.onload = (ev) => setEditorCover(ev.target.result);
                r.readAsDataURL(it.getAsFile());
                return;
            }
        }
    }

    const carta = state.editingItems[state.activeEditorIndex];
    if (!carta) return;
    const items = (e.clipboardData || e.originalEvent.clipboardData).items;
    const editVariant = state._editingVariant || 0;
    for (const item of items) {
        if (item.type.indexOf('image') === 0) {
            e.preventDefault();
            const blob = item.getAsFile();
            const r = new FileReader();
            r.onload = async (event) => {
                const compressed = await compressDataUrl(event.target.result, getEditingImageQuality());
                if (!state.editingItems.includes(carta)) return;
                setItemVariantUrl(carta, editVariant, compressed);
                renderEditorList();
            };
            r.readAsDataURL(blob);
        }
    }
}

// === SET VARIANT SYSTEM ===
// Helper: get the URL for a specific variant of an item
function getItemVariantUrl(item, variantIndex) {
    if (!variantIndex || variantIndex === 0) return item.url;
    if (item.variantUrls && item.variantUrls[variantIndex]) return item.variantUrls[variantIndex];
    return item.url; // fallback to base
}
window.getItemVariantUrl = getItemVariantUrl;

// Does this item have a picture of its OWN for the variant? Use this — never
// getItemVariantUrl() — whenever the answer drives a count, a badge or a
// "what's missing" decision: getItemVariantUrl() falls back to the base image,
// so it answers "will something be shown", not "is this variant covered".
function hasOwnVariantImage(item, variantIndex) {
    if (!item) return false;
    if (!variantIndex || variantIndex === 0) return !!item.url;
    return !!(item.variantUrls && item.variantUrls[variantIndex]);
}
window.hasOwnVariantImage = hasOwnVariantImage;

// --- Per-variant cut-outs -------------------------------------------------
// Each variant is a DIFFERENT picture, so it needs its OWN cut-out. Base keeps
// item.maskedUrl; variants store theirs in item.variantMaskedUrls[index].
function getItemVariantMasked(item, variantIndex) {
    if (!item) return null;
    if (!variantIndex || variantIndex === 0) return item.maskedUrl || null;
    return (item.variantMaskedUrls && item.variantMaskedUrls[variantIndex]) || null;
}
window.getItemVariantMasked = getItemVariantMasked;

function setItemVariantMasked(item, variantIndex, url) {
    if (!item) return;
    if (!variantIndex || variantIndex === 0) {
        if (url) item.maskedUrl = url; else delete item.maskedUrl;
        return;
    }
    if (url) {
        if (!item.variantMaskedUrls) item.variantMaskedUrls = {};
        item.variantMaskedUrls[variantIndex] = url;
    } else if (item.variantMaskedUrls) {
        delete item.variantMaskedUrls[variantIndex];
        if (Object.keys(item.variantMaskedUrls).length === 0) delete item.variantMaskedUrls;
    }
}
window.setItemVariantMasked = setItemVariantMasked;

// Resolve the image an item shows for a variant, honouring the cut-out
// preference — used by the modes at play time.
function itemVariantDisplayUrl(item, variantIndex) {
    const masked = getItemVariantMasked(item, variantIndex);
    if (masked && typeof getUseScontornoEverywhere === 'function' && getUseScontornoEverywhere()) return masked;
    return getItemVariantUrl(item, variantIndex);
}
window.itemVariantDisplayUrl = itemVariantDisplayUrl;

// Helper: set the URL for a specific variant of an item
function setItemVariantUrl(item, variantIndex, url) {
    if (!variantIndex || variantIndex === 0) {
        item.url = url;
    } else {
        if (!item.variantUrls) item.variantUrls = {};
        item.variantUrls[variantIndex] = url;
    }
}
window.setItemVariantUrl = setItemVariantUrl;

// --- Repair of variant data written by older builds -----------------------
// There was a window (per-variant cut-outs shipped before per-variant pictures)
// in which a picture pasted or generated with a variant open was written to the
// item's BASE url, while its cut-out and its pre-highlight original were already
// filed under the variant. The variant then looks right in the editor — the
// preview falls back to the base picture, and the cut-out really is the new one —
// but it owns no picture, so the modes play the base images.
//
// Those orphans are recognisable, and the picture they were made from is known:
//   variantOriginalUrls[v]  is literally this variant's own picture before the
//                           highlight step, so it can be adopted as-is;
//   variantMaskedUrls[v]    was cut out of whatever item.url held at the time,
//                           which is the picture the editor is showing.
function diagnoseVariantData(items, v) {
    const report = { ok: [], fromOriginal: [], fromBase: [], empty: [] };
    if (!v) return report;
    (items || []).forEach((item, idx) => {
        const entry = { idx, label: item.label || `#${idx + 1}` };
        if (hasOwnVariantImage(item, v)) { report.ok.push(entry); return; }
        if (item.variantOriginalUrls && item.variantOriginalUrls[v]) { report.fromOriginal.push(entry); return; }
        if (item.variantMaskedUrls && item.variantMaskedUrls[v] && item.url) { report.fromBase.push(entry); return; }
        report.empty.push(entry);
    });
    return report;
}
window.diagnoseVariantData = diagnoseVariantData;

window.repairVariantData = async () => {
    const v = state._editingVariant || 0;
    if (!v) return;
    const diag = diagnoseVariantData(state.editingItems, v);
    const n = diag.fromOriginal.length + diag.fromBase.length;
    if (n === 0) return;

    const vName = (state._editingVariantNames || [])[v - 1] || ('Variante ' + v);
    const sample = [...diag.fromOriginal, ...diag.fromBase].slice(0, 6).map(e => e.label).join(', ');
    const msg = `Registrare in "${vName}" l'immagine che stai gia' vedendo, per ${n} item?\n\n`
        + `${sample}${n > 6 ? `, +${n - 6} altri` : ''}\n\n`
        + `Da questo momento le attivita' useranno quell'immagine (e il suo scontorno) invece di ripiegare sulla base. `
        + `Le immagini base non vengono toccate. Nulla e' definitivo finche' non premi Salva.`;
    const ok = (typeof themedConfirm === 'function') ? await themedConfirm(msg) : confirm(msg);
    if (!ok) return;

    diag.fromOriginal.forEach(e => {
        const item = state.editingItems[e.idx];
        setItemVariantUrl(item, v, item.variantOriginalUrls[v]);
    });
    diag.fromBase.forEach(e => {
        const item = state.editingItems[e.idx];
        setItemVariantUrl(item, v, item.url);
    });

    renderVariantEditor();
    renderEditorList();
    if (typeof _showImportToast === 'function') _showImportToast(`${n} item riparati in ${vName} \u2014 premi Salva per confermare`);
    else alert(`${n} item riparati in ${vName} \u2014 premi Salva per confermare.`);
};

// Render variant editor UI in the editor modal
function renderVariantEditor() {
    const container = document.getElementById('edit-variant-container');
    if (!container) return;
    const names = state._editingVariantNames || [];
    const activeVar = state._editingVariant || 0;

    const base = `<option value="0" ${activeVar === 0 ? 'selected' : ''}>Immagini base</option>`;
    const opzioni = names.map((nome, indice) => `<option value="${indice + 1}" ${activeVar === indice + 1 ? 'selected' : ''}>${escapeHtml(nome)}</option>`);
    let html = `<div class="ed-varianti-riga">
        ${names.length ? `<label class="ed-campo">Immagini in modifica
            <select onchange="selectEditingVariant(Number(this.value))">${base}${opzioni.join('')}</select>
        </label>` : ''}
        <button type="button" class="btn btn-ghost" onclick="addVariant()">Aggiungi variante</button>
        ${activeVar > 0 ? `
            <button type="button" class="btn btn-ghost" onclick="renameVariant(${activeVar - 1})">Rinomina</button>
            <button type="button" class="btn btn-ghost ed-elimina" onclick="removeVariant(${activeVar - 1})">Elimina variante</button>
        ` : ''}
    </div>`;

    if (activeVar > 0) {
        html += '<p class="ed-nota">Le immagini che carichi vanno nella variante selezionata.</p>';
        const diag = diagnoseVariantData(state.editingItems, activeVar);
        const repairable = diag.fromOriginal.length + diag.fromBase.length;
        if (repairable > 0) {
            html += `<div style="margin-top:6px; font-size:0.75rem; color:var(--warning-color); background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.3); padding:8px 10px; border-radius:8px; display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
                <span style="flex:1; min-width:220px;">
                    <i class="fa-solid fa-screwdriver-wrench"></i> <b>${repairable}</b> item hanno lo scontorno di questa variante ma nessuna immagine registrata:
                    salvati da una versione precedente, che scriveva l&rsquo;immagine sulla base. In attivit&agrave; mostrano l&rsquo;immagine base.
                </span>
                <button class="btn btn-sm" onclick="repairVariantData()" style="background:var(--warning-color); color:#000; padding:5px 12px; font-size:0.75rem; white-space:nowrap;">
                    <i class="fa-solid fa-wand-magic-sparkles"></i> Ripara ${repairable} item
                </button>
            </div>`;
        }
    }

    container.innerHTML = html;
}
window.renderVariantEditor = renderVariantEditor;

window.selectEditingVariant = (idx) => {
    state._editingVariant = idx;
    renderVariantEditor();
    renderEditorList();
};

window.addVariant = async () => {
    const name = await themedPrompt('Nome della variante:', `Variante ${(state._editingVariantNames || []).length + 1}`);
    if (!name) return;
    if (!state._editingVariantNames) state._editingVariantNames = [];
    state._editingVariantNames.push(name.trim());
    // Switch to the new variant for editing
    state._editingVariant = state._editingVariantNames.length;
    renderVariantEditor();
    renderEditorList();
};

window.renameVariant = async (index) => {
    const current = state._editingVariantNames[index];
    const newName = await themedPrompt('Rinomina variante:', current);
    if (newName !== null && newName.trim()) {
        state._editingVariantNames[index] = newName.trim();
        renderVariantEditor();
    }
};

window.removeVariant = async (index) => {
    const name = state._editingVariantNames[index];
    if (!await themedConfirm(`Eliminare la variante "${name}" e tutte le sue immagini?`)) return;
    const vIdx = index + 1;
    // Remove variant images from all items
    state.editingItems.forEach(item => {
        if (item.variantUrls) {
            delete item.variantUrls[vIdx];
            // Re-index higher variants
            const newVarUrls = {};
            for (const [k, v] of Object.entries(item.variantUrls)) {
                const ki = parseInt(k);
                if (ki > vIdx) newVarUrls[ki - 1] = v;
                else if (ki < vIdx) newVarUrls[ki] = v;
            }
            item.variantUrls = Object.keys(newVarUrls).length > 0 ? newVarUrls : undefined;
            if (item.variantUrls && Object.keys(item.variantUrls).length === 0) delete item.variantUrls;
        }
    });
    state._editingVariantNames.splice(index, 1);
    // Reset editing variant if it was the deleted one
    if (state._editingVariant === vIdx) state._editingVariant = 0;
    else if (state._editingVariant > vIdx) state._editingVariant--;
    renderVariantEditor();
    renderEditorList();
};
