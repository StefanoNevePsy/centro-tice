#!/usr/bin/env node
// Due cose sui set, nel browser vero con il custode finto: togliere le scritte dalle immagini; un set eliminato non torna.
// NODE_PATH=/opt/node22/lib/node_modules node tools/test-set-browser.js   (TICE_SHOT=<cartella> salva le schermate)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('Playwright non installato: prova nel browser saltata.'); process.exit(0); }
const { creaServer } = require('./custode-mock.js');
const foto = process.env.TICE_SHOT;
let n = 0, falliti = 0;
const ok = (c, m) => { n++; if (!c) falliti++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
(async () => {
  const dati = fs.mkdtempSync(path.join(os.tmpdir(), 'tice-set-'));
  const server = creaServer({ porta: 0, dati, statico: path.join(__dirname, '..'), dev: true, proprietario: 'boss@centro.test' });
  await new Promise((s) => server.listen(0, '127.0.0.1', s));
  const url = 'http://127.0.0.1:' + server.address().port + '/', b = await chromium.launch(), errori = [];
  async function disp(nome, tema) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: tema || 'light' });
    await ctx.route(/gstatic\.com|unpkg\.com|jsdelivr\.net|google\.com|googleapis\.com/, (r) => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errori.push(nome + ': ' + e.message)); p.on('dialog', (d) => { console.log('   [dialogo] ' + d.message()); d.accept(); });
    await p.goto(url); await p.waitForTimeout(1200); return p;
  }
  const finche = async (p, fn, arg) => { for (let i = 0; i < 100; i++) { if (await p.evaluate(fn, arg).catch(() => false)) return true; await p.waitForTimeout(100); } return false; };
  const scatta = async (p, nome) => { if (foto) await p.screenshot({ path: path.join(foto, nome + '.png') }); };
  const locali = (p) => p.evaluate(async () => (await DB.getAllSetIds()).map(String).sort());
  const giro = (p) => p.evaluate(async () => { await TiceMaterialiSync.sincronizzaAuto({ forza: true }); });
  // immagini finte come quelle uscite da Gemini: figura, parola sotto, a volte il titolo sopra
  const prepara = (p) => p.evaluate(async () => {
    const fai = (parola, titolo, tre) => { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#c96a2b';
      (tre ? [100, 256, 412] : [256]).forEach((u) => { x.beginPath(); x.ellipse(u, 255, tre ? 60 : 130, tre ? 70 : 120, 0, 0, 7); x.fill(); });
      x.textAlign = 'center'; x.fillStyle = '#222'; x.font = 'bold 48px sans-serif'; if (parola) x.fillText(parola, 256, 470); if (titolo) { x.font = '40px sans-serif'; x.fillText('🐶 ' + titolo, 256, 60); } return c.toDataURL('image/png'); };
    const set = (id, name, items) => ({ id, name, category: '🐶 Animali', modes: ['tact'], date: '1/1/2026', items: items.map((i, k) => Object.assign({ id: id + k }, i)) });
    await DB.saveSet(set('s_animali', 'Animali prova', [{ label: 'Pecora', url: fai('Pecora') }, { label: 'Cavallo', url: fai('Cavallo', 'Animali'), maskedUrl: fai('Cavallo', 'Animali') }, { label: 'Pulcini', url: fai('', '', true) }]));
    await DB.saveSet(set('s_due', 'Set due', [{ label: 'Gatto', url: fai('') }]));
    await DB.saveSet(set('s_tre', 'Set tre', [{ label: 'Lupo', url: fai('') }]));
    await reloadLibrary();
  });
  const scritteIn = (p, id) => p.evaluate(async (id) => { const s = await DB.getSet(id), out = [];
    for (const it of s.items) for (const u of [it.url, it.maskedUrl]) { if (!u) continue; const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); out.push(PulisciImmagini.scritte(PulisciImmagini.analizza(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height)).length); }
    return out; }, id);
  try {
    const A = await disp('A');
    await prepara(A);
    ok((await scritteIn(A, 's_animali')).join() === '1,2,2,0', 'le scritte finte si riconoscono: ' + await scritteIn(A, 's_animali'));
    // --- più set dall'archivio
    A.evaluate(() => pulisciScritteSet(['s_animali', 's_due']));
    await A.waitForFunction(() => /Trovate/.test((document.querySelector('#pu-stato') || {}).textContent || ''));
    ok(await A.locator('.pu-carta').count() === 2, 'propone solo le due immagini con scritte'); await A.waitForTimeout(300); await scatta(A, 'pulisci-molte');
    ok(await A.evaluate(() => { const f = document.querySelector('.pu-foglio'); return f.scrollWidth <= f.clientWidth + 1 && f.getBoundingClientRect().right <= innerWidth + 1; }), 'la finestra sta nel telefono');
    await A.locator('.pu-carta input').first().uncheck(); await A.click('#pu-applica'); await A.waitForSelector('#modal-pulisci-molte', { state: 'detached' });
    ok((await scritteIn(A, 's_animali')).join() === '1,0,0,0', 'corretta solo quella scelta, anche nella versione scontornata: ' + await scritteIn(A, 's_animali'));
    // --- una carta nell'editor: tocco, annulla, pennello, salva
    await A.evaluate(async () => { const s = await DB.getSet('s_animali'); state.editingSetId = s.id; state._editingVariant = 0; state.editingItems = s.items; pulisciEditorItem(0); });
    await A.waitForFunction(() => { const e = document.querySelector('#pu-auto'); return e && !e.hidden; }); await scatta(A, 'pulisci-una');
    const r = await A.locator('#pu-tela').boundingBox(), pt = (x, y) => [r.x + r.width * x, r.y + r.height * y];
    await A.mouse.click(...pt(0.5, 0.5)); ok(/figura/.test(await A.textContent('#pu-nota')) && await A.locator('#pu-ok').isDisabled(), 'toccare la figura non la cancella');
    await A.mouse.click(...pt(0.5, 0.89)); ok(await A.locator('#pu-auto').isHidden() && await A.locator('#pu-ok').isEnabled(), 'un tocco toglie la parola');
    await A.click('#pu-indietro'); ok(await A.locator('#pu-auto').isVisible(), 'Annulla la rimette');
    await A.click('[data-str="gomma"]'); await A.mouse.move(...pt(0.25, 0.89)); await A.mouse.down(); await A.mouse.move(...pt(0.75, 0.89), { steps: 6 }); await A.mouse.up(); await A.locator('#pu-misura input').fill('12');
    await A.mouse.move(...pt(0.25, 0.89)); await A.mouse.down(); await A.mouse.move(...pt(0.75, 0.89), { steps: 6 }); await A.mouse.up(); await scatta(A, 'pulisci-pennello');
    ok(await A.locator('#pu-auto').isHidden(), 'il pennello la cancella'); await A.click('#pu-ok');
    ok(await finche(A, () => !document.querySelector('#modal-pulisci')) && await A.evaluate(() => state.editingItems[0].url.startsWith('data:image/')), 'l\'immagine corretta è nella carta');

    // --- scontornare tutte le mancanti in più set
    const maschere = () => A.evaluate(async () => { const o = []; for (const id of ['s_animali', 's_due', 's_tre', 's_misto']) for (const i of (await DB.getSet(id)).items) o.push(i.maskedUrl || i.variantMaskedUrls ? 1 : 0); return o.join(''); });
    await A.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 200, 200); g.addColorStop(0, '#0033aa'); g.addColorStop(1, '#ffee44'); x.fillStyle = g; x.fillRect(0, 0, 200, 200);
      const gatto = (await DB.getSet('s_due')).items[0].url; await DB.saveSet({ id: 's_misto', name: 'Misto', category: 'x', modes: ['tact'], items: [{ id: 'm0', label: 'Sfumato', url: c.toDataURL() }, { id: 'm1', label: 'Con variante', url: gatto, variantUrls: { 1: gatto } }] }); await reloadLibrary(); });
    const eraMasc = await A.evaluate(async () => DB._blobUrlToId.get((await DB.getSet('s_animali')).items[1].maskedUrl));
    ok(await maschere() === '0100000', 'prima: solo una scontornata (' + await maschere() + ')');
    const scontorna = async (modo) => { A.evaluate(() => scontornaPiuSet(['s_animali', 's_due', 's_tre', 's_misto'])); await A.waitForSelector('#sc-vai'); await A.check(`[value="${modo}"]`); if (modo === 'rapido') await scatta(A, 'scontorna-set'); await A.click('#sc-vai'); await A.waitForFunction(() => /^(Fatto|Fermato|Non riuscito)/.test(document.querySelector('#sc-stato').textContent)); const t = await A.textContent('#sc-stato'); await A.click('#modal-scontorna-set .gi-piede [data-chiudi]'); return t; };
    const r1 = await scontorna('rapido'); ok(await maschere() === '1111101' && /6 immagini.*1 saltata/.test(r1), 'rapido: tutte le mancanti, varianti comprese; salta lo sfondo sfumato — ' + r1);
    ok(await A.evaluate(async () => { const i = (await DB.getSet('s_misto')).items[1]; return !!(i.maskedUrl && i.variantMaskedUrls[1]); }), 'base e variante hanno ognuna il suo scontorno');
    ok(await A.evaluate(async () => DB._blobUrlToId.get((await DB.getSet('s_animali')).items[1].maskedUrl)) === eraMasc, 'quella già scontornata non è stata toccata');
    ok(await A.evaluate(async () => { const i = new Image(); i.src = (await DB.getSet('s_due')).items[0].maskedUrl; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(3, 3, 1, 1).data[3] === 0 && x.getImageData(c.width / 2, c.height / 2, 1, 1).data[3] > 240; }), 'sfondo trasparente, figura piena');
    await A.evaluate(() => { window.__ai = window.aiCutoutDataUrl; window.aiCutoutDataUrl = async (u) => { window.__chiamate = (window.__chiamate || 0) + 1; const c = document.createElement('canvas'); c.width = c.height = 20; c.getContext('2d').fillRect(5, 5, 9, 9); return c.toDataURL(); }; });
    await scontorna('misto'); ok(await maschere() === '1111111' && await A.evaluate(() => window.__chiamate) === 1, 'con l\'AI (finta): solo per quella rimasta');
    await A.evaluate(() => { window.aiCutoutDataUrl = window.__ai; return DB.deleteSet('s_misto').then(reloadLibrary); });

    // --- eliminare un set del centro
    await A.evaluate(() => TiceSync.Auth.accessoDev('boss@centro.test', 'Boss')); await finche(A, () => TiceSync.S.fase === 'chiave');
    await A.evaluate(async () => { await TiceSync.creaChiave(TiceCifra.generaFrase()); }); ok(await finche(A, () => TiceSync.S.fase === 'pronto'), 'A è nel centro');
    await A.waitForTimeout(800);
    await A.evaluate(() => { ['s_animali', 's_due', 's_tre'].forEach((id) => TiceMaterialiSync.segnalaModifica(id)); });
    ok(await finche(A, async () => Object.keys((await TiceSync.chiama('materiali.indice')).sets).length === 3), 'i tre set sono nel centro'); await A.waitForTimeout(500);
    await A.evaluate(async () => { const a = await TiceSync.chiama('accessi.leggi'); a.utenti['prof@centro.test'] = { nome: 'Prof', aule: { principale: 'professionista' }, pazienti: '*', attivo: true, scadenza: null }; await TiceSync.chiama('accessi.salva', { versioneBase: a.version, accessi: a }); });
    const B = await disp('B', 'dark'); await B.evaluate(() => TiceSync.Auth.accessoDev('prof@centro.test', 'Prof')); await finche(B, () => ['attesa', 'pronto'].includes(TiceSync.S.fase));
    let prontoB = false;
    for (let i = 0; i < 12 && !prontoB; i++) { await B.evaluate(() => TiceSync.sincronizza().catch(() => {})); await A.evaluate(() => TiceSync.consegnaOra().catch(() => {})); await B.waitForTimeout(500); prontoB = await B.evaluate(() => TiceSync.S.fase === 'pronto'); }
    const elimina = async (p, id, scelta) => { p.evaluate((id) => deleteSet(id), id); await p.waitForSelector('#modal-elimina-set'); await p.waitForTimeout(150); await scatta(p, 'elimina-' + scelta); await p.click(`#modal-elimina-set [data-el="${scelta}"]`); return finche(p, async (id) => !(await DB.getAllSetIds()).includes(id), id); };
    await giro(A);
    ok(await elimina(A, 's_due', 'qui'), 'A toglie un set solo da qui'); await giro(A); await A.waitForTimeout(300);
    ok(!(await locali(A)).includes('s_due') && await A.evaluate(async () => !!(await TiceSync.chiama('materiali.indice')).sets.s_due), 'dopo la sincronizzazione non torna, e nel centro resta');
    if (prontoB) { await giro(B); ok((await locali(B)).includes('s_tre'), 'B ha i set del centro'); }
    ok(await elimina(A, 's_tre', 'tutti'), 'A elimina un set da tutto il centro'); await giro(A);
    ok(!(await locali(A)).includes('s_tre') && await A.evaluate(async () => !(await TiceSync.chiama('materiali.indice')).sets.s_tre), 'non torna, e nel centro non c\'è più');
    await A.reload(); await finche(A, () => TiceSync.S.fase === 'pronto'); await giro(A); ok(!(await locali(A)).some((x) => x === 's_due' || x === 's_tre'), 'nemmeno dopo aver riaperto l\'app');
    ok(prontoB, 'B è entrato');
    if (prontoB) {
      await B.evaluate(() => TiceMaterialiSync.segnalaModifica('s_tre')); await B.waitForTimeout(3500);
      ok(await B.evaluate(async () => !(await TiceSync.chiama('materiali.indice')).sets.s_tre), 'una modifica di B non lo rimette nel centro');
      B.evaluate(() => TiceMaterialiSync.controllaAggiornamenti({ forza: true })); await B.waitForSelector('.themed-dialog-msg'); await B.waitForTimeout(300); await scatta(B, 'rimosso-dal-centro');
      ok(/Set tre/.test(await B.textContent('.themed-dialog-msg')), 'a B l\'app chiede se toglierlo'); await B.locator('.themed-dialog .btn-primary, .themed-dialog .btn-danger').last().click();
      ok(await finche(B, async () => !(await DB.getAllSetIds()).includes('s_tre')), 'B conferma e il set sparisce');
      B.evaluate(() => deleteSet('s_due')).catch(() => {}); await B.waitForSelector('#modal-elimina-set'); ok(await B.locator('[data-el="tutti"]').count() === 0, 'chi non è amministratore può toglierlo solo da sé'); await B.click('[data-el=""]');
    }
    ok(errori.length === 0, 'nessun errore di pagina' + (errori.length ? ': ' + errori.join(' | ') : ''));
  } catch (e) { falliti++; console.log('  ✗ ' + (e && e.stack || e)); }
  await b.close(); server.close(); fs.rmSync(dati, { recursive: true, force: true });
  console.log(`\n${n} verifiche, ${falliti} fallite`); process.exit(falliti ? 1 : 0);
})();
