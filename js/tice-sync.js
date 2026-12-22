/**
 * Centro TICE — sincronizzazione con il custode (Drive del centro).
 *
 * Il bambino resta nel database dell'app come sempre; questo modulo lo tiene
 * allineato con il Drive del centro:
 *   - ogni salvataggio di un bambino condiviso lo mette in coda; dopo qualche
 *     secondo viene cifrato con la chiave del centro e inviato;
 *   - se nel frattempo un altro dispositivo l'ha salvato, il custode risponde
 *     "conflitto": si scarica la sua versione, si uniscono le due (tice-unisci)
 *     e si riprova;
 *   - periodicamente si scaricano i bambini cambiati altrove e quelli appena
 *     assegnati; quelli non più assegnati spariscono dal dispositivo.
 * Senza rete si lavora come prima: la coda parte quando la rete torna.
 *
 * Configurazione in tice-config.js: { custodeUrl, googleClientId }. Se manca,
 * l'app funziona solo sul dispositivo, come l'app personale.
 */
(function () {
    'use strict';
    const C = window.TiceCifra, U = window.TiceUnisci;
    const cfgApp = () => window.TICE_CONFIG || {};

    // =====================================================================
    // Accesso con Google: solo un "ID token" (chi sei), nessun accesso a Drive
    // o posta dell'utente. Il custode lo verifica a ogni richiesta.
    // =====================================================================
    let Auth_creaSessione = null;
    const Auth = (function () {
        const K_TOKEN = 'tice:token', K_UTENTE = 'tice:utente', K_SESS = 'tice:sessione';
        // Sessione lunga rilasciata dal custode (settimane): evita di rientrare con Google ogni ora
        let sessione = null, chiedendoSessione = null, sessionePer = null;
        try { const x = JSON.parse(localStorage.getItem(K_SESS) || 'null'); if (x && x.token) sessione = x; } catch (e) { /* ok */ }
        const sessioneValida = () => !!sessione && Date.now() < sessione.scade * 1000 - 3600000;
        function chiediSessione(g) {
            if (!Auth_creaSessione || chiedendoSessione || sessionePer === g || cfgApp().dev) return;
            sessionePer = g;
            chiedendoSessione = Auth_creaSessione(g).then((r) => {
                if (r && r.token) { sessione = { token: r.token, scade: r.scade }; try { localStorage.setItem(K_SESS, JSON.stringify(sessione)); } catch (e) { /* ok */ } }
            }, () => { /* custode senza sessioni: si resta con il token di Google */ }).then(() => { chiedendoSessione = null; });
        }
        let token = null, scadenza = 0, utente = null, gis = null, attesa = null, tentativo = null;
        const ascoltatori = [];
        function ErroreAccesso(m) { this.message = m; this.accesso = true; }
        function payload(jwt) {
            try {
                const p = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
                return JSON.parse(decodeURIComponent(atob(p).split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')));
            } catch (e) { return null; }
        }
        function imposta(t, ripristino) {
            const d = payload(t);
            if (!d || !d.email) return false;
            token = t; scadenza = (d.exp || 0) * 1000;
            // un accesso nuovo con Google: la sessione lunga di prima (magari non più valida) non si usa più
            if (!ripristino && sessione) { sessione = null; sessionePer = null; try { localStorage.removeItem(K_SESS); } catch (e) { /* ok */ } }
            utente = { email: String(d.email).toLowerCase(), nome: d.given_name || d.name || d.email };
            try { sessionStorage.setItem(K_TOKEN, t); localStorage.setItem(K_UTENTE, JSON.stringify(utente)); } catch (e) { /* ok */ }
            avvisa();
            return true;
        }
        const avvisa = () => ascoltatori.forEach((f) => { try { f(utente); } catch (e) { console.error(e); } });
        // App desktop: l'accesso passa dal browser di sistema (electron/accesso-google.js),
        // perché Google non lo consente dentro la finestra dell'app.
        const nativo = () => !!(window.ticeNativo && cfgApp().googleDesktopClientId);
        const cfgNativo = () => ({ clientId: cfgApp().googleDesktopClientId, clientSecret: cfgApp().googleDesktopClientSecret || '' });
        async function accediNativo() {
            const r = await window.ticeNativo.accedi(cfgNativo());
            if (!r || !imposta(r.idToken)) throw new ErroreAccesso('Accesso non riuscito.');
            return token;
        }
        const valido = () => !!token && Date.now() < scadenza - 60000;
        function caricaGIS() {
            if (gis) return gis;
            gis = new Promise((ok, ko) => {
                if (window.google && google.accounts && google.accounts.id) return ok();
                const s = document.createElement('script');
                s.src = 'https://accounts.google.com/gsi/client';
                s.async = true;
                s.onload = () => ok();
                s.onerror = () => { gis = null; ko(new ErroreAccesso('Non riesco a raggiungere Google: controlla la connessione.')); };
                document.head.appendChild(s);
            }).then(() => {
                google.accounts.id.initialize({
                    client_id: cfgApp().googleClientId,
                    callback: (r) => {
                        if (!r || !r.credential) return;
                        // tentativo silenzioso (corsia veloce): vale solo il token della persona già collegata, e senza
                        // toccare la sessione lunga del custode; un'altra email si scarta senza cambiare identità
                        if (tentativo) {
                            const t = tentativo; tentativo = null;
                            const d = payload(r.credential), em = d && d.email ? String(d.email).toLowerCase() : '';
                            if (em && em === t.email && imposta(r.credential, true)) t.fine({ esito: 'ok', email: em });
                            else t.fine({ esito: 'diversa', email: em });
                            return;
                        }
                        if (imposta(r.credential) && attesa) { attesa.ok(token); attesa = null; }
                    },
                    auto_select: true, cancel_on_tap_outside: true, use_fedcm_for_prompt: true, itp_support: true,
                    ...(utente && utente.email ? { login_hint: utente.email } : {})
                });
            });
            return gis;
        }
        // App installata (PWA) su telefono: il pulsante di Google apre una finestrella che
        // lì resta bianca. Si usa invece il giro classico: si va alla pagina di Google e
        // si torna qui con il token nell'indirizzo (#id_token=…), che si legge e si cancella.
        const installata = () => { try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true; } catch (e) { return false; } };
        const K_NONCE = 'tice:nonce';
        const indirizzoRitorno = () => location.origin + location.pathname.replace(/index\.html$/, '');
        function accediRitorno() {
            const b = new Uint8Array(16); crypto.getRandomValues(b);
            const nonce = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
            try { localStorage.setItem(K_NONCE, nonce); } catch (e) { /* ok */ }
            const q = new URLSearchParams({ client_id: cfgApp().googleClientId, redirect_uri: indirizzoRitorno(), response_type: 'id_token',
                scope: 'openid email profile', nonce, prompt: 'select_account' });
            if (utente && utente.email) q.set('login_hint', utente.email);
            location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q.toString());
        }
        function leggiRitorno() {
            const h = location.hash || '';
            if (!/(^#|&)(id_token|error)=/.test(h)) return;
            const q = new URLSearchParams(h.slice(1));
            try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* ok */ }
            let nonce = null;
            try { nonce = localStorage.getItem(K_NONCE); localStorage.removeItem(K_NONCE); } catch (e) { /* ok */ }
            const t = q.get('id_token'), d = t && payload(t);
            if (t && d && nonce && d.nonce === nonce && d.aud === cfgApp().googleClientId) imposta(t);
        }
        function inizia() {
            if (!cfgApp().dev && cfgApp().googleClientId) leggiRitorno();
            try {
                const t = !token && sessionStorage.getItem(K_TOKEN);
                if (t) imposta(t, true);
                if (!utente) { const u = JSON.parse(localStorage.getItem(K_UTENTE) || 'null'); if (u && u.email) utente = u; }
                if (cfgApp().dev) token = sessionStorage.getItem(K_TOKEN + ':dev') || token;
            } catch (e) { /* ok */ }
            if (!cfgApp().dev && cfgApp().googleClientId && !nativo()) caricaGIS().catch(() => { /* offline */ });
            return utente;
        }
        function pulsante(el) {
            if (cfgApp().dev) return Promise.resolve();
            if (nativo()) {
                el.innerHTML = '<button type="button" class="bt primario"><i class="fa-brands fa-google"></i> Accedi con Google</button>' +
                    '<p class="sotto piccolo" style="margin:8px 0 0">Si apre il browser: dopo l\'accesso torna da solo qui.</p>';
                el.querySelector('button').onclick = () => {
                    el.querySelector('p').textContent = 'Completa l\'accesso nel browser…';
                    accediNativo().catch((e) => { el.querySelector('p').textContent = e.message; });
                };
                return Promise.resolve();
            }
            if (installata()) {
                el.innerHTML = '<button type="button" class="bt primario"><i class="fa-brands fa-google"></i> Accedi con Google</button>';
                el.querySelector('button').onclick = accediRitorno;
                return Promise.resolve();
            }
            return caricaGIS().then(() => google.accounts.id.renderButton(el, {
                type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: 'it',
                width: Math.min(320, el.clientWidth || 320)
            }));
        }
        function accessoDev(email, nome) {
            if (!cfgApp().dev) return false;
            email = email.trim().toLowerCase();
            token = 'dev:' + email + '|' + (nome || email.split('@')[0]);
            scadenza = Date.now() + 365 * 86400000;
            utente = { email, nome: nome || email.split('@')[0] };
            try { sessionStorage.setItem(K_TOKEN + ':dev', token); localStorage.setItem(K_UTENTE, JSON.stringify(utente)); } catch (e) { /* ok */ }
            avvisa();
            return true;
        }
        // Token valido; se è scaduto (dura un'ora) prova a rinnovarlo in silenzio.
        function prendi() {
            if (cfgApp().dev) return token ? Promise.resolve(token) : Promise.reject(new ErroreAccesso('Serve l\'accesso.'));
            if (sessioneValida()) return Promise.resolve(sessione.token);
            if (valido()) { chiediSessione(token); return Promise.resolve(token); }
            return rinnovaGoogle();
        }
        // Un ID token di Google nuovo (anche se la sessione lunga del custode è ancora valida): serve alla
        // corsia veloce per collegare Firebase con lo stesso account, senza un secondo accesso visibile.
        function rinnovaGoogle() {
            if (cfgApp().dev) return Promise.resolve(token);
            if (nativo()) {
                return window.ticeNativo.token(cfgNativo()).then((r) => {
                    if (r && imposta(r.idToken)) return token;
                    throw new ErroreAccesso('Accesso scaduto: rientra con Google.');
                }, (e) => { if (e && e.accesso) throw e; throw new Error('Non riesco a rinnovare l\'accesso: controlla la connessione.'); });
            }
            return caricaGIS().then(() => new Promise((ok, ko) => {
                attesa = { ok };
                const timer = setTimeout(() => { if (attesa) { attesa = null; ko(new ErroreAccesso('Accesso scaduto: rientra con Google.')); } }, 8000);
                google.accounts.id.prompt((n) => {
                    const saltato = (n.isNotDisplayed && n.isNotDisplayed()) || (n.isSkippedMoment && n.isSkippedMoment());
                    if (saltato && attesa) { clearTimeout(timer); attesa = null; ko(new ErroreAccesso('Accesso scaduto: rientra con Google.')); }
                });
            }));
        }
        // Un tentativo silenzioso (One Tap con FedCM e auto_select: di solito compare solo «Accesso come …», senza click)
        // di ottenere un ID token Google per la persona già collegata. Non lancia mai errori e non mostra niente di suo.
        // Esiti: ok | diversa (email diversa: token scartato) | non-mostrato | annullato | scaduto | non-disponibile | errore
        const ambienteNativo = () => { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } };
        const silenziosoDisponibile = () => !cfgApp().dev && !!cfgApp().googleClientId && !nativo() && !ambienteNativo() && !!window.isSecureContext;
        function accessoSilenzioso(email) {
            email = String(email || '').toLowerCase();
            if (!email || !silenziosoDisponibile()) return Promise.resolve({ esito: 'non-disponibile' });
            return caricaGIS().then(() => new Promise((ok) => {
                let chiuso = false, timer = null;
                const t = { email, fine: (r) => {
                    if (chiuso) return; chiuso = true; clearTimeout(timer);
                    if (tentativo === t) tentativo = null;
                    ok(r);
                } };
                if (tentativo) tentativo.fine({ esito: 'annullato' });
                tentativo = t;
                timer = setTimeout(() => t.fine({ esito: 'scaduto' }), 45000);
                try {
                    google.accounts.id.prompt((n) => {
                        if (n.isNotDisplayed && n.isNotDisplayed()) t.fine({ esito: 'non-mostrato', motivo: n.getNotDisplayedReason && n.getNotDisplayedReason() });
                        else if (n.isSkippedMoment && n.isSkippedMoment()) t.fine({ esito: 'annullato', motivo: n.getSkippedReason && n.getSkippedReason() });
                        else if (n.isDismissedMoment && n.isDismissedMoment() && n.getDismissedReason && n.getDismissedReason() !== 'credential_returned') t.fine({ esito: 'annullato', motivo: n.getDismissedReason() });
                    });
                } catch (e) { t.fine({ esito: 'errore' }); }
            }), () => ({ esito: 'errore' }));
        }
        // L'ID token di Google ancora valido (non quello della sessione del custode), o null
        function idToken() { return !cfgApp().dev && valido() ? token : null; }
        function invalida() {
            token = null; scadenza = 0; sessione = null;
            try { localStorage.removeItem(K_SESS); } catch (e) { /* ok */ }
            try { sessionStorage.removeItem(K_TOKEN); sessionStorage.removeItem(K_TOKEN + ':dev'); } catch (e) { /* ok */ }
        }
        function esci() {
            invalida(); utente = null;
            try { localStorage.removeItem(K_UTENTE); } catch (e) { /* ok */ }
            if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
            if (nativo()) window.ticeNativo.esci().catch(() => {});
            avvisa();
        }
        function scartaSessione(usato) {
            if (!sessione || usato !== sessione.token) return false;
            sessione = null; try { localStorage.removeItem(K_SESS); } catch (e) { /* ok */ }
            return valido();
        }
        return { inizia, pulsante, accessoDev, scartaSessione, token: prendi, idToken, rinnovaGoogle, accessoSilenzioso, silenziosoDisponibile, utente: () => utente, haToken: () => cfgApp().dev ? !!token : (valido() || sessioneValida()), invalida, esci, alCambio: (f) => ascoltatori.push(f), ErroreAccesso };
    })();

    // =====================================================================
    // Chiamate al custode
    // =====================================================================
    function ErroreRete(m) { this.message = m; this.rete = true; }
    function ErroreCustode(codice, m, extra) { this.codice = codice; this.message = m || codice; this.extra = extra || null; this.custode = true; }
    const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const nuovoRid = () => {
        const b = new Uint8Array(12);
        crypto.getRandomValues(b);
        return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    };
    // Apps Script ogni tanto perde la risposta (404 "unable to open the file"),
    // risponde con una pagina d'errore o e' occupato: si riprova da soli.
    // Ogni chiamata ha un identificativo che resta uguale nei tentativi, cosi'
    // se l'azione era gia' stata fatta il custode restituisce la risposta di
    // allora invece di rifarla.
    const RIPETIBILE = (e) => (e && e.rete) || (e && e.custode && (e.codice === 'occupato' || e.codice === 'interno'));
    const ATTESE = [1500, 4000, 9000, 15000];
    // Letture e registrazioni brevi: Apps Script risponde in pochi secondi, quindi
    // se una risposta si perde per strada non si aspettano minuti prima di riprovare.
    // Le scritture pesanti (salvataggi, materiali, cambio chiave) tengono il margine lungo.
    const BREVI = new Set(['io', 'pazienti.elenco', 'pazienti.leggi', 'paziente.leggi', 'dispositivo.registra', 'dispositivo.chiave',
        'dispositivi.elenco', 'modalita.leggi', 'turni.leggi', 'cifratura.leggi', 'paziente.versioni', 'paziente.versione', 'accessi.leggi']);
    // Quanto ci mette il custode a rispondere: per ogni chiamata il tempo totale (andata e
    // ritorno) e, se il custode lo dice, quello passato dentro di lui (`ms`). Il resto e'
    // rete e avvio di Apps Script. Si tengono le ultime 50 misure per tipo, sul dispositivo.
    const Velocita = (() => {
        const K = 'tice_velocita', MAX = 50;
        const TIPO = { 'sincronizza.stato': 'controllo', 'paziente.salva': 'salvataggio', 'paziente.crea': 'salvataggio',
            'paziente.archivia': 'salvataggio', 'turni.salva': 'salvataggio' };
        let m = null;
        const carica = () => {
            if (m) return m;
            let x = null;
            try { x = JSON.parse(localStorage.getItem(K) || 'null'); } catch (e) { /* senza memoria */ }
            m = { controllo: [], salvataggio: [] };
            if (x && typeof x === 'object') ['controllo', 'salvataggio'].forEach((t) => {
                if (Array.isArray(x[t])) m[t] = x[t].filter((e) => e && Number.isFinite(e.tot)).slice(-MAX);
            });
            return m;
        };
        const media = (l) => l.reduce((a, b) => a + b, 0) / l.length;
        const mediana = (l) => { const o = l.slice().sort((a, b) => a - b), k = o.length >> 1; return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2; };
        // le fasi del lavoro del custode (attesa del lucchetto, letture, scritture, cache…) si tengono in forma compatta
        const NUM = ['attesaLock', 'letture', 'scritture', 'cache', 'altro', 'nLetture', 'nScritture', 'nDrive'];
        function compatta(f) {
            if (!f || typeof f !== 'object') return null;
            const o = {};
            NUM.forEach((k) => { o[k] = Number.isFinite(f[k]) ? Math.round(f[k]) : 0; });
            o.file = Array.isArray(f.file) ? f.file.filter((x) => typeof x === 'string').slice(0, 6).map((x) => x.slice(0, 60)) : [];
            return o;
        }
        function registra(azione, tot, interno, opz, fasi) {
            const tipo = (opz && opz.tipo) || TIPO[azione];
            if (!tipo || !Number.isFinite(tot) || (opz && opz.misura === false)) return;
            const e = { t: Date.now(), tot: Math.round(tot), int: Number.isFinite(interno) ? Math.round(interno) : null };
            const fc = compatta(fasi);
            if (fc) { e.fasi = fc; e.az = azione; }
            const l = carica()[tipo];
            l.push(e); if (l.length > MAX) l.splice(0, l.length - MAX);
            try { localStorage.setItem(K, JSON.stringify(m)); } catch (x) { /* solo una comodita' */ }
            if (opz && typeof opz.misura === 'function') { try { opz.misura(e); } catch (x) { /* solo avviso */ } }
        }
        // n, tempo medio e mediano, e quanta parte e' il custode (media sulle sole misure che lo dicono)
        function riepilogo(tipo) {
            const l = carica()[tipo] || [];
            if (!l.length) return null;
            const tot = l.map((e) => e.tot), conInt = l.filter((e) => e.int !== null);
            const r = { n: l.length, medio: media(tot), mediano: mediana(tot), ultimo: l[l.length - 1].tot, custode: null, rete: null };
            if (conInt.length) {
                r.custode = media(conInt.map((e) => e.int));
                r.rete = Math.max(0, media(conInt.map((e) => e.tot)) - r.custode);
            }
            return r;
        }
        // le ultime `n` misure di un tipo (le piu' recenti prima), con le fasi se il custode le ha date
        const ultime = (tipo, n) => (carica()[tipo] || []).slice(-n).reverse();
        const azzera = () => { m = { controllo: [], salvataggio: [] }; try { localStorage.removeItem(K); } catch (e) { /* ok */ } };
        return { registra, riepilogo, azzera, ultime };
    })();
    const adesso = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

    async function chiama(azione, dati, opzioni) {
        const o = Object.assign({ attesaMax: BREVI.has(azione) ? 45000 : undefined }, opzioni || {});
        const tentativi = o.tentativi || 4, rid = nuovoRid();
        for (let n = 1; ; n++) {
            try { return await chiamaUnaVolta(azione, dati, rid, o.attesaMax, undefined, o); }
            catch (e) {
                const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
                if (!RIPETIBILE(e) || offline || n >= tentativi) throw e;
                if (o.suTentativo) { try { o.suTentativo(n + 1, tentativi, e); } catch (x) { /* solo avviso */ } }
                const base = ATTESE[Math.min(n - 1, ATTESE.length - 1)];
                await attendi(base + Math.random() * base * 0.3);
            }
        }
    }
    Auth_creaSessione = (g) => chiamaUnaVolta('sessione.crea', {}, nuovoRid(), 45000, g);
    async function chiamaUnaVolta(azione, dati, rid, attesaMax, tokenFisso, opzMisura) {
        const cfg = cfgApp();
        const url = cfg.custodeUrl;
        if (!url) throw new ErroreCustode('non-configurato', 'Il custode non è configurato (tice-config.js).');
        const fallback = (cfg.custodeFallbackUrl && cfg.custodeFallbackUrl !== url) ? cfg.custodeFallbackUrl : '';
        const token = tokenFisso || await Auth.token();
        const attesaPrincipale = fallback ? Math.min(attesaMax || 45000, 45000) : attesaMax;
        try {
            return await _chiamaUrl(url, azione, dati, rid, attesaPrincipale, token, opzMisura);
        } catch (e) {
            // Fallback automatico (solo su errori di rete/timeout/5xx, mai su permessi o regole cliniche)
            if (fallback && (e instanceof ErroreRete)) {
                return await _chiamaUrl(fallback, azione, dati, rid, attesaMax, token, opzMisura);
            }
            throw e;
        }
    }
    async function _chiamaUrl(url, azione, dati, rid, attesaMax, token, opzMisura) {
        // Apps Script chiude ogni esecuzione dopo 6 minuti: oltre non arriva piu' niente
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), attesaMax || 330000) : null;
        let r, testo;
        const t0 = adesso();
        try {
            // text/plain evita la richiesta preliminare CORS, che Apps Script non gestisce
            r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ v: 1, token, azione, rid, dati: dati || {} }), redirect: 'follow', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
            // Apps Script consegna il risultato del POST da un indirizzo temporaneo:
            // se si perde solo quella consegna, la si richiede (GET) senza rifare il POST
            let consegna = null;
            try { const u = new URL(r.url); if (r.redirected && u.protocol === 'https:' && u.hostname === 'script.googleusercontent.com') consegna = u.href; } catch (e) { /* niente consegna */ }
            for (let t = 0; consegna && [404, 429, 500, 502, 503, 504].includes(r.status) && t < 3; t++) {
                await attendi(600 * (t + 1));
                r = await fetch(consegna, { method: 'GET', redirect: 'follow', cache: 'no-store', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined });
            }
            testo = r.ok ? await r.text() : '';
        } catch (e) {
            throw new ErroreRete(e && e.name === 'AbortError' ? 'Il custode non ha risposto in tempo.' : 'Nessuna connessione con il custode.');
        } finally { if (timer) clearTimeout(timer); }
        if (!r.ok) throw new ErroreRete('Il custode non risponde (HTTP ' + r.status + ').');
        let j;
        try { j = JSON.parse(testo); } catch (e) { throw new ErroreRete('Risposta del custode non leggibile.'); }
        if (!j || typeof j !== 'object') throw new ErroreRete('Risposta del custode non leggibile.');
        if (!j.ok) {
            if (j.errore === 'non-autenticato') {
                // rifiutata la sessione lunga ma c'è un accesso Google valido: si scarta solo lei e si riprova
                if (Auth.scartaSessione(token)) throw new ErroreRete('sessione scaduta: riprovo con l\'accesso Google');
                Auth.invalida(); throw new Auth.ErroreAccesso(j.messaggio);
            }
            throw new ErroreCustode(j.errore, j.messaggio, j.extra);
        }
        // la risposta di "sono attivo" (GET): la richiesta non è arrivata, si riprova
        if (!('dati' in j)) throw new ErroreRete('Il custode non ha ricevuto la richiesta: riprovo.');
        Velocita.registra(azione, adesso() - t0, typeof j.ms === 'number' ? j.ms : null, opzMisura, j.fasi);
        return j.dati;
    }

    // =====================================================================
    // Memoria della sincronizzazione (IndexedDB a parte)
    //   pazienti: pid → { version, base }   base = ultima copia sincronizzata
    //   meta: 'coda' → [pid...], 'io' → ultimo profilo, 'cfg' → config chiave
    // =====================================================================
    function apriDb() {
        return new Promise((ok, ko) => {
            const r = indexedDB.open('tice-sync', 1);
            r.onupgradeneeded = () => { r.result.createObjectStore('pazienti'); r.result.createObjectStore('meta'); };
            r.onsuccess = () => ok(r.result);
            r.onerror = () => ko(r.error);
        });
    }
    async function mem(store, modo, fn) {
        const d = await apriDb();
        return new Promise((ok, ko) => {
            const t = d.transaction(store, modo), req = fn(t.objectStore(store));
            t.oncomplete = () => { d.close(); ok(req && req.result); };
            t.onerror = () => { d.close(); ko(t.error); };
        });
    }
    const rec = (pid) => mem('pazienti', 'readonly', (s) => s.get(pid));
    const tuttiRec = () => mem('pazienti', 'readonly', (s) => s.getAll()).then((v) => v || []);
    const scriviRec = (pid, r) => mem('pazienti', 'readwrite', (s) => s.put(Object.assign({ id: pid }, r), pid));
    const togliRec = (pid) => mem('pazienti', 'readwrite', (s) => s.delete(pid));
    const meta = (k) => mem('meta', 'readonly', (s) => s.get(k));
    const scriviMeta = (k, v) => mem('meta', 'readwrite', (s) => s.put(v, k));

    // =====================================================================
    // Stato
    // =====================================================================
    const AULA_BASE = 'principale';
    const S = {
        fase: 'spento',     // spento | fuori | chiave (admin: frase) | attesa (chiave in arrivo) | pronto
        io: null, cfg: null, chiave: null, chiavi: {}, dispositivi: null,
        condivisi: new Set(), coda: new Set(),
        // bambini «non dell'aula»: chi li ha creati e con chi sono condivisi (dall'elenco del custode)
        info: {}, nuoviRiservati: new Set(),
        // aula di ogni bambino del centro (dall'elenco del custode); quelle nuove sono nell'aula scelta
        aulaDi: {},
        lavoro: false, errore: null, ultimo: null, etichette: {}
    };
    const ascolta = [];
    function cambiato(cosa) { ascolta.forEach((f) => { try { f(cosa, S); } catch (e) { console.error(e); } }); }
    const pronto = () => S.fase === 'pronto' && !!S.chiave;

    // Salvataggi fatti dalla sincronizzazione stessa: non devono rimettersi in coda
    let daSync = false;
    async function salvaLocale(p) {
        daSync = true;
        try { await DB.savePatient(p); } finally { daSync = false; }
        if (typeof state !== 'undefined') {
            const i = state.patients.findIndex((x) => x.id === p.id);
            if (i >= 0) state.patients[i] = p; else state.patients.push(p);
        }
    }
    async function togliLocale(pid) {
        daSync = true;
        try { await DB.deletePatient(pid); } finally { daSync = false; }
        if (typeof state !== 'undefined') {
            state.patients = state.patients.filter((x) => x.id !== pid);
            if (state.activePatientId === pid) state.activePatientId = null;
        }
        try { localStorage.removeItem('tice_bozza_' + pid); } catch (e) { /* ok */ }
    }
    async function leggiLocale(pid) {
        const tutti = await DB.getAllPatients();
        return tutti.find((x) => x.id === pid) || null;
    }

    // ---------- coda ----------
    let timerCoda = null;
    async function inCoda(pid) {
        S.coda.add(pid);
        await scriviMeta('coda', [...S.coda]);
        cambiato('coda');
        clearTimeout(timerCoda);
        timerCoda = setTimeout(() => sincronizza({ soloCoda: true }), corsiaVeloce() ? 800 : 2500);   // con la corsia veloce gli altri vedono la modifica quasi subito
    }
    function agganciaDB() {
        if (DB._ticeSync) return;
        DB._ticeSync = true;
        const salva = DB.savePatient.bind(DB), togli = DB.deletePatient.bind(DB);
        DB.savePatient = async (p) => {
            const r = await salva(p);
            if (!daSync && p && S.condivisi.has(p.id)) inCoda(p.id);
            return r;
        };
        DB.deletePatient = async (pid) => {
            const r = await togli(pid);
            if (!daSync && S.condivisi.has(pid)) {
                // Tolto da questo dispositivo: per tutti lo archivia solo un admin
                S.condivisi.delete(pid);
                S.coda.delete(pid);
                await togliRec(pid);
                await scriviMeta('coda', [...S.coda]);
                if (S.io && S.io.permessi && S.io.permessi.eliminaPazienti) {
                    chiama('paziente.archivia', { id: pid }).catch((e) => console.warn('archiviazione', e));
                }
                cambiato('pazienti');
            }
            return r;
        };
    }

    // ---------- cifratura del paziente ----------
    const aadP = (pid) => 'tice:paziente:' + pid;
    const aadE = (pid) => 'tice:etichetta:' + pid;
    async function buste(p) {
        return {
            busta: await C.cifra(S.chiave, S.cfg.kid, p, aadP(p.id)),
            etichetta: await C.cifra(S.chiave, S.cfg.kid, { nome: p.name || '', categoria: p.category || '' }, aadE(p.id))
        };
    }
    // Ogni busta dice con quale chiave è cifrata: dopo un cambio di chiave le
    // versioni vecchie si aprono con quella di allora (solo sui dispositivi admin).
    function chiavePer(busta) {
        const k = busta && S.chiavi[busta.kid];
        if (k) return k;
        const e = new Error('Questi dati sono cifrati con una chiave del centro precedente, che questo dispositivo non ha.');
        e.senzaChiave = busta && busta.kid;
        throw e;
    }
    const apri = async (record) => C.decifra(chiavePer(record.busta), record.busta, aadP(record.id));

    // ---------- invio ----------
    async function spingi(pid) {
        for (let tentativo = 0; tentativo < 4; tentativo++) {
            const p = await leggiLocale(pid);
            if (!p) { S.coda.delete(pid); return; }
            if (U.assegnaId(p)) await salvaLocale(p);
            const istantanea = U.stabile(p);
            const r = await rec(pid);
            const b = await buste(p);
            try {
                let nuovaVersione;
                if (!r || !r.version) {
                    const aulaN = S.aulaDi[pid] || aulaAttiva();
                    nuovaVersione = (await chiama('paziente.crea', Object.assign({ id: pid }, b, S.nuoviRiservati.has(pid) ? { riservato: true } : {}, conAule() ? { aula: aulaN } : {}))).version;
                    S.aulaDi[pid] = aulaN;
                    if (S.nuoviRiservati.delete(pid)) { S.info[pid] = { riservato: true, creatoDa: S.io && S.io.email, condivisi: [] }; await scriviMeta('nuoviRiservati', [...S.nuoviRiservati]); await scriviMeta('info', S.info); }
                } else {
                    nuovaVersione = (await chiama('paziente.salva', Object.assign({ id: pid, versioneBase: r.version }, b))).version;
                }
                await scriviRec(pid, { version: nuovaVersione, base: JSON.parse(istantanea) });
                // Corsia veloce: la stessa busta, subito, anche agli altri dispositivi (mai un errore per chi salva)
                try { if (window.TiceVeloce && TiceVeloce.app && TiceVeloce.app.attiva()) TiceVeloce.app.pubblica({ pid, version: nuovaVersione, busta: b.busta }); } catch (e) { /* solo una corsia in più */ }
                // Se intanto il bambino è stato modificato di nuovo, resta in coda
                const ora = await leggiLocale(pid);
                if (!ora || U.stabile(ora) === istantanea) S.coda.delete(pid);
                return;
            } catch (e) {
                if (!(e.custode && e.codice === 'conflitto' && e.extra && e.extra.attuale)) throw e;
                // Un altro dispositivo ha salvato: si unisce e si riprova
                const attuale = e.extra.attuale;
                const remoto = await apri(attuale);
                const unito = U.unisci(r && r.base, p, remoto);
                await salvaLocale(unito);
                await scriviRec(pid, { version: attuale.version, base: remoto });
                cambiato('paziente:' + pid);
            }
        }
        throw new Error('Troppi salvataggi contemporanei su questo bambino: riprovo più tardi.');
    }

    // ---------- ricezione ----------
    // Il custode legge più bambini per richiesta; uno alla volta se è di una versione precedente
    async function applicaRemoto(record, r) {
        let remoto;
        try { remoto = await apri(record); }
        catch (e) { if (e.senzaChiave) { S.condivisi.add(record.id); return; } throw e; }   // in ricifratura: si riprova dopo
        const locale = await leggiLocale(record.id);
        let nuovo = remoto;
        if (locale && (S.coda.has(record.id) || !r)) {
            nuovo = U.unisci(r && r.base, locale, remoto);
            if (!U.uguali(nuovo, remoto)) S.coda.add(record.id);
        }
        await salvaLocale(nuovo);
        await scriviRec(record.id, { version: record.version, base: remoto });
        S.condivisi.add(record.id);
        // cifrato con una chiave precedente (un riservato non lo ricifra chi ha cambiato la chiave): lo si ricifra qui
        if (S.cfg && record.busta && record.busta.kid !== S.cfg.kid && pronto()) S.coda.add(record.id);
        cambiato('paziente:' + record.id);
    }
    let leggeAGruppi = true;
    async function leggiRecord(ids) {
        if (leggeAGruppi) {
            try { return await chiama('pazienti.leggi', { ids }); }
            catch (e) { if (!(e && e.custode && e.codice === 'richiesta-non-valida' && /Azione sconosciuta/.test(e.message))) throw e; leggeAGruppi = false; }
        }
        return [await chiama('paziente.leggi', { id: ids[0] })];
    }
    const etiFirme = {};   // etichetta cifrata già letta, per non decifrarla a ogni giro
    let ultimoTira = 0;
    async function tira(pronto0) {
        ultimoTira = Date.now();
        const elenco = pronto0 || await chiama('pazienti.elenco');
        const visti = new Set();
        const recs = await tuttiRec();
        const perId = {};
        recs.forEach((r) => { perId[r.id] = r; });
        const daLeggere = [];
        const info = {};
        for (const v of elenco) {
            visti.add(v.id);
            if (v.riservato) info[v.id] = { riservato: true, creatoDa: v.creatoDa, condivisi: v.condivisi || [] };
            S.aulaDi[v.id] = v.aula || AULA_BASE;
            const firma = JSON.stringify(v.etichetta);
            if (etiFirme[v.id] !== firma || !S.etichette[v.id]) {
                try { S.etichette[v.id] = await C.decifra(chiavePer(v.etichetta), v.etichetta, aadE(v.id)); etiFirme[v.id] = firma; } catch (e) { S.etichette[v.id] = { nome: '(in attesa della chiave)' }; delete etiFirme[v.id]; }
            }
            const r = perId[v.id];
            if (v.eliminato) {
                if (r || S.condivisi.has(v.id)) { await togliLocale(v.id); await togliRec(v.id); S.condivisi.delete(v.id); cambiato('pazienti'); }
                continue;
            }
            if (r && r.version >= v.version) { S.condivisi.add(v.id); continue; }
            daLeggere.push(v.id);
        }
        // a gruppi: con molti bambini (primo accesso) sono poche richieste invece di una per bambino
        S.scaricati = { fatti: 0, totale: daLeggere.length };
        if (daLeggere.length) cambiato('stato');
        try {
            let resto = daLeggere.slice();
            while (resto.length) {
                const gruppo = resto.slice(0, 25);
                const arrivati = await leggiRecord(gruppo);
                for (const record of arrivati) await applicaRemoto(record, perId[record.id]);
                // il custode risponde nell'ordine chiesto, salta chi non c'è più e si ferma a risposta piena:
                // fino all'ultimo arrivato sono tutti sistemati, gli altri si chiedono al giro dopo
                const ultimo = arrivati.length ? gruppo.indexOf(arrivati[arrivati.length - 1].id) : -1;
                resto = resto.slice(ultimo < 0 ? gruppo.length : ultimo + 1);
                S.scaricati.fatti = daLeggere.length - resto.length;
                cambiato('stato');
            }
        } finally { S.scaricati = null; cambiato('stato'); }
        // Non più assegnati (o tolti dal custode): la copia locale va via
        for (const r of recs) {
            if (visti.has(r.id)) continue;
            await togliLocale(r.id);
            await togliRec(r.id);
            S.condivisi.delete(r.id);
            S.coda.delete(r.id);
            cambiato('pazienti');
        }
        await scriviMeta('coda', [...S.coda]);
        S.info = info; await scriviMeta('info', info);
        await scriviMeta('aulaDi', S.aulaDi);
    }

    // ---------- ciclo ----------
    let incorso = null;
    let ultimoGiro = 0;      // l'ultima sincronizzazione completa con il custode (ms)
    const corsiaVeloce = () => { try { return !!(window.TiceVeloce && TiceVeloce.app && TiceVeloce.app.attiva()); } catch (e) { return false; } };
    let statoUnico = true;   // il custode conosce «sincronizza.stato» (se no si torna alle due richieste)
    let ultimiControlli = 0;
    function sincronizza(opz) {
        if (!pronto()) return Promise.resolve(false);
        if (incorso) return incorso.then(() => sincronizza(opz));
        S.lavoro = true; cambiato('stato');
        incorso = (async () => {
            try {
                // Ruolo, chiave attuale: possono essere cambiati da un'altra parte
                // profilo ed elenco in una richiesta sola (custode aggiornato); l'elenco arriva solo se è cambiato
                let elencoPronto = null, impronta = null, nienteDiNuovo = false;
                if (!(opz && opz.soloCoda)) {
                    let io = null;
                    if (statoUnico) {
                        try {
                            const st = await chiama('sincronizza.stato', { impronta: S.coda.size ? '' : (S.improntaElenco || '') });
                            io = st.io; impronta = st.impronta; elencoPronto = st.elenco; nienteDiNuovo = !st.elenco;
                        } catch (e) { if (!(e && e.custode && e.codice === 'richiesta-non-valida' && /Azione sconosciuta/.test(e.message))) throw e; statoUnico = false; }
                    }
                    if (!io) io = await chiama('io');
                    if (!io || typeof io !== 'object') throw new ErroreRete('Risposta del custode incompleta.');
                    S.io = io; await scriviMeta('io', io);
                    await aggiornaPersone();
                    if (!S.cfg || io.kid !== S.cfg.kid) { await preparaCentro(true); if (!pronto()) return false; }
                }
                const inviati = S.coda.size;
                for (const pid of [...S.coda]) await spingi(pid);
                if (inviati) await scriviMeta('coda', [...S.coda]);
                if (!(opz && opz.soloCoda)) {
                    // dopo un invio l'elenco letto prima non vale più: lo si richiede
                    if (nienteDiNuovo && !inviati) ultimoTira = Date.now();
                    else { S.improntaElenco = null; await tira(inviati ? null : elencoPronto); if (!inviati && impronta) S.improntaElenco = impronta; }
                }
                for (const pid of [...S.coda]) await spingi(pid);   // quanto unito in ricezione
                await scriviMeta('coda', [...S.coda]);
                // dispositivi in attesa della chiave e dizionario delle modalità cambiano di rado:
                // si chiedono all'accesso e poi ogni 10 minuti, non a ogni sincronizzazione
                if (!(opz && opz.soloCoda)) {
                    const aspetta = S.io && S.io.inAttesa;
                    if (aspetta > 0 || (aspetta === undefined && Date.now() - ultimiControlli > 600000)) await consegnaChiavi();
                    if (Date.now() - ultimiControlli > 600000) { ultimiControlli = Date.now(); await leggiModalita(); }
                }
                S.errore = null;
                S.ultimo = new Date().toISOString();
                ultimoGiro = Date.now();
                return true;
            } catch (e) {
                if (e && e.custode && e.codice === 'chiave-cambiata') {
                    // un admin ha cambiato la chiave: si prende la nuova e si riprova al giro dopo
                    try { await preparaCentro(true); } catch (x) { gestisciErrore(x); }
                    return false;
                }
                gestisciErrore(e);
                return false;
            } finally {
                S.lavoro = false; incorso = null; cambiato('stato');
            }
        })();
        return incorso;
    }
    function gestisciErrore(e) {
        console.warn('sincronizzazione', e);
        if (e && e.accesso) { S.errore = e.message; S.fase = 'fuori'; }
        else if (e && e.custode && NEGATI.includes(e.codice)) {
            S.errore = null; S.fase = 'fuori'; S.negato = e.message;
            confermaNegato(e.codice);
        }
        else S.errore = (e && e.message) || String(e);
    }
    // Accesso tolto o scaduto: i dati del centro non restano su questo
    // dispositivo. Ma una sola risposta non basta: si richiede al custode chi
    // sei e si cancella solo se lo conferma; altrimenti (era un intoppo) si
    // riparte da soli. Un nuovo accesso aspetta che la cancellazione finisca.
    const NEGATI = ['non-autorizzato', 'disattivato', 'scaduto'];
    let verifica = null, pulizia = null;
    function confermaNegato(codice) {
        if (verifica) return verifica;
        verifica = (async () => {
            await attendi(2500);
            let ancora = false;
            try { await chiama('io'); } catch (e) { ancora = !!(e && e.custode && NEGATI.includes(e.codice)); if (!ancora) throw e; }
            if (ancora) {
                pulizia = cancellaDatiCentro().finally(() => { pulizia = null; });
                await pulizia;
                S.fase = 'fuori';
                cambiato('pazienti'); cambiato('stato');
            } else await preparaCentro();
        })().catch((e) => console.warn('verifica dell\'accesso', codice, e)).finally(() => { verifica = null; });
        return verifica;
    }
    // Accesso a tempo: passata la data, i dati del centro lasciano il dispositivo
    // anche senza rete (il custode intanto ha già revocato la chiave)
    const oggiQui = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    async function controllaScadenza() {
        const sc = S.io && S.io.scadenza;
        if (!sc || oggiQui() <= sc || pulizia) return false;
        pulizia = cancellaDatiCentro().finally(() => { pulizia = null; });
        await pulizia;
        S.fase = 'fuori';
        S.negato = 'Il tuo accesso è scaduto il ' + sc.split('-').reverse().join('/') + ': i dati del centro sono stati tolti da questo dispositivo.';
        cambiato('pazienti'); cambiato('stato');
        return true;
    }
    const CHIAVI_AI_CAMPI = ['gemini_api_key', 'pollinations_api_key', 'nvidia_api_key', 'cloudflare_worker_url', 'cloudflare_auth_token'];
    const CHIAVI_AI_META = 'tice_chiavi_ai_condivise';
    const AAD_CHIAVI_AI = 'tice:chiavi-ai';
    let _chiaviAiCaricateKid = null;

    function leggiChiaviAiLocali() {
        const out = {};
        for (const k of CHIAVI_AI_CAMPI) {
            try {
                const v = (localStorage.getItem(k) || '').trim();
                if (v) out[k] = v;
            } catch (e) { /* ignore */ }
        }
        return out;
    }
    function pulisciChiaviAiCondivise() {
        try {
            const raw = localStorage.getItem(CHIAVI_AI_META);
            if (!raw) return;
            const list = JSON.parse(raw);
            if (Array.isArray(list)) {
                list.forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } });
            }
            localStorage.removeItem(CHIAVI_AI_META);
        } catch (e) { /* ignore */ }
    }
    async function salvaChiaviAi(mappaOpz) {
        if (!S.chiave || !S.cfg || !eAdmin()) return null;
        const mappa = mappaOpz || leggiChiaviAiLocali();
        const busta = await C.cifra(S.chiave, S.cfg.kid, mappa, AAD_CHIAVI_AI);
        const r = await chiama('chiaviAi.salva', { busta });
        try { localStorage.setItem(CHIAVI_AI_META, JSON.stringify(Object.keys(mappa))); } catch (e) { /* ignore */ }
        return r;
    }
    async function caricaChiaviAi(forza) {
        if (!S.chiave || !S.cfg) return false;
        if (!forza && _chiaviAiCaricateKid === S.cfg.kid) return true;
        _chiaviAiCaricateKid = S.cfg.kid;
        try {
            const r = await chiama('chiaviAi.leggi', {}, { tentativi: 2 });
            if (r && r.busta) {
                const dati = await C.decifra(chiavePer(r.busta), r.busta, AAD_CHIAVI_AI);
                if (dati && typeof dati === 'object') {
                    const applicate = [];
                    for (const k of CHIAVI_AI_CAMPI) {
                        if (typeof dati[k] === 'string' && dati[k].trim()) {
                            try { localStorage.setItem(k, dati[k].trim()); applicate.push(k); } catch (e) { /* ignore */ }
                        }
                    }
                    try { localStorage.setItem(CHIAVI_AI_META, JSON.stringify(applicate)); } catch (e) { /* ignore */ }
                    return true;
                }
            } else if (eAdmin()) {
                const loc = leggiChiaviAiLocali();
                if (Object.keys(loc).length > 0) {
                    await salvaChiaviAi(loc);
                    return true;
                }
            }
        } catch (e) {
            _chiaviAiCaricateKid = null;
        }
        return false;
    }

    async function cancellaDatiCentro() {
        for (const r of await tuttiRec()) { await togliLocale(r.id); await togliRec(r.id); }
        S.condivisi.clear(); S.coda.clear();
        await scriviMeta('coda', []);
        await scriviMeta('io', null);
        persone = []; await scriviMeta('persone', null);
        pulisciChiaviAiCondivise();
        _chiaviAiCaricateKid = null;
        await C.dimenticaTutto();
        S.chiave = null; S.chiavi = {}; S.io = null;
    }

    // ---------- chiave del centro su questo dispositivo ----------
    const eAdmin = () => !!(S.io && S.io.permessi && S.io.permessi.gestisciAccessi);
    function nomeDispositivo() {
        const ua = navigator.userAgent || '';
        const so = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
        const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
        const tipo = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'tablet' : /Mobile|iPhone/.test(ua) ? 'telefono' : 'computer';
        return `${br} · ${so || '?'} · ${tipo}`;
    }
    /** Chiede al custode la chiave consegnata a questo dispositivo da un admin. */
    async function ottieniChiave() {
        const d = await C.dispositivo();
        await chiama('dispositivo.registra', { id: d.id, nome: nomeDispositivo(), pubblica: d.pubblica });
        const r = await chiama('dispositivo.chiave', { id: d.id });
        const busta = S.cfg && r.chiavi && r.chiavi[S.cfg.kid];
        if (!busta) return false;
        // Gli admin la ricevono esportabile (per consegnarla ad altri), gli altri no;
        // chi non è admin tiene solo la chiave attuale.
        const k = await C.riceviChiave(busta, d.privata, eAdmin());
        await C.ricordaChiave(S.cfg.kid, k, !eAdmin());
        S.chiavi = await C.portachiavi();
        return true;
    }
    function aggiornaFase() {
        S.chiave = S.cfg ? S.chiavi[S.cfg.kid] || null : null;
        // senza sapere chi sei non si entra
        if (!S.io) { S.fase = 'fuori'; return; }
        S.fase = S.chiave ? 'pronto' : (eAdmin() ? 'chiave' : 'attesa');
    }
    /** Gli admin consegnano la chiave ai dispositivi delle persone abilitate che la aspettano. */
    async function consegnaChiavi() {
        if (!eAdmin() || !S.chiave || !S.chiave.extractable) return 0;
        const el = await chiama('dispositivi.elenco');
        S.dispositivi = el;
        let n = 0;
        for (const d of el) {
            if (d.abilitato || !d.personaAbilitata) continue;
            try {
                const busta = await C.consegnaA(d.pubblica, S.chiave);
                await chiama('dispositivi.abilita', { id: d.id, kid: S.cfg.kid, chiave: busta, pubblica: d.pubblica });
                d.abilitato = true;
                n++;
            } catch (e) { console.warn('consegna della chiave', d.id, e); }
        }
        if (n) cambiato('dispositivi');
        return n;
    }

    // ---------- nomi delle persone ----------
    // Le persone del centro (email -> nome attuale), tenute in cache: i nomi scritti nei dati
    // (sedute, note, turni) sono copie, e si mostra sempre quello di «Persone e accessi».
    let persone = [];
    const minuscola = (e) => String(e || '').trim().toLowerCase();
    /** Il nome attuale di una persona del centro; se non la conosco, il ripiego (o l'email). */
    function nomePersona(email, ripiego) {
        const e = minuscola(email);
        if (e) {
            const x = persone.find((q) => minuscola(q.email) === e);
            // un «nome» uguale all'email vuol dire che non ne ha uno assegnato
            if (x && x.nome && minuscola(x.nome) !== e) return x.nome;
            if (S.io && minuscola(S.io.email) === e && S.io.nome) return S.io.nome;
            if (x && x.nome) return ripiego != null && ripiego !== '' ? ripiego : x.nome;
        }
        return ripiego != null && ripiego !== '' ? ripiego : (email || '');
    }
    /** L'email della persona del centro con questo nome (confronto esatto, senza maiuscole), o ''. */
    function emailDiNome(nome) {
        const n = String(nome || '').trim().toLowerCase();
        if (!n) return '';
        const l = persone.filter((q) => String(q.nome || '').trim().toLowerCase() === n);
        if (l.length === 1) return l[0].email;
        if (!l.length && S.io && String(S.io.nome || '').trim().toLowerCase() === n) return S.io.email;
        return '';
    }
    const tokenOperatori = (t) => String(t || '').split('+').map((x) => x.trim()).filter(Boolean);
    /** Per un testo «Anna + Luca»: le email in parallelo ai nomi ('' per chi non è del centro); [] se nessuno lo è. */
    function emailOperatori(testo) {
        const l = tokenOperatori(testo).map(emailDiNome);
        return l.some(Boolean) ? l : [];
    }
    /** Chi ha svolto una seduta, coi nomi attuali quando la seduta ricorda le email. */
    function nomiSeduta(sed) {
        const l = tokenOperatori(sed && sed.operatore);
        const em = (sed && sed.operatoriEmail) || [];
        return l.map((n, i) => (em[i] ? nomePersona(em[i], n) : n));
    }
    /** L'autore di una nota col nome attuale. Le note di seduta riportano chi ha svolto (non chi scrive). */
    function autoreNota(n) {
        if (!n) return '';
        if (n.operatoriEmail && n.operatoriEmail.length) return nomiSeduta({ operatore: n.autore, operatoriEmail: n.operatoriEmail }).join(' + ');
        if (n.email && n.tag !== 'seduta') return nomePersona(n.email, n.autore);
        return n.autore || '';
    }
    async function aggiornaPersone() {
        try {
            const l = await chiama('persone.elenco', undefined, { tentativi: 1, attesaMax: 20000 });
            if (!Array.isArray(l)) return false;
            const prima = JSON.stringify(persone);
            persone = l.map((x) => ({ email: x.email, nome: x.nome, aule: x.aule }));
            if (JSON.stringify(persone) !== prima) { await scriviMeta('persone', persone); cambiato('persone'); }
            return true;
        } catch (e) { return false; }
    }

    // ---------- avvio, accesso, chiave ----------
    // una preparazione alla volta: all'accesso partono sia l'avvio sia l'ascolto del login
    let preparando = null;
    function preparaCentro(senzaSincronizzare) {
        if (!preparando) preparando = preparaCentroUnaVolta(senzaSincronizzare).finally(() => { preparando = null; });
        return preparando;
    }
    async function preparaCentroUnaVolta(senzaSincronizzare) {
        if (pulizia) await pulizia.catch(() => {});
        S.io = await chiama('io');
        await scriviMeta('io', S.io);
        leggiModalita().catch(() => {});
        S.cfg = !S.io.cifratura ? null : S.io.cfg !== undefined ? S.io.cfg : await chiama('cifratura.leggi');
        await scriviMeta('cfg', S.cfg);
        S.chiavi = await C.portachiavi();
        S.negato = null;
        aggiornaFase();
        if (S.cfg && !S.chiave) { await ottieniChiave(); aggiornaFase(); }
        if (S.chiave) {
            notificaChiave();
            caricaChiaviAi().catch(() => {});
        }
        else if (S.cfg) C.dispositivo().then((d) => chiama('dispositivo.registra', { id: d.id, nome: nomeDispositivo(), pubblica: d.pubblica })).catch(() => {});
        cambiato('stato');
        if (S.fase === 'pronto' && !senzaSincronizzare) sincronizza();
    }
    // I giri periodici partono subito, anche prima dell'accesso: al primo accesso
    // su un dispositivo nuovo devono già esserci (chiave da ricevere, prima sincronizzazione)
    function avviaCicli() {
        setInterval(() => {
            controllaScadenza();
            if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
            if (S.fase === 'attesa' || S.fase === 'chiave') return;   // la chiave si controlla più spesso, qui sotto
            // con la corsia veloce le modifiche arrivano da sole: il custode si controlla ogni 5 minuti, come verifica
            if (corsiaVeloce() && Date.now() - ultimoGiro < 280000 && !S.coda.size) return;
            sincronizza();
        }, 90000);
        // In attesa della chiave: si ricontrolla ogni 15 secondi (poi ogni minuto),
        // anche sui dispositivi degli amministratori, che possono anche inserirla a mano
        let controlli = 0, controllando = false;
        setInterval(() => {
            if ((S.fase !== 'attesa' && S.fase !== 'chiave') || controllando) return;
            if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
            // i primi 3 minuti ogni 5 secondi (qualcuno sta aspettando davanti allo schermo), poi ogni 15, poi ogni minuto
            controlli++;
            if (controlli > 36 && controlli <= 156 && controlli % 3) return;
            if (controlli > 156 && controlli % 12) return;
            controllando = true;
            preparaCentro().catch(gestisciErrore).finally(() => { controllando = false; });
        }, 5000);
        // Mentre si prende una seduta o si guarda un programma, le modifiche dei colleghi
        // (attività nuove, target cambiati) arrivano entro una ventina di secondi
        setInterval(() => {
            if (!pronto() || incorso || document.visibilityState !== 'visible' || navigator.onLine === false) return;
            const v = window.TiceHome && TiceHome.attuale ? TiceHome.attuale().vista : '';
            if (!['seduta', 'programma'].includes(v) || Date.now() - ultimoTira < (corsiaVeloce() ? 280000 : 18000)) return;
            sincronizza();
        }, 5000);
        window.addEventListener('online', () => sincronizza());
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizza({ soloCoda: false }); });
    }
    async function avvia() {
        if (!cfgApp().custodeUrl) { S.fase = 'spento'; cambiato('stato'); return; }
        agganciaDB();
        avviaCicli();
        S.coda = new Set((await meta('coda')) || []);
        S.info = (await meta('info')) || {};
        S.aulaDi = (await meta('aulaDi')) || {};
        S.nuoviRiservati = new Set((await meta('nuoviRiservati')) || []);
        (await tuttiRec()).forEach((r) => S.condivisi.add(r.id));
        const u = Auth.inizia();
        if (!u) { S.fase = 'fuori'; cambiato('stato'); return; }
        // Senza rete si lavora con quanto già noto: profilo e chiave ricordati
        S.io = await meta('io');
        persone = (await meta('persone')) || [];
        S.cfg = await meta('cfg');
        S.modalita = (await meta('modalita')) || null;
        S.chiavi = await C.portachiavi();
        if (S.io && S.io.email === u.email) aggiornaFase(); else if (!preparando) S.fase = 'fuori';
        await controllaScadenza();
        cambiato('stato');
        try { await preparaCentro(); } catch (e) { gestisciErrore(e); cambiato('stato'); }
    }
    Auth.alCambio(async (u) => {
        if (!u) return;
        if (S.fase === 'fuori' || (S.io && S.io.email !== u.email)) {
            try { await preparaCentro(); } catch (e) { gestisciErrore(e); cambiato('stato'); }
        }
    });

    /** Prima configurazione (admin): la frase la conoscono solo gli admin. */
    async function creaChiave(frase, preparata) {
        const { cfg, chiave } = preparata || await C.nuovaConfigurazione(frase, true);
        S.cfg = await chiama('cifratura.imposta', { cifratura: cfg });
        await C.ricordaChiave(S.cfg.kid, chiave);
        await C.salvaFrase(frase);
        await scriviMeta('cfg', S.cfg);
        S.chiavi = await C.portachiavi();
        S.io.cifratura = true; S.io.kid = S.cfg.kid;
        aggiornaFase();
        cambiato('stato');
        sincronizza();
    }
    /** Solo admin: la frase attuale, o quella di una chiave precedente per le versioni vecchie. */
    async function inserisciChiave(frase, kid) {
        if (!S.cfg) S.cfg = await chiama('cifratura.leggi');
        const c = kid && kid !== S.cfg.kid ? (S.cfg.precedenti || []).find((x) => x.kid === kid) : S.cfg;
        if (!c) throw new Error('Chiave sconosciuta.');
        const chiave = await C.apriConFrase(frase, c, true);
        await C.ricordaChiave(c.kid, chiave);
        if (c === S.cfg) await C.salvaFrase(frase);
        await scriviMeta('cfg', S.cfg);
        S.chiavi = await C.portachiavi();
        aggiornaFase();
        cambiato('stato');
        sincronizza();
    }
    /**
     * Cambio della chiave del centro (admin): chi aveva la vecchia non apre più
     * niente di nuovo. Tutti i bambini vengono ricifrati con la nuova; i
     * dispositivi abilitati la ricevono di nuovo, quelli tolti no.
     */
    async function cambiaChiave(frase, preparata, avanzamento) {
        if (!eAdmin()) throw new Error('Solo un amministratore può cambiare la chiave.');
        await sincronizza();
        const vecchia = S.cfg.kid;
        const cfg = await chiama('cifratura.imposta', { cifratura: preparata.cfg, sostituisci: true, kidAttuale: vecchia });
        S.cfg = cfg;
        await scriviMeta('cfg', cfg);
        await C.ricordaChiave(cfg.kid, preparata.chiave);
        await C.salvaFrase(frase);
        S.chiavi = await C.portachiavi();
        aggiornaFase();
        cambiato('stato');
        const elenco = await chiama('pazienti.elenco');
        let i = 0, saltati = 0;
        for (const v of elenco) {
            if (avanzamento) avanzamento(++i, elenco.length);
            for (let t = 0; t < 4; t++) {
                const r0 = await chiama('paziente.leggi', { id: v.id });
                if (r0.busta.kid === cfg.kid) break;
                let p;
                try { p = await apri(r0); } catch (e) { if (e.senzaChiave) { saltati++; break; } throw e; }
                const b = await buste(p);
                try {
                    const r = await chiama('paziente.salva', Object.assign({ id: v.id, versioneBase: r0.version }, b));
                    if (await rec(v.id)) await scriviRec(v.id, { version: r.version, base: p });
                    break;
                } catch (e) { if (!(e.custode && e.codice === 'conflitto')) throw e; }
            }
        }
        await consegnaChiavi();
        cambiato('stato');
        return { bambini: elenco.length, saltati };
    }
    const mostraFrase = () => (eAdmin() ? C.frase() : Promise.resolve(null));
    // Dizionario delle modalità del centro (nomi dei programmi nei quaderni →
    // modalità e categorie). Un custode non ancora aggiornato non lo conosce:
    // allora resta quello di serie e lo si dice a chi prova a modificarlo.
    async function leggiModalita() {
        try {
            const d = await chiama('modalita.leggi', {}, { tentativi: 1 });
            S.modalitaAssenti = false;
            if (!S.modalita || d.version !== S.modalita.version) { S.modalita = d; await scriviMeta('modalita', d); cambiato('modalita'); }
        } catch (e) {
            if (e && e.custode && e.codice === 'richiesta-non-valida') S.modalitaAssenti = true;
        }
        return S.modalita;
    }
    async function aggiornaModalita(aggiunte) {
        if (S.modalitaAssenti) throw new ErroreCustode('da-aggiornare', 'Il custode del centro va aggiornato per condividere le modalità.');
        const d = await chiama('modalita.aggiorna', aggiunte);
        S.modalita = d; await scriviMeta('modalita', d); cambiato('modalita');
        return d;
    }

    // Turni: una busta per settimana (chiave = lunedì) e una per le persone.
    // Si legge l'ultima versione, si applica la modifica, si salva; se nel
    // frattempo qualcuno ha salvato si rilegge e si riapplica.
    // ogni aula ha i suoi turni: la busta è legata all'aula (le altre non la potrebbero scambiare)
    const aadT = (k) => 'tice:turni:' + (aulaAttiva() === AULA_BASE ? '' : aulaAttiva() + ':') + k;
    const cacheT = (k) => 'turni:' + (aulaAttiva() === AULA_BASE ? '' : aulaAttiva() + ':') + k;
    const conAulaT = (d) => Object.assign(d, conAule() && aulaAttiva() !== AULA_BASE ? { aula: aulaAttiva() } : {});
    async function leggiTurni(k) {
        try {
            const r = await chiama('turni.leggi', conAulaT({ chiave: k }), { tentativi: 2 });
            if (r.busta && !S.chiavi[r.busta.kid]) {
                throw new Error(S.chiave ? 'Questi turni sono cifrati con una chiave del centro precedente, che questo dispositivo non ha.'
                    : 'La chiave del centro non è ancora arrivata su questo dispositivo: la consegna un amministratore aprendo l\'app.');
            }
            const dati = r.busta ? await C.decifra(chiavePer(r.busta), r.busta, aadT(k)) : null;
            const x = { version: r.version || 0, dati, aggiornatoDa: r.aggiornatoDa || null };
            await scriviMeta(cacheT(k), x);
            return x;
        } catch (e) {
            if (e && e.custode && e.codice === 'richiesta-non-valida' && /sconosciuta/i.test(e.message)) {
                throw new ErroreCustode('da-aggiornare', 'Il custode del centro va aggiornato per usare i turni.');
            }
            // senza rete: l'ultima copia vista su questo dispositivo
            const vecchia = await meta(cacheT(k));
            if (vecchia && (e.rete || (typeof navigator !== 'undefined' && navigator.onLine === false))) return Object.assign({ offline: true }, vecchia);
            throw e;
        }
    }
    async function modificaTurni(k, fn) {
        if (!S.chiave || !S.cfg) throw new Error('Manca la chiave del centro su questo dispositivo.');
        for (let i = 0; i < 5; i++) {
            const cur = await leggiTurni(k);
            if (cur.offline) throw new ErroreRete('Senza connessione i turni si possono solo guardare.');
            const nuovo = fn(cur.dati ? JSON.parse(JSON.stringify(cur.dati)) : null);
            const busta = await C.cifra(S.chiave, S.cfg.kid, nuovo, aadT(k));
            try {
                const r = await chiama('turni.salva', conAulaT({ chiave: k, busta, versioneBase: cur.version }));
                await scriviMeta(cacheT(k), { version: r.version, dati: nuovo });
                cambiato('turni');
                return nuovo;
            } catch (e) {
                if (!(e.custode && e.codice === 'conflitto')) throw e;
            }
        }
        throw new Error('Troppe modifiche contemporanee ai turni: riprova.');
    }

    // ---------- aule ----------
    // Con un custode che conosce le aule, ogni persona ha un ruolo per aula e lavora su un'aula alla volta
    // (scelta su questo dispositivo): elenco dei bambini, nuovi bambini e turni sono di quell'aula.
    const conAule = () => !!(S.io && S.io.aule && (S.io.funzioni || []).indexOf('aule') >= 0);
    const auleMie = () => (conAule() ? S.io.aule : {});
    function aulaAttiva() {
        const mie = Object.keys(auleMie());
        if (!mie.length) return AULA_BASE;
        let a = null;
        try { a = localStorage.getItem('tice_aula'); } catch (e) { /* niente */ }
        return a && mie.indexOf(a) >= 0 ? a : (mie.indexOf(AULA_BASE) >= 0 ? AULA_BASE : mie[0]);
    }
    function impostaAula(a) {
        try { localStorage.setItem('tice_aula', a); } catch (e) { /* niente */ }
        cambiato('pazienti'); cambiato('turni');
    }
    const aulaDi = (pid) => S.aulaDi[pid] || null;
    // i permessi nell'aula del bambino (per quelli solo su questo dispositivo: nell'aula attiva)
    function puoIn(pid, cosa) {
        if (!S.io) return true;
        if (!conAule()) return !S.io.permessi || !!S.io.permessi[cosa];
        const x = auleMie()[aulaDi(pid) || aulaAttiva()];
        return !!(x && x.permessi && x.permessi[cosa]);
    }
    async function spostaAula(pid, aula) {
        const v = await chiama('paziente.aula', { id: pid, aula });
        S.aulaDi[pid] = v.aula || AULA_BASE;
        await scriviMeta('aulaDi', S.aulaDi);
        await sincronizza();
        return v;
    }

    /** Più bambini in un'altra aula, poi una sola sincronizzazione. Restituisce quanti sono stati spostati. */
    async function spostaAule(pids, aula) {
        let n = 0;
        for (const pid of pids) { const v = await chiama('paziente.aula', { id: pid, aula }); S.aulaDi[pid] = v.aula || AULA_BASE; n++; }
        await scriviMeta('aulaDi', S.aulaDi);
        await sincronizza();
        return n;
    }

    /** A mano, da un amministratore: consegna subito la chiave ai dispositivi che la aspettano. */
    async function consegnaOra() {
        if (!eAdmin()) throw new Error('La chiave la consegnano gli amministratori.');
        if (!S.chiave || !S.chiave.extractable) throw new Error('Su questo dispositivo la chiave è arrivata già pronta e non si può consegnare: inseriscila una volta da «Mostra la chiave», oppure usa il dispositivo su cui l\'hai creata.');
        const n = await consegnaChiavi();
        const inAttesa = (S.dispositivi || []).filter((d) => !d.abilitato && d.personaAbilitata).length;
        if (S.io) S.io.inAttesa = inAttesa;
        cambiato('stato');
        return { consegnate: n, inAttesa };
    }

    async function dispositivi() { S.dispositivi = await chiama('dispositivi.elenco'); return S.dispositivi; }
    async function togliDispositivo(id) { await chiama('dispositivo.togli', { id }); return dispositivi(); }
    /** Porta sul Drive del centro un bambino che finora era solo su questo dispositivo. */
    async function condividi(pid, opz) {
        if (!pronto()) throw new Error('Questo dispositivo non ha ancora la chiave del centro.');
        if (opz && opz.riservato) { S.nuoviRiservati.add(pid); await scriviMeta('nuoviRiservati', [...S.nuoviRiservati]); }
        S.condivisi.add(pid);
        // l'aula è quella su cui si sta lavorando adesso, anche se l'invio parte più tardi (senza rete, cambio d'aula)
        if (conAule() && !S.aulaDi[pid]) { S.aulaDi[pid] = aulaAttiva(); await scriviMeta('aulaDi', S.aulaDi); }
        await scriviRec(pid, { version: 0, base: null });
        await inCoda(pid);
        return sincronizza({ soloCoda: true });
    }
    /** Dell'aula o «solo mio», e con chi è condiviso. */
    async function condivisione(pid, riservato, condivisi) {
        const v = await chiama('paziente.condivisione', { id: pid, riservato: !!riservato, condivisi: condivisi || [] });
        if (v.riservato) S.info[pid] = { riservato: true, creatoDa: v.creatoDa, condivisi: v.condivisi || [] }; else delete S.info[pid];
        await scriviMeta('info', S.info);
        cambiato('pazienti');
        return v;
    }
    async function esci(cancellaDati) {
        if (cancellaDati) await cancellaDatiCentro();
        await scriviMeta('io', null);
        Auth.esci();
        S.io = null; S.fase = 'fuori';
        cambiato('stato'); cambiato('pazienti');
    }
    /** Riporta un bambino a una versione precedente (diventa la versione attuale). */
    async function ripristina(pid, version) {
        await sincronizza();
        const vecchia = await apri(await chiama('paziente.versione', { id: pid, version }));
        await salvaLocale(vecchia);
        await inCoda(pid);
        await sincronizza({ soloCoda: true });
        cambiato('paziente:' + pid);
    }
    // «Misura ora»: tre controlli di novita' di fila, come quelli che l'app fa da sola
    // (se l'elenco e' aggiornato il custode risponde «niente di nuovo»). Non cambia niente.
    async function misuraControlli(quanti) {
        const n = quanti || 3, fatte = [];
        const opz = { tentativi: 1, attesaMax: 45000, misura: (e) => fatte.push(e) };
        let imp = S.improntaElenco || '';
        let azione = 'sincronizza.stato';
        if (!imp) {
            // un primo giro (non contato) per sapere com'e' l'elenco: i successivi sono i «niente di nuovo»
            try { imp = ((await chiama('sincronizza.stato', { impronta: '' }, { tentativi: 1, attesaMax: 45000, misura: false })) || {}).impronta || ''; }
            catch (e) { if (e && e.custode && e.codice === 'richiesta-non-valida') azione = 'io'; else throw e; }
        }
        for (let i = 0; i < n; i++) {
            if (azione === 'io') await chiama('io', undefined, Object.assign({ tipo: 'controllo' }, opz));
            else {
                try { await chiama('sincronizza.stato', { impronta: imp }, opz); }
                catch (e) { if (i === 0 && e && e.custode && e.codice === 'richiesta-non-valida') { azione = 'io'; i--; continue; } throw e; }
            }
        }
        return fatte;
    }
    async function versioni(pid) { return chiama('paziente.versioni', { id: pid }); }
    async function anteprimaVersione(pid, version) { return apri(await chiama('paziente.versione', { id: pid, version })); }

    // ---------- per la corsia veloce (js/tice-veloce.js) ----------
    // Tutto quello che la corsia veloce può chiedere alla sincronizzazione, e niente di più.
    let tuttiLive = Promise.resolve();
    async function versioneLocale(pid) { const r = await rec(pid); return (r && r.version) || 0; }
    /**
     * Una modifica arrivata in tempo reale (la busta è quella del custode, versione `versione`): si apre e si
     * unisce come quando arriva dal custode. Il custode resta la verifica: al giro dopo si converge comunque.
     */
    function applicaLive(pid, versione, busta) {
        const lavoro = tuttiLive.then(async () => {
            if (!pronto()) return false;
            if (incorso) { try { await incorso; } catch (e) { /* il giro ha avuto un problema suo */ } }
            const r = await rec(pid);
            if (r && r.version >= versione) return false;
            const eraNuovo = !S.condivisi.has(pid);
            const prima = S.coda.has(pid);
            await applicaRemoto({ id: pid, version: versione, busta }, r);
            if (S.coda.has(pid) && !prima) { await scriviMeta('coda', [...S.coda]); inCoda(pid); }
            if (eraNuovo) sincronizza({ soloCoda: false });      // un bambino nuovo: l'elenco e le etichette dal custode
            return true;
        });
        tuttiLive = lavoro.catch(() => {});
        return lavoro.catch((e) => { console.warn('modifica in tempo reale', pid, e); return false; });
    }
    /** La chiave consegnata da un amministratore tramite la corsia veloce: la stessa cosa di ottieniChiave. */
    async function chiaveRicevuta(bustaB64, kid) {
        if (!S.cfg || S.cfg.kid !== kid || S.chiave) return false;
        const d = await C.dispositivo();
        const k = await C.riceviChiave(bustaB64, d.privata, eAdmin());
        await C.ricordaChiave(S.cfg.kid, k, !eAdmin());
        S.chiavi = await C.portachiavi();
        aggiornaFase();
        cambiato('stato');
        if (S.fase === 'pronto') sincronizza();
        return true;
    }
    const cifraChiaveA = (pubblica) => C.consegnaA(pubblica, S.chiave);
    /** Allinea il custode a una consegna fatta con la corsia veloce (chi l'ha ricevuta e quando). */
    async function abilitaSuCustode({ id, kid, busta, pubblica }) {
        await chiama('dispositivi.abilita', { id, kid, chiave: busta, pubblica }, { tentativi: 1, attesaMax: 20000 });
    }
    // dopo che la chiave è arrivata per la strada del custode la richiesta su Firestore non serve più
    function notificaChiave() { try { if (window.TiceVeloce && TiceVeloce.app) TiceVeloce.app.chiaveArrivata(); } catch (e) { /* ok */ } }
    function contestoVeloce() {
        return {
            email: S.io ? S.io.email : null, io: S.io, pronto: pronto(), fase: S.fase, aulaDi: S.aulaDi, info: S.info,
            condivisi: S.condivisi, eAdmin: eAdmin(), persone: persone.slice(), chiaveEsportabile: !!(S.chiave && S.chiave.extractable),
            kid: S.cfg ? S.cfg.kid : null, cfgChiave: !!S.cfg
        };
    }
    // L'ID token con cui collegare Firebase: quello vero di Google; in sviluppo (mock con emulatore) uno finto accettato solo dall'emulatore
    function idTokenPerFirebase() {
        const u = Auth.utente(), fb = cfgApp().firebase;
        if (cfgApp().dev && fb && fb.emulatore && u) return JSON.stringify({ sub: 'dev-' + u.email, email: u.email, email_verified: true, name: u.nome });
        return Auth.idToken();
    }

    window.TiceSync = {
        interno: { contesto: contestoVeloce, versioneLocale, applicaLive, chiaveRicevuta, cifraChiaveA, abilitaSuCustode, idTokenPerFirebase,
            nomeDispositivo, notifica: (x) => cambiato(x) },
        S, Auth, chiama, ErroreRete, ErroreCustode,
        nomePersona, emailDiNome, emailOperatori, nomiSeduta, autoreNota, aggiornaPersone, impostaPersone: (l) => { persone = (l || []).slice(); cambiato('persone'); }, persone: () => persone.slice(),
        avvia, sincronizza, condividi, condivisione, esci,
        info: (pid) => S.info[pid] || null, io: () => S.io,
        conRiservati: () => !!(S.io && (S.io.funzioni || []).indexOf('riservati') >= 0), creaChiave, inserisciChiave, cambiaChiave, mostraFrase, dispositivi, togliDispositivo, consegnaOra,
        ripristina, versioni, anteprimaVersione, preparaCentro, eAdmin, leggiModalita, aggiornaModalita, leggiTurni, modificaTurni, salvaChiaviAi, caricaChiaviAi,
        // l'ultima copia dei turni vista su questo dispositivo, subito (senza rete)
        turniRicordati: async (k) => { try { const x = await meta(cacheT(k)); return x && x.dati !== undefined ? x : null; } catch (e) { return null; } }, 
        // il ruolo nell'aula su cui si lavora (senza aule: quello unico)
        ruolo: () => (conAule() ? (auleMie()[aulaAttiva()] || {}).ruolo || S.io.ruolo : (S.io && S.io.ruolo)) || null,
        conAule, aule: auleMie, aulaAttiva, impostaAula, aulaDi, puoIn, spostaAula, spostaAule, AULA_BASE,
        attivo: () => !!cfgApp().custodeUrl,
        velocita: { riepilogo: Velocita.riepilogo, azzera: Velocita.azzera, ultime: Velocita.ultime, misuraOra: misuraControlli },
        pronto, condiviso: (pid) => S.condivisi.has(pid), inAttesa: (pid) => S.coda.has(pid),
        // nell'aula su cui si lavora
        puo: (cosa) => { if (!S.io) return true; if (!conAule()) return !S.io.permessi || !!S.io.permessi[cosa]; const x = auleMie()[aulaAttiva()]; return !!(x && x.permessi && x.permessi[cosa]); },
        alCambio: (f) => ascolta.push(f)
    };
})();
