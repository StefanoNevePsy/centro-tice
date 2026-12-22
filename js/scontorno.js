// === BACKGROUND REMOVAL (flood-fill from corners) ===
// Removes white/light backgrounds from images, producing transparent PNGs.
// Results are cached on item.maskedUrl and persisted via DB.saveSet().

const _scontornoMemCache = {};

// --- "Use cut-outs everywhere" preference ---
// When ON, every mode prefers an item's masked (scontornata) image; when OFF
// (default) only the modes that already use it by default do.
function getUseScontornoEverywhere() {
    return localStorage.getItem('scontorno_everywhere') === '1';
}
function setUseScontornoEverywhere(v) {
    localStorage.setItem('scontorno_everywhere', v ? '1' : '0');
}
window.getUseScontornoEverywhere = getUseScontornoEverywhere;
window.setUseScontornoEverywhere = setUseScontornoEverywhere;

// Return the masked image when the global preference is on and one exists,
// otherwise the provided default URL (the mode's existing behaviour).
function preferScontorno(item, defaultUrl) {
    return (item && item.maskedUrl && getUseScontornoEverywhere()) ? item.maskedUrl : defaultUrl;
}
// Resolve an item's display image, honouring the global preference.
function imgUrl(o) {
    if (!o) return getPlaceholderUrl('');
    return preferScontorno(o, o.url || getPlaceholderUrl(o.label));
}
// True when the cut-out (transparent) image is actually being shown for this
// item — so the surrounding card should be transparent (canvas background),
// not white.
function showingScontorno(item) {
    return !!(item && item.maskedUrl && getUseScontornoEverywhere());
}
window.preferScontorno = preferScontorno;
window.imgUrl = imgUrl;
window.showingScontorno = showingScontorno;

function getScontornoTolerance() {
    return parseInt(localStorage.getItem('scontorno_tolerance')) || 35;
}

function setScontornoTolerance(val) {
    localStorage.setItem('scontorno_tolerance', String(Math.max(5, Math.min(80, parseInt(val) || 35))));
}

function _colorDistance(r1, g1, b1, r2, g2, b2) {
    return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function _sampleCornerColor(data, w, h, cornerSize) {
    const samples = [];
    const regions = [
        [0, 0],
        [w - cornerSize, 0],
        [0, h - cornerSize],
        [w - cornerSize, h - cornerSize]
    ];
    for (const [ox, oy] of regions) {
        let r = 0, g = 0, b = 0, count = 0;
        for (let y = oy; y < oy + cornerSize && y < h; y++) {
            for (let x = ox; x < ox + cornerSize && x < w; x++) {
                const i = (y * w + x) * 4;
                r += data[i]; g += data[i + 1]; b += data[i + 2];
                count++;
            }
        }
        if (count > 0) samples.push({ r: r / count, g: g / count, b: b / count });
    }
    return samples;
}

function _floodFillTransparent(data, w, h, bgR, bgG, bgB, tolerance) {
    const visited = new Uint8Array(w * h);
    const queue = [];

    const isBackground = (idx) => {
        const i = idx * 4;
        if (data[i + 3] === 0) return false;
        return _colorDistance(data[i], data[i + 1], data[i + 2], bgR, bgG, bgB) <= tolerance;
    };

    // Seed from all 4 edges
    for (let x = 0; x < w; x++) {
        if (isBackground(x)) queue.push(x);
        const bottom = (h - 1) * w + x;
        if (isBackground(bottom)) queue.push(bottom);
    }
    for (let y = 1; y < h - 1; y++) {
        if (isBackground(y * w)) queue.push(y * w);
        const right = y * w + w - 1;
        if (isBackground(right)) queue.push(right);
    }

    queue.forEach(idx => { visited[idx] = 1; });

    let head = 0;
    while (head < queue.length) {
        const idx = queue[head++];
        data[idx * 4 + 3] = 0;

        const x = idx % w;
        const y = (idx - x) / w;
        const neighbors = [];
        if (x > 0) neighbors.push(idx - 1);
        if (x < w - 1) neighbors.push(idx + 1);
        if (y > 0) neighbors.push(idx - w);
        if (y < h - 1) neighbors.push(idx + w);

        for (const n of neighbors) {
            if (!visited[n] && isBackground(n)) {
                visited[n] = 1;
                queue.push(n);
            }
        }
    }
}

function _featherEdges(data, w, h, radius) {
    if (radius < 1) return;
    const copy = new Uint8Array(data.length);
    copy.set(data);

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            if (copy[i + 3] === 0) continue;
            let minDistSq = radius * radius + 1;
            for (let dy = -radius; dy <= radius; dy++) {
                for (let dx = -radius; dx <= radius; dx++) {
                    const nx = x + dx, ny = y + dy;
                    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                    const ni = (ny * w + nx) * 4;
                    if (copy[ni + 3] === 0) {
                        const dSq = dx * dx + dy * dy;
                        if (dSq < minDistSq) minDistSq = dSq;
                    }
                }
            }
            if (minDistSq <= radius * radius) {
                const dist = Math.sqrt(minDistSq);
                const alpha = Math.min(255, Math.round((dist / radius) * copy[i + 3]));
                data[i + 3] = alpha;
            }
        }
    }
}

function removeBackground(imageUrl, tolerance, featherRadius) {
    if (tolerance === undefined) tolerance = getScontornoTolerance();
    if (featherRadius === undefined) featherRadius = 1;

    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                const maxDim = 1024;
                let w = img.naturalWidth || img.width;
                let h = img.naturalHeight || img.height;
                if (w > maxDim || h > maxDim) {
                    const scale = maxDim / Math.max(w, h);
                    w = Math.round(w * scale);
                    h = Math.round(h * scale);
                }
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                const imageData = ctx.getImageData(0, 0, w, h);
                const data = imageData.data;

                const cornerSize = Math.max(3, Math.round(Math.min(w, h) * 0.03));
                const corners = _sampleCornerColor(data, w, h, cornerSize);

                let maxDist = 0;
                for (let i = 0; i < corners.length; i++) {
                    for (let j = i + 1; j < corners.length; j++) {
                        const d = _colorDistance(corners[i].r, corners[i].g, corners[i].b,
                                                  corners[j].r, corners[j].g, corners[j].b);
                        if (d > maxDist) maxDist = d;
                    }
                }

                if (maxDist > 80) {
                    resolve(null);
                    return;
                }

                const bgR = Math.round(corners.reduce((s, c) => s + c.r, 0) / corners.length);
                const bgG = Math.round(corners.reduce((s, c) => s + c.g, 0) / corners.length);
                const bgB = Math.round(corners.reduce((s, c) => s + c.b, 0) / corners.length);

                _floodFillTransparent(data, w, h, bgR, bgG, bgB, tolerance);
                if (featherRadius > 0) _featherEdges(data, w, h, featherRadius);

                ctx.putImageData(imageData, 0, 0);
                resolve(window.canvasToCutoutDataUrl(canvas));
            } catch (e) {
                console.error('removeBackground error:', e);
                resolve(null);
            }
        };
        img.onerror = () => resolve(null);
        img.src = imageUrl;
    });
}

// Export a transparent cutout canvas as WebP (smaller than PNG with alpha),
// falling back to PNG if the browser cannot encode image/webp.
window.canvasToCutoutDataUrl = function (canvas, quality = 0.88) {
    try {
        const webp = canvas.toDataURL('image/webp', quality);
        if (webp && webp.startsWith('data:image/webp')) return webp;
    } catch (_) { /* fallback to PNG */ }
    return canvas.toDataURL('image/png');
};

function _supportsWebpEncoding() {
    try {
        const c = document.createElement('canvas');
        c.width = 1; c.height = 1;
        return c.toDataURL('image/webp', 0.88).startsWith('data:image/webp');
    } catch (_) { return false; }
}

function _isPngMediaUrl(url) {
    if (typeof url !== 'string') return false;
    if (url.startsWith('data:image/png')) return true;
    if (typeof DB !== 'undefined' && typeof DB.getMediaMime === 'function') {
        return DB.getMediaMime(url) === 'image/png';
    }
    return false;
}

function _dataUrlByteSize(dataUrl) {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return dataUrl.length;
    return Math.floor((dataUrl.length - comma - 1) * 0.75);
}

function _pngUrlToWebp(url, quality = 0.88) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            try {
                const w = img.naturalWidth || img.width;
                const h = img.naturalHeight || img.height;
                if (!w || !h) { resolve(null); return; }
                const c = document.createElement('canvas');
                c.width = w; c.height = h;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                const webp = window.canvasToCutoutDataUrl(c, quality);
                c.width = c.height = 0;
                if (!webp || !webp.startsWith('data:image/webp')) { resolve(null); return; }

                if (url.startsWith('data:')) {
                    if (webp.length >= url.length) { resolve(null); return; }
                    resolve({ url: webp, savedBytes: _dataUrlByteSize(url) - _dataUrlByteSize(webp) });
                    return;
                }
                if (typeof DB !== 'undefined' && typeof DB.getMediaSize === 'function') {
                    const origBytes = DB.getMediaSize(url);
                    const newBytes = _dataUrlByteSize(webp);
                    if (origBytes > 0 && newBytes >= origBytes) { resolve(null); return; }
                    resolve({ url: webp, savedBytes: Math.max(0, origBytes - newBytes) });
                    return;
                }
                resolve({ url: webp, savedBytes: 0 });
            } catch (_) { resolve(null); }
        };
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

// One-time lazy background migration: re-encode existing PNG images in sets
// to transparent WebP (quality 0.88), only when the WebP is actually smaller.
window.migrateSetPngsToWebp = async function () {
    if (window._migratingPngToWebp) return { sets: 0, images: 0, savedBytes: 0 };
    if (!_supportsWebpEncoding()) return { sets: 0, images: 0, savedBytes: 0 };
    if (typeof DB === 'undefined' || !DB.getAllSets) return { sets: 0, images: 0, savedBytes: 0 };

    window._migratingPngToWebp = true;
    let migratedSets = 0, migratedImages = 0, savedBytes = 0;
    try {
        const sets = await DB.getAllSets();
        for (const set of sets) {
            if (!set || !set.id) continue;
            if (typeof state !== 'undefined' && state.editingSetId === set.id) continue;

            // Quick scan before touching canvases
            let hasPng = _isPngMediaUrl(set.coverImage);
            if (!hasPng && Array.isArray(set.items)) {
                for (const item of set.items) {
                    if (!item) continue;
                    if (_isPngMediaUrl(item.maskedUrl) || _isPngMediaUrl(item.url)) { hasPng = true; break; }
                    if (item.variantMaskedUrls && Object.values(item.variantMaskedUrls).some(_isPngMediaUrl)) { hasPng = true; break; }
                    if (item.variantUrls && Object.values(item.variantUrls).some(_isPngMediaUrl)) { hasPng = true; break; }
                }
            }
            if (!hasPng) continue;

            const cache = new Map();
            const convertOne = async (u) => {
                if (!_isPngMediaUrl(u)) return u;
                if (cache.has(u)) return cache.get(u);
                const res = await _pngUrlToWebp(u, 0.88);
                await new Promise(r => setTimeout(r, 0));
                if (res) {
                    cache.set(u, res.url);
                    migratedImages++;
                    savedBytes += res.savedBytes;
                    return res.url;
                }
                cache.set(u, u);
                return u;
            };

            let changed = false;
            const apply = async (u) => {
                const next = await convertOne(u);
                if (next !== u) changed = true;
                return next;
            };

            if (_isPngMediaUrl(set.coverImage)) set.coverImage = await apply(set.coverImage);
            if (Array.isArray(set.items)) {
                for (const item of set.items) {
                    if (!item) continue;
                    if (_isPngMediaUrl(item.maskedUrl)) item.maskedUrl = await apply(item.maskedUrl);
                    if (_isPngMediaUrl(item.url)) item.url = await apply(item.url);
                    if (item.variantMaskedUrls && typeof item.variantMaskedUrls === 'object') {
                        for (const k of Object.keys(item.variantMaskedUrls)) {
                            if (_isPngMediaUrl(item.variantMaskedUrls[k])) {
                                item.variantMaskedUrls[k] = await apply(item.variantMaskedUrls[k]);
                            }
                        }
                    }
                    if (item.variantUrls && typeof item.variantUrls === 'object') {
                        for (const k of Object.keys(item.variantUrls)) {
                            if (_isPngMediaUrl(item.variantUrls[k])) {
                                item.variantUrls[k] = await apply(item.variantUrls[k]);
                            }
                        }
                    }
                }
            }

            if (changed && (typeof state === 'undefined' || state.editingSetId !== set.id)) {
                await DB.saveSet(set);
                if (typeof state !== 'undefined' && Array.isArray(state.savedSets)) {
                    const fresh = (typeof DB.getSet === 'function') ? await DB.getSet(set.id) : set;
                    const idx = state.savedSets.findIndex(s => s && s.id === set.id);
                    if (idx >= 0 && fresh) state.savedSets[idx] = fresh;
                }
                migratedSets++;
            }
        }
        if (migratedImages > 0) {
            if (typeof DB.pruneUnusedMedia === 'function') {
                DB.pruneUnusedMedia().catch(() => {});
            }
            console.info(`Migrazione PNG→WebP completata: ${migratedImages} immagini in ${migratedSets} set (${Math.round(savedBytes / 1024)} KB risparmiati).`);
        }
        return { sets: migratedSets, images: migratedImages, savedBytes };
    } finally {
        window._migratingPngToWebp = false;
    }
};

// Preview scontorno with a specific tolerance, returns data URL without saving
async function previewScontorno(imageUrl, tolerance) {
    return removeBackground(imageUrl, tolerance);
}

async function getScontornata(item) {
    if (!item || !item.url) return null;
    if (item.maskedUrl) return item.maskedUrl;

    const cacheKey = item.url.substring(0, 120) + '_' + item.url.length;
    if (_scontornoMemCache[cacheKey]) return _scontornoMemCache[cacheKey];

    const result = await removeBackground(item.url);
    if (result) {
        _scontornoMemCache[cacheKey] = result;
    }
    return result;
}

async function getOrCreateMaskedUrl(item) {
    if (item.maskedUrl) return item.maskedUrl;
    return getScontornata(item);
}

async function batchScontorno(items, progressCallback) {
    let done = 0;
    const total = items.length;
    const modifiedSets = new Set();
    const tolerance = getScontornoTolerance();

    for (const item of items) {
        if (item.maskedUrl) { done++; continue; }
        const masked = await removeBackground(item.url, tolerance);
        if (masked) {
            item.maskedUrl = masked;
            for (const set of state.savedSets) {
                const match = set.items.find(si => si.url === item.url && si.label === item.label);
                if (match && !match.maskedUrl) {
                    match.maskedUrl = masked;
                    modifiedSets.add(set.id);
                }
            }
        }
        done++;
        if (progressCallback) progressCallback(done, total);
    }

    for (const setId of modifiedSets) {
        const set = state.savedSets.find(s => s.id === setId);
        if (set) await DB.saveSet(set);
    }

    return done;
}
