// === DB MANAGER ===
const DB_NAME = 'StimolatoreLessicaleDB';
const DB_VERSION = 6; // v6: added media store for binary Blobs
const STORE_SETS = 'sets';
const STORE_PATIENTS = 'patients';
const STORE_TAG_IMAGES = 'tagImages';
const STORE_MEDIA = 'media';
const MEDIA_REF_PREFIX = 'idb-blob://';
const _MEDIA_DATA_RE = /^data:(image|audio)\/[^;]+;base64,/i;
const _ITEM_MEDIA_FIELDS = ['url', 'maskedUrl', 'originalUrl', 'frontMaskUrl', 'audio'];
const _ITEM_MEDIA_MAPS = ['variantUrls', 'variantMaskedUrls', 'variantOriginalUrls', 'variants'];

class DB {
    static open() {
        if (DB._connPromise) return DB._connPromise;
        DB._connPromise = new Promise((res, rej) => {
            const r = indexedDB.open(DB_NAME, DB_VERSION);
            r.onupgradeneeded = e => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_SETS)) db.createObjectStore(STORE_SETS, { keyPath: 'id' });
                if (!db.objectStoreNames.contains(STORE_PATIENTS)) db.createObjectStore(STORE_PATIENTS, { keyPath: 'id' });
                if (!db.objectStoreNames.contains(STORE_TAG_IMAGES)) db.createObjectStore(STORE_TAG_IMAGES, { keyPath: 'tag' });
                if (!db.objectStoreNames.contains(STORE_MEDIA)) db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
            };
            r.onsuccess = e => {
                const db = e.target.result;
                db.onclose = () => { DB._connPromise = null; };
                db.onversionchange = () => { try { db.close(); } catch (_) {} DB._connPromise = null; };
                res(db);
            };
            r.onerror = e => {
                DB._connPromise = null;
                rej(e.target.error);
            };
        });
        return DB._connPromise;
    }
    // Wrap an IDBRequest so failures (quota, corruption) REJECT instead of
    // hanging the awaiting import/save forever.
    static _p(request, map) {
        return new Promise((res, rej) => {
            request.onsuccess = () => res(map ? map(request.result) : request.result);
            request.onerror = () => rej(request.error || new Error('Errore IndexedDB'));
        });
    }
    static _txDone(tx) {
        return new Promise((res, rej) => {
            tx.oncomplete = () => res(true);
            tx.onerror = () => rej(tx.error || new Error('Errore IndexedDB'));
            tx.onabort = () => rej(tx.error || new Error('Transazione annullata (quota?)'));
        });
    }
    // --- Media Blob helpers ---
    static _isDataMediaUrl(v) {
        return typeof v === 'string' && _MEDIA_DATA_RE.test(v);
    }
    static _isBlobUrl(v) {
        return typeof v === 'string' && v.startsWith('blob:');
    }
    static _isMediaRef(v) {
        return typeof v === 'string' && v.startsWith(MEDIA_REF_PREFIX);
    }
    static _dataUrlToBlob(dataUrl) {
        if (!DB._isDataMediaUrl(dataUrl)) return null;
        const comma = dataUrl.indexOf(',');
        if (comma < 0) return null;
        const header = dataUrl.slice(0, comma);
        const mimeMatch = /^data:([^;]+);base64$/i.exec(header);
        if (!mimeMatch) return null;
        try {
            const bin = atob(dataUrl.slice(comma + 1));
            const len = bin.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
            const mime = mimeMatch[1];
            return { blob: new Blob([bytes], { type: mime }), bytes, mime };
        } catch (_) {
            return null;
        }
    }
    static _blobToDataUrl(blob) {
        return new Promise((res, rej) => {
            const fr = new FileReader();
            fr.onload = () => res(fr.result);
            fr.onerror = () => rej(fr.error || new Error('Lettura Blob fallita'));
            fr.readAsDataURL(blob);
        });
    }
    static async _hashBlobBytes(bytes) {
        if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
            try {
                const digest = await crypto.subtle.digest('SHA-256', bytes);
                const arr = new Uint8Array(digest);
                let hex = '';
                for (let i = 0; i < 12; i++) hex += arr[i].toString(16).padStart(2, '0');
                return 'm_' + bytes.length + '_' + hex;
            } catch (_) { /* fallback to FNV-1a */ }
        }
        let h1 = 0x811c9dc5;
        let h2 = 0x811c9dc5;
        for (let i = 0; i < bytes.length; i++) {
            const b = bytes[i];
            h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
            h2 = Math.imul(h2 ^ ((b + i) & 0xff), 0x01000193) >>> 0;
        }
        return 'm_' + bytes.length + '_' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
    }
    static _cacheBlob(id, blob) {
        DB._blobSizeCache.set(id, blob ? blob.size : 0);
        DB._blobTypeCache.set(id, (blob && blob.type) || '');
        if (DB._urlCache.has(id)) return DB._urlCache.get(id);
        if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && blob) {
            const url = URL.createObjectURL(blob);
            DB._urlCache.set(id, url);
            DB._blobUrlToId.set(url, id);
            return url;
        }
        return null;
    }
    static _revokeMediaId(id) {
        const url = DB._urlCache.get(id);
        if (url) {
            DB._blobUrlToId.delete(url);
            if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
                try { URL.revokeObjectURL(url); } catch (_) {}
            }
        }
        DB._urlCache.delete(id);
        DB._blobSizeCache.delete(id);
        DB._blobTypeCache.delete(id);
    }
    static getMediaMime(url) {
        if (!DB._isBlobUrl(url)) return null;
        const id = DB._blobUrlToId.get(url);
        return id ? (DB._blobTypeCache.get(id) || null) : null;
    }
    static getMediaSize(url) {
        if (!DB._isBlobUrl(url)) return 0;
        const id = DB._blobUrlToId.get(url);
        return id ? (DB._blobSizeCache.get(id) || 0) : 0;
    }
    static async _transformSetMedia(set, transformFn) {
        if (!set || typeof set !== 'object') return set;
        const out = { ...set };
        if (typeof out.coverImage === 'string') {
            out.coverImage = await transformFn(out.coverImage);
        }
        if (Array.isArray(set.items)) {
            const newItems = new Array(set.items.length);
            for (let i = 0; i < set.items.length; i++) {
                const orig = set.items[i];
                if (!orig || typeof orig !== 'object') { newItems[i] = orig; continue; }
                const item = { ...orig };
                for (let f = 0; f < _ITEM_MEDIA_FIELDS.length; f++) {
                    const key = _ITEM_MEDIA_FIELDS[f];
                    if (typeof item[key] === 'string') {
                        item[key] = await transformFn(item[key]);
                    }
                }
                for (let m = 0; m < _ITEM_MEDIA_MAPS.length; m++) {
                    const key = _ITEM_MEDIA_MAPS[m];
                    const val = orig[key];
                    if (!val || typeof val !== 'object') continue;
                    if (Array.isArray(val)) {
                        const arr = new Array(val.length);
                        for (let j = 0; j < val.length; j++) {
                            arr[j] = (typeof val[j] === 'string') ? await transformFn(val[j]) : val[j];
                        }
                        item[key] = arr;
                    } else {
                        const mapCopy = { ...val };
                        const keys = Object.keys(mapCopy);
                        for (let j = 0; j < keys.length; j++) {
                            const k = keys[j];
                            if (typeof mapCopy[k] === 'string') {
                                mapCopy[k] = await transformFn(mapCopy[k]);
                            }
                        }
                        item[key] = mapCopy;
                    }
                }
                newItems[i] = item;
            }
            out.items = newItems;
        }
        return out;
    }
    static _visitSetMediaStrings(set, fn) {
        if (!set || typeof set !== 'object') return;
        if (typeof set.coverImage === 'string') fn(set.coverImage);
        if (!Array.isArray(set.items)) return;
        for (let i = 0; i < set.items.length; i++) {
            const item = set.items[i];
            if (!item || typeof item !== 'object') continue;
            for (let f = 0; f < _ITEM_MEDIA_FIELDS.length; f++) {
                const v = item[_ITEM_MEDIA_FIELDS[f]];
                if (typeof v === 'string') fn(v);
            }
            for (let m = 0; m < _ITEM_MEDIA_MAPS.length; m++) {
                const map = item[_ITEM_MEDIA_MAPS[m]];
                if (!map || typeof map !== 'object') continue;
                const vals = Array.isArray(map) ? map : Object.values(map);
                for (let j = 0; j < vals.length; j++) {
                    if (typeof vals[j] === 'string') fn(vals[j]);
                }
            }
        }
    }
    static _collectMediaIds(sets) {
        const ids = new Set();
        for (let i = 0; i < sets.length; i++) {
            DB._visitSetMediaStrings(sets[i], v => {
                if (DB._isMediaRef(v)) ids.add(v.slice(MEDIA_REF_PREFIX.length));
            });
        }
        return ids;
    }
    static async _hydrateSets(sets) {
        if (!sets || !sets.length) return sets || [];
        const needed = [];
        const seen = new Set();
        for (let i = 0; i < sets.length; i++) {
            DB._visitSetMediaStrings(sets[i], v => {
                if (DB._isMediaRef(v)) {
                    const id = v.slice(MEDIA_REF_PREFIX.length);
                    if (!DB._urlCache.has(id) && !seen.has(id)) {
                        seen.add(id);
                        needed.push(id);
                    }
                }
            });
        }
        if (needed.length > 0) {
            const db = await DB.open();
            const tx = db.transaction(STORE_MEDIA, 'readonly');
            const store = tx.objectStore(STORE_MEDIA);
            await Promise.all(needed.map(id =>
                DB._p(store.get(id)).then(rec => {
                    if (rec && rec.blob) DB._cacheBlob(rec.id, rec.blob);
                }).catch(() => null)
            ));
        }
        const hydrated = new Array(sets.length);
        for (let i = 0; i < sets.length; i++) {
            hydrated[i] = await DB._transformSetMedia(sets[i], v => {
                if (DB._isMediaRef(v)) {
                    const id = v.slice(MEDIA_REF_PREFIX.length);
                    return DB._urlCache.get(id) || v;
                }
                return v;
            });
        }
        return hydrated;
    }
    static async _getMediaRecord(id) {
        const db = await DB.open();
        return DB._p(db.transaction(STORE_MEDIA, 'readonly').objectStore(STORE_MEDIA).get(id), v => v || null);
    }
    // Sets
    static async getAllSets() {
        const db = await DB.open();
        const raw = await DB._p(db.transaction(STORE_SETS, 'readonly').objectStore(STORE_SETS).getAll(), v => v || []);
        return DB._hydrateSets(raw);
    }
    static async saveSet(set) {
        const newBlobs = new Map();
        const slim = await DB._transformSetMedia(set, async v => {
            if (DB._isMediaRef(v)) return v;
            if (DB._isBlobUrl(v)) {
                const knownId = DB._blobUrlToId.get(v);
                if (knownId) return MEDIA_REF_PREFIX + knownId;
                try {
                    const resp = await fetch(v);
                    const blob = await resp.blob();
                    const bytes = new Uint8Array(await blob.arrayBuffer());
                    const id = await DB._hashBlobBytes(bytes);
                    if (!DB._urlCache.has(id) && !newBlobs.has(id)) {
                        newBlobs.set(id, { id, blob, type: blob.type || '', size: blob.size });
                    }
                    DB._urlCache.set(id, v);
                    DB._blobUrlToId.set(v, id);
                    DB._blobSizeCache.set(id, blob.size);
                    DB._blobTypeCache.set(id, blob.type || '');
                    return MEDIA_REF_PREFIX + id;
                } catch (_) {
                    return v;
                }
            }
            if (DB._isDataMediaUrl(v)) {
                const parsed = DB._dataUrlToBlob(v);
                if (!parsed) return v;
                const id = await DB._hashBlobBytes(parsed.bytes);
                if (!DB._urlCache.has(id) && !newBlobs.has(id)) {
                    newBlobs.set(id, { id, blob: parsed.blob, type: parsed.mime, size: parsed.blob.size });
                }
                DB._cacheBlob(id, parsed.blob);
                return MEDIA_REF_PREFIX + id;
            }
            return v;
        });

        const db = await DB.open();
        if (newBlobs.size > 0) {
            const tx = db.transaction([STORE_MEDIA, STORE_SETS], 'readwrite');
            const mediaStore = tx.objectStore(STORE_MEDIA);
            for (const rec of newBlobs.values()) mediaStore.put(rec);
            tx.objectStore(STORE_SETS).put(slim);
            return DB._txDone(tx);
        }
        return DB._p(db.transaction(STORE_SETS, 'readwrite').objectStore(STORE_SETS).put(slim), () => true);
    }
    static async deleteSet(id) {
        const db = await DB.open();
        await DB._p(db.transaction(STORE_SETS, 'readwrite').objectStore(STORE_SETS).delete(id), () => true);
        DB.pruneUnusedMedia().catch(() => {});
        return true;
    }
    static async getSet(id) {
        const db = await DB.open();
        const raw = await DB._p(db.transaction(STORE_SETS, 'readonly').objectStore(STORE_SETS).get(id), v => v || null);
        if (!raw) return null;
        const [hydrated] = await DB._hydrateSets([raw]);
        return hydrated;
    }
    static async getAllSetIds() {
        const db = await DB.open();
        return DB._p(db.transaction(STORE_SETS, 'readonly').objectStore(STORE_SETS).getAllKeys(), v => v || []);
    }
    // Public media utilities
    static async resolveToDataUrl(url) {
        if (!url || typeof url !== 'string') return url;
        if (url.startsWith('data:')) return url;
        if (DB._isMediaRef(url)) {
            const id = url.slice(MEDIA_REF_PREFIX.length);
            const rec = await DB._getMediaRecord(id);
            if (!rec || !rec.blob) return url;
            return DB._blobToDataUrl(rec.blob);
        }
        if (DB._isBlobUrl(url)) {
            const knownId = DB._blobUrlToId.get(url);
            if (knownId) {
                const rec = await DB._getMediaRecord(knownId);
                if (rec && rec.blob) return DB._blobToDataUrl(rec.blob);
            }
            const resp = await fetch(url);
            const blob = await resp.blob();
            return DB._blobToDataUrl(blob);
        }
        return url;
    }
    static async materializeSetDataUrls(set) {
        return DB._transformSetMedia(set, v => {
            if (DB._isBlobUrl(v) || DB._isMediaRef(v)) return DB.resolveToDataUrl(v);
            return v;
        });
    }
    static estimateSetBytes(set) {
        let total = 0;
        const seen = new Set();
        DB._visitSetMediaStrings(set, v => {
            if (DB._isBlobUrl(v)) {
                const id = DB._blobUrlToId.get(v);
                if (id && !seen.has(id)) {
                    seen.add(id);
                    total += DB._blobSizeCache.get(id) || 0;
                }
            } else if (DB._isMediaRef(v)) {
                const id = v.slice(MEDIA_REF_PREFIX.length);
                if (!seen.has(id)) {
                    seen.add(id);
                    total += DB._blobSizeCache.get(id) || 0;
                }
            }
        });
        try {
            total += JSON.stringify(set).length;
        } catch (_) { /* ignore */ }
        return total;
    }
    static async migrateAllSetsToBlobs() {
        const db = await DB.open();
        const rawSets = await DB._p(db.transaction(STORE_SETS, 'readonly').objectStore(STORE_SETS).getAll(), v => v || []);
        let migratedSets = 0;
        for (const raw of rawSets) {
            let hasLegacyData = false;
            DB._visitSetMediaStrings(raw, v => {
                if (DB._isDataMediaUrl(v)) hasLegacyData = true;
            });
            if (!hasLegacyData) continue;
            await DB.saveSet(raw);
            migratedSets++;
            await new Promise(r => setTimeout(r, 0));
        }
        const totalBlobs = await DB._p(db.transaction(STORE_MEDIA, 'readonly').objectStore(STORE_MEDIA).count(), v => v || 0);
        return { migratedSets, totalBlobs };
    }
    static async pruneUnusedMedia() {
        const db = await DB.open();
        const rawSets = await DB._p(db.transaction(STORE_SETS, 'readonly').objectStore(STORE_SETS).getAll(), v => v || []);
        const usedIds = DB._collectMediaIds(rawSets);
        const allKeys = await DB._p(db.transaction(STORE_MEDIA, 'readonly').objectStore(STORE_MEDIA).getAllKeys(), v => v || []);
        const orphans = allKeys.filter(k => !usedIds.has(k));
        if (!orphans.length) return 0;
        const tx = db.transaction(STORE_MEDIA, 'readwrite');
        const store = tx.objectStore(STORE_MEDIA);
        for (const k of orphans) {
            store.delete(k);
            DB._revokeMediaId(k);
        }
        await DB._txDone(tx);
        return orphans.length;
    }
    // Patients
    static async getAllPatients() {
        const db = await DB.open();
        return DB._p(db.transaction(STORE_PATIENTS, 'readonly').objectStore(STORE_PATIENTS).getAll(), v => v || []);
    }
    static async savePatient(p) {
        const db = await DB.open();
        return DB._p(db.transaction(STORE_PATIENTS, 'readwrite').objectStore(STORE_PATIENTS).put(p), () => true);
    }
    static async deletePatient(id) {
        const db = await DB.open();
        return DB._p(db.transaction(STORE_PATIENTS, 'readwrite').objectStore(STORE_PATIENTS).delete(id), () => true);
    }
    // Tag Images (IndexedDB - no localStorage limit)
    static async getAllTagImages() {
        const db = await DB.open();
        return DB._p(db.transaction(STORE_TAG_IMAGES, 'readonly').objectStore(STORE_TAG_IMAGES).getAll(), rows => {
            const map = {};
            (rows || []).forEach(rec => { map[rec.tag] = rec.dataUrl; });
            return map;
        });
    }
    static async saveTagImage(tag, dataUrl) {
        const db = await DB.open();
        return DB._p(db.transaction(STORE_TAG_IMAGES, 'readwrite').objectStore(STORE_TAG_IMAGES).put({ tag, dataUrl }), () => true);
    }
    static async deleteTagImage(tag) {
        const db = await DB.open();
        return DB._p(db.transaction(STORE_TAG_IMAGES, 'readwrite').objectStore(STORE_TAG_IMAGES).delete(tag), () => true);
    }
    static async importAllTagImages(map) {
        const db = await DB.open();
        const tx = db.transaction(STORE_TAG_IMAGES, 'readwrite');
        const store = tx.objectStore(STORE_TAG_IMAGES);
        for (const [tag, dataUrl] of Object.entries(map)) {
            store.put({ tag, dataUrl });
        }
        return new Promise((res, rej) => {
            tx.oncomplete = () => res(true);
            tx.onerror = () => rej(tx.error || new Error('Errore IndexedDB'));
            tx.onabort = () => rej(tx.error || new Error('Transazione annullata (quota?)'));
        });
    }
}

DB._connPromise = null;
DB._urlCache = new Map();
DB._blobUrlToId = new Map();
DB._blobSizeCache = new Map();
DB._blobTypeCache = new Map();
