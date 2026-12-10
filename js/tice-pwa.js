/**
 * App installabile e utilizzabile offline (service worker in sw.js).
 *
 * - registra il service worker (solo su http/https: non nell'app desktop,
 *   che carica i file dal disco e funziona già offline);
 * - quando è pronta una versione nuova mostra "Aggiorna";
 * - tiene l'invito all'installazione del browser per il menu della presa dati.
 */
(function () {
    'use strict';
    let invito = null;

    function banda(testo, azione, etichetta) {
        let b = document.getElementById('tice-aggiornamento');
        if (!b) {
            b = document.createElement('div');
            b.id = 'tice-aggiornamento';
            b.className = 'tice-aggiornamento';
            document.body.appendChild(b);
        }
        b.innerHTML = '<span></span><button type="button"></button><button type="button" class="chiudi" aria-label="Più tardi">×</button>';
        b.firstChild.textContent = testo;
        b.children[1].textContent = etichetta;
        b.children[1].onclick = azione;
        b.children[2].onclick = () => b.remove();
    }

    function registra() {
        if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
        let ricaricando = false;
        // Versione nuova attiva: si ricarica appena non c'è un foglio aperto
        // (un modulo a metà o la fine seduta), o quando l'app torna in primo piano
        const tranquillo = () => !document.querySelector('.tice-foglio-sfondo, .modal.open, .modal[style*="flex"]');
        const ricarica = () => {
            if (ricaricando) return;
            if (document.visibilityState === 'visible' && !tranquillo()) { setTimeout(ricarica, 2000); return; }
            ricaricando = true;
            location.reload();
        };
        const giaControllata = !!navigator.serviceWorker.controller;
        navigator.serviceWorker.addEventListener('controllerchange', () => { if (giaControllata) ricarica(); });
        navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
            const proponi = (w) => banda('È disponibile una versione nuova dell\'app.', () => w.postMessage('aggiorna'), 'Aggiorna');
            if (reg.waiting && navigator.serviceWorker.controller) proponi(reg.waiting);
            reg.addEventListener('updatefound', () => {
                const w = reg.installing;
                if (!w) return;
                w.addEventListener('statechange', () => {
                    // "installed" con un controllore attivo = aggiornamento, non prima installazione
                    if (w.state === 'installed' && navigator.serviceWorker.controller) proponi(w);
                });
            });
            // controlla aggiornamenti all'apertura, quando l'app torna in primo piano e ogni 10 minuti
            reg.update().catch(() => {});
            document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
            setInterval(() => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); }, 600000);
        }).catch((e) => console.warn('service worker', e));
    }

    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invito = e; });
    window.addEventListener('appinstalled', () => { invito = null; });

    window.TicePwa = {
        puoInstallare: () => !!invito,
        installata: () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
        installa: async () => {
            if (!invito) return false;
            invito.prompt();
            const r = await invito.userChoice;
            invito = null;
            return r && r.outcome === 'accepted';
        }
    };

    window.forzaAggiornamentoApp = async (versioneOnline) => {
        const statoEl = document.getElementById('app-update-status');
        if (statoEl) statoEl.textContent = 'Aggiornamento forzato in corso...';
        try {
            if ('caches' in window) {
                const chiavi = await caches.keys();
                await Promise.all(chiavi.filter((k) => k.indexOf('tice-app-') === 0).map((k) => caches.delete(k)));
            }
            if ('serviceWorker' in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((r) => r.unregister()));
            }
        } catch (e) {
            console.warn('forzaAggiornamentoApp', e);
        }
        const q = versioneOnline ? '?_v=' + encodeURIComponent(versioneOnline) : '?_v=' + Date.now();
        location.replace(location.pathname + q);
    };

    window.controllaAggiornamentiApp = async () => {
        const badge = document.getElementById('app-version-badge');
        const locale = badge ? badge.textContent.trim() : '';
        const statoEl = document.getElementById('app-update-status');
        const scrivi = (testo, colore, conForza, versioneOnline) => {
            if (!statoEl) { alert(testo); return; }
            statoEl.textContent = '';
            statoEl.style.color = colore || 'var(--text-secondary)';
            const span = document.createElement('span');
            span.textContent = testo + ' ';
            statoEl.appendChild(span);
            if (conForza) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'btn btn-primary';
                btn.style.cssText = 'padding:3px 9px; font-size:0.72rem; margin-left:4px;';
                btn.textContent = 'Forza aggiornamento adesso';
                btn.onclick = () => window.forzaAggiornamentoApp(versioneOnline);
                statoEl.appendChild(btn);
            }
        };

        scrivi('Controllo versione su GitHub...', 'var(--text-secondary)', false);

        if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
            navigator.serviceWorker.getRegistration().then((reg) => {
                if (reg) reg.update().catch(() => {});
            }).catch(() => {});
        }

        let online = '';
        try {
            const resp = await fetch('./version.json?_=' + Date.now(), { cache: 'no-store' });
            if (resp.ok) {
                const data = await resp.json();
                online = String((data && data.versione) || '').trim();
            }
        } catch (_) { /* ripiego su index.html */ }

        if (!online) {
            try {
                const respIdx = await fetch('./index.html?_=' + Date.now(), { cache: 'no-store' });
                if (respIdx.ok) {
                    const html = await respIdx.text();
                    const m = /id="app-version-badge"[^>]*>([^<]+)</.exec(html);
                    if (m && m[1]) online = m[1].trim();
                }
            } catch (_) { /* offline o errore rete */ }
        }

        if (!online) {
            scrivi('Impossibile verificare la versione online (offline o rete bloccata). Versione attuale: ' + (locale || 'sconosciuta') + '.', 'var(--warning-color)', false);
            return;
        }

        if (online === locale) {
            scrivi('Aggiornata: versione attuale ' + locale + ' = online su GitHub (' + online + ').', 'var(--success-color)', false);
        } else {
            scrivi('Nuova versione su GitHub! Attuale: ' + (locale || 'sconosciuta') + ' → Online: ' + online + '.', 'var(--warning-color)', true, online);
        }
    };

    if (document.readyState === 'complete') registra(); else window.addEventListener('load', registra);
})();
