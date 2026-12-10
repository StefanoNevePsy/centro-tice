#!/usr/bin/env node
// Generatori di immagini: richieste per ogni modello (NVIDIA e Cloudflare), lettura delle risposte, errori, migrazione delle
// preferenze, Worker Cloudflare con immagini di riferimento e ciclo delle «varianti in blocco». Nessuna chiamata reale:
// fetch finto (node tools/test-immagini-ai.js)
'use strict';
const assert = require('assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const A = require('../js/immagini-ai.js');
let ok = 0, ko = 0;
const prove = [];
const prova = (n, f) => prove.push([n, f]);

const B64_JPEG = '/9j/' + Buffer.from('finta immagine jpeg').toString('base64');
const B64_PNG = 'iVBORw0KGgo' + Buffer.from('finta png').toString('base64');
const memoria = (init) => { const d = Object.assign({}, init); return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: (k) => { delete d[k]; }, _d: d }; };

// ---- NVIDIA: catalogo e richieste ------------------------------------------------------------
prova('catalogo NVIDIA: i modelli ritirati non ci sono più, flux-3-image-klein sì; veloce = klein-4b, qualità = flux-3', () => {
  const ids = A.NVIDIA_MODELLI.map((m) => m.id);
  ['black-forest-labs/flux.2-dev', 'black-forest-labs/flux.2-klein-9b', 'stabilityai/stable-diffusion-3.5-large'].forEach((r) => { assert.ok(!ids.includes(r), r); assert.ok(A.NVIDIA_RITIRATI[r], r); assert.ok(A.modelloNvidia(A.NVIDIA_RITIRATI[r]), 'destinazione esistente'); });
  assert.ok(ids.includes('black-forest-labs/flux-3-image-klein'));
  assert.strictEqual(A.NVIDIA_MODELLI.find((m) => m.ruolo === 'veloce').id, 'black-forest-labs/flux.2-klein-4b');
  assert.strictEqual(A.NVIDIA_MODELLI.find((m) => m.ruolo === 'qualita').id, 'black-forest-labs/flux-3-image-klein');
  assert.ok(A.NVIDIA_MODELLI.every((m) => m.riferimento === false), 'NVIDIA: nessun riferimento');
  assert.strictEqual(A.NVIDIA_PREDEFINITO, 'black-forest-labs/flux.2-klein-4b');
});
prova('NVIDIA flux.1-schnell: mode base, steps 4, cfg_scale 0, samples 1, 1024, seed mai 0', () => {
  const r = A.nvidiaRichiesta('black-forest-labs/flux.1-schnell', 'a cat', 'nvapi-X', { seed: 7 });
  assert.strictEqual(r.url, 'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell');
  assert.strictEqual(r.metodo, 'POST'); assert.strictEqual(r.intestazioni.Authorization, 'Bearer nvapi-X'); assert.strictEqual(r.intestazioni.Accept, 'application/json');
  assert.deepStrictEqual(r.corpo, { prompt: 'a cat', mode: 'base', width: 1024, height: 1024, seed: 7, steps: 4, cfg_scale: 0, samples: 1 });
  for (let i = 0; i < 200; i++) assert.ok(A.nvidiaCorpo('black-forest-labs/flux.1-schnell', 'x').seed >= 1);
  assert.strictEqual(A.nvidiaCorpo('black-forest-labs/flux.1-schnell', 'x'.repeat(12000)).prompt.length, 10000);
});
prova('NVIDIA flux.2-klein-4b: mode «Image Generation» (non «Image Editing»), steps 4, cfg_scale 0', () => {
  const c = A.nvidiaCorpo('black-forest-labs/flux.2-klein-4b', 'a dog', { seed: 5 });
  assert.deepStrictEqual(c, { prompt: 'a dog', mode: 'Image Generation', width: 1024, height: 1024, seed: 5, steps: 4, cfg_scale: 0, samples: 1 });
  assert.ok(!('image' in c) && !/Editing/.test(c.mode));
});
prova('NVIDIA flux-3-image-klein: prompt ≤ 2000, steps 50, cfg_scale 3.5', () => {
  const c = A.nvidiaCorpo('black-forest-labs/flux-3-image-klein', 'p'.repeat(2500), { seed: 9 });
  assert.strictEqual(c.prompt.length, 2000); assert.strictEqual(c.steps, 50); assert.strictEqual(c.cfg_scale, 3.5); assert.strictEqual(c.mode, 'Image Generation'); assert.strictEqual(c.samples, 1); assert.strictEqual(c.width, 1024);
  assert.ok(c.cfg_scale > 1 && c.cfg_scale <= 20);
});
prova('NVIDIA flux.1-dev, SDXL, SD3: corpi come prima', () => {
  const d = A.nvidiaCorpo('black-forest-labs/flux.1-dev', 'x', { seed: 1 });
  assert.deepStrictEqual(d, { prompt: 'x', mode: 'base', cfg_scale: 3.5, width: 1024, height: 1024, seed: 1, steps: 30 });
  const x = A.nvidiaCorpo('stabilityai/stable-diffusion-xl', 'x', { seed: 1 });
  assert.deepStrictEqual(x.text_prompts, [{ text: 'x', weight: 1 }]); assert.strictEqual(x.cfg_scale, 5); assert.strictEqual(x.steps, 25);
  const s = A.nvidiaCorpo('stabilityai/stable-diffusion-3-medium', 'x', { seed: 1 });
  assert.strictEqual(s.aspect_ratio, '1:1'); assert.strictEqual(s.prompt, 'x');
  assert.strictEqual(A.nvidiaCorpo('qwen/qwen-image', 'x', { seed: 1 }).steps, 4, 'slug sconosciuto: corpo generico');
});

// ---- NVIDIA: risposte ed errori -----------------------------------------------------------------
prova('NVIDIA risposta: artifacts[0].base64 JPEG → data URL', () => {
  assert.strictEqual(A.nvidiaRisposta({ artifacts: [{ base64: B64_JPEG, finishReason: 'SUCCESS', seed: 3 }] }), 'data:image/jpeg;base64,' + B64_JPEG);
  assert.ok(A.nvidiaRisposta({ artifacts: [{ base64: B64_PNG, finishReason: 'SUCCESS' }] }).startsWith('data:image/png;'));
});
prova('NVIDIA risposta: CONTENT_FILTERED e ERROR sono errori chiari; senza immagine anche', () => {
  let e = null; try { A.nvidiaRisposta({ artifacts: [{ base64: '', finishReason: 'CONTENT_FILTERED' }] }); } catch (x) { e = x; }
  assert.ok(e && e.tipo === 'filtro' && /filtro dei contenuti/.test(e.message), e && e.message);
  e = null; try { A.nvidiaRisposta({ artifacts: [{ finishReason: 'ERROR' }] }); } catch (x) { e = x; }
  assert.ok(e && e.tipo === 'altro' && /ERROR/.test(e.message));
  e = null; try { A.nvidiaRisposta({}); } catch (x) { e = x; }
  assert.ok(e && /senza immagine/.test(e.message));
});
prova('NVIDIA errori: 401/403 chiave, 402 credito, 404 modello, 422 parametri, 429 limite, 5xx server', () => {
  const t = (st, id) => A.nvidiaErrore(st, 'dettaglio', id || 'black-forest-labs/flux.1-schnell');
  assert.strictEqual(t(401).tipo, 'chiave'); assert.strictEqual(t(403).tipo, 'chiave'); assert.ok(/Chiave NVIDIA non valida/.test(t(401).message));
  assert.strictEqual(t(402).tipo, 'quota'); assert.ok(/Credito NVIDIA finito/.test(t(402).message));
  assert.strictEqual(t(404).tipo, 'modello');
  assert.ok(/flux-3-image-klein/.test(t(404, 'black-forest-labs/flux.2-dev').message), 'un modello ritirato dice dove passare');
  assert.strictEqual(t(422).tipo, 'altro'); assert.ok(/422/.test(t(422).message));
  assert.strictEqual(t(429).tipo, 'limite'); assert.ok(/40 al minuto/.test(t(429).message));
  assert.strictEqual(t(503).tipo, 'server');
});

// ---- Cloudflare ------------------------------------------------------------------------------------
prova('catalogo Cloudflare: schnell veloce, klein-4b qualità; FLUX.2 con riferimento e multipart; Leonardo senza', () => {
  const m = (v) => A.modelloCloudflare('@cf/' + v);
  assert.strictEqual(A.CLOUDFLARE_MODELLI.find((x) => x.ruolo === 'veloce').value, '@cf/black-forest-labs/flux-1-schnell');
  assert.strictEqual(A.CLOUDFLARE_MODELLI.find((x) => x.ruolo === 'qualita').value, '@cf/black-forest-labs/flux-2-klein-4b');
  ['black-forest-labs/flux-2-klein-4b', 'black-forest-labs/flux-2-klein-9b', 'black-forest-labs/flux-2-dev'].forEach((v) => { assert.ok(m(v).multipart && m(v).riferimento, v); });
  ['black-forest-labs/flux-1-schnell', 'leonardo/lucid-origin', 'leonardo/phoenix-1.0'].forEach((v) => { assert.ok(m(v) && !m(v).multipart && !m(v).riferimento, v); });
  assert.strictEqual(A.CLOUDFLARE_PREDEFINITO, '@cf/black-forest-labs/flux-2-klein-4b');
});
prova('Cloudflare schnell: JSON semplice (prompt ≤ 2048, steps 4), niente seed né immagini anche se richieste', () => {
  const r = A.cloudflareRichiesta('https://flux.tuoaccount.workers.dev', 'tok', '@cf/black-forest-labs/flux-1-schnell', 'q'.repeat(3000), { riferimenti: ['data:image/jpeg;base64,AAAA'], seed: 3 });
  assert.strictEqual(r.url, 'https://flux.tuoaccount.workers.dev'); assert.strictEqual(r.intestazioni.Authorization, 'Bearer tok');
  assert.strictEqual(r.corpo.prompt.length, 2048); assert.strictEqual(r.corpo.steps, 4); assert.strictEqual(r.corpo.model, '@cf/black-forest-labs/flux-1-schnell');
  assert.ok(!('images' in r.corpo) && !('seed' in r.corpo));
  assert.ok(!('Authorization' in A.cloudflareRichiesta('u', '', '@cf/black-forest-labs/flux-1-schnell', 'x').intestazioni));
});
prova('Cloudflare FLUX.2: seed, width/height e riferimenti in base64 puro (max 4); 9B e Dev senza steps', () => {
  const k = A.cloudflareCorpo('@cf/black-forest-labs/flux-2-klein-4b', 'a cow', { seed: 11, riferimenti: ['data:image/jpeg;base64,QUJD', 'REVG', '', 'x1', 'x2', 'x3'] });
  assert.strictEqual(k.seed, 11); assert.strictEqual(k.steps, 4); assert.strictEqual(k.width, 1024); assert.strictEqual(k.height, 1024);
  assert.deepStrictEqual(k.images, ['QUJD', 'REVG', 'x1', 'x2']);
  ['@cf/black-forest-labs/flux-2-klein-9b', '@cf/black-forest-labs/flux-2-dev'].forEach((v) => { const c = A.cloudflareCorpo(v, 'x', {}); assert.ok(!('steps' in c), v); assert.ok(c.seed >= 1, v); assert.ok(!('images' in c)); });
  assert.ok(!('images' in A.cloudflareCorpo('@cf/black-forest-labs/flux-2-klein-4b', 'x', {})), 'senza riferimenti nessun campo');
});
prova('Cloudflare risposta: image base64 → data URL; riferimenti usati; Worker vecchio → avviso', () => {
  let r = A.cloudflareRisposta({ image: B64_PNG, rif: 1 }, 1);
  assert.ok(r.dataUrl.startsWith('data:image/png;base64,') && r.riferimentiUsati === 1 && r.avviso === '');
  r = A.cloudflareRisposta({ image: B64_JPEG }, 1); // un Worker non aggiornato non scrive «rif»
  assert.ok(r.dataUrl.startsWith('data:image/jpeg;') && r.riferimentiUsati === 0 && /Worker Cloudflare non è aggiornato/.test(r.avviso));
  assert.strictEqual(A.cloudflareRisposta({ image: B64_JPEG }, 0).avviso, '');
  assert.throws(() => A.cloudflareRisposta({}, 0), /Nessuna immagine/);
  let e = null; try { A.cloudflareRisposta({ error: '4006: you have used up your daily free allocation of 10,000 neurons' }, 0); } catch (x) { e = x; }
  assert.ok(e && e.tipo === 'quota');
});
prova('Cloudflare errori: quota (402, 429+testo, 4006), chiave (401/403), limite (429), filtro, modello', () => {
  const q = A.cloudflareErrore(429, '4006: you have used up your daily free allocation of 10,000 neurons, please upgrade to Cloudflare\'s Workers Paid plan');
  assert.strictEqual(q.tipo, 'quota'); assert.ok(/Quota giornaliera Cloudflare finita/.test(q.message) && /riprova domani/.test(q.message));
  assert.strictEqual(A.cloudflareErrore(402, '').tipo, 'quota');
  assert.strictEqual(A.cloudflareErrore(500, 'AiError: daily free allocation exceeded').tipo, 'quota');
  assert.strictEqual(A.cloudflareErrore(401, 'Unauthorized').tipo, 'chiave'); assert.ok(/Auth Token/.test(A.cloudflareErrore(401, '').message));
  assert.strictEqual(A.cloudflareErrore(403, '').tipo, 'chiave');
  assert.strictEqual(A.cloudflareErrore(429, 'too many').tipo, 'limite');
  assert.strictEqual(A.cloudflareErrore(500, 'AiError: NSFW content flagged').tipo, 'filtro');
  assert.strictEqual(A.cloudflareErrore(400, 'No such model @cf/x').tipo, 'modello');
  assert.strictEqual(A.cloudflareErrore(500, 'boh').tipo, 'server');
});

// ---- Pollinations.ai -------------------------------------------------------------------------------
prova('catalogo Pollinations: predefinito Z-Image Turbo, modelli mappati, senza riferimento', () => {
  assert.strictEqual(A.POLLINATIONS_PREDEFINITO, 'tongyi-mai/z-image-turbo');
  assert.strictEqual(A.POLLINATIONS_MODELLI.find((m) => m.ruolo === 'veloce').id, 'tongyi-mai/z-image-turbo');
  assert.strictEqual(A.POLLINATIONS_MODELLI.find((m) => m.ruolo === 'qualita').id, 'black-forest-labs/flux.2-klein-4b');
  assert.ok(A.POLLINATIONS_MODELLI.every((m) => m.riferimento === false));
  assert.ok(A.modelloPollinations('tongyi-mai/z-image-turbo'));
  assert.strictEqual(A.modelloPollinations('inesistente'), null);
});
prova('Pollinations richiesta/risposta/errori: URL, Bearer, b64_json, data URI, errori tipizzati', () => {
  const rq = A.pollinationsRichiesta('tongyi-mai/z-image-turbo', 'a cat', 'sk_prova', { seed: 12, width: 512, height: 512 });
  assert.strictEqual(rq.url, 'https://gen.pollinations.ai/v1/images/generations');
  assert.strictEqual(rq.metodo, 'POST');
  assert.strictEqual(rq.intestazioni.Authorization, 'Bearer sk_prova');
  assert.deepStrictEqual(rq.corpo, { model: 'tongyi-mai/z-image-turbo', prompt: 'a cat', size: '512x512', n: 1, seed: 12, response_format: 'b64_json' });
  assert.strictEqual(A.pollinationsCorpo('tongyi-mai/z-image-turbo', 'p'.repeat(5000)).prompt.length, 4000);
  assert.strictEqual(A.pollinationsRisposta({ data: [{ b64_json: B64_JPEG }] }), 'data:image/jpeg;base64,' + B64_JPEG);
  assert.strictEqual(A.pollinationsRisposta({ data: [{ b64_json: 'data:image/png;base64,' + B64_PNG }] }), 'data:image/png;base64,' + B64_PNG);
  assert.throws(() => A.pollinationsRisposta({}), /senza immagine/);
  let e = null; try { A.pollinationsRisposta({ error: { message: 'Insufficient pollen balance' } }); } catch (x) { e = x; }
  assert.ok(e && e.tipo === 'quota');
  assert.strictEqual(A.pollinationsErrore(401, 'Unauthorized').tipo, 'chiave');
  assert.strictEqual(A.pollinationsErrore(402, 'Payment required').tipo, 'quota');
  assert.strictEqual(A.pollinationsErrore(429, 'Too many').tipo, 'limite');
  assert.strictEqual(A.pollinationsErrore(404, 'Model not found').tipo, 'modello');
  assert.strictEqual(A.pollinationsErrore(400, 'NSFW content filter').tipo, 'filtro');
  assert.strictEqual(A.pollinationsErrore(503, 'Down').tipo, 'server');
});

// ---- Preferenze salvate ----------------------------------------------------------------------------
prova('migrazione: un modello NVIDIA ritirato passa a uno esistente e si ricorda il vecchio; i validi restano', () => {
  const m = memoria({ nvidia_image_model: 'black-forest-labs/flux.2-dev', cloudflare_model: '@cf/black-forest-labs/flux-2-klein-9b' });
  const r = A.migraPreferenze(m);
  assert.deepStrictEqual(r.nvidia, { da: 'black-forest-labs/flux.2-dev', a: 'black-forest-labs/flux-3-image-klein' });
  assert.strictEqual(m.getItem('nvidia_image_model'), 'black-forest-labs/flux-3-image-klein'); assert.strictEqual(m.getItem('nvidia_image_model_migrato'), 'black-forest-labs/flux.2-dev');
  assert.strictEqual(r.cloudflare, null); assert.strictEqual(m.getItem('cloudflare_model'), '@cf/black-forest-labs/flux-2-klein-9b');
  const k = memoria({ nvidia_image_model: 'black-forest-labs/flux.2-klein-9b' }); A.migraPreferenze(k);
  assert.strictEqual(k.getItem('nvidia_image_model'), 'black-forest-labs/flux-3-image-klein');
  const ok1 = memoria({ nvidia_image_model: 'black-forest-labs/flux.1-schnell' }); assert.strictEqual(A.migraPreferenze(ok1).nvidia, null); assert.strictEqual(ok1.getItem('nvidia_image_model'), 'black-forest-labs/flux.1-schnell');
  const cf = memoria({ cloudflare_model: '@cf/vecchio/inesistente' }); assert.ok(A.migraPreferenze(cf).cloudflare); assert.strictEqual(cf.getItem('cloudflare_model'), A.CLOUDFLARE_PREDEFINITO);
  const pl = memoria({ pollinations_model: 'vecchio/inesistente' }); assert.ok(A.migraPreferenze(pl).pollinations); assert.strictEqual(pl.getItem('pollinations_model'), A.POLLINATIONS_PREDEFINITO);
  assert.deepStrictEqual(A.migraPreferenze(memoria({})), { nvidia: null, cloudflare: null, pollinations: null });
  assert.deepStrictEqual(A.ripulisciPersonalizzati(['qwen/qwen-image', 'black-forest-labs/flux.2-dev', 7]), ['qwen/qwen-image']);
});

// ---- Variazioni e piano -----------------------------------------------------------------------------
prova('variazioni: testo che cambia a ogni variante; «stile» non aggiunge testo; limitaN 1–12', () => {
  assert.notStrictEqual(A.testoVariazione('persone', '', 0), A.testoVariazione('persone', '', 1));
  assert.strictEqual(A.testoVariazione('persone', '', 0), A.testoVariazione('persone', '', A.VARIAZIONI.persone.en.length));
  assert.strictEqual(A.testoVariazione('', '', 3), ''); assert.strictEqual(A.testoVariazione('', 'di età diversa', 3), 'di età diversa');
  assert.ok(/different pose/.test(A.testoVariazione('pose', 'in cucina', 0)) && /in cucina/.test(A.testoVariazione('pose', 'in cucina', 0)));
  assert.strictEqual(A.testoVariazione('stile', '', 2), '');
  assert.deepStrictEqual([0, 1, 5, 12, 13, 99, 'x', 3.6].map(A.limitaN), [1, 1, 5, 12, 12, 12, 1, 4]);
  assert.strictEqual(A.testoCarta({ label: 'beve', soggetto: 'nonno' }), 'nonno beve'); assert.strictEqual(A.testoCarta({ label: 'Il nonno beve', azione: 'beve', soggetto: 'nonno' }), 'nonno beve'); assert.strictEqual(A.testoCarta({ label: 'gatto' }), 'gatto');
});
prova('pianifica: n compiti per gruppo, NESSUN riferimento di default, semi diversi, testi scelti dall\'utente', () => {
  const g = [{ indici: [0, 1], conImmagine: [0, 1] }, { indici: [2], conImmagine: [] }];
  const c = A.pianifica(g, 3);
  assert.strictEqual(c.length, 6); assert.ok(c.every((x) => x.rif === null), 'di default niente riferimento');
  assert.deepStrictEqual(c.map((x) => x.gruppo), [0, 0, 0, 1, 1, 1]); assert.strictEqual(c[3].base, 2);
  assert.ok(c.every((x) => x.seme >= 1) && new Set(c.map((x) => x.seme)).size === 6, 'un seme diverso per immagine');
  const r = A.pianifica(g, 3, { riferimento: true, testi: [['a', 'b', 'c'], ['d', 'e', 'f']] });
  assert.deepStrictEqual(r.slice(0, 3).map((x) => x.rif), [0, 1, 0]); assert.deepStrictEqual(r.slice(3).map((x) => x.rif), [null, null, null], 'senza immagini nessun riferimento');
  assert.deepStrictEqual(r.map((x) => x.testo), ['a', 'b', 'c', 'd', 'e', 'f']);
});
prova('concetto: persona (nonno), azione (beve), coppia (nonno + beve), oggetto (mela), anche con l\'articolo', () => {
  const T = (it, f) => A.tipoConcetto(it, f);
  assert.strictEqual(T({ label: 'nonno' }), 'soggetto'); assert.strictEqual(T({ label: 'Il nonno' }), 'soggetto'); assert.strictEqual(T({ label: 'nonno', soggetto: 'nonno' }), 'soggetto');
  assert.strictEqual(T({ label: 'beve' }), 'azione'); assert.strictEqual(T({ label: 'mangia la mela' }), 'azione'); assert.strictEqual(T({ label: 'x', azione: 'corre' }), 'azione');
  assert.strictEqual(T({ label: 'beve', soggetto: 'nonno' }), 'coppia'); assert.strictEqual(T({ label: 'x', azione: 'beve', soggetto: 'nonno' }), 'coppia');
  assert.strictEqual(T({ label: 'mela' }), 'oggetto'); assert.strictEqual(T({ label: 'lavagna' }), 'oggetto'); assert.strictEqual(T({ label: 'dama' }), 'oggetto'); assert.strictEqual(T({ label: "l'uovo" }), 'oggetto');
  assert.strictEqual(T({ label: 'mela' }, 'azione'), 'azione', 'tipo forzato dall\'utente'); assert.strictEqual(T({ label: 'mela' }, 'auto'), 'oggetto');
});
prova('descrizioni: «nonno» → signori anziani diversi; «beve» → persone diverse che bevono; «mela» → mele diverse; coppia → entrambi', () => {
  const ing = (t) => ({ beve: 'drinking water', mela: 'apple', 'mangia la mela': 'eating an apple' }[t] || t);
  const nonno = A.descrizioniConcetto({ label: 'nonno' }, 12, { ingl: ing });
  assert.strictEqual(nonno.length, 12); assert.strictEqual(new Set(nonno).size, 12, 'tutte diverse');
  assert.ok(nonno.every((d) => /^an elderly man, /.test(d)), 'tutte corrispondono alla categoria');
  assert.ok(new Set(nonno.map((d) => d.split(', ')[1])).size === 12, 'etnia diversa a ogni immagine'); assert.ok(new Set(nonno.map((d) => d.split(', ')[3])).size >= 8, 'abbigliamento variato');
  assert.ok(nonno.some((d) => /glasses/.test(d)) && nonno.some((d) => /hat|scarf/.test(d)));
  assert.ok(!nonno.some((d) => /nonno/.test(d)), 'niente italiano per un soggetto noto');
  const beve = A.descrizioniConcetto({ label: 'beve' }, 6, { ingl: ing });
  assert.strictEqual(new Set(beve).size, 6); assert.ok(beve.every((d) => /drinking water/.test(d)));
  assert.ok(new Set(beve.map((d) => d.split(' drinking')[0])).size >= 6, 'persone diverse'); assert.ok(new Set(beve.map((d) => d.split(', ').pop())).size >= 6, 'luoghi diversi');
  const mele = A.descrizioniConcetto({ label: 'mela' }, 12, { ingl: ing });
  assert.strictEqual(new Set(mele).size, 12); assert.ok(mele.every((d) => /^apple, /.test(d)));
  assert.ok(!mele.some((d) => /elderly|descent|wearing/.test(d)), 'un oggetto non diventa una persona');
  const coppia = A.descrizioniConcetto({ label: 'beve', soggetto: 'nonno' }, 5, { ingl: ing });
  assert.strictEqual(new Set(coppia).size, 5); assert.ok(coppia.every((d) => /^an elderly man drinking water, /.test(d)), coppia[0]);
  const c2 = A.descrizioniConcetto({ label: 'x', azione: 'mangia la mela', soggetto: 'bambina' }, 3, { ingl: ing });
  assert.ok(c2.every((d) => /^a young girl eating an apple, /.test(d)));
  // senza traduzione resta l'italiano; tipo forzato; stessa k = stessa descrizione (anteprima stabile)
  assert.ok(/^a young boy gioca, /.test(A.descriviConcetto({ label: 'gioca', soggetto: 'bambino' }, 0)));
  assert.strictEqual(A.descriviConcetto({ label: 'mela' }, 4), A.descriviConcetto({ label: 'mela' }, 4));
  assert.ok(/^an elderly man, /.test(A.descriviConcetto({ label: 'signore' }, 0, { tipo: 'soggetto' })));
  assert.ok(/a different|classic|larger|smaller|pattern|color/.test(A.descriviConcetto({ label: 'sedia' }, 1)));
  // soggetto non-persona in una coppia: nessun descrittore da persona
  assert.ok(!/descent|wearing/.test(A.descriviConcetto({ label: 'corre', soggetto: 'cane' }, 2)));
});
prova('promptDescrizioni: chiede N righe diverse in inglese a un modello di testo, adatte al tipo', () => {
  assert.ok(/"nonno"/.test(A.promptDescrizioni({ label: 'nonno' }, 4)) && /4 short/.test(A.promptDescrizioni({ label: 'nonno' }, 4)) && /match the category/.test(A.promptDescrizioni({ label: 'nonno' }, 4)));
  assert.ok(/performing the action/.test(A.promptDescrizioni({ label: 'beve' }, 3)) && /same kind of object/.test(A.promptDescrizioni({ label: 'mela' }, 3)) && /nonno beve/.test(A.promptDescrizioni({ label: 'beve', soggetto: 'nonno' }, 3)));
});

// ---- Il ciclo delle varianti ---------------------------------------------------------------------------
const compiti = (n) => A.pianifica([{ indici: [0], conImmagine: [0] }], n, { riferimento: true });
const senzaPausa = { dormi: async () => {}, pausaMs: 0 };
prova('ciclo: N immagini in sequenza, ognuna salvata appena pronta, avanzamento', async () => {
  const salvate = [], fasi = [];
  const e = await A.eseguiVarianti(Object.assign({ compiti: compiti(5), genera: async (c) => 'img' + c.k, salva: async (img) => { salvate.push(img); }, suProgresso: (p) => fasi.push(p.fase + p.i) }, senzaPausa));
  assert.deepStrictEqual(salvate, ['img0', 'img1', 'img2', 'img3', 'img4']); assert.strictEqual(e.riuscite, 5); assert.strictEqual(e.interrotta, null); assert.deepStrictEqual(e.errori, []);
  assert.deepStrictEqual(fasi.slice(0, 4), ['inizio0', 'ok0', 'inizio1', 'ok1']);
});
prova('ciclo: si ferma alla prima quota finita e le immagini riuscite restano', async () => {
  const salvate = []; let chiamate = 0;
  const e = await A.eseguiVarianti(Object.assign({ compiti: compiti(6), genera: async (c) => { chiamate++; if (c.k === 3) throw A.cloudflareErrore(429, '4006 daily free allocation neurons'); return 'img' + c.k; }, salva: async (i) => { salvate.push(i); } }, senzaPausa));
  assert.deepStrictEqual(salvate, ['img0', 'img1', 'img2']); assert.strictEqual(chiamate, 4, 'nessuna richiesta dopo la quota finita');
  assert.strictEqual(e.interrotta, 'quota'); assert.ok(/riprova domani/.test(e.messaggio)); assert.strictEqual(e.riuscite, 3);
});
prova('ciclo: chiave non valida ferma subito; contenuto filtrato salta solo quella; tre errori di fila fermano', async () => {
  let e = await A.eseguiVarianti(Object.assign({ compiti: compiti(4), genera: async () => { throw A.nvidiaErrore(401, '', 'x'); }, salva: async () => {} }, senzaPausa));
  assert.strictEqual(e.interrotta, 'chiave'); assert.strictEqual(e.errori.length, 1);
  const salvate = [];
  e = await A.eseguiVarianti(Object.assign({ compiti: compiti(4), genera: async (c) => { if (c.k === 1) throw A.nvidiaRisposta({ artifacts: [{ finishReason: 'CONTENT_FILTERED' }] }); return 'ok' + c.k; }, salva: async (i) => { salvate.push(i); } }, senzaPausa));
  assert.deepStrictEqual(salvate, ['ok0', 'ok2', 'ok3']); assert.strictEqual(e.errori.length, 1); assert.strictEqual(e.errori[0].tipo, 'filtro'); assert.strictEqual(e.interrotta, null);
  e = await A.eseguiVarianti(Object.assign({ compiti: compiti(8), genera: async () => { throw A.errore('server', 'giù'); }, salva: async () => {} }, senzaPausa));
  assert.strictEqual(e.interrotta, 'errori'); assert.strictEqual(e.errori.length, 3);
});
prova('ciclo: troppe richieste → una pausa e un nuovo tentativo; poi si ferma', async () => {
  let n = 0; const pause = [];
  let e = await A.eseguiVarianti({ compiti: compiti(2), dormi: async (ms) => { pause.push(ms); }, attesaLimiteMs: 1234, pausaMs: 0, genera: async (c) => { n++; if (n === 1) throw A.nvidiaErrore(429, '', 'x'); return 'i' + c.k; }, salva: async () => {} });
  assert.strictEqual(e.riuscite, 2); assert.deepStrictEqual(pause, [1234]);
  e = await A.eseguiVarianti({ compiti: compiti(3), dormi: async () => {}, pausaMs: 0, genera: async () => { throw A.nvidiaErrore(429, '', 'x'); }, salva: async () => {} });
  assert.strictEqual(e.interrotta, 'limite');
});
prova('ciclo: annulla ferma dopo l\'immagine in corso (che resta)', async () => {
  let annulla = false; const salvate = [];
  const e = await A.eseguiVarianti(Object.assign({ compiti: compiti(6), annullato: () => annulla, genera: async (c) => { if (c.k === 2) annulla = true; return 'i' + c.k; }, salva: async (i) => { salvate.push(i); } }, senzaPausa));
  assert.deepStrictEqual(salvate, ['i0', 'i1', 'i2']); assert.strictEqual(e.interrotta, 'annullata');
});

// ---- Il codice vero (nvidia.js, pollinations.js) con fetch finto ---------------------------------------------
function ambiente(init) {
  const sb = { console, setTimeout, Math, JSON, Date, Promise, Blob, btoa, atob, Uint8Array, TextEncoder, Image: function () {} };
  sb.window = sb; sb.self = sb;
  sb.localStorage = memoria(init);
  sb.document = { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null };
  sb.chiamate = [];
  sb.risposte = [];
  sb.fetch = async (url, o) => { const corpo = o && o.body ? JSON.parse(o.body) : null; sb.chiamate.push({ url, metodo: o && o.method, intestazioni: o && o.headers, corpo }); const r = sb.risposte.shift() || { stato: 200, json: {} }; return { ok: r.stato >= 200 && r.stato < 300, status: r.stato, json: async () => r.json, text: async () => JSON.stringify(r.json) }; };
  vm.createContext(sb);
  for (const f of ['immagini-ai', 'nvidia', 'pollinations']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), sb, { filename: f + '.js' });
  return sb;
}
const ev = (sb, codice) => vm.runInContext(codice, sb);

prova('nvidia.js: ogni modello chiama il suo endpoint con il suo corpo e legge artifacts[0].base64', async () => {
  const sb = ambiente({ nvidia_api_key: 'nvapi-PROVA' });
  for (const id of ['black-forest-labs/flux.2-klein-4b', 'black-forest-labs/flux-3-image-klein', 'black-forest-labs/flux.1-schnell', 'black-forest-labs/flux.1-dev']) {
    sb.risposte.push({ stato: 200, json: { artifacts: [{ base64: B64_JPEG, finishReason: 'SUCCESS', seed: 1 }] } });
    const url = await ev(sb, `generateNvidiaImage('a cat', null, { model: ${JSON.stringify(id)} })`);
    const c = sb.chiamate[sb.chiamate.length - 1];
    assert.strictEqual(c.url, 'https://ai.api.nvidia.com/v1/genai/' + id); assert.strictEqual(c.intestazioni.Authorization, 'Bearer nvapi-PROVA');
    assert.ok(/^a cat, single subject, centered, isolated on a pure white background/.test(c.corpo.prompt)); assert.ok(url.startsWith('data:image/jpeg;base64,'));
    if (id.endsWith('klein-4b')) assert.ok(c.corpo.mode === 'Image Generation' && c.corpo.steps === 4);
    if (id.endsWith('image-klein')) assert.ok(c.corpo.steps === 50 && c.corpo.cfg_scale === 3.5);
    if (id.endsWith('schnell')) assert.ok(c.corpo.mode === 'base' && c.corpo.cfg_scale === 0 && c.corpo.samples === 1);
  }
});
prova('nvidia.js: la preferenza di un modello ritirato migra; elenco senza i ritirati; errori con il tipo giusto', async () => {
  const sb = ambiente({ nvidia_api_key: 'k', nvidia_image_model: 'black-forest-labs/flux.2-dev', nvidia_img_custom: JSON.stringify(['black-forest-labs/flux.2-klein-9b', 'qwen/qwen-image']) });
  assert.strictEqual(ev(sb, 'getNvidiaImageModel()'), 'black-forest-labs/flux-3-image-klein');
  assert.strictEqual(sb.localStorage.getItem('nvidia_image_model'), 'black-forest-labs/flux-3-image-klein');
  const ids = ev(sb, 'getNvidiaAvailableImageModels().map(m => m.id)');
  assert.ok(ids.includes('black-forest-labs/flux-3-image-klein') && ids.includes('black-forest-labs/flux.2-klein-4b') && !ids.includes('black-forest-labs/flux.2-dev') && !ids.includes('black-forest-labs/flux.2-klein-9b') && ids.includes('qwen/qwen-image'), ids.join());
  // una cache dell'elenco vecchia (v2) non deve riportare i ritirati
  const sb2 = ambiente({ nvidia_img_available_v2: JSON.stringify({ ts: 1, ids: ['black-forest-labs/flux.2-dev'] }) });
  assert.ok(!ev(sb2, 'getNvidiaAvailableImageModels().map(m => m.id)').includes('black-forest-labs/flux.2-dev'));
  const tipo = async (stato, json) => { sb.risposte.push({ stato, json }); try { await ev(sb, "generateNvidiaImage('x', null, { model: 'black-forest-labs/flux.1-schnell' })"); return 'nessuno'; } catch (e) { return e.tipo + '|' + e.message; } };
  assert.ok((await tipo(401, { detail: 'bad key' })).startsWith('chiave|Chiave NVIDIA non valida'));
  assert.ok((await tipo(429, {})).startsWith('limite|'));
  assert.ok((await tipo(200, { artifacts: [{ finishReason: 'CONTENT_FILTERED' }] })).startsWith('filtro|'));
  assert.ok((await tipo(404, {})).startsWith('modello|'));
  const sbSenza = ambiente({});
  await assert.rejects(() => ev(sbSenza, "generateNvidiaImage('x', null)"), (e) => e.tipo === 'chiave');
});
prova('pollinations.js: Cloudflare invia JSON al Worker (modello, steps, seed, riferimenti) e capisce la risposta', async () => {
  const sb = ambiente({ cloudflare_worker_url: 'https://flux.tuoaccount.workers.dev', cloudflare_auth_token: 'tok', cloudflare_model: '@cf/black-forest-labs/flux-1-schnell' });
  sb.risposte.push({ stato: 200, json: { image: B64_JPEG } });
  const url = await ev(sb, "generateCloudflareImage('a boy', 'cartoon')");
  let c = sb.chiamate[0];
  assert.strictEqual(c.url, 'https://flux.tuoaccount.workers.dev'); assert.strictEqual(c.intestazioni.Authorization, 'Bearer tok');
  assert.strictEqual(c.corpo.model, '@cf/black-forest-labs/flux-1-schnell'); assert.strictEqual(c.corpo.steps, 4); assert.ok(/a boy, isolated on pure white background/.test(c.corpo.prompt) && /cartoon style/.test(c.corpo.prompt));
  assert.ok(url.startsWith('data:image/jpeg;base64,'));
  sb.risposte.push({ stato: 200, json: { image: B64_JPEG, rif: 1 } });
  const r = await ev(sb, "generateCloudflareImageEx('a boy', null, { model: '@cf/black-forest-labs/flux-2-klein-4b', riferimenti: ['data:image/jpeg;base64,QUJD'], seed: 42 })");
  c = sb.chiamate[1];
  assert.deepStrictEqual(Array.from(c.corpo.images), ['QUJD']); assert.strictEqual(c.corpo.seed, 42); assert.strictEqual(c.corpo.model, '@cf/black-forest-labs/flux-2-klein-4b');
  assert.strictEqual(r.riferimentiUsati, 1); assert.strictEqual(r.avviso, '');
  sb.risposte.push({ stato: 200, json: { image: B64_JPEG } });
  assert.ok(/non è aggiornato/.test((await ev(sb, "generateCloudflareImageEx('a boy', null, { model: '@cf/black-forest-labs/flux-2-klein-4b', riferimenti: ['QUJD'] })")).avviso));
  const tipo = async (stato, json) => { sb.risposte.push({ stato, json }); try { await ev(sb, "generateCloudflareImage('x')"); return 'nessuno'; } catch (e) { return e.tipo + '|' + e.message; } };
  assert.ok((await tipo(429, { error: '4006: you have used up your daily free allocation of 10,000 neurons' })).startsWith('quota|Quota giornaliera Cloudflare finita'));
  assert.ok((await tipo(401, { error: 'Unauthorized' })).startsWith('chiave|'));
  assert.ok((await tipo(200, {})).startsWith('altro|Nessuna immagine'));
  await assert.rejects(() => ev(ambiente({}), "generateCloudflareImage('x')"), (e) => e.tipo === 'chiave' && /Worker URL non configurato/.test(e.message));
});
prova('pollinations.js: generatePollinationsImage invia Z-Image Turbo con Bearer e gestisce errori', async () => {
  const sb = ambiente({ pollinations_api_key: 'sk_test_123' });
  sb.risposte.push({ stato: 200, json: { data: [{ b64_json: B64_PNG }] } });
  const url = await ev(sb, "generatePollinationsImage('a red apple', 'realistic', { seed: 77 })");
  const c = sb.chiamate[0];
  assert.strictEqual(c.url, 'https://gen.pollinations.ai/v1/images/generations');
  assert.strictEqual(c.intestazioni.Authorization, 'Bearer sk_test_123');
  assert.strictEqual(c.corpo.model, 'tongyi-mai/z-image-turbo');
  assert.strictEqual(c.corpo.seed, 77);
  assert.strictEqual(c.corpo.response_format, 'b64_json');
  assert.ok(/a red apple, isolated on pure white background/.test(c.corpo.prompt) && /realistic photograph/.test(c.corpo.prompt));
  assert.ok(url.startsWith('data:image/png;base64,'));
  sb.risposte.push({ stato: 401, json: { error: { message: 'Invalid API key' } } });
  await assert.rejects(() => ev(sb, "generatePollinationsImage('x')"), (e) => e.tipo === 'chiave');
  sb.risposte.push({ stato: 402, json: { error: { message: 'Insufficient pollen' } } });
  await assert.rejects(() => ev(sb, "generatePollinationsImage('x')"), (e) => e.tipo === 'quota');
  await assert.rejects(() => ev(ambiente({}), "generatePollinationsImage('x')"), (e) => e.tipo === 'chiave' && /Pollinations non configurata/.test(e.message));
});

// ---- Il Worker Cloudflare (codice incollato dall'utente), con un binding AI finto --------------------------
prova('Worker Cloudflare: costruisce il multipart con prompt, seed e input_image_N; risponde con rif; 429 sulla quota', async () => {
  const sb = ambiente({});
  const codice = ev(sb, 'CLOUDFLARE_WORKER_CODE').replace('export default', 'return');
  const worker = new Function(codice)();
  let visto = null;
  const env = { AI: { run: async (modello, input) => { visto = { modello }; if (input.multipart) { const f = await new Response(input.multipart.body, { headers: { 'content-type': input.multipart.contentType } }).formData(); visto.campi = {}; for (const [k, v] of f.entries()) visto.campi[k] = typeof v === 'string' ? v : 'file:' + v.size; } else visto.json = input; return { image: B64_JPEG }; } } };
  const chiama = (corpo, extra) => worker.fetch(new Request('https://w.example/', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, extra || {}), body: JSON.stringify(corpo) }), env);
  let r = await chiama({ prompt: 'a cat', width: 1024, height: 1024, steps: 4, seed: 99, model: '@cf/black-forest-labs/flux-2-klein-4b', images: [Buffer.from('rifA').toString('base64'), Buffer.from('rifBB').toString('base64')] });
  let j = await r.json();
  assert.strictEqual(r.status, 200); assert.strictEqual(j.rif, 2); assert.strictEqual(j.image, B64_JPEG);
  assert.strictEqual(visto.modello, '@cf/black-forest-labs/flux-2-klein-4b'); assert.strictEqual(visto.campi.prompt, 'a cat'); assert.strictEqual(visto.campi.seed, '99'); assert.strictEqual(visto.campi.steps, '4');
  assert.strictEqual(visto.campi.input_image_0, 'file:4'); assert.strictEqual(visto.campi.input_image_1, 'file:5');
  r = await chiama({ prompt: 'a cat', steps: 4, model: '@cf/black-forest-labs/flux-1-schnell', images: ['QUJD'] }); j = await r.json();
  assert.deepStrictEqual(visto.json, { prompt: 'a cat', width: 1024, height: 1024, steps: 4 }); assert.strictEqual(j.rif, 0, 'schnell non usa riferimenti');
  env.AI.run = async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); };
  r = await chiama({ prompt: 'x', model: '@cf/black-forest-labs/flux-1-schnell' }); assert.strictEqual(r.status, 429);
  env.AUTH_TOKEN = 'segreto';
  r = await chiama({ prompt: 'x' }); assert.strictEqual(r.status, 401);
  r = await chiama({ prompt: 'x' }, { Authorization: 'Bearer segreto' }); assert.strictEqual(r.status, 429);
});

(async () => {
  for (const [n, f] of prove) {
    try { await f(); ok++; console.log('  ✓ ' + n); } catch (e) { ko++; console.log('  ✗ ' + n + '\n      ' + (e && e.message)); }
  }
  console.log(`\n${ok} riuscite, ${ko} fallite`);
  process.exit(ko ? 1 : 0);
})();
