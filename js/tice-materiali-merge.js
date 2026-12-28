/**
 * Fusione pura (3-way semplificata su base remota + modifiche locali) per i set
 * di materiali del Centro TICE. Nessuna dipendenza dal DOM o dalla rete:
 * provabile direttamente in Node (`tools/test-tice-materiali-merge.js`).
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.TiceMaterialiMerge = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';

    function clona(v) {
        if (v === null || v === undefined || typeof v !== 'object') return v;
        if (Array.isArray(v)) return v.map(clona);
        const o = {};
        const keys = Object.keys(v);
        for (let i = 0; i < keys.length; i++) o[keys[i]] = clona(v[keys[i]]);
        return o;
    }

    function unisciListaStringhe(base, aggiunte) {
        const out = [];
        const visti = new Set();
        const aggiungi = (arr) => {
            if (!Array.isArray(arr)) return;
            for (let i = 0; i < arr.length; i++) {
                const raw = arr[i];
                if (typeof raw !== 'string') continue;
                const s = raw.trim();
                if (!s) continue;
                const k = s.toLowerCase();
                if (!visti.has(k)) { visti.add(k); out.push(s); }
            }
        };
        aggiungi(base);
        aggiungi(aggiunte);
        return out;
    }

    function unisciVarianti(nomiRem, nomiLoc) {
        const names = [];
        const idxByKey = new Map();
        const remMap = {};
        const locMap = {};
        const pushList = (list, mapOut) => {
            if (!Array.isArray(list)) return;
            for (let i = 0; i < list.length; i++) {
                const name = String(list[i] == null ? '' : list[i]).trim() || ('Variante ' + (i + 1));
                const k = name.toLowerCase();
                let pos = idxByKey.get(k);
                if (pos === undefined) {
                    names.push(name);
                    pos = names.length; // 1-indexed come in variantUrls / variantMaskedUrls
                    idxByKey.set(k, pos);
                }
                mapOut[i + 1] = pos;
            }
        };
        pushList(nomiRem, remMap);
        pushList(nomiLoc, locMap);
        return { names, remMap, locMap };
    }

    function rimappaOggettoVarianti(src, mappa) {
        const out = {};
        if (!src || typeof src !== 'object') return out;
        Object.keys(src).forEach((k) => {
            const val = src[k];
            if (!val) return;
            const num = parseInt(k, 10);
            const dest = (!isNaN(num) && mappa[num]) ? String(mappa[num]) : k;
            out[dest] = val;
        });
        return out;
    }

    function chiaveItem(it) {
        if (!it || typeof it !== 'object') return '';
        if (it.id !== undefined && it.id !== null && String(it.id).trim() !== '') {
            return 'id:' + String(it.id).trim();
        }
        const testo = String(it.label || it.text || '').trim().toLowerCase();
        const ruolo = String(it.ruolo || '').trim().toLowerCase();
        if (!testo) return '';
        return 't:' + testo + '|' + ruolo;
    }

    function unisciItem(rem, loc, remMap, locMap) {
        const out = clona(rem);
        // Testi e flag: preferisce le modifiche locali se definite
        const campiTesto = ['label', 'text', 'soggetto', 'azione', 'ruolo', 'hint', 'note', 'seqIndex', 'hidden', 'zoomArea'];
        for (let i = 0; i < campiTesto.length; i++) {
            const k = campiTesto[i];
            if (loc[k] !== undefined && loc[k] !== null && loc[k] !== '') {
                out[k] = clona(loc[k]);
            }
        }
        if (loc.hidden !== undefined) out.hidden = !!loc.hidden;
        if (loc.id !== undefined && out.id === undefined) out.id = loc.id;

        // Media principali: non perdere mai foto, scontorni o audio aggiunti in parallelo
        out.url = loc.url || rem.url || '';
        if (loc.maskedUrl || rem.maskedUrl) out.maskedUrl = loc.maskedUrl || rem.maskedUrl;
        if (loc.audioUrl || rem.audioUrl) out.audioUrl = loc.audioUrl || rem.audioUrl;

        // Varianti: fonde slot remoti e locali usando la mappa dei nomi variante
        const vUrls = Object.assign(
            {},
            rimappaOggettoVarianti(rem.variantUrls, remMap),
            rimappaOggettoVarianti(loc.variantUrls, locMap)
        );
        if (Object.keys(vUrls).length) out.variantUrls = vUrls;
        else delete out.variantUrls;

        const vMasked = Object.assign(
            {},
            rimappaOggettoVarianti(rem.variantMaskedUrls, remMap),
            rimappaOggettoVarianti(loc.variantMaskedUrls, locMap)
        );
        if (Object.keys(vMasked).length) out.variantMaskedUrls = vMasked;
        else delete out.variantMaskedUrls;

        return out;
    }

    function unisciSet(remoto, locale) {
        if (!remoto && !locale) return null;
        if (!remoto) return clona(locale);
        if (!locale) return clona(remoto);

        const out = clona(remoto);
        if (locale.name && String(locale.name).trim()) out.name = locale.name;
        if (locale.category && String(locale.category).trim()) out.category = locale.category;
        if (locale.folder !== undefined) {
            if (locale.folder && String(locale.folder).trim()) out.folder = locale.folder;
            else delete out.folder;
        } else if (remoto.folder !== undefined) {
            out.folder = remoto.folder;
        }
        if (locale.imageQuality) out.imageQuality = locale.imageQuality;
        if (locale.sortOrder !== undefined) out.sortOrder = locale.sortOrder;
        if (locale.coverImage || remoto.coverImage) out.coverImage = locale.coverImage || remoto.coverImage;
        if (locale.date) out.date = locale.date;

        out.tags = unisciListaStringhe(remoto.tags, locale.tags);
        out.modes = unisciListaStringhe(remoto.modes, locale.modes);

        const { names, remMap, locMap } = unisciVarianti(remoto.variantNames, locale.variantNames);
        if (names.length) out.variantNames = names;
        else delete out.variantNames;

        const remItems = Array.isArray(remoto.items) ? remoto.items : [];
        const locItems = Array.isArray(locale.items) ? locale.items : [];
        const itemsOut = [];
        const indexByKey = new Map();

        for (let i = 0; i < remItems.length; i++) {
            const it = clona(remItems[i]);
            if (it.variantUrls) it.variantUrls = rimappaOggettoVarianti(it.variantUrls, remMap);
            if (it.variantMaskedUrls) it.variantMaskedUrls = rimappaOggettoVarianti(it.variantMaskedUrls, remMap);
            const k = chiaveItem(it);
            if (k && !indexByKey.has(k)) indexByKey.set(k, itemsOut.length);
            itemsOut.push(it);
        }

        for (let i = 0; i < locItems.length; i++) {
            const locIt = locItems[i];
            if (!locIt || typeof locIt !== 'object') continue;
            const k = chiaveItem(locIt);
            const pos = k ? indexByKey.get(k) : undefined;
            if (pos !== undefined) {
                itemsOut[pos] = unisciItem(itemsOut[pos], locIt, remMap, locMap);
            } else {
                const nuovo = clona(locIt);
                if (nuovo.variantUrls) nuovo.variantUrls = rimappaOggettoVarianti(nuovo.variantUrls, locMap);
                if (nuovo.variantMaskedUrls) nuovo.variantMaskedUrls = rimappaOggettoVarianti(nuovo.variantMaskedUrls, locMap);
                if (k) indexByKey.set(k, itemsOut.length);
                itemsOut.push(nuovo);
            }
        }

        out.items = itemsOut;
        return out;
    }

    // --- quali set scaricare e quali sono spariti dal centro (js/tice-centro.js) ---
    // tolti = id eliminati apposta da questo dispositivo: non si riscaricano da soli. aperto(set) = in modifica adesso.
    function daScaricare(remoti, locali, tolti, aperto) {
        return Object.keys(remoti || {}).filter((id) => {
            const loc = locali.find((s) => s.centro && s.centro.id === id);
            if (!loc) return !tolti.has(id);
            if (aperto && aperto(loc)) return false;
            return remoti[id].versione > (loc.centro.versione || 0);
        });
    }
    // Set che erano nel centro e non ci sono più. Un indice vuoto potrebbe essere un errore: allora non si propone niente.
    function rimossiDalCentro(remoti, locali, tenuti) {
        if (!Object.keys(remoti || {}).length) return [];
        return locali.filter((s) => s.centro && s.centro.id && s.centro.versione > 0 && !remoti[s.centro.id] && !tenuti.has(String(s.centro.id)));
    }

    return { unisciSet, daScaricare, rimossiDalCentro };
});
