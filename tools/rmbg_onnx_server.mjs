/**
 * Server locale leggero di scontorno RMBG-2.0 con ONNX Runtime (C++ su Mac/PC).
 * Niente Python né PyTorch: usa solo onnxruntime-node e sharp (~50-70 MB di dipendenze)
 * più un file modello .onnx in ~/Documents/RMBG.
 *
 * L'inferenza ONNX gira in un worker dedicato (worker_threads), così /health
 * risponde sempre all'istante senza bloccare il thread HTTP.
 *
 * Variabili d'ambiente:
 *   RMBG_MODEL     percorso di un file .onnx o di una cartella che ne contiene uno
 *   RMBG_HOST      default 127.0.0.1
 *   RMBG_PORT      default 7865
 *   RMBG_IDLE_MIN  minuti di inattività prima di liberare la memoria (default 10, 0 = mai)
 *   RMBG_PROVIDER  opzionale: 'webgpu', 'cpu' o 'coreml' (default 'webgpu' FP16 su Mac, 'cpu' per INT8)
 *   RMBG_CERT      percorso cert.pem (per HTTPS locale con Safari PWA)
 *   RMBG_KEY       percorso key.pem
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { createRequire } from 'node:module';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const require = createRequire(import.meta.url);

const HOST = process.env.RMBG_HOST || '127.0.0.1';
const PORT = parseInt(process.env.RMBG_PORT || '7865', 10) || 7865;
const IDLE_MIN = parseFloat(process.env.RMBG_IDLE_MIN || '10');
const MODEL_INPUT = process.env.RMBG_MODEL || path.join(os.homedir(), 'Documents', 'RMBG');
const FORCED_PROVIDER = (process.env.RMBG_PROVIDER || '').trim().toLowerCase();
const CERT_FILE = (process.env.RMBG_CERT || '').trim();
const KEY_FILE = (process.env.RMBG_KEY || '').trim();
const USE_HTTPS = Boolean(CERT_FILE && KEY_FILE && fs.existsSync(CERT_FILE) && fs.existsSync(KEY_FILE));

const INPUT_SIZE = 1024;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const PREFERRED_ONNX = [
    'model_fp16.onnx',
    'model.onnx',
    'model_quantized.onnx',
    'model_int8.onnx',
    'model_uint8.onnx',
    'model_bnb4.onnx',
    'model_q4f16.onnx',
    'model_q4.onnx'
];

function resolveModelPath(target) {
    if (!fs.existsSync(target)) return '';
    const st = fs.statSync(target);
    if (st.isFile()) return target;
    if (!st.isDirectory()) return '';

    for (const name of PREFERRED_ONNX) {
        const cand = path.join(target, name);
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
    }
    const subOnnx = path.join(target, 'onnx');
    if (fs.existsSync(subOnnx) && fs.statSync(subOnnx).isDirectory()) {
        for (const name of PREFERRED_ONNX) {
            const cand = path.join(subOnnx, name);
            if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
        }
    }
    const anyFile = fs.readdirSync(target).find((f) => f.toLowerCase().endsWith('.onnx'));
    return anyFile ? path.join(target, anyFile) : '';
}

function defaultProviderFor(modelPath) {
    if (FORCED_PROVIDER === 'webgpu' || FORCED_PROVIDER === 'coreml' || FORCED_PROVIDER === 'cpu') {
        return FORCED_PROVIDER;
    }
    const base = path.basename(modelPath || '').toLowerCase();
    if (/quantized|int8|uint8|q4|bnb4/.test(base)) return 'cpu';
    return process.platform === 'darwin' ? 'webgpu' : 'cpu';
}

const WEBGPU_SPLIT_NODES = [
    '/model/decoder/Split',
    ...Array.from({ length: 80 }, (_, i) => `/model/decoder/Split_${i}`)
];

// ======================= WORKER THREAD (ONNX + Sharp) =======================
if (!isMainThread) {
    const ort = require('onnxruntime-node');
    const sharp = require('sharp');

    let _session = null;
    let _provider = defaultProviderFor(resolveModelPath(MODEL_INPUT));
    let _modelPath = resolveModelPath(MODEL_INPUT);

    async function loadSession() {
        if (_session) return _session;

        _modelPath = resolveModelPath(MODEL_INPUT);
        if (!_modelPath) {
            throw new Error(`Nessun file .onnx trovato in ${MODEL_INPUT}. Esegui "Installa RMBG-2.0 Mac.command".`);
        }

        const preferred = defaultProviderFor(_modelPath);
        const providerConfigs = preferred === 'webgpu'
            ? [
                {
                    name: 'webgpu',
                    eps: [{ name: 'webgpu', preferredLayout: 'NHWC', forceCpuNodeNames: WEBGPU_SPLIT_NODES }, 'cpu']
                },
                { name: 'cpu', eps: ['cpu'] }
            ]
            : (process.platform === 'darwin' && preferred === 'coreml')
                ? [{ name: 'coreml', eps: ['coreml'] }, { name: 'cpu', eps: ['cpu'] }]
                : [{ name: 'cpu', eps: ['cpu'] }];
        const threads = Math.min(4, Math.max(1, os.cpus().length));

        let lastErr = null;
        for (const cfg of providerConfigs) {
            try {
                console.log(`[rmbg-onnx] carico ${path.basename(_modelPath)} su ${cfg.name}...`);
                const opts = {
                    executionProviders: cfg.eps,
                    graphOptimizationLevel: 'all',
                    logSeverityLevel: 3,
                    intraOpNumThreads: threads,
                    interOpNumThreads: 1
                };
                _session = await ort.InferenceSession.create(_modelPath, opts);
                _provider = cfg.name;
                console.log(`[rmbg-onnx] pronto su ${_provider}.`);
                return _session;
            } catch (err) {
                lastErr = err;
                console.warn(`[rmbg-onnx] fallback da ${cfg.name}:`, err && err.message ? err.message : err);
            }
        }
        throw lastErr || new Error('Impossibile creare InferenceSession ONNX.');
    }

    async function unloadSession(reason = '') {
        if (!_session) return false;
        const s = _session;
        _session = null;
        try {
            if (typeof s.release === 'function') await s.release();
        } catch (e) {
            /* ok */
        }
        console.log(`[rmbg-onnx] modello scaricato dalla memoria${reason ? ' - ' + reason : ''}.`);
        return true;
    }

    function decodeBase64Image(dataUrl) {
        const s = String(dataUrl || '');
        const comma = s.startsWith('data:') ? s.indexOf(',') : -1;
        const b64 = comma >= 0 ? s.slice(comma + 1) : s;
        return Buffer.from(b64, 'base64');
    }

    async function maskForImage(dataUrl) {
        const session = await loadSession();
        const imgBuf = decodeBase64Image(dataUrl);
        const meta = await sharp(imgBuf).metadata();
        const origW = meta.width || INPUT_SIZE;
        const origH = meta.height || INPUT_SIZE;

        const { data: rgb } = await sharp(imgBuf)
            .removeAlpha()
            .resize(INPUT_SIZE, INPUT_SIZE, { fit: 'fill' })
            .raw()
            .toBuffer({ resolveWithObject: true });

        const planeSize = INPUT_SIZE * INPUT_SIZE;
        const inputData = new Float32Array(3 * planeSize);
        for (let i = 0; i < planeSize; i++) {
            const p = i * 3;
            inputData[i] = (rgb[p] / 255 - MEAN[0]) / STD[0];
            inputData[i + planeSize] = (rgb[p + 1] / 255 - MEAN[1]) / STD[1];
            inputData[i + planeSize * 2] = (rgb[p + 2] / 255 - MEAN[2]) / STD[2];
        }

        const inputName = session.inputNames[0];
        const outputName = session.outputNames[0];
        const tensor = new ort.Tensor('float32', inputData, [1, 3, INPUT_SIZE, INPUT_SIZE]);
        const outputs = await session.run({ [inputName]: tensor });
        const outTensor = outputs[outputName];
        const rawOut = outTensor.data;
        const dims = outTensor.dims || [1, 1, INPUT_SIZE, INPUT_SIZE];
        const outH = dims[dims.length - 2] || INPUT_SIZE;
        const outW = dims[dims.length - 1] || INPUT_SIZE;

        let min = Infinity;
        let max = -Infinity;
        for (let i = 0; i < rawOut.length; i++) {
            const v = rawOut[i];
            if (v < min) min = v;
            if (v > max) max = v;
        }

        const needSigmoid = min < -0.05 || max > 1.05;
        const vals = new Float32Array(rawOut.length);
        let pMin = Infinity;
        let pMax = -Infinity;
        for (let i = 0; i < rawOut.length; i++) {
            const v = needSigmoid ? 1 / (1 + Math.exp(-rawOut[i])) : rawOut[i];
            vals[i] = v;
            if (v < pMin) pMin = v;
            if (v > pMax) pMax = v;
        }

        const span = pMax - pMin;
        const u8 = Buffer.allocUnsafe(vals.length);
        if (span > 1e-6) {
            for (let i = 0; i < vals.length; i++) {
                u8[i] = Math.max(0, Math.min(255, Math.round(((vals[i] - pMin) / span) * 255)));
            }
        } else {
            u8.fill(0);
        }

        const pngBuf = await sharp(u8, { raw: { width: outW, height: outH, channels: 1 } })
            .resize(origW, origH, { kernel: 'cubic' })
            .png({ compressionLevel: 1 })
            .toBuffer();

        return {
            mask: 'data:image/png;base64,' + pngBuf.toString('base64'),
            width: origW,
            height: origH
        };
    }

    parentPort.on('message', async (msg) => {
        const id = msg && msg.id;
        try {
            if (msg.op === 'mask') {
                const results = [];
                for (const u of (msg.images || [])) {
                    results.push(await maskForImage(u));
                }
                parentPort.postMessage({
                    id,
                    ok: true,
                    results,
                    loaded: Boolean(_session),
                    provider: _provider,
                    modelPath: _modelPath
                });
            } else if (msg.op === 'unload') {
                const freed = await unloadSession(msg.reason || '');
                parentPort.postMessage({
                    id,
                    ok: true,
                    freed,
                    loaded: Boolean(_session),
                    provider: _provider,
                    modelPath: _modelPath
                });
            } else {
                parentPort.postMessage({ id, ok: false, error: 'Operazione worker sconosciuta' });
            }
        } catch (err) {
            parentPort.postMessage({
                id,
                ok: false,
                error: err && err.message ? err.message : String(err),
                loaded: Boolean(_session),
                provider: _provider,
                modelPath: _modelPath
            });
        }
    });
} else {
    // ======================= MAIN THREAD (HTTP/HTTPS) =======================
    let _modelPath = resolveModelPath(MODEL_INPUT);
    let _provider = defaultProviderFor(_modelPath);
    let _loaded = false;
    let _busy = 0;
    let _lastUse = 0;
    let _queue = Promise.resolve();

    let _worker = null;
    let _nextReqId = 1;
    const _pending = new Map();

    function getWorker() {
        if (_worker) return _worker;
        const w = new Worker(new URL(import.meta.url));
        w.on('message', (msg) => {
            if (!msg || typeof msg.id === 'undefined') return;
            const entry = _pending.get(msg.id);
            if (!entry) return;
            _pending.delete(msg.id);
            if (typeof msg.loaded === 'boolean') _loaded = msg.loaded;
            if (msg.provider) _provider = msg.provider;
            if (msg.modelPath) _modelPath = msg.modelPath;
            if (msg.ok) entry.resolve(msg);
            else entry.reject(new Error(msg.error || 'Errore inferenza worker'));
        });
        const failAll = (err) => {
            _worker = null;
            _loaded = false;
            _busy = 0;
            for (const entry of _pending.values()) {
                entry.reject(err);
            }
            _pending.clear();
        };
        w.on('error', (err) => failAll(err));
        w.on('exit', (code) => {
            if (_pending.size > 0 || code !== 0) {
                failAll(new Error(`Worker ONNX terminato (codice ${code})`));
            } else {
                _worker = null;
                _loaded = false;
            }
        });
        _worker = w;
        return _worker;
    }

    function callWorker(op, payload) {
        return new Promise((resolve, reject) => {
            const id = _nextReqId++;
            _pending.set(id, { resolve, reject });
            getWorker().postMessage(Object.assign({ id, op }, payload || {}));
        });
    }

    function serialized(fn) {
        const run = _queue.then(fn, fn);
        _queue = run.catch(() => {});
        return run;
    }

    if (IDLE_MIN > 0) {
        const timer = setInterval(() => {
            if (_loaded && _busy === 0 && _lastUse && (Date.now() - _lastUse) > IDLE_MIN * 60 * 1000) {
                serialized(() => callWorker('unload', { reason: `inattivo da ${IDLE_MIN} min` })).catch(() => {});
            }
        }, 30000);
        if (typeof timer.unref === 'function') timer.unref();
    }

    function sendJson(res, status, obj) {
        const body = Buffer.from(JSON.stringify(obj), 'utf8');
        res.writeHead(status, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': body.length,
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            'Access-Control-Allow-Private-Network': 'true'
        });
        res.end(body);
    }

    function readJsonBody(req, maxBytes = 96 * 1024 * 1024) {
        return new Promise((resolve, reject) => {
            const chunks = [];
            let total = 0;
            req.on('data', (chunk) => {
                total += chunk.length;
                if (total > maxBytes) {
                    reject(new Error('Richiesta troppo grande'));
                    req.destroy();
                    return;
                }
                chunks.push(chunk);
            });
            req.on('end', () => {
                try {
                    const raw = Buffer.concat(chunks).toString('utf8');
                    resolve(raw ? JSON.parse(raw) : {});
                } catch (e) {
                    reject(new Error('JSON non valido'));
                }
            });
            req.on('error', reject);
        });
    }

    async function handleRequest(req, res) {
        if (req.method === 'OPTIONS') {
            res.writeHead(204, {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type',
                'Access-Control-Allow-Private-Network': 'true',
                'Content-Length': '0'
            });
            res.end();
            return;
        }

        const reqPath = (req.url || '/').split('?')[0];

        if (req.method === 'GET' && reqPath === '/health') {
            _modelPath = _modelPath || resolveModelPath(MODEL_INPUT);
            sendJson(res, 200, {
                ok: Boolean(_modelPath),
                model: _modelPath ? `RMBG-2.0 (${path.basename(_modelPath)})` : 'RMBG-2.0 (manca .onnx)',
                local_dir: true,
                loaded: _loaded,
                busy: _busy > 0,
                device: _provider,
                gpu: _provider === 'webgpu'
                    ? 'Apple Silicon (Metal/WebGPU)'
                    : (_provider === 'coreml' ? 'Apple Silicon (CoreML)' : null),
                idle_minutes: IDLE_MIN
            });
            return;
        }

        if (req.method === 'POST' && reqPath === '/mask') {
            try {
                const payload = await readJsonBody(req);
                const imgs = Array.isArray(payload.images) && payload.images.length
                    ? payload.images
                    : (payload.image ? [payload.image] : []);
                const many = Array.isArray(payload.images) && payload.images.length > 0;
                if (!imgs.length) {
                    sendJson(res, 400, { error: "manca 'image' o 'images'" });
                    return;
                }
                const t0 = Date.now();
                _busy++;
                let workerRes;
                try {
                    workerRes = await serialized(async () => {
                        _lastUse = Date.now();
                        return await callWorker('mask', { images: imgs });
                    });
                } finally {
                    _busy = Math.max(0, _busy - 1);
                    _lastUse = Date.now();
                }
                const results = workerRes.results || [];
                const ms = Date.now() - t0;
                console.log(`[rmbg-onnx] ${imgs.length} immagini in ${ms} ms`);
                if (many) {
                    sendJson(res, 200, {
                        masks: results.map((r) => r.mask),
                        sizes: results.map((r) => [r.width, r.height]),
                        ms
                    });
                } else {
                    sendJson(res, 200, {
                        mask: results[0].mask,
                        width: results[0].width,
                        height: results[0].height,
                        ms
                    });
                }
            } catch (err) {
                sendJson(res, 500, { error: err && err.message ? err.message : String(err) });
            }
            return;
        }

        if (req.method === 'POST' && reqPath === '/unload') {
            if (!_loaded || !_worker) {
                sendJson(res, 200, { ok: true, freed: false });
                return;
            }
            const resUnload = await serialized(() => callWorker('unload', { reason: "richiesto dall'app" })).catch(() => ({ freed: false }));
            sendJson(res, 200, { ok: true, freed: Boolean(resUnload && resUnload.freed) });
            return;
        }

        sendJson(res, 404, { error: 'Endpoint non trovato' });
    }

    const server = USE_HTTPS
        ? https.createServer({ cert: fs.readFileSync(CERT_FILE), key: fs.readFileSync(KEY_FILE) }, handleRequest)
        : http.createServer(handleRequest);

    server.listen(PORT, HOST, () => {
        const scheme = USE_HTTPS ? 'https' : 'http';
        console.log(`\n  Motore   : ONNX Runtime C++ (${_provider}, worker isolato)`);
        console.log(`  Modello  : ${_modelPath || 'NON TROVATO in ' + MODEL_INPUT}`);
        console.log(`  Indirizzo: ${scheme}://${HOST}:${PORT}\n`);
    });
}
