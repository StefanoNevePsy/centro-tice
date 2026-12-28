#!/usr/bin/env node
// Immagini Gemini nel browser vero, con Gemini finto (nessuna chiamata esce): 3 set con foto mancanti, selezione,
// invio in batch, RICARICA, arrivo, foto nei set giusti, parola in comune fatta una volta, scarto, tetto.
// NODE_PATH=/opt/node22/lib/node_modules node tools/test-gemini-browser.js   (TICE_SHOT=<cartella> salva le schermate)
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('Playwright non installato: prova nel browser saltata.'); process.exit(0); }
const radice = path.join(__dirname, '..'), foto = process.env.TICE_SHOT;
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
let n = 0, falliti = 0;
const ok = (c, m) => { n++; if (!c) falliti++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

// un PNG a tinta unita con un disco (una diversa per ogni richiesta)
function png(i) {
  const L = 128, col = [[200, 60, 50], [50, 130, 80], [60, 90, 190], [200, 150, 30], [130, 60, 160], [30, 150, 160]][i % 6];
  const raw = Buffer.alloc((L * 3 + 1) * L, 255);
  for (let y = 0; y < L; y++) { raw[y * (L * 3 + 1)] = 0; for (let x = 0; x < L; x++) if ((x - 64) ** 2 + (y - 64) ** 2 < (30 + (i % 5) * 6) ** 2) raw.set(col, y * (L * 3 + 1) + 1 + x * 3); }
  const crc = (b) => { let c, t = 0xffffffff; for (const v of b) { c = (t ^ v) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t = c ^ (t >>> 8); } return (t ^ 0xffffffff) >>> 0; };
  const pezzo = (tipo, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), x = Buffer.concat([Buffer.from(tipo), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(x)); return Buffer.concat([l, x, c]); };
  const h = Buffer.alloc(13); h.writeUInt32BE(L, 0); h.writeUInt32BE(L, 4); h[8] = 8; h[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pezzo('IHDR', h), pezzo('IDAT', zlib.deflateSync(raw)), pezzo('IEND', Buffer.alloc(0))]).toString('base64');
}

(async () => {
  const server = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(radice, p);
    if (!f.startsWith(radice) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': tipi[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((s) => server.listen(0, '127.0.0.1', s));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const opz = {};
  const pw = '/opt/pw-browsers';
  if (!process.env.CI && fs.existsSync(pw)) { const c = fs.readdirSync(pw).find((x) => x.startsWith('chromium-')); if (c) { const e = ['chrome-linux64', 'chrome-linux'].map((d) => `${pw}/${c}/${d}/chrome`).find((f) => fs.existsSync(f)); if (e) opz.executablePath = e; } }
  const b = await chromium.launch(opz), errori = [];
  const google = { batch: [], chiamate: [], pronti: false };
  try {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/tice-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.TICE_CONFIG={custodeUrl:'',googleClientId:''};" }));
    await ctx.route(/generativelanguage\.googleapis\.com|gstatic\.com|unpkg\.com|jsdelivr\.net|accounts\.google\.com/, (r) => {
      const q = r.request(), u = new URL(q.url());
      if (u.hostname !== 'generativelanguage.googleapis.com') return r.abort();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      const json = (x) => r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(x) });
      google.chiamate.push({ cosa: q.method() + ' ' + u.pathname, chiave: q.headers()['x-goog-api-key'] });
      if (u.pathname.endsWith(':batchGenerateContent')) {
        const c = q.postDataJSON().batch;
        google.batch.push({ name: 'batches/' + (google.batch.length + 1), displayName: c.display_name, richieste: c.input_config.requests.requests, modello: u.pathname });
        return json({ name: google.batch[google.batch.length - 1].name });
      }
      if (u.pathname === '/v1beta/batches') return json({ operations: google.batch.map((x) => ({ name: x.name, metadata: { displayName: x.displayName } })) });
      const bt = google.batch.find((x) => u.pathname === '/v1beta/' + x.name);
      if (!bt) return json({});
      if (!google.pronti) return json({ name: bt.name, metadata: { state: 'BATCH_STATE_RUNNING' } });
      return json({ name: bt.name, metadata: { state: 'BATCH_STATE_SUCCEEDED' }, response: { inlinedResponses: { inlinedResponses: bt.richieste.map((q2, i) => ({ metadata: q2.metadata, response: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png(i) } }] } }] } })) } } });
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errori.push(e.message));
    const attesa = (ms) => p.waitForTimeout(ms);
    const scatta = async (nome) => {
      if (!foto) return;
      for (const [suff, w, h] of [['telefono', 390, 844], ['tablet', 820, 1100]]) {
        for (const tema of ['taccuino', 'taccuino-scuro']) {
          await p.setViewportSize({ width: w, height: h });
          await p.evaluate((t) => selectTheme(t), tema); await attesa(250);
          await p.screenshot({ path: path.join(foto, `${nome}-${suff}-${tema === 'taccuino' ? 'chiaro' : 'scuro'}.png`) });
        }
      }
      await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => selectTheme('taccuino'));
    };
    const stretto = () => p.evaluate(() => [...document.querySelectorAll('.gi-corpo, .gi-foglio, .gi-impostazioni')].filter((e) => e.offsetParent !== null).every((e) => e.scrollWidth <= e.clientWidth + 1) && document.documentElement.scrollWidth <= window.innerWidth);
    const piccoli = () => p.evaluate(() => [...document.querySelectorAll('.gi-velo button, .gi-set, .gi-spunta, .gi-arrivo button, .gi-impostazioni button, .gi-impostazioni input, .gi-impostazioni select')].filter((e) => e.offsetParent !== null && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim() || e.id));

    await p.goto(url); await p.waitForFunction(() => window.GeminiLavori && state.savedSets.length);
    await p.evaluate(async () => {
      for (const s of await DB.getAllSets()) await DB.deleteSet(s.id);
      const set = (id, name, parole) => ({ id, name, category: 'Prove', modes: ['tact'], tags: [], items: parole.map((label) => ({ label, url: null })) });
      await DB.saveSet(set('s1', 'Animali di casa', ['Cane', 'Gatto']));
      await DB.saveSet(set('s2', 'Frutta', ['Mela', 'Pera']));
      await DB.saveSet(set('s3', 'Misto <b>"x"</b>', ['Cane', 'Sole']));
      localStorage.setItem('gemini_api_key', '');
      state.savedSets = await DB.getAllSets(); state._libraryLoaded = true;
    });
    ok(google.chiamate.length === 0, 'senza lavori non parte nessuna chiamata');

    // senza chiave: la schermata spiega e il pulsante è spento
    await p.evaluate(() => openLibrary()); await p.click('#lib-gemini-mancanti'); await p.waitForSelector('#modal-gemini-mancanti');
    ok(await p.isDisabled('#gi-genera') && /chiave per le immagini/.test(await p.innerText('#modal-gemini-mancanti')), 'senza chiave delle immagini non si genera');
    ok(!(await p.isVisible('#gi-stop')) && !(await p.isVisible('#lib-gemini-lavori')), 'i tasti nascosti restano nascosti');
    await p.click('#modal-gemini-mancanti [data-gi-impostazioni]'); await attesa(300);
    ok(await p.evaluate(() => { const e = document.getElementById('gemini-img-key'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e; }), 'le impostazioni si vedono davanti');
    await p.fill('#gemini-img-key', 'CHIAVE-IMG-FINTA'); await p.locator('#gemini-img-key').blur(); await attesa(200);
    ok(await p.evaluate(() => localStorage.getItem('gemini_img_key')) === 'CHIAVE-IMG-FINTA', 'la chiave si salva su questo dispositivo');
    await p.locator('#gemini-img-riepilogo').scrollIntoViewIfNeeded();
    ok(/Usati 0,00 \$ di 9,50 \$/.test(await p.innerText('#gemini-img-riepilogo')), 'riepilogo della spesa');
    ok(await stretto() && !(await piccoli()).length, 'impostazioni: niente scorrimento laterale, tasti da 44px ' + await piccoli());
    await scatta('impostazioni');
    await p.evaluate(() => closeSettings());

    // selezione: due set già spuntati dalla selezione multipla, poi tutti
    await p.evaluate(() => openLibrary()); await attesa(300);
    await p.click('.lib-card[data-set-id="s1"] .lib-select-chk'); await p.click('.lib-card[data-set-id="s2"] .lib-select-chk');
    await p.click('#lib-bulk-bar >> text=Genera foto mancanti'); await p.waitForSelector('#modal-gemini-mancanti');
    ok((await p.$$eval('#gi-elenco input:checked', (e) => e.map((x) => x.value))).sort().join() === 's1,s2', 'i set selezionati sono già spuntati');
    ok(await p.evaluate(() => !document.querySelector('#gi-elenco b')), 'i nomi dei set passano dall\'escape');
    await p.click('#gi-tutti');
    ok(/5 immagini/.test(await p.innerText('#gi-totale')) && /risparmi 1 immagine/.test(await p.innerText('#gi-risparmio')), 'parola in comune: 5 immagini invece di 6 — ' + await p.innerText('#gi-genera'));
    ok(/Genera 5 immagini/.test(await p.innerText('#gi-genera')), 'il pulsante dice quante');
    await p.click('#gi-unavolta'); ok(/Genera 6/.test(await p.innerText('#gi-genera')), 'senza deduplica sono 6'); await p.click('#gi-unavolta');
    ok(await stretto() && !(await piccoli()).length, 'selezione: telefono a posto ' + await piccoli());
    await scatta('selezione-set');
    await p.click('#gi-genera'); await p.waitForSelector('#modal-gemini-descrizioni');
    ok(await p.locator('#modal-gemini-descrizioni textarea').count() === 5 && google.batch.length === 0, 'prima di spendere si vedono le 5 descrizioni');
    ok(await stretto() && !(await piccoli()).length, 'descrizioni: telefono a posto ' + await piccoli());
    await scatta('descrizioni');
    await p.click('#gi-indietro'); await attesa(200);
    ok(google.batch.length === 0 && !(await p.locator('#modal-gemini-descrizioni').count()), '«Indietro» non spende');
    await p.click('#gi-genera'); await p.waitForSelector('#modal-gemini-descrizioni');
    await p.locator('#modal-gemini-descrizioni textarea').first().fill('un cane marrone "seduto"');
    await p.click('#gi-invia'); await p.waitForSelector('#modal-gemini-lavori');
    await p.waitForFunction(() => GeminiLavori.lavori()[0].blocchi[0].stato === 'inviato');
    ok(google.batch.length === 1 && google.batch[0].richieste.length === 5 && /gemini-nano-banana-3:/.test(google.batch[0].modello), 'un batch con 5 richieste');
    const testo1 = google.batch[0].richieste[0].request.contents[0].parts[0].text;
    ok(/clearly shows: un cane marrone seduto\./.test(testo1) && /pure white/.test(testo1) && /No text/.test(testo1) && /realistic photograph/.test(testo1), 'parte la descrizione corretta, con sfondo bianco, stile e niente scritte');
    ok(google.chiamate.every((c) => c.chiave === 'CHIAVE-IMG-FINTA'), 'con la chiave delle immagini');
    ok(google.batch[0].richieste[0].request.generation_config.imageConfig.imageSize === '1K', '1K, 1:1');
    ok(await p.evaluate(() => !localStorage.getItem('gemini_img_lavori').includes('iVBOR')), 'nel registro solo testi');

    // si ricarica l'app mentre Gemini lavora
    await p.reload(); await p.waitForFunction(() => window.GeminiLavori && state.savedSets.length);
    await p.evaluate(() => openLibrary()); await p.click('#lib-gemini-lavori'); await p.waitForSelector('#modal-gemini-lavori');
    await p.click('#gi-controlla'); await p.waitForFunction(() => document.querySelector('#gi-controlla').textContent === 'Controlla ora');
    ok(/in corso 5/.test((await p.innerText('.gi-lavoro')).replace(/\s+/g, ' ')), 'dopo la ricarica il lavoro c\'è ancora, in corso');
    google.pronti = true;
    await p.click('#gi-controlla'); await p.waitForSelector('#gi-arrivo');
    ok(/Sono arrivate 5 immagini/.test(await p.innerText('#gi-arrivo')), 'avviso all\'arrivo');
    const nei = await p.evaluate(async () => { const o = {}; for (const s of await DB.getAllSets()) o[s.id] = s.items.map((i) => (i.url ? DB._blobUrlToId.get(i.url) : null)); return o; });
    ok(Object.values(nei).every((v) => v.length === 2 && v.every(Boolean)), 'foto in tutti i set');
    ok(nei.s1[0] === nei.s3[0] && new Set(Object.values(nei).flat()).size === 5, '«Cane» è la stessa immagine nei due set, una sola generazione');
    ok(await p.evaluate(() => GeminiLavori.lavori()[0].richieste.every((r) => r.stato === 'consegnata')), 'tutte consegnate');
    ok(/arrivate 5/.test((await p.innerText('.gi-lavoro')).replace(/\s+/g, ' ')) && /0,08 \$/.test(await p.innerText('.gi-lavoro')), 'lavoro concluso, costo delle 5');
    ok(await stretto() && !(await piccoli()).length, 'lavori: telefono a posto ' + await piccoli());
    await scatta('lavori');

    // revisione: si scarta una foto
    await p.click('.gi-lavoro [data-gi="rivedi"]'); await p.waitForSelector('#modal-gemini-revisione .gi-foto');
    ok(await p.locator('.gi-foto').count() === 6, 'sei foto da rivedere (Cane in due set)');
    ok(await stretto() && !(await piccoli()).length, 'revisione: telefono a posto ' + await piccoli());
    await scatta('revisione');
    const gatto = p.locator('.gi-foto', { hasText: 'Gatto' }).locator('button');
    await gatto.click(); await gatto.click(); await p.waitForSelector('.gi-scartata');
    ok(await p.evaluate(async () => { const s = await DB.getSet('s1'); return !!s.items[0].url && !s.items[1].url; }), 'scartata: la carta torna senza foto, le altre restano');
    await p.click('#modal-gemini-revisione .gi-piede button'); await p.click('#modal-gemini-lavori .gi-x');
    const prima = google.chiamate.length; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await attesa(300);
    ok(google.chiamate.length === prima, 'senza lavori in corso non si chiama più');

    // tetto raggiunto
    await p.evaluate(() => { const r = JSON.parse(localStorage.getItem('gemini_spesa_registro')); localStorage.setItem('gemini_spesa_cfg', JSON.stringify({ limite: r.voci.reduce((s, v) => s + (v.speso ?? v.prenotato), 0), giorno: 1 })); });
    await p.evaluate(() => apriMancanti()); await p.waitForSelector('#modal-gemini-mancanti'); await p.click('#gi-tutti');
    ok(await p.isDisabled('#gi-genera') && /Oltre il tetto di spesa: ci stanno 0 immagini/.test(await p.innerText('#gi-totale')), 'tetto raggiunto: non si genera');
    const q = await p.evaluate(async () => { try { await generateGeminiImage('cat', null); return 'partita'; } catch (e) { return e.tipo; } });
    ok(q === 'quota' && google.chiamate.length === prima, 'anche la generazione singola è bloccata, senza chiamate');
    await p.click('#modal-gemini-mancanti .gi-x'); await p.evaluate(() => closeLibrary());

    // nell'editor: «Genera in blocco» mostra stima e interruttore; le varianti anche
    await p.evaluate(() => { localStorage.setItem('gemini_spesa_cfg', JSON.stringify({ limite: 950000, giorno: 1 })); });
    await p.evaluate(async () => { await openLibrary(); await editSet('s1'); openBulkPollinations(); }); await attesa(300);
    await p.click('.bulk-engine-btn[data-engine="gemini"]');
    ok(/1 immagine/.test(await p.innerText('#bulk-gemini-stima')) && await p.isDisabled('.bulk-poll-target[data-target="all"]'), 'blocco economico: stima e solo senza immagine');
    await p.click('#bulk-poll-generate-btn'); await p.click('#gi-invia');
    await p.waitForFunction(() => /in lavorazione/.test(document.getElementById('bulk-poll-progress-text').textContent));
    await p.waitForFunction(() => !GeminiLavori.pendenti() || GeminiLavori.lavori().some((l) => l.blocchi[0].stato === 'inviato'));
    await p.evaluate(async () => { closeBulkPollinations(); await GeminiLavori.controlla(); });
    ok(await p.evaluate(() => !!state.editingItems[1].url), 'l\'editor aperto riceve la foto: «Salva» non la perde');
    await p.evaluate(() => saveEditorChanges()); await attesa(500);
    ok(await p.evaluate(async () => (await DB.getSet('s1')).items.every((i) => i.url)), 'dopo «Salva» la foto resta');
    await p.evaluate(async () => { await editSet('s2'); variantiAIRiga(0); }); await attesa(400);
    await p.selectOption('#vai-motore', 'gemini'); await p.fill('#vai-n', '2');
    await p.click('[data-gruppo="varianti"][data-gi-modo="batch"]');
    ok(/2 immagini/.test(await p.innerText('#vai-stima')), 'varianti: stima del costo');
    await p.click('#vai-avvia'); await p.click('.themed-dialog-ok');
    await p.waitForFunction(() => /in lavorazione/.test(document.getElementById('vai-stima').textContent));
    await p.evaluate(async () => { await GeminiLavori.controlla(); await GeminiLavori.controlla(); });
    ok(await p.evaluate(async () => { const s = await DB.getSet('s2'); return s.items.length === 4 && s.items.slice(2).every((i) => i.label === 'Mela' && i.url) && state.editingItems.length === 4; }), 'le due varianti si aggiungono, una volta sola');
    ok(errori.length === 0, 'nessun errore di pagina ' + errori.join(' | '));
  } catch (e) { ok(false, 'interrotta: ' + e.message.split('\n').slice(0, 3).join(' ')); }
  await b.close(); server.close();
  console.log(`\n${n - falliti} riuscite, ${falliti} fallite`); process.exit(falliti ? 1 : 0);
})();
