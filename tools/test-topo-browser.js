#!/usr/bin/env node
// Topologia compositiva nel browser vero: dentro/fuori e davanti/dietro disegnate e misurate sui pixel, e il giro del gioco.
// NODE_PATH=/opt/node22/lib/node_modules node tools/test-topo-browser.js 
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const radice = path.join(__dirname, '..');
let n = 0, falliti = 0;
const ok = (c, m) => { n++; if (!c) falliti++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
(async () => {
  const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  const server = http.createServer((q, r) => fs.readFile(path.join(radice, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': tipi[path.extname(q.url.split('?')[0])] || (q.url === '/' ? 'text/html' : 'application/octet-stream') }); r.end(e ? '' : b); }));
  await new Promise((s) => server.listen(0, '127.0.0.1', s));
  const b = await chromium.launch(), errori = [];
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 700 }, serviceWorkers: 'block' });
    p.on('pageerror', (e) => errori.push(e.message));
    await p.goto('http://127.0.0.1:' + server.address().port + '/'); await p.waitForFunction(() => window.TopoScena && typeof renderTopologiaComp === 'function'); await p.waitForTimeout(1200);
    // dentro/fuori e davanti/dietro: la scena composta (js/topo-scena.js), con soggetti a sfondo bianco e un contenitore vero dipinto
    const sc = await p.evaluate(async () => {
      const svg = (b, w = 200, h = 200) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${b}</svg>`);
      const palla = svg('<rect width="200" height="200" fill="#fff"/><circle cx="100" cy="100" r="60" fill="#0000ff"/>');
      const vaso = { label: 'Vaso', url: svg('<path d="M40 60 H160 L140 190 H60Z" fill="#00aa00"/>'), frontMaskUrl: svg('<path d="M40 80 H160 L140 190 H60Z" fill="#00aa00"/>') };
      const conta = (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let blu = 0, verde = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 2] > 150 && d[i] < 60 && d[i + 1] < 60) blu++; if (d[i + 1] > 140 && d[i] < 40 && d[i + 2] < 40) verde++; } return { blu, verde }; };
      const dis = async (rel, contenitore, schermo) => { const r = await TopoScena.disegna({ rel, sogUrl: palla, contenitore, schermo, W: 500, H: 400, seme: 5 }); const c = conta(r.canvas), s = r.info.sog; return { ...c, quota: c.blu / (Math.PI / 4 * s.w * s.h * (r.canvas.width / 500) ** 2), vis: r.info.visibile }; };
      const o = {};
      for (const k of Object.keys(TopoScena.CONTENITORI)) { o['dentro ' + k] = await dis('dentro', k); o['fuori ' + k] = await dis('fuori', k); }
      for (const k of Object.keys(TopoScena.SCHERMI)) { o['dietro ' + k] = await dis('dietro', null, k); o['davanti ' + k] = await dis('davanti', null, k); }
      o['dentro vaso'] = await dis('dentro', { item: vaso }); o['fuori vaso'] = await dis('fuori', { item: vaso });
      return o;
    });
    const intero = Object.entries(sc).filter(([k]) => /^(fuori|davanti)/.test(k)), parte = Object.entries(sc).filter(([k]) => /^dietro|dentro (scatola|cesta|tazza|pentola|secchiello|vasca|vaso)/.test(k));
    ok(intero.length === 19 && intero.every(([, v]) => v.quota > 0.93), 'topologia: fuori e davanti il soggetto si vede intero, senza sfondo bianco (' + intero.filter(([, v]) => v.quota <= 0.93).map(([k, v]) => k + ' ' + v.quota.toFixed(2)) + ')');
    ok(parte.length === 15 && parte.every(([, v]) => v.quota > 0.2 && v.quota < 0.85), 'topologia: dietro e dentro il soggetto si vede in parte, mai tutto né per niente (' + parte.filter(([, v]) => !(v.quota > 0.2 && v.quota < 0.85)).map(([k, v]) => k + ' ' + v.quota.toFixed(2)) + ')');
    ok(sc['dentro vaso'].verde > 1000 && sc['fuori vaso'].verde > sc['dentro vaso'].verde * 0.4, 'topologia: anche un oggetto del set con la parte davanti dipinta fa da contenitore');
    const gio = await p.evaluate(async () => {
      const img = (c) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="30" fill="${c}"/></svg>`);
      const st = document.createElement('div'); st.id = 'prova-topo'; st.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:460px;z-index:99999'; document.body.appendChild(st);
      const prima = state._topoCompState; state._topoCompState = null;
      renderTopologiaComp([{ label: 'uno', url: img('red') }, { label: 'due', url: img('blue') }, { label: 'tre', url: img('green') }], st);
      const tc = state._topoCompState, visti = {}, nomi = new Set();
      for (const pos of ['dentro', 'fuori', 'davanti', 'dietro', 'sopra']) { tc.enabledPositions = [pos]; _topoCompPrepareRound(); _topoCompRender(st); await new Promise((r) => setTimeout(r, 250)); const cv = st.querySelector('canvas'); visti[pos] = cv ? (cv.dataset.relazione || 'semplice') : null; nomi.add(st.lastElementChild.lastElementChild.innerText.trim()); }
      st.style.width = '380px'; tc.enabledPositions = ['dentro']; _topoCompPrepareRound(); _topoCompRender(st); await new Promise((r) => setTimeout(r, 250)); const largo = st.querySelector('canvas').offsetWidth; st.style.width = '560px'; await new Promise((r) => setTimeout(r, 500)); const dopo = st.querySelector('canvas').offsetWidth;
      st.remove(); state._topoCompState = prima; return { visti, nomi: [...nomi].join(' | '), largo, dopo };
    });
    ok(Object.entries(gio.visti).every(([k, v]) => v === (k === 'sopra' ? 'semplice' : k)), 'topologia: ogni turno disegna la sua relazione (' + JSON.stringify(gio.visti) + ' — ' + gio.nomi + ')');
    ok(gio.dopo > gio.largo + 100, 'topologia: se lo spazio cambia la scena si ricompone (' + gio.largo + ' → ' + gio.dopo + ')');
    // l'immagine scontornata, quando c'è, è quella che si usa
    const sco = await p.evaluate(() => _topoCompGetImgUrl({ url: 'a.jpg', maskedUrl: 'ritaglio.png' }));
    ok(sco === 'ritaglio.png', 'topologia: come soggetto si usa la versione scontornata, se c\'è');
    ok(errori.length === 0, 'nessun errore di pagina ' + errori.join(' | '));
  } catch (e) { ok(false, 'interrotta: ' + e.message.split('\n')[0]); }
  await b.close(); server.close();
  console.log(`\n${n} riuscite, ${falliti} fallite`.replace(n + ' riuscite', (n - falliti) + ' riuscite')); process.exit(falliti ? 1 : 0);
})();
