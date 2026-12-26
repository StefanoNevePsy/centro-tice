/**
 * Topologia compositiva — le scene di dentro/fuori e davanti/dietro.
 *
 * Tre parti:
 *  1. i DISEGNI (SVG): ogni contenitore ha uno strato dietro e uno davanti, il soggetto passa in mezzo;
 *     ogni oggetto per davanti/dietro è un disegno solo, con la sua sagoma;
 *  2. la GEOMETRIA (pura, provata in Node da tools/test-topo-scena.js): decide misure e posizioni
 *     partendo dalla sagoma vera del soggetto e dell'oggetto, non da coordinate fisse;
 *  3. il DISEGNO su canvas nel browser.
 *
 * Misure dei disegni: unità del viewBox. `base` è la riga su cui l'oggetto poggia, `box` il suo ingombro.
 */
(function (radice, fabbrica) {
    const m = fabbrica();
    if (typeof module === 'object' && module.exports) module.exports = m;
    if (typeof window !== 'undefined') window.TopoScena = m;
})(this, function () {
    'use strict';

    // ======================================================================
    // 1. DISEGNI
    // ======================================================================
    const K = '#4b3a36';                       // contorno, uguale per tutti
    const lin = (id, a, b, orizz) => `<linearGradient id="${id}" x1="0" y1="0" x2="${orizz ? 1 : 0}" y2="${orizz ? 0 : 1}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
    const lin3 = (id, a, b, c) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${a}"/><stop offset=".35" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
    const gr = (s, w) => `<g stroke="${K}" stroke-width="${w || 5}" stroke-linejoin="round" stroke-linecap="round">${s}</g>`;
    const ripeti = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

    // Un recipiente tondo aperto in alto: bordo a ellisse, corpo rastremato.
    // Lo strato davanti comincia dal bordo ANTERIORE, così il soggetto sparisce dietro la parete.
    const tondo = (cx, y, rx, ry, base, rf, curva) => ({
        corpo: `M${cx - rx} ${y} A${rx} ${ry} 0 0 0 ${cx + rx} ${y} L${cx + rf} ${base - curva} Q${cx + rf} ${base} ${cx + rf - curva} ${base} L${cx - rf + curva} ${base} Q${cx - rf} ${base} ${cx - rf} ${base - curva} Z`,
        bocca: { cx, y, rx, ry },
        interno: `M${cx - rx} ${y} A${rx} ${ry} 0 0 1 ${cx + rx} ${y} L${cx + rf} ${base - 6} L${cx - rf} ${base - 6} Z`
    });
    const T_CESTA = tondo(200, 130, 150, 36, 300, 112, 26);
    const T_TAZZA = tondo(170, 90, 118, 28, 300, 84, 44);
    const T_PENTOLA = tondo(210, 110, 148, 34, 290, 140, 30);
    const T_SECCHIO = tondo(180, 120, 130, 32, 330, 88, 14);

    const CONTENITORI = {
        scatola: {
            label: 'Scatola', w: 400, h: 330, base: 318, box: [8, 46, 384, 272],
            bocca: { cx: 200, y: 146, rx: 128, ry: 0 }, interno: 'M62 146 L96 100 L304 100 L338 146 L338 312 L62 312 Z',
            dietro: `<defs>${lin('a', '#5d4025', '#8a6238')}${lin('b', '#d9a866', '#c08d4e')}</defs>` + gr(
                `<path d="M96 100 L304 100 L326 48 L74 48Z" fill="url(#b)"/>` +
                `<path d="M62 146 L96 100 L304 100 L338 146Z" fill="url(#a)"/>` +
                `<path d="M62 146 L96 100 L44 76 L10 124Z" fill="#cf9b5a"/><path d="M338 146 L304 100 L356 76 L390 124Z" fill="#b98548"/>`),
            davanti: `<defs>${lin('c', '#dcab69', '#c18c4c')}</defs>` + gr(
                `<path d="M62 146 L338 146 L338 318 L62 318Z" fill="url(#c)"/>` +
                `<path d="M62 146 L338 146 L350 186 L50 186Z" fill="#e6bb7e"/>`) +
                `<path d="M176 186 L224 186 L224 316 L176 316Z" fill="#f0d7a8" opacity=".75"/>` +
                `<g fill="none" stroke="#8a6238" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M264 290 V232 M250 246 L264 230 L278 246"/><path d="M304 290 V232 M290 246 L304 230 L318 246"/><path d="M246 300 H322"/></g>`
        },
        cesta: {
            label: 'Cesta', w: 400, h: 312, base: 300, box: [44, 12, 312, 288], bocca: T_CESTA.bocca, interno: T_CESTA.interno,
            dietro: `<defs>${lin('a', '#5b3d20', '#7d5830')}</defs>` + gr(
                `<path d="M66 128 C66 -22 334 -22 334 128" fill="none" stroke-width="24"/><path d="M66 128 C66 -22 334 -22 334 128" fill="none" stroke="#c08a48" stroke-width="15"/>` +
                `<path d="M66 128 C66 -22 334 -22 334 128" fill="none" stroke="#e2b877" stroke-width="13" stroke-dasharray="3 17"/>` +
                `<ellipse cx="200" cy="130" rx="150" ry="36" fill="url(#a)"/>`),
            davanti: `<defs>${lin3('c', '#d49f59', '#e0b06c', '#a87436')}<pattern id="p" width="36" height="28" patternUnits="userSpaceOnUse"><path d="M0 7 Q9 -1 18 7 T36 7 M-18 21 Q-9 13 0 21 T18 21 T36 21 T54 21" fill="none" stroke="#8a5d2b" stroke-width="3.5" opacity=".65"/><path d="M9 0 V28 M27 0 V28" stroke="#f3d29b" stroke-width="3" opacity=".45"/></pattern></defs>` +
                `<path d="${T_CESTA.corpo}" fill="url(#c)"/><path d="${T_CESTA.corpo}" fill="url(#p)"/>` + gr(`<path d="${T_CESTA.corpo}" fill="none"/>`) +
                `<g fill="none" stroke-linecap="round"><path d="M50 130 A150 36 0 0 0 350 130" stroke="${K}" stroke-width="25"/><path d="M50 130 A150 36 0 0 0 350 130" stroke="#d6a25c" stroke-width="16"/><path d="M50 130 A150 36 0 0 0 350 130" stroke="#f0cb90" stroke-width="14" stroke-dasharray="4 18"/></g>`
        },
        tazza: {
            label: 'Tazza', w: 390, h: 312, base: 300, box: [50, 60, 322, 240], bocca: T_TAZZA.bocca, interno: T_TAZZA.interno,
            dietro: `<defs>${lin('a', '#26476f', '#3f6da3')}</defs>` + gr(`<ellipse cx="170" cy="90" rx="118" ry="28" fill="url(#a)"/>`),
            davanti: `<defs>${lin3('c', '#5f9be0', '#7db4f0', '#3a6fb0')}<clipPath id="k"><path d="${T_TAZZA.corpo}"/></clipPath></defs>` +
                `<path d="M276 138 C392 112 384 258 262 238" fill="none" stroke="${K}" stroke-width="34" stroke-linecap="round"/><path d="M276 138 C392 112 384 258 262 238" fill="none" stroke="#5b94d8" stroke-width="24" stroke-linecap="round"/>` +
                `<path d="${T_TAZZA.corpo}" fill="url(#c)"/><g clip-path="url(#k)"><path d="M40 176 Q170 214 300 176 V218 Q170 256 40 218Z" fill="#fff" opacity=".9"/>${ripeti(5, (i) => `<circle cx="${82 + i * 44}" cy="${[210, 221, 225, 221, 210][i]}" r="9" fill="#ef6f6c"/>`)}<path d="M74 122 Q80 220 104 268" stroke="#fff" stroke-width="11" stroke-linecap="round" fill="none" opacity=".45"/></g>` +
                gr(`<path d="${T_TAZZA.corpo}" fill="none"/>`) + `<path d="M52 90 A118 28 0 0 0 288 90" fill="none" stroke="${K}" stroke-width="15" stroke-linecap="round"/><path d="M52 90 A118 28 0 0 0 288 90" fill="none" stroke="#a9d0f8" stroke-width="7" stroke-linecap="round"/>`
        },
        pentola: {
            label: 'Pentola', w: 420, h: 302, base: 290, box: [14, 74, 392, 216], bocca: T_PENTOLA.bocca, interno: T_PENTOLA.interno,
            dietro: `<defs>${lin('a', '#39434d', '#66727e')}</defs>` + gr(`<ellipse cx="210" cy="110" rx="148" ry="34" fill="url(#a)"/>`),
            davanti: `<defs>${lin3('c', '#e8615c', '#f58a80', '#b93c3f')}</defs>` +
                ['M74 158 C14 146 14 206 74 196', 'M346 158 C406 146 406 206 346 196'].map((d) => `<path d="${d}" fill="none" stroke="${K}" stroke-width="28" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#5a6470" stroke-width="18" stroke-linecap="round"/>`).join('') +
                gr(`<path d="${T_PENTOLA.corpo}" fill="url(#c)"/>`) + `<path d="M92 176 Q94 240 112 262" stroke="#fff" stroke-width="12" stroke-linecap="round" fill="none" opacity=".45"/><path d="M72 236 Q210 272 348 236 V254 Q210 290 72 254Z" fill="#7d2630" opacity=".25"/>` +
                `<path d="M62 110 A148 34 0 0 0 358 110" fill="none" stroke="${K}" stroke-width="19" stroke-linecap="round"/><path d="M62 110 A148 34 0 0 0 358 110" fill="none" stroke="#d5dce3" stroke-width="10" stroke-linecap="round"/>`
        },
        secchiello: {
            label: 'Secchiello', w: 360, h: 342, base: 330, box: [44, 12, 272, 318], bocca: T_SECCHIO.bocca, interno: T_SECCHIO.interno,
            dietro: `<defs>${lin('a', '#8a5a08', '#c98a16')}</defs>` + `<path d="M56 122 C56 -24 304 -24 304 122" fill="none" stroke="${K}" stroke-width="22"/><path d="M56 122 C56 -24 304 -24 304 122" fill="none" stroke="#ffffff" stroke-width="13"/>` +
                gr(`<ellipse cx="180" cy="120" rx="130" ry="32" fill="url(#a)"/>`),
            davanti: `<defs>${lin3('c', '#fbc02d', '#ffd95c', '#d9920f')}<clipPath id="k"><path d="${T_SECCHIO.corpo}"/></clipPath></defs>` + `<path d="${T_SECCHIO.corpo}" fill="url(#c)"/>` +
                `<g clip-path="url(#k)"><path d="M92 168 Q100 260 112 310" stroke="#fff" stroke-width="13" stroke-linecap="round" fill="none" opacity=".5"/></g>` +
                `<path d="M180 192 L193 224 L228 227 L201 249 L210 283 L180 264 L150 283 L159 249 L132 227 L167 224Z" fill="#ef6f6c" stroke="${K}" stroke-width="4" stroke-linejoin="round"/>` +
                gr(`<path d="${T_SECCHIO.corpo}" fill="none"/>`) + `<path d="M50 120 A130 32 0 0 0 310 120" fill="none" stroke="${K}" stroke-width="22" stroke-linecap="round"/><path d="M50 120 A130 32 0 0 0 310 120" fill="none" stroke="#ffe48a" stroke-width="13" stroke-linecap="round"/>`
        },
        vasca: {
            label: 'Vasca da bagno', w: 520, h: 312, base: 300, box: [20, 24, 480, 276],
            bocca: { cx: 250, y: 124, rx: 190, ry: 24 }, interno: 'M40 124 A220 32 0 0 1 480 124 L440 266 L80 266 Z',
            dietro: `<defs>${lin('a', '#9fb6c4', '#cfe0e8')}${lin('w', '#8fd3f0', '#5fb4dd')}</defs>` +
                `<path d="M440 112 V52 Q440 30 418 30 H398 V52" fill="none" stroke="${K}" stroke-width="22" stroke-linejoin="round"/><path d="M440 112 V52 Q440 30 418 30 H398 V50" fill="none" stroke="#c4ccd4" stroke-width="12" stroke-linejoin="round"/>` +
                gr(`<ellipse cx="260" cy="124" rx="228" ry="32" fill="url(#a)"/>`) + `<ellipse cx="260" cy="132" rx="206" ry="22" fill="url(#w)"/>`,
            davanti: `<defs>${lin3('c', '#f3f7fa', '#ffffff', '#c3d1da')}</defs>` +
                gr(`<path d="M96 262 q-26 8 -20 34 q26 8 40 -28Z" fill="#e0b04c"/><path d="M424 262 q26 8 20 34 q-26 8 -40 -28Z" fill="#e0b04c"/>` +
                    `<path d="M32 124 A228 32 0 0 0 488 124 Q486 280 380 280 H140 Q34 280 32 124Z" fill="url(#c)"/>`) +
                `<path d="M74 182 Q84 238 122 256" stroke="#fff" stroke-width="12" stroke-linecap="round" fill="none"/>` +
                `<path d="M28 124 A232 34 0 0 0 492 124" fill="none" stroke="${K}" stroke-width="24" stroke-linecap="round"/><path d="M28 124 A232 34 0 0 0 492 124" fill="none" stroke="#fbfdff" stroke-width="15" stroke-linecap="round"/>` +
                `<g fill="#fff" stroke="#9cc6da" stroke-width="3">${[[92, 138, 20], [122, 146, 25], [158, 150, 21], [352, 150, 22], [390, 146, 26], [426, 137, 19]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`
        },
        casa: {
            label: 'Casetta', w: 420, h: 380, base: 366, box: [14, 14, 392, 352],
            zona: { x: 108, y: 162, w: 204, h: 188 }, interno: 'M100 366 V240 A110 96 0 0 1 320 240 V366 Z',
            dietro: `<defs>${lin('a', '#3d2817', '#6b4a2c')}</defs><path d="M96 366 V238 A114 100 0 0 1 324 238 V366Z" fill="url(#a)"/><path d="M100 366 L134 330 H286 L320 366Z" fill="#8f6840"/>`,
            davanti: `<defs>${lin('c', '#f2c77c', '#dda257')}${lin('t', '#e0584f', '#b83a3a')}</defs>` +
                `<path fill-rule="evenodd" d="M56 366 V168 L210 48 L364 168 V366Z M100 366 V240 A110 96 0 0 1 320 240 V366Z" fill="url(#c)"/>` +
                `<g stroke="#b97f3c" stroke-width="3" opacity=".7"><path d="M58 214 H102 M58 262 H98 M58 310 H98 M318 214 H362 M322 262 H362 M322 310 H362"/></g>` +
                gr(`<path d="M56 366 V168 M364 168 V366 M56 366 H100 M320 366 H364" fill="none"/><path d="M100 366 V240 A110 96 0 0 1 320 240 V366" fill="none" stroke-width="7"/>` +
                    `<path d="M210 16 L404 166 L376 196 L210 68 L44 196 L16 166Z" fill="url(#t)"/><path d="M178 122 q32 -22 64 0 q-4 22 -32 30 q-28 -8 -32 -30Z" fill="#fff" stroke-width="4"/>`) +
                `<path d="M210 146 c-20 -13 -14 -27 -5 -26 q4 1 5 6 q1 -5 5 -6 c9 -1 15 13 -5 26Z" fill="#e0584f"/>`
        },
        gabbia: {
            label: 'Gabbia', w: 380, h: 420, base: 408, box: [34, 10, 312, 398],
            zona: { x: 78, y: 140, w: 224, h: 216 }, interno: 'M54 360 V170 C54 40 326 40 326 170 V360 Z',
            dietro: `<defs>${lin('a', '#fff8e6', '#f3e4bd')}</defs><path d="M54 362 V170 C54 40 326 40 326 170 V362Z" fill="url(#a)" opacity=".85"/><g stroke="#c9b27a" stroke-width="4" fill="none">${[92, 130, 168, 212, 250, 288].map((x) => `<path d="M${x} 360 V${x < 100 || x > 280 ? 116 : x < 140 || x > 240 ? 88 : 76}"/>`).join('')}</g>`,
            davanti: `<defs>${lin3('o', '#f0c14b', '#ffe08a', '#c08d1c')}</defs>` +
                [[8, K], [4, '#f2cb5e']].map(([w, c]) => `<g fill="none" stroke="${c}" stroke-width="${w}"><path d="M54 362 V170 C54 40 326 40 326 170 V362"/><path d="M112 362 V176 C112 100 160 70 190 70"/><path d="M268 362 V176 C268 100 220 70 190 70"/><path d="M190 362 V70"/><path d="M54 206 H326"/></g>`).join('') +
                gr(`<circle cx="190" cy="34" r="19" fill="none" stroke-width="15"/>`) + `<circle cx="190" cy="34" r="19" fill="none" stroke="#f2cb5e" stroke-width="7"/>` + gr(`<path d="M168 72 q22 -26 44 0Z" fill="url(#o)"/><path d="M36 360 H344 L332 408 H48Z" fill="url(#o)"/>`)
        },
        acquario: {
            label: 'Acquario', w: 480, h: 340, base: 328, box: [14, 30, 452, 298],
            zona: { x: 66, y: 98, w: 348, h: 186, sospeso: true }, interno: 'M34 50 H446 V312 H34 Z',
            dietro: `<defs>${lin('a', '#d8f3fb', '#6cc3e6')}</defs><rect x="28" y="44" width="424" height="272" rx="12" fill="#eefaff"/><rect x="34" y="82" width="412" height="230" fill="url(#a)"/>` +
                `<g fill="none" stroke-linecap="round" stroke-width="13"><path d="M72 300 q-20 -40 2 -76 q18 -30 0 -60" stroke="#3f9a5f"/><path d="M98 300 q18 -30 0 -62" stroke="#63bb7c"/><path d="M414 300 q20 -44 -2 -84 q-12 -26 4 -50" stroke="#3f9a5f"/></g>`,
            davanti: `<defs>${lin('s', '#f4d79a', '#d9ae62')}</defs><rect x="34" y="82" width="412" height="230" fill="#58b8e0" opacity=".2"/><path d="M34 288 Q110 268 190 286 T340 284 T446 284 V314 H34Z" fill="url(#s)"/>` +
                `<g fill="#fff" stroke="#8cd0ea" stroke-width="3" opacity=".9">${[[386, 226, 9], [396, 190, 7], [380, 158, 10], [394, 124, 6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>` +
                `<path d="M34 84 Q86 74 137 84 T240 84 T343 84 T446 84" stroke="#fff" stroke-width="6" fill="none" opacity=".95"/><path d="M58 112 V236 M80 112 V170" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".6"/>` +
                gr(`<rect x="28" y="44" width="424" height="272" rx="12" fill="none" stroke-width="7"/><rect x="16" y="30" width="448" height="22" rx="9" fill="#5a6470"/><rect x="16" y="306" width="448" height="22" rx="9" fill="#5a6470"/>`)
        },
        armadio: {
            label: 'Armadio', w: 460, h: 440, base: 424, box: [10, 14, 440, 410],
            zona: { x: 128, y: 104, w: 204, h: 282 }, interno: 'M114 62 H346 V392 H114 Z',
            dietro: `<defs>${lin('a', '#5a3b22', '#7c5532')}</defs><rect x="110" y="58" width="240" height="338" fill="url(#a)"/><path d="M112 396 L134 368 H326 L348 396Z" fill="#93683f"/><path d="M116 84 H344" stroke="#c4ccd4" stroke-width="8"/>`,
            davanti: `<defs>${lin3('c', '#d59a5b', '#e3ae70', '#c08548')}${lin3('d', '#b77a3f', '#cf9455', '#dca566')}</defs>` + gr(
                `<path fill-rule="evenodd" d="M96 40 H364 V410 H96Z M114 62 V392 H346 V62Z" fill="url(#c)"/><path d="M84 18 H376 L368 44 H92Z" fill="#e8b87c"/>` +
                `<path d="M112 408 h26 v16 h-20Z M348 408 h-26 v16 h20Z" fill="#8f6238"/>` +
                `<path d="M96 48 L20 74 V424 L96 402Z" fill="url(#d)"/><path d="M364 48 L440 74 V424 L364 402Z" fill="url(#d)"/>` +
                `<path d="M82 78 L36 94 V230 L82 222Z M82 246 L36 256 V396 L82 380Z M378 78 L424 94 V230 L378 222Z M378 246 L424 256 V396 L378 380Z" fill="#e6b579" stroke-width="3"/>` +
                `<circle cx="30" cy="246" r="6" fill="#f7d774" stroke-width="3"/><circle cx="430" cy="246" r="6" fill="#f7d774" stroke-width="3"/>`)
        }
    };

    // Oggetti per davanti/dietro. Pieni (niente buchi grandi) e riconoscibili anche coperti in parte.
    const SCHERMI = {
        albero: {
            label: 'Albero', w: 340, h: 420, base: 404,
            svg: `<defs>${lin3('t', '#8a5c34', '#a8743f', '#6b4425')}${lin('f', '#7cc46a', '#4a9a4b')}</defs>` + gr(
                `<path d="M134 404 Q146 330 138 236 H202 Q194 330 206 404 Q188 392 170 404 Q152 392 134 404Z" fill="url(#t)"/>` +
                `<path d="M92 262 C24 268 6 194 50 168 C18 108 78 62 118 82 C136 14 226 12 238 80 C292 66 336 126 298 174 C338 212 300 274 244 258 C222 294 116 294 92 262Z" fill="url(#f)"/>`) +
                `<g fill="none" stroke="#3c8240" stroke-width="6" stroke-linecap="round" opacity=".7"><path d="M92 176 q20 -26 44 -8 M172 128 q22 -24 46 -4 M206 206 q22 -22 44 -4 M120 230 q18 -18 38 -4"/></g><g fill="#e85b52" stroke="${K}" stroke-width="4"><circle cx="86" cy="214" r="13"/><circle cx="176" cy="176" r="13"/><circle cx="258" cy="156" r="13"/><circle cx="146" cy="104" r="13"/></g><path d="M158 300 q6 30 2 70 M182 290 q-4 24 0 50" stroke="#5f3c20" stroke-width="5" fill="none" stroke-linecap="round"/>`
        },
        siepe: {
            label: 'Siepe', w: 460, h: 250, base: 238,
            svg: `<defs>${lin('f', '#86cc72', '#459248')}</defs>` + gr(`<path d="M22 238 C-4 200 6 150 34 136 C22 84 82 56 112 82 C130 36 200 34 218 74 C246 32 320 40 330 84 C372 58 432 88 422 138 C456 156 464 204 438 238Z" fill="url(#f)"/>`) +
                `<g fill="none" stroke="#3a7d3d" stroke-width="6" stroke-linecap="round" opacity=".7"><path d="M66 126 q18 -22 38 -6 M160 98 q18 -22 40 -4 M270 104 q20 -22 40 -4 M366 132 q18 -20 36 -2 M60 192 q18 -20 36 -4 M150 172 q20 -22 40 -4 M250 182 q20 -20 38 -4 M344 196 q18 -20 36 -4"/></g>` +
                [[96, 158, '#ff8fab'], [214, 134, '#ffd166'], [312, 152, '#ff8fab'], [392, 176, '#ffd166'], [146, 212, '#ffd166'], [262, 218, '#ff8fab']].map(([x, y, c]) => `<g transform="translate(${x} ${y})" stroke="${K}" stroke-width="2.5">${ripeti(5, (i) => `<circle cx="${(10 * Math.cos(i * 1.2566)).toFixed(1)}" cy="${(10 * Math.sin(i * 1.2566)).toFixed(1)}" r="7.5" fill="${c}"/>`)}<circle r="5.5" fill="#fff"/></g>`).join('')
        },
        staccionata: {
            label: 'Staccionata', w: 480, h: 260, base: 248,
            svg: `<defs>${lin('a', '#ffffff', '#d5dee6')}</defs>` + gr(`<path d="M8 104 H472 V134 H8Z M8 184 H472 V214 H8Z" fill="#c4d0da"/>` +
                ripeti(7, (i) => { const x = 12 + i * 66; return `<path d="M${x} 248 V52 L${x + 29} 16 L${x + 58} 52 V248Z" fill="url(#a)"/><path d="M${x + 29} 113 v12 M${x + 29} 193 v12" stroke="#7d8c99" stroke-width="7"/>`; }))
        },
        muro: {
            label: 'Muretto', w: 460, h: 260, base: 248,
            svg: `<defs>${lin('c', '#eceff1', '#bcc5cb')}<clipPath id="k"><rect x="22" y="56" width="416" height="192"/></clipPath></defs><rect x="22" y="56" width="416" height="192" fill="#e6d3c0"/><g clip-path="url(#k)">` +
                ripeti(5, (r) => ripeti(7, (i) => `<rect x="${24 + i * 72 - (r % 2) * 36}" y="${58 + r * 38}" width="66" height="32" rx="4" fill="${['#cf6a4c', '#c05a3f', '#d97c5d'][(r * 2 + i) % 3]}"/>`)) + `</g>` +
                gr(`<rect x="22" y="56" width="416" height="192" fill="none"/><rect x="8" y="26" width="444" height="34" rx="7" fill="url(#c)"/>`)
        },
        auto: {
            label: 'Macchina', w: 520, h: 270, base: 258,
            svg: `<defs>${lin('a', '#5aa9e6', '#2f78bd')}${lin('v', '#e3f5fd', '#a8d8ee')}</defs>` + gr(
                `<path d="M20 212 V160 Q22 134 60 128 L112 120 L164 48 Q174 32 196 32 H322 Q342 32 354 46 L412 116 L468 130 Q502 138 502 172 V212 Q502 222 490 222 H32 Q20 222 20 212Z" fill="url(#a)"/>` +
                `<path d="M142 120 L182 62 Q186 56 194 56 H246 V120Z" fill="url(#v)"/><path d="M264 56 H318 Q326 56 332 62 L380 120 H264Z" fill="url(#v)"/><path d="M255 124 V216 M214 146 h22 M354 146 h22" fill="none"/>` +
                `<path d="M20 158 h22 v26 h-22Z" fill="#ef6f6c" stroke-width="4"/><path d="M502 154 h-24 q-6 16 4 28 h20Z" fill="#ffe48a" stroke-width="4"/>`) +
                [126, 394].map((x) => `<circle cx="${x}" cy="212" r="46" fill="#3a3f47" stroke="${K}" stroke-width="5"/><circle cx="${x}" cy="212" r="23" fill="#dfe5ea" stroke="${K}" stroke-width="4"/><circle cx="${x}" cy="212" r="7" fill="#7d8790"/>`).join('') +
                `<path d="M160 112 L192 68 M286 112 L310 68" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".8"/>`
        },
        tenda: {
            label: 'Tenda', w: 460, h: 320, base: 306,
            svg: `<defs>${lin3('a', '#ff9f43', '#ffb866', '#e07a1f')}${lin('b', '#7a3d0e', '#a85c1e')}</defs>` + gr(
                `<path d="M230 22 L216 8 M230 22 L244 8" /><path d="M230 22 Q300 180 446 306 H14 Q160 180 230 22Z" fill="url(#a)"/>` +
                `<path d="M230 96 Q258 220 304 306 H156 Q202 220 230 96Z" fill="url(#b)"/><path d="M230 96 Q236 230 214 306 H156 Q202 220 230 96Z" fill="#ffd9a3"/>`) +
                `<path d="M160 150 Q110 226 62 288 M302 150 Q352 226 398 288" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round" opacity=".6"/>`
        },
        casa: {
            label: 'Casa', w: 400, h: 400, base: 386,
            svg: `<defs>${lin('c', '#ffe6ad', '#f2c777')}${lin('t', '#d9534f', '#a93636')}${lin('v', '#d8f1fb', '#9fd3ec')}</defs>` + gr(
                `<path d="M278 118 V44 H322 V150Z" fill="#c96f4a"/><path d="M48 176 H352 V386 H48Z" fill="url(#c)"/><path d="M200 24 L390 178 Q392 192 376 192 H24 Q8 192 10 178Z" fill="url(#t)"/>` +
                `<path d="M164 386 V270 Q164 250 200 250 Q236 250 236 270 V386Z" fill="#8a5a34"/><circle cx="222" cy="326" r="5" fill="#ffd95c" stroke-width="3"/>` +
                [74, 262].map((x) => `<rect x="${x}" y="226" width="64" height="66" rx="5" fill="url(#v)"/><path d="M${x + 32} 226 V292 M${x} 259 H${x + 64}" stroke-width="4"/>`).join('') + `<circle cx="200" cy="128" r="24" fill="url(#v)"/>`)
        },
        frigorifero: {
            label: 'Frigorifero', w: 260, h: 420, base: 406,
            svg: `<defs>${lin3('a', '#dff1ee', '#f6fdfb', '#a9cfc9')}</defs>` + gr(
                `<path d="M46 392 h30 v14 h-30Z M184 392 h30 v14 h-30Z" fill="#5a6470"/><rect x="24" y="14" width="212" height="382" rx="24" fill="url(#a)"/><path d="M24 150 H236" /><path d="M56 78 V122 M56 180 V260" stroke-width="17"/>`) +
                `<path d="M56 78 V122 M56 180 V260" stroke="#c4ccd4" stroke-width="8" stroke-linecap="round"/><rect x="120" y="186" width="76" height="60" fill="#fff" stroke="${K}" stroke-width="3" transform="rotate(4 158 216)"/><path d="M134 232 l16 -22 l12 14 l10 -10 l14 20Z" fill="#7cc46a"/><circle cx="172" cy="202" r="6" fill="#ffd166"/><circle cx="158" cy="188" r="6" fill="#ef6f6c"/><path d="M200 44 V130 M206 280 V360" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".9"/>`
        }
    };

    const svgDi = (o, strato) => `<svg xmlns="http://www.w3.org/2000/svg" width="${o.w * 2}" height="${o.h * 2}" viewBox="0 0 ${o.w} ${o.h}">${o[strato]}</svg>`;

    // ======================================================================
    // 2. GEOMETRIA (pura)
    // ======================================================================
    // Un numero casuale ripetibile: la scena non cambia se si ridisegna lo stesso turno.
    function caso(seme) {
        let a = (seme >>> 0) || 1;
        return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    const limita = (v, a, b) => Math.max(a, Math.min(b, v));

    // Il riquadro della scena dentro lo spazio disponibile: su uno schermo alto non si allunga.
    function riquadro(W, H) {
        const h = Math.min(H, W * 0.95), y = (H - h) / 2;
        return { x: W * 0.05, w: W * 0.9, y: y + h * 0.06, h: h * 0.82, terra: y + h * 0.88 };
    }
    // Da unità del disegno a pixel: la scena (ingombro `b`) riempie il riquadro e poggia per terra.
    function adatta(b, q, terraU, quota) {
        const s = Math.min(q.w / b.w, q.h / Math.max(b.h, 1)) * (quota || 1);
        const X = q.x + q.w / 2 - (b.x + b.w / 2) * s, Y = q.terra - terraU * s;
        return { s, X, Y, r: (o) => ({ x: X + o.x * s, y: Y + o.y * s, w: o.w * s, h: o.h * s }) };
    }
    const unione = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

    /**
     * Dentro. `sog` = { w, h } della figura vera (senza margini vuoti).
     *  - recipiente aperto in alto (`bocca`): il soggetto è largo quasi quanto la bocca, spunta per circa due terzi
     *    e il resto scende dietro la parete, senza mai toccare il fondo;
     *  - contenitore a vista (`zona`): sta tutto nello spazio interno, appoggiato (o sospeso, nell'acquario).
     */
    function dentroU(c, sog) {
        const a = sog.w / sog.h;
        if (c.zona) {
            const z = c.zona, h = Math.min(z.h * (z.sospeso ? 0.92 : 1), z.w / a), w = h * a;
            return { x: z.x + (z.w - w) / 2, y: z.sospeso ? z.y + (z.h - h) / 2 : z.y + z.h - h, w, h, visibile: 1 };
        }
        const b = c.bocca, orlo = b.y + b.ry, corpo = c.base - orlo;       // orlo = parete davanti, al centro
        const largo = b.rx * 2 * 0.86;
        let w = largo, h = w / a;
        const hMax = corpo * 1.45; if (h > hMax) { h = hMax; w = h * a; }
        // la parte nascosta: un terzo, ma non oltre la profondità del recipiente
        const nascosta = Math.min(h * 0.36, corpo * 0.8);
        return { x: b.cx - w / 2, y: orlo + nascosta - h, w, h, visibile: 1 - nascosta / h };
    }
    function scenaDentro(c, sog, W, H) {
        const q = riquadro(W, H), p = dentroU(c, sog), box = { x: c.box[0], y: c.box[1], w: c.box[2], h: c.box[3] };
        const t = adatta(unione(box, p), q, c.base);
        return { rel: 'dentro', q, scala: t.s, cont: t.r({ x: 0, y: 0, w: c.w, h: c.h }), sog: t.r(p), visibile: p.visibile, orlo: c.bocca ? t.Y + (c.bocca.y + c.bocca.ry) * t.s : null };
    }
    /** Fuori: accanto, per terra, staccato di netto; mai sopra né davanti al contenitore. */
    function scenaFuori(c, sog, W, H, rnd) {
        const q = riquadro(W, H), a = sog.w / sog.h, box = { x: c.box[0], y: c.box[1], w: c.box[2], h: c.box[3] };
        let h = box.h * 0.82, w = h * a; const wMax = box.w * 0.85; if (w > wMax) { w = wMax; h = w / a; }
        const stacco = Math.max(box.w, w) * 0.16, dx = rnd() < 0.5;
        const p = { x: dx ? box.x + box.w + stacco : box.x - stacco - w, y: c.base - h, w, h };
        const t = adatta(unione(box, p), q, c.base);
        return { rel: 'fuori', q, scala: t.s, cont: t.r({ x: 0, y: 0, w: c.w, h: c.h }), sog: t.r(p), visibile: 1 };
    }

    /** Quanta parte di `a` (sagoma nel rettangolo ra) è coperta da `b` (sagoma in rb). Le sagome sono griglie 0/1. */
    function coperta(a, ra, b, rb, passo) {
        let tot = 0, cop = 0, testa = 0, testaCop = 0;
        const st = passo || 1;
        for (let j = 0; j < a.h; j += st) for (let i = 0; i < a.w; i += st) {
            if (!a.d[j * a.w + i]) continue;
            tot++;
            const x = ra.x + (i + 0.5) / a.w * ra.w, y = ra.y + (j + 0.5) / a.h * ra.h;
            const u = Math.floor((x - rb.x) / rb.w * b.w), v = Math.floor((y - rb.y) / rb.h * b.h);
            const si = u >= 0 && v >= 0 && u < b.w && v < b.h && b.d[v * b.w + u];
            if (si) cop++;
            if (j < a.h * 0.35) { testa++; if (si) testaCop++; }
        }
        return { parte: tot ? cop / tot : 0, testa: testa ? testaCop / testa : 0 };
    }
    const piena = () => ({ w: 1, h: 1, d: [1] });

    /**
     * Davanti / dietro. Prova molte posizioni e misura ogni volta, sulle SAGOME vere, quanto l'uno copre l'altro.
     *  - dietro: il soggetto poggia un po' più in là (più in alto e più piccolo) e deve restare visibile per circa
     *    metà, testa compresa: sopra una siepe spunta dall'alto, dietro un albero o una casa spunta di lato;
     *  - davanti: poggia più vicino a chi guarda, resta intero e copre circa un quarto dell'oggetto, che si riconosce ancora.
     * `ogg` e `sog` = { w, h, m } con m la sagoma; misure in unità qualsiasi.
     */
    function scenaProfondita(rel, ogg, sog, W, H, rnd) {
        const q = riquadro(W, H), dietro = rel === 'dietro', a = sog.w / sog.h, mo = ogg.m || piena(), ms = sog.m || piena();
        const O = { x: 0, y: 0, w: ogg.w, h: ogg.h };
        // dove poggia: la distanza in profondità non supera un terzo del soggetto, o uno basso finirebbe sotto invece che davanti
        const suoloDi = (h) => ogg.h + (dietro ? -ogg.h * 0.06 : Math.min(ogg.h * 0.13, h * 0.32)), passo = Math.max(1, Math.round(ms.h / 32));
        let meglio = null;
        // Un oggetto basso e largo (siepe, muretto, macchina) si scavalca con lo sguardo: chi è dietro spunta da sopra.
        // Uno alto e stretto (albero, frigorifero) no: chi è dietro spunta di lato, e non è più grande di lui.
        const basso = ogg.w / ogg.h > 1.25, scopri = basso ? 0.46 : 0.58, hMax = basso ? 1.6 : 0.95;
        const altezze = dietro ? [0.55, 0.65, 0.75, 0.85, 0.95, 1.1, 1.3, 1.5, 1.7] : [0.42, 0.5, 0.58, 0.66, 0.75, 0.85];
        const segno = rnd() < 0.5 ? -1 : 1;
        for (const k of altezze) {
            let h = ogg.h * k, w = h * a;
            const wMax = ogg.w * (dietro && !basso ? 1.05 : 0.8); if (w > wMax) { w = wMax; h = w / a; }
            const suolo = suoloDi(h);
            for (let i = -22; i <= 22; i++) {        // da tutti e due i lati: se da uno resta coperta la testa, si passa dall'altro
                const cx = ogg.w / 2 + segno * (i / 22) * (ogg.w / 2 + w * 0.45);
                const p = { x: cx - w / 2, y: suolo - h, w, h };
                let costo;
                const lontano = Math.abs(cx - ogg.w / 2) / (ogg.w / 2 + w / 2), piccolo = Math.max(0, 0.7 - h / ogg.h) + Math.max(0, 0.32 - w / ogg.w);
                if (dietro) {
                    const c = coperta(ms, p, mo, O, passo), vis = 1 - c.parte;
                    if (c.parte < 0.22 || vis < 0.3) continue;
                    costo = Math.abs(vis - scopri) * 2.4 + Math.max(0, c.testa - 0.12) * 2.4 + piccolo * 0.6 + Math.max(0, h / ogg.h - hMax) * 4 + lontano * (basso ? 0.9 : 0.12);
                    if (i < 0) costo += 0.02;                    // a parità, il lato estratto a caso
                    p.visibile = vis; p.testa = 1 - c.testa; p.oggettoVisibile = 1;
                } else {
                    const c = coperta(mo, O, ms, p, Math.max(1, Math.round(mo.h / 40))), s = coperta(ms, p, mo, O, passo);
                    if (c.parte > 0.5 || s.parte < 0.35) continue;
                    costo = Math.abs(c.parte - 0.26) * 3 + Math.max(0, 0.7 - s.parte) * 1.2 + piccolo * 0.8 + Math.abs(lontano - 0.22) * 0.5 + (i < 0 ? 0.02 : 0);
                    p.visibile = 1; p.oggettoVisibile = 1 - c.parte;
                }
                if (!meglio || costo < meglio.costo - 1e-9) meglio = { costo, p };
            }
        }
        if (!meglio) {   // sagome molto strane (sottili o piene di buchi): sovrapposizione semplice, sempre leggibile
            const h = ogg.h * (dietro ? 1 : 0.6), w = Math.min(h * a, ogg.w), hh = w / a, suolo = suoloDi(hh);
            meglio = { p: { x: ogg.w / 2 + segno * ogg.w * 0.28 - w / 2, y: suolo - hh, w, h: hh, visibile: dietro ? 0.5 : 1, oggettoVisibile: dietro ? 1 : 0.7 } };
        }
        const p = meglio.p, suolo = p.y + p.h, terraU = Math.max(ogg.h, suolo), t = adatta(unione(O, p), q, terraU, 0.96);
        return { rel, q, scala: t.s, testa: p.testa, ogg: t.r(O), sog: t.r(p), visibile: p.visibile, oggettoVisibile: p.oggettoVisibile, terraOgg: t.Y + ogg.h * t.s, terraSog: t.Y + suolo * t.s };
    }

    // ---- lettura delle immagini (su array RGBA: niente DOM) ----
    /** Toglie uno sfondo uniforme partendo dai bordi; false se lo sfondo non è uniforme (una foto). Modifica `d`. */
    function togliSfondo(d, w, h) {
        const bordo = [];
        for (let x = 0; x < w; x++) bordo.push(x, (h - 1) * w + x);
        for (let y = 1; y < h - 1; y++) bordo.push(y * w, y * w + w - 1);
        const opachi = bordo.filter((i) => d[i * 4 + 3] > 200);
        if (opachi.length < bordo.length * 0.9) return false;                       // è già ritagliata
        const med = [0, 1, 2].map((c) => opachi.map((i) => d[i * 4 + c]).sort((a, b) => a - b)[opachi.length >> 1]);
        const dist = (i) => Math.max(Math.abs(d[i * 4] - med[0]), Math.abs(d[i * 4 + 1] - med[1]), Math.abs(d[i * 4 + 2] - med[2]));
        if (opachi.filter((i) => dist(i) <= 18).length < opachi.length * 0.8) return false;
        const via = new Uint8Array(w * h), pila = opachi.filter((i) => dist(i) <= 26);
        pila.forEach((i) => { via[i] = 1; });
        let tolti = pila.length;
        while (pila.length) {
            const i = pila.pop(), x = i % w, y = (i / w) | 0;
            for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
                if (n >= 0 && !via[n] && dist(n) <= 26) { via[n] = 1; tolti++; pila.push(n); }
            }
        }
        if (tolti > w * h * 0.94) return false;                                     // sparirebbe quasi tutto: meglio la carta intera
        for (let i = 0; i < w * h; i++) {
            if (via[i]) { d[i * 4 + 3] = 0; continue; }
            const x = i % w; // bordo morbido: i pixel di contatto simili allo sfondo sfumano
            if ((x > 0 && via[i - 1]) || (x < w - 1 && via[i + 1]) || (i >= w && via[i - w]) || (i < w * (h - 1) && via[i + w])) {
                const a = limita((dist(i) - 10) / 90, 0.15, 1);                     // quanto è figura, e il suo colore senza l'alone dello sfondo
                for (let c = 0; c < 3; c++) d[i * 4 + c] = limita(Math.round((d[i * 4 + c] - med[c] * (1 - a)) / a), 0, 255);
                d[i * 4 + 3] = Math.min(d[i * 4 + 3], Math.round(a * 255));
            }
        }
        return true;
    }
    /** Il rettangolo che contiene davvero la figura, e quanto lo riempie. */
    function ingombro(d, w, h) {
        let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < 0) return null;
        const r = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; r.pieno = n / (r.w * r.h); return r;
    }
    /** Lo scontorno a volte lascia puntini staccati lontani dalla figura: falserebbero ingombro e posizione. Si tolgono. */
    function togliPuntini(d, w, h) {
        const di = new Int32Array(w * h), aree = [0], pila = [];
        for (let k = 0; k < w * h; k++) {
            if (di[k] || d[k * 4 + 3] <= 40) continue;
            const id = aree.length; let n = 0; di[k] = id; pila.push(k);
            while (pila.length) {
                const i = pila.pop(), x = i % w, y = (i / w) | 0; n++;
                for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { const j = v * w + u; if (!di[j] && d[j * 4 + 3] > 40) { di[j] = id; pila.push(j); } }
            }
            aree.push(n);
        }
        const min = aree.reduce((a, b) => Math.max(a, b), 0) * 0.01; let tolti = 0;
        if (aree.length > 2) for (let k = 0; k < w * h; k++) if (di[k] ? aree[di[k]] < min : false) { d[k * 4 + 3] = 0; tolti++; }
        return tolti;
    }
    /** Sagoma ridotta (griglia 0/1) del rettangolo r. */
    function sagoma(d, w, r, lato) {
        const k = Math.min(1, lato / Math.max(r.w, r.h)), mw = Math.max(1, Math.round(r.w * k)), mh = Math.max(1, Math.round(r.h * k)), out = new Uint8Array(mw * mh);
        for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) out[y * mw + x] = d[((r.y + Math.min(r.h - 1, Math.floor((y + 0.5) / mh * r.h))) * w + r.x + Math.min(r.w - 1, Math.floor((x + 0.5) / mw * r.w))) * 4 + 3] > 40 ? 1 : 0;
        return { w: mw, h: mh, d: out };
    }
    /** La bocca di un contenitore vero, dalla «parte davanti» dipinta nell'editor (alpha della maschera). */
    function boccaDaMaschera(d, w, h) {
        const r = ingombro(d, w, h); if (!r) return null;
        const banda = Math.max(2, Math.round(r.h * 0.12)); let sx = w, dx = -1;
        for (let y = r.y; y < r.y + banda; y++) for (let x = r.x; x < r.x + r.w; x++) if (d[(y * w + x) * 4 + 3] > 40) { if (x < sx) sx = x; if (x > dx) dx = x; }
        const cime = [], c = (sx + dx) / 2, l = Math.max(1, (dx - sx) * 0.2);       // orlo al centro: lì sparisce il soggetto
        for (let x = Math.round(c - l); x <= c + l; x++) for (let y = r.y; y < r.y + r.h; y++) if (x >= 0 && x < w && d[(y * w + x) * 4 + 3] > 40) { cime.push(y); break; }
        cime.sort((a, b) => a - b);
        const orlo = cime.length ? cime[cime.length >> 1] : r.y;
        return { bocca: { cx: c, y: r.y, rx: Math.max(4, (dx - sx) / 2), ry: Math.min(orlo - r.y, r.h * 0.5) }, base: r.y + r.h };
    }

    /** Sacchetto: pesca senza ripetere finché non sono usciti tutti (e mai due volte di fila a cavallo). */
    function sacchetto() {
        const stati = {};
        return (nome, chiavi) => {
            const s = stati[nome] || (stati[nome] = { resto: [], ultimo: null });
            s.resto = s.resto.filter((k) => chiavi.includes(k));
            if (!s.resto.length) { s.resto = chiavi.slice().sort(() => Math.random() - 0.5); if (s.resto.length > 1 && s.resto[0] === s.ultimo) s.resto.push(s.resto.shift()); }
            return (s.ultimo = s.resto.shift());
        };
    }

    // ======================================================================
    // 3. DISEGNO (browser)
    // ======================================================================
    const cache = new Map();                                    // url o disegno → figura pronta; poche voci, si buttano le più vecchie
    const ricorda = (k, f) => {
        if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v; }
        const v = f(); cache.set(k, v); if (cache.size > 60) cache.delete(cache.keys().next().value); return v;
    };
    const carica = (url) => new Promise((si, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => si(i); i.onerror = no; i.src = url; });
    const tela = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
    const immagineSvg = (o, strato) => ricorda('svg:' + o.label + ':' + strato, () => carica('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDi(o, strato))));

    // Una figura pronta: ritagliata sui suoi bordi veri, con la sagoma. Una foto intera diventa una carta con il bordo bianco.
    async function preparaFigura(url) {
        const img = await carica(url), k = Math.min(1, 900 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || 300) * k)), h = Math.max(1, Math.round((img.naturalHeight || 300) * k));
        const c = tela(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
        let dati; try { dati = x.getImageData(0, 0, w, h); } catch (e) { return { tela: c, w, h, m: piena() }; }   // immagine non leggibile: si usa intera
        if (togliSfondo(dati.data, w, h) | (togliPuntini(dati.data, w, h) > 0)) x.putImageData(dati, 0, 0);
        const r = ingombro(dati.data, w, h) || { x: 0, y: 0, w, h, pieno: 1 };
        if (r.pieno > 0.985 && Math.min(r.w, r.h) > 24) {
            const b = Math.round(Math.max(r.w, r.h) * 0.03), f = tela(r.w + 2 * b, r.h + 2 * b), g = f.getContext('2d'), R = b * 1.6;
            const rr = (s, q) => { g.beginPath(); if (g.roundRect) g.roundRect(s, s, f.width - 2 * s, f.height - 2 * s, q); else g.rect(s, s, f.width - 2 * s, f.height - 2 * s); };
            g.fillStyle = '#fff'; rr(0, R); g.fill(); g.save(); rr(b, R * 0.5); g.clip(); g.drawImage(c, r.x, r.y, r.w, r.h, b, b, r.w, r.h); g.restore();
            g.strokeStyle = 'rgba(75,58,54,.55)'; g.lineWidth = Math.max(1.5, b * 0.18); rr(g.lineWidth / 2, R); g.stroke();
            return { tela: f, w: f.width, h: f.height, m: piena(), foto: true };
        }
        const f = tela(r.w, r.h); f.getContext('2d').drawImage(c, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        return { tela: f, w: r.w, h: r.h, m: sagoma(dati.data, w, r, 64) };
    }
    const figura = (url) => { const k = 'fig:' + url; const p = ricorda(k, () => preparaFigura(url)); p.catch(() => cache.delete(k)); return p; };

    async function schermoDisegnato(o) {
        return ricorda('ogg:' + o.label, async () => {
            const img = await carica('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDi(o, 'svg'))), c = tela(o.w * 2, o.base * 2 + 6), x = c.getContext('2d', { willReadFrequently: true });
            x.drawImage(img, 0, 0, o.w * 2, o.h * 2);
            const d = x.getImageData(0, 0, c.width, c.height).data, r = ingombro(d, c.width, c.height), f = tela(r.w, r.h);
            f.getContext('2d').drawImage(c, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
            return { tela: f, w: r.w, h: r.h, m: sagoma(d, c.width, r, 96) };
        });
    }
    // Un oggetto del set usato come contenitore: immagine ritagliata + parte davanti dipinta.
    async function contenitoreVero(item) {
        const [img, mas] = await Promise.all([carica(item.maskedUrl || item.url), carica(item.frontMaskUrl)]);
        const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
        const c = tela(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
        const f = tela(w, h), y = f.getContext('2d', { willReadFrequently: true }); y.drawImage(mas, 0, 0, w, h);
        const di = x.getImageData(0, 0, w, h); if (togliSfondo(di.data, w, h)) x.putImageData(di, 0, 0);
        const r = ingombro(di.data, w, h), b = boccaDaMaschera(y.getImageData(0, 0, w, h).data, w, h);
        if (!r || !b) return null;
        return { w, h, base: r.y + r.h, box: [r.x, r.y, r.w, r.h], bocca: b.bocca, telaDietro: c, telaDavanti: f };
    }

    function sfondo(ctx, W, H, q) {
        const oriz = q.terra - q.h * 0.3;
        let g = ctx.createLinearGradient(0, 0, 0, oriz); g.addColorStop(0, '#f7f4ec'); g.addColorStop(1, '#e9eef0'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, oriz);
        g = ctx.createLinearGradient(0, oriz, 0, H); g.addColorStop(0, '#d3c6ae'); g.addColorStop(0.5, '#e3d8c3'); g.addColorStop(1, '#eee6d6'); ctx.fillStyle = g; ctx.fillRect(0, oriz, W, H - oriz);
    }
    function ombra(ctx, r, terra, forza) {
        const rx = Math.max(6, r.w * 0.5), ry = Math.max(4, Math.min(r.w * 0.09, r.h * 0.12));
        ctx.save(); ctx.translate(r.x + r.w / 2, terra); ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx * 1.08); g.addColorStop(0, `rgba(60,45,30,${forza})`); g.addColorStop(1, 'rgba(60,45,30,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx * 1.08, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    const metti = (ctx, t, r) => ctx.drawImage(t, r.x, r.y, r.w, r.h);

    /**
     * Disegna la scena e restituisce { canvas, info }.
     * opz: { rel: 'dentro'|'fuori'|'davanti'|'dietro', sogUrl, contenitore: chiave o { item }, schermo: chiave o { url }, W, H, seme }
     */
    async function disegna(opz) {
        const { rel, W, H } = opz, rnd = caso(opz.seme || 1), dpr = Math.min(3, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
        const sog = await figura(opz.sogUrl);
        const canvas = tela(W * dpr, H * dpr), ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); ctx.imageSmoothingQuality = 'high';
        let s;
        if (rel === 'dentro' || rel === 'fuori') {
            let c = null, dietro, davanti;
            if (opz.contenitore && opz.contenitore.item) { try { c = await contenitoreVero(opz.contenitore.item); } catch (e) { c = null; } if (c) { dietro = c.telaDietro; davanti = c.telaDavanti; } }
            if (!c) { c = CONTENITORI[opz.contenitore] || CONTENITORI.scatola; [dietro, davanti] = await Promise.all([immagineSvg(c, 'dietro'), immagineSvg(c, 'davanti')]); }
            s = rel === 'dentro' ? scenaDentro(c, sog, W, H) : scenaFuori(c, sog, W, H, rnd);
            sfondo(ctx, W, H, s.q);
            const box = { x: s.cont.x + c.box[0] * s.scala, w: c.box[2] * s.scala, h: c.box[3] * s.scala };
            ombra(ctx, box, s.q.terra, 0.42);
            if (rel === 'fuori') ombra(ctx, s.sog, s.q.terra, 0.42);
            metti(ctx, dietro, s.cont);
            if (rel === 'dentro') {
                // Il soggetto su una tela a parte: sotto l'orlo può esistere solo dove c'è il contenitore.
                const t = tela(W * dpr, H * dpr), x = t.getContext('2d'); x.scale(dpr, dpr); x.imageSmoothingQuality = 'high';
                if (c.interno) {
                    const p = new Path2D(); const m = new DOMMatrix([s.scala, 0, 0, s.scala, s.cont.x, s.cont.y]);
                    p.addPath(new Path2D(c.interno), m); if (c.bocca) p.rect(0, 0, W, s.cont.y + c.bocca.y * s.scala);
                    x.clip(p);
                }
                metti(x, sog.tela, s.sog);
                if (!c.interno) {   // contenitore vero: sotto l'orlo resta solo ciò che la parte davanti copre
                    const f = tela(W * dpr, H * dpr), y = f.getContext('2d'); y.scale(dpr, dpr);
                    metti(y, davanti, s.cont); y.fillStyle = '#000'; y.fillRect(0, 0, W, s.orlo);
                    x.globalCompositeOperation = 'destination-in'; x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(f, 0, 0); x.setTransform(dpr, 0, 0, dpr, 0, 0);
                }
                if (c.bocca) {      // l'orlo fa ombra su chi è dentro
                    const alto = s.sog.h * 0.22, g = x.createLinearGradient(0, s.orlo - alto, 0, s.orlo); g.addColorStop(0, 'rgba(40,25,15,0)'); g.addColorStop(1, 'rgba(40,25,15,.38)');
                    x.globalCompositeOperation = 'source-atop'; x.fillStyle = g; x.fillRect(0, s.orlo - alto, W, alto * 3);
                } else if (!c.zona.sospeso) ombra(ctx, s.sog, s.sog.y + s.sog.h, 0.5);
                ctx.drawImage(t, 0, 0, W, H);
            } else metti(ctx, sog.tela, s.sog);
            metti(ctx, davanti, s.cont);
        } else {
            let ogg = null;
            if (opz.schermo && opz.schermo.url) { try { ogg = await figura(opz.schermo.url); } catch (e) { ogg = null; } }
            if (!ogg) ogg = await schermoDisegnato(SCHERMI[opz.schermo] || SCHERMI.siepe);
            s = scenaProfondita(rel, ogg, sog, W, H, rnd);
            sfondo(ctx, W, H, s.q);
            const O = () => { ombra(ctx, s.ogg, s.terraOgg, 0.42); metti(ctx, ogg.tela, s.ogg); }, S = () => { ombra(ctx, s.sog, s.terraSog, 0.42); metti(ctx, sog.tela, s.sog); };
            if (rel === 'dietro') { S(); O(); } else { O(); S(); }
        }
        return { canvas, info: s };
    }

    return { CONTENITORI, SCHERMI, svgDi, caso, riquadro, dentroU, scenaDentro, scenaFuori, scenaProfondita, coperta, togliSfondo, togliPuntini, ingombro, sagoma, boccaDaMaschera, sacchetto, disegna, figura };
});
