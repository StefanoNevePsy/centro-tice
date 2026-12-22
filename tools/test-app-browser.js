#!/usr/bin/env node
/**
 * Prova dell'app nel browser, dall'inizio alla fine, con dati inventati:
 * bambino → attività con set numerati → seduta (tastiera, comportamento, annulla) → salvataggio
 * → nota e diario → grafici → cartella clinica. Fallisce su qualunque errore di pagina.
 *
 *   node tools/test-app-browser.js        (serve Playwright; senza, la prova viene saltata)
 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('Playwright non installato: prova nel browser saltata.'); process.exit(0); }
const radice = path.join(__dirname, '..');
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(radice, p);
  if (!f.startsWith(radice) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': TIPI[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
let n = 0, falliti = 0;
const ok = (c, m) => { n++; if (!c) falliti++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

(async () => {
  await new Promise((s) => server.listen(0, '127.0.0.1', s));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const opz = {};
  const pw = '/opt/pw-browsers'; // ambiente di sviluppo con un Chromium già scaricato
  if (!process.env.CI && fs.existsSync(pw)) { const c = fs.readdirSync(pw).find((x) => x.startsWith('chromium-')); if (c) { const e = ['chrome-linux64', 'chrome-linux'].map((d) => `${pw}/${c}/${d}/chrome`).find((f) => fs.existsSync(f)); if (e) opz.executablePath = e; } }
  const b = await chromium.launch(opz);
  const errori = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
    await ctx.route('**/tice-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.TICE_CONFIG={custodeUrl:'',googleClientId:''};" }));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errori.push(e.message));
    p.on('dialog', (d) => d.accept());
    const attesa = (ms) => p.waitForTimeout(ms);
    const salvaFoglio = async () => { await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(500); };
    await p.goto(url); await attesa(1500);
    await p.evaluate(() => TiceHome.vai('bambini')); await attesa(400);

    await p.click('[data-a="nuovo-bambino"]'); await attesa(300);
    await p.fill('.tice-foglio [name=nome]', 'Prova B.'); await salvaFoglio();
    ok(await p.evaluate(() => TiceHome.attuale().vista) === 'programma', 'nuovo bambino: si apre il programma');

    await p.click('[data-a="nuova-att"]'); await attesa(400);
    await p.fill('.tice-foglio [name=nome]', 'Problem solving');
    await p.click('.tice-foglio .ma-tile:has([value=timedelay])'); await p.fill('.tice-foglio [name=tdSeconds]', '2');
    ok(/T\/D 2/.test(await p.locator('[data-ma-anteprima]').innerText()), 'modulo attività: l\'anteprima segue le scelte');
    await salvaFoglio();
    const att = await p.evaluate(() => { const a = state.patients.find((x) => x.name === 'Prova B.').programma.attivita[0]; return { id: a.id, t: a.target.map((x) => x.testo), tipo: a.sessionType }; });
    ok(att.t.join() === 'Set 1,Set 2,Set 3,Set 4,Set 5' && att.tipo === 'timedelay', 'attività con set numerati da 1 a 5, in time delay');
    await p.click(`[data-a="target-numerato"][data-id="${att.id}"]`); await attesa(400);
    ok(await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').programma.attivita[0].target.length) === 6, '«+ Set 6» nel programma');

    await p.click('[data-a="comp-nuovo"]'); await attesa(300); await p.fill('.tice-foglio [name=nome]', 'Colpire'); await salvaFoglio();

    await p.click('[data-a="vai-seduta"]'); await attesa(400);
    await p.click(`.att[data-att="${att.id}"]`); await attesa(200);
    for (const k of ['1', '1', '2', 'z', '1']) { await p.keyboard.press(k); await attesa(60); }
    await p.keyboard.press('Shift+Digit1'); await p.keyboard.press('Shift+Digit1'); await attesa(100);
    await p.click('#tice-annulla'); await attesa(200);
    const bz = await p.evaluate(() => { const b = TiceHome.strumenti.T.bozza; return { seq: Object.values(b.voci)[0].sequenza, ep: Object.values(b.comp)[0].episodi.length }; });
    ok(bz.seq === 'VVV' && bz.ep === 1, 'seduta: tastiera, annulla, episodi del comportamento (' + bz.seq + ', ' + bz.ep + ')');
    await p.click('[data-a="termina"]'); await attesa(400);
    await p.fill('.tice-foglio [name=operatore]', 'Prova'); await p.fill('.tice-foglio [name=nota]', 'Nota di fine seduta.');
    await salvaFoglio(); await attesa(400);
    // il criterio non c'è ancora: eventuali fogli di proposta si chiudono
    while (await p.locator('.tice-foglio').count()) { await p.keyboard.press('Escape'); await attesa(200); }
    const st = await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); return { sed: l.history.filter((h) => h.mode !== 'comportamento').length, comp: l.history.filter((h) => h.mode === 'comportamento').map((h) => h.episodi), note: (l.diario || []).map((x) => x.tag + ':' + x.testo) }; });
    ok(st.sed === 1 && st.comp.join() === '1' && st.note.join() === 'seduta:Nota di fine seduta.', 'seduta salvata: una seduta, un episodio, la nota nel diario');

    await p.click('[data-a="nota-nuova"]'); await attesa(300);
    await p.fill('.tice-foglio [name=testo]', 'Allergia alle arachidi'); await p.click('.tice-foglio .nt-fissa'); await salvaFoglio();
    await p.click('[data-a="vai-diario"]'); await attesa(400);
    ok(await p.locator('.nt-mente .nt-voce').count() === 1 && await p.locator('.nt-giorno .nt-voce').count() === 1, 'diario: una nota da tenere a mente e una del giorno');

    await p.evaluate(() => TiceHome.vai('grafici')); await attesa(800);
    ok(await p.locator('[data-grafici] svg').count() > 0, 'grafici: il grafico del bambino si disegna');
    // schermata Grafici (js/tice-home-grafici.js): schede divise in gruppi, scelta del grafico, periodo, comportamenti, telefono
    ok(await p.locator('.gr-scheda').count() >= 5 && await p.locator('.gr-gruppo-t').count() >= 3, 'grafici: le schede dei grafici, divise in gruppi');
    ok(/Target nel tempo/.test(await p.locator('.gr-testa').innerText()) && await p.locator('.gr-scheda.on').count() === 1, 'grafici: per un bambino con programma si parte da «Target nel tempo», con il nome e a cosa serve');
    const firmaG = () => p.locator('[data-grafici]').getAttribute('data-morph-firma');
    const f0 = await firmaG();
    await p.click('.gr-scheda[data-id="calendar"]'); await attesa(500);
    ok(await p.evaluate(() => state._vizView) === 'calendar' && /Calendario/.test(await p.locator('.gr-testa').innerText()) && await p.locator('[data-grafici] svg').count() > 0 && await firmaG() !== f0, 'grafici: si sceglie un altro grafico (cambia la firma del contenitore e si ridisegna)');
    const f1 = await firmaG();
    await p.click('[data-a="gr-periodo"][data-v="month"]'); await attesa(500);
    ok(await p.evaluate(() => state._vizFilter) === 'month' && /Ultimo mese/.test(await p.locator('.cr-chip.on').first().innerText()) && await firmaG() !== f1 && await p.locator('[data-grafici] svg').count() > 0, 'grafici: il periodo «Ultimo mese» si applica e il grafico si ridisegna');
    await p.click('[data-a="gr-periodo"][data-v="custom"]'); await attesa(300);
    await p.evaluate(() => { state._vizFrom = '2099-01-01'; TiceHome.ridisegna(); }); await attesa(500);
    ok(/Nessuna seduta nel periodo scelto/.test(await p.locator('[data-grafici]').innerText()) && /Tutto/.test(await p.locator('[data-grafici]').innerText()), 'grafici: periodo senza sedute, messaggio chiaro con «Tutto»');
    await p.click('[data-grafici] [data-a="gr-periodo"][data-v="all"]'); await attesa(500);
    ok(await p.evaluate(() => state._vizFilter) === 'all' && await p.locator('[data-grafici] svg').count() > 0, 'grafici: «Mostra tutto» riporta il grafico');
    // cambio di bambino: grafico e periodo restano (un secondo bambino, copia in memoria del primo)
    await p.evaluate(() => { const o = JSON.parse(JSON.stringify(state.patients.find((x) => x.name === 'Prova B.'))); o.id = 'prova-copia'; o.name = 'Copia con un nome molto lungo per vedere come si taglia'; state.patients.push(o); state._vizFilter = 'year'; TiceHome.ridisegna(); }); await attesa(400);
    await p.click('[data-a="grafici-passa"][data-d="1"]'); await attesa(600);
    ok(await p.evaluate(() => state._vizView + '|' + state._vizFilter) === 'calendar|year' && await p.locator('.gr-scheda.on[data-id="calendar"]').count() === 1 && /Anno/.test(await p.locator('.cr-chip.on').first().innerText()) && await p.locator('[data-grafici] svg').count() > 0, 'grafici: passando a un altro bambino restano il grafico e il periodo');
    ok(/Copia con un nome molto lungo/.test(await p.locator('.tice-barra .titolo-testo').innerText()) && /Copia con un nome molto lungo/.test(await p.locator('.grafici-scelta select').getAttribute('title')), 'grafici: il nome intero sta nel titolo della barra e nel «title» della tendina');
    await p.evaluate(() => { const i = state.patients.findIndex((x) => x.id === 'prova-copia'); if (i >= 0) state.patients.splice(i, 1); state._vizFilter = 'all'; TiceHome.strumenti.T.pid = state.patients.find((x) => x.name === 'Prova B.').id; TiceHome.ridisegna(); }); await attesa(400);
    await p.click('.gr-scheda[data-id="comportamenti"]'); await attesa(500);
    ok(/Colpire/.test(await p.locator('[data-grafici]').innerText()), 'grafici: «Comportamenti problema» disegna i grafici dei comportamenti del bambino');
    // telefono: l'elenco si chiude dopo la scelta e il tasto «Cambia grafico» lo riapre
    await p.setViewportSize({ width: 390, height: 844 }); await attesa(300);
    ok(!(await p.locator('.gr-elenco').isVisible()) && await p.locator('.gr-cambia').isVisible(), 'grafici, telefono: si vede solo il grafico scelto, con «Cambia grafico»');
    await p.click('.gr-cambia'); await attesa(400);
    ok(await p.locator('.gr-elenco').isVisible() && !(await p.locator('.gr-destra').isVisible()), 'grafici, telefono: «Cambia grafico» apre l\'elenco');
    await p.click('.gr-scheda[data-id="tice-tempo"]'); await attesa(500);
    ok(!(await p.locator('.gr-elenco').isVisible()) && await p.locator('[data-grafici] svg').count() > 0 && await p.evaluate(() => { const m = document.querySelector('.grafici-main'); return m.scrollWidth <= m.clientWidth + 1; }), 'grafici, telefono: dopo la scelta l\'elenco si chiude, il grafico resta e la pagina non scorre di lato');
    // le scritte dei grafici arrivano ad almeno 12px reali
    ok(await p.evaluate(() => { let min = 99; document.querySelectorAll('[data-grafici] svg').forEach((svg) => { const vb = svg.viewBox.baseVal, sc = vb && vb.width ? svg.getBoundingClientRect().width / vb.width : 1; svg.querySelectorAll('text').forEach((t) => { if (!t.getAttribute('data-diradato') && t.textContent.trim()) min = Math.min(min, parseFloat(getComputedStyle(t).fontSize) * sc); }); }); return min >= 11.9; }), 'grafici: le scritte dei grafici sono di almeno 12px sullo schermo');
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(300);
    await p.evaluate(() => { delete state._vizView; state._vizFilter = 'all'; TiceHome.vai('grafici'); }); await attesa(500);
    // frecce ← e →: con un secondo bambino (solo in memoria) si passa dall'uno all'altro e si torna indietro
    await p.evaluate(() => { state.patients.push({ id: 'prova-zeta', name: 'Zeta', history: [] }); TiceHome.ridisegna(); }); await attesa(300);
    const nomeGrafici = () => p.evaluate(() => ((document.querySelector('.grafici-bimbo.qui') || {}).lastElementChild || {}).textContent || '');
    const n0 = (await nomeGrafici()).trim();
    await p.keyboard.press('ArrowRight'); await attesa(300);
    const n1 = (await nomeGrafici()).trim();
    await p.keyboard.press('ArrowLeft'); await attesa(300);
    ok(n0 === 'Prova B.' && n1 === 'Zeta' && (await nomeGrafici()).trim() === 'Prova B.' && /1 di 2/.test(await p.locator('.grafici-n').innerText()), 'grafici: le frecce ←/→ passano al bambino dopo e prima');
    await p.click('[data-a="grafici-passa"][data-d="1"]'); await attesa(300);
    ok((await nomeGrafici()).trim() === 'Zeta', 'grafici: il tasto «bambino successivo»');
    await p.evaluate(() => { const i = state.patients.findIndex((x) => x.id === 'prova-zeta'); if (i >= 0) state.patients.splice(i, 1); TiceHome.attuale(); });
    await p.evaluate(() => { TiceHome.strumenti.T.pid = state.patients.find((x) => x.name === 'Prova B.').id; });
    // schermate spostate dal nucleo: «Andamento» di un comportamento, «Dati fuori dal programma», «Categorie e modalità»
    await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); l.history.push({ id: 'fuori-1', mode: 'quaderno', setName: 'Vecchia attività', date: new Date().toISOString(), correct: 3, total: 4, wrong: 1 }); TiceHome.vai('programma', l.id); }); await attesa(500);
    await p.click('[data-a="comp-andamento"]'); await attesa(400);
    ok(/Colpire/.test(await p.locator('.tice-foglio').innerText()) && await p.locator('.tice-foglio .comp-grafico-box').count() === 1, 'programma: il foglio «Andamento» del comportamento');
    await p.keyboard.press('Escape'); await attesa(300);
    ok(/Dati fuori dal programma/i.test(await p.locator('.tice-main').innerText()), 'programma: la sezione «Dati fuori dal programma»');
    await p.click('[data-a="sistema-fuori"]'); await attesa(400);
    ok(/Correggi i dati/.test(await p.locator('.tice-foglio').innerText()), 'programma: «Correggi i dati» si apre dai dati fuori');
    await p.keyboard.press('Escape'); await attesa(300);
    await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); l.history = l.history.filter((x) => x.id !== 'fuori-1'); TiceHome.vai('bambini'); }); await attesa(400);
    await p.click('.tice-barra [data-a="menu"]'); await attesa(300); await p.click('.tice-foglio [data-foglio="modalita"]'); await attesa(400);
    ok(/Categorie e modalità/.test(await p.locator('.tice-foglio').innerText()), 'menu: il foglio «Categorie e modalità»');
    await p.keyboard.press('Escape'); await attesa(300);
    // import dei quaderni Numbers (js/tice-home-import.js): la schermata, il campo file, un file non valido
    await p.evaluate(() => TiceHome.vai('import')); await attesa(400);
    ok(/Importa quaderni Numbers/.test(await p.locator('.tice-barra').innerText()) && await p.locator('[data-cambio="file-numbers"]').count() === 1, 'import: la schermata con la scelta dei file');
    await p.evaluate(() => { TiceHome.strumenti.T.importazioni.push({ file: 'prova.txt', errore: 'Non è un file .numbers.' }); TiceHome.ridisegna(); }); await attesa(300);
    ok(/prova\.txt/.test(await p.locator('.tice-main').innerText()), 'import: un file non valido compare con il suo errore');
    await p.evaluate(() => { TiceHome.strumenti.T.importazioni.length = 0; TiceHome.vai('bambini'); }); await attesa(400);
    // riordino delle modalità (js/tice-home-classifica.js): dal programma, la schermata «Modalità» con le sue tendine
    await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); l.programma.attivita.forEach((x) => { delete x.modalita; }); TiceHome.vai('programma', l.id); }); await attesa(400);
    await p.click('[data-a="classifica"]'); await attesa(400);
    ok(await p.evaluate(() => TiceHome.attuale().vista) === 'classifica' && await p.locator('[data-cambio="mod-scelta"]').count() >= 1 && await p.locator('[data-a="salva-classifica"]').count() === 1, 'programma: «riordina» apre la schermata Modalità con le scelte');
    // modulo dell'attività e dei target (js/tice-home-modulo-attivita.js): «Modifica attività» salvata senza cambiare nulla, e un target a mano
    await p.evaluate(() => { TiceHome.vai('programma', state.patients.find((x) => x.name === 'Prova B.').id); }); await attesa(400);
    const fotoAtt = () => p.evaluate((id) => { const a = JSON.parse(JSON.stringify(state.patients.find((x) => x.name === 'Prova B.').programma.attivita.find((y) => y.id === id))); delete a.modificato; return JSON.stringify(a); }, att.id);
    const prima = await fotoAtt();
    await p.click(`[data-a="mod-att"][data-id="${att.id}"]`); await attesa(400);
    ok(/Problem solving/.test(await p.locator('.tice-foglio').innerText()), 'modulo attività: «Modifica attività» si apre con i dati');
    await salvaFoglio();
    ok(await fotoAtt() === prima, 'modulo attività: salvando senza cambiare nulla i dati restano identici');
    await p.click(`[data-a="nuovo-target"][data-id="${att.id}"]`); await attesa(400);
    await p.fill('.tice-foglio [name=t]', 'Tavolo\nSedia'); await salvaFoglio();
    ok(await p.evaluate((id) => state.patients.find((x) => x.name === 'Prova B.').programma.attivita.find((y) => y.id === id).target.slice(-2).map((t) => t.testo).join(), att.id) === 'Tavolo,Sedia', 'modulo target: due target scritti a mano si aggiungono all\'attività');
    await p.locator(`[data-a="menu-target"][data-id="${att.id}"]`).last().click(); await attesa(400);
    ok(/Sedia/.test(await p.locator('.tice-foglio').innerText()) && await p.locator('.tice-foglio [data-foglio="passi"]').count() === 1, 'programma: il menu di un target si apre con le sue voci');
    await p.keyboard.press('Escape'); await attesa(300);
    await p.evaluate(() => { TiceHome.vai('bambini'); }); await attesa(400);
    await p.evaluate(() => TiceHome.vai('grafici')); await attesa(500);
    await p.click('.tice-barra [data-a="apri-cartella"]'); await attesa(800);
    ok(await p.evaluate(() => TiceHome.attuale().vista) === 'cartella', 'la cartella nuova si apre dal tasto «Cartella»');
    ok(/Svolta da\s*Prova/.test(await p.locator('.cr-giorno').first().innerText()), 'cartella, Giornate: compare chi ha svolto la seduta («Prova»)');
    ok(!/Colpire/.test(await p.locator('.cr-corpo').innerText()), 'cartella, Giornate: i comportamenti non sono fra le sedute');
    ok(/Prova/.test(await p.locator('.cr-riep').innerText()) && /1\s*giornat/.test(await p.locator('.cr-riep-riga').first().innerText()), 'cartella, Giornate: il riepilogo per persona (giornate e sedute di «Prova»)');
    await p.click('.cr-riep-riga'); await attesa(300);
    ok(await p.locator('.cr-riep-riga.on').count() === 1, 'cartella, Giornate: toccando una persona si applica il filtro «Chi»');
    await p.click('.cr-riep-riga'); await attesa(300);
    await p.click('.cr-giorno .cr-sed'); await attesa(400);
    ok(/Data e ora/.test(await p.locator('.tice-foglio').innerText()) && /Svolta da\s*Prova/.test(await p.locator('.tice-foglio').innerText()) && /Esito/.test(await p.locator('.tice-foglio').innerText()), 'cartella: toccando una seduta si apre il foglio dei dettagli (data e ora, chi, esito)');
    await p.keyboard.press('Escape'); await attesa(300);
    ok(await p.locator('.tice-foglio').count() === 0, 'cartella: il foglio dei dettagli si chiude');
    ok(await p.locator('.cr-scelta').count() === 0, 'cartella: con un solo bambino non compare il selettore');
    // un nome cambiato in «Persone e accessi»: la cartella e il diario mostrano quello nuovo (sedute con email), le vecchie restano com'erano
    await p.evaluate(() => {
      const l = state.patients.find((x) => x.name === 'Prova B.');
      l.history.forEach((x) => { if (x.operatore === 'Prova') x.operatoriEmail = ['prova@centro.test']; });
      (l.diario || []).forEach((x) => { if (x.autore === 'Prova') { x.operatoriEmail = ['prova@centro.test']; } });
      TiceSync.impostaPersone([{ email: 'prova@centro.test', nome: 'Prova Nuova', aule: [] }]);
      TiceHome.ridisegna();
    }); await attesa(500);
    ok(/Svolta da\s*Prova Nuova/.test(await p.locator('.cr-giorno').first().innerText()) && /Prova Nuova/.test(await p.locator('.cr-riep').innerText()), 'cartella: dopo un cambio di nome si vede il nome nuovo (giornata e riepilogo per persona)');
    ok(/Prova Nuova/.test(await p.locator('.cr-diario').first().innerText()), 'cartella: l\'autore della nota di seduta ha il nome nuovo');
    ok(await p.evaluate(() => TiceSync.nomePersona('prova@centro.test', 'Prova') === 'Prova Nuova' && TiceSync.nomePersona('altro@x.it', 'Altro') === 'Altro' && TiceSync.nomiSeduta({ operatore: 'Prova + Luca', operatoriEmail: ['prova@centro.test', ''] }).join('|') === 'Prova Nuova|Luca'), 'nomePersona: nome attuale dall\'email, ripiego sul nome salvato');
    await p.click('.cr-giorno .cr-sed'); await attesa(400);
    ok(/Svolta da\s*Prova Nuova/.test(await p.locator('.tice-foglio').innerText()), 'cartella: il dettaglio della seduta mostra il nome nuovo');
    await p.keyboard.press('Escape'); await attesa(300);
    await p.evaluate(() => { TiceHome.vai('diario', state.patients.find((x) => x.name === 'Prova B.').id); }); await attesa(500);
    ok(/Prova Nuova/.test(await p.locator('.nt-giorno').innerText()), 'diario: l\'autore della nota ha il nome nuovo');
    await p.evaluate(() => { TiceSync.impostaPersone([]); TiceHome.vai('cartella', state.patients.find((x) => x.name === 'Prova B.').id); }); await attesa(500);
    ok(/Svolta da\s*Prova\b/.test(await p.locator('.cr-giorno').first().innerText()) && !/Prova Nuova/.test(await p.locator('.cr-giorno').first().innerText()), 'cartella: se la persona non è nota si resta sul nome salvato');
    const idA = await p.evaluate(() => TiceHome.attuale().pid);
    await p.evaluate(() => { state.patients.push({ id: 'p-prova-zeta', name: 'Zeta Prova', history: [], programma: { attivita: [] } }); TiceHome.ridisegna(); }); await attesa(400);
    await p.click('[data-a="cartella-tab"][data-tab="attivita"]'); await attesa(300);
    await p.click('[data-a="cartella-passa"][data-d="1"]'); await attesa(400);
    ok(await p.evaluate(() => TiceHome.attuale().pid) !== idA && /Zeta Prova/.test(await p.locator('.cr-nome-pag').innerText()), 'cartella: ›  passa al bambino successivo');
    ok(await p.locator('.cr-tab.on').getAttribute('aria-selected') === 'true' && /Attività/.test(await p.locator('.cr-tab.on').innerText()), 'cartella: la scheda scelta resta cambiando bambino');
    await p.selectOption('[data-cr-bambino]', idA); await attesa(400);
    ok(await p.evaluate(() => TiceHome.attuale().pid) === idA, 'cartella: il selettore riporta al bambino di prima');
    await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press('ArrowRight'); await attesa(400);
    ok(await p.evaluate(() => TiceHome.attuale().pid) !== idA, 'cartella: la freccia → passa al bambino successivo');
    await p.evaluate(() => { const i = state.patients.findIndex((x) => x.id === 'p-prova-zeta'); state.patients.splice(i, 1); TiceHome.vai('cartella', state.patients.find((x) => x.name === 'Prova B.').id); }); await attesa(500);
    await p.click('[data-a="cartella-tab"][data-tab="giornate"]'); await attesa(300);
    await p.click('[data-a="cartella-tab"][data-tab="attivita"]'); await attesa(300);
    const attTxt = await p.locator('.cr-corpo').innerText();
    ok(/Problem solving/.test(attTxt) && !/Colpire/.test(attTxt), 'cartella, Attività: l\'attività c\'è e i comportamenti no');
    await p.click('.cr-att-testa'); await attesa(300);
    ok(/Prova/.test(await p.locator('.cr-att .cr-sedute').first().innerText()), 'cartella, Attività: aprendola si vedono le sedute con chi le ha svolte');
    await p.click('[data-a="cartella-tab"][data-tab="comportamenti"]'); await attesa(300);
    ok(/Colpire/.test(await p.locator('.cr-corpo').innerText()) && await p.locator('.cr-corpo svg').count() > 0, 'cartella, Comportamenti: il grafico di «Colpire»');
    // ---- ridisegno parziale (js/tice-morph.js): coppie «prima → dopo», stato scelto dall'utente, contenitori saltati ----
    const mo = await p.evaluate(() => {
      const M = TiceMorph, ris = {};
      const nuovo = () => { const d = document.createElement('div'); document.body.appendChild(d); return d; };
      const coppie = [
        ['<p>a</p>', '<p>b</p><p>c</p>'],
        ['', '<div class="x" id="a">t</div>'],
        ['<div id="a" class="x" title="t">t</div>', '<div id="a">t2</div>'],
        ['<ul><li data-id="1">a</li><li data-id="2">b</li><li data-id="3">c</li></ul>', '<ul><li data-id="3">c</li><li data-id="1">a2</li><li data-id="4">d</li></ul>'],
        ['<div><button data-a="s" data-id="9" data-r="V">v</button><button data-a="s" data-id="9" data-r="X">x</button></div>', '<div><button data-a="s" data-id="9" data-r="X">x2</button><button data-a="s" data-id="9" data-r="V">v2</button></div>'],
        ['<div>a</div><span>b</span>', '<span>b</span><div>a</div><em>c</em>'],
        ['<table><tbody><tr><td data-pid="1">a</td><td>b</td></tr></tbody></table>', '<table><tbody><tr><td data-pid="1">a</td><td>b</td><td>c</td></tr><tr><td>d</td></tr></tbody></table>'],
        ['<select><option value="a" selected>A</option><option value="b">B</option></select>', '<select><option value="a">A</option><option value="b" selected>B</option><option value="c">C</option></select>'],
        ['<textarea>uno</textarea>', '<textarea>due</textarea>'],
        ['<svg viewBox="0 0 10 10"><path d="M0 0L5 5" stroke="red"/></svg>', '<svg viewBox="0 0 20 20"><path d="M0 0L9 9"/><circle r="2"/></svg>'],
        ['<input type="checkbox" checked><input value="a">', '<input type="checkbox"><input value="b">'],
        ['<details open><summary>s</summary>x</details>', '<details><summary>s</summary>y</details>'],
        ['testo <!--c--> altro', 'nuovo <b>b</b>'],
        ['<section id="s"><h2>t</h2><p data-att="1">uno</p><p data-att="2">due</p></section>', '<section id="s"><h2>t2</h2><p data-att="2">due</p></section><footer>f</footer>'],
        ['<div data-grafici data-morph-firma="a"></div><p>1</p>', '<div data-grafici data-morph-firma="a"></div><p>2</p>']
      ];
      ris.diff = [];
      coppie.forEach(([a, b], i) => {
        const x = nuovo(), y = nuovo();
        x.innerHTML = a; M.segna(x); M.aggiorna(x, b); y.innerHTML = b;
        if (x.innerHTML !== y.innerHTML) ris.diff.push(i + ': ' + x.innerHTML + ' != ' + y.innerHTML);
        x.remove(); y.remove();
      });
      ris.coppie = coppie.length;
      // chiavi riordinate: i nodi restano gli stessi
      let x = nuovo();
      x.innerHTML = '<ul><li data-id="1">a</li><li data-id="2">b</li><li data-id="3">c</li></ul>'; M.segna(x);
      x.querySelectorAll('li').forEach((l) => { l._m = l.dataset.id; });
      M.aggiorna(x, '<ul><li data-id="3">c</li><li data-id="1">a2</li><li data-id="4">d</li></ul>');
      const li = [...x.querySelectorAll('li')];
      ris.riordino = li.map((l) => l.dataset.id + ':' + (l._m || '-') + ':' + l.textContent).join();
      x.remove();
      // campo col focus: valore e selezione non si toccano; il resto si aggiorna
      x = nuovo();
      x.innerHTML = '<input id="q" value="a"><p>1</p>'; M.segna(x);
      const q = x.querySelector('#q'); q.focus(); q.value = 'abcdef'; q.setSelectionRange(2, 4);
      M.aggiorna(x, '<input id="q" value="zzz" class="n"><p>2</p>');
      ris.focus = [document.activeElement === q, q.value, q.selectionStart, q.selectionEnd, x.querySelector('p').textContent, q.className, x.querySelector('#q') === q].join();
      // senza focus il campo si allinea; checkbox e select pure
      q.blur(); M.aggiorna(x, '<input id="q" value="b"><p>2</p>');
      ris.senzaFocus = q.value;
      x.innerHTML = '<input id="c" type="checkbox"><select id="s"><option value="a" selected>A</option><option value="b">B</option></select>'; M.segna(x);
      x.querySelector('#c').checked = true; x.querySelector('#s').value = 'b';
      M.aggiorna(x, '<input id="c" type="checkbox"><select id="s"><option value="a" selected>A</option><option value="b">B</option></select>');
      ris.proprieta = [x.querySelector('#c').checked, x.querySelector('#s').value].join();
      x.remove();
      // <details>: l'apertura dell'utente resta se l'HTML non cambia; se cambia, vince l'HTML
      x = nuovo();
      const dt = (o) => '<details data-chiusi="k"' + (o ? ' open' : '') + '><summary>s</summary>t</details>';
      x.innerHTML = dt(false); M.segna(x);
      const d = x.querySelector('details'); const st = [];
      d.open = true; M.aggiorna(x, dt(false)); st.push(d.open);          // lo ha aperto lui: resta
      M.aggiorna(x, dt(true)); st.push(d.open);                          // l'HTML lo apre: aperto
      d.open = false; M.aggiorna(x, dt(true)); st.push(d.open);          // lo ha chiuso lui: resta chiuso
      M.aggiorna(x, dt(false)); M.aggiorna(x, dt(true)); st.push(d.open); // l'HTML lo richiude e riapre: aperto
      st.push(x.querySelector('details') === d);
      ris.details = st.join();
      x.remove();
      // contenitori saltati: restano con i loro figli; con la firma diversa si rimontano
      x = nuovo();
      x.innerHTML = '<div data-grafici data-morph-firma="a"></div><div id="tice-gis"></div><div data-morph-salta="1"></div><p>1</p>'; M.segna(x);
      const [g, gi, sa] = [...x.children];
      [g, gi, sa].forEach((e) => { e.innerHTML = '<svg></svg>'; });
      M.aggiorna(x, '<div data-grafici data-morph-firma="a"></div><div id="tice-gis"></div><div data-morph-salta="1"></div><p>2</p>');
      const [g2, gi2, sa2] = [...x.children];
      ris.salta = [g2 === g && g.firstChild && g.firstChild.nodeName, gi2 === gi && gi.firstChild && gi.firstChild.nodeName, sa2 === sa && sa.firstChild && sa.firstChild.nodeName, x.querySelector('p').textContent].join();
      M.aggiorna(x, '<div data-grafici data-morph-firma="b"></div><div id="tice-gis"></div><div data-morph-salta="1"></div><p>2</p>');
      ris.firma = [x.children[0] !== g, x.children[0].childNodes.length, x.children[1] === gi].join();
      x.remove();
      // scorrimento dei contenitori che restano
      x = nuovo();
      x.innerHTML = '<div id="s" style="height:50px;overflow:auto"><div style="height:500px">a</div></div><p>1</p>'; M.segna(x);
      const s = x.querySelector('#s'); s.scrollTop = 120;
      M.aggiorna(x, '<div id="s" style="height:50px;overflow:auto"><div style="height:500px">b</div></div><p>2</p>');
      ris.scorri = s.scrollTop + ',' + (x.querySelector('#s') === s);
      x.remove();
      return ris;
    });
    ok(mo.diff.length === 0, 'morph: ' + mo.coppie + ' coppie «prima → dopo» uguali al ridisegno completo' + (mo.diff.length ? ': ' + mo.diff.join(' | ') : ''));
    ok(mo.riordino === '3:3:c,1:1:a2,4:-:d', 'morph: con le chiavi i nodi si riordinano senza ricrearli (' + mo.riordino + ')');
    ok(mo.focus === 'true,abcdef,2,4,2,n,true', 'morph: un campo col focus tiene valore, selezione e focus (' + mo.focus + ')');
    ok(mo.senzaFocus === 'b' && mo.proprieta === 'false,a', 'morph: senza focus value, checked e selected si allineano alla proprietà (' + mo.senzaFocus + ' ' + mo.proprieta + ')');
    ok(mo.details === 'true,true,false,true,true', '<details>: l\'apertura scelta dall\'utente resta se l\'HTML non la cambia (' + mo.details + ')');
    ok(mo.salta === 'svg,svg,svg,2' && mo.firma === 'true,0,true', 'morph: i contenitori riempiti da altro codice restano intatti e si rimontano solo se cambia la firma (' + mo.salta + ' / ' + mo.firma + ')');
    ok(mo.scorri === '120,true', 'morph: lo scorrimento dei contenitori che restano non cambia (' + mo.scorri + ')');

    // interruttore e rete di sicurezza
    const sic = await p.evaluate(() => {
      const M = TiceHome.strumenti, R = M.radice(), orig = TiceMorph.aggiorna, w = console.warn, ris = {};
      let n = 0, avvisi = 0;
      TiceMorph.aggiorna = (...a) => { n++; return orig.apply(TiceMorph, a); };
      TiceHome.ridisegna(); ris.acceso = n;
      try { localStorage.setItem('tice_morph', '0'); } catch (e) { /* niente */ }
      TiceHome.ridisegna(); ris.spento = n - ris.acceso;
      try { localStorage.removeItem('tice_morph'); } catch (e) { /* niente */ }
      TiceMorph.aggiorna = () => { throw new Error('prova'); }; console.warn = () => { avvisi++; };
      const prima = R.innerHTML; TiceHome.ridisegna();
      ris.ripiego = avvisi + ',' + (R.innerHTML === prima);
      TiceMorph.aggiorna = orig; console.warn = w;
      return ris;
    });
    ok(sic.acceso === 1 && sic.spento === 0, 'morph: l\'interruttore localStorage.tice_morph = 0 lo spegne (' + sic.acceso + '/' + sic.spento + ')');
    ok(sic.ripiego === '1,true', 'morph: se lancia un\'eccezione si ripiega su innerHTML con un avviso (' + sic.ripiego + ')');

    // equivalenza dal vivo: schermate vere, ridisegno parziale contro ridisegno completo (cronometri esclusi)
    const equivalenza = (nome) => p.evaluate(() => {
      const R = TiceHome.strumenti.radice(), orig = TiceMorph.aggiorna;
      let n = 0; TiceMorph.aggiorna = (...a) => { n++; return orig.apply(TiceMorph, a); };
      const norm = (s) => s.replace(/(<span class="t">)[^<]*/g, '$1').replace(/(data-al-minuto="?">?)[^<]*/g, '$1').replace(/(data-comp-crono="[^"]*">)[^<]*/g, '$1');
      try { localStorage.removeItem('tice_morph'); } catch (e) { /* niente */ }
      TiceHome.ridisegna(); const a = norm(R.innerHTML), usato = n;
      try { localStorage.setItem('tice_morph', '0'); } catch (e) { /* niente */ }
      TiceHome.ridisegna(); const b = norm(R.innerHTML);
      try { localStorage.removeItem('tice_morph'); } catch (e) { /* niente */ }
      TiceMorph.aggiorna = orig;
      let i = 0; while (i < a.length && a[i] === b[i]) i++;
      return { uguali: a === b, usato, len: a.length, dove: a === b ? '' : a.slice(Math.max(0, i - 60), i + 60) + ' <> ' + b.slice(Math.max(0, i - 60), i + 60) };
    }).then((r) => ok(r.uguali && r.usato === 1 && r.len > 200, 'equivalenza dal vivo, ' + nome + ' (' + r.len + ' caratteri)' + (r.uguali ? '' : ': ' + r.dove + (r.usato !== 1 ? ' [morph non usato]' : ''))));
    const pidB = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').id);
    await p.evaluate(() => { for (let i = 0; i < 7; i++) state.patients.push({ id: 'morph-' + i, name: 'Morph ' + i, history: [], programma: { attivita: [] } }); });
    await p.evaluate(() => TiceHome.vai('bambini')); await attesa(500);
    await equivalenza('elenco dei bambini');
    // la ricerca: il campo non viene ricreato e il cursore resta dov'è
    await p.evaluate(() => { document.querySelector('[data-cambio=cerca]')._m = 1; });
    await p.click('[data-cambio=cerca]'); await p.keyboard.type('mo'); await p.keyboard.press('ArrowLeft'); await p.keyboard.type('X'); await attesa(200);
    const ric = await p.evaluate(() => { const c = document.querySelector('[data-cambio=cerca]'); return [c._m, document.activeElement === c, c.value, c.selectionStart, c.selectionEnd].join(); });
    const sincro = await p.evaluate(() => { TiceHome.ridisegna(); const c = document.querySelector('[data-cambio=cerca]'); return [c._m, document.activeElement === c, c.value, c.selectionStart].join(); });
    ok(sincro === '1,true,mXo,2', 'ridisegno chiesto dalla sincronizzazione con un campo col focus: il campo non viene disturbato (' + sincro + ')');
    ok(ric === '1,true,mXo,2,2', 'elenco bambini: scrivendo nella ricerca il campo resta lo stesso, col focus e il cursore al suo posto (' + ric + ')');
    await p.evaluate(() => { const c = document.querySelector('[data-cambio=cerca]'); c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); state.patients = state.patients.filter((x) => !/^morph-/.test(x.id)); TiceHome.ridisegna(); });
    await p.evaluate((id) => TiceHome.vai('seduta', id), pidB); await attesa(500);
    await equivalenza('seduta');
    await p.evaluate(() => { const a = document.querySelector('.att[data-att]'); if (a) a.click(); }); await attesa(200);
    await equivalenza('seduta con attività aperta');
    // ✓ in seduta: lo scorrimento e il resto della schermata non si toccano
    await p.setViewportSize({ width: 1100, height: 280 }); await attesa(200);
    const tocco = await p.evaluate(async () => {
      const R = TiceHome.strumenti.radice(), barra = R.querySelector('.tice-barra');
      R.scrollTop = Math.floor((R.scrollHeight - R.clientHeight) / 2); const prima = R.scrollTop;
      if (barra) barra._m = 1;
      document.querySelectorAll('#tice details').forEach((d) => { d.open = true; });
      const v = document.querySelector('.att[data-att] [data-a="segna"][data-r="V"]'); if (v) v.click();
      await new Promise((r) => setTimeout(r, 200));
      TiceHome.ridisegna();
      const aperti = [...document.querySelectorAll('#tice details')].filter((d) => d.open).length, tutti = document.querySelectorAll('#tice details').length;
      return { scorribile: R.scrollHeight > R.clientHeight, prima, dopo: R.scrollTop, barra: !!(barra && barra._m && R.querySelector('.tice-barra') === barra), aperti: aperti + '/' + tutti, segnato: !!v };
    });
    ok(tocco.segnato && tocco.scorribile && tocco.prima > 0 && tocco.dopo === tocco.prima && tocco.barra && /^(\d+)\/\1$/.test(tocco.aperti), 'seduta: toccare ✓ non fa perdere lo scorrimento né richiude nulla (' + JSON.stringify(tocco) + ')');
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(200);
    // i fogli sono fuori dalla radice: un ridisegno non li tocca
    const sinc = await p.evaluate(() => {
      const { h, foglio } = TiceHome.strumenti;
      foglio(h`<p>Un foglio</p><div class="bottoni"><button class="bt" data-foglio="chiudi">Chiudi</button></div>`);
      const f = document.querySelector('.tice-foglio'); f._m = 1; const sf = f.parentNode;
      TiceHome.ridisegna();
      const ris = { foglio: document.querySelector('.tice-foglio') === f && f.parentNode === sf };
      document.querySelector('.tice-foglio [data-foglio="chiudi"]').click();
      return ris;
    });
    await attesa(300);
    ok(sinc.foglio, 'ridisegno: i fogli (.tice-foglio) sono fuori dalla radice e non si toccano');
    await p.evaluate(() => TiceHome.vai('programma', state.patients.find((x) => x.name === 'Prova B.').id)); await attesa(500);
    await equivalenza('programma');
    await p.evaluate(() => TiceHome.vai('diario', state.patients.find((x) => x.name === 'Prova B.').id)); await attesa(500);
    await equivalenza('diario');
    await p.evaluate((id) => TiceHome.vai('cartella', id), pidB); await attesa(600);
    await equivalenza('cartella');
    if (await p.evaluate(() => !!TiceHome.strumenti.viste.turni)) { await p.evaluate(() => TiceHome.vai('turni')); await attesa(600); await equivalenza('turni');
      const tt = await p.locator('.tt-apri-altro').innerText();
      ok(/Tutti i bambini/.test(tt) && /anche chi non è in turno oggi/.test(tt) && !/Apri un bambino/.test(tt), 'turni: il tasto «Tutti i bambini» (anche chi non è in turno oggi)'); }
    await p.evaluate(() => TiceHome.vai('cartella', state.patients.find((x) => x.name === 'Prova B.').id)); await attesa(500);
    await p.click('[data-a="cartella-vecchia"]'); await attesa(1800);
    ok(await p.evaluate(() => !!document.getElementById('report-content')), 'dal collegamento si apre ancora la cartella vecchia');
    for (const t of ['overview', 'dates', 'activities', 'viz', 'diary']) { await p.evaluate((x) => { const l = state.patients.find((y) => y.name === 'Prova B.'); switchReportTab(x, l.id); }, t); await attesa(300); }
    ok(!/Colpire/.test(await p.evaluate(() => { const l = state.patients.find((y) => y.name === 'Prova B.'); switchReportTab('activities', l.id); return document.getElementById('report-content').innerText; })), 'cartella clinica: i comportamenti non compaiono fra le attività');
    // ---- giochi: più set insieme in un'attività, e gioco avviato direttamente → seduta di oggi (js/tice-gioco.js, js/tice-home-giochi.js) ----
    await p.evaluate(() => { try { closePatients(); } catch (e) { /* già chiusa */ } });
    await p.evaluate(() => {
      const img = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
      const modi = ['tact', 'intraverbal_scenari', 'search_find'];
      state.savedSets.push({ id: 'gs1', name: 'Set Uno', category: 'Prova', modes: modi, items: ['cane', 'gatto', 'topo'].map((label) => ({ label, url: img })) });
      state.savedSets.push({ id: 'gs2', name: 'Set Due', category: 'Prova', modes: modi, items: ['mela', 'pera'].map((label) => ({ label, url: img })) });
      state.patients.push({ id: 'p-senza', name: 'Senza Programma', history: [] });
      TiceHome.vai('programma', state.patients.find((x) => x.name === 'Prova B.').id);
    }); await attesa(500);
    await p.click(`[data-a="nuovo-target"][data-id="${att.id}"]`); await attesa(400);
    ok(!(await p.locator('.tice-foglio [data-unione]').isVisible()), 'più set: con nessun set scelto non compare «separati / insieme»');
    await p.click('.tice-foglio label:has([name=s][value=gs1])'); await p.click('.tice-foglio label:has([name=s][value=gs2])'); await attesa(200);
    ok(await p.locator('.tice-foglio [data-unione]').isVisible() && await p.locator('.tice-foglio [name=unione][value=separati]').isChecked(), 'più set: con due set compare la scelta, e «Set separati» è quella di partenza');
    await p.selectOption('.tice-foglio [name=modo]', 'tact');
    await p.click('.tice-foglio label:has([name=unione][value=insieme])'); await attesa(200);
    await salvaFoglio();
    const tIns = await p.evaluate((id) => { const a = state.patients.find((x) => x.name === 'Prova B.').programma.attivita.find((y) => y.id === id); const t = a.target[a.target.length - 1]; return { id: t.id, testo: t.testo, setId: t.setId, setIds: t.setIds, mode: t.mode, n: a.target.length }; }, att.id);
    ok(tIns.setIds && tIns.setIds.length === 2 && tIns.setId === tIns.setIds[0] && /Set Uno/.test(tIns.testo) && /Set Due/.test(tIns.testo) && tIns.mode === 'tact', 'più set insieme: un solo target con i due set (' + tIns.testo + ')');
    // senza «insieme» (separati) restano un target per set
    await p.click(`[data-a="nuovo-target"][data-id="${att.id}"]`); await attesa(400);
    await p.click('.tice-foglio label:has([name=s][value=gs1])'); await p.click('.tice-foglio label:has([name=s][value=gs2])'); await attesa(200);
    await salvaFoglio();
    const nSep = await p.evaluate((id) => state.patients.find((x) => x.name === 'Prova B.').programma.attivita.find((y) => y.id === id).target.length, att.id);
    ok(nSep === tIns.n + 2, 'set separati (di partenza): un target per ogni set');
    await p.evaluate(({ id, tid }) => { const a = state.patients.find((x) => x.name === 'Prova B.').programma.attivita.find((y) => y.id === id); a.target = a.target.slice(0, -2); TiceProgramma.rendiCorrente(a, tid); TiceHome.ridisegna(); }, { id: att.id, tid: tIns.id }); await attesa(400);
    await p.locator(`[data-a="menu-target"][data-id="${att.id}"]`).last().click(); await attesa(400);
    ok(/2 set usati insieme/.test(await p.locator('.tice-foglio').innerText()) && await p.locator('.tice-foglio [data-foglio="set"]').count() === 1, 'più set: il menu del target ha «Set del target» e dice che sono 2 insieme');
    await p.keyboard.press('Escape'); await attesa(300);
    // si gioca dal target: il gioco parte con gli stimoli di tutti i set; il risultato è unico con il dettaglio per set e per stimolo
    const nStorico = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').history.length);
    const avvio = await p.evaluate(({ id, tid }) => {
      const pz = state.patients.find((x) => x.name === 'Prova B.'), a = pz.programma.attivita.find((y) => y.id === id), t = a.target.find((y) => y.id === tid);
      TiceHome.strumenti.lancia(pz, a, t);
      return { merged: (state.mergedSets || []).length, items: state.session.playItems.length, id: state.activeSetId, mode: document.getElementById('mode-select').value, nascosta: document.getElementById('tice').hidden };
    }, { id: att.id, tid: tIns.id }); await attesa(400);
    ok(avvio.merged === 2 && avvio.items === 5 && /^multi_gs[12]_gs[12]$/.test(avvio.id) && avvio.mode === 'tact' && avvio.nascosta, 'più set insieme: il gioco parte con i 5 stimoli dei due set (' + avvio.id + ')');
    await p.evaluate(() => { state.session.playItems.forEach((it, i) => { state.tactIndex = i; recordResponse(it._setId === 'gs1' ? true : (i % 2 ? false : 'prompt')); }); });
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1500);
    const gi = await p.evaluate((n) => { const l = state.patients.find((x) => x.name === 'Prova B.').history; const s = l[l.length - 1]; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(s)) }; }, nStorico);
    const bd = gi.s.setBreakdown || [];
    ok(gi.nuove === 1 && gi.s.total === 5 && gi.s.correct === 3 && gi.s.setId === avvio.id && gi.s.attivitaId === att.id && gi.s.targetId === tIns.id && gi.s.fonte === 'app-gioco', 'più set insieme: una sola seduta con il totale unito (3/5), collegata all\'attività e al target');
    ok(bd.length === 2 && bd.find((x) => x.setId === 'gs1').correct === 3 && bd.find((x) => x.setId === 'gs1').total === 3 && bd.find((x) => x.setId === 'gs2').correct === 0 && bd.find((x) => x.setId === 'gs2').total === 2, 'più set insieme: il dettaglio per set (Set Uno 3/3, Set Due 0/2)');
    ok((gi.s.itemDetails || []).length === 5 && gi.s.itemDetails.every((d) => d.setId && d.setName && d.label), 'più set insieme: il dettaglio per stimolo, ognuno con il suo set');
    await attesa(500);
    ok(await p.evaluate(() => !document.getElementById('tice').hidden && TiceHome.attuale().vista === 'seduta'), 'più set insieme: a fine gioco si torna alla seduta');
    // il dettaglio si vede nella cartella del bambino
    await p.evaluate(() => TiceHome.vai('cartella', state.patients.find((x) => x.name === 'Prova B.').id)); await attesa(600);
    await p.click('[data-a="cartella-tab"][data-tab="giornate"]'); await attesa(300);
    await p.locator('.cr-giorno .cr-sed:has-text("Set Uno")').first().click(); await attesa(400);
    const fogl = await p.locator('.tice-foglio').innerText();
    ok(/Dettaglio per set e per stimolo/.test(fogl) && /Set Uno/.test(fogl) && /Set Due/.test(fogl) && /cane/.test(fogl) && /mela/.test(fogl) && /3\/3/.test(fogl), 'cartella: la scheda della seduta mostra il dettaglio per set e per stimolo');
    await p.keyboard.press('Escape'); await attesa(300);
    // la cartella vecchia legge lo stesso dato (dettaglio per set con gli stimoli)
    ok(await p.evaluate(() => { const h = document.createElement('div'); const l = state.patients.find((x) => x.name === 'Prova B.'); const s = l.history[l.history.length - 1]; return typeof renderSetBreakdownCollapsible === 'function' && /cane/.test(renderSetBreakdownCollapsible(s, l.id, l.history.length - 1, false)); }), 'cartella vecchia: il dettaglio per set mostra anche gli stimoli');

    // gioco avviato direttamente: un bambino senza programma resta come prima (la seduta va nella cartella)
    const gioca = (pid, modo, ids, esiti) => p.evaluate(async ({ pid, modo, ids, esiti }) => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms));
      TiceHome.chiudi();
      setGlobalPatient(pid); selectModeFromDropdown(modo);
      if (ids.length > 1) loadSetsTogether(ids); else loadSelectedSet(ids[0]);
      await w(100);
      state.session.playItems.forEach((it, i) => { state.tactIndex = i; recordResponse(esiti[i % esiti.length]); });
    }, { pid, modo, ids, esiti });
    const salvaGioco = async () => { await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1200); };
    await gioca('p-senza', 'tact', ['gs1'], [true, false, true]); await salvaGioco();
    ok(await p.evaluate(() => state.patients.find((x) => x.id === 'p-senza').history.length) === 1 && await p.evaluate(() => localStorage.getItem('tice_bozza_p-senza')) === null, 'gioco diretto: un bambino che non è del Centro resta com\'era (seduta nella cartella, nessuna bozza)');
    // un bambino del Centro: la seduta va nella bozza di oggi come attività una tantum
    const idB = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').id);
    await p.evaluate(() => { try { localStorage.removeItem('tice_bozza_' + state.patients.find((x) => x.name === 'Prova B.').id); TiceHome.strumenti.T.bozza = null; } catch (e) { /* niente */ } });
    const nPrima = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').history.length);
    await gioca(idB, 'tact', ['gs1', 'gs2'], [true, false, 'prompt']); await salvaGioco();
    const dopo = await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); const b = JSON.parse(localStorage.getItem('tice_bozza_' + l.id) || 'null'); return { storico: l.history.length, temp: b ? b.temp.map((t) => ({ nome: t.nome, fuori: t.fuori })) : null, v: b ? Object.values(b.voci).map((v) => [v.v, v.p, v.x, !!v.gioco]) : null }; });
    ok(dopo.storico === nPrima && dopo.temp && dopo.temp.length === 1 && /^TACT – Set (Uno \+ Set Due|Due \+ Set Uno)$/.test(dopo.temp[0].nome) && dopo.temp[0].fuori && dopo.v[0][3], 'gioco diretto: il risultato è nella bozza di oggi come attività una tantum, non nella cartella (' + (dopo.temp && dopo.temp[0].nome) + ')');
    const av = await p.locator('.tice-avviso.con-azione').innerText();
    ok(/Aggiunto alla seduta di oggi di Prova B\./.test(av) && /Apri/.test(av), 'gioco diretto: avviso «Aggiunto alla seduta di oggi di …» con il tasto «Apri»');
    // salvato due volte lo stesso risultato: nessun doppione
    await p.evaluate(async () => {
      const l = state.patients.find((x) => x.name === 'Prova B.'); const b = JSON.parse(localStorage.getItem('tice_bozza_' + l.id));
      const g = JSON.parse(JSON.stringify(Object.values(b.voci)[0].gioco)); delete g.id;
      l.history.push(g); await DB.savePatient(l);
    }); await attesa(300);
    ok(await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').history.length) === nPrima, 'gioco diretto: lo stesso risultato salvato due volte non entra nella cartella');
    ok(await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); return JSON.parse(localStorage.getItem('tice_bozza_' + l.id)).temp.length; }) === 1, 'gioco diretto: nella bozza resta una sola attività');
    await p.click('.tice-avviso.con-azione button'); await attesa(800);
    ok(await p.evaluate(() => TiceHome.attuale().vista) === 'seduta' && /una tantum/.test(await p.locator('.att.con-dati').last().innerText()) && /2 set insieme/.test(await p.locator('.att.con-dati').last().innerText()), 'gioco diretto: «Apri» porta alla seduta, con l\'attività una tantum aperta e il dettaglio per set');
    // modificabile come il resto: il titolo e la modalità
    const idTmp = await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); return JSON.parse(localStorage.getItem('tice_bozza_' + l.id)).temp[0].id; });
    await p.click(`[data-a="nota-voce"][data-id="${idTmp}"]`); await attesa(400);
    ok(await p.locator('.tice-foglio [name=titolo]').count() === 1 && await p.locator('.tice-foglio [data-mod-voce]').count() === 1, 'gioco diretto: nelle opzioni ci sono titolo e modalità');
    await p.fill('.tice-foglio [name=titolo]', 'Gioco di prova'); await salvaFoglio();
    ok(await p.evaluate((id) => TiceHome.strumenti.bozza(state.patients.find((x) => x.name === 'Prova B.').id).temp.find((t) => t.id === id).nome, idTmp) === 'Gioco di prova', 'gioco diretto: il titolo si cambia come per ogni attività del giorno');
    // «Cambia»: dove va (una tantum, unisci a un'attività, nuova)
    await p.click(`[data-a="destinazione-temp"][data-id="${idTmp}"]`); await attesa(400);
    const dest = await p.locator('.tice-foglio').innerText();
    ok(/Una tantum/.test(dest) && /Unisci a un'altra attività del programma|Forse è/.test(dest) && /Aggiungila al programma come attività nuova/.test(dest), 'gioco diretto: «Cambia» offre una tantum, unisci a un\'attività del programma e attività nuova');
    await p.keyboard.press('Escape'); await attesa(300);
    // fine seduta: resta una tantum, con titolo, modalità di gioco e dettaglio
    await p.click('[data-a="termina"]'); await attesa(500);
    await p.fill('.tice-foglio [name=operatore]', 'Prova'); await salvaFoglio(); await attesa(500);
    while (await p.locator('.tice-foglio').count()) { await p.keyboard.press('Escape'); await attesa(200); }
    const fine = await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); const s = l.history.find((x) => x.setName === 'Gioco di prova'); return s ? { mode: s.mode, att: s.attivitaId, id: s.id, tot: s.total, bd: (s.setBreakdown || []).length, it: (s.itemDetails || []).length, fonte: s.fonte, op: s.operatore, n: l.history.filter((x) => x.giocoFirma && x.giocoFirma === s.giocoFirma).length } : null; });
    ok(fine && fine.mode === 'tact' && !fine.att && /^sx_/.test(fine.id) && fine.tot === 5 && fine.bd === 2 && fine.it === 5 && fine.fonte === 'app-gioco' && fine.op === 'Prova' && fine.n === 1, 'gioco diretto: a fine seduta una sola seduta, con il titolo scelto, la modalità di gioco e il dettaglio per set e per stimolo');
    ok(await p.evaluate(() => TiceHome.strumenti.agganci.datiFuori(state.patients.find((x) => x.name === 'Prova B.')).some((g) => g.nome === 'Gioco di prova')), 'gioco diretto: la seduta una tantum compare fra i «Dati fuori dal programma», correggibile con «Correggi i dati»');
    // la stessa seduta, di nuovo giocata e unita a un'attività del programma
    await p.evaluate(() => { TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + state.patients.find((x) => x.name === 'Prova B.').id); });
    await gioca(idB, 'tact', ['gs1'], [true, true, false]); await salvaGioco();
    const idTmp2 = await p.evaluate(() => { const l = state.patients.find((x) => x.name === 'Prova B.'); return JSON.parse(localStorage.getItem('tice_bozza_' + l.id)).temp[0].id; });
    await p.evaluate(() => TiceHome.vai('seduta', state.patients.find((x) => x.name === 'Prova B.').id)); await attesa(500);
    await p.evaluate((id) => { TiceHome.strumenti.T.aperte[id] = true; TiceHome.ridisegna(); }, idTmp2); await attesa(300);
    await p.click(`[data-a="destinazione-temp"][data-id="${idTmp2}"]`); await attesa(400);
    await p.locator(`.tice-foglio [data-foglio="u:${att.id}"]`).first().click(); await attesa(500);
    ok(await p.evaluate((id) => TiceHome.strumenti.bozza(state.patients.find((x) => x.name === 'Prova B.').id).temp.length === 0, idTmp2), 'gioco diretto: «Unisci a un\'attività» toglie l\'attività una tantum dalla seduta');
    await p.click('[data-a="termina"]'); await attesa(500);
    await p.fill('.tice-foglio [name=operatore]', 'Prova'); await salvaFoglio(); await attesa(500);
    while (await p.locator('.tice-foglio').count()) { await p.keyboard.press('Escape'); await attesa(200); }
    const unita = await p.evaluate((id) => { const l = state.patients.find((x) => x.name === 'Prova B.'); const s = l.history.filter((x) => x.fonte === 'app-gioco' && x.attivitaId === id).pop(); return s ? { mode: s.mode, it: (s.itemDetails || []).length, tot: s.total } : null; }, att.id);
    ok(unita && unita.mode === 'tact' && unita.tot === 3 && unita.it === 3, 'gioco diretto: unito a un\'attività del programma, la seduta tiene modalità di gioco e dettaglio per stimolo');
    // telefono: la scheda con il dettaglio e la scelta «set insieme» entrano nello schermo
    await p.evaluate(() => { TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + state.patients.find((x) => x.name === 'Prova B.').id); });
    await gioca(idB, 'tact', ['gs1', 'gs2'], [true, false]); await salvaGioco();
    await p.setViewportSize({ width: 390, height: 844 }); await attesa(300);
    await p.click('.tice-avviso.con-azione button'); await attesa(800);
    ok(await p.evaluate(() => { const m = document.querySelector('.tice-main'); let fuori = 0; document.querySelectorAll('#tice *').forEach((e) => { if (e.getBoundingClientRect().right > innerWidth + 1) fuori++; }); return m.scrollWidth <= m.clientWidth + 1 && fuori === 0; }), 'gioco diretto, telefono: la scheda con il dettaglio per set sta nello schermo (nessun elemento esce a destra)');
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(300);

    // ---- «Chi fa cosa»: soggetti e azioni, ognuno con le proprie varianti (js/tice-azioni.js, editor, game-modes.js) ----
    await p.evaluate(() => { try { closePatients(); } catch (e) { /* già chiusa */ } });
    await p.evaluate(() => { try { TiceHome.chiudi(); } catch (e) { /* già chiusa */ } });
    // il set di prova: 2 azioni × 3 soggetti × 2 varianti = 12 immagini, ancora senza soggetto (si assegna dall'editor)
    await p.evaluate(async () => {
      const img = (t, i) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="hsl(${i * 29},70%,60%)"/><text x="60" y="64" font-size="14" text-anchor="middle" fill="#fff">${t}</text></svg>`);
      const items = []; ['beve', 'mangia la mela'].forEach((a, ai) => [1, 2, 3, 4, 5, 6].forEach((n) => items.push({ label: a, url: img(a.slice(0, 3) + n, ai * 6 + n) })));
      const s = { id: 'az1', name: 'Azioni 1', category: 'Prova', modes: ['tact', 'chi_lo_fa'], items, date: new Date().toISOString() };
      await DB.saveSet(s); state.savedSets.push(s);
      state.patients.push({ id: 'p-az', name: 'Prova Azioni', history: [] });
      try { localStorage.removeItem('chi_cosa_varia'); } catch (e) { /* niente */ }
    });
    const tienigs = await p.evaluate(() => state.savedSets.filter((s) => s.id === 'gs1' || s.id === 'gs2').map((s) => JSON.parse(JSON.stringify(s))));
    // editor: organizzazione per soggetto e azione, assegnazione rapida
    await p.evaluate(() => editSet('az1')); await attesa(400);
    ok(await p.locator('#editor-list .editor-item input[list="sogg-lista"]').count() === 12 && /0 soggetti · 2 azioni · 0 carte · 12 immagini/.test(await p.locator('#modal-editor').innerText()), 'editor: ogni immagine ha il campo «Soggetto» e il riepilogo dice 0 soggetti · 2 azioni · 12 immagini');
    ok(await p.evaluate(() => [...document.querySelectorAll('#modal-editor button')].some((b) => /Chi fa cosa/.test(b.innerText))), 'editor: il pulsante è «Chi fa cosa»');
    await p.click('#modal-editor button:has-text("Chi fa cosa")'); await attesa(200);
    ok(await p.locator('#editor-list .sogg-sel').count() === 12 && await p.locator('#editor-list .editor-item input[list="azione-lista"]').count() === 12, 'editor: il pannello mette una casella di selezione e il campo «Azione» a ogni immagine');
    ok(await p.locator('.ed-gruppo-soggetto').count() === 1 && /Senza soggetto/.test(await p.locator('.ed-gruppo-soggetto').first().innerText()) && await p.locator('.ed-gruppo-azione').count() === 2, 'editor: senza soggetti, tutto sta nel gruppo «Senza soggetto» diviso per azione');
    await p.fill('#sogg-input', 'nonno, mamma, bambino'); await p.click('#modal-editor button:has-text("Distribuisci per azione")'); await attesa(200);
    ok(await p.evaluate(() => state.editingItems.map((i) => i.label[0] + ':' + i.soggetto).join()) === 'b:nonno,b:mamma,b:bambino,b:nonno,b:mamma,b:bambino,m:nonno,m:mamma,m:bambino,m:nonno,m:mamma,m:bambino', 'editor: «Distribuisci per azione» assegna nonno/mamma/bambino dentro ogni azione');
    ok(await p.locator('.ed-gruppo-soggetto').count() === 3 && await p.locator('.ed-gruppo-azione').count() === 6 && await p.evaluate(() => [...document.querySelectorAll('.ed-gruppo-azione')].every((g) => g.querySelectorAll('.editor-item').length === 2)), 'editor: l\'elenco si raggruppa in 3 soggetti × 2 azioni, ognuna con 2 varianti');
    ok(/2 varianti/.test(await p.locator('.ed-gruppo-azione').first().innerText()) && /3 soggetti · 2 azioni · 6 carte · 12 immagini/.test(await p.locator('#modal-editor').innerText()), 'editor: ogni azione dice quante varianti ha e il riepilogo conta 6 carte');
    // una per una, e a più immagini spuntate
    await p.evaluate(() => { state.editingItems[11].soggetto = 'zia'; renderEditorList(); });
    ok(await p.evaluate(() => state.editingItems[11].soggetto) === 'zia' && /soggetti con una sola azione[^\n]*zia/.test(await p.locator('#modal-editor').innerText()), 'editor: il soggetto di una singola immagine si cambia nella sua riga e il riepilogo avvisa che «zia» ha una sola azione');
    await p.locator('#ed-row-5 input[list="sogg-lista"]').fill('  zio '); await p.keyboard.press('Tab'); await attesa(200);
    ok(await p.evaluate(() => state.editingItems[5].soggetto) === 'zio', 'editor: scrivendo nella riga il soggetto si ripulisce dagli spazi');
    await p.locator('#ed-row-0 .sogg-sel').check(); await p.locator('#ed-row-3 .sogg-sel').check();
    await p.fill('#sogg-input', 'papà'); await p.fill('#azione-input', 'sorseggia'); await p.click('#modal-editor button:has-text("Assegna ai selezionati")'); await attesa(200);
    ok(await p.evaluate(() => [0, 3].map((k) => state.editingItems[k]).map((i) => i.soggetto + '/' + i.azione + '/' + i.label).join()) === 'papà/sorseggia/beve,papà/sorseggia/beve', 'editor: «Assegna ai selezionati» dà soggetto e azione alle immagini spuntate (l\'etichetta resta)');
    ok(await p.locator('.ed-gruppo-soggetto').filter({ hasText: 'papà' }).locator('.ed-gruppo-azione', { hasText: 'sorseggia' }).count() === 1, 'editor: il gruppo segue l\'azione assegnata (papà → sorseggia, 2 varianti)');
    await p.click('#modal-editor button:has-text("Seleziona senza soggetto")'); await attesa(100);
    ok(await p.locator('#editor-list .sogg-sel:checked').count() === 0, 'editor: «Seleziona senza soggetto» non seleziona niente se tutte lo hanno');
    // si rimette com'era voluto
    await p.evaluate(() => { state.editingItems.forEach((i, k) => { delete i.azione; i.soggetto = ['nonno', 'mamma', 'bambino'][(k % 6) % 3]; }); renderEditorList(); });
    // l'azione può essere diversa dall'etichetta: «Il nonno beve» resta nel gruppo «beve»
    await p.evaluate(() => { state.editingItems[0].label = 'Il nonno beve'; renderEditorList(); });
    await p.locator('#ed-row-0 input[list="azione-lista"]').fill('beve'); await p.keyboard.press('Tab'); await attesa(200);
    ok(await p.evaluate(() => state.editingItems[0].azione === 'beve' && TiceAzioni.azioneDi(state.editingItems[0]) === 'beve') && await p.locator('.ed-gruppo-soggetto').filter({ hasText: 'nonno' }).locator('.ed-gruppo-azione', { hasText: 'beve' }).count() >= 1, 'editor: il campo «Azione» (etichetta «Il nonno beve», azione «beve») tiene l\'immagine nel gruppo giusto');
    await p.evaluate(() => { state.editingItems[0].label = 'beve'; delete state.editingItems[0].azione; renderEditorList(); });
    // aggiunta rapida di una variante e di una nuova azione
    const nRighe0 = await p.evaluate(() => state.editingItems.length);
    await p.locator('.ed-gruppo-soggetto').filter({ hasText: 'mamma' }).locator('.ed-gruppo-azione', { hasText: 'beve' }).locator('button:has-text("variante")').first().click(); await attesa(300);
    ok(await p.evaluate((n) => { const it = state.editingItems[state.editingItems.length - 1]; return state.editingItems.length === n + 1 && it.label === 'beve' && it.soggetto === 'mamma' && !it.url && state.activeEditorIndex === n; }, nRighe0), 'editor: «+ variante» aggiunge una riga con lo stesso soggetto e la stessa azione, già attiva');
    ok(/3 varianti/.test(await p.locator('.ed-gruppo-soggetto').filter({ hasText: 'mamma' }).locator('.ed-gruppo-azione', { hasText: 'beve' }).first().innerText()), 'editor: l\'azione mostra 3 varianti');
    await p.evaluate(() => { window.themedPrompt = async () => 'dorme'; }); await p.locator('.ed-gruppo-soggetto').filter({ hasText: 'bambino' }).locator('button:has-text("azione")').first().click(); await attesa(300);
    ok(await p.evaluate(() => { const it = state.editingItems[state.editingItems.length - 1]; return it.label === 'dorme' && it.soggetto === 'bambino'; }), 'editor: «+ azione» di un soggetto aggiunge la primaAz immagine di una nuova azione');
    await p.evaluate(() => { deleteEditorItem(state.editingItems.length - 1); deleteEditorItem(state.editingItems.length - 1); });
    ok(await p.evaluate(() => state.editingItems.length) === nRighe0, 'editor: le righe provvisorie si tolgono');
    ok(await p.evaluate(() => { const o = TiceAzioni.organizza(state.editingItems); return o.soggetti.length === 3 && o.mancanti.senzaSoggetto === 0; }), 'editor: dopo le modifiche il set ha 3 soggetti completi');
    await p.evaluate(() => saveEditorChanges()); await attesa(800);
    const salvato = await p.evaluate(() => { const s = state.savedSets.find((x) => x.id === 'az1'); return { sogg: s.items.map((i) => i.soggetto).join(), modes: s.modes }; });
    ok(salvato.sogg === 'nonno,mamma,bambino,nonno,mamma,bambino,nonno,mamma,bambino,nonno,mamma,bambino' && salvato.modes.includes('chi_cosa') && salvato.modes.includes('tact') && !salvato.modes.includes('chi_lo_fa') && !salvato.modes.includes('cosa_fa'), 'editor: il soggetto si salva con il set; il modo vecchio diventa «Chi fa cosa» (' + salvato.modes.join() + ')');
    await p.evaluate((l) => { l.forEach((s) => { if (!state.savedSets.some((x) => x.id === s.id)) state.savedSets.push(s); }); try { document.getElementById('modal-library').classList.remove('open'); } catch (e) { /* niente */ } }, tienigs);
    // una sola modalità, con un nome leggibile ovunque; i nomi vecchi restano come alias
    ok(await p.evaluate(() => getModeLabel('chi_cosa') + '|' + MODES_CONFIG.chi_cosa + '|' + TiceHome.strumenti.etichettaModo('chi_cosa')) === 'Chi fa cosa|Chi fa cosa|Chi fa cosa', 'nome leggibile: «Chi fa cosa» (menu, elenchi, cartella)');
    ok(await p.evaluate(() => { const o = [...document.getElementById('mode-select').options].map((x) => x.value); return o.includes('chi_cosa') && !o.includes('chi_lo_fa') && !o.includes('cosa_fa'); }), 'menu dei giochi: una sola voce «Chi fa cosa», senza le due vecchie');
    ok(await p.evaluate(() => getModeEngine('chi_lo_fa') === 'chi_cosa' && getModeEngine('cosa_fa') === 'chi_cosa' && /Chi fa cosa/.test(getModeLabel('chi_lo_fa')) && /Chi fa cosa/.test(getModeLabel('cosa_fa')) && !!MODES_CONFIG.chi_lo_fa), 'dati vecchi: «chi_lo_fa» e «cosa_fa» sono alias di «chi_cosa» (motore e nome leggibile)');
    ok(await p.evaluate(() => { const l = getActivityLayout(); const t = l.groups.flatMap((g) => g.modes); return t.filter((m) => m === 'chi_cosa').length === 1 && !t.includes('chi_lo_fa') && !t.includes('cosa_fa'); }), 'menu: un elenco personalizzato salvato con le due vecchie modalità ne mostra una sola');
    // export/import e sincronizzazione: soggetto e azione passano, le varianti non si fondono
    const unione = await p.evaluate(() => {
      const loc = JSON.parse(JSON.stringify(state.savedSets.find((x) => x.id === 'az1')));
      const inc = JSON.parse(JSON.stringify(loc)); inc.items[1].soggetto = 'nonna';
      const m = mergeSets(loc, inc);
      const vecchio = JSON.parse(JSON.stringify(loc)); vecchio.items.forEach((i) => delete i.soggetto);
      const m2 = mergeSets(loc, vecchio);
      const nuovo = JSON.parse(JSON.stringify(loc)); nuovo.items.forEach((i) => delete i.soggetto); const m3 = mergeSets(nuovo, loc);
      const copia = JSON.parse(JSON.stringify(loc)); copia.items = copia.items.concat([{ label: 'correre', url: 'x' }]);
      const conAz = JSON.parse(JSON.stringify(loc)); conAz.items[0].azione = 'beve'; const m5 = mergeSets(JSON.parse(JSON.stringify(loc)), conAz);
      const legacy = mergeSets({ ...loc, modes: ['chi_lo_fa'] }, { ...loc, modes: ['cosa_fa', 'tact'] });
      return { n: m.items.length, s: m.items.map((i) => i.soggetto).join(), n2: m2.items.length, n3: m3.items.length, s3: m3.items.map((i) => i.soggetto).join(), n4: mergeSets(loc, copia).items.length, n5: m5.items.length, modi: legacy.modes.join() };
    });
    ok(unione.n === 12 && unione.s.startsWith('nonno,nonna,bambino') && unione.n2 === 12 && unione.n3 === 12 && unione.s3 === 'nonno,mamma,bambino,nonno,mamma,bambino,nonno,mamma,bambino,nonno,mamma,bambino' && unione.n4 === 13 && unione.n5 >= 12 && unione.n5 <= 13 && unione.modi === 'chi_cosa,tact',
      'sincronizzazione dei set: le varianti restano distinte, soggetto e azione passano, i modi vecchi diventano uno (' + JSON.stringify(unione) + ')');

    // ---- «Chi fa cosa» dal menu dei giochi: Varia soggetto ----
    const turnoAz = () => p.evaluate(() => {
      const S = state._azSogg; if (!S || !S.corrente) return null; const c = S.corrente, Z = TiceAzioni, d = document.querySelector('.cf-dom');
      return { n: c.n, varia: c.varia, dom: d ? d.childNodes[0].textContent.trim() : '', ris: document.querySelector('.cf-ris b') && document.querySelector('.cf-ris b').innerText, carte: document.querySelectorAll('#cf-campo .cf-carta').length, chiave: c.carta.key,
        sogg: c.campo.map(Z.soggettoDi), azi: c.campo.map(Z.azioneDi), variante: c.carta.varianti.includes(c.bers), titolo: document.querySelector('.cf-titolo').innerText.trim() };
    });
    await p.evaluate(() => { document.getElementById('session-type-select').value = 'independent'; onSessionTypeChange(); setGlobalPatient('p-az'); selectModeFromDropdown('chi_cosa'); loadSelectedSet('az1'); }); await attesa(500);
    let t1 = await turnoAz();
    ok(t1 && /^CHI FA COSA$/i.test(t1.titolo) && t1.varia === 'soggetto' && t1.carte === 3 && /^Chi (beve|mangia la mela)\?$/.test(t1.dom) && ['nonno', 'mamma', 'bambino'].includes(t1.ris), '«Chi fa cosa»: parte con «Varia soggetto», 3 carte e la risposta attesa (' + (t1 && t1.dom) + ' → ' + (t1 && t1.ris) + ')');
    ok(t1 && new Set(t1.sogg).size === 3 && new Set(t1.azi).size === 1 && t1.variante && t1.sogg.includes(t1.ris), '«Varia soggetto»: soggetti tutti diversi con la stessa azione, il bersaglio è una variante della sua carta');
    ok(await p.evaluate(() => { const b = [...document.querySelectorAll('.cf-varia button')]; return b.length === 2 && b[0].classList.contains('on') && b[0].getAttribute('aria-pressed') === 'true' && b[1].getAttribute('aria-pressed') === 'false' && /varia/i.test(document.querySelector('.cf-varia').innerText); }), 'tasto «Varia: Soggetto | Azione» ben visibile, con «Soggetto» attivo');
    ok(await p.evaluate(() => state.session.usesField === true && !!document.querySelector('.cf-operatore')), '«Chi fa cosa»: usa il field e mostra discretamente domanda e risposta a chi somministra');
    await p.selectOption('#num-stimuli', '3'); await attesa(300);
    ok((await turnoAz()).carte === 3, 'field 3 → 3 carte (soggetti diversi)');
    await p.evaluate(() => { const s = document.getElementById('num-stimuli'); s.value = '0'; });
    await p.evaluate(() => startGame()); await attesa(300);
    ok((await turnoAz()).carte === 3 && await p.evaluate(() => state._azSogg.varia) === 'soggetto', 'field 0 (tutte) → 3 carte; ripartendo resta «Varia soggetto»');
    await p.click('#cf-carta-0'); await attesa(100);
    ok(await p.evaluate(() => document.querySelector('#cf-carta-0').classList.contains('cf-scelta') && state.session.total === 0), 'toccare una carta evidenzia la scelta, non segna il punteggio');
    // si gioca: V, X, V, V, senza che la stessa carta esca due volte di fila
    const visti = [];
    const segna = async (come) => {
      const t = await turnoAz(); visti.push(t.chiave);
      if (come === 'V') await p.keyboard.press('v'); else if (come === 'X') await p.keyboard.press('x'); else await p.evaluate((r) => recordResponse(r), come);
      await attesa(900);
    };
    await segna('V'); await segna('X'); await segna('V');
    ok(visti.every((x, i) => i === 0 || x !== visti[i - 1]), 'lo stesso bersaglio non esce due volte di fila (' + visti.join(' ; ') + ')');
    // a metà partita si cambia con il tasto: «Varia azione» vale subito
    const primaAz = await turnoAz();
    await p.click('.cf-varia button:has-text("Azione")'); await attesa(300);
    const t2 = await turnoAz();
    ok(t2 && t2.varia === 'azione' && /^«(nonno|mamma|bambino)» cosa fa\?$/.test(t2.dom) && ['beve', 'mangia la mela'].includes(t2.ris) && t2.carte === 2, 'tasto «Azione» a metà partita: subito lo stesso soggetto con azioni diverse (' + t2.dom + ' → ' + t2.ris + ')');
    ok(t2.n === primaAz.n + 1 && await p.evaluate(() => state.session.total) === 3, 'il cambio scarta il turno non segnato (non conta) e ne estrae uno nuovo');
    ok(new Set(t2.sogg).size === 1 && new Set(t2.azi).size === 2 && t2.variante && t2.azi.includes(t2.ris) && t2.chiave !== primaAz.chiave, '«Varia azione»: stesso soggetto, azioni diverse, una variante per ciascuna; non la stessa carta di primaAz');
    ok(await p.evaluate(() => { const b = [...document.querySelectorAll('.cf-varia button')]; return b[1].classList.contains('on') && b[1].getAttribute('aria-pressed') === 'true' && localStorage.getItem('chi_cosa_varia') === 'azione'; }), 'la scelta si ricorda (anche per la prossima partita)');
    await segna('V');
    await p.click('.cf-varia button:has-text("Soggetto")'); await attesa(300);
    ok((await turnoAz()).varia === 'soggetto', 'si può tornare a «Soggetto» in qualsiasi momento');
    // cambio mentre la risposta è appena stata segnata: il turno dopo segue la nuova scelta
    await p.keyboard.press('x'); await p.click('.cf-varia button:has-text("Azione")'); await attesa(1000);
    ok((await turnoAz()).varia === 'azione' && await p.evaluate(() => state.session.total) === 5, 'cambiando subito dopo una risposta, il turno successivo è già nella nuova modalità');
    // quanti di ogni tipo: abbastanza turni, tutti coerenti
    for (let i = 0; i < 6; i++) { const t = await turnoAz(); const coerente = t.varia === 'azione' ? (new Set(t.sogg).size === 1 && new Set(t.azi).size === t.carte) : (new Set(t.azi).size === 1 && new Set(t.sogg).size === t.carte); if (!coerente) ok(false, 'turno incoerente: ' + JSON.stringify(t)); await p.evaluate(() => recordResponse(true)); await attesa(900); if (i === 2) { await p.click('.cf-varia button:has-text("Soggetto")'); await attesa(200); } }
    ok(await p.evaluate(() => state.session.total) === 11, 'partita mista: 11 risposte segnate');
    // annulla: si torna al turno appena segnato (Ctrl+Z)
    const turnoPrima = await turnoAz();
    await p.keyboard.press('Control+z'); await attesa(300);
    const dopoAnn = await turnoAz();
    ok(await p.evaluate(() => state.session.total === 10) && dopoAnn.n === turnoPrima.n - 1, 'annulla toglie l\'ultima risposta e riporta a quel turno');
    await p.evaluate(() => recordResponse(true)); await attesa(900);
    const totPrima = await p.evaluate(() => state.session.total);
    await p.keyboard.press('s'); await attesa(500);
    ok(await p.evaluate(() => state.session.total) === totPrima, 'saltare un turno non lo segna');
    await p.evaluate(() => { recordResponse(true); recordResponse(true); recordResponse(false); }); await attesa(900);
    ok(await p.evaluate(() => state.session.total) === totPrima + 1, 'più tocchi sullo stesso turno contano una volta sola');
    // time delay: ✓ e P
    await p.evaluate(() => { document.getElementById('session-type-select').value = 'timedelay'; onSessionTypeChange(); });
    await p.evaluate(() => recordResponse('prompt')); await attesa(900);
    ok(await p.evaluate(() => state.session.prompts === 1), 'in time delay si segna anche P');
    await p.evaluate(() => { document.getElementById('session-type-select').value = 'independent'; onSessionTypeChange(); });
    if (process.env.TICE_SHOT) await p.screenshot({ path: process.env.TICE_SHOT + '/chi-fa-cosa.png' });
    // salvataggio: totale, dettaglio per stimolo «beve · nonno», dimensione che variava
    const nAz0 = await p.evaluate(() => state.patients.find((x) => x.id === 'p-az').history.length);
    const tot0g = await p.evaluate(() => ({ tot: state.session.total, v: state.session.correct, x: state.session.incorrect, p: state.session.prompts }));
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1200);
    const sAz = await p.evaluate((n) => { const l = state.patients.find((x) => x.id === 'p-az').history; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(l[l.length - 1])) }; }, nAz0);
    ok(sAz.nuove === 1 && sAz.s.mode === 'chi_cosa' && sAz.s.setId === 'az1' && sAz.s.total === tot0g.tot && sAz.s.correct === tot0g.v && sAz.s.rawX === tot0g.x && sAz.s.rawP === tot0g.p && sAz.s.usesField === true, 'seduta salvata con modalità «chi_cosa», set e totale (' + sAz.s.correct + ' V, ' + sAz.s.rawX + ' X, ' + sAz.s.rawP + ' P su ' + sAz.s.total + ')');
    ok(sAz.s.itemDetails.length === sAz.s.total && sAz.s.itemDetails.every((d) => /^(beve|mangia la mela) · (nonno|mamma|bambino)$/.test(d.label) && d.azione && d.soggetto && [true, false, 'prompt'].includes(d.result)) && !sAz.s.setBreakdown, 'il dettaglio per stimolo è la coppia azione · soggetto («' + sAz.s.itemDetails[0].label + '»), niente dettaglio per set con un set solo');
    ok(new Set(sAz.s.itemDetails.map((d) => d.varia)).size === 2 && sAz.s.itemDetails.every((d) => d.varia === 'soggetto' || d.varia === 'azione'), 'il dettaglio dice quale dimensione variava in ogni turno (soggetto e azione, perché si è cambiato a metà)');
    // la cartella lo mostra con il nome leggibile
    await p.evaluate(() => TiceHome.vai('cartella', 'p-az')); await attesa(600);
    await p.click('[data-a="cartella-tab"][data-tab="giornate"]').catch(() => {}); await attesa(300);
    await p.locator('.cr-giorno .cr-sed').first().click(); await attesa(500);
    ok(/Gioco\s+Chi fa cosa/.test(await p.locator('.tice-foglio').innerText()), 'cartella: la scheda della seduta dice «Gioco: Chi fa cosa»');
    await p.keyboard.press('Escape'); await attesa(300);
    // una seduta del vecchio disegno («Cosa fa?») si legge ancora, con il nome leggibile
    await p.evaluate(() => { const l = state.patients.find((x) => x.id === 'p-az'); const v = JSON.parse(JSON.stringify(l.history[l.history.length - 1])); v.mode = 'cosa_fa'; v.date = new Date(Date.now() - 86400000 * 3).toISOString(); v.itemDetails = v.itemDetails.map((d) => ({ label: d.label, azione: d.azione, soggetto: d.soggetto, result: d.result })); l.history.unshift(v); });
    await p.evaluate(() => TiceHome.vai('cartella', 'p-az')); await attesa(600);
    ok(!/undefined|NaN/.test(await p.locator('#tice').innerText()) && /Chi fa cosa/.test(await p.evaluate(() => getModeLabel('cosa_fa'))), 'cartella: una seduta salvata con il vecchio «Cosa fa?» si legge senza errori');
    await p.evaluate(() => TiceHome.chiudi());

    // ---- il tasto ricordato: la partita dopo parte da dove si era lasciato ----
    await p.evaluate(() => { setGlobalPatient('p-az'); selectModeFromDropdown('chi_cosa'); loadSelectedSet('az1'); }); await attesa(500);
    ok((await turnoAz()).varia === await p.evaluate(() => localStorage.getItem('chi_cosa_varia')), 'una nuova partita riparte dalla modalità scelta l\'ultima volta (' + await p.evaluate(() => localStorage.getItem('chi_cosa_varia')) + ')');
    await p.evaluate(() => { localStorage.setItem('chi_cosa_varia', 'soggetto'); });

    // ---- «azione» e «varia» con i dati incompleti: avvisi chiari ----
    await p.evaluate(async () => {
      const img = (t, i) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="hsl(${i * 61},70%,60%)"/><text x="60" y="64" font-size="14" text-anchor="middle" fill="#fff">${t}</text></svg>`);
      const mk = (id, nome, voci) => ({ id, name: nome, category: 'Prova', modes: ['chi_cosa'], items: voci.map(([label, soggetto, extra], i) => Object.assign({ label, soggetto, url: img(label + soggetto, i + 3) }, extra || {})) });
      // beve solo il nonno: nessun altro soggetto ha l'azione; la mamma ha una sola azione
      state.savedSets.push(mk('azF', 'Azioni sparse', [['beve', 'nonno'], ['mangia', 'mamma'], ['dorme', 'bambino'], ['mangia', 'bambino'], ['salta', ''], ['', 'zia']]));
      state.savedSets.push({ id: 'az0', name: 'Azioni senza soggetto', category: 'Prova', modes: ['cosa_fa', 'chi_lo_fa'], items: ['bere', 'bere', 'mangiare'].map((label) => ({ label, url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' })) });
    });
    await p.evaluate(() => { selectModeFromDropdown('chi_cosa'); loadSelectedSet('azF'); }); await attesa(500);
    // 3 turni a «Varia soggetto» + uno per ogni carta
    const avvisoF = await p.locator('.cf-avviso').innerText();
    ok(/1 immagine senza soggetto esclusa/.test(avvisoF) && /1 immagine senza azione esclusa/.test(avvisoF) && /un solo soggetto/.test(avvisoF) && /beve/.test(avvisoF), '«Varia soggetto»: l\'avviso dice le immagini senza soggetto o azione e le azioni con un solo soggetto («' + avvisoF.replace(/\s+/g, ' ') + '»)');
    let fb = 0, normali = 0;
    for (let i = 0; i < 12; i++) { const t = await turnoAz(); const nota = await p.locator('.cf-nota').count(); if (t.ris && t.dom === 'Chi beve?') { fb++; if (!nota || t.carte < 2 || new Set(t.sogg).size !== t.carte) ok(false, 'fallback senza nota: ' + JSON.stringify(t)); } else normali++; await p.evaluate(() => skipAzSoggRound()); await attesa(450); }
    ok(fb > 0 && normali > 0, '«Chi beve?» (solo il nonno beve): le altre carte sono soggetti con altre azioni e una nota lo segnala all\'operatore (' + fb + ' volte su 12)');
    await p.click('.cf-varia button:has-text("Azione")'); await attesa(300);
    const avvisoA = await p.locator('.cf-avviso').innerText();
    ok(/una sola azione/.test(avvisoA) && /nonno/.test(avvisoA), '«Varia azione»: l\'avviso dice quali soggetti hanno una sola azione e non servono (' + avvisoA.replace(/\s+/g, ' ') + ')');
    const soloBambino = []; for (let i = 0; i < 6; i++) { soloBambino.push((await turnoAz()).sogg[0]); await p.evaluate(() => skipAzSoggRound()); await attesa(450); }
    ok(soloBambino.every((s) => s === 'bambino' || s === 'mamma'), '«Varia azione»: servono solo soggetti con almeno 2 azioni (' + [...new Set(soloBambino)].join(',') + ')');
    await p.evaluate(() => { selectModeFromDropdown('chi_cosa'); loadSelectedSet('az0'); }); await attesa(400);
    ok(/nessuna carta giocabile/.test(await p.locator('#game-stage').innerText()) && /3 immagini senza soggetto escluse/.test(await p.locator('#game-stage').innerText()) && await p.locator('.cf-varia button').count() === 2, 'un set senza soggetti dice che non c\'è niente da giocare e quante immagini mancano; il tasto resta');
    await p.click('.cf-varia button:has-text("Soggetto")'); await attesa(200);
    ok(/almeno <b>2 soggetti|almeno 2 soggetti/i.test(await p.locator('.cf-vuoto').innerText()) || /soggetto/.test(await p.locator('.cf-vuoto').innerText()), 'lo stesso, con «Varia soggetto»: il messaggio spiega che servono soggetti');
    await p.evaluate(() => { localStorage.setItem('chi_cosa_varia', 'soggetto'); });

    // ---- più set insieme (set di azioni diversi, anche con i modi vecchi): la randomizzazione è su tutti ----
    await p.evaluate(async () => {
      const img = (t, i) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="hsl(${i * 61},70%,60%)"/><text x="60" y="64" font-size="14" text-anchor="middle" fill="#fff">${t}</text></svg>`);
      const mk = (id, nome, voci) => ({ id, name: nome, category: 'Prova', modes: ['chi_lo_fa', 'cosa_fa'], items: voci.map(([label, soggetto], i) => ({ label, soggetto, url: img(label + soggetto, i + 3) })) });
      state.savedSets.push(mk('azA', 'Azioni A', [['bere', 'nonno'], ['bere', 'mamma'], ['dormire', 'nonno'], ['dormire', 'mamma']]));
      state.savedSets.push(mk('azB', 'Azioni B', [['bere', 'bambino'], ['dormire', 'bambino'], ['dormire', 'zia'], ['bere', 'zia'], ['bere', 'nonno']]));
    });
    await p.evaluate(() => { setGlobalPatient('p-az'); selectModeFromDropdown('chi_cosa'); loadSetsTogether(['azA', 'azB']); }); await attesa(500);
    ok(await p.evaluate(() => (state.mergedSets || []).length === 2 && state._azSogg && state._azSogg.info.soggetti.length === 4 && state._azSogg.info.azioni.length === 2 && state._azSogg.info.carte.length === 8), 'più set insieme (con i modi vecchi): soggetti e azioni dei due set si mescolano (4 soggetti × 2 azioni, nonno·bere ha una variante per set)');
    ok(await p.evaluate(() => { const c = state._azSogg.info.carte.find((x) => x.soggetto === 'nonno' && x.azione === 'bere'); return c.varianti.length === 2 && new Set(c.varianti.map((v) => v._setId)).size === 2; }), 'più set insieme: le varianti di una carta possono venire da set diversi');
    const setVisti = new Set(); let tuttiQuattro = true;
    for (let i = 0; i < 12; i++) { const t = await p.evaluate(() => { const c = state._azSogg.corrente; return { n: c.campo.length, sets: c.campo.map((x) => x._setId) }; }); t.sets.forEach((s) => setVisti.add(s)); if (t.n !== 4) tuttiQuattro = false; await p.evaluate((i_) => recordResponse(i_ % 3 === 0 ? false : true), i); await attesa(900); }
    ok(tuttiQuattro && setVisti.size === 2, 'più set insieme: il field pesca soggetti da entrambi i set (4 carte, set ' + [...setVisti].join('+') + ')');
    const nAz2 = await p.evaluate(() => state.patients.find((x) => x.id === 'p-az').history.length);
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1200);
    const sIns = await p.evaluate((n) => { const l = state.patients.find((x) => x.id === 'p-az').history; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(l[l.length - 1])) }; }, nAz2);
    const bdA = (sIns.s.setBreakdown || []);
    ok(sIns.nuove === 1 && sIns.s.setId === 'multi_azA_azB' && sIns.s.total === 12 && bdA.length >= 1 && bdA.reduce((a, b) => a + b.total, 0) === 12 && bdA.reduce((a, b) => a + b.correct, 0) === sIns.s.correct, 'più set insieme: una sola seduta con totale unico e dettaglio per set che torna col totale (' + bdA.map((b) => b.setName + ' ' + b.correct + '/' + b.total).join(', ') + ')');
    ok(sIns.s.itemDetails.length === 12 && sIns.s.itemDetails.every((d) => d.setId && d.setName && / · /.test(d.label) && d.varia), 'più set insieme: il dettaglio per stimolo porta il set e la dimensione che variava');

    // ---- dal Centro: attività con target dal gioco vecchio («Chi lo fa?»), «Somministra con l'app», seduta in programma ----
    await p.evaluate(() => TiceHome.vai('programma', state.patients.find((x) => x.name === 'Prova B.').id)); await attesa(500);
    await p.evaluate(() => { const pz = state.patients.find((x) => x.name === 'Prova B.'); const a = TiceProgramma.nuovaAttivita(pz, { nome: 'Chi fa cosa (intraverbal)', mode: 'chi_lo_fa' }); TiceProgramma.aggiungiTarget(a, { testo: 'Azioni A + Azioni B', setId: 'azA', setIds: ['azA', 'azB'], mode: 'chi_lo_fa' }, false); TiceHome.salvaPaziente && TiceHome.strumenti.salvaPaziente(pz); });
        await p.click('[data-a="nuovo-target"]').catch(() => {}); await attesa(100); while (await p.locator('.tice-foglio').count()) { await p.keyboard.press('Escape'); await attesa(200); }
    const idAtt = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').programma.attivita.find((a) => a.nome === 'Chi fa cosa (intraverbal)').id);
    // il modulo «Nuovi target» offre una sola modalità
    await p.evaluate((id) => TiceHome.vai('programma', state.patients.find((x) => x.name === 'Prova B.').id), idAtt); await attesa(300);
    await p.click(`[data-a="nuovo-target"][data-id="${idAtt}"]`); await attesa(400);
    ok(await p.locator('.tice-foglio [name=modo] option', { hasText: 'Chi fa cosa' }).count() === 1 && await p.locator('.tice-foglio [name=modo] option', { hasText: /Chi lo fa|Cosa fa\?/ }).count() === 0, 'Centro, nuovi target: «Chi fa cosa» compare una sola volta fra i giochi con il set');
    await p.keyboard.press('Escape'); await attesa(300);
    const nB0 = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').history.length);
    await p.evaluate((id) => { const pz = state.patients.find((x) => x.name === 'Prova B.'), a = pz.programma.attivita.find((y) => y.id === id), t = a.target[0]; TiceHome.strumenti.lancia(pz, a, t); }, idAtt); await attesa(600);
    ok(await p.evaluate(() => document.getElementById('mode-select').value === 'chi_cosa' && state.mergedSets.length === 2 && !!state._azSogg), 'Centro: «Somministra con l\'app» su un target del gioco vecchio apre «Chi fa cosa» con i due set insieme');
    for (const r of [true, true, false]) { await p.evaluate((x) => recordResponse(x), r); await attesa(900); }
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1500);
    const sC = await p.evaluate((n) => { const l = state.patients.find((x) => x.name === 'Prova B.').history; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(l[l.length - 1])) }; }, nB0);
    ok(sC.nuove === 1 && sC.s.mode === 'chi_cosa' && sC.s.fonte === 'app-gioco' && sC.s.attivitaId === idAtt && sC.s.total === 3 && sC.s.correct === 2 && (sC.s.setBreakdown || []).length >= 1 && sC.s.itemDetails.length === 3, 'Centro: la seduta del gioco entra nel programma (attività e target collegati, dettaglio per set e per stimolo)');
    // gioco avviato direttamente da un bambino del Centro → seduta di oggi (anche chiamandolo con il nome vecchio)
    await p.evaluate(() => { TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + state.patients.find((x) => x.name === 'Prova B.').id); TiceHome.chiudi(); });
    const nB1 = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').history.length);
    await p.evaluate(() => { setGlobalPatient(state.patients.find((x) => x.name === 'Prova B.').id); selectModeFromDropdown('cosa_fa'); loadSelectedSet('azA'); }); await attesa(500);
    ok(await p.evaluate(() => document.getElementById('mode-select').value) === 'chi_cosa', 'chiamando la modalità con il nome vecchio («cosa_fa») si apre «Chi fa cosa»');
    for (const r of [true, false]) { await p.evaluate((x) => recordResponse(x), r); await attesa(900); }
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1500);
    const dir = await p.evaluate((n) => { const l = state.patients.find((x) => x.name === 'Prova B.'); const b = JSON.parse(localStorage.getItem('tice_bozza_' + l.id) || 'null'); return { storico: l.history.length - n, temp: b ? b.temp.map((t) => t.nome) : null, gioco: b ? Object.values(b.voci).map((v) => v.gioco && v.gioco.mode) : null, det: b ? Object.values(b.voci).map((v) => v.gioco && (v.gioco.itemDetails || []).map((d) => d.label)) : null }; }, nB1);
    ok(dir.storico === 0 && dir.temp && dir.temp.length === 1 && /Chi fa cosa – Azioni A/.test(dir.temp[0]) && dir.gioco[0] === 'chi_cosa' && dir.det[0].length === 2 && / · /.test(dir.det[0][0]), '«Chi fa cosa» avviato direttamente: va nella seduta di oggi come attività una tantum, con il dettaglio («' + (dir.temp && dir.temp[0]) + '»)');
    await p.evaluate(() => { TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + state.patients.find((x) => x.name === 'Prova B.').id); });
    // grafici e filtri: la modalità compare con il nome leggibile
    ok(await p.evaluate(() => { const l = state.patients.find((x) => x.id === 'p-az'); const costrutti = vizConstructScores ? vizConstructScores(l.history) : null; const k = costrutti && (Array.isArray(costrutti) ? costrutti : Object.values(costrutti)); return !!k; }), 'grafici: i costrutti (Intraverbale) leggono le sedute di «Chi fa cosa» e quelle vecchie senza errori');
    ok(await p.evaluate(() => { const l = state.patients.find((x) => x.id === 'p-az'); const s = (typeof vizConstructScores === 'function') ? vizConstructScores(l.history) : null; const txt = JSON.stringify(s || {}); return /ntraverbal/.test(txt); }), 'grafici: le sedute «chi_cosa» e «cosa_fa» rientrano nel costrutto Intraverbale');
    await p.evaluate(() => TiceHome.vai('grafici', 'p-az')); await attesa(900);
    ok(await p.locator('[data-grafici]').count() >= 0 && !/undefined|NaN/.test(await p.locator('#tice').innerText()), 'grafici: la pagina del bambino con sedute «Chi fa cosa» (e vecchie) si disegna senza «undefined»');
    await p.evaluate(() => TiceHome.chiudi());
    // telefono: le carte del field (6) stanno comode e la barra con il tasto entra nello schermo
    await p.setViewportSize({ width: 390, height: 844 }); await attesa(300);
    await p.evaluate(async () => { const img = (i) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="hsl(${i * 50},70%,60%)"/></svg>`); state.savedSets.push({ id: 'az6', name: 'Sei soggetti', category: 'Prova', modes: ['chi_cosa'], items: ['nonno', 'mamma', 'bambino', 'zia', 'papà', 'sorella'].map((s, i) => ({ label: 'beve', soggetto: s, url: img(i) })).concat(['nonno', 'mamma', 'bambino', 'zia', 'papà', 'sorella'].map((s, i) => ({ label: 'dorme', soggetto: s, url: img(i + 1) }))) }); localStorage.setItem('chi_cosa_varia', 'soggetto'); selectModeFromDropdown('chi_cosa'); loadSelectedSet('az6'); });
    await attesa(500);
    const tel = await p.evaluate(() => { const st = document.getElementById('game-stage').getBoundingClientRect(); const c = [...document.querySelectorAll('#cf-campo .cf-carta')].map((e) => e.getBoundingClientRect()); const bar = document.querySelector('.cf-operatore').getBoundingClientRect(); const tasti = [...document.querySelectorAll('.cf-varia button')].map((b) => b.getBoundingClientRect()); const cb = document.querySelector('.cf-bar').getBoundingClientRect(); return { n: c.length, minL: Math.min(...c.map((r) => r.width)), minA: Math.min(...c.map((r) => r.height)), fuori: c.some((r) => r.right > innerWidth + 1 || r.left < -1), orizz: st.right <= innerWidth + 1 && st.left >= 0, barraDentro: bar.right <= innerWidth + 1 && bar.left >= 0, tastiDentro: tasti.every((r) => r.right <= innerWidth + 1 && r.left >= 0), tastiAlti: Math.min(...tasti.map((r) => r.height)), tastiLarghi: Math.min(...tasti.map((r) => r.width)), cbDentro: cb.right <= innerWidth + 1 }; });
    ok(tel.n === 6 && tel.minL >= 100 && tel.minA >= 90 && !tel.fuori && tel.orizz && tel.barraDentro, 'telefono: 6 carte nel field, ognuna comoda (' + Math.round(tel.minL) + '×' + Math.round(tel.minA) + 'px), dentro lo schermo');
    ok(tel.tastiDentro && tel.cbDentro && tel.tastiAlti >= 32 && tel.tastiLarghi >= 70, 'telefono: il tasto «Varia: Soggetto | Azione» entra nello schermo ed è comodo da toccare (' + Math.round(tel.tastiLarghi) + '×' + Math.round(tel.tastiAlti) + 'px)');
    if (process.env.TICE_SHOT) await p.screenshot({ path: process.env.TICE_SHOT + '/chi-fa-cosa-telefono.png' });
    await p.selectOption('#num-stimuli', '3'); await attesa(400);
    const f3 = await turnoAz();
    ok(f3.carte === 3 && new Set(f3.sogg).size === 3, 'field 3 su 6 soggetti: 3 carte, soggetti diversi estratti fra tutti');
    await p.selectOption('#num-stimuli', '0'); await attesa(400);
    await p.click('.cf-varia button:has-text("Azione")'); await attesa(300);
    ok(await p.evaluate(() => document.querySelectorAll('#cf-campo .cf-carta').length) === 2 && await p.evaluate(() => { const bar = document.querySelector('.cf-operatore').getBoundingClientRect(); return bar.right <= innerWidth + 1; }), 'telefono: con «Varia azione» le carte sono le azioni dello stesso soggetto (2)');
    if (process.env.TICE_SHOT) await p.screenshot({ path: process.env.TICE_SHOT + '/chi-fa-cosa-telefono-azione.png' });
    await p.evaluate(() => { localStorage.setItem('chi_cosa_varia', 'soggetto'); editSet('az6'); document.getElementById('modal-editor').scrollTop = 0; }); await attesa(300);
    await p.evaluate(() => toggleSoggPanel()); await attesa(200);
    ok(await p.evaluate(() => { let fuori = 0; document.querySelectorAll('#editor-list *').forEach((e) => { if (e.getBoundingClientRect().right > innerWidth + 1) fuori++; }); return fuori === 0; }), 'editor, telefono: i gruppi per soggetto, i campi e il pannello entrano nello schermo');
    if (process.env.TICE_SHOT) await p.screenshot({ path: process.env.TICE_SHOT + '/editor-chi-fa-cosa-telefono.png' });
    await p.evaluate(() => closeEditor()); await p.evaluate(() => { document.getElementById('modal-library').classList.remove('open'); });
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(300);
    // la scorciatoia non scatta mentre si scrive nel campo del soggetto
    await p.evaluate(() => { editSet('az6'); }); await attesa(200);
    const tot0 = await p.evaluate(() => state.session.total);
    await p.locator('#editor-list .editor-item input[list="sogg-lista"]').first().focus(); await p.keyboard.type('vvx'); await attesa(200);
    ok(await p.evaluate(() => state.session.total) === tot0 && /vvx/.test(await p.locator('#editor-list .editor-item input[list="sogg-lista"]').first().inputValue()), 'scorciatoie: scrivendo il soggetto i tasti v / x non segnano risposte (staScrivendo)');
    await p.evaluate(() => { closeEditor(); document.getElementById('modal-library').classList.remove('open'); });
    const foto = (nome) => (process.env.TICE_SHOT ? p.screenshot({ path: process.env.TICE_SHOT + '/' + nome + '.png' }) : null);   // schermate per chi sviluppa: TICE_SHOT=cartella
    // ---- Intensive tact: tact con ✓ / E+ / E- / ✗ e stimoli non autonomi che tornano a fine giro (js/tice-intensive.js, game-modes.js) ----
    await p.evaluate(async () => {
      const img = (t, i) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="hsl(${i * 67},65%,62%)"/><text x="80" y="88" font-size="20" text-anchor="middle" fill="#fff">${t}</text></svg>`);
      // un set SOLO con il tact (modes: ['tact']): l'intensive tact deve valere anche per lui, senza risalvarlo
      const s = { id: 'it1', name: 'Animali IT', category: 'Prova', modes: ['tact'], items: ['cane', 'gatto', 'pesce', 'uccello'].map((l, i) => ({ label: l, url: img(l, i + 1) })), date: new Date().toISOString() };
      await DB.saveSet(s); state.savedSets.push(s);
      state.savedSets.push({ id: 'it2', name: 'Frutta IT', category: 'Prova', modes: ['tact', 'ran'], items: ['mela', 'pera'].map((l, i) => ({ label: l, url: img(l, i + 6) })) });
      state.savedSets.push({ id: 'it3', name: 'Solo RAN', category: 'Prova', modes: ['ran'], items: [{ label: 'x', url: img('x', 1) }] });
      state.patients.push({ id: 'p-it', name: 'Intensive I.', history: [] });
    });
    ok(await p.evaluate(() => getModeLabel('intensive_tact') + '|' + MODES_CONFIG.intensive_tact + '|' + TiceHome.strumenti.etichettaModo('intensive_tact')) === 'Intensive tact|Intensive tact|Intensive tact', 'nomi leggibili: «Intensive tact» (menu, elenchi, cartella)');
    ok(await p.evaluate(() => [...document.getElementById('mode-select').options].some((o) => o.text.trim() === 'Intensive tact')) && await p.evaluate(() => document.getElementById('mode-dropdown-panel').innerText.includes('Intensive tact')), 'menu dei giochi: c\'è «Intensive tact»');
    ok(await p.evaluate(() => { const l = getActivityLayout(); return l.groups[0].modes.indexOf('intensive_tact') === l.groups[0].modes.indexOf('tact') + 1; }), 'menu dei giochi: sta subito dopo «TACT»');
    await p.evaluate(() => { setGlobalPatient('p-it'); selectModeFromDropdown('intensive_tact'); }); await attesa(400);
    ok(await p.evaluate(() => { const n = _dropdownSets.map((s) => s.id); return n.includes('it1') && n.includes('it2') && !n.includes('it3'); }) && await p.evaluate(() => JSON.stringify(state.savedSets.find((s) => s.id === 'it1').modes)) === '["tact"]', 'i set con il tact hanno l\'intensive tact senza risalvarli (e quello solo RAN no)');
    ok(await p.evaluate(() => TiceModalita.modalitaDiModo('intensive_tact')) === 'tact' && await p.evaluate(() => VIZ_CONSTRUCTS.find((c) => c.key === 'denominazione').modes.intensive_tact) === 1, 'costrutto Denominazione e modalità Tact del centro includono l\'intensive tact');
    await p.evaluate(() => { try { localStorage.removeItem('it_ripresenta'); } catch (e) { /* niente */ } loadSelectedSet('it1'); }); await attesa(600);
    const it = () => p.evaluate(() => { const A = state._intTact; const c = state.session; return A ? { coda: A.S.coda.length, giro: A.S.giro, v: c.correct, p: c.prompts, e: c.echoNo || 0, x: c.incorrect, tot: c.total, label: (document.querySelector('.tact-title') || {}).innerText || '', fine: !!document.querySelector('.it-fine') } : null; });
    let a = await it();
    ok(a && a.coda === 4 && a.tot === 0 && await p.locator('.it-tasti .it-tasto').count() === 4 && await p.evaluate(() => document.getElementById('scoring-controls').classList.contains('hidden')), 'intensive tact: quattro tasti nel gioco (✓ E+ E- ✗) al posto dei due di sempre');
    ok((await p.locator('.it-tasto').allTextContents()).map((t) => t.replace(/\s+/g, '')).join('|') === '✓Autonoma1|E+Ecoica2|E-Ecoerrata3|✗Errata4', 'intensive tact: le etichette dei tasti e i numeri delle scorciatoie (' + (await p.locator('.it-tasto').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim()).join('|') + ')');
    ok(await p.evaluate(() => getComputedStyle(document.getElementById('session-type-toggle').closest('.select-wrapper')).display) === 'none', 'intensive tact: il selettore «Tipo» (indipendente / time delay) non serve e si nasconde');
    ok(await p.evaluate(() => [...document.querySelectorAll('.it-tasto')].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 70 && r.width >= 60 && r.left >= 0 && r.right <= innerWidth; })), 'intensive tact: tasti grandi e dentro lo schermo');
    await foto('intensive-tact-chiaro');
    // ✗ (tocco sul tasto), poi 3 = E-, 2 = E+, 1 = ✓
    const l1 = a.label;
    await p.click('.it-tasto.x'); await attesa(600); a = await it();
    ok(a.x === 1 && a.tot === 1 && a.coda === 4 && a.label !== l1, 'intensive tact: ✗ segna, lo stimolo torna a fine giro e passa il successivo (' + l1 + ' → ' + a.label + ')');
    await p.keyboard.press('3'); await attesa(500); await p.keyboard.press('2'); await attesa(500); await p.keyboard.press('1'); await attesa(500); a = await it();
    ok(a.v === 1 && a.p === 1 && a.e === 1 && a.x === 1 && a.tot === 4 && a.coda === 3, 'intensive tact, tastiera: 3 = E-, 2 = E+, 1 = ✓ (✓1 E+1 E-1 ✗1; restano 3 da fare)');
    ok(/E- 1/.test(await p.locator('.it-conta').innerText()) && /E\+ 1/.test(await p.locator('.it-conta').innerText()) && /prova 5/.test(await p.locator('.it-bar').innerText()), 'intensive tact: il contatore mostra i quattro dati e il numero di prova');
    // doppio tocco subito dopo la risposta: una sola
    await p.evaluate(() => { recordResponse(true); recordResponse(false); }); await attesa(600); a = await it();
    ok(a.tot === 5 && a.v === 2, 'intensive tact: più tocchi sullo stesso stimolo contano una volta sola');
    // annulla: l'ultima risposta torna a schermo
    await p.keyboard.press('Control+z'); await attesa(300); a = await it();
    ok(a.tot === 4 && a.v === 1 && a.coda === 3 && a.e === 1, 'intensive tact: Ctrl+Z annulla l\'ultima risposta (E- resta)');
    // non attivo mentre si scrive (campo nome sessione)
    await p.evaluate(() => { const i = document.getElementById('session-name-input'); i.focus(); }); await p.keyboard.type('13x'); await attesa(300);
    ok((await it()).tot === 4 && await p.evaluate(() => document.getElementById('session-name-input').value) === '13x', 'intensive tact: scrivendo nel campo del nome i tasti 1 3 x non segnano (staScrivendo)');
    await p.evaluate(() => { document.getElementById('session-name-input').value = ''; document.getElementById('session-name-input').blur(); });
    // si finisce: tutti autonomi; lettere v / p / e / x come scorciatoie alternative
    await p.keyboard.press('v'); await attesa(500); await p.keyboard.press('x'); await attesa(500); await p.keyboard.press('p'); await attesa(500); await p.keyboard.press('e'); await attesa(500);
    a = await it();
    ok(a.tot === 8 && a.v === 2 && a.p === 2 && a.e === 2 && a.x === 2, 'intensive tact, tastiera: v, x, p, e = ✓, ✗, E+, E- (' + JSON.stringify([a.v, a.p, a.e, a.x]) + ')');
    for (let i = 0; i < 12 && !(await it()).fine; i++) { await p.keyboard.press('1'); await attesa(450); }
    a = await it();
    ok(a.fine && a.coda === 0 && /Tutti gli stimoli sono autonomi/.test(await p.locator('.it-fine').innerText()) && a.p === 2 && a.e === 2 && a.x === 2, 'intensive tact: a fine giro (tutti autonomi) lo dice e offre «Altro giro»');
    await foto('intensive-tact-fine');
    const nIt0 = await p.evaluate(() => state.patients.find((x) => x.id === 'p-it').history.length);
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1200);
    const sIt = await p.evaluate((n) => { const l = state.patients.find((x) => x.id === 'p-it').history; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(l[l.length - 1])) }; }, nIt0);
    const q = sIt.s;
    ok(sIt.nuove === 1 && q.mode === 'intensive_tact' && q.setId === 'it1' && q.rawV === q.correct && q.rawP === 2 && q.rawE === 2 && q.rawX === 2 && q.total === q.rawV + 6 && q.percentage === Math.round(100 * q.rawV / q.total) && q.risposte === 'ecoico' && q.sessionType === 'independent', 'intensive tact: seduta salvata con rawV/rawP (E+)/rawE (E-)/rawX, percentuale = ✓/prove e marcatore ecoico (' + [q.rawV, q.rawP, q.rawE, q.rawX, q.total, q.percentage + '%'].join('/') + ')');
    ok(q.sequenza.length === q.total && /^[VPEX]+$/.test(q.sequenza) && (q.sequenza.match(/E/g) || []).length === 2 && q.itemDetails.length === 4 && q.itemDetails.every((d) => d.risposte && d.risposte.endsWith('V') && d.prove === d.risposte.length) && !q.setBreakdown && !q.timeDelaySeconds, 'intensive tact: sequenza e dettaglio per stimolo con tutte le risposte (E- compreso); nessun dettaglio per set con un set solo (' + q.sequenza + ')');
    // cartella: E+ ed E- separati, anche nel dettaglio della seduta
    await p.evaluate(() => TiceHome.vai('cartella', 'p-it')); await attesa(700);
    ok(new RegExp('✓ ' + q.rawV + ' · E\\+ 2 · E- 2 · ✗ 2').test(await p.locator('.cr-corpo').innerText()) && await p.locator('.cr-barra i.E').count() >= 1, 'cartella: la seduta di intensive tact mostra ✓, E+ ed E- separati e il segmento E- nella barretta');
    await p.locator('.cr-sed').first().click(); await attesa(400);
    const sch = await p.locator('.tice-foglio').innerText();
    ok(/Gioco\s+Intensive tact/.test(sch) && /E- 2/.test(sch) && /E\+ 2/.test(sch) && /Stimoli/.test(sch) && await p.locator('.tice-foglio .sequenza i.E').count() === 2, 'cartella: la scheda dice «Gioco: Intensive tact», E+ 2 · E- 2, gli stimoli e la sequenza con gli E-');
    await p.locator('.tice-foglio details.gioco-set summary').first().click().catch(() => {}); await attesa(150);
    ok(await p.locator('.tice-foglio .gioco-chip').count() === 4 && (await p.locator('.tice-foglio .gioco-chip .gioco-r').allTextContents()).some((t) => /E-/.test(t)), 'cartella: ogni stimolo mostra la sequenza delle sue risposte (✗ E- ✓…)');
    await foto('intensive-tact-cartella');
    await p.keyboard.press('Escape'); await attesa(200);
    await p.evaluate(() => TiceHome.chiudi());
    // grafici: E+ (non «prompt») e strato E-
    await p.evaluate(() => { state._vizView = 'independence'; TiceHome.vai('grafici', 'p-it'); }); await attesa(800);
    ok(await p.evaluate(() => { const d = _vizApi.vizDailyData(state.patients.find((x) => x.id === 'p-it')); return d.length === 1 && d[0].p === 2 && d[0].e === 2 && d[0].x === 2 && d[0].eco === true; }) && /E\+ \(ecoica\)/.test(await p.locator('#tice').innerText()), 'grafici: i dati giornalieri hanno E+ ed E- e la legenda dice «E+ (ecoica)»');
    await p.evaluate(() => TiceHome.chiudi());

    // senza riproporre: una passata, anche una seduta senza E- è ecoica (E+, non P)
    await p.evaluate(() => { setGlobalPatient('p-it'); selectModeFromDropdown('intensive_tact'); loadSelectedSet('it1'); }); await attesa(500);
    await p.click('.it-opz'); await attesa(200);
    ok(await p.evaluate(() => state._intTact.S.ripresenta === false && localStorage.getItem('it_ripresenta') === '0') && await p.locator('.it-opz[aria-checked="false"]').count() === 1, 'intensive tact: l\'opzione «Ripresenta i non autonomi» si spegne e si ricorda');
    for (const r of [true, 'prompt', false, true]) { await p.evaluate((x) => recordResponse(x), r); await attesa(500); }
    a = await it();
    ok(a.fine && a.tot === 4 && a.coda === 0 && /Giro completato/.test(await p.locator('.it-fine').innerText()), 'intensive tact, senza riproposizione: una sola passata e «Giro completato»');
    await p.click('.it-fine .btn'); await attesa(300); a = await it();
    ok(a.giro === 2 && a.coda === 4 && !a.fine && a.tot === 4, 'intensive tact: «Altro giro» riparte con tutti gli stimoli e tiene il punteggio');
    await p.keyboard.press('Control+z'); await attesa(300); a = await it();
    ok(a.giro === 1 && a.tot === 3 && a.coda === 1 && !a.fine, 'intensive tact: Ctrl+Z dopo «Altro giro» torna al giro prima, all\'ultimo stimolo');
    await p.evaluate(() => recordResponse(true)); await attesa(500);
    const nIt1 = await p.evaluate(() => state.patients.find((x) => x.id === 'p-it').history.length);
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1200);
    const s2 = await p.evaluate((n) => { const l = state.patients.find((x) => x.id === 'p-it').history; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(l[l.length - 1])) }; }, nIt1);
    ok(s2.nuove === 1 && s2.s.rawE === undefined && s2.s.rawP >= 1 && s2.s.risposte === 'ecoico' && s2.s.mode === 'intensive_tact', 'intensive tact: senza E- non c\'è rawE ma resta ecoica (marcatore)');
    await p.evaluate(() => TiceHome.vai('cartella', 'p-it')); await attesa(700);
    ok(await p.locator('.cr-sed .cr-eco').count() === 2 && /E\+ 1 · E- 0/.test(await p.locator('.cr-sed .cr-eco').first().innerText() + await p.locator('.cr-sed .cr-eco').nth(1).innerText()), 'cartella: anche la seduta senza E- è mostrata con E+ (e E- 0), non come P');
    await p.evaluate(() => TiceHome.chiudi());
    await p.evaluate(() => { try { localStorage.removeItem('it_ripresenta'); } catch (e) { /* niente */ } });

    // più set insieme
    await p.evaluate(() => { setGlobalPatient('p-it'); selectModeFromDropdown('intensive_tact'); loadSetsTogether(['it1', 'it2']); }); await attesa(600);
    ok(await p.evaluate(() => (state.mergedSets || []).length === 2 && state._intTact.S.n === 6), 'intensive tact, più set insieme: gli stimoli dei due set stanno in un solo giro (6)');
    for (const r of [false, 'echo_no', true, 'prompt', true, true]) { await p.evaluate((x) => recordResponse(x), r); await attesa(450); }
    const nIt2 = await p.evaluate(() => state.patients.find((x) => x.id === 'p-it').history.length);
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1200);
    const s3 = await p.evaluate((n) => { const l = state.patients.find((x) => x.id === 'p-it').history; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(l[l.length - 1])) }; }, nIt2);
    const b3 = s3.s.setBreakdown || [];
    ok(s3.nuove === 1 && s3.s.setId === 'multi_it1_it2' && s3.s.total === 6 && s3.s.rawE === 1 && b3.length === 2 && b3.reduce((x, y) => x + y.total, 0) === 6 && b3.reduce((x, y) => x + y.correct, 0) === s3.s.correct && b3.reduce((x, y) => x + (y.echoNo || 0), 0) === 1 && b3.reduce((x, y) => x + y.prompts, 0) === 1, 'intensive tact, più set: una seduta, totale unico e dettaglio per set con E+ ed E- (' + b3.map((b) => b.setName + ' ' + b.correct + '/' + b.total).join(', ') + ')');
    ok(s3.s.itemDetails.length === 6 && s3.s.itemDetails.every((d) => d.setId && d.setName && d.risposte), 'intensive tact, più set: il dettaglio per stimolo porta il set e le risposte');

    // gioco avviato direttamente da un bambino del Centro → seduta di oggi con i quattro tasti
    const pidIT = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').id);
    await p.evaluate((pid) => { TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + pid); }, pidIT);
    const nB2 = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').history.length);
    await p.evaluate(() => { setGlobalPatient(state.patients.find((x) => x.name === 'Prova B.').id); selectModeFromDropdown('intensive_tact'); loadSelectedSet('it1'); }); await attesa(500);
    for (const r of [false, 'echo_no', true, true, 'prompt', true]) { await p.evaluate((x) => recordResponse(x), r); await attesa(450); }
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1500);
    const dir2 = await p.evaluate((n) => { const l = state.patients.find((x) => x.name === 'Prova B.'); const b = JSON.parse(localStorage.getItem('tice_bozza_' + l.id) || 'null'); const v = b && Object.values(b.voci)[0]; return { storico: l.history.length - n, temp: b ? b.temp.map((t) => ({ nome: t.nome, risposte: t.risposte })) : null, v: v ? [v.v, v.p, v.e || 0, v.x, v.sequenza, v.gioco && v.gioco.mode] : null }; }, nB2);
    ok(dir2.storico === 0 && dir2.temp && dir2.temp.length === 1 && /Intensive tact – Animali IT/.test(dir2.temp[0].nome) && dir2.temp[0].risposte === 'ecoico' && dir2.v[2] === 1 && dir2.v[5] === 'intensive_tact' && dir2.v[4].length === dir2.v[0] + dir2.v[1] + dir2.v[2] + dir2.v[3], 'intensive tact avviato direttamente: va nella seduta di oggi come una tantum echo to tact, con E- e sequenza (' + JSON.stringify(dir2.v) + ')');
    await p.evaluate((pid) => { const b = TiceHome.strumenti.bozza(pid); TiceHome.strumenti.T.aperte[b.temp[0].id] = true; TiceHome.apri(); TiceHome.vai('seduta', pid); }, pidIT); await attesa(600);
    ok(await p.locator('.att-eco .tasti.eco4 .tasto').count() === 4 && /E\+ \d · E- 1/.test(await p.locator('.riepilogo-eco').first().innerText()) && await p.locator('.att-eco .sequenza i.E').count() === 1, 'seduta di oggi: l\'attività del gioco ha i quattro tasti dell\'echo to tact, il riepilogo con E- e la sequenza');
    await foto('intensive-tact-in-seduta');
    await p.click('[data-a="termina"]'); await attesa(400);
    await p.fill('.tice-foglio [name=operatore]', 'Prova'); await salvaFoglio(); await attesa(600);
    while (await p.locator('.tice-foglio').count()) { await p.keyboard.press('Escape'); await attesa(200); }
    const sB = await p.evaluate((n) => { const l = state.patients.find((x) => x.name === 'Prova B.').history.slice(n).filter((x) => x.mode === 'intensive_tact'); return { nuove: l.length, s: JSON.parse(JSON.stringify(l[l.length - 1] || {})) }; }, nB2);
    ok(sB.nuove === 1 && sB.s.mode === 'intensive_tact' && sB.s.fonte === 'app-gioco' && sB.s.rawE === 1 && sB.s.risposte === 'ecoico' && sB.s.total === sB.s.rawV + sB.s.rawP + sB.s.rawE + sB.s.rawX && sB.s.itemDetails.length === 4 && sB.s.sequenza.length === sB.s.total, 'seduta chiusa: la voce una tantum è echo to tact (rawE, marcatore, dettaglio per stimolo e sequenza) ' + JSON.stringify([sB.nuove, sB.s.mode, sB.s.fonte, sB.s.rawE, sB.s.risposte, sB.s.total, sB.s.itemDetails && sB.s.itemDetails.length, sB.s.sequenza]));
    await p.evaluate((pid) => TiceHome.vai('cartella', pid), pidIT); await attesa(700);
    ok(/E\+ \d · E- 1/.test(await p.locator('.cr-corpo').innerText()), 'cartella: la seduta di oggi dell\'intensive tact mostra E+ ed E-');
    await p.evaluate(() => TiceHome.chiudi());

    // da un target collegato con «Somministra con l'app»: va nel target come gli altri giochi
    const idAttIT = await p.evaluate(() => { const pz = state.patients.find((x) => x.name === 'Prova B.'); const a = TiceProgramma.nuovaAttivita(pz, { nome: 'Tact intensivo', mode: 'intensive_tact' }); TiceProgramma.aggiungiTarget(a, { testo: 'Animali IT', setId: 'it1', mode: 'intensive_tact' }, false); TiceHome.strumenti.salvaPaziente(pz); return a.id; });
    const nB3 = await p.evaluate(() => state.patients.find((x) => x.name === 'Prova B.').history.length);
    await p.evaluate((id) => { const pz = state.patients.find((x) => x.name === 'Prova B.'), at = pz.programma.attivita.find((y) => y.id === id); TiceHome.strumenti.lancia(pz, at, at.target[0]); }, idAttIT); await attesa(600);
    ok(await p.evaluate(() => document.getElementById('mode-select').value === 'intensive_tact' && !!state._intTact && !!document.querySelector('.it-tasti')), 'Centro: «Somministra con l\'app» apre l\'intensive tact');
    for (const r of [true, 'echo_no', true, true, true]) { await p.evaluate((x) => recordResponse(x), r); await attesa(450); }
    for (let i = 0; i < 6 && !(await it()).fine; i++) { await p.evaluate(() => recordResponse(true)); await attesa(450); }
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1500);
    const sT = await p.evaluate((n) => { const l = state.patients.find((x) => x.name === 'Prova B.').history; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(l[l.length - 1])) }; }, nB3);
    ok(sT.nuove === 1 && sT.s.mode === 'intensive_tact' && sT.s.attivitaId === idAttIT && sT.s.fonte === 'app-gioco' && sT.s.rawE === 1 && sT.s.risposte === 'ecoico', 'Centro: la seduta dell\'intensive tact entra nel target collegato (attività, target, E-)');
    await p.evaluate((id) => { const pz = state.patients.find((x) => x.name === 'Prova B.'); TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + pz.id); }, idAttIT);

    // telefono e tablet, chiaro e scuro
    for (const [nome, w, hh] of [['telefono', 390, 844], ['tablet', 820, 1180]]) {
      await p.setViewportSize({ width: w, height: hh }); await attesa(300);
      await p.evaluate(() => { try { TiceHome.chiudi(); } catch (e) { /* già chiusa */ } setGlobalPatient('p-it'); selectModeFromDropdown('intensive_tact'); loadSelectedSet('it1'); }); await attesa(600);
      await p.keyboard.press('3'); await attesa(500); await p.keyboard.press('2'); await attesa(500);
      const m = await p.evaluate(() => { const st = document.getElementById('game-stage').getBoundingClientRect(); const bt = [...document.querySelectorAll('.it-tasto')].map((e) => e.getBoundingClientRect()); const img = document.querySelector('.tact-card-lg img').getBoundingClientRect(); const pila = [...document.querySelectorAll('.global-floating-controls button, .global-floating-controls input')].filter((e) => { const c = getComputedStyle(e); return e.getClientRects().length && c.visibility !== 'hidden' && c.pointerEvents !== 'none' && +c.opacity > 0.1 && e.closest('.fab-collapsed') === null; }).map((e) => e.getBoundingClientRect()); return { n: bt.length, minL: Math.min(...bt.map((r) => r.width)), minA: Math.min(...bt.map((r) => r.height)), dentro: bt.every((r) => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight), orizz: [...document.querySelectorAll('.it-wrap *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1), imgH: img.height, imgOk: img.height >= 90, sovrapp: bt.some((r) => pila.some((f) => !(r.right <= f.left || r.left >= f.right || r.bottom <= f.top || r.top >= f.bottom))), taglio: [...document.querySelectorAll('.it-tasto small')].some((s) => s.scrollWidth > s.clientWidth + 1) }; });
      ok(m.n === 4 && m.minL >= 60 && m.minA >= 70 && m.dentro && m.orizz && m.imgOk && !m.sovrapp && !m.taglio, nome + ': quattro tasti ≥ 60×70 px (' + Math.round(m.minL) + '×' + Math.round(m.minA) + '), dentro lo schermo, immagine alta ' + Math.round(m.imgH) + ' px, senza sovrapporsi ai pulsanti fluttuanti né tagliare il testo' + (m.n === 4 && m.minL >= 60 && m.minA >= 70 && m.dentro && m.orizz && m.imgOk && !m.sovrapp && !m.taglio ? '' : ' ' + JSON.stringify(m)));
      await foto('intensive-tact-' + nome + '-chiaro');
      await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'taccuino-scuro')); await attesa(300);
      ok(await p.evaluate(() => { const c = (k) => getComputedStyle(document.querySelector('.it-tasto.' + k)).backgroundColor; return new Set(['v', 'p', 'en', 'x'].map(c)).size === 4; }), nome + ', tema scuro: E- ha un colore proprio, diverso da ✓, E+ e ✗');
      await foto('intensive-tact-' + nome + '-scuro');
      await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'taccuino')); await attesa(200);
    }
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(300);
    // fine delle prove di gioco: nessuna partita aperta (chiudere la presa dati chiederebbe «Attività in corso…»)
    await p.evaluate(() => { state.session.active = false; document.querySelectorAll('.themed-dialog-overlay').forEach((e) => e.remove()); });
    await p.evaluate(() => { try { TiceHome.apri(); } catch (e) { /* aperta */ } }); await attesa(300);

    // ---- data della seduta: una seduta di un giorno passato, e il cambio di data a posteriori (js/tice-data.js) ----
    const nomeB = 'Prova B.';
    const giornoFa = (n) => p.evaluate((k) => { const d = new Date(); d.setDate(d.getDate() - k); return TiceProgramma.giorno(d.toISOString()); }, n);
    const gPass = await giornoFa(12), gPass2 = await giornoFa(20), gOggi = await giornoFa(0);
    const pulisciBozza = () => p.evaluate((nome) => { const l = state.patients.find((x) => x.name === nome); TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + l.id); }, nomeB);
    const scegliData = async (g, ora) => {
      await p.evaluate(() => { setTimeout(() => TiceHome.strumenti.azioni.data(), 0); }); await attesa(400);
      await p.fill('.tice-foglio [name=data]', g); await p.fill('.tice-foglio [name=ora]', ora || '');
      await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(400);
    };
    await pulisciBozza();
    await p.evaluate((nome) => TiceHome.vai('seduta', state.patients.find((x) => x.name === nome).id), nomeB); await attesa(500);
    await scegliData(gPass);
    // il giorno scelto non torna a oggi: né dopo il ridisegno, né dopo una ricarica (bozza ancora vuota)
    ok(await p.evaluate(() => TiceHome.strumenti.bozza(TiceHome.strumenti.T.pid).data) === gPass, 'seduta in un giorno passato: scelta la data, la bozza (ancora vuota) non torna a oggi');
    await p.evaluate(() => TiceHome.ridisegna()); await attesa(300);
    ok(await p.evaluate(() => TiceHome.strumenti.bozza(TiceHome.strumenti.T.pid).data) === gPass, 'seduta in un giorno passato: dopo un ridisegno resta quel giorno');
    ok(await p.evaluate(() => { const T = TiceHome.strumenti.T; const pid = T.pid; T.bozza = null; return TiceHome.strumenti.bozza(pid).data; }) === gPass, 'seduta in un giorno passato: dopo una ricarica (bozza riletta dal dispositivo) resta quel giorno');
    ok(/Stai registrando una seduta del/.test(await p.locator('.banda').first().innerText()) && await p.locator('.banda [data-a="data"]').count() === 1, 'seduta in un giorno passato: la fascia lo dice, con «Cambia»');
    await foto('seduta-passata');
    // si segna: una prova, un episodio del comportamento, un gioco in seduta (come il gioco avviato dalla seduta aperta)
    await p.evaluate((id) => {
      const X = TiceHome.strumenti, pz = state.patients.find((x) => x.id === X.T.pid), b = X.bozza(pz.id), c = TiceProgramma.targetCorrente(pz.programma.attivita.find((y) => y.id === id));
      b.voci[id] = { v: 2, p: 0, x: 1, sequenza: 'VVX', targetId: c ? c.target.id : null, sessionType: 'independent' };
      const cp = pz.comportamenti[0];
      b.comp = b.comp || {}; b.comp[cp.id] = { episodi: [{ id: 'ep_prova', t: new Date().toISOString() }], inCorso: null };   // un episodio segnato adesso, per un giorno passato
      X.salvaBozza(); TiceHome.ridisegna();
    }, att.id); await attesa(400);
    ok(await p.evaluate(() => { const b = TiceHome.strumenti.bozza(TiceHome.strumenti.T.pid); return b.data; }) === gPass && await p.evaluate(() => Object.values(TiceHome.strumenti.T.bozza.voci).some((v) => v.v + v.p + v.x > 0)), 'seduta in un giorno passato: le risposte entrano nella bozza di quel giorno');
    const nStor0 = await p.evaluate((nome) => state.patients.find((x) => x.name === nome).history.length, nomeB);
    await p.click('[data-a="termina"]'); await attesa(500);
    await p.fill('.tice-foglio [name=operatore]', 'Prova'); await p.fill('.tice-foglio [name=nota]', 'Nota a posteriori.');
    await salvaFoglio(); await attesa(500);
    while (await p.locator('.tice-foglio').count()) { await p.keyboard.press('Escape'); await attesa(200); }
    const dopoP = await p.evaluate(({ nome, n0 }) => {
      const l = state.patients.find((x) => x.name === nome), nuove = l.history.slice(n0);
      const g = (iso) => TiceProgramma.giorno(iso);
      const nota = (l.diario || []).find((x) => x.testo === 'Nota a posteriori.');
      return { n: nuove.length, giorni: [...new Set(nuove.map((s) => g(s.date)))], comp: nuove.filter((s) => s.mode === 'comportamento').map((s) => (s.dettaglio || []).map((e) => g(e.t))), nota: nota && { data: nota.data, il: g(nota.il) }, daily: (l.dailyNotes || {}), bozza: localStorage.getItem('tice_bozza_' + l.id), soloOggi: nuove.some((s) => g(s.date) === TiceProgramma.oggi()) };
    }, { nome: nomeB, n0: nStor0 });
    ok(dopoP.n >= 2 && dopoP.giorni.length === 1 && dopoP.giorni[0] === gPass && !dopoP.soloOggi, 'seduta in un giorno passato: tutte le voci salvate (attività e comportamenti) sono nel giorno scelto, nessuna in quello di oggi (' + dopoP.giorni.join(',') + ')');
    ok(dopoP.comp.length >= 1 && dopoP.comp.every((gg) => gg.length > 0 && gg.every((x) => x === gPass)), 'seduta in un giorno passato: anche gli episodi del comportamento sono in quel giorno');
    ok(dopoP.nota && dopoP.nota.data === gPass && dopoP.nota.il === gPass && /Nota a posteriori/.test(dopoP.daily[gPass] || '') && !/Nota a posteriori/.test(dopoP.daily[gOggi] || ''), 'seduta in un giorno passato: la nota di seduta e il testo del giorno (dailyNotes) sono in quel giorno');
    ok(dopoP.bozza === null, 'seduta in un giorno passato: salvata la seduta la bozza sparisce e si riparte da oggi');
    ok(await p.evaluate(() => TiceHome.strumenti.bozza(TiceHome.strumenti.T.pid).data) === gOggi, 'seduta in un giorno passato: la seduta dopo riparte da oggi');

    // gioco avviato direttamente mentre c'è una seduta aperta per un altro giorno: resta nella cartella (con la data di oggi), non va nella seduta di oggi
    await p.evaluate(() => { try { closePatients(); } catch (e) { /* già chiusa */ } });
    await pulisciBozza();
    await p.evaluate((nome) => TiceHome.vai('seduta', state.patients.find((x) => x.name === nome).id), nomeB); await attesa(400);
    await scegliData(gPass2, '09:30');
    ok(await p.evaluate(() => TiceHome.strumenti.bozza(TiceHome.strumenti.T.pid).ora) === '09:30', 'seduta in un giorno passato: si può scegliere anche l\'ora');
    const nStorG = await p.evaluate((nome) => state.patients.find((x) => x.name === nome).history.length, nomeB);
    await gioca(idB, 'tact', ['gs1'], [true, false, true]); await salvaGioco();
    const gD = await p.evaluate(({ nome, n0 }) => { const l = state.patients.find((x) => x.name === nome); const b = JSON.parse(localStorage.getItem('tice_bozza_' + l.id) || 'null'); return { nuove: l.history.length - n0, data: b && b.data, temp: b ? b.temp.length : -1, g: TiceProgramma.giorno(l.history[l.history.length - 1].date) }; }, { nome: nomeB, n0: nStorG });
    ok(gD.nuove === 1 && gD.temp === 0 && gD.data === gPass2 && gD.g === gOggi, 'gioco diretto con una seduta aperta per un altro giorno: resta nella cartella di oggi, la bozza di quel giorno non cambia');
    ok(/Gioco salvato nella cartella di oggi/.test(await p.locator('.tice-avviso').first().innerText().catch(() => '')), 'gioco diretto con una seduta aperta per un altro giorno: un avviso lo dice');
    // il gioco lanciato dalla seduta di quel giorno va in quel giorno
    await p.evaluate(() => { try { TiceHome.apri(); } catch (e) { /* aperta */ } }); await attesa(400);
    await p.evaluate(({ id, tid, nome }) => {
      const pz = state.patients.find((x) => x.name === nome), a = pz.programma.attivita.find((y) => y.id === id), t = a.target.find((y) => y.id === tid) || P_t(a);
      function P_t(x) { return (TiceProgramma.targetCorrente(x) || {}).target; }
      TiceHome.strumenti.lancia(pz, a, t);
    }, { id: att.id, tid: tIns.id, nome: nomeB }); await attesa(400);
    await p.evaluate(() => { state.session.playItems.forEach((it, i) => { state.tactIndex = i; recordResponse(true); }); });
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1500);
    const gL = await p.evaluate((nome) => { const l = state.patients.find((x) => x.name === nome); const s = l.history[l.history.length - 1]; return { fonte: s.fonte, g: TiceProgramma.giorno(s.date), date: s.date }; }, nomeB);
    ok(gL.fonte === 'app-gioco' && gL.g === gPass2 && gL.date === gPass2 + 'T09:30:00', 'gioco lanciato dalla seduta di un giorno passato: il risultato va in quel giorno, all\'ora scelta (' + gL.date + ')');
    await pulisciBozza();
    await p.evaluate(() => { try { TiceHome.apri(); } catch (e) { /* aperta */ } }); await attesa(300);

    // ---- cambiare la data a posteriori, dalla cartella ----
    const stato = (nome) => p.evaluate((nm) => { const l = state.patients.find((x) => x.name === nm); const g = (iso) => TiceProgramma.giorno(iso); const per = {}; l.history.forEach((s) => { per[g(s.date)] = (per[g(s.date)] || 0) + 1; }); return { per, n: l.history.length, note: (l.diario || []).map((x) => x.data + ':' + x.testo), daily: Object.keys(l.dailyNotes || {}) }; }, nome);
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(200);
    await p.evaluate((nome) => TiceHome.vai('cartella', state.patients.find((x) => x.name === nome).id), nomeB); await attesa(600);
    await p.click('[data-a="cartella-tab"][data-tab="giornate"]'); await attesa(300);
    const st0 = await stato(nomeB);
    // una voce: dal dettaglio della seduta
    const riga = p.locator(`.cr-giorno:has(.cr-giorno-titolo:has-text("${(await p.evaluate((g) => new Date(g + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }), gPass))}")) .cr-sed`).first();
    await riga.click(); await attesa(400);
    ok(await p.locator('.tice-foglio [data-foglio="data"]').count() === 1 && /Cambia data e ora/.test(await p.locator('.tice-foglio').innerText()), 'cartella: il dettaglio della seduta ha «Cambia data e ora»');
    await foto('dettaglio-seduta');
    await p.locator('.tice-foglio [data-foglio="data"]').click(); await attesa(400);
    const gNuova = await giornoFa(30);
    await p.fill('.tice-foglio [name=data]', gNuova); await p.fill('.tice-foglio [name=ora]', '16:45');
    await foto('cambia-data-voce');
    await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(400);
    ok(/Spostare questa voce\?/.test(await p.locator('.tice-foglio').innerText()), 'cartella: il cambio data di una voce chiede conferma');
    await p.locator('.tice-foglio [data-foglio="si"]').click(); await attesa(600);
    const st1 = await stato(nomeB);
    ok(st1.n === st0.n && st1.per[gNuova] === 1 && st1.per[gPass] === st0.per[gPass] - 1, 'cartella: la voce passa alla data scelta, le altre della giornata restano');
    ok(await p.evaluate(({ nome, g }) => { const l = state.patients.find((x) => x.name === nome); const s = l.history.find((x) => TiceProgramma.giorno(x.date) === g); return s.date === g + 'T16:45:00' && s.correzioni.length === 1 && s.correzioni[0].campo === 'data' && !!s.id; }, { nome: nomeB, g: gNuova }), 'cartella: la voce ha la nuova ora e la correzione registrata');
    // annulla (dall'avviso)
    await p.locator('.tice-avviso.con-azione button').click(); await attesa(500);
    const st2 = await stato(nomeB);
    ok(!st2.per[gNuova] && st2.per[gPass] === st0.per[gPass], 'cartella: «Annulla» nell\'avviso riporta la voce com\'era');
    // una giornata, data di arrivo vuota
    const gVuota = await giornoFa(40);
    const contaPass = st0.per[gPass];
    await p.locator(`[data-a="cartella-giorno-data"][data-g="${gPass}"]`).click(); await attesa(400);
    ok(/Cambia data della giornata/.test(await p.locator('.tice-foglio').innerText()), 'cartella: «Cambia data della giornata» dalla giornata');
    await foto('cambia-data-giornata');
    await p.fill('.tice-foglio [name=data]', gVuota); await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(400);
    ok(/Spostare la giornata\?/.test(await p.locator('.tice-foglio').innerText()), 'cartella: spostare una giornata chiede conferma');
    await p.locator('.tice-foglio [data-foglio="si"]').click(); await attesa(600);
    const st3 = await stato(nomeB);
    ok(st3.n === st0.n && !st3.per[gPass] && st3.per[gVuota] >= contaPass && st3.note.some((x) => x.startsWith(gVuota + ':Nota a posteriori.')) && st3.daily.includes(gVuota) && !st3.daily.includes(gPass), 'cartella: la giornata si sposta intera (voci, nota di seduta, testo del giorno), nessuna voce persa');
    // una giornata, data di arrivo con già dei dati: si chiede se unire, e non si perde niente
    await p.locator(`[data-a="cartella-giorno-data"][data-g="${gVuota}"]`).click(); await attesa(400);
    await p.fill('.tice-foglio [name=data]', gOggi); await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(400);
    const testoUnisci = await p.locator('.tice-foglio').innerText();
    ok(/Unire alle voci del/.test(testoUnisci) && /Unisci/.test(testoUnisci), 'cartella: se nella data di arrivo ci sono già dati, chiede se unire');
    await foto('unisci-giornata');
    await p.locator('.tice-foglio [data-foglio="chiudi"]').click(); await attesa(400);
    const st4 = await stato(nomeB);
    ok(st4.per[gVuota] === st3.per[gVuota] && st4.n === st3.n, 'cartella: rifiutando di unire non cambia niente');
    await p.locator(`[data-a="cartella-giorno-data"][data-g="${gVuota}"]`).click(); await attesa(400);
    await p.fill('.tice-foglio [name=data]', gOggi); await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(400);
    await p.locator('.tice-foglio [data-foglio="si"]').click(); await attesa(600);
    const st5 = await stato(nomeB);
    ok(st5.n === st0.n && !st5.per[gVuota] && st5.per[gOggi] === (st4.per[gOggi] || 0) + st4.per[gVuota] && st5.note.some((x) => x.startsWith(gOggi + ':Nota a posteriori.')), 'cartella: unite le due giornate, tutte le voci (e le note) stanno nella data di arrivo');
    // telefono: il tasto sta nella testata del giorno e i fogli entrano nello schermo
    await p.setViewportSize({ width: 390, height: 844 }); await attesa(400);
    ok(await p.evaluate(() => { const m = document.querySelector('.cartella-main'); const b = document.querySelector('.cr-giorno-data'); return !!b && b.getBoundingClientRect().right <= innerWidth && m.scrollWidth <= m.clientWidth + 1; }), 'cartella, telefono: il tasto «Cambia data della giornata» entra nello schermo');
    await p.locator('.cr-giorno-data').first().click(); await attesa(400);
    ok(await p.evaluate(() => { const f = document.querySelector('.tice-foglio'); let fuori = 0; f.querySelectorAll('*').forEach((e) => { if (e.getBoundingClientRect().right > innerWidth + 1) fuori++; }); return fuori === 0; }), 'cartella, telefono: il foglio per cambiare data non esce dallo schermo');
    await foto('cambia-data-telefono');
    await p.keyboard.press('Escape'); await attesa(300);
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(300);
    // ---- collegare attività e target ai set: nel modulo, subito dopo, e a posteriori su attività con sedute ----
    await p.evaluate(() => { const img = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'; ['Frutta 1', 'Frutta 2', 'Frutta 3'].forEach((nome, i) => { if (!state.savedSets.some((x) => x.id === 'cx' + (i + 1))) state.savedSets.push({ id: 'cx' + (i + 1), name: nome, category: 'Frutta', cat: 'Frutta', modes: ['tact'], items: ['mela', 'pera'].map((label) => ({ label, url: img })) }); }); TiceHome.vai('bambini'); }); await attesa(400);
    for (let k = 0; k < 3; k++) { await p.keyboard.press('Escape'); await attesa(150); }
    await p.evaluate(() => { document.querySelectorAll('.tice-foglio-sfondo').forEach((x) => x.remove()); TiceHome.vai('bambini'); }); await attesa(400);
    await p.click('[data-a="nuovo-bambino"]', { timeout: 5000 }); await attesa(300);
    await p.fill('.tice-foglio [name=nome]', 'Collega C.'); await salvaFoglio();
    await p.click('[data-a="nuova-att"]'); await attesa(400);
    await p.fill('.tice-foglio [name=nome]', 'Tact frutta');
    ok(await p.locator('.tice-foglio [data-ma-gioco] [name=g_modo]').isVisible(), 'nuova attività: il riquadro «Gioco» si vede senza aprire nulla');
    await p.fill('.tice-foglio [name=num_a]', '3');
    await p.selectOption('.tice-foglio [name=g_modo]', 'tact');
    await p.check('.tice-foglio [name=g_collega]');
    await foto('modulo-gioco');
    await salvaFoglio(); await attesa(300);
    ok(await p.locator('.tice-foglio.abbina-set, .tice-foglio .abbina-set').count() > 0, 'nuova attività: subito dopo il salvataggio si apre «Collega i target ai set»');
    if (process.env.TICE_DEBUG) console.log('   sugg', await p.locator('.abbina-set .ab-sugg').count(), JSON.stringify(await p.evaluate(() => TiceHome.strumenti.setArchivio().map((x) => x.name + '|' + (x.cat || x.category)))));
    ok(await p.locator('.abbina-set .ab-sugg').count() === 3, 'abbinamento: un suggerimento per ogni «Set N» (da confermare)');
    ok(await p.evaluate(() => state.patients.find((x) => x.name === 'Collega C.').programma.attivita[0].target.every((t) => !t.setId)), 'abbinamento: i suggerimenti non si applicano da soli');
    await foto('abbina-set');
    await p.click('.abbina-set [data-ab-tutti]'); await attesa(200);
    await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(500);
    const collC = await p.evaluate(() => { const a = state.patients.find((x) => x.name === 'Collega C.').programma.attivita[0]; return { mode: a.mode, t: a.target.map((t) => t.testo + ':' + t.setId + ':' + t.mode).join() }; });
    ok(collC.mode === 'tact' && collC.t === 'Set 1:cx1:tact,Set 2:cx2:tact,Set 3:cx3:tact', 'abbinamento: ogni «Set N» legato al suo set, i nomi dei target restano quelli scritti');
    ok(/gioca con: Frutta 1/.test(await p.locator('.scheda[data-prog]').first().innerText()), 'programma: accanto al target compare il set collegato');
    // a posteriori: un target già con sedute, scollegato e ricollegato dal menu, senza perdere lo storico
    const ids = await p.evaluate(async () => { const pz = state.patients.find((x) => x.name === 'Collega C.'), a = pz.programma.attivita[0], t = a.target[2];
      TiceProgramma.scollegaSet(pz, a, t);
      pz.history = (pz.history || []).concat([TiceProgramma.seduta(a, t, { v: 4, x: 1 }, new Date(Date.now() - 86400000).toISOString()), { id: 'imp_c', date: new Date(Date.now() - 2 * 86400000).toISOString(), mode: 'quaderno', setName: 'Tact frutta · Set 3', correct: 2, total: 4, percentage: 50 }]);
      await DB.savePatient(pz); TiceHome.ridisegna(); return { a: a.id, t: t.id }; }); await attesa(500);
    await p.click(`[data-a="menu-target"][data-id="${ids.a}"][data-t="${ids.t}"]`); await attesa(300);
    ok(/Collega a un gioco/.test(await p.locator('.tice-foglio').innerText()), 'menu del target senza set: «Collega a un gioco»');
    await p.click('.tice-foglio [data-foglio="collega"]'); await attesa(300);
    ok(await p.locator('.tice-foglio [data-foglio="set"]').count() === 1 && await p.locator('.tice-foglio [data-foglio="libero"]').count() === 1, '«Collega a un gioco» offre i giochi con set e quelli senza set');
    await p.click('.tice-foglio [data-foglio="set"]'); await attesa(300);
    await p.check('.tice-foglio input[name=s][value=cx3]'); await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(500);
    const dopoC = await p.evaluate((i) => { const pz = state.patients.find((x) => x.name === 'Collega C.'), a = pz.programma.attivita[0], t = a.target.find((x) => x.id === i.t); return { set: t.setId, testo: t.testo, n: TiceProgramma.sedute(pz, a, t).length }; }, ids);
    ok(dopoC.set === 'cx3' && dopoC.testo === 'Set 3' && dopoC.n === 2, 'collegamento a posteriori: set e gioco impostati, nome invariato, le 2 sedute già registrate restano del target');
    await p.click(`[data-a="menu-target"][data-id="${ids.a}"][data-t="${ids.t}"]`); await attesa(300);
    await p.click('.tice-foglio [data-foglio="set"]'); await attesa(300);
    await p.click('.tice-foglio [data-foglio="scollega"]'); await attesa(500);
    ok(await p.evaluate((i) => { const pz = state.patients.find((x) => x.name === 'Collega C.'), a = pz.programma.attivita[0], t = a.target.find((x) => x.id === i.t); return !t.setId && TiceProgramma.sedute(pz, a, t).length === 2; }, ids), 'scollegare: il target resta con le sue sedute');
    // dal menu dell'attività e dal modulo «Modifica attività»
    await p.click(`[data-a="collega-set"][data-id="${ids.a}"]`); await attesa(400);
    ok(await p.locator('.abbina-set .ab-riga').count() === 3, 'menu dell\'attività: «Gioco e set» apre l\'abbinamento di tutti i target');
    await p.locator('.tice-foglio [data-foglio="chiudi"]').last().click(); await attesa(300);
    await p.click(`[data-a="mod-att"][data-id="${ids.a}"]`); await attesa(400);
    ok(await p.locator('.tice-foglio [data-g-collega]').isVisible() && await p.inputValue('.tice-foglio [name=g_modo]') === 'tact', 'modifica attività: gioco scelto e tasto «Collega i target ai set…»');
    await p.click('.tice-foglio [data-g-collega]'); await attesa(400);
    ok(await p.locator('.abbina-set .ab-riga').count() === 3, 'modifica attività: l\'abbinamento si apre senza chiudere il modulo');
    await p.setViewportSize({ width: 390, height: 844 }); await attesa(300);
    ok(await p.evaluate(() => { let fuori = 0; document.querySelectorAll('.tice-foglio .abbina-set *').forEach((e) => { if (e.getBoundingClientRect().right > innerWidth + 1) fuori++; }); return fuori === 0; }), 'abbinamento, telefono: entra nello schermo');
    await foto('abbina-telefono');
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(300);
    await p.locator('.tice-foglio [data-foglio="chiudi"]').last().click(); await attesa(300);
    await p.locator('.tice-foglio [data-foglio="chiudi"]').last().click(); await attesa(300);
    // ---- cerca-trova con qualsiasi set; giochi senza set (topologia compositiva) con i loro parametri ----
    await p.evaluate(() => { const img = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
      if (!state.savedSets.some((x) => x.id === 'cxv')) state.savedSets.push({ id: 'cxv', name: 'Frutta vuota', category: 'Frutta', cat: 'Frutta', modes: ['ran'], items: [{ label: 'x' }] });
      if (!state.savedSets.some((x) => x.id === 'tp1')) state.savedSets.push({ id: 'tp1', name: 'Animali topologia', category: 'Animali', cat: 'Animali', modes: ['tact'], tags: ['animali-test'], items: ['cane', 'gatto', 'topo'].map((label) => ({ label, url: img })) });
      refreshAllTags(); });
    const pidCT = await p.evaluate(() => state.patients.find((x) => x.name === 'Collega C.').id);
    await p.evaluate(async (pid) => { await TiceHome.apri(); TiceHome.vai('programma', pid); }, pidCT); await attesa(500);
    await p.click('[data-a="nuova-att"]'); await attesa(400);
    await p.fill('.tice-foglio [name=nome]', 'Cerca e trova');
    await p.fill('.tice-foglio [name=num_a]', '2');
    ok(await p.locator('.tice-foglio [name=g_modo] option[value="search_find"]').count() === 1, 'modulo attività: «Cerca-Trova» è fra i giochi anche se nessun set l\'ha fra le sue modalità');
    ok(await p.locator('.tice-foglio [name=g_modo] optgroup').count() === 2 && await p.locator('.tice-foglio [name=g_modo] option[value="topologia_comp"]').count() === 1, 'modulo attività: i giochi senza set stanno in un gruppo a parte');
    await p.selectOption('.tice-foglio [name=g_modo]', 'search_find');
    await p.check('.tice-foglio [name=g_collega]');
    await salvaFoglio(); await attesa(300);
    await p.locator('.abbina-set [data-ab-scegli]').first().click(); await attesa(300);
    ok(await p.locator('.tice-foglio input[name=s]').count() === await p.evaluate(() => TiceHome.strumenti.setArchivio().length), 'cerca-trova: nel foglio dei set compaiono tutti i set dell\'archivio');
    await p.check('.tice-foglio input[name=s][value=cxv]'); await attesa(200);
    ok(/non ha immagini/.test(await p.locator('.tice-foglio [data-img-nota]').last().innerText()), 'cerca-trova: un set senza immagini è segnalato, ma si può scegliere');
    await p.uncheck('.tice-foglio input[name=s][value=cxv]');
    await p.check('.tice-foglio input[name=s][value=cx1]'); await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(300);
    ok(!/Non adatto/.test(await p.locator('.abbina-set .ab-nota').first().innerText()), 'cerca-trova: un set che non ha la modalità tra le sue non viene dichiarato «non adatto»');
    await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(500);
    const ct = await p.evaluate(() => { const a = state.patients.find((x) => x.name === 'Collega C.').programma.attivita.find((y) => y.nome === 'Cerca e trova'); return { id: a.id, mode: a.mode, t: a.target.map((t) => t.testo + ':' + t.setId + ':' + t.mode).join() }; });
    ok(ct.mode === 'search_find' && /^Set 1:cx1:search_find/.test(ct.t), 'cerca-trova: il target «Set 1» è legato a un set solo-tact con il gioco cerca-trova (' + ct.t + ')');
    const lct = await p.evaluate((id) => { const pz = state.patients.find((x) => x.name === 'Collega C.'), a = pz.programma.attivita.find((y) => y.id === id); TiceHome.strumenti.lancia(pz, a, a.target[0]); return { mode: document.getElementById('mode-select').value, set: state.activeSetId, items: state.items.length, sf: !!document.querySelector('.search-find-container') }; }, ct.id); await attesa(400);
    ok(lct.mode === 'search_find' && lct.set === 'cx1' && lct.items === 2 && lct.sf, 'cerca-trova: «Somministra con l\'app» apre il gioco con quel set');
    await foto('cerca-trova-tutti-i-set');
    await p.evaluate(() => { TiceHome.strumenti.T.lancio = null; sessionStorage.removeItem('tice_lancio'); if (state.session) state.session.active = false; });
    // topologia compositiva: «Grande/piccolo» senza set, con i concetti e le immagini scelti
    await p.evaluate(async (pid) => { const pz = state.patients.find((x) => x.id === pid); const ac = TiceProgramma.nuovaAttivita(pz, { nome: 'Concetti spaziali', target: 'Grande/piccolo' }); TiceProgramma.aggiungiTarget(ac, 'Vicino/lontano', true); await DB.savePatient(pz); await TiceHome.apri(); TiceHome.vai('programma', pid); }, pidCT); await attesa(600);
    const gp = await p.evaluate(() => { const a = state.patients.find((x) => x.name === 'Collega C.').programma.attivita.find((y) => y.nome === 'Concetti spaziali'); return { a: a.id, t: a.target[0].id, t2: a.target[1].id }; });
    { const dg = await p.evaluate((g) => ({ v: TiceHome.attuale().vista, n: document.querySelectorAll(`[data-a="menu-target"][data-id="${g.a}"]`).length, tot: document.querySelectorAll('[data-a="menu-target"]').length, hid: document.getElementById('tice').hidden, sfondi: document.querySelectorAll('.tice-foglio-sfondo').length, att: document.querySelectorAll('[data-prog]').length }), gp); ok(dg.n === 2, 'programma: i due target della nuova attività hanno il loro menu ' + JSON.stringify(dg)); }
    await p.click(`[data-a="menu-target"][data-id="${gp.a}"][data-t="${gp.t}"]`); await attesa(300);
    await p.click('.tice-foglio [data-foglio="collega"]'); await attesa(300);
    await p.click('.tice-foglio [data-foglio="libero"]'); await attesa(300);
    ok(await p.inputValue('.tice-foglio [name=modo]') === 'topologia_comp' && await p.locator('.tice-foglio input[data-opz="concetti"]').count() === 6, 'target senza set: gioco topologia compositiva, sei concetti fra cui scegliere');
    await foto('target-gioco-senza-set');
    await p.check('.tice-foglio input[data-opz="concetti"][value="dim"]');
    await p.check('.tice-foglio input[data-opz="tag"][value="animali-test"]');
    await p.selectOption('.tice-foglio select[data-opz="hint"]', 'full');
    await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(500);
    const gt = await p.evaluate((g) => { const a = state.patients.find((x) => x.name === 'Collega C.').programma.attivita.find((y) => y.id === g.a), t = a.target.find((x) => x.id === g.t); return JSON.parse(JSON.stringify({ testo: t.testo, setId: t.setId, mode: t.mode, o: t.opzioniGioco, altro: !!a.target[1].mode })); }, gp);
    ok(gt.testo === 'Grande/piccolo' && !gt.setId && gt.mode === 'topologia_comp' && gt.o.concetti.join() === 'dim' && gt.o.hint === 'full' && gt.o.tag.join() === 'animali-test' && !gt.altro, 'target senza set: collegato alla topologia con concetto grande/piccolo, senza setId, nome invariato');
    ok(/gioca con: Topologia Compositiva \(grande\/piccolo/.test(await p.locator(`.scheda[data-prog="${gp.a}"]`).innerText()), 'programma: «gioca con: Topologia Compositiva (grande/piccolo…)» accanto al target');
    await foto('programma-gioco-senza-set');
    // Somministra con l'app: il gioco parte già impostato; il risultato va nel target
    const nCT = await p.evaluate(() => state.patients.find((x) => x.name === 'Collega C.').history.length);
    await p.click(`[data-a="menu-target"][data-id="${gp.a}"][data-t="${gp.t}"]`); await attesa(300);
    ok(/Gioco del target/.test(await p.locator('.tice-foglio').innerText()) && await p.locator('.tice-foglio [data-foglio="gioca"]').count() === 1, 'target con gioco senza set: «Somministra con l\'app» e «Gioco del target» nel menu');
    await p.click('.tice-foglio [data-foglio="gioca"]'); await attesa(700);
    const avT = await p.evaluate(() => ({ mode: document.getElementById('mode-select').value, pos: [...state._topoCompState.enabledPositions].sort().join(), hint: state._topoCompState.hintMode, tag: state.selectedPoolTags.join(), attiva: state.session.active, id: state.activeSetId, nascosta: document.getElementById('tice').hidden, canvas: !!document.getElementById('topo-comp-canvas-area') }));
    ok(avT.mode === 'topologia_comp' && avT.pos === 'grande,piccolo' && avT.hint === 'full' && avT.tag === 'animali-test' && avT.attiva && avT.canvas && avT.nascosta, 'Somministra: la topologia parte con solo grande/piccolo, il suggerimento scelto e i tag del target (' + JSON.stringify(avT) + ')');
    await foto('topologia-lanciata');
    for (const r of [true, true, false, 'prompt']) { await p.evaluate((x) => recordResponse(x), r); await attesa(200); }
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1500);
    const sg = await p.evaluate(({ n, g }) => { const pz = state.patients.find((x) => x.name === 'Collega C.'), l = pz.history, a = pz.programma.attivita.find((y) => y.id === g.a), t = a.target.find((x) => x.id === g.t); const s = l[l.length - 1]; return { nuove: l.length - n, s: JSON.parse(JSON.stringify(s)), nelTarget: TiceProgramma.sedute(pz, a, t).length, altro: TiceProgramma.sedute(pz, a, a.target[1]).length, opz: state.opzioniGioco }; }, { n: nCT, g: gp });
    ok(sg.nuove === 1 && sg.s.mode === 'topologia_comp' && sg.s.attivitaId === gp.a && sg.s.targetId === gp.t && sg.s.fonte === 'app-gioco' && sg.s.total === 4 && sg.s.correct === 2 && sg.s.setName === 'Concetti spaziali · Grande/piccolo' && sg.s.topoEnabledPositions.sort().join() === 'grande,piccolo', 'topologia da un target senza set: la seduta è del target (targetId), con nome leggibile e posizioni usate (' + sg.s.setName + ')');
    ok(sg.nelTarget === 1 && sg.altro === 0 && !sg.opz, 'topologia: la seduta è riconosciuta nel suo target e non in un altro; i parametri dell\'avvio vengono azzerati');
    // la preferenza salvata nel gioco (tutte le posizioni) non è stata toccata dall'avvio dal target
    ok(await p.evaluate(() => { try { return localStorage.getItem('topo_comp_positions') === null; } catch (e) { return true; } }), 'topologia: l\'avvio dal target non cambia le posizioni salvate nelle preferenze del gioco');
    await p.evaluate((pid) => { TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + pid); if (state.session) state.session.active = false; }, pidCT);
    await p.evaluate(async (pid) => { await TiceHome.apri(); TiceHome.vai('cartella', pid); }, pidCT); await attesa(800);
    ok(/Concetti spaziali · Grande\/piccolo/.test(await p.locator('.cr-corpo').innerText()), 'cartella: la seduta del gioco senza set ha il nome del target');
    await foto('cartella-gioco-senza-set');
    await p.evaluate(() => TiceHome.chiudi());
    // attività con il gioco senza set nel modulo: i target lo ereditano
    await p.evaluate(async (pid) => { await TiceHome.apri(); TiceHome.vai('programma', pid); }, pidCT); await attesa(500);
    await p.click(`[data-a="mod-att"][data-id="${gp.a}"]`); await attesa(400);
    await p.selectOption('.tice-foglio [name=g_modo]', 'topologia_comp'); await attesa(200);
    await p.check('.tice-foglio input[data-opz="concetti"][value="dist"]');
    await p.locator('.tice-foglio .bottoni .bt.primario').last().click(); await attesa(500);
    const ered = await p.evaluate((g) => { const pz = state.patients.find((x) => x.name === 'Collega C.'), a = pz.programma.attivita.find((y) => y.id === g.a); const t2 = a.target.find((x) => x.id === g.t2), t1 = a.target.find((x) => x.id === g.t); return JSON.parse(JSON.stringify({ att: a.opzioniGioco, mode: a.mode, g2: TiceProgramma.giocoSenzaSet(a, t2), g1: TiceProgramma.giocoSenzaSet(a, t1) })); }, gp);
    ok(ered.mode === 'topologia_comp' && ered.att.concetti.join() === 'dist' && ered.g2.opz.concetti.join() === 'dist' && ered.g1.opz.concetti.join() === 'dim', 'modulo attività: gioco senza set e concetti sull\'attività; il target «Vicino/lontano» li eredita, «Grande/piccolo» tiene i suoi');
    // gioco avviato direttamente (senza target): entra nella seduta di oggi come per gli altri giochi
    const nDir = await p.evaluate(() => state.patients.find((x) => x.name === 'Collega C.').history.length);
    await p.evaluate((pid) => { TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + pid); TiceHome.chiudi(); setGlobalPatient(pid); selectModeFromDropdown('topologia_comp'); state.selectedPoolTags = ['animali-test']; startGame(); }, pidCT); await attesa(600);
    for (const r of [true, false, true]) { await p.evaluate((x) => recordResponse(x), r); await attesa(200); }
    await p.evaluate(() => confirmSaveSession()); await attesa(300); await p.click('#session-note-save'); await attesa(1500);
    const dd = await p.evaluate(({ pid, n }) => { const l = state.patients.find((x) => x.id === pid); const b = JSON.parse(localStorage.getItem('tice_bozza_' + pid) || 'null'); const v = b && Object.values(b.voci)[0]; return { storico: l.history.length - n, temp: b ? b.temp.map((t) => t.nome) : null, g: v && v.gioco && v.gioco.mode, tot: v && v.v + v.p + v.x }; }, { pid: pidCT, n: nDir });
    ok(dd.storico === 0 && dd.temp && dd.temp.length === 1 && /Topologia Compositiva/.test(dd.temp[0]) && dd.g === 'topologia_comp' && dd.tot === 3, 'topologia avviata direttamente: va nella seduta di oggi come una tantum (' + JSON.stringify(dd.temp) + ')');
    await p.evaluate((pid) => { TiceHome.strumenti.T.bozza = null; localStorage.removeItem('tice_bozza_' + pid); if (state.session) state.session.active = false; }, pidCT);
    // una modalità senza set diversa: la memoria di lavoro con il suo span
    await p.evaluate(async (g) => { const pz = state.patients.find((x) => x.name === 'Collega C.'), a = pz.programma.attivita.find((y) => y.id === g.a); TiceProgramma.collegaGioco(pz, a, a.target.find((x) => x.id === g.t2), 'memoria_lavoro', { span: 5, tema: 'animali' }); await DB.savePatient(pz); const t = a.target.find((x) => x.id === g.t2); TiceHome.strumenti.lancia(pz, a, t); return 1; }, gp); await attesa(600);
    ok(await p.evaluate(() => document.getElementById('mode-select').value === 'memoria_lavoro' && state._memLavState && state._memLavState.span === 5 && state._memLavState.theme === 'animali'), 'memoria di lavoro senza set: parte con lo span e il materiale del target');
    await p.evaluate(() => { TiceHome.strumenti.T.lancio = null; sessionStorage.removeItem('tice_lancio'); if (state.session) state.session.active = false; });
    // telefono: il foglio dei parametri entra nello schermo
    await p.evaluate(async (pid) => { await TiceHome.apri(); TiceHome.vai('programma', pid); }, pidCT); await attesa(500);
    await p.setViewportSize({ width: 390, height: 844 }); await attesa(300);
    await p.click(`[data-a="menu-target"][data-id="${gp.a}"][data-t="${gp.t}"]`); await attesa(300);
    await p.click('.tice-foglio [data-foglio="gioco"]'); await attesa(400);
    ok(await p.evaluate(() => { let fuori = 0; document.querySelectorAll('.tice-foglio *').forEach((e) => { if (e.getBoundingClientRect().right > innerWidth + 1) fuori++; }); return fuori === 0; }), 'parametri del gioco, telefono: il foglio entra nello schermo');
    await foto('gioco-senza-set-telefono');
    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(300);
    await p.locator('.tice-foglio [data-foglio="chiudi"]').last().click(); await attesa(300);
    while (await p.locator('.tice-foglio').count()) { await p.keyboard.press('Escape'); await attesa(200); }

    // ---- Echo to tact: ✓ / E+ / E- / ✗ (E- = ecoico richiesto ma non corretto) ----
    const eco = await p.evaluate(async () => {
      const pz = { id: 'p-eco', name: 'Eco E.', history: [], programma: { attivita: [] } };
      const a = TiceProgramma.nuovaAttivita(pz, { nome: 'Tact eco', modalita: 'tact', target: 'Animali', prove: 4 });
      a.risposte = 'ecoico'; a.nomeP = 'Ecoica'; if (!pz.programma.attivita.includes(a)) pz.programma.attivita.push(a);
      state.patients.push(pz); await DB.savePatient(pz);
      TiceHome.vai('seduta', pz.id); return { pid: pz.id, att: a.id };
    }); await attesa(600);
    await p.setViewportSize({ width: 390, height: 844 }); await attesa(300);
    await p.click(`.att[data-att="${eco.att}"]`); await attesa(300);
    ok(await p.locator(`.att[data-att="${eco.att}"] .tasti.eco4 .tasto`).count() === 4, 'echo to tact: quattro tasti ✓ / E+ / E- / ✗');
    ok((await p.locator(`.att[data-att="${eco.att}"] .tasto`).allTextContents()).map((t) => t.split(/\s/)[0].replace(/(Autonoma|Ecoica|Eco|Errata).*/, '')).join('|') === '✓|E+|E-|✗', 'echo to tact: le etichette dei tasti');
    ok(await p.evaluate((id) => [...document.querySelectorAll(`.att[data-att="${id}"] .tasto`)].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 74 && r.width >= 60 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1; }), eco.att), 'echo to tact, telefono: tasti alti almeno 74 px, dentro lo schermo, senza testo tagliato');
    await foto('eco-tasti-chiaro');
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'taccuino-scuro')); await attesa(300);
    await foto('eco-tasti-scuro');
    ok(await p.evaluate((id) => { const c = (r) => getComputedStyle(document.querySelector(`.att[data-att="${id}"] .tasto[data-r="${r}"]`)).backgroundColor; return c('E') !== c('P') && c('E') !== c('X') && c('E') !== c('V'); }, eco.att), 'echo to tact, tema scuro: E- ha un colore proprio, diverso da ✓, E+ e ✗');
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'taccuino')); await attesa(300);
    for (const r of ['V', 'P', 'E', 'X', 'E']) await p.click(`.att[data-att="${eco.att}"] [data-a="segna"][data-r="${r}"]`);
    let v = await p.evaluate((id) => { const x = TiceHome.strumenti.T.bozza.voci[id]; return { v: x.v, p: x.p, e: x.e, x: x.x, seq: x.sequenza }; }, eco.att);
    ok(v.v === 1 && v.p === 1 && v.e === 2 && v.x === 1 && v.seq === 'VPEXE', 'echo to tact: segnare ✓/E+/E-/✗ (' + JSON.stringify(v) + ')');
    ok(/✓ 1 · E\+ 1 · E- 2 · ✗ 1/.test(await p.locator(`.att[data-att="${eco.att}"] .riepilogo-eco`).innerText()) && /20%/.test(await p.locator(`.att[data-att="${eco.att}"] .att-testa .conto`).first().innerText()), 'echo to tact: riepilogo «✓ 1 · E+ 1 · E- 2 · ✗ 1» e percentuale ✓/prove (1/5 = 20%)');
    ok(await p.locator(`.att[data-att="${eco.att}"] .sequenza i.E`).count() === 2, 'echo to tact: la sequenza mostra i due E-');
    ok(/E-/.test(await p.locator('#tice-annulla').innerText()), 'echo to tact: «annulla» dice che l\'ultima è un E-');
    await p.click('#tice-annulla'); await attesa(200);
    v = await p.evaluate((id) => { const x = TiceHome.strumenti.T.bozza.voci[id]; return { e: x.e, seq: x.sequenza }; }, eco.att);
    ok(v.e === 1 && v.seq === 'VPEX', 'echo to tact: annulla toglie anche un E-');
    // tastiera: 3 = E-, e = E-, 4 = ✗; non attiva mentre si scrive
    await p.click(`.att[data-att="${eco.att}"] .att-testa`); await attesa(100); await p.click(`.att[data-att="${eco.att}"] .att-testa`); await attesa(200);
    await p.keyboard.press('3'); await p.keyboard.press('e'); await p.keyboard.press('4'); await attesa(150);
    v = await p.evaluate((id) => TiceHome.strumenti.T.bozza.voci[id].sequenza, eco.att);
    ok(v === 'VPEXEEX', 'echo to tact, tastiera: 3 e «e» segnano E-, 4 segna ✗ (' + v + ')');
    await p.evaluate(() => { window.staScrivendo = () => true; }); await p.keyboard.press('e'); await attesa(100);
    ok(await p.evaluate((id) => TiceHome.strumenti.T.bozza.voci[id].sequenza, eco.att) === 'VPEXEEX', 'echo to tact, tastiera: mentre si scrive «e» non segna');
    await p.evaluate(() => { delete window.staScrivendo; });
    // correzione a mano: il campo E- nel foglio della voce
    await p.click(`.att[data-att="${eco.att}"] [data-a="nota-voce"]`); await attesa(300);
    await p.locator('.tice-foglio details.apribile summary').first().click(); await attesa(150);
    ok(await p.locator('.tice-foglio [name=ecoNo]').count() === 1 && await p.inputValue('.tice-foglio [name=ecoNo]') === '3', 'echo to tact: il foglio «Correggi i dati» ha il campo E- (3)');
    await p.fill('.tice-foglio [name=ecoNo]', '2'); await p.fill('.tice-foglio [name=tot]', '8'); await salvaFoglio(); await attesa(300);
    v = await p.evaluate((id) => { const x = TiceHome.strumenti.T.bozza.voci[id]; return { v: x.v, p: x.p, e: x.e, x: x.x }; }, eco.att);
    ok(v.v === 1 && v.p === 1 && v.e === 2 && v.x === 4, 'echo to tact: correzione a mano di E- e totale (' + JSON.stringify(v) + ')');
    await p.click(`.att[data-att="${eco.att}"] [data-a="nota-voce"]`); await attesa(300);
    await p.locator('.tice-foglio details.apribile summary').first().click(); await attesa(100);
    await p.fill('.tice-foglio [name=ecoNo]', '3'); await p.fill('.tice-foglio [name=tot]', '0'); await salvaFoglio(); await attesa(300);
    // salvataggio: quattro prove per LU (V P E E) + resto in attesa
    await p.evaluate((id) => { const x = TiceHome.strumenti.T.bozza.voci[id]; x.v = 1; x.p = 1; x.e = 2; x.x = 0; x.sequenza = 'VPEE'; TiceHome.strumenti.salvaBozza(); TiceHome.ridisegna(); }, eco.att); await attesa(300);
    await p.click('[data-a="termina"]'); await attesa(400);
    await p.fill('.tice-foglio [name=operatore]', 'Prova'); await salvaFoglio(); await attesa(500);
    while (await p.locator('.tice-foglio').count()) { await p.keyboard.press('Escape'); await attesa(200); }
    const sal = await p.evaluate(() => { const l = state.patients.find((x) => x.id === 'p-eco').history; return l.map((h) => ({ v: h.rawV, p: h.rawP, e: h.rawE, x: h.rawX, tot: h.total, pct: h.percentage })); });
    ok(sal.length === 1 && sal[0].v === 1 && sal[0].p === 1 && sal[0].e === 2 && sal[0].x === 0 && sal[0].tot === 4 && sal[0].pct === 25, 'echo to tact: la seduta salvata ha rawE e conta E- come prova (' + JSON.stringify(sal) + ')');
    await p.evaluate((id) => TiceHome.vai('cartella', id), 'p-eco'); await attesa(700);
    ok(/✓ 1 · E\+ 1 · E- 2 · ✗ 0/.test(await p.locator('.cr-corpo').innerText()), 'cartella: la seduta di echo to tact mostra E+ ed E- separati');
    ok(await p.locator('.cr-barra i.E').count() >= 1, 'cartella: la barretta ha il segmento E-');
    await p.locator('.cr-eco').first().scrollIntoViewIfNeeded(); await attesa(200);
    await foto('eco-cartella');
    await p.locator('.cr-sed').first().click(); await attesa(300);
    ok(/E- 2/.test(await p.locator('.tice-foglio').innerText()), 'cartella: il dettaglio della seduta riporta E- 2');
    await p.keyboard.press('Escape'); await attesa(200);
    // grafici: la distribuzione V/P/X con lo strato E-
    await p.evaluate(() => { state._vizView = 'independence'; TiceHome.vai('grafici', 'p-eco'); }); await attesa(800);
    const gE = await p.evaluate(() => { const d = _vizApi.vizDailyData(state.patients.find((x) => x.id === 'p-eco')); return d.map((x) => [x.v, x.p, x.e, x.x].join()).join(';'); });
    ok(gE === '1,1,2,0', 'grafici: i dati giornalieri hanno e (E-) accanto a v, p, x (' + gE + ')');
    await p.evaluate(() => { const i = state.patients.findIndex((x) => x.id === 'p-eco'); state.patients.splice(i, 1); });
    // ---- Generatori di immagini: «Genera N varianti» nell'editor (js/varianti-ai.js, js/immagini-ai.js), fetch intercettato ----
    await p.evaluate(() => { try { closeEditor(); } catch (e) { /* già chiuso */ } try { TiceHome.chiudi(); } catch (e) { /* già chiusa */ } });
    await p.setViewportSize({ width: 1100, height: 900 });
    const vPng = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 48; c.height = 48; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 48, 48); return c.toDataURL('image/png').split(',')[1]; });
    const vRete = { cf: [], nv: [], ritardo: 0, quotaDal: 0 };
    await ctx.route(/flux\.prova\.workers\.dev/, async (r) => {
      const corpo = r.request().postDataJSON(); vRete.cf.push(corpo);
      if (vRete.ritardo) await new Promise((x) => setTimeout(x, vRete.ritardo));
      if (vRete.quotaDal && vRete.cf.length >= vRete.quotaDal) return r.fulfill({ status: 429, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: '4006: you have used up your daily free allocation of 10,000 neurons' }) });
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ image: vPng, rif: (corpo.images || []).length }) });
    });
    await ctx.route(/ai\.api\.nvidia\.com/, async (r) => {
      vRete.nv.push({ url: r.request().url(), corpo: r.request().postDataJSON(), auth: r.request().headers().authorization });
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ artifacts: [{ base64: vPng, finishReason: 'SUCCESS', seed: 1 }] }) });
    });
    await p.evaluate(async () => {
      const img = (t, i) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="hsl(${i * 40},70%,60%)"/><text x="60" y="64" font-size="14" text-anchor="middle" fill="#fff">${t}</text></svg>`);
      const items = [{ label: 'beve', soggetto: 'nonno', url: img('b1', 1) }, { label: 'beve', soggetto: 'mamma', url: img('b2', 2) }, { label: 'mangia la mela', soggetto: 'nonno', url: img('m1', 3) }, { label: 'dorme', soggetto: 'zia', url: null }];
      const st = { id: 'va1', name: 'Varianti AI', category: 'Prova', modes: ['chi_cosa'], items, date: new Date().toISOString() };
      await DB.saveSet(st); state.savedSets.push(st);
      localStorage.setItem('cloudflare_worker_url', 'https://flux.prova.workers.dev'); localStorage.setItem('cloudflare_auth_token', 'tok-prova');
      localStorage.removeItem('nvidia_api_key'); localStorage.removeItem('varianti_ai_prefs');
    });
    await p.evaluate(() => editSet('va1')); await attesa(400);
    await p.click('#modal-editor button:has-text("Chi fa cosa")'); await attesa(200);
    ok(await p.locator('#editor-list .btn-varianti-ai').count() === 4 && await p.locator('#editor-list .btn-varianti-carta').count() === 4 && await p.locator('#editor-list .btn-varianti-soggetto').count() === 3, 'varianti AI: il comando c\'è su ogni riga, ogni carta e ogni soggetto');
    const vNum = () => p.evaluate(() => state.editingItems.length);
    const vFine = async (testo) => { await p.waitForFunction((t) => { const e = document.getElementById('vai-avanz-testo'); return e && new RegExp(t).test(e.textContent) && !document.getElementById('vai-annulla').offsetParent; }, testo, { timeout: 20000 }); };
    const vApri = async (clic) => { await clic(); await p.waitForSelector('#modal-varianti-ai #vai-n'); await attesa(100); };
    const vImp = async (n, motore, modello, extra) => { await p.fill('#vai-n', String(n)); await p.selectOption('#vai-motore', motore); await attesa(80); await p.selectOption('#vai-modello', modello); await attesa(80); if (extra) await extra(); };

    // 1) una carta (nonno beve), Cloudflare FLUX.2 Klein 4B: l'immagine della carta fa da riferimento
    await vApri(() => p.locator('.ed-gruppo-azione', { hasText: 'beve' }).first().locator('.btn-varianti-carta').click());
    ok(/«nonno beve»/.test(await p.locator('#modal-varianti-ai').innerText()) && await p.locator('#vai-motore option').count() === 1 && await p.locator('#vai-motore').inputValue() === 'cloudflare', 'varianti AI: la finestra nomina la carta e offre solo i generatori configurati (Cloudflare)');
    ok((await p.locator('#vai-modello').inputValue()) === '@cf/black-forest-labs/flux-2-klein-4b' && !(await p.locator('#vai-rif').isChecked()) && !(await p.locator('#vai-rif').isDisabled()), 'varianti AI: con FLUX.2 Klein la casella del riferimento è disponibile ma spenta (di default immagini nuove, non ritocchi)');
    ok(/consigliato/i.test(await p.locator('#vai-modello option', { hasText: 'Schnell' }).innerText()) && await p.locator('#vai-veloce').isVisible() && await p.locator('#vai-qualita').isVisible(), 'varianti AI: i modelli consigliati (veloce/qualità) sono indicati');
    await p.click('#vai-veloce'); await attesa(80);
    ok((await p.locator('#vai-modello').inputValue()) === '@cf/black-forest-labs/flux-1-schnell' && await p.locator('#vai-rif').isDisabled() && /non accetta/.test(await p.locator('#vai-rif-testo').innerText()), '«Consigliato: veloce» sceglie Schnell, che non accetta il riferimento (la finestra lo dice)');
    await p.click('#vai-qualita'); await attesa(80);
    if (process.env.TICE_SHOT) await p.screenshot({ path: process.env.TICE_SHOT + '/varianti-ai.png' });
    await p.fill('#vai-n', '3'); await attesa(120);
    const vRighe = await p.locator('#vai-desc .vai-riga').evaluateAll((e) => e.map((x) => x.value));
    ok(vRighe.length === 3 && new Set(vRighe).size === 3 && vRighe.every((r) => /^an elderly man beve, /.test(r)) && await p.locator('#vai-desc .vai-tipo').count() === 1, 'varianti AI: l\'anteprima propone 3 descrizioni diverse («an elderly man beve, …» per nonno + beve), modificabili');
    await p.locator('#vai-desc .vai-riga').nth(1).fill('an elderly man drinking tea, bald, in a kitchen'); await attesa(80);
    await p.fill('#vai-n', '3'); await attesa(80);
    ok(await p.locator('#vai-desc .vai-riga').nth(1).inputValue() === 'an elderly man drinking tea, bald, in a kitchen', 'varianti AI: la descrizione scritta a mano resta quando si cambia altro');
    ok(/3 immagini in totale/.test(await p.locator('#vai-stima').innerText()) && /312 neuroni/.test(await p.locator('#vai-stima').innerText()), 'varianti AI: la stima dice quante immagini e quanti neuroni (3 × 104)');
    const vN0 = await vNum();
    await p.click('#vai-avvia'); await vFine('3 varianti aggiunte su 3');
    ok(await vNum() === vN0 + 3 && vRete.cf.length === 3, 'varianti AI: 3 richieste in sequenza, 3 immagini nuove nell\'elenco (' + vRete.cf.length + ' richieste)');
    ok(vRete.cf.every((c) => c.model === '@cf/black-forest-labs/flux-2-klein-4b' && !c.images && c.steps === 4 && c.width === 1024 && c.seed >= 1) && new Set(vRete.cf.map((c) => c.seed)).size === 3, 'varianti AI: ogni richiesta ha il modello, NESSUN riferimento (immagini nuove) e un seme diverso');
    ok(vRete.cf.every((c) => /^an elderly man/.test(c.prompt)) && new Set(vRete.cf.map((c) => c.prompt)).size === 3 && vRete.cf.some((c) => /drinking tea, bald, in a kitchen/.test(c.prompt)) && !vRete.cf.some((c) => /same subject/.test(c.prompt)), 'varianti AI: 3 descrizioni diverse di signori anziani che bevono (una modificata dall\'utente), senza il testo del riferimento');
    const vNuove = await p.evaluate((vN0) => state.editingItems.slice(vN0).map((i) => [i.label, i.soggetto, i.azione || '', /^data:image\//.test(i.url || '')].join('|')), vN0);
    ok(vNuove.join() === 'beve|nonno||true,beve|nonno||true,beve|nonno||true', 'varianti AI: le nuove hanno lo stesso nome e soggetto e un\'immagine (' + vNuove.join() + ')');
    ok(await p.locator('.ed-gruppo-azione', { hasText: 'beve' }).first().locator('.editor-item').count() === 4 && /4 varianti/.test(await p.locator('.ed-gruppo-azione', { hasText: 'beve' }).first().innerText()), 'varianti AI: restano nel gruppo «nonno › beve», che ora ha 4 varianti');
    await p.click('#vai-chiudi'); await attesa(100);
    ok(await p.locator('#modal-varianti-ai').count() === 0 && await p.evaluate(() => JSON.parse(localStorage.getItem('varianti_ai_prefs')).n) === 3, 'varianti AI: «Fatto» chiude la finestra e si ricorda il numero scelto');

    // 2) Schnell: stesso testo, nessun riferimento; e l'avviso di un Worker non aggiornato
    vRete.cf.length = 0;
    await vApri(() => p.locator('.ed-gruppo-azione', { hasText: 'beve' }).nth(1).locator('.btn-varianti-carta').click());
    ok(await p.locator('#vai-n').inputValue() === '3', 'varianti AI: il numero scelto l\'altra volta è già proposto');
    await vImp(2, 'cloudflare', '@cf/black-forest-labs/flux-1-schnell', () => p.fill('#vai-testo', 'in cucina'));
    await p.click('#vai-avvia'); await vFine('2 varianti aggiunte su 2');
    ok(vRete.cf.length === 2 && vRete.cf.every((c) => c.model === '@cf/black-forest-labs/flux-1-schnell' && !c.images && !c.seed && c.steps === 4 && /^a mother, an adult woman beve.*in cucina/.test(c.prompt)), 'varianti AI: con Schnell nessun riferimento né seme, testo «mamma beve» + indicazione libera');
    await p.click('#vai-chiudi');

    // 3) NVIDIA: nessun riferimento, endpoint e corpo del modello (FLUX.3 Image Klein = qualità)
    await p.evaluate(() => localStorage.setItem('nvidia_api_key', 'nvapi-prova'));
    await vApri(() => p.evaluate(() => variantiAIRiga(2)));
    ok(await p.locator('#vai-motore option').count() === 2, 'varianti AI: con una chiave NVIDIA compare anche NVIDIA');
    await vImp(2, 'nvidia', 'black-forest-labs/flux-3-image-klein');
    ok(await p.locator('#vai-rif').isDisabled() && /non accetta/.test(await p.locator('#vai-rif-testo').innerText()), 'varianti AI: NVIDIA non offre il riferimento e la finestra lo spiega');
    await p.click('#vai-avvia'); await vFine('2 varianti aggiunte su 2');
    ok(vRete.nv.length === 2 && vRete.nv.every((c) => c.url === 'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux-3-image-klein' && c.auth === 'Bearer nvapi-prova' && c.corpo.steps === 50 && c.corpo.cfg_scale === 3.5 && c.corpo.mode === 'Image Generation' && /^an elderly man mangia la mela/.test(c.corpo.prompt)), 'varianti AI: NVIDIA FLUX.3 chiamato con il suo endpoint, steps 50, cfg 3.5, testo della carta');
    ok(new Set(vRete.nv.map((c) => c.corpo.seed)).size === 2 && new Set(vRete.nv.map((c) => c.corpo.prompt)).size === 2, 'varianti AI: semi e descrizioni diversi a ogni richiesta');
    await p.click('#vai-chiudi');

    // 4) tutte le azioni di un soggetto: N per ogni carta
    vRete.cf.length = 0;
    const vN4 = await vNum();
    await vApri(() => p.locator('.ed-gruppo-soggetto', { hasText: 'nonno' }).first().locator('.btn-varianti-soggetto').click());
    ok(/2 carte/.test(await p.locator('#modal-varianti-ai').innerText()) && /Il numero vale per ogni carta/.test(await p.locator('#modal-varianti-ai').innerText()), 'varianti AI: dal soggetto si genera per ogni sua carta (2 carte)');
    await vImp(2, 'cloudflare', '@cf/black-forest-labs/flux-2-klein-4b');
    await p.click('#vai-avvia'); await vFine('4 varianti aggiunte su 4');
    ok(await vNum() === vN4 + 4 && vRete.cf.filter((c) => /mangia la mela/.test(c.prompt)).length === 2 && vRete.cf.filter((c) => /elderly man beve/.test(c.prompt)).length === 2, 'varianti AI: 2 per «nonno beve» e 2 per «nonno mangia la mela»');
    await p.click('#vai-chiudi');

    // 4b) riferimento facoltativo: spuntando la casella (FLUX.2) l'immagine della carta viene inviata come riferimento
    vRete.cf.length = 0;
    await vApri(() => p.evaluate(() => variantiAIRiga(0)));
    await vImp(2, 'cloudflare', '@cf/black-forest-labs/flux-2-klein-4b');
    await p.check('#vai-rif'); await p.click('#vai-avvia'); await vFine('2 varianti aggiunte su 2');
    ok(vRete.cf.length === 2 && vRete.cf.every((c) => c.images && c.images.length === 1 && /^[A-Za-z0-9+/=]{20,}$/.test(c.images[0]) && /^the same subject, same character design and same visual style as the reference image: an elderly man/.test(c.prompt)), 'varianti AI: spuntando «parti dall\'immagine della carta» il riferimento (base64 puro) viene inviato');
    await p.click('#vai-chiudi');

    // 5) quota Cloudflare finita alla terza immagine: si ferma, le prime restano e il messaggio è chiaro
    vRete.cf.length = 0; vRete.quotaDal = 3;
    const vN5 = await vNum();
    await vApri(() => p.evaluate(() => variantiAIRiga(1)));
    await vImp(6, 'cloudflare', '@cf/black-forest-labs/flux-1-schnell');
    await p.click('#vai-avvia'); await vFine('Quota giornaliera Cloudflare finita');
    ok(vRete.cf.length === 3 && await vNum() === vN5 + 2, 'varianti AI: quota finita alla 3ª richiesta: nessuna richiesta in più, le 2 immagini riuscite restano (' + vRete.cf.length + ' richieste, +' + (await vNum() - vN5) + ')');
    ok(/2 varianti aggiunte su 6/.test(await p.locator('#vai-avanz-testo').innerText()) && /riprova domani/.test(await p.locator('#vai-avanz-testo').innerText()), 'varianti AI: «Quota giornaliera Cloudflare finita, riprova domani» con il conto delle riuscite');
    if (process.env.TICE_SHOT) await p.screenshot({ path: process.env.TICE_SHOT + '/varianti-ai-quota.png' });
    await p.click('#vai-chiudi'); vRete.quotaDal = 0;

    // 6) annulla: l'immagine in corso finisce e resta, le altre non partono
    vRete.cf.length = 0; vRete.ritardo = 500;
    const vN6 = await vNum();
    await vApri(() => p.evaluate(() => variantiAIRiga(0)));
    await vImp(8, 'cloudflare', '@cf/black-forest-labs/flux-1-schnell');
    await p.click('#vai-avvia'); await p.waitForFunction(() => /Variante 2 di 8/.test(document.getElementById('vai-avanz-testo').textContent), null, { timeout: 15000 });
    await p.click('#vai-annulla'); await vFine('Annullato');
    const vFatte = (await vNum()) - vN6;
    ok(vFatte >= 1 && vFatte <= 3 && vRete.cf.length === vFatte, 'varianti AI: «Annulla» ferma la serie e le immagini già pronte restano (' + vFatte + ' di 8)');
    vRete.ritardo = 0; await p.click('#vai-chiudi');

    // 7) senza immagine in nessuna riga della carta: genera dal testo anche con FLUX.2; il salvataggio dell'editor conserva tutto
    vRete.cf.length = 0;
    await vApri(() => p.evaluate(() => variantiAIRiga(3)));
    await vImp(1, 'cloudflare', '@cf/black-forest-labs/flux-2-klein-4b');
    ok(await p.locator('#vai-rif').isDisabled() && /Nessuna immagine di partenza/.test(await p.locator('#vai-rif-testo').innerText()), 'varianti AI: se la carta non ha ancora un\'immagine il riferimento non si offre');
    await p.click('#vai-avvia'); await vFine('1 variante aggiunta su 1');
    ok(vRete.cf.length === 1 && !vRete.cf[0].images && /^an adult woman dorme/.test(vRete.cf[0].prompt), 'varianti AI: genera dal solo testo («zia dorme» → donna adulta che dorme)');
    await p.click('#vai-chiudi');
    const vTot = await vNum();
    await p.evaluate(() => saveEditorChanges()); await attesa(500);
    ok(await p.evaluate(() => state.savedSets.find((x) => x.id === 'va1').items.length) === vTot && await p.evaluate(() => state.savedSets.find((x) => x.id === 'va1').items.filter((i) => i.url).length) === vTot - 1, 'varianti AI: salvando il set le varianti generate ci sono tutte (' + vTot + ' immagini)');

    // 8) preferenze vecchie: modelli ritirati migrano a uno esistente; le impostazioni mostrano i modelli attuali
    const vMigr = await p.evaluate(() => { localStorage.setItem('nvidia_image_model', 'black-forest-labs/flux.2-dev'); localStorage.removeItem('nvidia_image_model_migrato'); const m = getNvidiaImageModel(); return { m, vecchio: localStorage.getItem('nvidia_image_model_migrato'), elenco: getNvidiaAvailableImageModels().map((x) => x.id) }; });
    ok(vMigr.m === 'black-forest-labs/flux-3-image-klein' && vMigr.vecchio === 'black-forest-labs/flux.2-dev' && !vMigr.elenco.some((x) => /flux\.2-dev|klein-9b|3\.5-large/.test(x)) && vMigr.elenco.includes('black-forest-labs/flux-3-image-klein'), 'impostazioni NVIDIA: FLUX.2 Dev (ritirato) migra a FLUX.3 Image Klein e i ritirati non sono più nell\'elenco');
    await p.evaluate(() => { try { closeEditor(); } catch (e) { /* già chiuso */ } });
    await p.evaluate(() => { openSettings(); switchSettingsTab('images'); });
    await attesa(300);
    const vOptCf = await p.evaluate(() => [...document.querySelectorAll('#cloudflare-model option')].map((o) => o.value));
    ok(vOptCf.length === 6 && vOptCf.includes('@cf/black-forest-labs/flux-2-dev') && vOptCf[0] === '@cf/black-forest-labs/flux-1-schnell', 'impostazioni Cloudflare: elenco dal catalogo (6 modelli, con FLUX.2 Dev)');
    await p.evaluate(() => { try { closeSettings(); } catch (e) { /* niente */ } });
    await p.evaluate(() => { localStorage.removeItem('nvidia_api_key'); localStorage.removeItem('cloudflare_worker_url'); localStorage.removeItem('cloudflare_auth_token'); localStorage.removeItem('nvidia_image_model'); });

    // --- IndexedDB Blob media storage (v6) ---
    const blobRes = await p.evaluate(async () => {
      const makeDataUrl = (mime, fill) => {
        const c = document.createElement('canvas');
        c.width = 16; c.height = 16;
        const ctx = c.getContext('2d');
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, 16, 16);
        return c.toDataURL(mime, 0.88);
      };
      const pngUrl = makeDataUrl('image/png', '#cc3311');
      const webpUrl = makeDataUrl('image/webp', '#1177aa');
      const db = await DB.open();
      const countMedia = () => new Promise((res, rej) => {
        const r = db.transaction('media', 'readonly').objectStore('media').count();
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      const mediaBefore = await countMedia();
      const setId = '__blob_test_set__';
      const legacyId = '__blob_legacy_set__';
      await DB.saveSet({
        id: setId,
        name: 'Test Blob',
        items: [{
          label: 'Rosso',
          url: pngUrl,
          maskedUrl: webpUrl,
          variantUrls: { 1: pngUrl }
        }],
        coverImage: webpUrl
      });
      const rawSet = await new Promise((res, rej) => {
        const r = db.transaction('sets', 'readonly').objectStore('sets').get(setId);
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      const mediaCount1 = await countMedia();
      const mediaSample = await new Promise((res, rej) => {
        const r = db.transaction('media', 'readonly').objectStore('media').getAll();
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      const allBlobsReal = mediaSample.length > 0 && mediaSample.every(m => m.blob instanceof Blob);

      // Hydrated read returns blob: URLs loadable in <img>
      const loaded = await DB.getSet(setId);
      const isBlobUrl = loaded && loaded.items[0].url.startsWith('blob:') && loaded.items[0].maskedUrl.startsWith('blob:') && loaded.coverImage.startsWith('blob:');
      const imgWidth = await new Promise((res) => {
        const im = new Image();
        im.onload = () => res(im.naturalWidth);
        im.onerror = () => res(0);
        im.src = loaded.items[0].url;
      });

      // Re-saving hydrated set must not duplicate blobs
      await DB.saveSet(loaded);
      const mediaCount2 = await countMedia();

      // Materialize restores identical data: URLs
      const mat = await DB.materializeSetDataUrls(loaded);
      const matOk = mat.items[0].url === pngUrl && mat.items[0].maskedUrl === webpUrl && mat.coverImage === webpUrl && mat.items[0].variantUrls[1] === pngUrl;

      // Legacy set written directly with data: URL is migrated
      await new Promise((res, rej) => {
        const tx = db.transaction('sets', 'readwrite');
        tx.objectStore('sets').put({ id: legacyId, name: 'Legacy', items: [{ label: 'Verde', url: makeDataUrl('image/png', '#22aa44') }] });
        tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error);
      });
      const mig = await DB.migrateAllSetsToBlobs();
      const rawLegacy = await new Promise((res, rej) => {
        const r = db.transaction('sets', 'readonly').objectStore('sets').get(legacyId);
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      const legacyMigrated = mig.migratedSets >= 1 && rawLegacy.items[0].url.startsWith('idb-blob://');

      // Delete sets and prune orphan blobs
      await DB.deleteSet(setId);
      await DB.deleteSet(legacyId);
      const pruned = await DB.pruneUnusedMedia();
      const mediaCountAfter = await countMedia();

      return {
        refsOk: rawSet.items[0].url.startsWith('idb-blob://') && rawSet.items[0].maskedUrl.startsWith('idb-blob://') && rawSet.coverImage.startsWith('idb-blob://') && rawSet.items[0].variantUrls[1].startsWith('idb-blob://'),
        dedupOk: (mediaCount1 - mediaBefore) === 2 && mediaCount2 === mediaCount1,
        allBlobsReal,
        isBlobUrl,
        imgWidth,
        matOk,
        legacyMigrated,
        prunedOk: mediaCountAfter === mediaBefore,
        mediaBefore, mediaCount1, mediaCount2, pruned, mediaCountAfter
      };
    });
    ok(blobRes.refsOk && blobRes.allBlobsReal, 'DB Blob v6: set salvato con idb-blob:// e Blob reali in media');
    ok(blobRes.dedupOk, `DB Blob v6: deduplica e ri-salvataggio senza duplicati (${blobRes.mediaCount1} -> ${blobRes.mediaCount2})`);
    ok(blobRes.isBlobUrl && blobRes.imgWidth === 16, `DB Blob v6: getSet restituisce blob: caricabili in <img> (${blobRes.imgWidth}px)`);
    ok(blobRes.matOk, 'DB Blob v6: materializeSetDataUrls ricostruisce i data: URL identici');
    ok(blobRes.legacyMigrated, 'DB Blob v6: migrateAllSetsToBlobs converte set legacy data:');
    ok(blobRes.prunedOk, `DB Blob v6: deleteSet + pruneUnusedMedia rimuove i blob orfani (rimasti: ${blobRes.mediaCountAfter})`);

    await p.setViewportSize({ width: 1100, height: 900 }); await attesa(300);
    ok(errori.length === 0, 'nessun errore di pagina' + (errori.length ? ': ' + errori.join(' | ') : ''));
  } catch (e) { falliti++; console.log('  ✗ interrotta: ' + (process.env.TICE_DEBUG ? (e.message || e) : (e.message || e).split('\n')[0]) + (errori.length ? ' · errori di pagina: ' + errori.join(' | ') : '')); }
  await b.close(); server.close();
  console.log(`\n${n - falliti} riuscite, ${falliti} fallite`);
  process.exit(falliti ? 1 : 0);
})();
