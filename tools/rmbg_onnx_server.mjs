/**
 * Server locale leggero di scontorno RMBG-2.0 con ONNX Runtime (C++ / CoreML su Mac).
 * Niente Python né PyTorch: usa solo onnxruntime-node e sharp (~50-70 MB di dipendenze)
 * più un file modello .onnx in ~/Documents/RMBG.
 *
 * Variabili d'ambiente:
 *   RMBG_MODEL     percorso di un file .onnx o di una cartella che ne contiene uno
 *   RMBG_HOST      default 127.0.0.1
 *   RMBG_PORT      default 7865
 *   RMBG_IDLE_MIN  minuti di inattività prima di liberare la memoria (default 10, 0 = mai)
 *   RMBG_CERT      percorso cert.pem (per HTTPS locale con Safari PWA)
 *   RMBG_KEY       percorso key.pem
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ort = require('onnxruntime-node');
const sharp = require('sharp');

const HOST = process.env.RMBG_HOST || '127.0.0.1';
const PORT = parseInt(process.env.RMBG_PORT || '7865', 10) || 7865;
const IDLE_MIN = parseFloat(process.env.RMBG_IDLE_MIN || '10');
const MODEL_INPUT = process.env.RMBG_MODEL || path.join(os.homedir(), 'Documents', 'RMBG');
const CERT_FILE = (process.env.RMBG_CERT || '').trim();
const KEY_FILE = (process.env.RMBG_KEY || '').trim();
const USE_HTTPS = Boolean(CERT_FILE && KEY_FILE && fs.existsSync(CERT_FILE) && fs.existsSync(KEY_FILE));

const INPUT_SIZE = 1024;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const PREFERRED_ONNX = [
    'model_quantized.onnx',
    'model_fp16.onnx',
    'model.onnx',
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

let _session = null;
let _provider = process.platform === 'darwin' ? 'coreml' : 'cpu';
let _modelPath = resolveModelPath(MODEL_INPUT);
let _lastUse = 0;
let _queue = Promise.resolve();

function serialized(fn) {
    const run = _queue.then(fn, fn);
    _queue = run.catch(() => {});
    return run;
}

async function loadSession() {
    _lastUse = Date.now();
    if (_session) return _session;

    _modelPath = resolveModelPath(MODEL_INPUT);
    if (!_modelPath) {
        throw new Error(`Nessun file .onnx trovato in ${MODEL_INPUT}. Esegui "Installa RMBG-2.0 Mac.command".`);
    }

    const providers = process.platform === 'darwin' ? [['coreml'], ['cpu']] : [['cpu']];
    let lastErr = null;
    for (const ep of providers) {
        try {
            console.log(`[rmbg-onnx] carico ${path.basename(_modelPath)} su ${ep[0]}...`);
            _session = await ort.InferenceSession.create(_modelPath, {
                executionProviders: ep,
                graphOptimizationLevel: 'all'
            });
            _provider = ep[0];
            console.log(`[rmbg-onnx] pronto su ${_provider}.`);
            return _session;
        } catch (err) {
            lastErr = err;
            console.warn(`[rmbg-onnx] fallback da ${ep[0]}:`, err && err.message ? err.message : err);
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

if (IDLE_MIN > 0) {
    const timer = setInterval(() => {
        if (_session && _lastUse && (Date.now() - _lastUse) > IDLE_MIN * 60 * 1000) {
            serialized(() => unloadSession(`inattivo da ${IDLE_MIN} min`)).catch(() => {});
        }
    }, 30000);
    if (typeof timer.unref === 'function') timer.unref();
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
            loaded: Boolean(_session),
            device: _provider,
            gpu: _provider === 'coreml' ? 'Apple Silicon (CoreML)' : null,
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
            const results = await serialized(async () => {
                const out = [];
                for (const u of imgs) out.push(await maskForImage(u));
                return out;
            });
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
        const freed = await serialized(() => unloadSession('richiesto dall\'app'));
        sendJson(res, 200, { ok: true, freed });
        return;
    }

    sendJson(res, 404, { error: 'Endpoint non trovato' });
}

const server = USE_HTTPS
    ? https.createServer({ cert: fs.readFileSync(CERT_FILE), key: fs.readFileSync(KEY_FILE) }, handleRequest)
    : http.createServer(handleRequest);

server.listen(PORT, HOST, () => {
    const scheme = USE_HTTPS ? 'https' : 'http';
    console.log(`\n  Motore   : ONNX Runtime C++ (${_provider})`);
    console.log(`  Modello  : ${_modelPath || 'NON TROVATO in ' + MODEL_INPUT}`);
    console.log(`  Indirizzo: ${scheme}://${HOST}:${PORT}\n`);
});
